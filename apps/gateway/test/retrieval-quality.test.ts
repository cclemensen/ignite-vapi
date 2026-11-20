import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadKnowledge, searchKnowledge } from '../src/knowledge.js';

/**
 * Keyword-retrieval quality baseline. Metrics may only go up; a case that was in
 * the top 5 must stay there. After an intentional ranking or corpus change, run
 * `UPDATE_RETRIEVAL_BASELINE=1 pnpm --filter @ignite/agent-gateway test` and commit the new baseline.
 */

const here = dirname(fileURLToPath(import.meta.url));
const KNOWLEDGE_DIR = resolve(here, '../../../knowledge');
const CASES_PATH = resolve(here, 'fixtures/retrieval-cases.json');
const BASELINE_PATH = resolve(here, 'fixtures/retrieval-baseline.json');
const TOP_K = 5;

interface RetrievalCase {
  brand: string | null;
  query: string;
  expect: string;
  golden?: boolean;
  domain?: 'support' | 'onboarding' | 'all';
}

interface Baseline {
  topK: number;
  cases: number;
  hitAt1: number;
  hitAt3: number;
  hitAt5: number;
  mrr: number;
  /** 1-based rank of the expected chunk per query, or null when outside the top K. */
  ranks: Record<string, number | null>;
}

const caseKey = (c: RetrievalCase) => `${c.brand ?? 'unknown'} | ${c.query}`;
const round = (n: number) => Math.round(n * 1000) / 1000;

let cases: RetrievalCase[] = [];

before(async () => {
  // Draft Help Desk / Socius CS and proposed Unified Intake articles are part of
  // the Phase 2–4 benchmark. Brand filters keep brand corpora isolated; proposed
  // content is universal and is only asserted via dedicated intake cases.
  await loadKnowledge({ dir: KNOWLEDGE_DIR, includeDemo: false, includeDraft: true, includeProposed: true });
  cases = (JSON.parse(await readFile(CASES_PATH, 'utf8')) as { cases: RetrievalCase[] }).cases;
});

function measure(): Baseline {
  const ranks: Record<string, number | null> = {};
  let hit1 = 0;
  let hit3 = 0;
  let hit5 = 0;
  let reciprocal = 0;

  for (const c of cases) {
    const { chunks } = searchKnowledge(c.query, {
      brands: c.brand ? [c.brand] : [],
      topK: TOP_K,
      domain: c.domain ?? (c.brand ? 'support' : 'onboarding'),
    });
    const index = chunks.findIndex((chunk) => chunk.id === c.expect || chunk.id.startsWith(`${c.expect}-`));
    const rank = index === -1 ? null : index + 1;
    ranks[caseKey(c)] = rank;
    if (rank === null) continue;
    if (rank <= 1) hit1 += 1;
    if (rank <= 3) hit3 += 1;
    if (rank <= 5) hit5 += 1;
    reciprocal += 1 / rank;
  }

  const n = cases.length;
  return { topK: TOP_K, cases: n, hitAt1: round(hit1 / n), hitAt3: round(hit3 / n), hitAt5: round(hit5 / n), mrr: round(reciprocal / n), ranks };
}

test('retrieval quality does not regress below the recorded baseline', async (t) => {
  const current = measure();
  t.diagnostic(`hit@1=${current.hitAt1} hit@3=${current.hitAt3} hit@5=${current.hitAt5} mrr=${current.mrr} over ${current.cases} cases`);
  for (const [key, rank] of Object.entries(current.ranks)) t.diagnostic(`  ${rank ?? 'miss'}\t${key}`);

  if (process.env['UPDATE_RETRIEVAL_BASELINE'] === '1') {
    await writeFile(BASELINE_PATH, `${JSON.stringify(current, null, 2)}\n`, 'utf8');
    t.diagnostic(`baseline written to ${BASELINE_PATH}`);
    return;
  }

  const baseline = JSON.parse(await readFile(BASELINE_PATH, 'utf8')) as Baseline;
  for (const metric of ['hitAt1', 'hitAt3', 'hitAt5', 'mrr'] as const) {
    assert.ok(current[metric] >= baseline[metric], `${metric} regressed: ${current[metric]} < baseline ${baseline[metric]}`);
  }
  for (const [key, rank] of Object.entries(baseline.ranks)) {
    if (rank === null) continue;
    assert.notEqual(current.ranks[key] ?? null, null, `"${key}" dropped out of the top ${TOP_K} (baseline rank ${rank})`);
  }
});

test('golden questions retrieve their expected article in the top 5', () => {
  const { ranks } = measure();
  const misses = cases.filter((c) => c.golden && ranks[caseKey(c)] === null).map(caseKey);
  assert.deepEqual(misses, []);
});
