import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { before, describe, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  loadKnowledge,
  parseFrontmatter,
  resolveKnowledgeBrands,
  searchKnowledge,
  type KnowledgeLoadReport,
} from '../src/knowledge.js';

const here = dirname(fileURLToPath(import.meta.url));
const FIXTURE_DIR = resolve(here, 'fixtures/knowledge');
const PRODUCTION_GATES = { includeDemo: false, includeDraft: false, includeProposed: false } as const;

const bodies = (result: { chunks: Array<{ body: string }> }) => result.chunks.map((c) => c.body.split(':')[0]);

describe('frontmatter', () => {
  test('parses JSON-quoted values, bare values, and both list styles', () => {
    const { data, body } = parseFrontmatter(
      ['---', 'title: "Hello: world"', 'state: proposed', 'brands: [five-star-rated, best-pick-reports]', 'services: ["seo", "ppc"]', '---', '', '# Body'].join('\n'),
    );
    assert.equal(data['title'], 'Hello: world');
    assert.equal(data['state'], 'proposed');
    assert.deepEqual(data['brands'], ['five-star-rated', 'best-pick-reports']);
    assert.deepEqual(data['services'], ['seo', 'ppc']);
    assert.equal(body.trim(), '# Body');
  });

  test('returns content untouched when there is no frontmatter', () => {
    assert.deepEqual(parseFrontmatter('# Title\n').data, {});
  });
});

describe('loading and production gates', () => {
  let report: KnowledgeLoadReport;
  before(async () => {
    report = await loadKnowledge({ dir: FIXTURE_DIR, ...PRODUCTION_GATES });
  });

  test('excludes demo, draft, proposed, and invalid content at load', () => {
    assert.deepEqual(report.stats.excluded, { demo: 1, draft: 1, proposed: 1, invalid: 2 });
    assert.equal(report.stats.entries, 5);
  });

  test('reports files with missing or unknown metadata instead of guessing', () => {
    assert.ok(report.warnings.some((w) => w.startsWith('unlabeled.md') && w.includes('missing brands')));
    assert.ok(report.warnings.some((w) => w.startsWith('fsr/bad-brand.md') && w.includes('unknown brand')));
  });

  test('skips uppercase documentation files', () => {
    const all = searchKnowledge('heading never indexed', { brands: ['five-star-rated'] });
    assert.equal(all.chunks.length, 0);
  });

  test('gated content is unreachable with any brand, type, or domain', () => {
    for (const brands of [[], ['five-star-rated'], ['best-pick-reports']]) {
      for (const knowledgeType of ['customer', 'operational'] as const) {
        const result = searchKnowledge('lead dispute acme unified intake draft', { brands, knowledgeType, topK: 5 });
        const tags = bodies(result);
        for (const forbidden of ['DEMO', 'DRAFT', 'PROPOSED', 'UNLABELED', 'BAD-BRAND']) {
          assert.ok(!tags.includes(forbidden), `${forbidden} leaked for brands=${brands.join(',')} type=${knowledgeType}`);
        }
      }
    }
  });

  test('gates can be opened explicitly for local/staging review', async () => {
    const open = await loadKnowledge({ dir: FIXTURE_DIR, includeDemo: true, includeDraft: true, includeProposed: true });
    assert.deepEqual(open.stats.excluded, { demo: 0, draft: 0, proposed: 0, invalid: 2 });
    assert.ok(bodies(searchKnowledge('unified intake routing', { topK: 5 })).includes('PROPOSED'));
    await loadKnowledge({ dir: FIXTURE_DIR, ...PRODUCTION_GATES });
  });
});

describe('brand-aware retrieval', () => {
  before(async () => {
    await loadKnowledge({ dir: FIXTURE_DIR, ...PRODUCTION_GATES });
  });

  test('unknown brand returns only universal entries and asks for clarification', () => {
    const result = searchKnowledge('submit a lead dispute');
    assert.deepEqual(bodies(result), ['UNIVERSAL']);
    assert.equal(result.brandClarificationRequired, true);
    assert.deepEqual([...(result.candidateBrands ?? [])].sort(), ['Best Pick Reports', 'Five Star Rated']);
    assert.deepEqual(result.brandContext, { brands: [], source: 'none' });
  });

  test('support domain excludes onboarding by default', () => {
    const support = searchKnowledge('google ads customer id');
    assert.ok(!bodies(support).includes('ONBOARDING'));
  });

  test('onboarding domain isolates onboarding content', () => {
    const result = searchKnowledge('google ads customer id', { domain: 'onboarding' });
    assert.equal(result.brandClarificationRequired, undefined);
    assert.deepEqual(bodies(result), ['ONBOARDING']);
  });

  test('known brand returns that brand plus universal, never another brand', () => {
    const fsr = bodies(searchKnowledge('submit a lead dispute', { brands: ['five-star-rated'] }));
    assert.ok(fsr.includes('FSR-ONLY'));
    assert.ok(!fsr.includes('BPR-ONLY'));
    const bpr = bodies(searchKnowledge('submit a lead dispute', { brands: ['best-pick-reports'] }));
    assert.ok(bpr.includes('BPR-ONLY'));
    assert.ok(!bpr.includes('FSR-ONLY'));
  });

  test('operational guidance is excluded unless explicitly requested', () => {
    const customer = bodies(searchKnowledge('lead dispute approval routing', { brands: ['five-star-rated'] }));
    assert.ok(!customer.includes('OPERATIONAL'));
    const operational = searchKnowledge('lead dispute approval routing', { brands: ['five-star-rated'], knowledgeType: 'operational' });
    assert.deepEqual(bodies(operational), ['OPERATIONAL']);
    assert.equal(operational.chunks[0]?.knowledgeType, 'operational');
  });

  test('domain filter isolates onboarding content', () => {
    const onboarding = searchKnowledge('lead dispute google ads', { domain: 'onboarding', brands: ['five-star-rated'] });
    assert.deepEqual(bodies(onboarding), ['ONBOARDING']);
  });

  test('whole-token ranking ignores substring false positives', () => {
    const result = searchKnowledge('billing model', { brands: ['best-pick-reports'], domain: 'support' });
    assert.ok(!result.chunks.some((c) => /remodel/i.test(c.title) || /remodel/i.test(c.body)));
  });

  test('article title participates in ranking', () => {
    const result = searchKnowledge('submit a lead dispute', { brands: ['five-star-rated'] });
    assert.equal(result.chunks[0]?.articleTitle, 'FSR disputes');
  });

  test('returned chunks carry metadata for the agent', () => {
    const [top] = searchKnowledge('submit a lead dispute', { brands: ['five-star-rated'] }).chunks;
    assert.deepEqual(top?.brands, ['five-star-rated']);
    assert.equal(top?.domain, 'support');
    assert.equal(top?.sourceUrl, 'https://example.test/fsr/disputes');
  });
});

describe('brand resolution (filtering only, not authorization)', () => {
  before(async () => {
    await loadKnowledge({ dir: FIXTURE_DIR, ...PRODUCTION_GATES });
  });

  test('verified brands cannot be widened by host, argument, or query', () => {
    const result = resolveKnowledgeBrands({ verified: ['fsr'], host: ['bpr'], argument: 'Best Pick Reports', query: 'best pick question' });
    assert.deepEqual(result, { brands: ['five-star-rated'], source: 'verified' });
  });

  test('weaker signals can narrow a multi-brand verified identity', () => {
    const result = resolveKnowledgeBrands({ verified: ['five-star-rated', 'best-pick-reports'], argument: 'BPR' });
    assert.deepEqual(result, { brands: ['best-pick-reports'], source: 'verified' });
  });

  test('precedence without verified identity: host, then argument, then query', () => {
    assert.equal(resolveKnowledgeBrands({ host: ['fsr'], argument: 'bpr' }).source, 'host');
    assert.deepEqual(resolveKnowledgeBrands({ argument: 'Best Pick', query: 'five star rated' }), { brands: ['best-pick-reports'], source: 'argument' });
    assert.deepEqual(resolveKnowledgeBrands({ query: 'How do I dispute a Five Star Rated lead?' }), { brands: ['five-star-rated'], source: 'query' });
  });

  test('unknown values and ambiguous short aliases in free text are ignored', () => {
    assert.deepEqual(resolveKnowledgeBrands({ argument: 'Acme', host: ['nope'] }), { brands: [], source: 'none' });
    assert.deepEqual(resolveKnowledgeBrands({ query: 'mh is my company' }), { brands: [], source: 'none' });
    assert.deepEqual(resolveKnowledgeBrands({ argument: 'MH' }), { brands: ['legacy-market-hardware'], source: 'argument' });
  });
});

describe('production configuration', () => {
  const envModule = pathToFileURL(resolve(here, '../src/env.ts')).href;
  const runAssert = (extraEnv: Record<string, string>) =>
    execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', `import(${JSON.stringify(envModule)}).then((m) => m.assertDeployableConfig())`], {
      cwd: resolve(here, '..'),
      env: {
        PATH: process.env['PATH'] ?? '',
        NODE_ENV: 'production',
        VAPI_MOCK: 'false',
        VAPI_PRIVATE_KEY: 'test',
        HOST_JWT_SECRET: 'test',
        VAPI_TOOL_SECRET: 'test',
        ...extraEnv,
      },
      stdio: 'pipe',
    });

  test('boots with knowledge gates closed', () => {
    assert.doesNotThrow(() => runAssert({}));
  });

  for (const gate of ['KNOWLEDGE_INCLUDE_DEMO', 'KNOWLEDGE_INCLUDE_DRAFT', 'KNOWLEDGE_INCLUDE_PROPOSED']) {
    test(`refuses to boot with ${gate}=true`, () => {
      assert.throws(() => runAssert({ [gate]: 'true' }), new RegExp(`${gate} must be false in production`));
    });
  }
});
