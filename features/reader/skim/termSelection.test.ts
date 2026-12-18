import { describe, expect, it } from 'vitest';
import { cleanTerm, sentenceAt } from './termSelection';

describe('unfamiliar term selection', () => {
  it.each([
    ['还原糖（', '还原糖'],
    ['  “异头碳”，', '异头碳'],
    ['（Reducing sugar）', 'Reducing sugar'],
    ['reducing sugar).', 'reducing sugar'],
    ['还原糖（Reducing sugar）', '还原糖（Reducing sugar）'],
    ['NAD(P)H、', 'NAD(P)H'],
    ['–OH', '–OH'],
    ['Ca²+', 'Ca²+'],
    ['$V_{max}$。', '$V_{max}$'],
    ['，。「」', ''],
    ['x'.repeat(81), ''],
  ])('cleans the selected edges of %s', (raw, expected) => {
    expect(cleanTerm(raw)).toBe(expected);
  });

  it('keeps the sentence at the selected occurrence in bilingual prose', () => {
    const text = '还原糖有什么特点？开链葡萄糖是一种还原糖（Reducing sugar）。接下来讨论糖化。';
    expect(sentenceAt(text, text.lastIndexOf('还原糖'), 3)).toBe('开链葡萄糖是一种还原糖（Reducing sugar）。');
  });

  it('preserves decimals and terms inside the same English sentence', () => {
    const text = 'Earlier. The fraction of open-chain glucose is below 0.1%. Next.';
    expect(sentenceAt(text, text.indexOf('glucose'), 7)).toBe('The fraction of open-chain glucose is below 0.1%.');
  });

  it('bounds long prose around the selected term rather than taking its first 320 characters', () => {
    const text = '甲'.repeat(500) + '异头碳' + '乙'.repeat(500);
    const excerpt = sentenceAt(text, 500, 3);
    expect(excerpt).toContain('甲异头碳乙');
    expect(excerpt.length).toBeLessThanOrEqual(320);
  });
});
