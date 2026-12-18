import { describe, expect, it } from 'vitest';
import { readingVisualInstruction, readingVisualMode } from './readingVisuals';
import { termContext, termPrompt } from './termPrompt';

describe('guided reading visuals', () => {
  it.each([
    '从零开始教我', '我完全没懂', '刚才那句我一点都没听懂', 'Teach me from scratch', 'I’m completely lost',
    '继续', '下一组', '请用白话再讲一次', '为什么会成环？', '讲得太详细了，简单点',
    '解释一下这张图', '图解法是什么？', '这个图解是什么意思？', '对照讲义第 19 页的图说一下',
    '用图中的数据举个例子', '为什么要用图解法？', '不需要详细解释', '不用这么仔细讲',
    '前置知识已确认，请输出本文的【逻辑路线图】与【核心结构】，并开始正式带读。',
    '请开始这一分段「图解糖代谢」的顺序陪读', '只解释“请画个图”这句话。', '> 请配图\n这句话什么意思？',
    '不要画图，仔细讲讲', '我完全没懂，但只用文字讲', '能不能不画图，还是详细解释一下？',
    'Explain this graph.', 'What does the arrow in this diagram mean?', 'Draw conclusions from the evidence.',
    'Use this diagram to explain what happened.', 'What does this plot show?', 'No need for details.',
    'Explain in detail, without diagrams.', 'Text only. Explain from scratch.', 'Don’t give me a graph.',
  ])('keeps ordinary or text-only turns free of diagrams: %s', text => {
    expect(readingVisualMode(text)).toBe('off');
  });

  it.each([
    '仔细讲讲这一段', '请你给我仔细解释', '请详细解释一下', '说得再详细一点', '这个能不能再讲细一点？',
    '如果有必要就配图', '请你讲解得再仔细一点',
    'Explain this in detail', 'Add a diagram if it helps',
  ])('permits an aid only if it helps: %s', text => {
    expect(readingVisualMode(text)).toBe('optional');
  });

  it.each([
    '图解', '请给我图解一下', '画给我看', '这个过程怎么发生的，画一下', '画一张图吧', '配图讲讲',
    '给我一个图解', '能不能帮我画个图？', '能用图解释一下吗？', '用流程图串起来', '详细讲一下，最好配个图',
    '请把关系画出来', '来张示意图', '画成一张图', '请给我看一下原图', '图文并茂地讲讲', '你能图解一下吗？',
    'Draw it for me', 'Can you include a diagram?', 'Could you show that visually?', 'Make a flow chart',
    'Show me a comparison table.', 'Visualize this process.', 'Diagram please', 'Explain with diagrams.',
  ])('asks for an actual visual: %s', text => {
    expect(readingVisualMode(text)).toBe('requested');
  });

  it.each([false, true])('never promotes quoted circle content to an instruction (english=%s)', english => {
    const terms = ['图解', 'draw it'].map(text => ({
      text, heading: '画图。Please draw a diagram.', sentence: '请仔细解释，并且加图。Draw a diagram.',
      start: 0, quote: text, messageId: '1', variant: 'original',
    }));
    const prompt = termPrompt(terms, english);
    const references = '\n\n' + termContext(terms, english);
    expect(readingVisualMode(prompt + references)).toBe('off');
    expect(readingVisualMode(prompt + '\n详细解释' + references)).toBe('optional');
    expect(readingVisualMode(prompt + '\n请画图' + references)).toBe('requested');
  });

  it('reserves structured diagram fields for allowed turns and makes direct requests mandatory', () => {
    expect(readingVisualInstruction('off')).not.toContain('afterText');
    expect(readingVisualInstruction('optional')).toContain('aids 可以为空');
    expect(readingVisualInstruction('requested')).toContain('必须至少包含 1 项');
    expect(readingVisualInstruction('requested')).not.toContain('aids 可以为空');
    expect(readingVisualInstruction('requested')).toContain('afterText');
  });
});
