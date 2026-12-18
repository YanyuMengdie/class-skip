import { describe, expect, it } from 'vitest';
import type { ChatMessage } from '@/types';
import { currentTermLesson, pendingTermLesson, startTermLesson, termLessonAction, termLessonMessage, termLessonStep } from './termLesson';
import { termPrompt } from './termPrompt';

const terms = ['甲','乙','丙','丁','戊','己'].map((text, i) => ({
  text, heading: '标题', sentence: '原句' + i, messageId: 'private-id', variant: 'original', quote: 'raw DOM', start: i,
}));
const first = startTermLesson([terms.slice(0,2), terms.slice(2,4), terms.slice(4)]);
const second = { ...first, index: 1 };
const last = { ...first, index: 2 };
const answer = (fields: Partial<ChatMessage>): ChatMessage => ({
  role: 'model', text: '讲解', timestamp: 1, skimReadingFormal: false, ...fields,
});
const history = [answer({ skimReadingFormal: true }), answer({ skimTermLesson: termLessonStep(first) })];

describe('selected-term teaching', () => {
  it('announces grouped teaching only for a longer selection', () => {
    expect(termPrompt(terms.slice(0,3),false)).not.toContain('下一组');
    expect(termPrompt(terms,false)).toContain('先讲最基础的一组');
    expect(termPrompt(terms,true)).toContain('one group at a time');
  });

  it('advances only on a delivered group, survives reload, and rewinds with message edits', () => {
    const saved = [...history, answer({ role: 'user', text: '继续' }), answer({ text: '答疑' })];
    expect(currentTermLesson(saved)).toEqual(first);
    saved.push(answer({ skimTermLesson: termLessonStep(second) }));
    expect(currentTermLesson(JSON.parse(JSON.stringify(saved)))).toEqual(second);
    expect(saved.at(-1)?.skimTermLesson).not.toHaveProperty('groups');
    expect(JSON.stringify(saved)).not.toMatch(/private-id|raw DOM/);
    expect(currentTermLesson(saved.slice(0,-1))).toEqual(first);
    expect(currentTermLesson([...saved,answer({skimTermLessonEnd:true})])).toBeUndefined();
    expect(currentTermLesson([...saved,answer({skimReadingFormal:true})])).toBeUndefined();
    expect(currentTermLesson([answer({skimTermLesson:termLessonStep(second)})])).toBeUndefined();
  });

  it('lets a new selection interrupt a group without losing the original plan', () => {
    const inner = startTermLesson([terms.slice(-1)]);
    const saved = [...history, answer({skimTermLesson:termLessonStep(inner)})];
    const active = currentTermLesson(saved);
    expect(active?.groups).toEqual(inner.groups);
    expect(pendingTermLesson(active)).toEqual(first);
    expect(termLessonAction(active,'继续')).toBe('next');
    expect(currentTermLesson([...saved,answer({skimTermLesson:termLessonStep(second)})])).toEqual(second);
  });

  it.each(['给我画个图', '继续解释第一个词','下一组是什么意思？','请再解释一次','continue explaining this'])('holds the current group for %s', text => {
    expect(termLessonAction(first, text)).toBe('followup');
  });

  it.each(['继续','继续吧！','下一组','继续下一组，给我图解','Next group','Continue'])('advances safely on %s', text => {
    expect(termLessonAction(undefined, text)).toBe('ordinary');
    expect(termLessonAction(first, text)).toBe('next');
    expect(termLessonAction(last, text)).toBe('resume');
    expect(termLessonAction(startTermLesson([terms.slice(0,2)]),text)).toBe('resume');
  });

  it.each(['回到主线','继续领读','下一段','resume reading','next module'])('can leave terms explicitly with %s', text => {
    expect(termLessonAction(first, text)).toBe('resume');
  });

  it('uses only the current source excerpts until the final synthesis and respects a follow-up', () => {
    const prompt = termLessonMessage(second, 'group', '举个例子', false);
    expect(prompt).toContain('举个例子');
    expect(prompt).toContain('原句2');
    expect(prompt).not.toMatch(/原句[0145]/);
    const synthesis = termLessonMessage(last, 'group', '继续', false);
    expect(synthesis).toContain('串起来');
    for (const term of terms) expect(synthesis).toContain(term.sentence);
    const followup = termLessonMessage(last, 'followup', 'Why?', true);
    expect(followup).toContain('Why?');
    expect(followup).not.toMatch(/串起来|原句0/);
  });
});
