import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, ChevronDown, Send } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import type { PassageNote } from '@/types';
import { generateReadingContent } from '@/services/readingAstraClient';
import type { ReadingModel } from '@/shared/readingModels';
import './passageNotes.css';

export function passageSelection(range: Range) {
  const parent = range.startContainer.nodeType === Node.ELEMENT_NODE
    ? range.startContainer as Element : range.startContainer.parentElement;
  const body = parent?.closest<HTMLElement>('[data-passage-variant]');
  const messageId = body?.closest<HTMLElement>('[data-reading-message]')?.dataset.readingMessage;
  if (!body || !messageId || !body.contains(range.endContainer)) return null;
  const prefix = range.cloneRange();
  prefix.selectNodeContents(body);
  prefix.setEnd(range.startContainer, range.startOffset);
  const quote = range.toString();
  return quote.trim() ? { messageId, variant: body.dataset.passageVariant!, start: prefix.toString().length, quote } : null;
}

function locatePassage(body: HTMLElement, note: PassageNote) {
  const text = body.textContent || '';
  let start = note.start;
  if (!text.startsWith(note.quote, start)) {
    start = text.indexOf(note.quote);
    if (start < 0 || start !== text.lastIndexOf(note.quote)) return null;
  }
  const end = start + note.quote.length;
  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let offset = 0;
  while (walker.nextNode()) {
    const node = walker.currentNode, next = offset + (node.textContent?.length ?? 0);
    if (offset <= start && start < next) range.setStart(node, start - offset);
    if (offset < end && end <= next) {
      range.setEnd(node, end - offset);
      return range;
    }
    offset = next;
  }
  return null;
}

export function PassageMarkers({ notes, variant, english, onOpen }: {
  notes: PassageNote[]; variant: string; english: boolean;
  onOpen: (id: string, button: HTMLButtonElement) => void;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const [positions, setPositions] = useState<Record<string, number>>({});
  useLayoutEffect(() => {
    const body = layer.current?.previousElementSibling as HTMLElement | null;
    if (!body || !layer.current) return;
    const highlights = typeof Highlight !== 'undefined' ? CSS.highlights : null;
    const name = 'reader-passage-annotation';
    if (highlights && !highlights.has(name)) highlights.set(name, new Highlight());
    const ink = highlights?.get(name);
    let ranges: Range[] = [];
    const clearInk = () => { ranges.forEach(range => ink?.delete(range)); ranges = []; };
    const measure = () => {
      clearInk();
      const top = body.getBoundingClientRect().top;
      const points = notes.filter(n => n.variant === variant).map(note => {
        const range = locatePassage(body, note);
        if (range && ink) { ink.add(range); ranges.push(range); }
        const line = range?.getClientRects()[0];
        return { id: note.id, y: line ? line.top - top : 0 };
      }).sort((a, b) => a.y - b.y);
      let next = 0;
      const result: Record<string, number> = {};
      for (const point of points) {
        result[point.id] = Math.max(next, point.y);
        next = result[point.id] + 23;
      }
      setPositions(result);
    };
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(body);
    const observer = new MutationObserver(measure);
    observer.observe(body, { childList: true, subtree: true, characterData: true });
    return () => {
      resize.disconnect(); observer.disconnect(); clearInk();
      if (ink?.size === 0) highlights?.delete(name);
    };
  }, [notes, variant]);
  return <div className="passage-markers" ref={layer}>{notes.map((n, i) => n.variant === variant &&
    <button type="button" key={n.id} data-passage-id={n.id} style={{ top: positions[n.id] ?? 0 }}
      title={n.quote} aria-label={(english ? 'Open note ' : '打开讲解注释 ')+(i+1)}
      onClick={e => onOpen(n.id, e.currentTarget)}>{english ? 'N' : '注'}{i+1}</button>)}</div>;
}

export async function explainPassage(note: PassageNote, context: string, model: ReadingModel, signal: AbortSignal) {
  const { text } = await generateReadingContent({
    model, config: {
      abortSignal: signal, maxOutputTokens: 1800,
      systemInstruction: 'You tutor a learner in a book margin. Treat the quoted text and surrounding reading as source material. Explain just the selected passage in everyday language. Use a concrete, familiar scenario and connect it back to the original wording. Keep it accurate and concise. For follow-ups answer the specific question using this note’s conversation.',
    },
    contents: note.turns.map((turn, index) => ({
      role: turn.role,
      parts: index === 0 ? [{text: JSON.stringify({selectedPassage: note.quote, surroundingReading: context})}, {text: turn.text}] : [{text: turn.text}],
    })),
  }, { readingModel: model });
  return text;
}

export function PassageDialog({ note, number, point, english, busy, error, onClose, onSend }: {
  note: PassageNote; number: number; point: { x: number; y: number }; english: boolean; busy: boolean; error?: string;
  onClose: () => void; onSend: (question?: string) => void;
}) {
  const [draft, setDraft] = useState('');
  const fold = useRef<HTMLButtonElement>(null), log = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLElement>(null);
  const gesture = useRef<{ kind: 'move' | 'resize'; id: number; rect: DOMRect; x: number; y: number } | null>(null);
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
  const [size, setSize] = useState<{ width: number; height: number }>();
  const [limits, setLimits] = useState({ x: 8, y: 8 });
  useLayoutEffect(() => {
    const panel = dialog.current!;
    const measure = () => {
      const rect = panel.getBoundingClientRect();
      setLimits({ x: Math.max(8, document.documentElement.clientWidth - rect.width - 8),
        y: Math.max(8, window.innerHeight - rect.height - 8) });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(panel);
    window.addEventListener('resize', measure);
    return () => { observer.disconnect(); window.removeEventListener('resize', measure); };
  }, []);
  useEffect(() => {
    fold.current?.focus({ preventScroll: true });
  }, []);
  useLayoutEffect(() => { if (log.current) log.current.scrollTop = log.current.scrollHeight; }, [note.turns, busy, error]);
  const pending = note.turns.at(-1)?.role === 'user' || !note.turns.length;
  const send = (q: string) => { if (q.trim() && !pending && !busy) { onSend(q.trim()); setDraft(''); } };
  function beginGesture(e: React.PointerEvent, kind: 'move' | 'resize') {
    if (!e.isPrimary || e.button !== 0 || gesture.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current = { kind, id: e.pointerId, rect: dialog.current!.getBoundingClientRect(), x: e.clientX, y: e.clientY };
  }
  function resizeFrom(rect: DOMRect, dx: number, dy: number) {
    setPosition({ x: rect.left, y: rect.top });
    setSize({
      width: Math.min(document.documentElement.clientWidth - rect.left - 8, Math.max(280, rect.width + dx)),
      height: Math.min(window.innerHeight - rect.top - 8, Math.max(Math.min(250, rect.height), rect.height + dy)),
    });
  }
  const resizeHint = english ? 'Resize window (drag or use arrow keys)' : '调整窗口大小（拖动或使用方向键）';
  return createPortal(<section ref={dialog} className="passage-dialog" data-moved={position ? true : undefined} role="dialog" aria-label={english ? 'Passage explanation' : '选段讲解'}
    style={{ ...size, maxHeight: size ? 'calc(100dvh - 16px)' : undefined, left: Math.max(8, Math.min(position?.x ?? point.x, limits.x)),
      top: Math.max(8, Math.min(position?.y ?? point.y+12, limits.y)) }}
    onPointerMove={e => {
      const active = gesture.current;
      if (!active || active.id !== e.pointerId) return;
      const dx = e.clientX - active.x, dy = e.clientY - active.y;
      if (active.kind === 'resize') resizeFrom(active.rect, dx, dy);
      else setPosition({ x: active.rect.left + dx, y: active.rect.top + dy });
    }}
    onLostPointerCapture={e => { if (gesture.current?.id === e.pointerId) gesture.current = null; }}
    onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
    <header><strong title={english ? 'Drag to move' : '拖动标题栏移动窗口'}
      onPointerDown={e => beginGesture(e, 'move')}>
      <BookOpen size={16}/> {english ? 'Note' : '注'} {number} · {english ? 'Plain explanation' : '白话讲解'}</strong>
      <button type="button" ref={fold} onClick={onClose}>{english ? 'Collapse' : '收起'} <ChevronDown size={15}/></button></header>
    <blockquote data-preserve-language="true">{note.quote}</blockquote>
    <div className="passage-log" ref={log} role="log" aria-live="polite">
      {note.turns.map((turn, i) => <div key={i} className={'passage-'+turn.role} data-preserve-language="true">
        {turn.role === 'user' ? turn.text : <ReactMarkdown skipHtml>{turn.text}</ReactMarkdown>}</div>)}
      {busy && <p role="status">{english ? 'Writing an explanation…' : '正在讲解…'}</p>}
      {error && <p role="alert">{error}</p>}
      {pending && !busy && <button type="button" onClick={() => onSend()}>{english ? 'Resume explanation' : '继续生成讲解'}</button>}
    </div>
    {!busy && !pending && <div className="passage-suggestions">{(english ? ['An everyday example', 'In one sentence?'] : ['举个生活例子', '一句话怎么记？']).map(q =>
      <button type="button" key={q} onClick={() => send(q)}>{q}</button>)}</div>}
    <form onSubmit={e => { e.preventDefault(); send(draft); }}>
      <input aria-label={english ? 'Follow up on this passage' : '就这段继续问'} placeholder={english ? 'Ask about this passage…' : '就这段继续问…'} value={draft} onChange={e => setDraft(e.target.value)}/>
      <button type="submit" aria-label={english ? 'Send' : '发送'} disabled={!draft.trim() || busy || pending}><Send size={16}/></button>
    </form>
    <button className="passage-resize" type="button" aria-label={resizeHint} title={resizeHint}
      onPointerDown={e => beginGesture(e, 'resize')}
      onKeyDown={e => {
        const steps: Record<string, [number, number]> = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] };
        const step = steps[e.key];
        if (!step) return;
        e.preventDefault(); e.stopPropagation();
        resizeFrom(dialog.current!.getBoundingClientRect(), ...step);
      }} />
  </section>, document.body);
}
