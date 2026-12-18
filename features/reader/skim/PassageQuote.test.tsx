import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PassageQuote, passageSource } from './PassageQuote';

describe('passage quotes', () => {
  it('typesets the reaction once, preserving the original numbered prose and rate labels', () => {
    const tex = String.raw`E_{\text{free}} + S \underset{k_{-1}}{\overset{k_1}{\rightleftharpoons}} ES \xrightarrow{k_2} P + E`;
    const prefix = '1. 经典反应方程与两大基石假设 (Page 17)\n米氏动力学\n';
    const parts = [prefix, { tex, display: true }];
    const html = renderToStaticMarkup(<PassageQuote parts={parts} />);
    expect(html).toContain(prefix);
    expect(html.match(/class="katex"/g)).toHaveLength(1);
    expect(html).toContain('class="katex-display"');
    expect(html).not.toContain('katex-error');
    expect(html.replace(/<annotation\b[^>]*>.*?<\/annotation>/gs, '')).not.toContain('\\underset');
    expect(passageSource(parts)).toBe(prefix + '$$' + tex + '$$');
  });

  it('keeps adjacent inline formulas distinct and does not interpret surrounding literal text', () => {
    const parts = ['**实验** <img> ', { tex: 'V_{max}', display: false }, ' 与 ', { tex: 'K_m', display: false }];
    const html = renderToStaticMarkup(<PassageQuote parts={parts} />);
    expect(html).toContain('**实验** &lt;img&gt;');
    expect(html.match(/class="katex"/g)).toHaveLength(2);
    expect(html).not.toContain('katex-display');
    expect(passageSource(parts)).toBe('**实验** <img> $V_{max}$ 与 $K_m$');
  });
});
