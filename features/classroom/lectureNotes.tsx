import React, {createContext, useContext, useEffect, useMemo, useState} from 'react';
import {EyeOff,PanelBottom,StickyNote} from 'lucide-react';
import type {CloudSession, MarkType, PageMark} from '@/types';
import {fetchSessionDetails} from '@/services/firebase';
import {isLocalId} from '@/services/localWorkspace';
import {fetchFileFromUrl, generateFileHash} from '@/lib/pdf/pdfUtils';
import type {Cite,Material} from './lesson';
import './lectureNotes.css';

type Source = Pick<CloudSession,'id'|'userId'|'fileName'|'customTitle'|'fileUrl'>;
type SourceDoc = Pick<Material,'id'|'name'|'sessionId'>;
type RecordData = Pick<CloudSession,'annotations'|'pageComments'|'pageMarks'|'notebookData'>;
type NotesData = RecordData & {hash:string; fileName:string};
type Display='below'|'sticky'|'hidden';
type ReturnLink={target?:Cite;onLocated:()=>void};
type Provider = ReturnLink & {owner:string; sources:Source[]; cache:Map<string,Promise<NotesData>>;mode:Display;chooseMode:(mode:Display)=>void};
const Context = createContext<Provider|null>(null);

export function lectureSources(owner:string,files:CloudSession[]){
  return files.filter(f=>f.userId===owner && (owner==='local')===isLocalId(f.id)
    && f.type==='file' && !f.archived && f.fileUrl && /\.pdf$/i.test(f.fileName));
}

export function LectureNotesProvider({owner,files,children,target,onLocated}:React.PropsWithChildren<ReturnLink & {owner:string; files:CloudSession[]}>){
  const cache=useMemo(()=>new Map<string,Promise<NotesData>>(),[owner]);
  const sources=useMemo(()=>lectureSources(owner,files),[owner,files]);
  const storageKey='cs:handout-mode:'+owner;
  const [mode,setMode]=useState<Display>(()=>{
    const saved=remembered(storageKey);
    return saved==='sticky'||saved==='hidden'?saved:'below';
  });
  function chooseMode(m:Display){
    setMode(m);
    try{localStorage.setItem(storageKey,m);}catch{/* In-memory preference only. */}
  }
  useEffect(()=>{if(target)setMode('below');},[target]);
  return <Context.Provider value={{owner,sources,cache,mode,chooseMode,target,onLocated}}>{children}</Context.Provider>;
}

// Reader keys include the original filename and only a prefix hash. A restored
// classroom copy must match the full PDF before it may read another session.
export async function sameLecture(file:Blob,candidate:Blob){
  if(!file.size||file.size!==candidate.size)return false;
  const size=1024*1024;
  for(let i=0;i<file.size;i+=size){
    const [a,b]=await Promise.all([file,candidate].map(async blob=>new Uint8Array(await blob.slice(i,i+size).arrayBuffer())));
    for(let j=0;j<a.length;j++)if(a[j]!==b[j])return false;
  }
  return true;
}

export function sourceFor(doc:SourceDoc,sources:Source[],choice?:string){
  // A missing explicit ID must not redirect an archived/deleted file to a namesake.
  if(doc.sessionId||choice)return sources.find(s=>s.id===(doc.sessionId||choice));
  const matches=sources.filter(s=>s.fileName===doc.name);
  return matches.length===1?matches[0]:undefined;
}

class DifferentPDF extends Error {}
export async function loadLectureNotes(file:File,doc:SourceDoc,source:Source):Promise<NotesData>{
  if(doc.sessionId!==source.id){
    const candidate=await fetchFileFromUrl(source.fileUrl,source.fileName);
    if(!await sameLecture(file,candidate))throw new DifferentPDF();
  }
  const namedFile=file.name===source.fileName?file:new File([file],source.fileName);
  const [hash,record]=await Promise.all([generateFileHash(namedFile),fetchSessionDetails(source.id,false)]);
  if(record.userId&&record.userId!==source.userId)throw new Error('资料归属已改变');
  const {annotations,pageComments,pageMarks,notebookData}={...source,...record};
  return {hash,fileName:source.fileName,annotations,pageComments,pageMarks,notebookData};
}

export function pageNotes(data:NotesData|undefined,page:number){
  const id='slide-'+data?.hash+'-'+(page-1);
  const filename=data?.fileName??'';
  const sticky=(data?.annotations?.[id]??[]).filter(x=>x.text?.trim()).sort((a,b)=>a.y-b.y||a.x-b.x);
  const comments=(data?.pageComments?.[id]??[]).filter(x=>x.text?.trim()).sort((a,b)=>a.orderIndex-b.orderIndex);
  const marks=data?.pageMarks?.[filename]?.[page]??[];
  const notebook=(data?.notebookData?.[filename]?.[page]??[]).filter(x=>x.text?.trim());
  return {sticky,comments,marks,notebook,count:sticky.length+comments.length+marks.length+notebook.length};
}

const labels:Record<MarkType,string>={core:'核心概念',formula:'公式定理',example:'例题案例',trap:'易错点',exam:'考试重点',difficult:'难点',summary:'总结要点',custom:'自定义'};
export function markLabel(mark:PageMark,type:MarkType){
  return type==='custom'?mark.customTypeName||labels[type]:labels[type];
}
export function annotatedPages(data:NotesData|undefined,count:number){
  const results:{page:number;text:string}[]=[];
  if(!data)return results;
  for(let page=1;page<=count;page++){
    const n=pageNotes(data,page);
    if(!n.count)continue;
    const tags=new Set(n.marks.flatMap(m=>m.types.map(t=>markLabel(m,t))));
    if(n.sticky.length)tags.add('便签');
    if(n.comments.length)tags.add('注释');
    if(n.notebook.length)tags.add('笔记');
    results.push({page,text:[...tags].join(' · ')});
  }
  return results;
}

function remembered(key:string){
  try{return localStorage.getItem(key)??'';}catch{return '';}
}

export function useLectureNotes(doc:Material|undefined,file:File|undefined,page:number){
  const ctx=useContext(Context);
  const key='cs:lesson-source:'+JSON.stringify([ctx?.owner,doc?.id]);
  const [changes,setChanges]=useState(0);
  const [selection,setSelection]=useState<{key:string;id:string}>();
  const choice=selection?.key===key?selection.id:remembered(key);
  const source=doc&&ctx?sourceFor(doc,ctx.sources,choice):undefined;
  const [loaded,setLoaded]=useState<{key:string;data?:NotesData;error?:string}>();
  const mode=ctx?.mode??'below';
  const reveal=()=>{if(mode==='hidden')ctx?.chooseMode('below');setPicker(false);};
  const [picker,setPicker]=useState(false);
  const cache=ctx?.cache;
  const requestKey=JSON.stringify([key,source?.id,source?.fileName,source?.fileUrl]);
  useEffect(()=>{setPicker(false);},[key]);
  useEffect(()=>{
    if(!file||!doc||!cache||!source)return;
    let current=true;
    // A tab switch or comparison can mount the same session twice.
    let result=cache.get(requestKey);
    if(!result){
      result=loadLectureNotes(file,doc,source);
      cache.set(requestKey,result);
      void result.catch(()=>cache.delete(requestKey));
    }
    setLoaded(undefined);
    void result.then(data=>{
      if(!current)return;
      setLoaded({key:requestKey,data});
      if(!doc.sessionId){
        try{localStorage.setItem(key,source.id);}catch{/* session only */}
      }
    }).catch(e=>{
      if(current)setLoaded({key:requestKey,error:e instanceof DifferentPDF?'两份 PDF 内容不同，未载入标签。':'无法读取原讲义标签。'});
    });
    return ()=>{current=false;};
  },[cache,requestKey,changes,!!file]);
  const record=loaded?.key===requestKey?loaded:undefined;
  const loading=!!source&&!record;
  const pages=useMemo(()=>annotatedPages(record?.data,doc?.count??0),[record?.data,doc?.count]);
  const options=doc&&!doc.sessionId&&ctx?ctx.sources:[];
  const link=options.length>0&&!loading&&!pages.length;
  const entries=useMemo(()=>pageNotes(record?.data,page),[record?.data,page]);
  const target=ctx?.target;
  const focus=target&&target.doc===doc?.id&&target.page===page?target:undefined;
  useEffect(()=>{if(focus)setPicker(false);},[focus]);
  return {...entries,mode,owner:ctx?.owner,chooseMode:ctx?.chooseMode,focus,onLocated:ctx?.onLocated,loading,error:record?.error,
    available:!!source||!!options.length,empty:!!record?.data&&!pages.length,
    options,picker,link,pages,choose:(id:string)=>{setSelection({key,id});reveal();setChanges(n=>n+1);},
    reveal,retry:()=>setChanges(n=>n+1),edit:()=>setPicker(!picker)};
}

export type PageNotes=ReturnType<typeof useLectureNotes>;
type Props={notes:PageNotes};
export function LectureNotesToggle({notes:n,onPage}:Props&{onPage:(page:number)=>void}){
  if(!n.available)return null;
  return <div className="cr-lecture-controls">
    {n.loading?<small>读取标签…</small>:n.link||n.picker?
      <button type="button" onClick={n.edit}><StickyNote size={14}/>{n.picker?'取消':'关联标签'}</button>
      :n.error?<button type="button" onClick={n.retry}>重试标签</button>
      :n.empty?<small>暂无标签</small>:null}
    {!!n.pages.length&&<select aria-label="跳到有标签的页" title="跳到有标签的页" value=""
      onChange={e=>{n.reveal();onPage(Number(e.target.value));}}>
      <option value="" disabled>找标签</option>
      {n.pages.map(p=><option key={p.page} value={p.page}>第 {p.page} 页 · {p.text}</option>)}
    </select>}
    {!n.link&&!n.picker&&n.options.length>0&&!!n.pages.length&&
      <button type="button" title="更换关联讲义" aria-label="更换关联讲义" onClick={n.edit}><StickyNote size={14}/></button>}
  </div>;
}

const displays=[
  {id:'below',icon:PanelBottom,name:'下方讲义'},
  {id:'sticky',icon:StickyNote,name:'原位便签'},
  {id:'hidden',icon:EyeOff,name:'隐藏标签'}
] as const;

export function NoteModes({notes:n}:Props){
  return <nav className="cr-note-modes" aria-label="标签显示方式">
    {displays.map(({id,name,icon:Icon})=>
      <button key={id} type="button" aria-pressed={n.mode===id} onClick={()=>n.chooseMode?.(id)}><Icon size={14}/>{name}</button>)}
  </nav>;
}

export function LectureNotesPanel({notes:n}:Props){
  if(!n.error&&!n.picker)return null;
  return <div className="cr-lecture-notes">
    {n.error&&<div role="alert">{n.error}<button type="button" onClick={n.retry}>重试</button></div>}
    {n.picker&&<div className="cr-lecture-link">
      <select aria-label="关联原讲义" value="" onChange={e=>n.choose(e.target.value)}>
        <option value="" disabled>选择资料库中的同一份 PDF</option>
        {n.options.map(s=><option key={s.id} value={s.id}>{s.customTitle||s.fileName} · {s.id.slice(-5)}</option>)}
      </select>
    </div>}
  </div>;
}
