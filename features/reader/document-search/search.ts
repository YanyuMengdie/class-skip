import type { RootContent } from 'hast';
import { fromHtmlIsomorphic } from 'hast-util-from-html-isomorphic';

export type SearchSource = 'pdf' | 'note' | 'ocr';
export interface SearchEntry {
  page: number;
  source: SearchSource;
  text: string;
  noteId?: string;
  noteNumber?: number;
}
export interface SearchHit extends SearchEntry {
  snippet: string;
  start: number;
  end: number;
}

const skip = new Set(['script', 'style', 'noscript', 'template', 'iframe', 'object', 'svg', 'annotation']);
const block = /^(br|div|p|li|h[1-6]|blockquote|pre|section|td|th|tr)$/;

function visibleText(node: RootContent): string {
  if (node.type === 'text') return node.value;
  if (node.type !== 'element' || skip.has(node.tagName) || node.properties.hidden) return '';
  const classes = node.properties.className;
  // KaTeX also embeds MathML and the original TeX alongside its rendered text.
  if (Array.isArray(classes) && classes.includes('katex-mathml')) return '';
  const inner = node.children.map(visibleText).join('');
  return block.test(node.tagName) ? ' ' + inner + ' ' : inner;
}

export function annotationPlainText(html: string): string {
  // A template fragment remains inert, including images and pasted links.
  const fragment = html.replace(/&lt;br\s*\/?&gt;/gi, '<br>').replace(/<(?=[a-zA-Z][^<>]*$)/, '&lt;');
  const root = fromHtmlIsomorphic(fragment, { fragment: true });
  return root.children.map(visibleText).join('').replace(/\s+/gu, ' ').trim();
}

// PDF.js inserts spaces between text runs, even in the middle of a word.
function compact(text: string): string {
  return text.normalize('NFKC').toUpperCase().replace(/[\s\u00ad\u200b-\u200d\ufeff]/gu, '');
}

function excerpt(text: string, from: number, length: number) {
  // Map offsets back to the displayed spelling (including subscripts and ligatures).
  let start = 0, end = 0, offset = 0;
  for (const char of text) {
    if (offset <= from) start = end;
    offset += compact(char).length;
    end += char.length;
    if (offset >= from + length) break;
  }
  const before = Array.from(text.slice(Math.max(0, start - 64), start)).slice(-32).join('');
  const after = Array.from(text.slice(end, end + 96)).slice(0, 48).join('');
  const prefix = (before.length < start ? '…' : '') + before;
  const suffix = after + (end + after.length < text.length ? '…' : '');
  return {
    snippet: prefix + text.slice(start, end) + suffix,
    start: prefix.length,
    end: prefix.length + end - start,
  };
}

const order: Record<SearchSource, number> = { pdf: 0, note: 1, ocr: 2 };

export function searchDocument(entries: SearchEntry[], query: string): SearchHit[] {
  const needle = compact(query);
  if (!needle) return [];
  const hits: SearchHit[] = [];
  const pdf = new Map<number, string>();
  const seen = new Set<string>();
  const sorted = [...entries].sort((a, b) => a.page - b.page || order[a.source] - order[b.source]);
  for (const entry of sorted) {
    const id = [entry.page, entry.source, entry.noteId ?? entry.noteNumber].join(':');
    if (!entry.text || seen.has(id)) continue;
    let text = entry.text.normalize('NFC').replace(/\s+/gu, ' ').trim();
    let key = compact(text);
    let at = key.indexOf(needle);
    // A line-ending hyphen can survive PDF extraction as "- ". Try the
    // original first so a literal query like "D-Glucose" still works.
    if (at < 0 && text.includes('- ')) {
      text = text.replace(/(?<=[a-z])- (?=[a-z])/gi, '');
      key = compact(text);
      at = key.indexOf(needle);
    }
    if (at < 0) continue;
    if (entry.source === 'pdf') pdf.set(entry.page, key);
    const native = entry.source === 'ocr' && pdf.get(entry.page);
    if (native) {
      // Skip repeated captions, but keep a second match in a figure on that page.
      // Sparse OCR separates the title and adjacent figure labels by blank lines.
      const blocks = entry.text.normalize('NFC').split(/\n\s*\n/).map(compact);
      let block = 0, offset = 0;
      while (at >= 0) {
        while (block < blocks.length - 1 && offset + blocks[block].length <= at) {
          offset += blocks[block++].length;
        }
        const repeatedBlock = at + needle.length <= offset + blocks[block].length && native.includes(blocks[block]);
        if (!repeatedBlock && !native.includes(key.slice(Math.max(0, at - 10), at + needle.length + 10))) break;
        at = key.indexOf(needle, at + needle.length);
      }
      if (at < 0) continue;
    }
    hits.push({ ...entry, ...excerpt(text, at, needle.length) });
    seen.add(id);
  }
  return hits;
}
