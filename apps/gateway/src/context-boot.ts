import {
  SESSION_VARIABLE_KEY,
  flattenContextToVariables,
  nestContextVariables,
  type HostIdentity,
  type PageContext,
} from '@ignite/agent-contract';
import { getClientProfile, summarizeServices } from './adapters/clientData.js';
import { brandDisplayName, hostBrandValues, resolveKnowledgeBrands } from './knowledge.js';

/** Normalize host-supplied context with verified identity — shared by chat and voice boot. */
export function normalizePageContext(
  raw: PageContext,
  productName: string,
  identity: HostIdentity,
): PageContext {
  return {
    ...raw,
    product: productName,
    user: {
      ...raw.user,
      id: identity.userId,
      ...(identity.role ? { role: identity.role } : {}),
    },
  };
}

export function buildVariableValues(
  context: PageContext,
  sessionId: string,
  identity: HostIdentity,
  conversationType: 'chat' | 'voice',
): Record<string, unknown> {
  // Who the customer is and what they bought — from the verified session and the
  // agency's records, never from the browser. Performance numbers stay behind the
  // get_client_performance tool rather than being templated into the prompt.
  const profile = getClientProfile(identity.accountId);
  // Brand selects which help content applies; it does not establish account access.
  const { brands } = resolveKnowledgeBrands({ verified: identity.brands, host: hostBrandValues(context.state) });
  const customer = {
    customerBrand: brands.map(brandDisplayName).join(', '),
    customerName: identity.name ?? '',
    customerFirstName: identity.name?.split(/\s+/)[0] ?? '',
    customerEmail: identity.email ?? '',
    customerCompany: profile.company ?? '',
    customerServices: summarizeServices(profile),
    customerNotPurchased: profile.notPurchased?.join(', ') ?? '',
    customerClientSince: profile.clientSince ?? '',
  };

  return {
    ...flattenContextToVariables(context),
    ...nestContextVariables(context),
    ...customer,
    [SESSION_VARIABLE_KEY]: sessionId,
    ...(identity.accountId ? { accountId: identity.accountId } : {}),
    transport: { conversationType },
  };
}
