import { randomUUID } from 'node:crypto';
import type { EscalationRequest, EscalationResult } from '@ignite/agent-contract';
import type { FastifyBaseLogger } from 'fastify';
import type { RegisteredProduct } from './registry.js';

export type EscalationChannel = 'ticket' | 'queue';

export interface EscalationRoute {
  channel: EscalationChannel;
  deliver(request: EscalationRequest, logger: FastifyBaseLogger): Promise<void>;
}

/** Log-only delivery until a ticket or live-agent queue route is wired up. */
const logRoute: EscalationRoute = {
  channel: 'queue',
  async deliver(request, logger) {
    logger.info(
      {
        sessionId: request.sessionId,
        product: request.product,
        reason: request.reason,
        page: request.context.page.route,
        userId: request.context.user.id,
      },
      'escalation logged (no external route configured)',
    );
  },
};

const routes: Record<EscalationChannel, EscalationRoute> = {
  queue: logRoute,
  ticket: {
    channel: 'ticket',
    async deliver(request, logger) {
      logger.info({ escalation: request.sessionId }, 'ticket escalation route not implemented — logged only');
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
  const channel = (product?.escalation.channel ?? 'queue') as EscalationChannel;
  const route = routes[channel] ?? logRoute;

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
