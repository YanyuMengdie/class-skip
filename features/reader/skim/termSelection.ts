import { passageExcerpt, passageSource } from './PassageQuote';
import type { ReadingTerm } from './termPrompt';

const headings = 'h1,h2,h3,h4,h5,h6';
const candidates = 'button.study-term,strong';
const ignored = 'dialog,[hidden],[aria-hidden="true"],button:not(.study-term),input,textarea,select';
const sentences = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'sentence' }) : null;
const compact = (text: string) => text.replace(/\s+/gu, ' ').trim();

// Trim accidental edge punctuation, but keep meaningful signs and matched groups
// in terms such as –OH, Ca²+, NAD(P)H and 还原糖（Reducing sugar）.
export function cleanTerm(text: string): string {
  let label = text
    .replace(/^[\s，。！？：；、,.!?:;“”‘’"「」『』《》【】）)\]}]+|[\s，。！？：；、,.!?:;“”‘’"「」『』《》【】（([{]+$/gu, '');
  for (const [open, close] of ['（）', '()', '[]', '{}']) {
    if (label.startsWith(open) && !label.includes(close)) label = label.slice(1);
    if (label.endsWith(close) && !label.includes(open)) label = label.slice(0, -1);
    if (label.startsWith(open) && label.indexOf(close) === label.length - 1) label = label.slice(1, -1);
  }
  label = label.trim();
  return label.length <= 80 && /[\p{L}\p{N}]/u.test(label) ? label : '';
}

// Anchor to this occurrence, even if the same term appears in several sentences.
export function sentenceAt(text: string, start: number, length: number) {
  const segments = sentences?.segment(text);
  const first = segments?.containing(start);
  const last = segments?.containing(start + length - 1);
  const from = first?.index ?? 0;
  const to = last ? last.index + last.segment.length : text.length;
  if (to - from <= 320) return compact(text.slice(from, to));
  const left = Math.max(from, Math.min(start - 120, to - 318));
  return (left > from ? '…' : '') + compact(text.slice(left, left + 318)) + (left + 318 < to ? '…' : '');
}

function content(el: HTMLElement, range?: Range) {
  if (!range) {
    range = el.ownerDocument.createRange();
    range.selectNodeContents(el);
  }
  return passageSource(passageExcerpt(el, range));
}

function nearestHeading(body: HTMLElement, range: Range) {
  let heading: HTMLElement | undefined;
  for (const el of body.querySelectorAll<HTMLElement>(headings + ',p > strong:only-child')) {
    if (range.comparePoint(el, 0) > 0) break;
    if (el.closest('dialog,[hidden]')) continue;
    // A single bold word inside ordinary prose is not a section heading.
    if (el.tagName === 'STRONG' && el.textContent?.trim() !== el.parentElement?.textContent?.trim()) continue;
    heading = el;
  }
  return heading ? compact(content(heading)).slice(0, 120) : '';
}

const elementOf = (node: Node) => node instanceof Element ? node : node.parentElement;

export function termSelection(selection: Range): ReadingTerm | null {
  if (selection.collapsed) return null;
  const range = selection.cloneRange();
  // A drag may start inside a single rendered glyph. Use the whole formula for
  // both the location in DOM text and the one TeX expression sent as context.
  const startMath = elementOf(range.startContainer)?.closest('.katex');
  const endMath = elementOf(range.endContainer)?.closest('.katex');
  if (startMath) range.setStartBefore(startMath);
  if (endMath) range.setEndAfter(endMath);
  const parent = elementOf(range.commonAncestorContainer);
  const body = parent?.closest<HTMLElement>('[data-passage-variant]');
  const messageId = body?.closest<HTMLElement>('[data-reading-message]')?.dataset.readingMessage;
  if (!parent || !body || !messageId || parent.closest(ignored)) return null;
  const block = parent.closest<HTMLElement>(headings + ',p,li,td,th,blockquote,.reading-aid-node,.reading-aid-link,[data-passage-variant]') ?? body;
  const source = content(block, range);
  const label = cleanTerm(source);
  if (!label) return null;
  const left = source.indexOf(label), right = source.length - left - label.length;
  const raw = range.toString();
  const prefix = body.ownerDocument.createRange();
  prefix.selectNodeContents(body);
  prefix.setEnd(range.startContainer, range.startOffset);
  const start = prefix.toString().length + left;
  prefix.setStart(block, 0);
  return {
    text: compact(label), heading: nearestHeading(body, range),
    sentence: sentenceAt(content(block), content(block, prefix).length + left, label.length),
    messageId, variant: body.dataset.passageVariant!, start, quote: raw.slice(left, raw.length - right),
  };
}

function isCandidate(el: HTMLElement) {
  if (el.closest(ignored + ',a,pre,code') || !el.closest('[data-passage-variant]')) return false;
  if (el.matches('button.study-term')) return !!cleanTerm(el.firstChild?.textContent ?? '');
  if (el.closest('button') || el.querySelector('button,a,strong,.katex')) return false;
  const value = el.textContent?.trim() ?? '';
  if (/^(?:module|part)\s*\d|(?:\bpages?\s*|第\s*)\d+|[，。！？：；、,!?;:]|[.]$/iu.test(value)) return false;
  return value.length <= 48 && !!cleanTerm(value);
}

export function termCandidates(body: HTMLElement) {
  return Array.from(body.querySelectorAll<HTMLElement>(candidates)).filter(isCandidate);
}

export function termFromElement(target: Element): ReadingTerm | null {
  const el = target.closest<HTMLElement>(candidates);
  if (!el || !isCandidate(el)) return null;
  const range = el.ownerDocument.createRange();
  range.selectNodeContents(el);
  // The reader adds a translated suffix to some buttons. Keep it in the source
  // sentence but select only the primary term so a later drag matches the click.
  const translation = el.querySelector('.study-term-english');
  if (translation) range.setEndBefore(translation);
  return termSelection(range);
}
