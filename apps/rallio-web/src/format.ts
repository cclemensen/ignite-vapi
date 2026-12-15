/**
 * The prototype's `inlineFormat` / `formatAnswer`, ported as-is so answers lay
 * out identically (paragraphs, numbered and bulleted lists, `###` headings,
 * **bold**, `code`). Added: markdown links, opened in a new tab, and numbered
 * steps that keep their number (`data-step`) when a blank line splits the list.
 * Everything is built with DOM nodes and text nodes, so model output can never
 * inject markup.
 */

const INLINE = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^\s)]+\))/g;
const LINK = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/;

export function inlineFormat(el: HTMLElement, text: string): void {
  const doc = el.ownerDocument;
  for (const bit of text.split(INLINE)) {
    if (!bit) continue;
    if (bit.startsWith('**') && bit.endsWith('**') && bit.length > 4) {
      const x = doc.createElement('strong');
      x.textContent = bit.slice(2, -2);
      el.append(x);
    } else if (bit.startsWith('`') && bit.endsWith('`') && bit.length > 2) {
      const x = doc.createElement('code');
      x.textContent = bit.slice(1, -1);
      el.append(x);
    } else if (LINK.test(bit)) {
      const [, label, href] = bit.match(LINK)!;
      const a = doc.createElement('a');
      a.href = href!;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = label!;
      el.append(a);
    } else {
      el.append(doc.createTextNode(bit));
    }
  }
}

export function formatAnswer(el: HTMLElement, text: string): void {
  const doc = el.ownerDocument;
  let list: HTMLElement | null = null;
  for (const raw of text.split(/\n/)) {
    const line = raw.trim();
    if (!line) {
      list = null;
      continue;
    }
    const m = line.match(/^(\d+\.|[-•*])\s+(.+)$/);
    if (m) {
      const tag = /^\d/.test(m[1]!) ? 'ol' : 'ul';
      if (!list || list.tagName.toLowerCase() !== tag) {
        list = doc.createElement(tag);
        const first = Number.parseInt(m[1]!, 10);
        if (tag === 'ol' && first > 1) list.setAttribute('start', String(first));
        el.append(list);
      }
      const li = doc.createElement('li');
      if (tag === 'ol') li.dataset.step = String(Number(list.getAttribute('start') ?? 1) + list.children.length);
      inlineFormat(li, m[2]!);
      list.append(li);
    } else {
      list = null;
      const heading = /^#{1,3}\s+/.test(line);
      const x = doc.createElement(heading ? 'h3' : 'p');
      inlineFormat(x, heading ? line.replace(/^#{1,3}\s+/, '') : line);
      el.append(x);
    }
  }
}
