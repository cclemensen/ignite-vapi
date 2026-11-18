import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createTurndown } from '../lib/help-sync.mjs';
import { blocksToMarkdown } from '../sync-rallio-help.mjs';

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
