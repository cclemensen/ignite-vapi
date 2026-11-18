import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import { before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadKnowledge, searchKnowledge } from '../src/knowledge.js';

const KNOWLEDGE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../../knowledge');

describe('Unified Rallio Intake (Phase 4 proposed)', () => {
  test('production gates exclude proposed intake content', async () => {
    const report = await loadKnowledge({
      dir: KNOWLEDGE_DIR,
      includeDemo: false,
      includeDraft: false,
      includeProposed: false,
    });
    assert.ok(report.stats.excluded.proposed > 0);
    const result = searchKnowledge('Unified Rallio intake form Area of Support Salesforce Case', {
      brands: ['five-star-rated'],
      domain: 'support',
    });
    assert.ok(!result.chunks.some((c) => c.id.includes('rallio-intake')));
  });

  test('draft-only is not enough — proposed stays excluded without the proposed gate', async () => {
    await loadKnowledge({
      dir: KNOWLEDGE_DIR,
      includeDemo: false,
      includeDraft: true,
      includeProposed: false,
    });
    const result = searchKnowledge('Rallio request portal Salesforce routing queue', { domain: 'all' });
    assert.ok(!result.chunks.some((c) => c.id.includes('rallio-intake')));
  });

  test('with proposed+draft gates open, taxonomy retrieves and stays labeled proposed', async () => {
    await loadKnowledge({
      dir: KNOWLEDGE_DIR,
      includeDemo: false,
      includeDraft: true,
      includeProposed: true,
    });
    const areas = searchKnowledge('Area of Support Website Support Billing Cancellation request types', {
      domain: 'support',
    });
    assert.ok(areas.chunks.some((c) => c.id.includes('rallio-intake-customer-proposed-areas')));
    assert.ok(areas.chunks.every((c) => !c.id.includes('rallio-intake') || /proposed/i.test(c.id) || /proposed/i.test(c.body)));

    const operational = searchKnowledge('Brand Account Area of Support Request Type Salesforce Queue', {
      knowledgeType: 'operational',
      domain: 'support',
    });
    assert.ok(operational.chunks.some((c) => c.id.includes('rallio-intake-operational-proposed-routing')));
    assert.ok(operational.chunks.every((c) => c.knowledgeType === 'operational'));
  });

  test('customer search does not return operational routing maps', async () => {
    await loadKnowledge({
      dir: KNOWLEDGE_DIR,
      includeDemo: false,
      includeDraft: true,
      includeProposed: true,
    });
    const customer = searchKnowledge('Help Desk Queue Billing CS Queue routing map', { domain: 'support' });
    assert.ok(!customer.chunks.some((c) => c.knowledgeType === 'operational'));
  });
});
