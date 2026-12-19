import React, { useMemo } from 'react';
import { X } from 'lucide-react';
import { PassageQuote, passageExcerpt, passageSource, type PassageExcerpt } from './PassageQuote';

/** Browser selection text exposes KaTeX's layout order, including hidden
 * copies. Use the original equation once, even for a drag across glyphs. */
export function formulaClipboardText(parts: PassageExcerpt): string | null {
  if (!parts.some(part => typeof part !== 'string')) return null;
  return passageSource(parts.flatMap((part, i): PassageExcerpt => {
    const previous = parts[i - 1];
    if (typeof part !== 'string' && previous && typeof previous !== 'string') {
      return [part.display || previous.display ? '\n' : ' ', part];
    }
    return [part];
  }));
}

export function copyReadingFormula(event: React.ClipboardEvent<HTMLElement>) {
  if (event.defaultPrevented || !event.clipboardData) return;
  const root = event.currentTarget;
  const selected = root.ownerDocument.getSelection();
  if (!selected || selected.isCollapsed || selected.rangeCount !== 1) return;
  const range = selected.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return;
  const start = range.startContainer;
  const element = start instanceof Element ? start : start.parentElement;
  // Limit searches to the selected response even for a long conversation.
  const message = element?.closest<HTMLElement>('.reader-message-body');
  const body = message?.contains(range.endContainer) ? message : root;
  const text = formulaClipboardText(passageExcerpt(body, range));
  if (!text) return;
  event.clipboardData.setData('text/plain', text);
  event.preventDefault();
}

// Only recognise delimited math. Never guess the order of atoms from a
// flattened browser selection or turn an ordinary price into a formula.
function formulas(text: string) {
  return text.matchAll(/(?<![\\$])(\${1,2})(?!\$)((?:\\[\s\S]|[^\\$])+?)\1(?![\d$])/g);
}

/** A standalone paste becomes a Markdown display block in the existing draft.
 * The same draft is saved, sent to the tutor and rendered in the user bubble. */
export function pastedFormulaPrefix(plain: string): string | null {
  const text = plain.replace(/\r\n?/g, '\n').trim();
  if (!text.startsWith('$') || !text.endsWith('$')) return null;
  let end = 0, prefix = '';
  for (const match of formulas(text)) {
    if (text.slice(end, match.index).trim() || !match[2].trim()) return null;
    prefix += '$$\n' + match[2].trim() + '\n$$\n\n';
    end = match.index + match[0].length;
  }
  return end === text.length ? prefix : null;
}

export function splitFormulaDraft(input: string) {
  let end = 0;
  if (input.startsWith('$$\n')) {
    for (const match of formulas(input)) {
      if (match.index !== end || !match[0].startsWith('$$\n') || !match[0].endsWith('\n$$')) break;
      const close = end + match[0].length;
      if (!input.startsWith('\n\n', close)) break;
      end = close + 2;
    }
  }
  return { prefix: input.slice(0, end), question: input.slice(end) };
}

export function ReadingFormulaPreview({
  prefix, question, english, disabled, onRemove,
}: {
  prefix: string; question: string; english: boolean; disabled: boolean; onRemove: () => void;
}) {
  // Keep the typeset quote stable as the learner types the follow-up.
  const source = prefix + (question.includes('$') ? question : '');
  const parts = useMemo<PassageExcerpt>(() =>
    Array.from(formulas(source), match => ({ tex: match[2].trim(), display: true })), [source]);
  if (!parts.length) return null;
  return <div className="reader-formula-quote" onCopy={copyReadingFormula}
    aria-label={english ? 'Formula preview' : '公式预览'} role="group">
    <PassageQuote parts={parts}/>
    {prefix && <button type="button" disabled={disabled} onClick={onRemove}
      aria-label={english ? 'Remove quoted formulas' : '移除引用的公式'}><X size={15}/></button>}
  </div>;
}
