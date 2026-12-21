import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, Library, Loader2, MessageCircleQuestion, X } from 'lucide-react';
import type { ChatMessage, SkimReadingRoute, SkimRecordCardState, SkimRecordDeck } from '@/types';
import { useAppLanguage } from '@/shared/i18n/appLanguage';
import { generateLectureConceptMap } from '@/services/geminiService';
import { extractPdfPageRange } from '@/lib/pdf/pdfUtils';
import { LearningMap } from '@/features/learningMap/LearningMap';
import { readerRoute, readingTrace, recordForNode } from '@/features/learningMap/readerMap';
import { cardForConcept, lectureSegments, repartitionRoute } from '@/features/learningMap/lectureSections';
import type { LearningNode } from '@/features/learningMap/model';
import { useRecordLabels } from './useRecordLabels';
import './readingMap.css';

export type OpenRecord = (cardId: string, page?: number, messageId?: string) => void;
export type MapMaterial = {
  source?:string | null;
  pages?: string[];
  pageStart: number;
  pageEnd: number;
};

interface ReadingMapProps {
  deck?: SkimRecordDeck | null;
  route?: SkimReadingRoute | null;
  messages?: ChatMessage[];
  title?: string;
  renderPractice?: (card: SkimRecordCardState) => React.ReactNode;
  onOpenRecord?: OpenRecord;
  onPage?: (page: number) => void;
  onMessage?: (id: string, page?: number) => void;
  onAsk?: (node: LearningNode) => void;
  onContinue?: () => void;
  onEnrich?: (route: SkimReadingRoute) => void;
  material?: MapMaterial;
  onRepartition?: (route: SkimReadingRoute) => void;
  autoBuild?: boolean;
  tools?: React.ReactNode;
  busy?: boolean;
}

export function SkimRecordShelf({
  deck, route, messages = [], title, renderPractice, onOpenRecord, onPage, onMessage, onEnrich, tools, busy,
  material, onRepartition, autoBuild, onAsk, onContinue,
}: ReadingMapProps) {
  const { language, text } = useAppLanguage();
  const en = language === 'en';
  const labels = useRecordLabels(deck, language);
  const model = readerRoute(route,deck,language,title || text('本讲主线','This lecture'), labels.label);
  const { position, main, detour, visits } = readingTrace(model,messages,deck,en);
  const conceptMode=!!route?.conceptMap?.nodes.length && (!deck || deck.routeId===route.id);
  const first=deck && deck.cards[deck.orderedCardIds[0]];
  const last=deck && deck.cards[deck.orderedCardIds[deck.orderedCardIds.length-1]];
  const bounds=first&&last?{pageStart:first.pageStart,pageEnd:last.pageEnd}
    : material && {pageStart:material.pageStart,pageEnd:material.pageEnd};
  const segments=conceptMode && bounds && route ? lectureSegments(route,bounds,en) : undefined;
  const canBuild=route?.kind==='lecture' && !conceptMode && !!onEnrich && (!deck||route.id===deck.routeId);
  const available=!!bounds && bounds.pageEnd>=bounds.pageStart && !!(material?.source||material?.pages?.length);
  const [pending,setPending] = useState(false);
  const [error,setError] = useState(false);
  const routeKey = [route?.id,language,bounds?.pageStart,bounds?.pageEnd].join(':');
  const live = useRef(routeKey);
  const request=useRef<AbortController|null>(null);
  useEffect(() => {
    live.current = routeKey;
    setPending(false);
    setError(false);
    return () => { live.current = ''; request.current?.abort(); request.current=null; };
  },[routeKey]);

  async function enrich() {
    if (request.current || !route || !onEnrich || !available || !material || !bounds || busy || !navigator.onLine) return;
    const controller=new AbortController();
    request.current=controller;
    setPending(true);
    setError(false);
    try {
      const {pageStart,pageEnd}=bounds;
      const {pages,source}=material;
      const indexed=pages?.slice(pageStart-1,pageEnd)
        .map((s,i)=>s?.trim()?'[P'+(i+pageStart)+'] '+s.trim():'').filter(Boolean).join('\n');
      const pdf=source?.startsWith('data:application/pdf');
      const slice=pdf && (pageStart>1 || (pages?.length??0)>pageEnd);
      const content=slice?await extractPdfPageRange(source!,pageStart,pageEnd):!pdf&&indexed?'':source||'';
      const conceptMap=await generateLectureConceptMap(content,route,language,{
        pageStart,pageEnd,sourcePageStart:slice?pageStart:1,pageIndexedText:indexed?.slice(0,150000),abortSignal:controller.signal,
      });
      if(live.current===routeKey&&!controller.signal.aborted)onEnrich({...route,conceptMap});
    } catch {
      if (live.current === routeKey&&!controller.signal.aborted) setError(true);
    } finally {
      if (request.current===controller) { request.current=null; setPending(false); }
    }
  }

  // Opening the map from a chat is a deliberate request. Never send a
  // previously saved PDF to the model simply because the shelf was restored.
  useEffect(()=>{
    if (!autoBuild || !canBuild || !available || busy || error || pending) return;
    const timer=setTimeout(()=>void enrich(),100);
    return ()=>clearTimeout(timer);
  },[autoBuild,canBuild,available,busy,error,pending,routeKey]);

  if (!model.nodes.length) return <p role="status">{text('没有可用分段，请重新规划。','No sections available. Please replan.')}</p>;
  const initial = position.mainId || (deck?.activeCardId ? deck.cards[deck.activeCardId]?.routeNodeId : undefined);
  const jump = (p:typeof main) => {
    if(!p)return;
    if(p.cardId&&onOpenRecord)return busy?undefined:()=>onOpenRecord(p.cardId!,p.page,p.messageId);
    return onMessage?()=>onMessage(p.messageId,p.page):undefined;
  };
  const cardFor = (n:LearningNode) => deck && (conceptMode
    ? cardForConcept(deck,n,visits.get(n.id)?.page) : recordForNode(deck,n.id));
  const openSegment=(id:string)=>{
    if(busy)return;
    const index=segments?.findIndex(s=>s.id===id)??-1;
    if(!deck){
      const page=segments?.[index]?.pageStart;
      if(page)onPage?.(page);
      return;
    }
    if(!onOpenRecord)return;
    const choices=deck.orderedCardIds.map(k=>deck.cards[k]).filter(c=>c.moduleIndex===route?.nodes[index]?.index);
    const card=choices.find(c=>c.id===deck.activeCardId)??choices.find(c=>c.status!=='completed')??choices[0];
    if(card)onOpenRecord(card.id);
  };
  return <div className="reading-map-shell" data-preserve-language="true">
    {(error || labels.failed) && <div className="reading-map-error" role="alert">
      {error && text('这次没能从原文整理出知识点。原分段和对话已保留。','Could not connect concepts. Your sections and conversations are unchanged.')}
      {labels.failed && <button type="button" onClick={labels.retry}>{text('重试分段翻译','Retry translation')}</button>}
    </div>}
    {canBuild&&<div className="reading-map-upgrade">
      <span role="status">{pending?text('正在读原讲义，整理知识点和它们之间的联系…','Connecting concepts from the lecture…')
        :text('这里显示的是原分段。展开知识点会保留已有对话和进度。','Your current sections are shown. Adding concepts preserves discussions and progress.')}</span>
      <button type="button" className="reading-map-action primary" disabled={busy||pending||!available||!navigator.onLine} onClick={enrich}>
        {pending && <Loader2 size={14} className="animate-spin"/>}
        {error?text('重试','Retry'):text('生成知识地图','Build concept map')}
      </button>
    </div>}
    <div className="reading-map-content">
      <LearningMap key={conceptMode?'concepts':'outline'} route={model} title={title} position={position} initialId={initial}
        heading={route?.title}
        range={bounds&&bounds.pageEnd>=bounds.pageStart?(en?'Pages ':'第 ')+bounds.pageStart+'–'+bounds.pageEnd+(en?'':' 页'):undefined}
        language={en?'en':'zh'} onReturn={jump(main)} onDetour={jump(detour)} tools={tools}
        segments={segments} segmentCount={segments?.length} segmentDisabled={busy||pending}
        maxSegments={bounds?Math.min(7,bounds.pageEnd-bounds.pageStart+1):undefined}
        onSegment={segments&&(deck?onOpenRecord:onPage)?openSegment:undefined}
        segmentActionLabel={deck ? text('进入这一段','Open section') : text('查看原文','Open source')}
        onSegmentCountChange={segments&&onRepartition&&route&&bounds?(count=>{
          if(!busy&&!pending&&count!==segments.length)onRepartition(repartitionRoute(route,bounds,count,en));
        }):undefined}
        onSource={onPage || (deck && !busy && onOpenRecord) ? (src,node) => {
          if (!src.page) return;
          if (onPage) { onPage(src.page); return; }
          const card = deck && (deck.orderedCardIds.map(id=>deck.cards[id]).find(c=>c && c.pageStart<=src.page! && src.page!<=c.pageEnd) || recordForNode(deck,node.id));
          if (card && !busy) onOpenRecord?.(card.id,src.page);
        } : undefined}
        renderStatus={deck ? node => {
          const card = cardFor(node);
          if (!card || (!conceptMode&&card.routeNodeId!==node.id)) return null;
          return <span className="reading-map-record-status">
            {card.status==='completed' ? text('已学完','Completed') : card.status==='in_progress' ? text('学习中','In progress') : text('未开始','Not started')}
          </span>;
        } : undefined}
        renderActions={node => {
          const visit = visits.get(node.id);
          const card = cardFor(node);
          const active = !deck || (card && card.id === deck.activeCardId);
          const canResume = active && onContinue && (!position.mainId || position.mainId === node.id);
          const actions = <>
            {visit && jump(visit) && !(detour && visit === main) && <button className="reading-map-action" type="button" onClick={jump(visit)}>
              {text('回看这段讲解','View explanation')}
            </button>}
            {active && onAsk && <button type="button" className="reading-map-action" disabled={busy} onClick={() => onAsk(node)}>
              <MessageCircleQuestion size={15}/>{text('追问一下','Ask a question')}
            </button>}
            {canResume && <button type="button" className="reading-map-action primary" disabled={busy} onClick={onContinue}>
              {text('继续领读','Continue reading')}<ArrowRight size={15}/>
            </button>}
          </>;
          if (!deck) return actions;
          if (!card) return null;
          return <div className="reading-map-actions">
            {actions}
            {!canResume && <button className="reading-map-action primary" type="button" disabled={busy || !onOpenRecord} onClick={()=>onOpenRecord?.(card.id)}>
              {card.status === 'not_started' ? text('开始这一段','Start this section') : text('继续这一段','Continue this section')}
              {card.routeNodeId!==node.id && card.partIndex && ' · Part '+card.partIndex}
              <ArrowRight size={15}/>
            </button>}
            {renderPractice?.(card)}
          </div>;
        }}/>
    </div>
  </div>;
}

export function LectureSectionList({deck,route,busy,onOpenRecord}:ReadingMapProps & {deck:SkimRecordDeck}) {
  const {language,text}=useAppLanguage();
  const {label}=useRecordLabels(deck,language);
  const cards=deck.orderedCardIds.map(id=>deck.cards[id]).filter(Boolean);
  const n=new Set(cards.map(c=>c.moduleIndex)).size;
  const count=route?.conceptMap?.nodes.length;
  return <aside className="reading-section-list" data-preserve-language="true">
    <h2><Library size={18}/>{text('分段领读','Reading sections')}</h2>
    <p>{text(n+' 段',n+' sections')}{count?text(' · '+count+' 个知识点',' · '+count+' concepts'):''}</p>
    <p>{count?text('在地图上调整段数，知识点和对话都会保留。','Adjust the sections on the map. Concepts and conversations stay together.')
      :text('选择一段，回到上次读到的位置。','Select a section to resume where you stopped.')}</p>
    {cards.map(c=><button key={c.id} type="button" disabled={busy||!onOpenRecord} onClick={()=>onOpenRecord?.(c.id)}>
      <span>{text('第 '+c.moduleIndex+' 段','Section '+c.moduleIndex)}{c.partIndex?' · Part '+c.partIndex:''}
        <span>{c.status==='completed'?text('已学完','Completed'):c.status==='in_progress'?text('学习中','In progress'):text('未开始','Not started')}</span>
      </span>
      <strong>{label(c,'title')}</strong>
      <span>{text('第 ','Pages ')}{c.pageStart}–{c.pageEnd}{text(' 页','')}<ArrowRight size={15}/></span>
    </button>)}
  </aside>;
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
