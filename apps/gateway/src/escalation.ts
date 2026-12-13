import { randomUUID } from 'node:crypto';
import type { EscalationRequest, EscalationResult, HostIdentity } from '@ignite/agent-contract';
import type { FastifyBaseLogger } from 'fastify';
import { getClientProfile, summarizeServices } from './adapters/clientData.js';
import { env } from './env.js';
import { addNote, createConversation, findOrCreateContact, intercomEnabled, toIntercomHtml } from './intercom.js';
import type { RegisteredProduct } from './registry.js';

export type EscalationChannel = 'ticket' | 'queue' | 'intercom';

/** What a route hands back so later messages can follow the conversation. */
export interface DeliveryRef {
  provider: 'intercom';
  conversationId: string;
  contactId: string;
}

/** The Gateway's view of an escalation: the wire request plus the verified caller. */
export interface GatewayEscalation extends EscalationRequest {
  identity: HostIdentity;
  summary?: string;
}

export interface EscalationRoute {
  channel: EscalationChannel;
  deliver(request: GatewayEscalation, logger: FastifyBaseLogger): Promise<DeliveryRef | void>;
}

export interface EscalationOutcome extends EscalationResult {
  delivered: boolean;
  delivery?: DeliveryRef;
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

/**
 * Live handoff into the Intercom inbox: the conversation is opened *as the
 * customer* (so it routes like any inbound chat) with their summary as the
 * first message, and the AI transcript goes in as an internal note.
 */
const intercomRoute: EscalationRoute = {
  channel: 'intercom',
  async deliver(request, logger) {
    // A simulated (demo) identity carries a caller-chosen email; never let it
    // resolve to — or collide with — a real customer's Intercom contact.
    const contact = await findOrCreateContact({
      userId: request.identity.userId,
      ...(request.identity.email && !request.identity.simulated ? { email: request.identity.email } : {}),
      ...(request.identity.name ? { name: request.identity.name } : {}),
    });
    const profile = getClientProfile(request.identity.accountId);

    const opening = request.summary?.trim() || 'I need help from the support team.';
    const conversationId = await createConversation(contact.id, toIntercomHtml(opening));

    const page = request.context.page.title ?? request.context.page.route;
    const note = [
      `AI assistant handoff — reason: ${request.reason}`,
      `Customer: ${request.identity.name ?? 'unknown'}${request.identity.email ? ` <${request.identity.email}>` : ''}`,
      ...(profile.found ? [`Client: ${profile.company} · Services: ${summarizeServices(profile)}`] : []),
      `Product: ${request.product} · Page: ${page}`,
      '',
      'Transcript:',
      request.transcript ?? '(no transcript)',
    ].join('\n');
    try {
      await addNote(conversationId, toIntercomHtml(note));
    } catch (error) {
      // The conversation exists and the customer is connected; a missing note is not fatal.
      logger.warn({ err: error, conversationId }, 'intercom transcript note failed');
    }

    logger.info({ conversationId, contactId: contact.id, sessionId: request.sessionId }, 'intercom handoff opened');
    return { provider: 'intercom', conversationId, contactId: contact.id };
  },
};

const routes: Record<EscalationChannel, EscalationRoute> = {
  queue: logRoute,
  intercom: intercomRoute,
  ticket: {
    channel: 'ticket',
    async deliver(request, logger) {
      logger.info({ escalation: request.sessionId }, 'ticket escalation route not implemented — logged only');
    },
  },
};

const MESSAGES = {
  intercom: "I've connected you with the Rallio team. A teammate will reply in the Team tab of this chat — you can keep asking me questions here meanwhile.",
  default: "I've flagged this for a teammate with everything we've covered — they'll follow up shortly.",
  // Wording the prompt's Tier 3 keys on: "team is unavailable" → offer a ticket.
  failed: 'Handoff could not be completed: the team is unavailable right now.',
};

/**
 * Escalation never throws into the conversation: if delivery breaks, the
 * outcome says so (the agent then offers a ticket) and the failure is logged.
 */
export async function escalationRouter(
  request: GatewayEscalation,
  product: RegisteredProduct | undefined,
  logger: FastifyBaseLogger,
): Promise<EscalationOutcome> {
  const escalationId = `esc_${randomUUID()}`;
  let channel = (product?.escalation.channel ?? 'queue') as EscalationChannel;
  if (channel === 'intercom' && !intercomEnabled()) {
    logger.warn({ escalationId }, 'intercom channel configured but INTERCOM_ACCESS_TOKEN is missing — logging only');
    channel = 'queue';
  }
  const route = routes[channel] ?? logRoute;

  let delivered = true;
  let delivery: DeliveryRef | undefined;
  try {
    delivery = (await route.deliver(request, logger)) ?? undefined;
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
      delivered,
      userId: request.context.user.id,
      page: request.context.page.route,
    },
    'escalation',
  );

  return {
    escalationId,
    route: route.channel,
    delivered,
    ...(delivery ? { delivery } : {}),
    message: !delivered
      ? MESSAGES.failed
      : route.channel === 'intercom'
        ? (product?.escalation.connectedMessage ?? MESSAGES.intercom)
        : // The demo inbox relays teammate replies into the chat, so it is a live connection too.
          env.DEMO_MOCK_SUPPORT_ENABLED && product?.escalation.connectedMessage
          ? product.escalation.connectedMessage
          : MESSAGES.default,
  };
}
