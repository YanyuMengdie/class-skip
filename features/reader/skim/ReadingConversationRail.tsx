import React, { useEffect, useRef, useState, type RefObject } from 'react';

type Entry = { id: string; author: string; excerpt: string };
type Props = {
  entries: Entry[];
  english: boolean;
  streamRef: RefObject<HTMLDivElement | null>;
  messageRefs: RefObject<Record<string, HTMLDivElement | null>>;
  onJump: (stream: HTMLElement, message: HTMLElement) => void;
  onCancelJump: () => void;
};

export function ReadingConversationRail({ entries, english, streamRef, messageRefs, onJump, onCancelJump }: Props) {
  const nav = useRef<HTMLElement>(null);
  const ticks = useRef<HTMLDivElement>(null);
  const touch = useRef(false);
  const destination = useRef<string | null>(null);
  const [active, setActive] = useState(0);
  const [preview, setPreview] = useState<{ id: string; y: number } | null>(null);
  const [bookmark, setBookmark] = useState<{ id: string; offset: number; top: number } | null>(null);
  const previewEntry = preview && entries.find(entry => entry.id === preview.id);

  useEffect(() => {
    const stream = streamRef.current;
    if (!stream) return;
    const sync = () => {
      const top = stream.getBoundingClientRect().top + 14;
      let low = 0;
      let high = entries.length;
      while (low + 1 < high) {
        const mid = Math.floor((low + high) / 2);
        const node = messageRefs.current[entries[mid].id];
        if (node && node.getBoundingClientRect().top <= top) low = mid;
        else high = mid;
      }
      // Short messages near the end cannot always be aligned to the top.
      if (destination.current && stream.scrollHeight - stream.clientHeight - stream.scrollTop < 2) {
        const target = entries.findIndex(entry => entry.id === destination.current);
        if (target > low) low = target;
      }
      setActive(low);
    };
    const resumeTracking = () => { destination.current = null; sync(); };
    const observer = new ResizeObserver(sync);
    observer.observe(stream);
    for (const { id } of entries) {
      const node = messageRefs.current[id];
      if (node) observer.observe(node);
    }
    sync();
    stream.addEventListener('scroll', sync, { passive: true });
    stream.addEventListener('wheel', resumeTracking, { passive: true });
    stream.addEventListener('pointerdown', resumeTracking);
    stream.addEventListener('keydown', resumeTracking);
    return () => {
      observer.disconnect();
      stream.removeEventListener('scroll', sync);
      stream.removeEventListener('wheel', resumeTracking);
      stream.removeEventListener('pointerdown', resumeTracking);
      stream.removeEventListener('keydown', resumeTracking);
    };
  }, [entries, streamRef, messageRefs]);

  useEffect(() => {
    const list = ticks.current;
    const tick = list?.children[active] as HTMLElement | undefined;
    if (!list || !tick) return;
    const offset = tick.getBoundingClientRect().top - list.getBoundingClientRect().top;
    if (offset < 0) list.scrollTop += offset;
    else if (offset + tick.offsetHeight > list.clientHeight) list.scrollTop += offset + tick.offsetHeight - list.clientHeight;
  }, [active, entries.length]);

  useEffect(() => {
    if (!preview) return;
    const outside = (e: PointerEvent) => { if (!nav.current?.contains(e.target as Node)) setPreview(null); };
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') setPreview(null); };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [preview]);

  function peek(entry: Entry, button: HTMLElement) {
    if (nav.current) setPreview({ id: entry.id, y: button.getBoundingClientRect().top - nav.current.getBoundingClientRect().top });
  }
  function jump(id: string) {
    const stream = streamRef.current;
    const node = messageRefs.current[id];
    if (!stream || !node) return;
    const current = entries[active];
    const anchor = current && messageRefs.current[current.id];
    if (!bookmark && anchor) setBookmark({ id: current.id, offset: anchor.getBoundingClientRect().top - stream.getBoundingClientRect().top, top: stream.scrollTop });
    destination.current = id;
    setPreview(null);
    setActive(entries.findIndex(entry => entry.id === id));
    onJump(stream, node);
  }
  function goBack() {
    const stream = streamRef.current;
    if (!stream || !bookmark) return;
    onCancelJump();
    const anchor = messageRefs.current[bookmark.id];
    stream.scrollTop = anchor ? stream.scrollTop + anchor.getBoundingClientRect().top - stream.getBoundingClientRect().top - bookmark.offset : bookmark.top;
    destination.current = null;
    setActive(Math.max(0, entries.findIndex(entry => entry.id === bookmark.id)));
    setBookmark(null);
    setPreview(null);
  }

  return <nav className="reader-turn-rail" ref={nav} aria-label={english ? 'Conversation navigation' : '领读对话导航'}
    onPointerLeave={event => { if (event.pointerType !== 'touch') setPreview(null); }}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setPreview(null); }}>
    <div className="reader-turn-ticks" ref={ticks} onScroll={() => setPreview(null)}>
      {entries.map((entry, index) => <button type="button" key={entry.id}
        aria-current={index === active ? 'location' : undefined}
        aria-label={`${index + 1} · ${entry.author} · ${entry.excerpt}`}
        onPointerEnter={event => { if (event.pointerType === 'mouse') peek(entry, event.currentTarget); }}
        onPointerDown={event => { touch.current = event.pointerType === 'touch' || event.pointerType === 'pen'; }}
        onFocus={event => { if (!touch.current) peek(entry, event.currentTarget); }}
        onKeyDown={() => { touch.current = false; }}
        onClick={event => {
          if (touch.current && preview?.id !== entry.id) peek(entry, event.currentTarget);
          else jump(entry.id);
        }} />)}
    </div>
    {preview && previewEntry && <div className="reader-turn-preview" style={{ top: `clamp(0px, ${preview.y}px, max(0px, 100% - 8rem))` }}>
      <strong>{previewEntry.author} · {entries.indexOf(previewEntry) + 1} / {entries.length}</strong>
      <p>{previewEntry.excerpt}</p>
      <button type="button" onClick={() => jump(previewEntry.id)}>{english ? 'Jump to message' : '跳到这条消息'} ↗</button>
    </div>}
    {bookmark && <button type="button" className="reader-turn-back" onClick={goBack}>↶ {english ? 'Back to where I was' : '回到刚才的位置'}</button>}
  </nav>;
}
