import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createTurndown } from '../lib/help-sync.mjs';
import { blocksToMarkdown, stableImageLinks } from '../sync-rallio-help.mjs';

describe('screenshots', () => {
  test('keepImages keeps screenshots that have no alt text', () => {
    const html = '<p>Step one</p><img src="https://x.intercom-attachments-1.com/i/o/42/abc/shot.png?expires=1&amp;signature=s">';
    assert.match(createTurndown({ keepImages: true }).turndown(html), /!\[Screenshot\]\(https:\/\/x\.intercom-attachments-1\.com\/i\/o\/42\//);
    assert.doesNotMatch(createTurndown().turndown(html), /!\[/);
  });

  test('stableImageLinks drops the expiring signature and names unlabeled images', () => {
    const md = 'Look:\n\n![](https://x.intercom-attachments-7.com/i/o/42/abc/assets?expires=1795154400&signature=ff&req=q%3D)\n\n![Screenshot](https://downloads.intercomcdn.com/i/o/43/def/IMG_1.jpg?expires=1&signature=s)\n\n![Logo](https://cdn.example.com/logo.png?v=2)';
    assert.equal(
      stableImageLinks(md),
      'Look:\n\n![Screenshot](https://x.intercom-attachments-7.com/i/o/42/abc/assets)\n\n![Screenshot](https://downloads.intercomcdn.com/i/o/43/def/IMG_1.jpg)\n\n![Logo](https://cdn.example.com/logo.png?v=2)',
    );
  });
});

describe('blocksToMarkdown', () => {
  test('converts subheadings, paragraphs, and lists', () => {
    const md = blocksToMarkdown(
      [
        { type: 'horizontalRule', text: '___' },
        { type: 'paragraph', text: 'Intro with a <b>bold</b> word.' },
        { type: 'subheading', text: 'Scheduling Content' },
        { type: 'unorderedNestedList', text: '- One\n- Two' },
        { type: 'video', provider: 'youtube', id: 'abc123' },
      ],
      createTurndown(),
    );
    assert.match(md, /Intro with a \*\*bold\*\* word/);
    assert.match(md, /### Scheduling Content/);
    assert.match(md, /- One/);
    assert.match(md, /youtube\.com\/watch\?v=abc123/);
  });
});
