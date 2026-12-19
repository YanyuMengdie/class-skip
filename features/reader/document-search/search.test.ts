import { describe, expect, it } from 'vitest';
import { annotationPlainText, searchDocument, type SearchEntry, type SearchHit } from './search';

const match = (hit: SearchHit) => hit.snippet.slice(hit.start, hit.end);

describe('current document search', () => {
  it('sorts by page and source and keeps separately addressable notes', () => {
    const entries: SearchEntry[] = [
      { page: 29, source: 'note', text: 'Glucose', noteId: 'first', noteNumber: 1 },
      { page: 29, source: 'ocr', text: 'Lactose → GLUCOSE' },
      { page: 8, source: 'pdf', text: 'Glucose and GLUCOSE' },
      { page: 29, source: 'note', text: 'Glucose', noteId: 'second', noteNumber: 2 },
      { page: 29, source: 'pdf', text: 'The structure of D-glucose' },
    ];
    const hits = searchDocument(entries, '  glucose ');
    expect(hits.map(h => [h.page, h.source, h.noteId])).toEqual([
      [8, 'pdf', undefined], [29, 'pdf', undefined], [29, 'note', 'first'],
      [29, 'note', 'second'], [29, 'ocr', undefined],
    ]);
    expect(match(hits[0])).toBe('Glucose');
    expect(entries[0].page).toBe(29);
  });

  it('deduplicates whole-page OCR against the native layer while keeping new figure text', () => {
    const caption = 'The reducing end of a glucose molecule is reactive.';
    const pdf: SearchEntry = { page: 3, source: 'pdf', text: caption };
    const ocr: SearchEntry = { page: 3, source: 'ocr', text: caption.replace('glucose', 'Glu cose') };
    expect(searchDocument([ocr, pdf], 'glucose').map(h => h.source)).toEqual(['pdf']);
    const extra = { ...ocr, text: caption + '\nPanel B:  Glucose + Fructose' };
    const hits = searchDocument([extra, pdf], 'glucose');
    expect(hits.map(h => h.source)).toEqual(['pdf', 'ocr']);
    expect(match(hits[1])).toBe('Glucose');
    expect(searchDocument([{ ...ocr, page: 4 }, pdf], 'glucose')).toHaveLength(2);
  });

  it('does not repeat the last word of a heading next to a picture', () => {
    const entries: SearchEntry[] = [
      { page: 29, source: 'pdf', text: 'Carbohydrates can be complex' },
      { page: 29, source: 'ocr', text: 'Carbohydrates can be complex\n\nLactose' },
    ];
    expect(searchDocument(entries, 'complex').map(hit => hit.source)).toEqual(['pdf']);
    expect(searchDocument(entries, 'lactose').map(hit => hit.source)).toEqual(['ocr']);
  });

  it.each([
    ['葡 萄 \n 糖', '葡萄糖', '葡 萄 糖'],
    ['Glu\u200b cose', 'GLUCOSE', 'Glu\u200b cose'],
    ['glyco-\nsidic bond', 'glycosidic BOND', 'glycosidic bond'],
    ['D- Glucose', 'D-Glucose', 'D- Glucose'],
    ['H₂O', 'Ｈ2Ｏ', 'H₂O'],
    ['Straße    coefﬁcient', 'coefficient', 'coefﬁcient'],
    ['👋 beta β-1,4', 'β-1,4', 'β-1,4'],
    ['C++ (v₀)', '++ (v0)', '++ (v₀)'],
  ])('matches fragmented text and preserves the spelling of %s', (text, query, expected) => {
    const [hit] = searchDocument([{ page: 1, source: 'ocr', text }], query);
    expect(match(hit)).toBe(expected);
  });

  it('bounds long snippets without damaging the match or surrounding UTF-16 pairs', () => {
    const text = '🧪'.repeat(70) + '水解' + '💧'.repeat(100);
    const [hit] = searchDocument([{ page: 2, source: 'pdf', text }], '水解');
    expect(hit.snippet).toMatch(/^…🧪+水解💧+…$/u);
    expect(match(hit)).toBe('水解');
    expect(hit.text).toBe(text);
  });

  it('does not list empty queries or missing terms', () => {
    const entries: SearchEntry[] = [{ page: 3, source: 'pdf', text: 'glucose' }];
    expect(searchDocument(entries, ' \u200b\n')).toEqual([]);
    expect(searchDocument(entries, 'sugar')).toEqual([]);
  });
});

describe('annotationPlainText', () => {
  it('retains visible labels, formatting boundaries and inline subscript text only', () => {
    expect(annotationPlainText('<p>H<sub>2</sub>O&nbsp;&amp; <b>糖</b></p><div>A<br>B</div>')).toBe('H2O & 糖 A B');
    expect(annotationPlainText('<a href="https://invalid.example/">A</a><img src="ignore"><script>ignore()</script><style>ignore</style><div hidden>ignore</div>')).toBe('A');
    expect(annotationPlainText('x &lt; 2&lt;br&gt;A')).toBe('x < 2 A');
    expect(annotationPlainText('v<Vmax')).toBe('v<Vmax');
  });

  it('only reads the visible copy of a KaTeX expression', () => {
    const math = '<span class="katex"><span class="katex-mathml"><math><mi>v</mi><annotation>v_0</annotation></math></span><span class="katex-html" aria-hidden="true">v<sub>0</sub></span></span>';
    expect(annotationPlainText('速率 ' + math)).toBe('速率 v0');
  });
});
