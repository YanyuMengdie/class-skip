import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, Loader2, X } from 'lucide-react';
import type { ChatMessage, SkimReadingRoute, SkimRecordCardState, SkimRecordDeck } from '@/types';
import { useAppLanguage } from '@/shared/i18n/appLanguage';
import { enrichLectureMap } from '@/services/geminiService';
import { LearningMap } from '@/features/learningMap/LearningMap';
import { readerRoute, readingTrace, recordForNode } from '@/features/learningMap/readerMap';
import { useRecordLabels } from './useRecordLabels';
import './readingMap.css';

export type OpenRecord = (cardId: string, page?: number, messageId?: string) => void;

interface ReadingMapProps {
  deck?: SkimRecordDeck | null;
  route?: SkimReadingRoute | null;
  messages?: ChatMessage[];
  title?: string;
  renderPractice?: (card: SkimRecordCardState) => React.ReactNode;
  onOpenRecord?: OpenRecord;
  onPage?: (page: number) => void;
  onMessage?: (id: string, page?: number) => void;
  onEnrich?: (route: SkimReadingRoute) => void;
  tools?: React.ReactNode;
  busy?: boolean;
}

export function SkimRecordShelf({
  deck, route, messages = [], title, renderPractice, onOpenRecord, onPage, onMessage, onEnrich, tools, busy,
}: ReadingMapProps) {
  const { language, text } = useAppLanguage();
  const en = language === 'en';
  const labels = useRecordLabels(deck, language);
  const model = readerRoute(route,deck,language,title || text('本讲主线','This lecture'), labels.label);
  const { position, main, visits } = readingTrace(model,messages,deck,en);
  const [pending,setPending] = useState(false);
  const [error,setError] = useState(false);
  const routeKey = route?.id + ':' + language;
  const live = useRef(routeKey);
  useEffect(() => {
    live.current = routeKey;
    setPending(false);
    setError(false);
    return () => { live.current = ''; };
  },[routeKey]);

  async function enrich() {
    if (pending || !route || !onEnrich) return;
    setPending(true);
    setError(false);
    try {
      const next = await enrichLectureMap(route,language);
      if (live.current === routeKey) onEnrich(next);
    } catch {
      if (live.current === routeKey) setError(true);
    } finally {
      if (live.current === routeKey) setPending(false);
    }
  }

  if (!model.nodes.length) return <p role="status">{text('没有可用分段，请重新规划。','No sections available. Please replan.')}</p>;
  const initial = deck?.activeCardId ? deck.cards[deck.activeCardId]?.routeNodeId : undefined;
  const back = main && (main.cardId && onOpenRecord && !busy
    ? () => onOpenRecord(main.cardId!,main.page,main.messageId)
    : onMessage ? () => onMessage(main.messageId,main.page) : undefined);
  return <div className="reading-map-shell" data-preserve-language="true">
    {(error || labels.failed) && <div className="reading-map-error" role="alert">
      {error && text('这次未能补全主线，原分段和对话已保留。','Could not connect the topics. Your sections and conversations are unchanged.')}
      {labels.failed && <button type="button" onClick={labels.retry}>{text('重试分段翻译','Retry translation')}</button>}
    </div>}
    <div className="reading-map-content">
      <LearningMap route={model} position={position} initialId={initial} language={en?'en':'zh'} onReturn={back}
        tools={<>
          {route?.kind === 'lecture' && !route.mapQuestion && onEnrich &&
            <button type="button" className="reading-map-action" disabled={busy || pending} onClick={enrich}>
              {pending && <Loader2 size={14} className="animate-spin"/>}
              {pending ? text('正在串联','Connecting') : text('生成主线','Connect topics')}
            </button>}
          {tools}
        </>}
        onSource={onPage || (deck && !busy && onOpenRecord) ? (src,node) => {
          if (!src.page) return;
          if (onPage) { onPage(src.page); return; }
          const card = deck && (deck.orderedCardIds.map(id=>deck.cards[id]).find(c=>c && c.pageStart<=src.page! && src.page!<=c.pageEnd) || recordForNode(deck,node.id));
          if (card && !busy) onOpenRecord?.(card.id,src.page);
        } : undefined}
        renderStatus={deck ? node => {
          const card = recordForNode(deck,node.id);
          if (!card || card.routeNodeId !== node.id) return null;
          return <span className="reading-map-record-status">
            {card.status==='completed' ? text('已学完','Completed') : card.status==='in_progress' ? text('学习中','In progress') : text('未开始','Not started')}
          </span>;
        } : undefined}
        renderActions={node => {
          const visit = visits.get(node.id);
          if (!deck) return visit && onMessage ? <button className="reading-map-action primary" type="button" onClick={() => onMessage(visit.messageId,visit.page)}>
            {text('回看这段讲解','View explanation')}<ArrowRight size={15}/>
          </button> : null;
          const card = recordForNode(deck,node.id);
          if (!card) return null;
          return <div className="reading-map-actions">
            <button className="reading-map-action primary" type="button" disabled={busy || !onOpenRecord} onClick={()=>onOpenRecord?.(card.id)}>
              {card.status === 'not_started' ? text('开始这一段','Start this section') : text('继续这一段','Continue this section')}
              {card.routeNodeId!==node.id && card.partIndex && ' · Part '+card.partIndex}
              <ArrowRight size={15}/>
            </button>
            {renderPractice?.(card)}
          </div>;
        }}/>
    </div>
  </div>;
}

// A native dialog keeps the reading surface mounted, including scroll,
// selection and unsent questions. Closing the map never navigates the PDF.
export function ReaderMapDialog({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const {text} = useAppLanguage();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  },[]);
  return createPortal(<dialog ref={ref} className="reading-map-dialog" aria-label={text('学习地图','Learning map')}
    onCancel={e=>{e.preventDefault();onClose();}} onClick={e=>{if(e.target===ref.current)onClose();}}>
    <div className="reading-map-body">{children}</div>
  </dialog>,document.body);
}

export function CloseReaderMap({ onClick }: { onClick:()=>void }) {
  const {text}=useAppLanguage();
  return <button type="button" className="reading-map-action" onClick={onClick} aria-label={text('关闭学习地图','Close learning map')}><X size={18}/></button>;
}
