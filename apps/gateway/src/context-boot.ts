import {
  SESSION_VARIABLE_KEY,
  flattenContextToVariables,
  nestContextVariables,
  type HostIdentity,
  type PageContext,
} from '@ignite/agent-contract';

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
  return {
    ...flattenContextToVariables(context),
    ...nestContextVariables(context),
    [SESSION_VARIABLE_KEY]: sessionId,
    ...(identity.accountId ? { accountId: identity.accountId } : {}),
    transport: { conversationType },
  };
}
