import React, { useLayoutEffect, useMemo, useState, type RefObject } from 'react';
import { Highlighter, PenLine, Quote, Undo2, X } from 'lucide-react';
import { useStudyDraft } from '@/features/studySupport/useStudyDraft';
import { locatePassage } from './PassageNotes';
import { termCandidates, termFromElement } from './termSelection';
import { termExcerpts, type ReadingTerm } from './termPrompt';
import { includesTerm, readTermDraft, TERM_LIMIT, toggleTerm, updateTermDraft } from './termDraft';
import './readingTerms.css';

// Keep references alongside the existing local text draft, scoped to this tab and section.
export function useReadingTerms(scope: string, input: string, setInput: (value: string) => void, english: boolean) {
  const [raw, store] = useStudyDraft('skimTerms:' + scope);
  const draft = useMemo(() => readTermDraft(raw), [raw]);
  const [mode, setMode] = useState<string | null>(null);
  const picking = mode === scope;
  const attached = !!draft.inserted && !!input.trim();
  const edited = attached && !input.includes(draft.inserted);
  const update = (terms: ReadingTerm[], compose: boolean) => {
    const next = updateTermDraft(draft, input, terms, compose, english);
    if (next.input !== input) setInput(next.input);
    store(terms.length ? JSON.stringify({ terms, inserted: next.inserted }) : '');
  };
  const toggle = (term: ReadingTerm) => {
    const next = toggleTerm(draft.terms, term);
    if (next !== draft.terms) update(next, attached);
    if (next.length > draft.terms.length) setMode(scope);
  };
  const compose = () => {
    update(draft.terms, !attached);
    if (!attached) setMode(null);
  };
  const detach = () => {
    if (draft.inserted) store(JSON.stringify({ terms: draft.terms, inserted: '' }));
  };
  const clear = () => { store(''); setMode(null); };
  return { terms: draft.terms, picking, setPicking: (on: boolean) => setMode(on ? scope : null),
    toggle, compose, clear, detach, attached, edited, english };
}
type Selection = ReturnType<typeof useReadingTerms>;

export function TermSwitch({ selection, disabled, onBegin }: { selection: Selection; disabled: boolean; onBegin?: () => void }) {
  const { picking, setPicking, english } = selection;
  return <button type="button" className="reader-term-switch" disabled={disabled} aria-pressed={picking}
    onClick={() => { setPicking(!picking); if (!picking) onBegin?.(); }}><Highlighter size={14} aria-hidden />
    {english ? (picking ? 'Done' : 'Pick terms') : (picking ? '结束圈词' : '圈词')}</button>;
}

export function TermBar({ selection, disabled, onCompose }: {
  selection: Selection; disabled: boolean; onCompose: () => void;
}) {
  const { terms, picking, toggle, attached, edited, english } = selection;
  const excerpts = useMemo(() => termExcerpts(terms), [terms]);
  if (!terms.length && !picking) return null;
  const action = edited ? (english ? 'Detach quotes' : '取消引用')
    : attached ? (english ? 'Undo insert' : '撤回填入') : (english ? 'Draft question' : '帮我写提问');
  return <div className="reader-term-bar" data-preserve-language="true">
    <div className="reader-term-row">
      <div className="reader-term-list" aria-live="polite">
        <span>{english ? 'Unfamiliar terms' : '不熟悉的词'}</span>
        {!terms.length && <small>{english ? 'Tap underlined terms or select any word.' : '点选带下划线的词，也可以直接划词。'}</small>}
        {terms.map(term => <button key={term.text} type="button" disabled={disabled} onClick={() => toggle(term)}
          aria-label={(english ? 'Remove ' : '移除') + term.text}><span>{term.text}</span><X size={13} aria-hidden /></button>)}
      </div>
      {!!terms.length && <button type="button" className="reader-term-compose" data-filled={attached} disabled={disabled}
        onClick={onCompose}>{attached ? <Undo2 size={14} aria-hidden /> : <PenLine size={14} aria-hidden />}{action}</button>}
    </div>
    {terms.length === TERM_LIMIT && <small role="status">{english ? 'Up to 12 terms at a time. Remove one to change it.' : '每次最多选 12 个词，移除一个就能换词。'}</small>}
    {attached && <details className="reader-term-sources">
      <summary><Quote size={13} aria-hidden />{english ? 'Attached excerpts · ' + excerpts.length : '已附 ' + excerpts.length + ' 处原文'}</summary>
      <div>{excerpts.map(({heading,sentence}, index) => <blockquote key={index}>
        {heading && heading !== sentence && <strong>{heading}</strong>}{sentence}
      </blockquote>)}</div>
    </details>}
    {edited && <small>{english ? 'Edits kept. Changing the selection only updates the quotes.' : '已保留手动编辑的提问，增减词语只更新引用。'}</small>}
  </div>;
}

// Keep the existing Markdown, offsets and definition dialogs intact. Only opt in
// to single-click selection while picking. A drag still uses the passage menu.
export function useTermHighlights(
  stream: RefObject<HTMLDivElement | null>, selection: Selection,
  visible: boolean, busy: boolean, revision: string,
) {
  const { terms, picking, toggle } = selection;
  useLayoutEffect(() => {
    const container = stream.current;
    if (!visible || !container || (!terms.length && !picking)) return;
    const highlight = typeof Highlight !== 'undefined' && CSS.highlights ? new Highlight() : null;
    const name = 'reader-unfamiliar-term';
    const marked: HTMLElement[] = [];
    const clear = () => {
      highlight?.clear();
      for (const el of marked) {
        delete el.dataset.termPick;
        el.removeAttribute('aria-pressed');
        if (el.matches('strong')) { el.removeAttribute('role'); el.removeAttribute('tabindex'); }
        else if (el.matches('button.study-term')) el.setAttribute('aria-haspopup', 'dialog');
      }
      marked.length = 0;
    };
    const mark = () => {
      clear();
      for (const body of container.querySelectorAll<HTMLElement>('[data-passage-variant]')) {
        const id = body.closest<HTMLElement>('[data-reading-message]')?.dataset.readingMessage;
        const local = terms.filter(t => t.messageId === id && t.variant === body.dataset.passageVariant);
        for (const term of local) {
          const range = locatePassage(body, term);
          if (range && highlight) highlight.add(range);
        }
        if (!picking || busy) continue;
        for (const el of termCandidates(body)) {
          marked.push(el);
          el.dataset.termPick = '';
          if (el.matches('strong')) { el.setAttribute('role', 'button'); el.tabIndex = 0; }
          else el.removeAttribute('aria-haspopup');
          el.setAttribute('aria-pressed', String(includesTerm(terms, el.textContent || '')));
        }
      }
    };
    if (highlight) CSS.highlights.set(name, highlight);
    mark();
    const observer = new MutationObserver(mark);
    observer.observe(container, { childList: true, characterData: true, subtree: true });
    return () => {
      observer.disconnect();
      clear();
      if (highlight && CSS.highlights.get(name) === highlight) CSS.highlights.delete(name);
    };
  }, [stream, visible, terms, picking, busy, revision]);
  return (event: React.MouseEvent | React.KeyboardEvent) => {
    if (!visible || !picking || busy || !(event.target instanceof Element)) return;
    const el = event.target.closest<HTMLElement>('[data-term-pick]');
    if (!el) return;
    if ('key' in event && (!el.matches('strong') || ![' ', 'Enter'].includes(event.key) || event.repeat)) return;
    event.stopPropagation();
    event.preventDefault();
    if ('detail' in event && event.detail > 0 && window.getSelection()?.toString().trim()) return;
    const term = termFromElement(el);
    if (term) toggle(term);
  };
}
