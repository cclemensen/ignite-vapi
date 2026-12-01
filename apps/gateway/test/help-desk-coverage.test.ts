import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { HostIdentity, PageContext } from '@ignite/agent-contract';
import { customerCoverage } from '../src/coverage.js';
import type { Session } from '../src/sessions.js';

const session = (identity: HostIdentity, state?: Record<string, unknown>): Session => ({
  id: 'sess_test',
  product: 'onboarding',
  identity,
  threads: new Map(),
  transcript: [],
  escalated: false,
  createdAt: 0,
  updatedAt: 0,
  ...(state ? { lastContext: { product: 'onboarding', page: { route: '/' }, user: { id: identity.userId }, state } as PageContext } : {}),
});

describe('Help Desk coverage (mock eligibility)', () => {
  test('a demo login with Help Desk ticked is included (simulated)', () => {
    const s = session({ userId: 'sim_user_iv_3003', simulated: true }, { simulatedProfile: true, services: ['Help Desk', 'Website'] });
    assert.deepEqual(customerCoverage(s), { helpDesk: 'included', source: 'simulated' });
  });

  test('a demo login without Help Desk is not_included (simulated)', () => {
    const s = session({ userId: 'sim_user_fsr_1001', simulated: true }, { simulatedProfile: true, services: ['Paid Media'] });
    assert.deepEqual(customerCoverage(s), { helpDesk: 'not_included', source: 'simulated' });
  });

  test('a real login is always unknown, whatever the browser claims', () => {
    const s = session({ userId: 'user_real' }, { simulatedProfile: true, services: ['Help Desk'] });
    assert.deepEqual(customerCoverage(s), { helpDesk: 'unknown', source: 'none' });
  });

  test('no session is unknown', () => {
    assert.deepEqual(customerCoverage(undefined), { helpDesk: 'unknown', source: 'none' });
  });
});
