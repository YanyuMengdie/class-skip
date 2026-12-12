import type { CloudSession, QuizData, SkimRecordCardState } from '@/types';

export interface Source {
  id: string;
  name: string;
  course?: string;
  url?: string;
  session?: CloudSession;
  file?: File;
  pages?: string[];
  cards?: SkimRecordCardState[];
}
export type Question = QuizData & {
  docId: string;
  name: string;
  concept: string;
  quote: string;
  page: number;
  section: string;
  reasons: string[];
};
export type Answer = { index: number; at: number };
export type Round = {
  id: string;
  scope: string;
  createdAt: number;
  items: Question[];
  answers: Record<string, Answer>;
};
export type Attempt = { q: Question; a: Answer };
export const states = ['待重练','巩固中','已掌握'] as const;
export type Mistake = Attempt & { count: number; stage: number; last: number };
export const normalize = (s: string) => s.normalize('NFKC').replace(/\s+/g,'').toLowerCase();
export const topic = (q: Question) => JSON.stringify([q.docId,normalize(q.concept)]);
export const stem = (q: QuizData) => normalize(q.question).replace(/[\p{P}]/gu,'');
export const correct = ({q,a}: Attempt) => q.correctIndex === a.index;
export const sectionName = (card: SkimRecordCardState) =>
  'Module '+card.moduleIndex+(card.partIndex == null ? '' : ' · Part '+card.partIndex)+' · '+card.title;
export const scopeKey = (ids: string[], card?: SkimRecordCardState) =>
  JSON.stringify([[...new Set(ids)].sort(), card && [card.id,card.pageStart,card.pageEnd,card.title]]);
export const inSection = (q: Question, card?: SkimRecordCardState) =>
  !card || (q.page >= card.pageStart && q.page <= card.pageEnd);
export function attempts(round: Round): Attempt[] {
  return round.items.flatMap((q,i)=>round.answers[i] ? [{q,a:round.answers[i]}] : []);
}
export function notebook(rounds: Round[]): Mistake[] {
  const byQuestion = new Map<string,Mistake>();
  const streaks = new Map<string,Set<string>>();
  for (const {q,a} of rounds.flatMap(attempts).sort((x,y)=>x.a.at-y.a.at)) {
    const key = topic(q), id = stem(q);
    if (a.index === q.correctIndex) {
      streaks.get(key)?.add(id);
      continue;
    }
    streaks.set(key,new Set());
    const wrongKey = JSON.stringify([key,id]);
    byQuestion.set(wrongKey,{q,a,count:(byQuestion.get(wrongKey)?.count ?? 0)+1, stage:0,last:a.at});
  }
  return [...byQuestion.values()].map(m=>({...m,stage:Math.min(2,streaks.get(topic(m.q))!.size)}))
    .sort((a,b)=>a.stage-b.stage || b.last-a.last);
}
export type Page = {page:number; text:string};
export function evidencePage(pages: Page[], quote: string, suggested: unknown) {
  const target = normalize(quote);
  if (target.length < 6) return;
  const matches = pages.filter(p=>normalize(p.text).includes(target));
  return matches.find(p=>p.page===suggested) ?? (matches.length===1 ? matches[0] : undefined);
}
export function validate(raw: Partial<Question>, source: Source, pages: Page[], card?: SkimRecordCardState, focus?: Question): Question | null {
  const {question,options,correctIndex,concept,quote,explanation,reasons} = raw;
  const valid = (s: unknown): s is string => typeof s==='string' && !!s.trim() && s.length<=1200;
  if (!valid(question) || !valid(concept) || !valid(quote) || !valid(explanation)
    || typeof correctIndex!=='number' || !Number.isInteger(correctIndex) || correctIndex<0 || correctIndex>3
    || !Array.isArray(options) || options.length!==4 || !options.every(valid) || new Set(options.map(normalize)).size!==4
    || !Array.isArray(reasons) || reasons.length!==4 || !reasons.every(valid)) return null;
  const match = evidencePage(pages,quote,raw.page);
  if (!match || (card && (match.page<card.pageStart || match.page>card.pageEnd))
    || (focus && (match.page!==focus.page || normalize(concept)!==normalize(focus.concept)))) return null;
  const section = card ?? source.cards?.find(c=>match.page>=c.pageStart && match.page<=c.pageEnd);
  return {docId:source.id,name:source.name,question,options,correctIndex,concept:focus?.concept ?? concept.trim(),quote,
    explanation,reasons,page:match.page,section:section ? sectionName(section) : focus?.section || ''};
}
