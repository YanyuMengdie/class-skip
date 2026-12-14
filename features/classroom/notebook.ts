import type { Block, Cite, Message, Room } from './lesson';
import type { RecallState } from './recallPracticeModel';
import type { AnimationEntry } from './animation/types';

// Dialogues and drawings are snapshots. Exercises are links so both views use
// the very same attempt history, flashcard schedule and wrong-answer records.
type Text = { title: string; text: string };
export type PageItem = {annotation?:string} & (
  | AnimationEntry
  | ({ id: string; type: 'dialogue'; source: number; refs: Cite[]; original: Text; summary?: Text } & Text)
  | ({ id: string; type: 'note' } & Text)
  | { id: string; type: 'drawing'; snapshot: Block; source?: number }
  | { id: string; type: 'practice'; block: string; title: string; source?: number });

export type Paper = {
  id: string;
  title: string;
  items: PageItem[];
  voice: string;
  retelling: string;
  recall?: RecallState;
};
export type Notebook = { pages: Paper[]; active: string };
export const pinnedPractice = (r: Room, id: string) =>
  !!r.notebook?.pages.some(p => p.items.some(item => item.type === 'practice' && item.block === id));
export const blankPage = (id: string): Paper => ({ id, title: '', items: [], voice: '', retelling: '' });
export const notebookOf = (r: Room): Notebook => r.notebook ?? { pages: [blankPage(r.id)], active: r.id };
export const activePage = (book: Notebook) => book.pages.find(p => p.id === book.active) ?? book.pages[0];
export const pageTitle = (p: Paper) => p.title.trim() || '未命名讲义';
export const editPage = (book: Notebook, id: string, edit: (p: Paper) => Paper): Notebook => ({
  ...book, pages: book.pages.map(page => page.id === id ? edit(page) : page)
});

function sources(turn: Message[]) {
  const refs: Cite[] = [];
  for (const m of turn) {
    for (const c of m.refs?.length ? m.refs : m.cite ? [m.cite] : []) {
      if (!refs.some(r => r.doc === c.doc && r.page === c.page && r.note?.entryId === c.note?.entryId)) refs.push(c);
    }
  }
  return refs;
}

// The classroom transcript is append-only. Several streamed "say" actions
// form one answer. The pin belongs to the last text, not every SSE message.
export function collectTurns(messages: Message[]) {
  const turns = new Map<number, PageItem>();
  let start = 0, question: Message | undefined, end = -1;
  let replies: Message[] = [];
  function flush() {
    if (!replies.length) return;
    const original = {
      title: question?.text.trim() || '课堂讲解',
      text: replies.map(m => m.text).join('\n\n'),
    };
    turns.set(end, {
      type: 'dialogue', id: 'turn-' + start, source: start, ...original, original,
      refs: sources(question ? [...replies, question] : replies)
    });
    replies = [];
  }
  messages.forEach((m, i) => {
    if (m.role !== 'teacher') {
      flush();
      question = m.role === 'user' ? m : undefined;
      start = i;
    } else if ((!m.block || m.stepId) && m.text.trim()) {
      if (!question && !replies.length) start = i;
      replies.push(m);
      end = i;
    }
  });
  flush();
  return turns;
}

export function fromBoard(block: Block, source?: number): PageItem {
  const id = 'block-' + block.id;
  if (source !== undefined && source < 0) source = undefined;
  return block.study
    ? { id, type: 'practice', block: block.id, title: block.title, source }
    : { id, type: 'drawing', snapshot: block, source };
}

export function pinItem(page: Paper, item: PageItem): Paper {
  if (page.items.some(entry => entry.id === item.id)) return page;
  const heading = item.type === 'drawing' ? item.snapshot.title : item.title;
  return {
    ...page,
    title: page.title || heading.split('\n')[0].trim().slice(0, 70),
    items: [...page.items, item],
  };
}

export function reorder(page: Paper, id: string, delta: number) {
  const order = page.items.filter(item => item.type !== 'practice');
  const i = order.findIndex(e => e.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= order.length) return page;
  return { ...page, items: page.items.map(item => item === order[i] ? order[j] : item === order[j] ? order[i] : item) };
}

// Only the chosen page goes into the recall request. A student's attempted
// retelling, hidden original and other pages must never supply the answer key.
export function recallText(page: Paper, board: Block[]) {
  const sections = page.items.map(item => {
    if (item.type === 'practice') {
      const study = board.find(b => b.id === item.block)?.study;
      if (study?.type === 'flashcard') return study.items.map(c => c.front + '\n' + c.back).join('\n');
      if (study?.type === 'quiz') return study.questions.map(q => q.explanation).filter(Boolean).join('\n');
      return '';
    }
    if (item.type === 'drawing') {
      const b = item.snapshot;
      return [b.title, b.text, ...(b.steps?.map(s => s.text) ?? b.rows.map(r => r.join(' | ')))].join('\n');
    }
    if (item.type === 'animation') {
      // Don't pull the animation library (or its drawing code) into a prompt.
      return item.clip.kind === 'lesson'
        ? [item.title,...item.clip.lesson.steps.map(s=>s.explain)].join('\n')
        : [item.title,item.clip.transcript].filter(Boolean).join('\n');
    }
    return item.title + '\n' + item.text;
  });
  return [...sections, page.voice].filter(t => t.trim()).join('\n\n').trim();
}
