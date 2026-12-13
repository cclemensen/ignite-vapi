import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import { before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { KnowledgeChunk } from '@ignite/agent-contract';
import { loadKnowledge, resolveKnowledgeBrands, searchKnowledge, type KnowledgeLoadReport } from '../src/knowledge.js';

const here = dirname(fileURLToPath(import.meta.url));
const KNOWLEDGE_DIR = resolve(here, '../../../knowledge');

const FSR = 'five-star-rated';
const BPR = 'best-pick-reports';

/** Every chunk is the requested brand's or universal — never another brand's. */
function assertBrandIsolated(chunks: KnowledgeChunk[], brand: string) {
  for (const chunk of chunks) {
    assert.ok(
      chunk.brands?.every((b) => b === brand || b === 'all'),
      `${chunk.id} (${chunk.brands?.join(',')}) leaked into a ${brand} search`,
    );
  }
}

/** Golden questions from knowledge/GOLDEN_QUESTIONS.md, run with the customer's brand known. */
const GOLDEN: Array<{ brand: string; query: string; expectIdPrefix: RegExp; expectText: RegExp[] }> = [
  {
    brand: FSR,
    query: 'How do I submit a lead dispute?',
    expectIdPrefix: /^five-star-rated-how-to-submit-a-lead-dispute-/,
    expectText: [/EverConnect Portal/, /Request Review/, /7 days/],
  },
  {
    brand: FSR,
    query: 'What is qualitative billing?',
    expectIdPrefix: /^five-star-rated-qualitative-billing-/,
    expectText: [/billable/i],
  },
  {
    brand: FSR,
    query: 'What is the qualification policy?',
    expectIdPrefix: /^five-star-rated-the-qualification-policy-/,
    expectText: [/qualif/i],
  },
  {
    brand: BPR,
    query: 'How do I submit a lead dispute?',
    expectIdPrefix: /^best-pick-reports-how-to-submit-a-lead-dispute-/,
    expectText: [/EverConnect Portal/],
  },
  {
    brand: BPR,
    query: 'How do I change my company service areas?',
    expectIdPrefix: /^best-pick-reports-company-service-areas-/,
    expectText: [/Areas Served/],
  },
  {
    brand: BPR,
    query: 'What is the qualification policy?',
    // GOLDEN_QUESTIONS.md expects "BPR qualification / verification requirements".
    expectIdPrefix: /^best-pick-reports-.*(qualification|verification)/,
    expectText: [/qualif|verif/i],
  },
];

describe('production corpus', () => {
  let report: KnowledgeLoadReport;
  before(async () => {
    report = await loadKnowledge({ dir: KNOWLEDGE_DIR, includeDemo: false, includeDraft: false, includeProposed: false });
  });

  test('every corpus file has valid metadata', () => {
    assert.deepEqual(report.warnings, []);
    assert.equal(report.stats.excluded.invalid, 0);
  });

  test('FSR, BPR, onboarding, and Rallio platform help are indexed', () => {
    assert.ok((report.stats.byBrand[FSR] ?? 0) > 100);
    assert.ok((report.stats.byBrand[BPR] ?? 0) > 100);
    assert.ok((report.stats.byDomain['onboarding'] ?? 0) > 20);
    assert.ok((report.stats.byBrand['all'] ?? 0) > 50, 'expected rallio-help [all] chunks');
  });

  test('Acme demo content is excluded from the production index', () => {
    assert.ok(report.stats.excluded.demo > 0);
    assert.equal(report.stats.byDomain['demo'], undefined);
    for (const query of ['Acme Home Services', 'Acme QBR CFO concerns', 'Phoenix vs Dallas performance']) {
      for (const brands of [[], [FSR], [BPR]]) {
        const ids = searchKnowledge(query, { brands }).chunks.map((c) => c.id);
        assert.ok(!ids.some((id) => id.startsWith('acme-')), `Acme leaked for "${query}"`);
      }
    }
  });

  test('proposed Unified Rallio Intake material is not indexed', () => {
    assert.ok((report.stats.excluded.proposed ?? 0) > 0);
    for (const brands of [[], [FSR], [BPR]]) {
      const chunks = searchKnowledge('Unified Rallio Intake Salesforce routing', { brands }).chunks;
      assert.ok(!chunks.some((c) => c.id.includes('rallio-intake')), 'proposed-state content reached the index');
      assert.ok(!chunks.some((c) => /Proposed future functionality/i.test(c.body)), 'proposed-state body reached the index');
    }
  });

  test('the Cloudflare "email protected" artifact is gone', () => {
    for (const brands of [[FSR], [BPR]]) {
      const chunks = searchKnowledge('email support contact', { brands, topK: 5 }).chunks;
      assert.ok(!chunks.some((c) => /email protected|cdn-cgi/i.test(c.body)));
    }
  });
});

describe('golden questions (backward compatibility)', () => {
  before(async () => {
    await loadKnowledge({ dir: KNOWLEDGE_DIR, includeDemo: false, includeDraft: false, includeProposed: false });
  });

  for (const { brand, query, expectIdPrefix, expectText } of GOLDEN) {
    test(`${brand}: ${query}`, () => {
      const result = searchKnowledge(query, { brands: [brand] });
      assert.ok(result.chunks.length > 0);
      assert.equal(result.brandClarificationRequired, undefined);
      assertBrandIsolated(result.chunks, brand);

      const hit = result.chunks.find((c) => expectIdPrefix.test(c.id));
      assert.ok(hit, `expected ${expectIdPrefix} in top 5, got ${result.chunks.map((c) => c.id).join(', ')}`);
      const text = result.chunks.map((c) => c.body).join('\n');
      for (const pattern of expectText) assert.match(text, pattern);
    });
  }

  test('naming the brand in the question resolves it without host context', () => {
    const query = 'How do I submit a Best Pick Reports lead dispute?';
    const { brands, source } = resolveKnowledgeBrands({ query });
    assert.deepEqual({ brands, source }, { brands: [BPR], source: 'query' });
    const result = searchKnowledge(query, { brands, brandSource: source });
    assertBrandIsolated(result.chunks, BPR);
    assert.ok(result.chunks.some((c) => c.id.startsWith('best-pick-reports-how-to-submit-a-lead-dispute-')));
  });
});

/** Universal Rallio platform help — brands: [all]. */
const RALLIO_GOLDEN: Array<{ query: string; expectIdPrefix: RegExp; expectText: RegExp[] }> = [
  {
    query: 'How do I create and schedule a social post in Rallio?',
    expectIdPrefix: /^rallio-help-.*(creating-a-post|create-and-schedule-a-post)/,
    expectText: [/post|schedul/i],
  },
  {
    query: 'How do I connect social accounts in the Rallio app?',
    expectIdPrefix: /^rallio-help-6985835-how-to-connect-your-social-accounts/,
    expectText: [/social/i],
  },
  {
    query: 'How do I manage my inbox in Rallio?',
    expectIdPrefix: /^rallio-help-.*(managing-your-inbox)/,
    expectText: [/inbox/i],
  },
];

describe('rallio platform help (brands: all)', () => {
  before(async () => {
    await loadKnowledge({ dir: KNOWLEDGE_DIR, includeDemo: false, includeDraft: false, includeProposed: false });
  });

  for (const { query, expectIdPrefix, expectText } of RALLIO_GOLDEN) {
    test(query, () => {
      const result = searchKnowledge(query, { topK: 5 });
      assert.ok(result.chunks.length > 0);
      for (const chunk of result.chunks) {
        assert.ok(chunk.brands?.includes('all') || chunk.brands?.includes(FSR) || chunk.brands?.includes(BPR));
      }
      const hit = result.chunks.find((c) => expectIdPrefix.test(c.id));
      assert.ok(hit, `expected ${expectIdPrefix} in top 5, got ${result.chunks.map((c) => c.id).join(', ')}`);
      const text = result.chunks.map((c) => c.body).join('\n');
      for (const pattern of expectText) assert.match(text, pattern);
    });
  }

  test('platform how-tos answer without a brand', () => {
    const result = searchKnowledge('How do I create and schedule a social post in Rallio?');
    assert.ok(result.chunks.some((c) => c.id.startsWith('rallio-help-')));
    for (const chunk of result.chunks) assert.deepEqual(chunk.brands, ['all']);
  });

  test('rallio corpus allowlist excludes other brands and onboarding', () => {
    const open = searchKnowledge('How do I submit a lead dispute?', { brands: [FSR], topK: 5 });
    assert.ok(open.chunks.some((c) => c.id.startsWith('five-star-rated-')), 'fixture: an open search still returns Five Star Rated');

    const limited = searchKnowledge('How do I submit a lead dispute?', { brands: [FSR], corpora: ['rallio-help'], topK: 5 });
    assert.ok(limited.chunks.every((c) => c.id.startsWith('rallio-help-')));
    assert.equal(limited.brandClarificationRequired, undefined);
    assert.ok(!limited.chunks.some((c) => c.id.startsWith('five-star-rated-') || c.id.startsWith('best-pick-reports-')));

    const onboarding = searchKnowledge('Where do I find my Google Ads customer ID?', {
      domain: 'onboarding',
      corpora: ['rallio-help'],
    });
    assert.ok(!onboarding.chunks.some((c) => c.id.startsWith('onboarding-')));
    assert.ok(onboarding.chunks.every((c) => c.id.startsWith('rallio-help-')));

    const post = searchKnowledge('How do I create and schedule a social post in Rallio?', { corpora: ['rallio-help'] });
    assert.ok(post.chunks.some((c) => c.id.startsWith('rallio-help-')));
  });
});

describe('unknown brand', () => {
  before(async () => {
    await loadKnowledge({ dir: KNOWLEDGE_DIR, includeDemo: false, includeDraft: false, includeProposed: false });
  });

  for (const { query } of GOLDEN) {
    test(`withholds brand content and asks: ${query}`, () => {
      const result = searchKnowledge(query);
      for (const chunk of result.chunks) assert.deepEqual(chunk.brands, ['all'], `${chunk.id} returned without a brand`);
      assert.equal(result.brandClarificationRequired, true);
      assert.ok(result.candidateBrands?.length);
    });
  }

  test('onboarding how-tos answer when domain is onboarding, without a brand', () => {
    const result = searchKnowledge('Where do I find my Google Ads customer ID?', { domain: 'onboarding' });
    assert.equal(result.chunks[0]?.id, 'onboarding-data-elements-google-ads-customer-id-cid');
    assert.equal(result.chunks[0]?.domain, 'onboarding');
  });

  test('default support search does not return onboarding entries', () => {
    const result = searchKnowledge('Google Ads customer ID', { brands: [FSR] });
    assert.ok(result.chunks.every((c) => c.domain !== 'onboarding'));
  });

  test('onboarding domain filter keeps onboarding results only', () => {
    const result = searchKnowledge('service areas', { domain: 'onboarding', brands: [BPR] });
    assert.ok(result.chunks.length > 0);
    assert.ok(result.chunks.every((c) => c.domain === 'onboarding'));
  });

  test('Meta and Microsoft Ads remain draft and excluded from production', () => {
    const result = searchKnowledge('Meta Business Manager Ad Account', { domain: 'onboarding' });
    assert.ok(!result.chunks.some((c) => /Meta Business Manager/i.test(c.title)));
  });
});
