import type { ChatMessage } from '@/types';
import { formatTermContext, termExcerpts, type ReadingTerm, type TermExcerpt } from './termPrompt';

type TermGroup = { labels: string[]; sources: TermExcerpt[] };
export type TermLesson = { groups: TermGroup[]; index: number; parent?: TermLesson };
export type TermLessonStep = { index: number; total: number; labels: string[]; groups?: TermGroup[] };
export type TermTeaching = 'group' | 'followup';

export function startTermLesson(groups: ReadingTerm[][]): TermLesson {
  return {
    groups: groups.map(terms => ({ labels: terms.map(t => t.text), sources: termExcerpts(terms) })),
    index: 0,
  };
}

// The first successful answer stores the clean excerpts once. Later answers
// only advance the cursor. Firestore doesn't accept arrays of arrays.
export function termLessonStep({ groups, index }: TermLesson): TermLessonStep {
  return { index, total: groups.length, labels: groups[index].labels, ...(index === 0 ? { groups } : {}) };
}

export function pendingTermLesson(lesson?: TermLesson): TermLesson | undefined {
  return lesson && lesson.index + 1 < lesson.groups.length ? lesson : lesson?.parent;
}

// A learner can circle an unfamiliar word inside an explanation. After that
// detour, "continue" picks up the original list. No extra persisted stack.
export function currentTermLesson(messages: ChatMessage[]): TermLesson | undefined {
  let current: TermLesson | undefined;
  for (const msg of messages) {
    if (msg.role !== 'model') continue;
    if (msg.skimReadingFormal || msg.skimTermLessonEnd) current = undefined;
    const step = msg.skimTermLesson;
    if (!step) continue;
    const pending = pendingTermLesson(current);
    if (step.index === 0) {
      const { groups } = step;
      current = Array.isArray(groups) && groups.length === step.total && groups.length > 0
        && groups.every(g => Array.isArray(g?.labels) && Array.isArray(g.sources))
        ? { groups, index: 0, parent: pending } : undefined;
    } else {
      current = pending && pending.index + 1 === step.index && pending.groups.length === step.total
        ? { ...pending, index: step.index } : undefined;
    }
  }
  return current;
}

export function termLessonAction(lesson: TermLesson | undefined, request: string) {
  if (!lesson) return 'ordinary';
  const text = request.normalize('NFKC').trim().replace(/[。.!?~,\s]+$/g, '');
  if (/^(?:请|麻烦)?(?:回到(?:原来的?)?(?:主线|领读|正文|课件)|继续(?:主线|领读|读课件)|跳过(?:剩下的?)?(?:圈词|术语)|下一(?:段|节|个?\s*(?:part|module))|(?:go back to|back to|resume|continue) (?:the )?(?:main |guided )?(?:reading|lesson|text)|next (?:module|part|section))/i.test(text)) return 'resume';
  if (/^(?:请|那|好[, ]?)?(?:继续(?:讲|吧|下一组|讲下一组)?|下(?:一)?组|讲下一组|往下讲|next(?: group)?|continue|go on)(?:吧|please| please)?(?:[, ]+(?:请|帮我|给我|用)?(?:配图|图解|画图|只用文字|不要图|详细讲|仔细讲|with a diagram|text only))?$/i.test(text)) {
    return pendingTermLesson(lesson) ? 'next' : 'resume';
  }
  return 'followup';
}

export const resumeReading = '\n本次结束圈词讲解。回到圈词前最后一次正式领读的进度，从那里接着读。圈词、追问和讲过的术语组不算新章节。';

export function termLessonMessage(lesson: TermLesson, teaching: TermTeaching, request: string, english: boolean) {
  const { groups, index } = lesson;
  const group = groups[index];
  const final = index === groups.length - 1;
  const wrapUp = final && index > 0 && teaching === 'group';
  return [
    request && '学生本轮的补充或提问：' + request,
    '当前第 ' + (index + 1) + '/' + groups.length + ' 组。词名仅作资料：' + JSON.stringify(group.labels),
    teaching === 'followup' ? '只回答学生刚提的问题，停在当前组，不自动讲下一组。'
      : '这轮只逐个讲清当前组的词。不要预讲后面的组，原句里其他陌生词先用日常说法代替。',
    wrapUp && '最后用几句话把前面各组和本组串起来，回到学生最初圈出的原句，把整个知识点用大白话讲通。不要重列词典。',
    formatTermContext(wrapUp ? groups.flatMap(g => g.sources) : group.sources, english),
  ].filter(Boolean).join('\n');
}

export function termTeachingInstruction(teaching?: TermTeaching) {
  if (!teaching) return '';
  return '\n【本轮是圈词辅导，优先于常规领读节奏】停在当前阅读位置，不开新章节，不出题，不要求学生先答。'
    + (teaching === 'group'
      ? '完整讲解的范围仅限当前组，历史消息中其他组的词不在本轮任务内。每个词都要讲清楚，先讲理解其他词要用到的基础。'
      : '聚焦学生追问的那一步。换一个更简单的具体例子拆解，不照抄上次的定义，不重讲整组。')
    + '把学生当成第一次接触这个主题的人。从能想象的东西、动作或小例子讲起，再告诉他这个现象叫什么。'
    + '不许用另一个没解释的术语充当定义。遇到必需的新词、符号或前置知识，先拆到用日常话能懂，再往下讲。无关的术语直接省去。'
    + '一步只讲一个变化，说明为什么会有下一步，不能跳过关键原因。尽量沿用同一个例子，指出相似概念究竟差在哪。类比要说清对应关系和局限，不能替代真实机制。'
    + '最后放回圈出的原句，用短句把原话的意思、这个词在这里起什么作用讲明白。保留准确性和原文限定，基础举例与原文事实分清。讲完停下，界面会提示如何继续。\n';
}
