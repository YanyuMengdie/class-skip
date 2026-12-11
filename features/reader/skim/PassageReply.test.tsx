import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PassageReply } from './PassageReply';

describe('passage explanation replies', () => {
  it('typesets saved statistical notation and quoted emphasis in Chinese prose', () => {
    const text = '可以用一个**“面试官打分”**的场景理解。$F$、$p < .001$ 和 $\\eta_G^2$。';
    const html = renderToStaticMarkup(<PassageReply text={text} />);
    expect(html).toContain('<strong>“面试官打分”</strong>');
    expect(html.match(/class="katex"/g)).toHaveLength(3);
    expect(html).toContain('<msubsup>');
    expect(html).not.toContain('katex-error');
  });

  it('retains both ends of a percentage range and preserves literal code', () => {
    const text = '$0% \\sim 100\\%$，代码示例是 `$F$ **原样**`';
    const html = renderToStaticMarkup(<PassageReply text={text} />);
    expect(html).toContain('<mo>∼</mo>');
    expect(html).toContain('<mn>100</mn>');
    expect(html).toContain('<code>$F$ **原样**</code>');
  });
});
