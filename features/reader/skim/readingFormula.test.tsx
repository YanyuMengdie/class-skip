import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { formulaClipboardText, pastedFormulaPrefix, ReadingFormulaPreview, splitFormulaDraft } from './readingFormula';
import { PassageReply } from './PassageReply';

const reaction = {
  tex: 'E_{\\text{free}} + S \\underset{k_{-1}}{\\overset{k_1}{\\rightleftharpoons}} ES \\xrightarrow{k_2} P + E',
  display: true,
};
const fraction = { tex: 'K_m = \\frac{k_{-1} + k_2}{k_1}', display: true };
const speed = { tex: 'v_0', display: false };
const preview = (draft: string) => renderToStaticMarkup(
  <ReadingFormulaPreview {...splitFormulaDraft(draft)} english={false} onRemove={() => {}} disabled={false} />,
);

describe('reading formula clipboard and composer', () => {
  it('keeps each arrow and fraction once through paste, draft restore and send', () => {
    const clipboard = formulaClipboardText([reaction, fraction])!;
    expect(clipboard).toBe('$$' + reaction.tex + '$$\n$$' + fraction.tex + '$$');
    const prefix = pastedFormulaPrefix(clipboard)!;
    const question = '这个分子是怎么来的？';
    expect(splitFormulaDraft(prefix)).toEqual({ prefix, question: '' });
    expect(splitFormulaDraft(prefix + question)).toEqual({ prefix, question });
    expect(pastedFormulaPrefix(prefix.trim())).toBe(prefix);
    for (const html of [preview(prefix + question), renderToStaticMarkup(<PassageReply text={prefix + question}/> )]) {
      expect(html.match(/class="katex"/g)).toHaveLength(2);
      expect(html).not.toContain('katex-error');
      for (const { tex } of [reaction, fraction]) expect(html.split(tex)).toHaveLength(2);
    }
  });

  it('keeps prose editable and separates adjacent inline equations', () => {
    const text = formulaClipboardText(['这一步 ', speed, { ...speed, tex: 'V_{max}' }, ' 代表什么？'])!;
    expect(text).toBe('这一步 $v_0$ $V_{max}$ 代表什么？');
    expect(pastedFormulaPrefix(text)).toBeNull();
    expect(splitFormulaDraft(text)).toEqual({ prefix: '', question: text });
    expect(preview(text).match(/class="katex"/g)).toHaveLength(2);
    expect(preview(text)).not.toContain('<button');
  });

  it('accepts standalone inline math, escaped dollar signs and Windows line breaks', () => {
    expect(pastedFormulaPrefix('$v_0$')).toBe('$$\nv_0\n$$\n\n');
    expect(pastedFormulaPrefix('$$\r\n\\text{\\$5}\r\n$$')).toBe('$$\n\\text{\\$5}\n$$\n\n');
    expect(pastedFormulaPrefix('$v_0$\r\n$K_m$')).toBe('$$\nv_0\n$$\n\n$$\nK_m\n$$\n\n');
  });

  it.each(['普通文字', '价格 $5 到 $10', 'E\nfree\n+ S', '$$未完成', '$   $', '\\$5'])('leaves plain selections and unrelated pastes intact: %s', text => {
    expect(formulaClipboardText([text])).toBeNull();
    expect(pastedFormulaPrefix(text)).toBeNull();
    expect(splitFormulaDraft(text)).toEqual({ prefix: '', question: text });
  });
});
