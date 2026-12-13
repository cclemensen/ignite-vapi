import type { GetContextResult, PageContext, RallioAccountResult } from '@ignite/agent-contract';
import type { FastifyInstance } from 'fastify';
import { fetchRallioAccount } from './adapters/rallio.js';
import { recordMockEscalation } from './demo/mockInbox.js';
import { env } from './env.js';
import { escalationRouter, type EscalationOutcome } from './escalation.js';
import { appendTranscript, linkHandoff, renderTranscript, touch, type Session } from './sessions.js';

/**
 * MVP: `get_context` is a passthrough over the PageContext the host already sends
 * each turn (`session.lastContext`) — including `pageContent` (what the user sees).
 * It returns real, current values — the step the user is on, their role, and any
 * whitelisted page `state` (e.g. plan) — with no new backend dependency.
 *
 * Identity still comes from the session the Gateway verified, never the model's
 * arguments — the agent cannot ask about someone else's account.
 */
export function runGetContext(session: Session, fields?: string[]): GetContextResult {
  const ctx = session.lastContext;

  // Pass through the non-empty page state the host provided (capped by the contract schema).
  const stateFields: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(ctx?.state ?? {})) {
    if (value !== undefined && value !== null) stateFields[key] = value;
  }
  const planFromState = typeof ctx?.state?.plan === 'string' ? ctx.state.plan : undefined;

  const base: GetContextResult = {
    plan: planFromState ?? 'not provided in page context',
    onboardingStep: ctx?.flow?.step ?? 'unknown',
    accountStatus: 'live account data not yet integrated',
    source: 'page_context',
    product: session.product,
    userRole: session.identity.role ?? ctx?.user.role ?? 'unknown',
    accountId: session.identity.accountId ?? 'unknown',
    ...(ctx?.module ? { module: ctx.module } : {}),
    ...(ctx?.page?.title ? { page: ctx.page.title } : {}),
    ...(ctx?.page?.route ? { route: ctx.page.route } : {}),
    ...(ctx?.flow ? { flow: ctx.flow.name } : {}),
    ...(ctx?.flow?.totalSteps ? { totalSteps: ctx.flow.totalSteps } : {}),
    ...(ctx?.entity ? { entity: `${ctx.entity.type}: ${ctx.entity.label ?? ctx.entity.id}` } : {}),
    ...(ctx?.pageContent ? { pageContent: ctx.pageContent } : {}),
    ...stateFields,
  };

  if (!fields?.length) return base;

  const picked: GetContextResult = { plan: base.plan, onboardingStep: base.onboardingStep, accountStatus: base.accountStatus };
  for (const field of fields) {
    if (field in base) picked[field] = base[field];
  }
  return picked;
}

/**
 * Live read-only Rallio lookup. Identity comes from the verified session — the
 * shared `accountId` key links onboarding accounts to Rallio accounts.
 */
export async function runQueryRallioAccount(session: Session): Promise<RallioAccountResult> {
  const clientRef = session.identity.accountId;
  if (!clientRef) {
    return { found: false, source: 'rallio', error: 'no linked Rallio account for this session' };
  }
  return fetchRallioAccount(clientRef);
}

const fallbackContext = (session: Session): PageContext => ({
  product: session.product,
  page: { route: 'unknown' },
  user: { id: session.identity.userId, ...(session.identity.role ? { role: session.identity.role } : {}) },
});

export async function runEscalateToHuman(
  app: FastifyInstance,
  session: Session,
  args: { reason: string; summary?: string },
): Promise<EscalationOutcome> {
  // A handoff is already live — don't open a second conversation.
  if (session.handoff?.open) {
    return {
      escalationId: 'existing',
      route: session.handoff.provider,
      delivered: true,
      message:
        app.registry.get(session.product)?.escalation.connectedMessage ??
        "You're already connected with the Rallio team. They'll reply in the Team tab of this chat.",
    };
  }

  const context = session.lastContext ?? fallbackContext(session);
  const transcript = renderTranscript(session);

  const result = await escalationRouter(
    {
      sessionId: session.id,
      product: session.product,
      reason: args.reason,
      context,
      identity: session.identity,
      ...(args.summary ? { summary: args.summary } : {}),
      ...(transcript ? { transcript } : {}),
    },
    app.registry.get(session.product),
    app.log,
  );

  if (!result.delivered) {
    appendTranscript(session, { role: 'system', content: `[escalation failed via ${result.route}] ${args.reason}` });
    return result;
  }

  session.escalated = true;
  session.pendingEscalationMessage = result.message;
  if (result.delivery) linkHandoff(session, { ...result.delivery, open: true });
  appendTranscript(session, { role: 'system', content: `[escalated via ${result.route}] ${args.reason}` });
  touch(session);

  if (env.DEMO_MOCK_SUPPORT_ENABLED && !result.delivery) {
    const contextSummary = `Product: ${context.product} · Page: ${context.page.title ?? context.page.route} · User: ${context.user.id}`;
    recordMockEscalation(session.id, args.reason, contextSummary);
  }

  return result;
}
