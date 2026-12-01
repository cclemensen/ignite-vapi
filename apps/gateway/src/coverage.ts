import type { CustomerCoverage } from '@ignite/agent-contract';
import type { Session } from './sessions.js';

/**
 * What the customer's plan covers, for the agent to word answers by.
 *
 * There is no entitlement source yet (it will come from Salesforce), so real
 * customers are always `unknown`. Demo logins — tokens minted by /api/session,
 * which the Gateway marks `simulated` — may carry the Developer panel's
 * "Purchased services" in page state; only then is coverage reported, and it is
 * labelled `simulated`. A browser cannot turn a real login into a simulated one.
 */
export function customerCoverage(session: Session | undefined): CustomerCoverage {
  const state = session?.lastContext?.state;
  if (!session?.identity.simulated || state?.['simulatedProfile'] !== true) {
    return { helpDesk: 'unknown', source: 'none' };
  }
  const services = Array.isArray(state['services']) ? state['services'] : [];
  const hasHelpDesk = services.some((s) => typeof s === 'string' && /help\s*desk/i.test(s));
  return { helpDesk: hasHelpDesk ? 'included' : 'not_included', source: 'simulated' };
}
