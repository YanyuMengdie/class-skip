import React, {createContext, useContext, useEffect, useMemo, useState} from 'react';
import {StickyNote} from 'lucide-react';
import katex from 'katex';
import type {CloudSession, MarkType, PageMark, SlideAnnotation} from '@/types';
import {fetchSessionDetails} from '@/services/firebase';
import {isLocalId} from '@/services/localWorkspace';
import {fetchFileFromUrl, generateFileHash} from '@/lib/pdf/pdfUtils';
import type {Material} from './lesson';
import './lectureNotes.css';

type Source = Pick<CloudSession,'id'|'userId'|'fileName'|'customTitle'|'fileUrl'>;
type SourceDoc = Pick<Material,'id'|'name'|'sessionId'>;
type RecordData = Pick<CloudSession,'annotations'|'pageComments'|'pageMarks'|'notebookData'>;
type NotesData = RecordData & {hash:string; fileName:string};
type Provider = {owner:string; sources:Source[]; cache:Map<string,Promise<NotesData>>};
const Context = createContext<Provider|null>(null);

export function lectureSources(owner:string,files:CloudSession[]){
  return files.filter(f=>f.userId===owner && (owner==='local')===isLocalId(f.id)
    && f.type==='file' && !f.archived && f.fileUrl && /\.pdf$/i.test(f.fileName));
}

export function LectureNotesProvider({owner,files,children}:React.PropsWithChildren<{owner:string; files:CloudSession[]}>){
  const cache=useMemo(()=>new Map<string,Promise<NotesData>>(),[owner]);
  const sources=useMemo(()=>lectureSources(owner,files),[owner,files]);
  return <Context.Provider value={{owner,sources,cache}}>{children}</Context.Provider>;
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
  const sticky=(data?.annotations?.[id]??[]).filter(x=>x.text?.trim());
  const comments=(data?.pageComments?.[id]??[]).filter(x=>x.text?.trim()).sort((a,b)=>a.orderIndex-b.orderIndex);
  const marks=data?.pageMarks?.[filename]?.[page]??[];
  const notebook=(data?.notebookData?.[filename]?.[page]??[]).filter(x=>x.text?.trim());
  return {sticky,comments,marks,notebook,count:sticky.length+comments.length+marks.length+notebook.length};
}

const labels:Record<MarkType,string>={core:'核心概念',formula:'公式定理',example:'例题案例',trap:'易错点',exam:'考试重点',difficult:'难点',summary:'总结要点',custom:'自定义'};
function markLabel(mark:PageMark,type:MarkType){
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
  const [visible,setVisible]=useState(true);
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
  return {...pageNotes(record?.data,page),visible,loading,error:record?.error,available:!!source||!!options.length,empty:!!record?.data&&!pages.length,
    options,picker,link,pages,choose:(id:string)=>{setSelection({key,id});setPicker(false);setVisible(true);setChanges(n=>n+1);},
    toggle:()=>{if(link||picker)setPicker(!picker);else setVisible(v=>!v);},
    reveal:()=>{setVisible(true);setPicker(false);},
    retry:()=>setChanges(n=>n+1),edit:()=>setPicker(!picker)};
}

type Props={notes:ReturnType<typeof useLectureNotes>};
export function LectureNotesToggle({notes:n,onPage}:Props&{onPage?:(page:number)=>void}){
  if(!n.available)return null;
  let label=n.count?'标签 '+n.count:'标签';
  let title=n.visible?'隐藏便签、标记和注释':'显示便签、标记和注释';
  if(n.picker){label='取消';title='取消关联选择';}
  else if(n.loading){label='标签…';title='读取原讲义标签中';}
  else if(n.empty){label='标签 0';title=n.link?'暂无标签，点此更换关联讲义':'本讲义暂无标签';}
  else if(n.link){label='关联标签';title='关联原讲义标签';}
  else if(n.error){label='重试';title='重试读取标签';}
  return <div className="cr-lecture-controls">
    <button type="button" title={title} aria-label={title}
      disabled={!n.link&&!n.pages.length&&!n.error}
      aria-pressed={n.link||n.picker?n.picker:!!n.pages.length&&n.visible} onClick={n.error&&!n.link?n.retry:n.toggle}>
      <StickyNote size={14}/>{label}
    </button>
    {!!n.pages.length&&onPage&&<select aria-label="跳到有标签的页" title="跳到有标签的页" value=""
      onChange={e=>{n.reveal();onPage(Number(e.target.value));}}>
      <option value="" disabled>找标签</option>
      {n.pages.map(p=><option key={p.page} value={p.page}>第 {p.page} 页 · {p.text}</option>)}
    </select>}
  </div>;
}

// Reader notes contain pasted HTML. Rebuild formatting from an inert template
// rather than mounting stored elements, external URLs or event handlers.
const formatting=new Set(['br','p','div','ol','ul','li','table','thead','tbody','tr','th','td','b','strong','i','em','sub','sup','u','mark','code']);
function Formula({source}:{source:string}){
  const element=React.useRef<HTMLSpanElement>(null);
  useEffect(()=>{
    if(!element.current)return;
    try{katex.render(source,element.current,{trust:false,maxSize:10,throwOnError:true});}
    catch{element.current.textContent=source;}
  },[source]);
  return <span ref={element}/>;
}
function richText(text:string){
  const template=document.createElement('template');
  template.innerHTML=text.replace(/&lt;br\s*\/?&gt;/gi,'<br>');
  function render(node:Node,index:number):React.ReactNode{
    if(node.nodeType===3)return node.textContent;
    if(node.nodeType!==1)return null;
    const el=node as Element;
    const tag=el.localName;
    if(['script','style','iframe','object','template'].includes(tag))return null;
    if(tag==='br')return <br key={index}/>;
    if(el.classList.contains('katex')){
      const source=el.querySelector('annotation')?.textContent;
      return source?<Formula key={index} source={source}/>:el.textContent;
    }
    return React.createElement(formatting.has(tag)?tag:React.Fragment,{key:index},Array.from(el.childNodes,render));
  }
  return Array.from(template.content.childNodes,render);
}
const StickyText=React.memo(({text}:{text:string})=><>{richText(text)}</>);
function Sticky({note,index}:{note:SlideAnnotation;index:number}){
  const width=Math.max(105,note.width||240),height=Math.max(50,note.height||120);
  return <div className="cr-lecture-sticky" tabIndex={0} role="region" aria-label={'原文便签 '+(index+1)}
    style={{
      width:'min('+width+'px, 80%)',height:'min('+height+'px, 72%)',
      left:'clamp(0px,'+note.x+'%,max(20%,100% - '+width+'px))',
      top:'clamp(0px,'+note.y+'%,max(28%,100% - '+height+'px))',
      color:note.color,fontWeight:note.isBold?700:400,fontSize:Math.max(12,Math.min(24,note.fontSize||14)),
    }}>
    <StickyText text={note.text}/>
  </div>;
}

export function LectureNotesOverlay({notes:n}:Props){
  if(!n.visible||!n.sticky.length)return null;
  return <div className="cr-lecture-overlay">{n.sticky.map((note,i)=><Sticky key={note.id} note={note} index={i}/>)}</div>;
}

export function LectureNotesPanel({notes:n}:Props){
  if(!n.available||!n.visible&&!n.picker)return null;
  if(!n.count&&!n.error&&!n.picker)return null;
  return <div className="cr-lecture-notes">
    {n.error&&<div role="alert">{n.error}<button type="button" onClick={n.retry}>重试</button></div>}
    {n.options.length>0&&<div className="cr-lecture-link">
      {n.picker?<select aria-label="关联原讲义" value="" onChange={e=>n.choose(e.target.value)}>
        <option value="" disabled>选择资料库中的同一份 PDF</option>
        {n.options.map(s=><option key={s.id} value={s.id}>{s.customTitle||s.fileName} · {s.id.slice(-5)}</option>)}
      </select>:<button type="button" onClick={n.edit}>更换关联讲义</button>}
    </div>}
    {n.visible&&!n.picker&&<>
      {n.marks.map(m=><div key={m.id}>{m.types.map(t=>
        <span className="cr-lecture-mark" key={t}>{markLabel(m,t)}</span>)}{m.note}</div>)}
      {n.comments.map(c=><div key={c.id}><b>本页注释</b>{c.text}</div>)}
      {n.notebook.map(v=><div key={v.id}><b>笔记</b>{v.text}</div>)}
    </>}
  </div>;
}
