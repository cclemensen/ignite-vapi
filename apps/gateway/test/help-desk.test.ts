import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import { before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadKnowledge, searchKnowledge } from '../src/knowledge.js';

const KNOWLEDGE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../../knowledge');
const BRAND = 'ignite-visibility';

describe('Help Desk corpus (Phase 2 drafts)', () => {
  before(async () => {
    await loadKnowledge({ dir: KNOWLEDGE_DIR, includeDemo: false, includeDraft: true, includeProposed: false });
  });

  test('customer Help Desk articles are brand-scoped and draft-gated in', () => {
    const result = searchKnowledge('What does the Help Desk support?', { brands: [BRAND], domain: 'support' });
    assert.ok(result.chunks.some((c) => c.id.includes('ignite-help-desk-customer')));
    assert.ok(result.chunks.every((c) => c.brands?.includes(BRAND) || c.brands?.includes('all')));
    assert.ok(result.chunks.every((c) => c.knowledgeType === 'customer'));
  });

  test('out-of-scope and urgent guidance retrieve for the Help Desk brand', () => {
    const out = searchKnowledge('Is a full website redesign Help Desk or a project?', { brands: [BRAND] });
    assert.ok(out.chunks.some((c) => /out of scope|Separate Project|redesign/i.test(`${c.title} ${c.body}`)));
    const urgent = searchKnowledge('When is a Help Desk request urgent?', { brands: [BRAND] });
    assert.ok(urgent.chunks.some((c) => /urgent/i.test(`${c.title} ${c.body}`)));
  });

  test('operational Help Desk guidance is not returned as customer knowledge', () => {
    const customer = searchKnowledge('How does the Help Desk PM assess urgency?', { brands: [BRAND] });
    assert.ok(!customer.chunks.some((c) => c.knowledgeType === 'operational'));
    const operational = searchKnowledge('How does the Help Desk PM assess urgency?', {
      brands: [BRAND],
      knowledgeType: 'operational',
    });
    assert.ok(operational.chunks.some((c) => c.id.includes('operational')));
    assert.ok(operational.chunks.every((c) => c.knowledgeType === 'operational'));
  });

  test('eligibility, portal, and approval guidance retrieve for the Help Desk brand', () => {
    const eligible = searchKnowledge('Who is eligible for Help Desk support?', { brands: [BRAND] });
    assert.ok(eligible.chunks.some((c) => /eligib/i.test(c.title) && /franchise and multi-location/i.test(c.body)));
    const portal = searchKnowledge('Where do I submit a Help Desk request?', { brands: [BRAND] });
    assert.ok(portal.chunks.some((c) => /Help Desk portal/.test(c.body)));
    const approval = searchKnowledge('Will I need to approve changes before they go live?', { brands: [BRAND] });
    assert.ok(approval.chunks.some((c) => /approval/i.test(c.title)));
  });

  test('production gates exclude Help Desk drafts', async () => {
    await loadKnowledge({ dir: KNOWLEDGE_DIR, includeDemo: false, includeDraft: false, includeProposed: false });
    const result = searchKnowledge('What does the Help Desk support?', { brands: [BRAND] });
    assert.ok(!result.chunks.some((c) => c.id.includes('ignite-help-desk')));
  });
});
