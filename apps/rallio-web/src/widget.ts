import type {
  PageContext,
  ProductPublicConfig,
  RelatedSupportResponse,
  SupportHistoryConversation,
  SupportHistoryListResponse,
} from '@ignite/agent-contract';
import { createAgent, type Agent, type AgentMessage, type AgentState } from '@ignite/agent-sdk';
import prototypeCss from './prototype.css?inline';
import { formatAnswer } from './format.js';
import { responseIcon, svg } from './icons.js';
import { HELP_TOPICS, isHelpMeRequest, isHumanRequest, promptsForPage } from './prompts.js';

/**
 * The Rallio Assistant launch widget.
 *
 * Markup, class names and copy follow the approved prototype
 * (reference/approved-prototype-v13.html) element for element, and its CSS is
 * used verbatim inside a shadow root, so the widget looks the same on any
 * Rallio page and Rallio's styles cannot leak in. Behaviour comes from the
 * AgentKit SDK core (`createAgent`) and the Gateway, not from the prototype's
 * simulated replies.
 *
 * Launch deviations from the prototype (approved scope decisions):
 * - no 👍 / 👎 / copy row under answers
 * - no MCP cards (analytics, budget, program, website hours)
 * - "Call Rallio" appears only when a phone line is configured
 * - "Call Rallio" uses the same color as "Contact Support"
 */

/** Visual adjustments approved on top of the prototype. Kept apart so the verbatim CSS stays diffable. */
const LAUNCH_ADJUSTMENTS = `
.bottom .phone-access{color:#375875}
`;

export interface HostPage {
  /** Route or path of the Rallio page, e.g. `/calendar`. */
  route: string;
  /** Page name, e.g. `Calendar`. Picks the suggested questions. */
  title?: string;
  /** Optional plain-text summary of what is on screen, for page-aware answers. */
  content?: string;
  /** Optional non-sensitive page state (location name, filters). At most 20 keys. */
  state?: Record<string, unknown>;
}

export interface RallioAssistantOptions {
  /** Gateway origin. Defaults to the origin `embed.js` was loaded from. */
  gatewayUrl: string;
  /** Returns the signed-in user's session token from Rallio auth. */
  getSessionToken: () => string | null | undefined | Promise<string | null | undefined>;
  page?: HostPage;
  /** Open the panel on load (demo pages). Default: closed, launcher shown. */
  startOpen?: boolean;
  /** Registry product. Default `rallio`. */
  product?: string;
  /** Where to attach the widget. Default `document.body`. */
  container?: HTMLElement;
}

export interface RallioAssistantHandle {
  setPage(page: HostPage): void;
  open(): void;
  close(): void;
  destroy(): void;
  /** For tests and diagnostics. */
  readonly agent: Agent;
}

type View = 'chat' | 'history';

interface RelatedMeta {
  kind: 'related';
  conversation: SupportHistoryConversation;
  question: string;
  resolved?: boolean;
}

const DEFAULT_FEATURES: ProductPublicConfig['features'] = {
  voice: true,
  escalation: true,
  supportHistory: true,
  relatedIssues: true,
  sourceReferences: true,
  accountData: false,
  phone: false,
};

const RELATED_LOOKUP_TIMEOUT_MS = 2500;
const WELCOME_COPY = 'Get answers about Rallio or connect with our support team.';
const HANDOFF_OFFER = 'I can connect you with our support team. I can pass along this conversation so you don’t have to repeat yourself.';
const CONTINUING = (c: SupportHistoryConversation) =>
  `[Continuing earlier support conversation ${c.id}: "${c.subject ?? 'Support conversation'}" from ${shortDate(c.startedAt)}]`;

const shortDate = (iso: string | undefined): string =>
  iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '';

const statusLabel = (status: string): string => (status ? status[0]!.toUpperCase() + status.slice(1) : '');

const firstCustomerText = (c: SupportHistoryConversation): string =>
  c.messages.find((m) => m.from === 'customer')?.text ?? '';

const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

/** Renders `data-icon` placeholders, as the prototype's `icons()` does. */
function icons(root: ParentNode): void {
  root.querySelectorAll<HTMLElement>('[data-icon]').forEach((el) => {
    el.innerHTML = svg(el.dataset.icon ?? '');
  });
}

const PANEL_HTML = `<section aria-label="Rallio assistant" class="panel" id="panel" style="display:none"><header class="head"><div class="mark" data-icon="spark"></div><div><strong>Rallio Assistant</strong><div class="sub" id="status"></div></div><div class="tools"><button aria-label="Conversation history" class="icon" data-icon="history" id="historyButton" title="Conversation history" type="button"></button><div class="overflow-wrap"><button aria-controls="moreMenu" aria-expanded="false" aria-label="More options" class="icon" data-icon="more" id="moreButton" title="More options" type="button"></button><div class="more-menu" hidden="" id="moreMenu"><button id="newConversation" type="button"><span data-icon="plus"></span>New conversation</button><button id="expandButton" type="button"><span data-icon="expand"></span><span id="expandLabel">Expand assistant</span></button></div></div><button aria-label="Close" class="icon" data-icon="close" id="closeButton" title="Close" type="button"></button></div></header><div class="body" id="body" role="log" aria-live="polite"></div><footer class="foot"><div class="voicebar" id="voicebar"><div class="wave"><i></i><i></i><i></i><i></i><i></i></div><div><strong id="voiceState">I’m listening</strong></div><button aria-label="Mute" class="icon" data-icon="mic" id="mute" title="Mute" type="button"></button><button class="end" id="endVoice" type="button">End</button></div><form class="compose" id="compose"><input aria-label="Message" autocomplete="off" id="input" placeholder="Ask or request anything…"/><div class="actions"><button class="voice" id="voiceButton" type="button"><span aria-hidden="true" class="voiceglyph"><i></i><i></i><i></i><i></i><i></i></span><span>Talk to Rallio</span></button><button aria-label="Send message" class="send" data-icon="send" type="submit"></button></div></form><div class="bottom" id="bottom"><button class="human" id="contactSupport" type="button"><span data-icon="human"></span>Contact Support</button><button class="human phone-access" id="callRallio" type="button"><span data-icon="phone"></span>Call Rallio</button></div></footer></section><button class="launch" id="launch" type="button">Help &amp; support</button><dialog aria-labelledby="phoneTitle" class="phone-dialog" id="phoneDialog"><div class="phone-top"><div class="mark" data-icon="phone"></div><div><h2 id="phoneTitle">Call Rallio</h2><div class="sub">Your assistant, wherever you are.</div></div><button aria-label="Close phone details" class="icon" data-icon="close" id="phoneClose" type="button"></button></div><p>Get answers about Rallio or reach our support team by phone.</p><div class="phone-number"><small>Your Rallio phone number</small><strong id="phoneDisplay"></strong></div><div class="phone-actions"><button id="phoneSave" type="button"><span data-icon="contact"></span> Save to contacts</button><button id="phoneCopy" type="button"><span data-icon="copy"></span> Copy number</button></div><div class="phone-feedback" id="phoneFeedback" role="status"></div><p class="phone-security"><span data-icon="shield"></span><span>Account verification is required before accessing sensitive data or making changes.</span></p></dialog>`;

export function mountRallioAssistant(options: RallioAssistantOptions): RallioAssistantHandle {
  const product = options.product ?? 'rallio';
  const gatewayBase = options.gatewayUrl.replace(/\/$/, '');
  const doc = document;

  const host = doc.createElement('div');
  host.id = 'rallio-assistant';
  host.setAttribute('data-rallio-assistant', '');
  const shadow = host.attachShadow({ mode: 'open' });
  const style = doc.createElement('style');
  style.textContent = prototypeCss + LAUNCH_ADJUSTMENTS;
  const frame = doc.createElement('div');
  frame.innerHTML = PANEL_HTML;
  shadow.append(style, ...Array.from(frame.childNodes));
  (options.container ?? doc.body).append(host);
  icons(shadow);

  const $ = <T extends HTMLElement>(id: string) => shadow.getElementById(id) as T;
  const panel = $<HTMLElement>('panel');
  const body = $<HTMLDivElement>('body');
  const statusEl = $<HTMLDivElement>('status');
  const input = $<HTMLInputElement>('input');
  const voicebar = $<HTMLDivElement>('voicebar');
  const voiceState = $<HTMLElement>('voiceState');
  const muteButton = $<HTMLButtonElement>('mute');
  const launch = $<HTMLButtonElement>('launch');
  const moreMenu = $<HTMLDivElement>('moreMenu');
  const moreButton = $<HTMLButtonElement>('moreButton');
  const expandLabel = $<HTMLSpanElement>('expandLabel');
  const historyButton = $<HTMLButtonElement>('historyButton');
  const voiceButton = $<HTMLButtonElement>('voiceButton');
  const contactSupport = $<HTMLButtonElement>('contactSupport');
  const callRallio = $<HTMLButtonElement>('callRallio');
  const bottom = $<HTMLDivElement>('bottom');
  const phoneDialog = $<HTMLDialogElement>('phoneDialog');
  const phoneFeedback = $<HTMLDivElement>('phoneFeedback');

  let features = { ...DEFAULT_FEATURES };
  let phone: ProductPublicConfig['phone'];
  let page: HostPage = options.page ?? { route: location.pathname || '/', title: doc.title };
  let view: View = 'chat';
  let relatedChecked = false;
  let lastState: AgentState | undefined;
  /** Rendered chat messages by id, with the signature they were rendered from. */
  const rendered = new Map<string, { el: HTMLElement; sig: string }>();
  let welcomeShown = false;
  let errorEl: HTMLElement | undefined;

  const pageContext = (): PageContext => ({
    product,
    module: 'rallio-app',
    page: { route: page.route || '/', ...(page.title ? { title: page.title } : {}) },
    // The Gateway replaces the user with the verified identity from the session token.
    user: { id: 'host-session' },
    ...(page.content ? { pageContent: page.content.slice(0, 16_000) } : {}),
    ...(page.state ? { state: page.state } : {}),
  });

  const agent = createAgent({
    gatewayUrl: gatewayBase,
    product,
    getHostToken: options.getSessionToken,
    contextDebounceMs: 150,
    ui: { teamLane: false, multipleChats: false, voiceEnabled: true, startOpen: options.startOpen ?? false, teamName: 'Rallio Support' },
  });
  agent.setPageContext(pageContext());

  const token = async (): Promise<string | undefined> => {
    try {
      return (await options.getSessionToken()) ?? undefined;
    } catch {
      return undefined;
    }
  };

  /* ------------------------------------------------------------------ */
  /* Product config: which controls exist (the Gateway enforces it too)  */
  /* ------------------------------------------------------------------ */

  const applyFeatures = () => {
    historyButton.hidden = !features.supportHistory;
    voiceButton.hidden = !features.voice;
    contactSupport.hidden = !features.escalation;
    callRallio.hidden = !(features.phone && phone);
    bottom.hidden = contactSupport.hidden && callRallio.hidden;
    if (phone) $<HTMLElement>('phoneDisplay').textContent = phone.display;
  };
  applyFeatures();

  void fetch(`${gatewayBase}/v1/products/${encodeURIComponent(product)}/config`)
    .then((r) => (r.ok ? (r.json() as Promise<ProductPublicConfig>) : undefined))
    .then((config) => {
      if (!config) return;
      features = { ...DEFAULT_FEATURES, ...config.features };
      phone = config.phone;
      applyFeatures();
      if (lastState) render(lastState);
    })
    .catch(() => undefined);

  /* ------------------------------------------------------------------ */
  /* Chat rendering                                                       */
  /* ------------------------------------------------------------------ */

  const scrollToEnd = () => {
    body.scrollTop = body.scrollHeight;
  };

  const renderWelcome = () => {
    rendered.clear();
    errorEl = undefined;
    welcomeShown = true;
    const prompts = promptsForPage(page);
    body.innerHTML = `<div class="welcome"><div class="hero" data-icon="spark"></div><h2>How can I help you?</h2><p>${escapeHtml(WELCOME_COPY)}</p></div><div class="suggestions"><div class="eyebrow">Suggested questions</div>${prompts
      .map(([ic, t]) => `<button class="suggestion" type="button"><span data-icon="${ic}"></span><span>${escapeHtml(t)}</span><span class="arr">›</span></button>`)
      .join('')}</div>`;
    body.querySelectorAll<HTMLButtonElement>('.suggestion').forEach((button) => {
      button.addEventListener('click', () => void ask(button.querySelector('span:nth-child(2)')?.textContent ?? ''));
    });
    icons(body);
  };

  const signature = (m: AgentMessage) =>
    `${m.role}|${m.streaming ? 1 : 0}|${m.content}|${m.sources?.length ?? 0}|${m.meta ? JSON.stringify(m.meta) : ''}`;

  const supportLabelled = (m: AgentMessage) => m.role === 'team' || (m.role === 'system' && !m.local);

  const buildMessage = (m: AgentMessage): HTMLElement => {
    const kind = m.meta?.kind;
    if (kind === 'consent') return buildConsent(m);

    const d = doc.createElement('div');
    if (m.role === 'user') {
      d.className = 'message user';
      const x = doc.createElement('div');
      x.textContent = m.content;
      x.style.whiteSpace = 'pre-line';
      d.append(x);
      return d;
    }

    d.className = 'message assistant';
    const support = supportLabelled(m);
    const s = doc.createElement('small');
    const mark = doc.createElement('span');
    mark.className = 'answer-mark';
    mark.innerHTML = responseIcon(support ? 'human' : 'spark');
    s.append(mark, doc.createTextNode(support ? 'Rallio Support' : 'Rallio Assistant'));
    d.append(s);

    const x = doc.createElement('div');
    x.className = 'answer-content';
    formatAnswer(x, m.content);
    d.append(x);

    if (kind === 'topics') {
      const f = doc.createElement('div');
      f.className = 'feedback';
      f.style.flexWrap = 'wrap';
      for (const [label, question] of HELP_TOPICS) {
        const b = doc.createElement('button');
        b.type = 'button';
        b.textContent = label;
        b.addEventListener('click', () => void ask(question));
        f.append(b);
      }
      d.append(f);
    }

    if (kind === 'related') d.append(...buildRelated(m.meta as unknown as RelatedMeta));

    if (m.sources?.length && features.sourceReferences) {
      const source = doc.createElement('div');
      source.className = 'source';
      const label = doc.createElement('div');
      label.className = 'sourceLabel';
      label.textContent = `${m.sources.length > 1 ? 'Sources' : 'Source'} · Rallio Help Center`;
      source.append(label);
      for (const item of m.sources) {
        const link = doc.createElement('a');
        link.href = item.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.className = 'sourceLink';
        link.innerHTML = responseIcon('book') + '<span class="sourceTitle"></span><span class="external">' + responseIcon('external') + '</span>';
        link.querySelector('.sourceTitle')!.textContent = item.title;
        source.append(link);
      }
      d.append(source);
    }
    return d;
  };

  const buildConsent = (m: AgentMessage): HTMLElement => {
    const n = doc.createElement('div');
    n.className = 'notice';
    n.append(doc.createTextNode('Share your conversation with support?'));
    const f = doc.createElement('div');
    f.className = 'feedback';
    const go = doc.createElement('button');
    go.type = 'button';
    go.textContent = 'Continue to support';
    const cancel = doc.createElement('button');
    cancel.type = 'button';
    cancel.textContent = 'Cancel';
    go.addEventListener('click', () => {
      agent.removeMessage(m.id);
      void agent.requestHandoff();
    });
    cancel.addEventListener('click', () => agent.removeMessage(m.id));
    f.append(go, cancel);
    n.append(f);
    return n;
  };

  const buildRelated = (meta: RelatedMeta): HTMLElement[] => {
    const c = meta.conversation;
    const card = doc.createElement('div');
    card.className = 'casecard';
    card.innerHTML = `<div class="casekicker">RELATED CONVERSATION</div><strong></strong><div class="casemeta"></div><div class="casemeta" style="margin-top:8px"></div><button class="caselink" type="button">View conversation ›</button>`;
    card.querySelector('strong')!.textContent = c.subject ?? 'Support conversation';
    const metas = card.querySelectorAll('.casemeta');
    metas[0]!.textContent = `${shortDate(c.startedAt)} · Rallio Support · ${statusLabel(c.status)}`;
    metas[1]!.textContent = firstCustomerText(c);
    card.querySelector('.caselink')!.addEventListener('click', () => void openHistory(c));

    const f = doc.createElement('div');
    f.className = 'feedback';
    const same = doc.createElement('button');
    same.type = 'button';
    same.textContent = 'Continue previous conversation';
    const fresh = doc.createElement('button');
    fresh.type = 'button';
    fresh.textContent = 'This is something new';
    same.disabled = fresh.disabled = Boolean(meta.resolved);
    same.addEventListener('click', () => {
      if (meta.resolved) return;
      meta.resolved = true;
      void agent.sendMessage(`${CONTINUING(c)} ${meta.question}`, undefined, { display: 'Same issue' });
    });
    fresh.addEventListener('click', () => {
      if (meta.resolved) return;
      meta.resolved = true;
      void agent.sendMessage(meta.question, undefined, { display: 'Something new' });
    });
    f.append(same, fresh);
    return [card, f];
  };

  const renderChat = (state: AgentState) => {
    if (state.messages.length === 0 && !state.error) {
      if (!welcomeShown) renderWelcome();
      return;
    }
    if (welcomeShown) {
      body.innerHTML = '';
      welcomeShown = false;
    }

    let changed = false;
    const keep = new Set<string>();
    let previous: ChildNode | null = null;
    for (const m of state.messages) {
      keep.add(m.id);
      const sig = signature(m);
      let entry = rendered.get(m.id);
      if (!entry || entry.sig !== sig) {
        const el = buildMessage(m);
        if (entry) entry.el.replaceWith(el);
        entry = { el, sig };
        rendered.set(m.id, entry);
        changed = true;
      }
      // Read the slot after any replacement, so it is always a current child (or the end).
      const slot: ChildNode | null = previous ? previous.nextSibling : body.firstChild;
      if (slot !== entry.el) {
        body.insertBefore(entry.el, slot);
        changed = true;
      }
      previous = entry.el;
    }
    for (const [id, entry] of rendered) {
      if (!keep.has(id)) {
        entry.el.remove();
        rendered.delete(id);
        changed = true;
      }
    }

    const error = state.status === 'error' || state.error ? state.error : undefined;
    if (error) {
      if (!errorEl) {
        errorEl = doc.createElement('div');
        errorEl.className = 'notice';
        errorEl.setAttribute('role', 'alert');
        changed = true;
      }
      if (errorEl.textContent !== error) {
        errorEl.textContent = error;
        changed = true;
      }
      body.append(errorEl);
    } else if (errorEl) {
      errorEl.remove();
      errorEl = undefined;
    }

    if (changed) scrollToEnd();
  };

  const render = (state: AgentState) => {
    lastState = state;
    panel.style.display = state.open ? 'flex' : 'none';
    launch.style.display = state.open ? 'none' : 'block';

    const onCall = state.status === 'voice-connecting' || state.status === 'voice-active';
    voicebar.classList.toggle('on', onCall);
    voicebar.classList.toggle('muted', state.voiceMuted);
    voiceState.textContent =
      state.status === 'voice-connecting'
        ? 'Connecting…'
        : state.voiceMuted
          ? 'Microphone muted'
          : state.voiceSpeaking
            ? 'Rallio is speaking'
            : 'I’m listening';
    muteButton.setAttribute('aria-label', state.voiceMuted ? 'Unmute' : 'Mute');
    muteButton.title = state.voiceMuted ? 'Unmute' : 'Mute';

    statusEl.textContent = state.escalated ? 'Rallio Support · Connected' : '';
    input.placeholder = state.escalated ? 'Message the support team…' : 'Ask or request anything…';

    if (view === 'chat') renderChat(state);
  };

  agent.on('state', render);
  render(agent.getState());

  /* ------------------------------------------------------------------ */
  /* Asking                                                               */
  /* ------------------------------------------------------------------ */

  const team = () => {
    if (view !== 'chat') closeHistory();
    const state = agent.getState();
    if (state.escalated || !features.escalation) return;
    agent.stopVoice();
    agent.addLocalMessage('assistant', HANDOFF_OFFER);
    agent.addLocalMessage('system', '', { kind: 'consent' });
  };

  const findRelated = async (question: string): Promise<SupportHistoryConversation | undefined> => {
    const auth = await token();
    if (!auth) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), RELATED_LOOKUP_TIMEOUT_MS);
    try {
      const response = await fetch(`${gatewayBase}/v1/support/related`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth}` },
        body: JSON.stringify({ product, query: question }),
        signal: controller.signal,
      });
      if (!response.ok) return undefined;
      return ((await response.json()) as RelatedSupportResponse).match;
    } catch {
      return undefined;
    } finally {
      clearTimeout(timer);
    }
  };

  async function ask(raw: string): Promise<void> {
    if (view !== 'chat') closeHistory();
    const text = raw.trim();
    if (!text) return;
    input.value = '';
    const state = agent.getState();

    // With a teammate on the thread, everything goes to them.
    if (state.escalated) {
      await agent.sendMessage(text);
      return;
    }
    if (features.escalation && isHumanRequest(text)) {
      agent.addLocalMessage('user', text);
      team();
      return;
    }
    if (isHelpMeRequest(text)) {
      agent.addLocalMessage('user', text);
      agent.addLocalMessage('assistant', 'Of course. What would you like help with?', { kind: 'topics' });
      return;
    }
    // Once per conversation, before the first question reaches the assistant:
    // is this the issue the customer already raised with support?
    const onCall = state.voiceActive || state.status === 'voice-connecting';
    if (features.relatedIssues && !relatedChecked && !onCall && state.messages.every((m) => m.local)) {
      relatedChecked = true;
      const pending = agent.addLocalMessage('user', text);
      const match = await findRelated(text);
      if (match) {
        const meta: RelatedMeta = { kind: 'related', conversation: match, question: text };
        agent.addLocalMessage(
          'assistant',
          `I found a previous conversation from ${shortDate(match.startedAt)} about ${(match.subject ?? 'a support question').toLowerCase()}. Is this related to that issue, or can I help you with something new?`,
          meta as unknown as Record<string, unknown>,
        );
        return;
      }
      agent.removeMessage(pending.id);
    }
    await agent.sendMessage(text);
  }

  /* ------------------------------------------------------------------ */
  /* Conversation history                                                 */
  /* ------------------------------------------------------------------ */

  let historyList: SupportHistoryConversation[] | undefined;
  let historyError: string | undefined;
  let historyQuery = '';

  const loadHistory = async (): Promise<void> => {
    const auth = await token();
    if (!auth) {
      historyError = 'Sign in to see your conversations.';
      return;
    }
    try {
      const response = await fetch(`${gatewayBase}/v1/support/history?product=${encodeURIComponent(product)}`, {
        headers: { Authorization: `Bearer ${auth}` },
      });
      const data = (await response.json().catch(() => ({}))) as Partial<SupportHistoryListResponse>;
      historyList = data.conversations ?? [];
      historyError = response.ok ? undefined : (data.error ?? 'Your conversations are unavailable right now.');
    } catch {
      historyError = 'Your conversations are unavailable right now.';
    }
  };

  const historyHead = (title: string, subtitle: string) =>
    `<div class="historyhead"><button id="historyBack" type="button">‹ Back to assistant</button><h2>${escapeHtml(title)}</h2><p>${escapeHtml(subtitle)}</p></div>`;

  const renderCases = () => {
    const list = shadow.getElementById('caseList');
    if (!list) return;
    if (!historyList) {
      list.innerHTML = '<p>Loading conversations…</p>';
      return;
    }
    if (historyError && historyList.length === 0) {
      list.innerHTML = `<p>${escapeHtml(historyError)}</p>`;
      return;
    }
    const q = historyQuery.toLowerCase();
    const hits = historyList.filter((c) =>
      `${c.subject ?? ''} ${c.messages.map((m) => m.text).join(' ')}`.toLowerCase().includes(q),
    );
    list.innerHTML =
      hits
        .map(
          (c, i) =>
            `<button class="historyitem" data-index="${i}" type="button"><strong>${escapeHtml(c.subject ?? 'Support conversation')}</strong><span>${escapeHtml(`${shortDate(c.startedAt)} · ${statusLabel(c.status)}`)}</span><span>${escapeHtml(firstCustomerText(c))}</span></button>`,
        )
        .join('') || '<p>No matching conversations.</p>';
    list.querySelectorAll<HTMLButtonElement>('.historyitem').forEach((button) => {
      button.addEventListener('click', () => showDetail(hits[Number(button.dataset.index)]!));
    });
  };

  const showList = () => {
    view = 'history';
    body.innerHTML = `${historyHead('Your conversations', 'Find and continue a previous support conversation.')}<input id="historySearch" aria-label="Search conversations" placeholder="Search conversations…" style="width:100%;padding:12px;border:1px solid #dce5ee;border-radius:10px;margin-bottom:14px"><div id="caseList"></div>`;
    shadow.getElementById('historyBack')!.addEventListener('click', closeHistory);
    const search = shadow.getElementById('historySearch') as HTMLInputElement;
    search.value = historyQuery;
    search.addEventListener('input', () => {
      historyQuery = search.value;
      renderCases();
    });
    renderCases();
    body.scrollTop = 0;
  };

  const showDetail = (c: SupportHistoryConversation) => {
    view = 'history';
    const title = c.subject ?? 'Support conversation';
    const messages = c.messages
      .map((m) =>
        m.from === 'customer'
          ? `<div class="message user">${escapeHtml(m.text)}</div>`
          : `<div class="message assistant"><small>${escapeHtml(m.name ?? 'Rallio Support')} · ${escapeHtml(shortDate(m.at ?? c.startedAt))}</small>${escapeHtml(m.text)}</div>`,
      )
      .join('');
    body.innerHTML = `${historyHead(title, `${shortDate(c.startedAt)} · Rallio Support · ${statusLabel(c.status)}`)}${messages}<div class="casecard"><strong>Need more help with this?</strong><div class="feedback"><button id="resumeCase" type="button">Continue this conversation</button></div></div><button class="caselink" id="allCases" type="button">View all conversations</button>`;
    shadow.getElementById('historyBack')!.addEventListener('click', closeHistory);
    shadow.getElementById('allCases')!.addEventListener('click', showList);
    shadow.getElementById('resumeCase')!.addEventListener('click', () => resumeCase(c));
    body.scrollTop = 0;
  };

  let chatScroll = 0;
  async function openHistory(detail?: SupportHistoryConversation): Promise<void> {
    if (!features.supportHistory) return;
    if (view === 'chat') chatScroll = body.scrollTop;
    rendered.clear();
    welcomeShown = false;
    errorEl = undefined;
    historyQuery = '';
    historyList = undefined;
    historyError = undefined;
    if (detail) showDetail(detail);
    else showList();
    await loadHistory();
    if (view === 'history' && !detail) renderCases();
  }

  function closeHistory(): void {
    if (view === 'chat') return;
    view = 'chat';
    body.innerHTML = '';
    rendered.clear();
    welcomeShown = false;
    errorEl = undefined;
    renderChat(agent.getState());
    body.scrollTop = chatScroll;
  }

  const resumeCase = (c: SupportHistoryConversation) => {
    closeHistory();
    relatedChecked = true;
    if (agent.getState().escalated) return;
    void agent.sendMessage(`${CONTINUING(c)} Continue: ${c.subject ?? 'my earlier conversation'}`, undefined, {
      display: `Continue: ${c.subject ?? 'Support conversation'}`,
    });
  };

  /* ------------------------------------------------------------------ */
  /* Controls                                                             */
  /* ------------------------------------------------------------------ */

  const closeMore = () => {
    moreMenu.hidden = true;
    moreButton.setAttribute('aria-expanded', 'false');
  };

  $<HTMLFormElement>('compose').addEventListener('submit', (event) => {
    event.preventDefault();
    void ask(input.value);
  });
  historyButton.addEventListener('click', () => void openHistory());
  moreButton.addEventListener('click', () => {
    moreMenu.hidden = !moreMenu.hidden;
    moreButton.setAttribute('aria-expanded', String(!moreMenu.hidden));
  });
  $<HTMLButtonElement>('newConversation').addEventListener('click', () => {
    closeMore();
    view = 'chat';
    relatedChecked = false;
    agent.reset();
    renderWelcome();
  });
  $<HTMLButtonElement>('expandButton').addEventListener('click', () => {
    closeMore();
    const expanded = panel.classList.toggle('expanded');
    expandLabel.textContent = expanded ? 'Restore compact view' : 'Expand assistant';
  });
  $<HTMLButtonElement>('closeButton').addEventListener('click', () => {
    closeMore();
    agent.stopVoice();
    agent.close();
  });
  launch.addEventListener('click', () => agent.open());
  voiceButton.addEventListener('click', () => {
    if (view !== 'chat') closeHistory();
    agent.open();
    void agent.startVoice();
  });
  muteButton.addEventListener('click', () => agent.toggleVoiceMute());
  $<HTMLButtonElement>('endVoice').addEventListener('click', () => agent.stopVoice());
  contactSupport.addEventListener('click', team);

  callRallio.addEventListener('click', () => {
    phoneFeedback.textContent = '';
    phoneDialog.showModal();
  });
  $<HTMLButtonElement>('phoneClose').addEventListener('click', () => phoneDialog.close());
  $<HTMLButtonElement>('phoneSave').addEventListener('click', () => {
    if (!phone) return;
    const card = `BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Rallio Assistant\r\nTEL;TYPE=WORK,VOICE:${phone.e164}\r\nEND:VCARD\r\n`;
    const url = URL.createObjectURL(new Blob([card], { type: 'text/vcard' }));
    const a = doc.createElement('a');
    a.href = url;
    a.download = 'Rallio-Assistant.vcf';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    phoneFeedback.textContent = 'Contact file ready to import on your phone.';
  });
  $<HTMLButtonElement>('phoneCopy').addEventListener('click', async () => {
    if (!phone) return;
    try {
      await navigator.clipboard.writeText(phone.e164);
      phoneFeedback.textContent = 'Number copied.';
    } catch {
      phoneFeedback.textContent = `Copy this number: ${phone.display}`;
    }
  });

  const onDocClick = (event: Event) => {
    const inMenu = event.composedPath().some((node) => node instanceof HTMLElement && node.classList.contains('overflow-wrap'));
    if (!inMenu) closeMore();
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') closeMore();
  };
  doc.addEventListener('click', onDocClick, true);
  doc.addEventListener('keydown', onKey);

  return {
    agent,
    setPage(next) {
      page = { ...next };
      agent.setPageContext(pageContext());
      // As the prototype: a fresh conversation shows prompts for the new page.
      if (welcomeShown && view === 'chat') renderWelcome();
    },
    open: () => agent.open(),
    close: () => agent.close(),
    destroy() {
      doc.removeEventListener('click', onDocClick, true);
      doc.removeEventListener('keydown', onKey);
      agent.destroy();
      host.remove();
    },
  };
}
