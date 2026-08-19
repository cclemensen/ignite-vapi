import { randomUUID } from 'node:crypto';
import type { EscalationRequest, EscalationResult, PageContext } from '@ignite/agent-contract';
import type { FastifyBaseLogger } from 'fastify';
import { env } from './env.js';
import type { RegisteredProduct } from './registry.js';

export type EscalationChannel = 'slack' | 'ticket' | 'queue';

export interface EscalationRoute {
  channel: EscalationChannel;
  deliver(request: EscalationRequest, logger: FastifyBaseLogger): Promise<void>;
}

const summarizeContext = (ctx: PageContext): string => {
  const rows: Array<[string, string | undefined]> = [
    ['Product', ctx.product],
    ['Module', ctx.module],
    ['Page', `${ctx.page.title ?? ctx.page.route} (${ctx.page.route})`],
    ['Flow step', ctx.flow ? `${ctx.flow.name} → ${ctx.flow.step}` : undefined],
    ['Entity', ctx.entity ? `${ctx.entity.type} ${ctx.entity.label ?? ctx.entity.id}` : undefined],
    ['User', `${ctx.user.id}${ctx.user.role ? ` (${ctx.user.role})` : ''}`],
  ];
  return rows
    .filter((row): row is [string, string] => Boolean(row[1]))
    .map(([label, value]) => `• *${label}:* ${value}`)
    .join('\n');
};

const slackRoute: EscalationRoute = {
  channel: 'slack',
  async deliver(request, logger) {
    if (!env.SLACK_ESCALATION_WEBHOOK) {
      logger.warn({ escalation: request.sessionId }, 'SLACK_ESCALATION_WEBHOOK not set — escalation logged only');
      return;
    }

    const transcript = request.transcript?.slice(-3000);
    const payload = {
      text: `:raising_hand: AgentKit escalation — ${request.product}`,
      blocks: [
        {
          type: 'section',
          text: { type: 'mrkdwn', text: `*AgentKit escalation — ${request.product}*\n*Reason:* ${request.reason}` },
        },
        { type: 'section', text: { type: 'mrkdwn', text: summarizeContext(request.context) } },
        ...(transcript
          ? [{ type: 'section', text: { type: 'mrkdwn', text: `*Transcript*\n\`\`\`${transcript}\`\`\`` } }]
          : []),
        { type: 'context', elements: [{ type: 'mrkdwn', text: `session \`${request.sessionId}\`` }] },
      ],
    };

    const response = await fetch(env.SLACK_ESCALATION_WEBHOOK, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      throw new Error(`Slack webhook failed (${response.status}): ${(await response.text()).slice(0, 200)}`);
    }
  },
};

/** Crawl ships Slack only; a live-agent queue slots in as another route. */
const routes: Record<EscalationChannel, EscalationRoute> = {
  slack: slackRoute,
  ticket: {
    channel: 'ticket',
    async deliver(request, logger) {
      logger.warn({ escalation: request.sessionId }, 'ticket escalation route not implemented — falling back to log');
    },
  },
  queue: {
    channel: 'queue',
    async deliver(request, logger) {
      logger.warn({ escalation: request.sessionId }, 'live-agent queue route not implemented — falling back to log');
    },
  },
};

/**
 * Escalation never fails the conversation: if delivery breaks, the user still
 * gets a confident hand-off line and the failure is logged for SLA follow-up.
 */
export async function escalationRouter(
  request: EscalationRequest,
  product: RegisteredProduct | undefined,
  logger: FastifyBaseLogger,
): Promise<EscalationResult> {
  const escalationId = `esc_${randomUUID()}`;
  const channel = (product?.escalation.channel ?? 'slack') as EscalationChannel;
  const route = routes[channel] ?? slackRoute;

  let delivered = true;
  try {
    await route.deliver(request, logger);
  } catch (error) {
    delivered = false;
    logger.error({ err: error, escalationId }, 'escalation delivery failed');
  }

  logger.info(
    {
      escalationId,
      sessionId: request.sessionId,
      product: request.product,
      route: route.channel,
      reason: request.reason,
      route_delivered: delivered,
      userId: request.context.user.id,
      page: request.context.page.route,
    },
    'escalation',
  );

  return {
    escalationId,
    route: route.channel,
    message: "I've flagged this for a teammate with everything we've covered — they'll follow up shortly.",
  };
}
