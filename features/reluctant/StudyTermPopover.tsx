import { ExplanationText } from '@/shared/i18n/ExplanationMarkdown';
import React, { createContext, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { AppLanguage } from '@/types';
import { parseStudyTerms, splitStudyTerms, type StudyTerm } from './studyTerms';
import './studyTerms.css';

const empty: StudyTerm[] = [];
const Context = createContext<{ terms: StudyTerm[]; language?: AppLanguage; preserveContent?: boolean; open?: (term: StudyTerm, trigger: HTMLElement) => void }>({ terms: empty });
export const useStudyTerms = () => useContext(Context);

export function StudyTerms({ terms, language, children, preserveContent = false, definitions = true }: {
  terms?: StudyTerm[]; language: AppLanguage; children: React.ReactNode; preserveContent?: boolean; definitions?: boolean;
}) {
  const validated = useMemo(() => parseStudyTerms(terms) ?? empty, [terms]);
  const [selected, setSelected] = useState<{ term: StudyTerm; trigger: HTMLElement } | null>(null);
  const context = useMemo(() => ({ terms: validated, language, preserveContent,
    open: definitions ? (term: StudyTerm, trigger: HTMLElement) => setSelected({ term, trigger }) : undefined,
  }), [validated, language, preserveContent, definitions]);
  return <Context.Provider value={context}>
    {children}
    {definitions && selected && <TermDialog term={selected.term} trigger={selected.trigger} language={language} onClose={() => setSelected(null)} />}
  </Context.Provider>;
}

function TermDialog({ term, trigger, language, onClose }: { term: StudyTerm; trigger: HTMLElement; language: AppLanguage; onClose: () => void }) {
  const { preserveContent } = useStudyTerms();
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId(); const en = language === 'en';
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => {
      dialog.close();
      // StrictMode immediately sets the effect up again. Do not move focus out
      // of that reopened dialog when the previous cleanup's microtask runs.
      queueMicrotask(() => { if (!dialog.open && trigger.isConnected) trigger.focus(); });
    };
  }, []);
  return <dialog data-preserve-language="true" className="study-term-dialog" ref={ref} aria-labelledby={id} aria-describedby={`${id}-meaning`}
    onCancel={event => { event.preventDefault(); onClose(); }} onClose={event => {
      // close() queues this event. StrictMode may have reopened the same dialog
      // before it arrives; that stale event must not discard the selected term.
      if (!event.currentTarget.open) onClose();
    }} onClick={event => {
      if (event.target !== event.currentTarget) return;
      const box = event.currentTarget.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) onClose();
    }}>
    <div className="study-term-dialog-top"><span>{en ? 'In plain language' : '用大白话说'}</span><button type="button" autoFocus onClick={onClose} aria-label={en ? 'Close definition' : '关闭释义'}>×</button></div>
    <h3 id={id}>{en ? term.english : term.term}</h3>
    {term.term.toLowerCase() !== term.english.toLowerCase() && <p className="study-term-name" lang="en">{term.english}</p>}
    <p id={`${id}-meaning`} className="study-term-meaning">{preserveContent ? term.explanation : <ExplanationText language={language}>{term.explanation}</ExplanationText>}</p>
  </dialog>;
}

export function StudyTermButton({ index, showEnglish, children }: { index: number; showEnglish: boolean; children: React.ReactNode }) {
  const { terms, open, language, preserveContent } = useStudyTerms(); const term = terms[index];
  if (!term) return <>{children}</>;
  const label = <>{!preserveContent && language === 'en' ? term.english : children}
    {language !== 'en' && showEnglish && <span className="study-term-english" lang="en">（{term.english}）</span>}</>;
  if (!open) return <span className="study-term">{label}</span>;
  return <button type="button" className="study-term" aria-haspopup="dialog" onClick={event => open(term, event.currentTarget)}>{label}</button>;
}

/** For plain diagram labels; Markdown remains the responsibility of OverviewProse. */
export function StudyTermText({ value }: { value: string }) {
  const { terms, language, preserveContent } = useStudyTerms();
  if (preserveContent) return <>{value}</>;
  return <>{splitStudyTerms(value, terms).map((part, i) => part.index === undefined ? <ExplanationText key={i} language={language}>{part.text}</ExplanationText>
    : <StudyTermButton key={i} index={part.index} showEnglish={!!part.showEnglish}>{part.text}</StudyTermButton>)}</>;
}
