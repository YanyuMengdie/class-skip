import React,{useEffect,useRef,useState} from 'react';
import {BookOpen,Map as MapIcon,MessageCircleQuestion,Play,X} from 'lucide-react';
import {LearningMap} from '../learningMap/LearningMap';
import type {LearningRoute} from '../learningMap/model';
import type {Book,Cite,Material} from './lesson';
import {segmentRequest,type roomSegments,type lessonPosition,type MapRequest} from './mapProgress';
import {lectureLabel} from './citations';
import {buildRoomMap} from './roomMap';
import './classroomMap.css';

type Props={
  docs:Material[]; language:string; busy:boolean; route?:LearningRoute;
  progress:ReturnType<typeof lessonPosition>; read:(id:string)=>Promise<Book|undefined>;
  segments:ReturnType<typeof roomSegments>; changeCount:(n:number)=>void;
  save:(map:LearningRoute)=>void; close:()=>void; select:()=>void; open:(cite:Cite)=>void;
  trace:(index:number)=>void; teach:(action:MapRequest)=>void;
};

export function ClassroomMap({docs,language,busy,route,progress,segments,changeCount,read,save,close,select,open,trace,teach}:Props){
  const t=(cn:string,en:string)=>language==='en'?en:cn;
  const dialog=useRef<HTMLDialogElement>(null);
  const [error,setError]=useState(''),[attempt,setAttempt]=useState(0);
  const {position,main,detour,lastByNode}=progress;
  const selected=docs.filter(d=>d.enabled);
  const labels=selected.map(d=>lectureLabel(d.name)).join(' · ');
  useEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  // Keyed by the room and selected books. Closing a half-built map cancels
  // only this request, never an in-flight classroom explanation.
  useEffect(()=>{
    if(route||!selected.length)return;
    const ctl=new AbortController();
    setError('');
    void buildRoomMap(docs,read,language,ctl.signal).then(map=>{
      if(!ctl.signal.aborted)save(map);
    }).catch(e=>{
      if(!ctl.signal.aborted)setError(e instanceof Error?e.message:'地图生成失败，请重试。');
    });
    return ()=>ctl.abort();
  },[route,attempt]);
  const closeButton=<button type="button" className="cr-map-close" onClick={close} aria-label={t('关闭学习地图','Close map')}><X size={19}/></button>;
  return <dialog className="cr-map" ref={dialog} aria-label={t('课堂学习地图','Class learning map')}
    onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.target===e.currentTarget)close();}}>
    {route?<LearningMap route={route} position={position} language={language==='en'?'en':'zh'}
      title={labels.length<=50?labels:undefined}
      segments={segments.items} segmentCount={segments.count} maxSegments={segments.max}
      onSegmentCountChange={changeCount} segmentActionLabel={t('讲这一段','Teach this segment')} segmentDisabled={busy}
      onSegment={segments.items.length?id=>{
        const action=segmentRequest(route,segments.items,id);
        if(action)teach(action);
      }:undefined}
      tools={<><button type="button" className="cr-map-action" disabled={busy} onClick={select}>
        <BookOpen size={14}/>{selected.length}{t(' 份讲义',' lectures')}</button>{closeButton}</>}
      onReturn={main?()=>trace(main.index):undefined}
      onDetour={detour?()=>trace(detour.index):undefined}
      onSource={s=>{
        const doc=selected.find(d=>d.id===s.docId);
        if(doc&&s.page)open({doc:doc.id,name:doc.name,page:s.page,quote:s.quote||''});
      }}
      renderActions={node=>{
        const last=lastByNode.get(node.id);
        return <>
          {!node.parentId&&<button type="button" className="cr-map-action primary" disabled={busy} onClick={()=>teach({node,follow:true})}>
            <Play size={14}/>{t('从这里讲','Teach from here')}</button>}
          <button type="button" className="cr-map-action" disabled={busy} onClick={()=>teach({node,follow:false})}>
            <MessageCircleQuestion size={15}/>{t('单独讲讲','Explain as an aside')}</button>
          {last!==undefined&&last!==main?.index&&last!==detour?.index&&
            <button type="button" className="cr-map-action" onClick={()=>trace(last)}>{t('看上次讲解','Last explanation')}</button>}
        </>;
      }}/>
      :<div className="cr-map-wait">
        {closeButton}
        <MapIcon aria-hidden size={30}/>
        <h2>{t('学习地图','Learning map')}</h2>
        {error||!selected.length?<><p role="alert">{error||t('勾选一份或多份讲义，把相关概念串起来。','Choose lectures to connect related concepts.')}</p>
          <div>{error&&<button type="button" className="cr-map-action" onClick={()=>setAttempt(n=>n+1)}>{t('重试','Retry')}</button>}
            <button type="button" className="cr-map-action primary" onClick={select}>{t('选择讲义','Choose lectures')}</button></div></>
        :<><p role="status">{t('正在整理 '+selected.length+' 份讲义中的概念与联系…','Connecting concepts across '+selected.length+' lectures…')}</p>
          <progress aria-label={t('正在整理','Preparing map')}/>
          <p>{selected.map(d=>d.name).join(' · ')}</p></>}
      </div>}
  </dialog>;
}
