import { env } from './env.js';
import { fetchRallioAccount } from './adapters/rallio.js';
import { resolveKnowledgeBrands, searchKnowledge } from './knowledge.js';

export type VapiChatRole = 'system' | 'user' | 'assistant';

export interface VapiChatMessage {
  role: VapiChatRole;
  message: string;
  time: number;
  secondsFromStart: number;
}

export interface VapiChatTurn {
  assistantId: string;
  /** When set, the turn is answered by this Squad instead of `assistantId`. */
  squadId?: string;
  /** Ordered messages for this turn: optional context delta, then the user turn. */
  input: VapiChatMessage[];
  /** Snapshot channel — templated into the system prompt by Vapi. */
  variableValues: Record<string, unknown>;
  previousChatId?: string;
}

export type VapiStreamEvent =
  | { type: 'chat-id'; chatId: string }
  | { type: 'delta'; text: string }
  /** Mock transport only. Real Vapi calls the Gateway's tool endpoint directly. */
  | { type: 'tool-intent'; name: string; args: Record<string, unknown> }
  | { type: 'done' }
  | { type: 'error'; message: string };

export function buildMessage(role: VapiChatRole, message: string): VapiChatMessage {
  return { role, message, time: Date.now(), secondsFromStart: 0 };
}

class VapiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'VapiError';
  }
}

/**
 * Streams one chat turn. Session continuity uses `previousChatId` rather than
 * Vapi sessions, because that lets every turn carry a fresh `assistantId` plus
 * refreshed `variableValues` (the two are mutually exclusive in the Chat API).
 */
export async function* streamChatTurn(turn: VapiChatTurn): AsyncGenerator<VapiStreamEvent> {
  if (env.VAPI_MOCK) {
    yield* mockChatTurn(turn);
    return;
  }

  if (!env.VAPI_PRIVATE_KEY) throw new VapiError('VAPI_PRIVATE_KEY is not configured');

  const response = await fetch(`${env.VAPI_API_BASE_URL}/chat`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.VAPI_PRIVATE_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      ...(turn.squadId ? { squadId: turn.squadId } : { assistantId: turn.assistantId }),
      // Vapi's Chat API expects OpenAI-style input items ({ role, content }).
      // Our internal VapiChatMessage carries extra transcript fields, so map to the wire shape.
      input: turn.input.map((m) => ({ role: m.role, content: m.message })),
      stream: true,
      assistantOverrides: { variableValues: turn.variableValues },
      ...(turn.previousChatId ? { previousChatId: turn.previousChatId } : {}),
    }),
  });

  if (!response.ok || !response.body) {
    const detail = await response.text().catch(() => '');
    throw new VapiError(`Vapi chat request failed (${response.status}): ${detail.slice(0, 500)}`, response.status);
  }

  // A non-SSE response means Vapi ignored `stream` — take the whole reply at once.
  if (!response.headers.get('content-type')?.includes('text/event-stream')) {
    const body = (await response.json()) as VapiChatResponse;
    if (body.id) yield { type: 'chat-id', chatId: body.id };
    const text = extractOutputText(body);
    if (text) yield { type: 'delta', text };
    yield { type: 'done' };
    return;
  }

  let chatIdSeen = false;
  for await (const frame of parseSse(response.body)) {
    if (frame === '[DONE]') break;

    let event: VapiStreamFrame;
    try {
      event = JSON.parse(frame) as VapiStreamFrame;
    } catch {
      continue;
    }

    if (!chatIdSeen && typeof event.id === 'string' && event.id.length > 0) {
      chatIdSeen = true;
      yield { type: 'chat-id', chatId: event.id };
    }
    // Only assistant text reaches the user — tool-call argument deltas (paths like
    // `chat.output[0].tool_calls[0].function.arguments`) are streamed too and must not.
    if (typeof event.delta === 'string' && event.delta.length > 0 && !isToolCallPath(event.path)) {
      yield { type: 'delta', text: event.delta };
    }
    if (event.error) {
      yield { type: 'error', message: typeof event.error === 'string' ? event.error : JSON.stringify(event.error) };
    }
  }

  yield { type: 'done' };
}

const isToolCallPath = (path: string | undefined): boolean => Boolean(path && /tool_?calls?|arguments|function/i.test(path));

interface VapiStreamFrame {
  id?: string;
  path?: string;
  delta?: string;
  error?: unknown;
}

interface VapiChatResponse {
  id?: string;
  output?: Array<{ role?: string; content?: string; message?: string }>;
}

/** Vapi has shipped both `content` and `message` on output items; accept either. */
function extractOutputText(body: VapiChatResponse): string {
  return (body.output ?? [])
    .filter((item) => item.role !== 'system')
    .map((item) => item.content ?? item.message ?? '')
    .join('')
    .trim();
}

async function* parseSse(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let boundary = buffer.indexOf('\n\n');
      while (boundary !== -1) {
        const rawEvent = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        for (const line of rawEvent.split('\n')) {
          if (line.startsWith('data:')) yield line.slice(5).trim();
        }
        boundary = buffer.indexOf('\n\n');
      }
    }
    for (const line of buffer.split('\n')) {
      if (line.startsWith('data:')) yield line.slice(5).trim();
    }
  } finally {
    reader.releaseLock();
  }
}

/* -------------------------------------------------------------------------- */
/* Mock transport                                                             */
/* -------------------------------------------------------------------------- */

const HUMAN_REQUEST = /\b(human|person|agent|representative|someone|talk to (a|someone)|escalate|manager)\b/i;
const ACCOUNT_REQUEST = /\b(plan|billing|invoice|subscription|account status|upgrade)\b/i;
/** Names an onboarding data element outright — a knowledge question on any page. */
const DATA_ELEMENT_TOPIC =
  /\b(customer id|cid|google ads|ga4|analytics access|meta business|facebook|instagram|microsoft ads|competitors?|lead notification|brand guidelines|local services|ad account|ad id)\b/i;
const KNOWLEDGE_REQUEST =
  /\b(how do i (find|get|give|grant|access|locate)|why do you need|why do we need|where (is|do i|can i|to)|how (do i|can i)|can'?t figure out)\b/i;
const RALLIO_REQUEST = /\b(rallio|rallio account|rallio profile|rallio setup|connected to rallio)\b/i;
const HARVEST_REQUEST =
  /\b(harvest(ing)?(\s+agent)?|platformadapter|platform adapter|unified client record|v2 harvest|client_id_map|harvesting orchestrator)\b/i;

/** Example-page onboarding steps — mirrors examples/onboarding-demo/src/pages.ts for mock replies. */
const EXAMPLE_STEP_HELP: Record<string, { summary: string; checklist: string[] }> = {
  package: {
    summary:
      'You\'re choosing a marketing package right now. **Growth** is selected — about **$1,200/mo** for up to **5 locations**, with Paid Media, Socius, and Earned. Starter works for 1–2 locations; Enterprise adds unlimited locations and a dedicated CSM. Nothing is locked in until you sign.',
    checklist: [
      'Compare Starter, Growth, and Enterprise',
      'Confirm location count and included modules',
      'Review optional add-ons before moving to Review',
    ],
  },
  'review-details': {
    summary:
      'This is your summary check before we generate the agreement: **Acme Plumbing Co.**, Growth plan, 5 locations, Paid Media + Socius + Earned, primary contact **owner@acme.com**. If anything looks off, you can still go back and change your package.',
    checklist: [
      'Verify business name and primary contact',
      'Confirm package, locations, and services',
      'Continue to contract when the summary looks correct',
    ],
  },
  contract: {
    summary:
      'Your **Marketing Services Agreement** is ready — **12-month** term, Growth plan, 5 locations. Signer on file: **owner@acme.com**. Once you sign, activation usually kicks off within a few business days.',
    checklist: [
      'Review term length and included locations',
      'Sign as an authorized representative',
      'Download a copy for your records',
    ],
  },
  confirmation: {
    summary:
      'You\'re through signup — nice work. Activation typically starts in **3–5 business days**. Your biggest next task is the **data checklist** (Google Ads CID, GA4, Meta Business Manager, and similar). Your CSM will also reach out within about a business day.',
    checklist: [
      'Open the data checklist email',
      'Gather Google, Meta, and analytics access',
      'Watch for your CSM welcome call',
    ],
  },
};

/** Signed / what-happens-next — common across contract and confirmation steps. */
const POST_SIGN_OR_NEXT_STEPS =
  /\b(signed|just signed|after i sign|after signing|next step|what('s| is) next|what (do i|should i)|what are next|what happens (now|next)|what now|from here|assume)\b/i;

function formatPostSignNextSteps(vars: Record<string, string>): string {
  const eta = vars['state.activationEta'] ?? '3–5 business days';
  const next = vars['state.nextStep'] ?? 'complete your data checklist';
  const csm = vars['state.csmOutreach'] ?? 'within about one business day';

  return [
    "Congrats on getting the contract signed — that's the big milestone done.",
    `Over the next **${eta}**, our team will start activating your account.`,
    `Your main to-do now is to **${next.toLowerCase()}** — things like your Google Ads Customer ID, GA4 access, and Meta Business Manager so we can connect everything.`,
    `Your customer success manager will reach out **${csm}** to walk you through it.`,
    "If any of that feels unclear, just ask — or say the word and I'll bring in a teammate.",
  ].join(' ');
}

function formatExampleChecklist(checklist: string[]): string {
  if (checklist.length === 0) return '';
  if (checklist.length === 1) return `From here, ${checklist[0]!.charAt(0).toLowerCase()}${checklist[0]!.slice(1)}.`;
  const last = checklist.at(-1)!;
  const rest = checklist.slice(0, -1).map((item) => item.charAt(0).toLowerCase() + item.slice(1));
  return `From here, I'd focus on ${rest.join(', ')}, and ${last.charAt(0).toLowerCase()}${last.slice(1)}.`;
}

const fieldFromBody = (body: string, label: string): string | undefined => {
  const match = body.match(new RegExp(`\\*\\*${label}:\\*\\*\\s*([^\\n]+)`, 'i'));
  return match?.[1]?.trim();
};

/** Turn harvest architecture into a concise mock reply from host pageContent. */
function formatHarvestReply(vars: Record<string, string>): string {
  const content = vars['pageContent'];
  if (content) {
    const summary = content.split('\n').filter(Boolean).slice(0, 8).join(' ').slice(0, 600);
    return summary || content.slice(0, 600);
  }
  return "The harvest layer is how this assistant gets client context beyond the current page — near-term live tools like query_rallio_account, and long-term a scheduled worker that refreshes a unified client record. It's data plumbing behind the same chat, not a separate 24/7 bot.";
}

/** Turn a knowledge chunk into a concise mock reply. The mock stands in for the Onboarding Specialist. */
function formatKnowledgeReply(query: string): string {
  const { brands, source } = resolveKnowledgeBrands({ query });
  const { chunks } = searchKnowledge(query, { topK: 2, brands, brandSource: source, domain: 'onboarding' });
  if (chunks.length === 0) {
    return "I couldn't find a matching entry in the onboarding knowledge base for that. I can connect you with a teammate if you'd like.";
  }

  const top = chunks[0]!;
  const what = fieldFromBody(top.body, 'What');
  const why = fieldFromBody(top.body, 'Why');
  const where = fieldFromBody(top.body, 'Where');
  const reference = fieldFromBody(top.body, 'Reference');

  const parts = [`**${top.title}**`];
  if (what) parts.push(what);
  if (where) parts.push(where);
  if (reference) parts.push(`Reference: ${reference}`);
  if (why && parts.length < 4) parts.push(why);

  return parts.join(' ');
}

function formatExampleStepReply(
  step: string,
  vars: Record<string, string>,
  moved: boolean,
  userMessage: string,
): string {
  const help = EXAMPLE_STEP_HELP[step];
  const title = vars['page.title'] ?? 'this step';
  const msg = userMessage.toLowerCase();

  if (
    POST_SIGN_OR_NEXT_STEPS.test(userMessage) &&
    (step === 'confirmation' || step === 'contract' || /\bsigned\b/i.test(userMessage))
  ) {
    return formatPostSignNextSteps(vars);
  }

  if (step === 'contract') {
    if (/\b(term|how long|duration|months?)\b/i.test(userMessage) || /services agreement.*term|agreement.*term/i.test(msg)) {
      const months = vars['state.termMonths'] ?? '12';
      return `Good question — your agreement runs for **${months} months** on the Growth plan (5 locations). Take your time reviewing; when you're ready, you can sign right from this page.`;
    }
    if (/\b(signer|who signs|sign as|signer email)\b/i.test(userMessage)) {
      const email = vars['state.signerEmail'] ?? 'owner@acme.com';
      return `The signer we have on file is **${email}**. They'll need to be an authorized representative when you're ready to sign.`;
    }
    if (/\b(status|pending|signed)\b/i.test(userMessage)) {
      const status = String(vars['state.contractStatus'] ?? 'pending_signature').replace(/_/g, ' ');
      return status.includes('pending')
        ? "Your agreement is still **waiting for signature** — once you sign, we'll move straight into activation."
        : `Your agreement status is **${status}**.`;
    }
  }

  if (step === 'package') {
    if (/\b(package|plan|tier|growth|starter|enterprise|included|cover)\b/i.test(userMessage)) {
      const plan = vars['state.selectedPlan'] ?? vars['state.plan'] ?? 'Growth';
      const price = vars['state.monthlyPrice'] ?? '$1,200';
      const locations = vars['state.locationsIncluded'] ?? '5';
      const modules = vars['state.modules'] ?? 'Paid Media, Socius, Earned';
      return `Right now you have **${plan}** selected — **${price}/mo** for up to **${locations} locations**, including ${modules}. You can switch plans any time before you sign.`;
    }
  }

  if (step === 'review-details') {
    if (/\b(review|summary|business|details|services included)\b/i.test(userMessage)) {
      const business = vars['state.businessName'] ?? 'Acme Plumbing Co.';
      const plan = vars['state.plan'] ?? 'Growth';
      const services = vars['state.services'] ?? 'Paid Media, Socius, Earned';
      return `You're double-checking everything before the contract goes out: **${business}** on the **${plan}** plan, with ${services}. If it all looks right, continue to the contract step — or head back if you need to change your package.`;
    }
  }

  if (step === 'confirmation') {
    if (/\b(next|what do i do|activation|checklist|after)\b/i.test(userMessage)) {
      return formatPostSignNextSteps(vars);
    }
  }

  if (!help) {
    return `You're on **${title}** — happy to walk you through what's here. Ask me what's left on this step, or say the word if you'd like a person.`;
  }

  const intro = moved
    ? `Got it — looks like you just landed on **${title}**.`
    : `You're on **${title}** right now.`;

  const parts = [intro, help.summary];
  const checklistLine = formatExampleChecklist(help.checklist);
  if (checklistLine) parts.push(checklistLine);

  return parts.join(' ');
}

/** Mock reply for a live Rallio lookup (same adapter the real tool endpoint uses). */
async function formatRallioReply(accountId: string | undefined): Promise<string> {
  if (!accountId) {
    return "I can't look up Rallio for this session — your host session token doesn't include an account ID linked to Rallio.";
  }

  const result = await fetchRallioAccount(accountId);

  if (!result.found) {
    const detail = result.error ?? 'no matching Rallio account';
    return `I checked Rallio for account **${accountId}**: ${detail}.`;
  }

  const fieldCount = result.fields ? Object.keys(result.fields).length : 0;
  const parts = [`Rallio account **${result.accountId}** is linked and reachable.`];
  if (result.fetchedAt) parts.push(`Data fetched at ${result.fetchedAt}.`);
  if (fieldCount > 0) parts.push(`The API returned ${fieldCount} field(s).`);
  return parts.join(' ');
}

/**
 * Stands in for Vapi so the full loop — snapshot, live delta, tools, escalation —
 * can be demoed and tested without a Vapi key. It reads the same variableValues
 * the real assistant prompt would, which is what makes page-awareness visible.
 */
async function* mockChatTurn(turn: VapiChatTurn): AsyncGenerator<VapiStreamEvent> {
  const chatId = `mockchat_${Math.random().toString(36).slice(2, 10)}`;
  yield { type: 'chat-id', chatId };

  const userMessage = [...turn.input].reverse().find((m) => m.role === 'user')?.message ?? '';
  const delta = turn.input.find((m) => m.role === 'system')?.message;
  const vars = turn.variableValues as Record<string, string>;

  const where = vars['page.title'] ?? vars['page.route'] ?? 'this page';
  const step = vars['flow.step'];
  const product = vars['product'] ?? 'the product';

  if (product === 'rallio') {
    yield* mockRallioTurn(userMessage);
    return;
  }
  const isKnowledgeQuestion = DATA_ELEMENT_TOPIC.test(userMessage) || KNOWLEDGE_REQUEST.test(userMessage);

  if (HARVEST_REQUEST.test(userMessage)) {
    yield { type: 'tool-intent', name: 'get_context', args: {} };
    yield* streamReply(formatHarvestReply(vars));
    return;
  }

  if (HUMAN_REQUEST.test(userMessage)) {
    yield { type: 'tool-intent', name: 'escalate_to_human', args: { reason: userMessage, summary: `User asked for a person while on ${where}.` } };
    yield* streamReply(
      "Let me get a teammate involved. I've flagged this conversation for a human — they'll pick it up with your full history and the page you're on.",
    );
    return;
  }

  if (ACCOUNT_REQUEST.test(userMessage)) {
    yield { type: 'tool-intent', name: 'get_context', args: {} };
  }

  // A named data element wins over step help; generic "how do I…" on a known step does not.
  if (DATA_ELEMENT_TOPIC.test(userMessage)) {
    yield { type: 'tool-intent', name: 'search_knowledge', args: { query: userMessage } };
    yield* streamReply(formatKnowledgeReply(userMessage));
    return;
  }

  if (vars['module'] === 'example' && step && EXAMPLE_STEP_HELP[step]) {
    yield { type: 'tool-intent', name: 'get_context', args: {} };
    yield* streamReply(formatExampleStepReply(step, vars, Boolean(delta), userMessage));
    return;
  }

  if (isKnowledgeQuestion) {
    yield { type: 'tool-intent', name: 'search_knowledge', args: { query: userMessage } };
    yield* streamReply(formatKnowledgeReply(userMessage));
    return;
  }

  if (RALLIO_REQUEST.test(userMessage)) {
    yield { type: 'tool-intent', name: 'query_rallio_account', args: {} };
    yield* streamReply(await formatRallioReply(vars['accountId']));
    return;
  }

  yield* streamReply(
    [
      `[mock assistant] You're on **${where}** in ${product}${step ? `, at the "${step}" step` : ''}.`,
      delta ? ' I can see you just moved here.' : '',
      ` Here's what I can help with on this step, based on your question "${userMessage.slice(0, 120)}".`,
      ' Ask me for a person any time and I will hand you off.',
    ].join(''),
  );
}

const CONTINUING = /^\[Continuing earlier support conversation[^\]]*"([^"]+)"[^\]]*\]/i;
const STEP_VERB = /\b(tap|click|select|enter|choose|open|go to|navigate)\b/i;

/**
 * Help Center prose, shaped the way prompts/rallio.md asks the model to answer:
 * a lead line, numbered steps, and on-screen labels in bold (articles mark them
 * with _underscores_). Sections that already have lists keep them.
 */
function shapeAsAnswer(body: string): string {
  const text = body.replace(/(^|[\s(])_([^_\n]+?)([.,!?]?)_(?=[\s.,!?)]|$)/gm, '$1**$2**$3');
  const paragraphs = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  if (paragraphs.some((p) => /^(\d+\.|[-*])\s/m.test(p))) return text;
  const steps = paragraphs.slice(1).filter((p) => STEP_VERB.test(p)).slice(0, 6);
  if (steps.length < 2) return text;
  return [paragraphs[0], ...steps.map((step, i) => `${i + 1}. ${step.replace(/\s*\n\s*/g, ' ')}`)].join('\n');
}

/**
 * Local stand-in for the Rallio assistant: answers from the Rallio Help Center
 * only, and hands off on request. Real Vapi uses prompts/rallio.md instead.
 */
async function* mockRallioTurn(userMessage: string): AsyncGenerator<VapiStreamEvent> {
  const continuing = userMessage.match(CONTINUING);
  if (continuing) {
    yield { type: 'tool-intent', name: 'get_support_history', args: {} };
    yield* streamReply(
      `Picking up your earlier conversation about **${continuing[1]}**. Last time, our support team asked you to check a couple of settings. Are you still seeing the same problem after trying those?`,
    );
    return;
  }
  if (HUMAN_REQUEST.test(userMessage)) {
    yield { type: 'tool-intent', name: 'escalate_to_human', args: { reason: userMessage } };
    yield* streamReply('I’ve asked the Rallio Support team to join this conversation. They’ll reply here.');
    return;
  }
  yield { type: 'tool-intent', name: 'search_knowledge', args: { query: userMessage } };
  const { chunks } = searchKnowledge(userMessage, { topK: 3, corpora: ['rallio-help'] });
  const top = chunks[0];
  if (!top) {
    yield* streamReply('I couldn’t find that in the Rallio Help Center. Could you tell me which feature or location you’re working with? I can also connect you with support.');
    return;
  }
  const lines = shapeAsAnswer(top.body)
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => line.trim() && !/^(source|reference)\s*:/i.test(line.trim()));
  let reply = '';
  for (const line of lines) {
    if (reply.length + line.length > 900) break;
    reply += `${line}\n${/^\s*(\d+\.|[-*])\s/.test(line) ? '' : '\n'}`;
  }
  yield* streamReply(`[mock] ${reply.trim()}`);
}

/** Word-by-word deltas with a short delay, so the widget's streaming path is exercised. */
async function* streamReply(text: string): AsyncGenerator<VapiStreamEvent> {
  for (const word of text.match(/\S+\s*/g) ?? [text]) {
    yield { type: 'delta', text: word };
    await new Promise((resolve) => setTimeout(resolve, 12));
  }
  yield { type: 'done' };
}
