import type { SuggestedPrompt } from './prompts.js';

/**
 * Demo-only answer cards with made-up numbers, showing what account-aware
 * answers could look like once Rallio data is connected. On only with
 * `sampleData: true` (the demo page). Nothing here reads or changes a Rallio
 * account, and every card is labelled "Sample data".
 *
 * Cards reuse the approved prototype's MCP card markup (`mcp-card`,
 * `mcp-grid`, `mcp-chart`…), restyled in `cards.css`.
 */

export type SampleKind = 'performance' | 'locations' | 'reviews' | 'schedule';

/** How-to questions always go to the Help Center. */
const HOW_TO = /^\s*(how (do|can|should|would) (i|we)|where (do|can|is) |can i |what does )/i;

const MATCHERS: Array<[SampleKind, RegExp]> = [
  ['reviews', /\bwhich reviews\b|\breviews? (need|needing|waiting|without)\b|\bunanswered reviews?\b|\breviews? to (reply|respond)/i],
  ['schedule', /\bwhat('s| is) (scheduled|coming up|going out)\b|\bupcoming posts?\b|\bscheduled (for )?(this|next) week\b/i],
  ['locations', /\bcompare (my )?locations\b|\bwhich locations?\b|\blocations? (need|needing) attention\b|\brank (my )?locations\b/i],
  ['performance', /\bhow (are|is|did|have) (my|our|we)\b.*\b(doing|performing|do|done|perform)\b|\bperformance\b|\bhow am i doing\b/i],
];

export function matchSample(text: string): SampleKind | undefined {
  if (HOW_TO.test(text)) return undefined;
  return MATCHERS.find(([, pattern]) => pattern.test(text))?.[0];
}

/** One sample question per page, shown first among the suggestions. */
export function samplePromptFor(page: { route?: string; title?: string } | undefined): SuggestedPrompt | undefined {
  const key = `${page?.title ?? ''} ${page?.route ?? ''}`;
  if (/review/i.test(key)) return ['star', 'Which reviews need a reply?'];
  if (/calendar|schedul/i.test(key)) return ['calendar', 'What’s scheduled this week?'];
  if (/overview|analytic|report|dashboard|^\s*\/?\s*$/i.test(key)) return ['chart', 'How are my locations doing?'];
  return undefined;
}

export const SAMPLE_LEADS: Record<SampleKind, string> = {
  performance:
    'Over the last 30 days your 12 locations published 86 posts, and engagement rose 18%. Downtown is leading; Northgate is falling behind.',
  locations: 'Downtown leads on engagement. Northgate needs attention: it posted least this month and has 3 reviews waiting for a reply.',
  reviews: '3 reviews are waiting for a reply, 2 of them at Northgate. I drafted a reply to the lowest-rated one for you to check.',
  schedule: '4 posts are scheduled for the next 7 days.',
};

const WEEKLY_ENGAGEMENT = [640, 660, 690, 722, 700, 780, 820, 900];

const LOCATIONS = [
  { name: 'Downtown', posts: 22, engagement: 1120, rating: 4.8 },
  { name: 'Westside', posts: 19, engagement: 860, rating: 4.7 },
  { name: 'Lakeview', posts: 18, engagement: 640, rating: 4.6 },
  { name: 'Riverside', posts: 16, engagement: 470, rating: 4.6 },
  { name: 'Northgate', posts: 11, engagement: 190, rating: 4.1, attention: true },
];

const REVIEWS = [
  {
    author: 'Maria G.',
    stars: 2,
    where: 'Northgate · Google · 2 days ago',
    text: 'Waited 25 minutes past our appointment and nobody told us why. The staff were friendly once we were seen.',
    draft:
      'Hi Maria, thank you for telling us, and we’re sorry about the wait. That’s not the visit we want for you. We’ve shared this with the Northgate team and would love to make it right: please reach us at northgate@example.com.',
  },
  { author: 'Alicia R.', stars: 3, where: 'Northgate · Google · 4 days ago', text: 'Good service, but the parking situation is rough on weekends.' },
  { author: 'Devon P.', stars: 4, where: 'Riverside · Facebook · 5 days ago', text: 'Easy booking and a great team. Would love evening hours.' },
];

const SCHEDULE = [
  { inDays: 1, time: '9:00 AM', title: 'Holiday hours reminder', where: 'Facebook, Instagram · All 12 locations' },
  { inDays: 2, time: '12:30 PM', title: 'Customer spotlight: Lakeview', where: 'Instagram · Lakeview' },
  { inDays: 3, time: '10:00 AM', title: 'Gift card promo', where: 'Facebook, Google · All 12 locations' },
  { inDays: 5, time: '11:00 AM', title: 'Weekend giveaway', where: 'Instagram, Facebook · 5 locations' },
];

const esc = (text: string): string =>
  text.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

const thousands = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : String(n));

const dayFromNow = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date;
};

const head = (eyebrow: string, title: string, meta: string) =>
  `<div class="sample-head"><div class="eyebrow">${esc(eyebrow)}</div><span class="sample-tag">Sample data</span></div><h3>${esc(title)}</h3><div class="mcp-meta">${esc(meta)}</div>`;

const stars = (n: number) =>
  `<span aria-label="${n} out of 5 stars" class="stars" role="img">${'★'.repeat(n)}<span class="off">${'★'.repeat(5 - n)}</span></span>`;

function performance(): string {
  const max = Math.max(...WEEKLY_ENGAGEMENT) * 1.08;
  const firstWeek = dayFromNow(-7 * (WEEKLY_ENGAGEMENT.length - 1) - ((new Date().getDay() + 6) % 7));
  const metric = (label: string, value: string, change: string, down = false) =>
    `<div class="mcp-metric"><span>${esc(label)}</span><strong>${esc(value)}</strong><em${down ? ' class="down"' : ''}>${esc(change)}</em></div>`;
  return `${head('Social performance', 'Last 30 days', 'All 12 locations · Facebook, Instagram, Google')}<div class="mcp-grid">${metric('Posts published', '86', '↑ 12% vs prior 30 days')}${metric('Engagement', '3.2k', '↑ 18% vs prior 30 days')}${metric('New reviews', '38', '↑ 5 vs prior 30 days')}${metric('Average rating', '4.6', '↓ 0.1 vs prior 30 days', true)}</div><div class="mcp-meta">Weekly engagement</div><div aria-label="Weekly engagement for the last 8 weeks, rising from ${WEEKLY_ENGAGEMENT[0]} to ${WEEKLY_ENGAGEMENT[WEEKLY_ENGAGEMENT.length - 1]}" class="mcp-chart" role="img">${WEEKLY_ENGAGEMENT.map((v) => `<div style="height:${Math.round((v / max) * 100)}%" title="${v} engagements"></div>`).join('')}</div><div class="mcp-labels"><span>Week of ${esc(firstWeek.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }))}</span><span>This week</span></div><div class="mcp-actions"><button data-ask="Compare my locations" type="button">Compare locations</button><button data-ask="Which reviews need a reply?" type="button">Reviews to reply to</button></div>`;
}

function locations(): string {
  const top = Math.max(...LOCATIONS.map((l) => l.engagement));
  const rows = LOCATIONS.map(
    (l) =>
      `<tr${l.attention ? ' class="attention"' : ''}><td>${esc(l.name)}${l.attention ? '<span class="flag">Needs attention</span>' : ''}</td><td>${l.posts}</td><td><span class="cellbar"><span class="track"><i style="width:${Math.max(4, Math.round((l.engagement / top) * 100))}%"></i></span>${thousands(l.engagement)}</span></td><td>${l.rating.toFixed(1)}</td></tr>`,
  ).join('');
  return `${head('Location comparison', 'Last 30 days', 'Top 4 of 12 locations, and the one that needs attention')}<table class="sample-table"><thead><tr><th>Location</th><th>Posts</th><th>Engagement</th><th>Rating</th></tr></thead><tbody>${rows}</tbody></table><div class="mcp-row"><span>Northgate</span><strong>11 posts (average 18) · 3 reviews waiting</strong></div><div class="mcp-actions"><button data-ask="Which reviews need a reply?" type="button">See reviews waiting for a reply</button></div>`;
}

function reviews(): string {
  const [first, ...rest] = REVIEWS;
  const top = (r: (typeof REVIEWS)[number]) =>
    `<div class="review-top">${stars(r.stars)}<strong>${esc(r.author)}</strong><span class="review-meta">${esc(r.where)}</span></div><p>${esc(r.text)}</p>`;
  return `${head('Reviews waiting for a reply', '3 reviews', 'All locations · Google & Facebook')}<div class="review">${top(first!)}<div class="draft"><div class="draft-label">Drafted reply</div><p data-draft="">${esc(first!.draft!)}</p></div><div class="mcp-actions"><button class="primary" data-approve="" type="button">Approve reply</button><button data-edit="" type="button">Edit</button></div><div class="mcp-result" hidden="">Approved for the demo. With Rallio data connected, this reply posts to Google.</div></div>${rest.map((r) => `<div class="review compact">${top(r)}</div>`).join('')}`;
}

function schedule(): string {
  const items = SCHEDULE.map((p) => {
    const date = dayFromNow(p.inDays);
    return `<li><div class="when"><strong>${esc(date.toLocaleDateString('en-US', { weekday: 'short' }))}</strong><span>${date.getDate()}</span></div><div class="what"><strong>${esc(p.title)}</strong><span>${esc(`${p.time} · ${p.where}`)}</span></div></li>`;
  }).join('');
  return `${head('Scheduled posts', 'Next 7 days', 'All locations · 4 posts')}<ul class="schedule">${items}</ul>`;
}

const CARDS: Record<SampleKind, () => string> = { performance, locations, reviews, schedule };

/** Card markup. Buttons carry `data-ask`, `data-approve` or `data-edit` for the widget to wire. */
export const sampleCardHtml = (kind: SampleKind): string => CARDS[kind]();
