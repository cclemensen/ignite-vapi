/**
 * Copy-paste snippets rendered by the "Embed & use" tab. Kept as plain strings so
 * what a reader copies is exactly what ships in a host app.
 */

export const INSTALL = `pnpm add @ignite/agent-sdk`;

export const REACT_SETUP = `import { PageContextProvider, AgentWidget } from '@ignite/agent-sdk/react';

export function AppRoot() {
  const context = {
    product: 'onboarding',
    page: { route: location.pathname, title: 'Representatives' },
    flow: { name: 'onboarding', step: 'representatives', totalSteps: 6 },
    user: { id: currentUser.id, role: currentUser.role },
  };
  return (
    <PageContextProvider
      options={{
        gatewayUrl: 'https://your-agent-gateway.com',
        getHostToken: () => auth.getSessionToken(), // your existing login
        product: 'onboarding',
      }}
      context={context}
    >
      <YourApp />
      <AgentWidget />
    </PageContextProvider>
  );
}`;

export const VANILLA_SETUP = `import { createAgent } from '@ignite/agent-sdk';

const agent = createAgent({
  gatewayUrl: 'https://your-agent-gateway.com',
  getHostToken: () => auth.getSessionToken(),
  product: 'onboarding',
  ui: { title: 'Onboarding assistant', accentColor: '#4338ca' },
});

agent.setPageContext({
  product: 'onboarding',
  page: { route: location.pathname, title: document.title },
  flow: { name: 'onboarding', step: 'representatives', totalSteps: 6 },
  user: { id: currentUser.id, role: currentUser.role },
});

const unmount = agent.mountWidget(document.getElementById('agent-root'));`;

export const LIVE_CONTEXT = `router.afterEach((to) => agent.setPageContext(mapRouteToPageContext(to)));`;

export const GATEWAY_ENV = `# apps/gateway/.env
VAPI_PRIVATE_KEY=sk_live_...
VAPI_ORG_ID=org_...
VAPI_MOCK=off
# apps/gateway/registry/onboarding.json → set "assistantId" to your Vapi assistant id`;
