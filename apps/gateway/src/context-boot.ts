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

function simulatedStateString(state: Record<string, unknown> | undefined, key: string): string | undefined {
  const value = state?.[key];
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function simulatedServicesSummary(state: Record<string, unknown> | undefined): string | undefined {
  const raw = state?.services;
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const labels = raw.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
  return labels.length > 0 ? labels.join(', ') : undefined;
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

  // Demo Developer panel marks simulatedProfile in PageContext.state. That overlays
  // display fields for the assistant without writing fixtures or authorizing CRM.
  const simulated = context.state?.simulatedProfile === true;
  const simulatedCompany = simulated ? simulatedStateString(context.state, 'company') : undefined;
  const simulatedServices = simulated ? simulatedServicesSummary(context.state) : undefined;
  const simulatedLocation = simulated ? simulatedStateString(context.state, 'location') : undefined;

  const customer = {
    customerBrand: brands.map(brandDisplayName).join(', '),
    customerName: identity.name ?? '',
    customerFirstName: identity.name?.split(/\s+/)[0] ?? '',
    customerEmail: identity.email ?? '',
    customerCompany: simulatedCompany ?? profile.company ?? '',
    customerServices: simulatedServices ?? summarizeServices(profile),
    customerLocation: simulatedLocation ?? '',
    customerNotPurchased: profile.notPurchased?.join(', ') ?? '',
    customerClientSince: profile.clientSince ?? '',
    ...(simulated ? { customerSimulated: 'true' } : {}),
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
