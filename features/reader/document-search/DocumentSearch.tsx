import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, FileText, ScanText, Search, StickyNote, X } from 'lucide-react';
import type { Slide, SlideAnnotation } from '@/types';
import { localizeText as t } from '@/shared/i18n/appLanguage';
import { annotationPlainText, searchDocument, type SearchEntry, type SearchHit } from './search';
import { indexPages, type OcrProgress } from './ocrIndex';
import './documentSearch.css';

export interface SearchDocument {
  documentKey: string;
  slides: Slide[];
  pageTexts: string[];
  annotations: Record<string, SlideAnnotation[]>;
  onJumpToPage: (page: number) => void;
  // The phone reader renders only the visible page.
  pdfFile?: File;
}

interface Props {
  document: SearchDocument;
  page: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onTarget: (hit: SearchHit | null) => void;
}

const initial: OcrProgress = { pages: new Map(), failed: 0, done: false };
const keyOf = (hit: SearchHit) => [hit.source, hit.page, hit.noteId].join(':');
const icons = { pdf: FileText, note: StickyNote, ocr: ScanText };

function usePageText({ documentKey, slides, pdfFile }: SearchDocument, page: number) {
  const current = useRef(page);
  current.current = page;
  const [progress, setProgress] = useState(initial);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let pdf: Promise<import('pdfjs-dist').PDFDocumentProxy> | undefined;
    const loadPageImage = pdfFile && (async (number: number) => {
      const { loadPdfDocumentFromFile, renderPdfPageToCanvas } = await import('@/lib/pdf/pdfUtils');
      signal.throwIfAborted();
      const doc = await (pdf ??= loadPdfDocumentFromFile(pdfFile));
      signal.throwIfAborted();
      const canvas = window.document.createElement('canvas');
      await renderPdfPageToCanvas(doc, number, canvas, 2);
      signal.throwIfAborted();
      const url = canvas.toDataURL('image/png');
      canvas.width = canvas.height = 0;
      return url;
    });
    void indexPages({ documentKey, slides, signal, loadPageImage,
      currentPage: () => current.current, onProgress: setProgress,
    }).finally(() => pdf?.then(doc => doc.destroy()).catch(() => {}));
    return () => controller.abort();
  }, [documentKey, slides, pdfFile, attempt]);
  return { progress, retry: () => setAttempt(n => n + 1) };
}

export function SearchButton({ open, toggle }: { open: boolean; toggle: () => void }) {
  const title = t('查找原文、便签和图片文字', 'Find in PDF, notes and images');
  return <button type="button" className="reader-find-trigger" onClick={toggle} aria-expanded={open}
    title={title + ' (Ctrl+F / ⌘F)'} aria-label={title} aria-keyshortcuts="Control+f Meta+f">
    <Search size={16}/><span>{t('查找', 'Find')}</span>
  </button>;
}

export function DocumentSearch({ document: doc, page, open, onOpenChange, onTarget }: Props) {
  const { progress, retry } = usePageText(doc, page);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | SearchHit['source']>('all');
  const [selected, setSelected] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const active = open && !!query.trim();
  const entries = useMemo(() => {
    if (!active) return [];
    const values: SearchEntry[] = [];
    for (const { id, pageNumber: page } of doc.slides) {
      values.push({ source: 'pdf', page, text: doc.pageTexts[page - 1] ?? '' });
      doc.annotations[id]?.forEach((note, i) => values.push({
        source: 'note', page, noteId: note.id, noteNumber: i + 1, text: annotationPlainText(note.text),
      }));
    }
    return values;
  }, [active, doc.slides, doc.pageTexts, doc.annotations]);
  const hits = useMemo(() => {
    if (!active) return [];
    const recognized: SearchEntry[] = Array.from(progress.pages, ([page, text]) => ({ page, text, source: 'ocr' }));
    return searchDocument([...entries, ...recognized], query);
  }, [active, entries, query, progress.pages]);
  const results = filter === 'all' ? hits : hits.filter(hit => hit.source === filter);
  const index = results.findIndex(hit => keyOf(hit) === selected && hit.page === page);
  const focus = () => { input.current?.focus({ preventScroll: true }); input.current?.select(); };
  useEffect(() => { if (open) focus(); }, [open]);
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'f') {
        const modal = window.document.querySelector('[aria-modal="true"],dialog[open]');
        if (modal && !modal.contains(input.current)) return;
        event.preventDefault();
        if (open) focus();
        else onOpenChange(true);
      } else if (open && event.key === 'Escape') {
        event.preventDefault();
        onOpenChange(false);
      }
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [open, onOpenChange]);
  useEffect(() => {
    if (list.current) list.current.scrollTop = 0;
  }, [query, filter]);
  useEffect(() => {
    list.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [index, selected]);

  if (!open) return null;
  function resetTarget() {
    setSelected('');
    onTarget(null);
  }
  function jump(hit: SearchHit) {
    setSelected(keyOf(hit));
    // Clicking the same result again should bring it back into view.
    onTarget({ ...hit });
    doc.onJumpToPage(hit.page);
  }
  function step(direction: number) {
    if (!results.length) return;
    const next = index < 0 ? (direction < 0 ? results.length - 1 : 0)
      : (index + direction + results.length) % results.length;
    jump(results[next]);
  }
  const labels = { all: t('全部', 'All'), pdf: t('原文', 'PDF'), note: t('便签', 'Notes'), ocr: t('图片文字', 'OCR') };
  const waiting = !progress.done && (filter === 'all' || filter === 'ocr');
  const total = doc.slides.length;
  return <section className="reader-document-search" role="search" aria-label={t('查找本讲义', 'Search this document')}>
    <div className="reader-find-row">
      <label>
        <Search size={16}/>
        <input type="search" ref={input} value={query} autoComplete="off" spellCheck={false}
          aria-label={t('搜索关键词', 'Keyword')} placeholder={t('查找原文、便签和图片文字', 'Find in PDF, notes and images')}
          onChange={event => { setQuery(event.target.value); resetTarget(); }}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'Escape') { event.preventDefault(); onOpenChange(false); }
            if (event.key === 'Enter' || event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              step(event.shiftKey || event.key === 'ArrowUp' ? -1 : 1);
            }
          }}/>
        {active && <small role="status">{index >= 0 ? (index + 1) + ' / ' : ''}{results.length}</small>}
      </label>
      <button type="button" onClick={() => step(-1)} disabled={!results.length} aria-label={t('上一条', 'Previous match')}><ChevronUp size={17}/></button>
      <button type="button" onClick={() => step(1)} disabled={!results.length} aria-label={t('下一条', 'Next match')}><ChevronDown size={17}/></button>
      <button type="button" onClick={() => onOpenChange(false)} aria-label={t('关闭查找', 'Close search')}><X size={17}/></button>
    </div>
    <div className="reader-find-options">
      {(['all','pdf','note','ocr'] as const).map(source =>
        <button key={source} type="button" aria-pressed={filter === source}
          onClick={() => { setFilter(source); resetTarget(); }}>
          {labels[source]}{active && <span>{source === 'all' ? hits.length : hits.filter(hit => hit.source === source).length}</span>}
        </button>)}
      <div className="reader-find-status">
        {!progress.done ? t(`正在识别图片 ${progress.pages.size + progress.failed}/${total} 页`, `Scanning images ${progress.pages.size + progress.failed}/${total}`)
          : progress.failed ? <>{t(`${progress.failed} 页图片未识别`, `OCR failed on ${progress.failed} pages`)}
            <button type="button" onClick={retry}>{t('重试', 'Retry')}</button></>
          : t(`图片识别完成 · 共 ${total} 页`, `All ${total} pages indexed`)}
      </div>
    </div>
    {active && <div ref={list} className="reader-find-results" data-preserve-language="true">
      {!results.length && <p>{waiting ? t('暂未找到，图片识别仍在进行', 'No matches yet. Still scanning images.')
        : t('未找到匹配内容', 'No matches found')}</p>}
      {results.map((hit, i) => {
        const Icon = icons[hit.source];
        return <button type="button" key={keyOf(hit)} data-source={hit.source}
          aria-current={index === i} onClick={() => jump(hit)}>
          <b>{t(`第 ${hit.page} 页`, `P. ${hit.page}`)}</b>
          <span><Icon size={13}/>{labels[hit.source]}{hit.noteNumber ? ' ' + hit.noteNumber : ''}</span>
          <span>{hit.snippet.slice(0, hit.start)}<mark>{hit.snippet.slice(hit.start, hit.end)}</mark>{hit.snippet.slice(hit.end)}</span>
        </button>;
      })}
    </div>}
  </section>;
}
