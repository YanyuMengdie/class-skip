import { describe, expect, it } from 'vitest';
import { readTermDraft, TERM_LIMIT, toggleTerm, updateTermDraft } from './termDraft';
import type { ReadingTerm } from './termPrompt';

const term = (text: string): ReadingTerm => ({
  text, quote: text, messageId: 'message', variant: 'original', start: 0,
  heading: '还原糖', sentence: text + '在这里起什么作用？',
});
const one = [term('异头碳')];
const two = [...one, term('糖苷键')];
const blank = readTermDraft('');

describe('reading term draft', () => {
  it('collects terms without changing existing text until asked', () => {
    const input = '我还有一个问题。';
    const pending = updateTermDraft(blank, input, one, false, false);
    expect(pending.input).toBe(input);
    const filled = updateTermDraft(pending, input, one, true, false);
    expect(filled.input).toBe(input + filled.inserted);
    expect(filled.inserted).toContain('异头碳');
  });

  it('refreshes and undoes just the inserted question, including when the last term is removed', () => {
    const first = updateTermDraft(blank, '开头', one, true, false);
    const second = updateTermDraft(first, first.input + '结尾', two, true, false);
    expect(second.input).toBe('开头' + second.inserted + '结尾');
    expect(second.input).toContain('糖苷键');
    expect(second.input.split('异头碳')).toHaveLength(2);
    expect(updateTermDraft(second, second.input, two, false, false).input).toBe('开头结尾');
    expect(updateTermDraft(second, second.input, [], true, false).input).toBe('开头结尾');
  });

  it('retains hand edits while changing or detaching references, and can refill a cleared field', () => {
    const first = updateTermDraft(blank, '', one, true, false);
    const edited = '能不能画图讲一下异头碳？';
    const changed = updateTermDraft(first, edited, two, true, false);
    expect(changed).toMatchObject({ input: edited, inserted: first.inserted, terms: two });
    expect(updateTermDraft(changed, edited, two, false, false)).toMatchObject({ input: edited, inserted: '' });
    expect(updateTermDraft(changed, '', two, true, false).input).toContain('糖苷键');
  });

  it('toggles bilingual duplicates and allows removal even at the limit', () => {
    expect(toggleTerm(one, term('异头碳（Anomeric carbon）'))).toEqual([]);
    const full = Array.from({ length: TERM_LIMIT }, (_, i) => term('word' + i));
    expect(toggleTerm(full, one[0])).toBe(full);
    expect(toggleTerm(full, full[0])).toHaveLength(TERM_LIMIT - 1);
  });

  it('restores valid anchors only and ignores broken saved data', () => {
    const saved = { terms: two, inserted: '问题' };
    expect(readTermDraft(JSON.stringify(saved))).toEqual(saved);
    for (const terms of [null, [], [null], [{ ...one[0], start: -1 }], Array(TERM_LIMIT + 1).fill(one[0])]) {
      expect(readTermDraft(JSON.stringify({ terms, inserted: '问题' }))).toEqual(blank);
    }
    expect(readTermDraft('{')).toEqual(blank);
  });
});
