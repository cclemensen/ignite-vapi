import {
  handoffRequestSchema,
  relatedSupportRequestSchema,
  supportHistoryListQuerySchema,
  type HandoffResponse,
  type ProductFeatures,
  type ProductPublicConfig,
  type RelatedSupportResponse,
  type SupportHistoryListResponse,
} from '@ignite/agent-contract';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { normalizePageContext } from '../context-boot.js';
import { verifyHostToken } from '../identity.js';
import { featureEnabled, type RegisteredProduct } from '../registry.js';
import { findRelatedConversation } from '../related.js';
import { appendTranscript, createSession, getSession, touch } from '../sessions.js';
import { supportHistoryFor } from '../support.js';
import { runEscalateToHuman } from '../tools.js';
import { invalidRequest } from './errors.js';

/**
 * Routes the customer-facing widget calls directly (not the agent): product
 * config, consented handoff, and support history. Each one checks the
 * product's feature flags, so a disabled capability is refused here too.
 */
export async function registerWidgetRoutes(app: FastifyInstance): Promise<void> {
  const refuse = (reply: FastifyReply, feature: keyof ProductFeatures) =>
    reply.code(403).send({ error: 'feature_disabled', feature });

  const productOr404 = (reply: FastifyReply, name: string): RegisteredProduct | undefined => {
    const product = app.registry.get(name);
    if (!product) void reply.code(404).send({ error: 'unknown_product', product: name });
    return product;
  };

  /** Public and non-secret: which controls the widget shows. */
  app.get('/v1/products/:product/config', async (request, reply) => {
    const { product: name } = request.params as { product: string };
    const product = productOr404(reply, name);
    if (!product) return reply;
    const features = Object.fromEntries(
      (Object.keys(product.features) as Array<keyof ProductFeatures>).map((key) => [key, featureEnabled(product, key)]),
    ) as ProductFeatures;
    const config: ProductPublicConfig = {
      product: product.product,
      displayName: product.displayName,
      features,
      ...(features.phone && product.phone ? { phone: product.phone } : {}),
    };
    return reply.header('Cache-Control', 'public, max-age=60').send(config);
  });

  /** The customer chose "Contact support" and agreed to share the conversation. */
  app.post('/v1/handoff', async (request, reply) => {
    const identity = await verifyHostToken(request.headers.authorization);
    const parsed = handoffRequestSchema.safeParse(request.body);
    if (!parsed.success) return invalidRequest(reply, parsed.error);
    const product = productOr404(reply, parsed.data.product);
    if (!product) return reply;
    if (!featureEnabled(product, 'escalation')) return refuse(reply, 'escalation');

    const context = normalizePageContext(parsed.data.context, product.product, identity);
    const session =
      (parsed.data.sessionId && getSession(parsed.data.sessionId, identity, product.product)) ||
      createSession(product.product, identity);
    session.lastContext = context;
    touch(session);

    const lastQuestion = [...session.transcript].reverse().find((entry) => entry.role === 'user')?.content;
    appendTranscript(session, { role: 'user', content: '[Selected Contact Support and agreed to share this conversation]' });
    const outcome = await runEscalateToHuman(app, session, {
      reason: 'Customer selected Contact Support',
      summary: lastQuestion ? `Customer's last question: ${lastQuestion}` : 'Customer asked to contact support before asking a question.',
    });
    // The response tells the widget; no later chat frame should repeat it.
    session.pendingEscalationMessage = undefined;
    request.log.info({ sessionId: session.id, product: product.product, delivered: outcome.delivered, route: outcome.route }, 'handoff');
    const body: HandoffResponse = { sessionId: session.id, delivered: outcome.delivered, message: outcome.message };
    return reply.send(body);
  });

  /** The signed-in customer's own past support conversations, for the history view. */
  app.get('/v1/support/history', async (request, reply) => {
    const identity = await verifyHostToken(request.headers.authorization);
    const parsed = supportHistoryListQuerySchema.safeParse(request.query);
    if (!parsed.success) return invalidRequest(reply, parsed.error);
    const product = productOr404(reply, parsed.data.product);
    if (!product) return reply;
    if (!featureEnabled(product, 'supportHistory')) return refuse(reply, 'supportHistory');

    try {
      const result = await supportHistoryFor(identity);
      const body: SupportHistoryListResponse = {
        found: result.found,
        conversations: result.conversations,
        ...(result.error ? { error: result.error } : {}),
      };
      return reply.header('Cache-Control', 'private, no-store').send(body);
    } catch (error) {
      request.log.error({ err: error, userId: identity.userId }, 'support history list failed');
      const body: SupportHistoryListResponse = { found: false, conversations: [], error: 'Support history is unavailable right now.' };
      return reply.code(502).send(body);
    }
  });

  /** Whether a new question looks like one of the customer's earlier support conversations. */
  app.post('/v1/support/related', async (request, reply) => {
    const identity = await verifyHostToken(request.headers.authorization);
    const parsed = relatedSupportRequestSchema.safeParse(request.body);
    if (!parsed.success) return invalidRequest(reply, parsed.error);
    const product = productOr404(reply, parsed.data.product);
    if (!product) return reply;
    if (!featureEnabled(product, 'relatedIssues')) return refuse(reply, 'relatedIssues');

    try {
      const history = await supportHistoryFor(identity);
      const match = findRelatedConversation(parsed.data.query, history.conversations);
      const body: RelatedSupportResponse = match ? { match } : {};
      return reply.header('Cache-Control', 'private, no-store').send(body);
    } catch (error) {
      request.log.warn({ err: error, userId: identity.userId }, 'related support lookup failed');
      return reply.send({} satisfies RelatedSupportResponse);
    }
  });
}
