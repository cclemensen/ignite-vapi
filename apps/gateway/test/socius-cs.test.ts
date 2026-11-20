import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import { before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadKnowledge, searchKnowledge } from '../src/knowledge.js';

const KNOWLEDGE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../../knowledge');

const SOCIUS = 'socius';
const MH = 'legacy-market-hardware';
const JM = 'legacy-jimmy-marketing';
const QIIGO = 'legacy-qiigo';

describe('Socius CS and legacy brand corpora (Phase 3 drafts)', () => {
  before(async () => {
    await loadKnowledge({ dir: KNOWLEDGE_DIR, includeDemo: false, includeDraft: true, includeProposed: false });
  });

  test('Socius customer profile and site-edit content retrieve for Socius only', () => {
    const result = searchKnowledge('What kinds of Socius customers are there franchise multi location?', {
      brands: [SOCIUS],
    });
    assert.ok(result.chunks.some((c) => c.id.includes('socius-customer')));
    assert.ok(result.chunks.every((c) => c.brands?.every((b) => b === SOCIUS || b === 'all')));
    assert.ok(!result.chunks.some((c) => (c.brands ?? []).includes(MH)));
  });

  test('Market Hardware cancellation steps do not appear for Jimmy Marketing', () => {
    const mh = searchKnowledge('cancellation confirmation call domain release transfer CPQ', { brands: [MH] });
    assert.ok(mh.chunks.some((c) => c.id.startsWith('legacy-market-hardware-customer-cancellations')));
    assert.ok(mh.chunks.some((c) => /cancellation confirmation|domain release/i.test(`${c.title} ${c.body}`)));

    const jm = searchKnowledge('cancellation confirmation call domain release transfer CPQ', { brands: [JM] });
    assert.ok(
      !jm.chunks.some((c) => c.id.startsWith('legacy-market-hardware-')),
      'JM brand filter must not return Market Hardware chunks',
    );
    assert.ok(
      !jm.chunks.some((c) => /cancellation confirmation call/i.test(c.body) && /domain release/i.test(c.body)),
      'JM corpus must not copy the MH-only cancellation process',
    );
  });

  test('Jimmy Marketing vertical profile retrieves dentists podiatrists chiropractors', () => {
    const result = searchKnowledge('dentists podiatrists chiropractors Jimmy Marketing customers', { brands: [JM] });
    assert.ok(result.chunks.some((c) => /dentist|podiatrist|chiropractor/i.test(`${c.title} ${c.body}`)));
    assert.ok(result.chunks.every((c) => c.brands?.every((b) => b === JM || b === 'all')));
  });

  test('Qiigo budget and card-declined topics stay on Qiigo brand', () => {
    const result = searchKnowledge('Qiigo paid budget increases decreases card declined', { brands: [QIIGO] });
    assert.ok(result.chunks.some((c) => /budget|card declined/i.test(`${c.title} ${c.body}`)));
    assert.ok(!result.chunks.some((c) => (c.brands ?? []).includes(SOCIUS)));
  });

  test('Help Desk SLA language is not returned for Socius brands', () => {
    for (const brand of [SOCIUS, MH, JM, QIIGO]) {
      const result = searchKnowledge('Help Desk 3 business days SLA ticket', { brands: [brand] });
      assert.ok(
        !result.chunks.some((c) => c.id.includes('ignite-help-desk')),
        `${brand} search returned Help Desk chunks`,
      );
    }
  });

  test('operational CS workflows are excluded from customer searches', () => {
    const customer = searchKnowledge('DocuSign Salesforce CPQ site edit payment triage queues', { brands: [SOCIUS] });
    assert.ok(customer.chunks.every((c) => c.knowledgeType === 'customer'));
    const operational = searchKnowledge('DocuSign Salesforce CPQ triage queues', {
      brands: [SOCIUS],
      knowledgeType: 'operational',
    });
    assert.ok(operational.chunks.some((c) => c.knowledgeType === 'operational'));
  });

  test('production gates exclude all Socius CS drafts', async () => {
    await loadKnowledge({ dir: KNOWLEDGE_DIR, includeDemo: false, includeDraft: false, includeProposed: false });
    for (const brand of [SOCIUS, MH, JM, QIIGO]) {
      const result = searchKnowledge('site edits offboarding customers', { brands: [brand] });
      assert.ok(
        !result.chunks.some((c) =>
          ['socius-', 'legacy-market-hardware-', 'legacy-jimmy-marketing-', 'legacy-qiigo-'].some((p) =>
            c.id.startsWith(p),
          ),
        ),
        `${brand} draft content leaked into production index`,
      );
    }
  });
});
