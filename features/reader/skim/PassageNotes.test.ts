import { describe, expect, it, vi } from 'vitest';
import { generateReadingContent } from '@/services/readingAstraClient';
import { defaultReadingModel } from '@/shared/readingModels';
import type { PassageNote } from '@/types';
import { explainPassage, findPassageNote, passageNumber } from './PassageNotes';

vi.mock('@/services/readingAstraClient', () => ({ generateReadingContent: vi.fn() }));

const anchor = { variant: 'original', start: 5, quote: '共情评分仍维持在高位' };
const legacy: PassageNote = { ...anchor, id: 'n', turns: [{ role: 'user', text: '用白话讲清楚这段。' }] };
const question: PassageNote = { ...anchor, kind: 'question', id: 'q', turns: [
  { role: 'user', text: '谁的评分？' },
  { role: 'model', text: '实验组。' },
  { role: 'user', text: '那对照组呢？' },
] };

describe('passage questions', () => {
  it('keeps legacy explanations and questions separate at the same anchor', () => {
    const notes = [legacy, question];
    expect(findPassageNote(notes, anchor, 'explanation')).toBe(legacy);
    expect(findPassageNote(notes, anchor, 'question')).toBe(question);
    expect(findPassageNote(notes, { ...anchor, variant: 'short' }, 'question')).toBeUndefined();
    expect(findPassageNote(notes, { ...anchor, start: 100 }, 'question')).toBeUndefined();
    expect(findPassageNote(notes, { ...anchor, quote: '共情' }, 'question')).toBeUndefined();
    expect(passageNumber(notes, legacy)).toBe(1);
    expect(passageNumber(notes, question)).toBe(1);
    expect(passageNumber(notes, { ...question, id: 'draft', turns: [] })).toBe(2);
  });

  it('grounds follow-ups in the selection and sends only that question thread', async () => {
    vi.mocked(generateReadingContent).mockResolvedValueOnce({ text: '未给出数据。' });
    const context = '实验组完成训练后，共情评分仍维持在高位。';
    const signal = new AbortController().signal;
    await expect(explainPassage(question, context, defaultReadingModel, signal, [anchor.quote])).resolves.toBe('未给出数据。');
    expect(generateReadingContent).toHaveBeenCalledWith({
      model: defaultReadingModel,
      config: expect.objectContaining({ abortSignal: signal, systemInstruction: expect.stringContaining('specific question about selectedPassage') }),
      contents: [
        { role: 'user', parts: [{ text: JSON.stringify({ selectedPassage: anchor.quote, surroundingReading: context }) }, { text: '谁的评分？' }] },
        { role: 'model', parts: [{ text: '实验组。' }] },
        { role: 'user', parts: [{ text: '那对照组呢？' }] },
      ],
    }, { readingModel: defaultReadingModel });
  });

  it('sends one formula instead of the combined text layers used to locate an old note', async () => {
    vi.mocked(generateReadingContent).mockResolvedValueOnce({ text: '讲解' });
    const note = { ...legacy, quote: '速率 VmaxV_{max}Vmax' };
    const context = '速率 $V_{max}$';
    await explainPassage(note, context, defaultReadingModel, new AbortController().signal,
      ['速率 ', { tex: 'V_{max}', display: false }]);
    expect(generateReadingContent).toHaveBeenLastCalledWith(expect.objectContaining({
      contents: [{ role: 'user', parts: [
        { text: JSON.stringify({ selectedPassage: context, surroundingReading: context }) },
        { text: note.turns[0].text },
      ] }],
    }), { readingModel: defaultReadingModel });
  });
});
