import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTurndown, decodeCfEmail, decodeCloudflareEmails, htmlToMarkdown } from '../lib/help-sync.mjs';

const HELPDESK_HEX = 'b4dcd1d8c4d0d1c7dff4d6d1c7c0c4ddd7dfc6d1c4dbc6c0c79ad7dbd9';

test('decodes a Cloudflare data-cfemail payload', () => {
  assert.equal(decodeCfEmail(HELPDESK_HEX), 'helpdesk@bestpickreports.com');
});

test('restores protected links and spans to mailto links', () => {
  const html = `<p>Email <a href="/cdn-cgi/l/email-protection#${HELPDESK_HEX}"><span class="__cf_email__" data-cfemail="${HELPDESK_HEX}">[email&#160;protected]</span></a>.</p>`;
  assert.equal(
    htmlToMarkdown(createTurndown(), html),
    'Email [helpdesk@bestpickreports.com](mailto:helpdesk@bestpickreports.com).',
  );
});

test('handles the anchor itself carrying data-cfemail', () => {
  const html = `<a href="/cdn-cgi/l/email-protection" class="__cf_email__" data-cfemail="${HELPDESK_HEX}">[email&#160;protected]</a>`;
  assert.equal(decodeCloudflareEmails(html), '<a href="mailto:helpdesk@bestpickreports.com">helpdesk@bestpickreports.com</a>');
});

test('neutralizes placeholders the source page published with no address', () => {
  assert.equal(
    decodeCloudflareEmails('<p>or email <span>email protected</span> with a list</p>'),
    '<p>or email <span>the support email address</span> with a list</p>',
  );
});
