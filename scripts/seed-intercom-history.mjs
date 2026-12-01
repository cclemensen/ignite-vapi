#!/usr/bin/env node
/**
 * Seeds past support conversations in the Intercom TEST workspace for a demo
 * (simulated, `sim_*`) customer, so `get_support_history` has something to find.
 *
 *   node --env-file=.env scripts/seed-intercom-history.mjs            # Alex Rivera (Five Star Rated preset)
 *   node --env-file=.env scripts/seed-intercom-history.mjs sim_user_bpr_2002 "Sam Okonkwo"
 *   ... --force    # seed again even if the contact already has conversations
 *
 * Uses INTERCOM_ACCESS_TOKEN (the TEST workspace token the Gateway uses) and
 * INTERCOM_ADMIN_ID (or the token's own admin). Refuses any external id that is
 * not `sim_*`, so it can never write onto a real customer's Intercom profile.
 *
 * Intercom stamps conversations with the time they are created; seeded threads
 * show today's date.
 */

const {
  INTERCOM_ACCESS_TOKEN,
  INTERCOM_ADMIN_ID,
  INTERCOM_API_BASE_URL = 'https://api.intercom.io',
  INTERCOM_API_VERSION = '2.11',
} = process.env;

const args = process.argv.slice(2).filter((a) => a !== '--force');
const force = process.argv.includes('--force');
// Default: the Developer panel's Five Star Rated preset (account sim_fsr_1001 → user sim_user_fsr_1001).
const externalId = args[0] ?? 'sim_user_fsr_1001';
const name = args[1] ?? 'Alex Rivera';

const fail = (message) => {
  console.error(`\n✗ ${message}\n`);
  process.exit(1);
};

if (!INTERCOM_ACCESS_TOKEN) fail('INTERCOM_ACCESS_TOKEN is required (Rallio [TEST] workspace). Run with --env-file=.env.');
if (!externalId.startsWith('sim_')) fail(`Refusing to seed "${externalId}": only simulated sim_* customers can be seeded.`);

async function call(method, path, body) {
  const response = await fetch(`${INTERCOM_API_BASE_URL}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${INTERCOM_ACCESS_TOKEN}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'Intercom-Version': INTERCOM_API_VERSION,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  if (!response.ok) fail(`Intercom ${method} ${path} → ${response.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : {};
}

const html = (text) =>
  text
    .split('\n')
    .map((line) => `<p>${line.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') || '<br>'}</p>`)
    .join('');

/** Past threads for a Five Star Rated customer — mirrors topics in the FSR help corpus. */
const THREADS = [
  {
    opening: "Hi — I got charged for a lead last Tuesday that was a duplicate of one from the week before. Same homeowner, same job. Can I get that credited?",
    turns: [
      ['admin', "Thanks Alex — I found both leads. The second one is a duplicate, so I've submitted a lead dispute on your behalf. You'll see the credit on your next invoice."],
      ['user', 'Great, thank you. Do I need to do anything else?'],
      ['admin', "Nothing else needed. For future duplicates you can dispute them yourself from the lead in your portal — Lead details → Dispute lead. Disputes need to be filed within 30 days."],
    ],
    note: 'Credited 1 duplicate lead. Customer was not aware of self-serve dispute flow.',
  },
  {
    opening: "My Facebook page keeps disconnecting from Rallio. I reconnect it and a few days later posts stop going out again.",
    turns: [
      ['admin', "Sorry about that. This usually happens when the person who connected the page loses admin access on Facebook, or their Facebook password changes. Can you check that you're still a full admin of the page in Meta Business Suite?"],
      ['user', 'I was only an editor. Our office manager is the admin.'],
      ['admin', "That's the cause. Ask your office manager to connect the page from Settings → Social Profiles while signed in as the page admin. After that it should stay connected."],
      ['user', 'She reconnected it this morning. Posts are going out again. Thanks!'],
    ],
    note: 'Page connected by an editor — needs a full admin. Resolved.',
  },
  {
    opening: 'Why did my invoice go up this month? It was about $40 higher than usual.',
    turns: [
      ['admin', "Hi Alex — the difference is the print-cost adjustment for paper and postage that started this quarter. It's applied to every Five Star Rated member, not just your account."],
      ['user', 'Ok, makes sense. Is it permanent?'],
      ['admin', "It's reviewed each quarter. If costs come down, the adjustment will too. I've noted that you asked so your account manager can follow up at your next review."],
    ],
    note: 'Invoice question — print/postage adjustment. Customer asked whether it is permanent.',
  },
];

const me = INTERCOM_ADMIN_ID ? { id: INTERCOM_ADMIN_ID } : await call('GET', '/me');
const adminId = String(me.id);

const found = await call('POST', '/contacts/search', { query: { field: 'external_id', operator: '=', value: externalId } });
let contactId = found.data?.[0]?.id;
if (!contactId) {
  // No email: a simulated customer must never collide with a real contact.
  const created = await call('POST', '/contacts', { role: 'user', external_id: externalId, name });
  contactId = created.id;
  console.log(`Created contact ${contactId} (${name}, external_id ${externalId})`);
} else {
  console.log(`Using existing contact ${contactId} (external_id ${externalId})`);
}

const existing = await call('POST', '/conversations/search', {
  query: { field: 'contact_ids', operator: '=', value: contactId },
  pagination: { per_page: 20 },
});
if ((existing.conversations ?? []).length > 0 && !force) {
  console.log(`\n${existing.conversations.length} conversation(s) already exist for this contact — nothing to do. Use --force to add more.\n`);
  process.exit(0);
}

for (const thread of THREADS) {
  const conversation = await call('POST', '/conversations', { from: { type: 'user', id: contactId }, body: html(thread.opening) });
  const conversationId = String(conversation.conversation_id ?? conversation.id);
  for (const [who, text] of thread.turns) {
    await call(
      'POST',
      `/conversations/${conversationId}/reply`,
      who === 'admin'
        ? { message_type: 'comment', type: 'admin', admin_id: adminId, body: html(text) }
        : { message_type: 'comment', type: 'user', intercom_user_id: contactId, body: html(text) },
    );
  }
  // An internal note — get_support_history must never return this.
  await call('POST', `/conversations/${conversationId}/reply`, {
    message_type: 'note',
    type: 'admin',
    admin_id: adminId,
    body: html(`[internal] ${thread.note}`),
  });
  await call('POST', `/conversations/${conversationId}/parts`, { message_type: 'close', type: 'admin', admin_id: adminId });
  console.log(`Seeded conversation ${conversationId}: ${thread.opening.slice(0, 60)}…`);
}

console.log(`\n✓ Seeded ${THREADS.length} closed conversations for ${name} (${externalId}).`);
console.log('  In the demo: Developer panel → Knowledge base → Five Star Rated, then ask "What did I ask support about before?"\n');
