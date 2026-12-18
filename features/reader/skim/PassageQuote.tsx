import React, { memo } from 'react';
import katex from 'katex';

export type PassageExcerpt = (string | { tex: string; display: boolean })[];

// DOM text offsets include MathML, its TeX annotation and the visual spans.
// Keep them for locating highlights, but read each selected formula only once.
export function passageExcerpt(body: HTMLElement, range: Range): PassageExcerpt {
  const parts: PassageExcerpt = [];
  const rest = range.cloneRange();
  for (const math of body.querySelectorAll('.katex')) {
    if (!range.intersectsNode(math)) continue;
    const before = rest.cloneRange();
    before.setEndBefore(math);
    const text = before.toString();
    if (text) parts.push(text);
    const tex = math.querySelector('annotation[encoding="application/x-tex"]')?.textContent;
    parts.push(tex
      ? { tex, display: !!math.closest('.katex-display') }
      : math.querySelector('.katex-html')?.textContent ?? math.textContent ?? '');
    // A drag can end inside a glyph. Include the complete formula in that case.
    rest.setStartAfter(math);
  }
  const tail = rest.toString();
  if (tail) parts.push(tail);
  return parts;
}

export function passageSource(parts: PassageExcerpt) {
  return parts.map(part => {
    if (typeof part === 'string') return part;
    const delimiter = part.display ? '$$' : '$';
    return delimiter + part.tex + delimiter;
  }).join('');
}

// Quoted prose is already rendered text, not Markdown. Only typeset the math.
export const PassageQuote = memo(function PassageQuote({ parts }: { parts: PassageExcerpt }) {
  return <blockquote data-preserve-language="true" className={parts.some(p => typeof p !== 'string') ? 'passage-math-quote' : undefined}>
    {parts.map((part, index) => {
      if (typeof part === 'string') return part;
      const html = katex.renderToString(part.tex, { displayMode: part.display, trust: false, throwOnError: false });
      return <span key={index} dangerouslySetInnerHTML={{ __html: html }} />;
    })}
  </blockquote>;
});
