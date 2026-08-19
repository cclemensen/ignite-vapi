import type { EscalationResult, GetContextResult, PageContext } from '@ignite/agent-contract';
import type { FastifyInstance } from 'fastify';
import { escalationRouter } from './escalation.js';
import { appendTranscript, renderTranscript, touch, type Session } from './sessions.js';

/**
 * MVP: `get_context` is a passthrough over the PageContext the host already sends
 * each turn (`session.lastContext`). It returns real, current values — the step
 * the user is on, their role, and any whitelisted page `state` (e.g. plan) — with
 * no new backend dependency. Authoritative cross-system data (billing, true
 * account status) arrives later via the harvesting/identity layer; until then it
 * is reported as not-yet-integrated rather than faked.
 *
 * Identity still comes from the session the Gateway verified, never the model's
 * arguments — the agent cannot ask about someone else's account.
 */
export function runGetContext(session: Session, fields?: string[]): GetContextResult {
  const ctx = session.lastContext;

  // Pass through whatever non-empty, whitelisted page state the host provided.
  const stateFields: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(ctx?.state ?? {})) {
    if (value !== undefined && value !== null) stateFields[key] = value;
  }
  const planFromState = typeof ctx?.state?.plan === 'string' ? (ctx.state.plan as string) : undefined;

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
    ...stateFields,
  };

  if (!fields?.length) return base;

  const picked: GetContextResult = { plan: base.plan, onboardingStep: base.onboardingStep, accountStatus: base.accountStatus };
  for (const field of fields) {
    if (field in base) picked[field] = base[field];
  }
  return picked;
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
): Promise<EscalationResult> {
  const context = session.lastContext ?? fallbackContext(session);
  const transcriptBody = renderTranscript(session);
  const transcript = args.summary ? `Agent summary: ${args.summary}\n\n${transcriptBody}` : transcriptBody;

  const result = await escalationRouter(
    {
      sessionId: session.id,
      product: session.product,
      reason: args.reason,
      context,
      ...(transcript ? { transcript } : {}),
    },
    app.registry.get(session.product),
    app.log,
  );

  session.escalated = true;
  session.pendingEscalationMessage = result.message;
  appendTranscript(session, { role: 'system', content: `[escalated via ${result.route}] ${args.reason}` });
  touch(session);

  return result;
}
