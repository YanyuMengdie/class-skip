import React,{useEffect,useMemo,useRef,useState} from 'react';
import {ArrowLeft,ChevronLeft,ChevronRight,Columns2,Maximize2,Minimize2,Pin,Search,Waypoints,X} from 'lucide-react';
import {LectureViewer,type LectureSelection} from './LectureViewer';
import {lectureLabel,searchLectures} from './citations';
import type {Book,Cite,Room} from './lesson';
import {moveTo,position,type Desk} from './lectureDesk';

type Props={
  room:Room; read:(id:string)=>Promise<Book|undefined>;change:(edit:(d:Desk)=>Desk)=>void;
  onAsk:(s:LectureSelection,ink:boolean)=>void;compare:()=>void;
  wide:boolean;expand:()=>void;close:()=>void;lookup?:{q:string};clear:()=>void;
};
function recent(room:Room){
  const pages=new Map<string,Cite>();
  for(const m of [...room.messages].reverse()){
    const item=m.block&&!m.stepId?room.board.find(b=>b.id===m.block):m;
    if(!item)continue;
    for(const ref of item.refs?.length?item.refs:item.cite?[item.cite]:[]){
      const key=ref.doc+':'+ref.page;
      if(!pages.has(key))pages.set(key,ref);
    }
  }
  return [...pages.values()];
}
export function LectureDock({room,read,change,onAsk,compare,wide,expand,close,lookup,clear}:Props){
  const {docs}=room,d=room.desk??{};
  const first=docs.find(doc=>doc.id===d.primary)??docs[0];
  const second=docs.find(doc=>doc.id===d.secondary);
  const [search,setSearch]=useState(false),[q,setQ]=useState('');
  const [results,setResults]=useState<Cite[]>([]);
  const [status,setStatus]=useState('');
  const [list,setList]=useState(false);
  const input=useRef<HTMLInputElement>(null);
  const searchBox=useRef<HTMLDivElement>(null);
  const links=useMemo(()=>recent(room),[room.messages,room.board]);
  const hits=q.trim()?results:links;
  const index=hits.findIndex(c=>c.doc===first?.id&&c.page===position(d,first.id).page);
  useEffect(()=>{
    if(!lookup)return;
    setQ(lookup.q);setSearch(true);setList(true);clear();
  },[lookup]);
  useEffect(()=>{if(search)input.current?.focus();},[search]);
  useEffect(()=>{
    if(!list||!search)return;
    function outside(e:PointerEvent){
      if(!searchBox.current?.contains(e.target as Node))setList(false);
    }
    document.addEventListener('pointerdown',outside);
    return ()=>document.removeEventListener('pointerdown',outside);
  },[list,search]);
  useEffect(()=>{
    if(!search||!q.trim()){setStatus('');setResults([]);return;}
    let valid=true;
    setResults([]);setStatus('正在检索…');
    const timer=setTimeout(async()=>{
      try{
        const books=await Promise.all(docs.map(async doc=>({doc,pages:(await read(doc.id))?.pages??[]})));
        if(!valid)return;
        const matches=searchLectures(books,q,docs.reduce((sum,b)=>sum+b.count,0));
        setResults(matches);
        setStatus(matches.length?'':'没有找到相关页，试试讲义里的原词。');
      }catch{if(valid)setStatus('读取讲义失败，请稍后重试。');}
    },180);
    return ()=>{valid=false;clearTimeout(timer);};
  },[q,search,docs,read]);
  useEffect(()=>{
    if(!search)return;
    const onEscape=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){e.stopPropagation();setList(false);setSearch(false);}
    };
    window.addEventListener('keydown',onEscape,true);
    return ()=>window.removeEventListener('keydown',onEscape,true);
  },[search]);
  if(!first)return null;
  function visit(c:Cite,pair=false){
    setList(false);
    change(prev=>moveTo(prev,docs,c.doc,c.page,c.quote,pair?'secondary':'primary'));
  }
  function toggleFollow(){
    change(prev=>{
      if(prev.follow||!links.length)return {...prev,follow:!prev.follow};
      const c=links[0];
      return moveTo({...prev,follow:true},docs,c.doc,c.page,c.quote,prev.secondary===c.doc?'secondary':'primary',true);
    });
  }
  function togglePair(){
    if(second){change(prev=>({...prev,secondary:undefined}));return;}
    const match=hits.find(c=>c.doc!==first.id)??links.find(c=>c.doc!==first.id);
    const doc=docs.find(doc=>doc.id!==first.id);
    if(match)visit(match,true);
    else if(doc)change(prev=>moveTo(prev,docs,doc.id,undefined,undefined,'secondary'));
  }
  function viewer(doc:typeof first,secondary:boolean){
    const p=position(d,doc.id),side=secondary?'secondary':'primary';
    return <LectureViewer doc={doc} docs={docs} read={read} page={p.page} zoom={p.zoom} highlight={p.quote} label={second?(secondary?'B':'A'):undefined}
      onPage={page=>change(prev=>moveTo(prev,docs,doc.id,page,undefined,side))}
      onDoc={id=>change(prev=>moveTo(prev,docs,id,undefined,undefined,side))}
      onZoom={zoom=>change(prev=>({...prev,positions:{...prev.positions,[doc.id]:{...position(prev,doc.id),zoom}}}))}
      onAsk={onAsk}
      footer={p.quote?<details className="cr-quote"><summary>查看定位原句</summary>{p.quote}</details>:undefined}/>;
  }
  return <>
    <div className="cr-reader-tools">
      <b>原文</b>
      <button onClick={toggleFollow} title={d.follow?'跟随老师引用的原文翻页，点击固定':'已固定，点击跟随老师引用的页码'} aria-pressed={!!d.follow}>
        {d.follow?<Waypoints size={15}/>:<Pin size={15}/>}跟随老师
      </button>
      <button onClick={()=>{setSearch(!search);setList(true);}} aria-pressed={search} title="搜索全部课堂讲义和引用"><Search size={15}/>查找</button>
      {docs.length>1&&<button onClick={togglePair} aria-pressed={!!second} title="并排显示两份讲义"><Columns2 size={15}/>对照</button>}
      <span className="cr-tool-end">
        <button onClick={expand} aria-label={wide?'还原原文':'放大原文窗口'}>{wide?<Minimize2 size={15}/>:<Maximize2 size={15}/>}</button>
        <button onClick={close} aria-label="收起原文"><X size={16}/></button>
      </span>
    </div>
    {search&&<div className="cr-search" ref={searchBox}>
      <div className="cr-query">
        <input type="search" ref={input} placeholder="搜全部讲义，如 rTPJ、L09 P51" aria-label="跨讲义查找" value={q}
          onFocus={()=>setList(true)} onChange={e=>{setQ(e.target.value);setList(true);}}
          onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing&&hits.length)visit(hits[list?0:(index+1)%hits.length]);}}/>
        <button onClick={()=>setList(!list)}>{q.trim()?(index<0?hits.length+' 页':(index+1)+' / '+hits.length):'引用 '+hits.length}</button>
        <button aria-label="上个结果" disabled={!hits.length} onClick={()=>visit(hits[index<=0?hits.length-1:index-1])}><ChevronLeft size={16}/></button>
        <button aria-label="下个结果" disabled={!hits.length} onClick={()=>visit(hits[(index+1)%hits.length])}><ChevronRight size={16}/></button>
        <button aria-label="关闭查找" onClick={()=>setSearch(false)}><X size={15}/></button>
      </div>
      {list&&<div className="cr-hits">
        <small>{status||(!q.trim()?'课堂引用 · 输入关键词可查找全部讲义':'匹配的原文 · 可逐页查看或与左页对照')}</small>
        {hits.slice(0,150).map((c,i)=><div key={c.doc+':'+c.page} className="cr-hit">
          <button aria-pressed={i===index} title={c.name} onClick={()=>visit(c)}>
            <b>{lectureLabel(c.name)} · P{c.page}</b><span>{c.quote||'此页没有文字层'}</span>
          </button>
          {c.doc!==first.id&&<button onClick={()=>visit(c,true)}>对照</button>}
        </div>)}
        {hits.length>150&&<small>显示前 150 页，可用箭头继续翻阅。</small>}
      </div>}
    </div>}
    <div className={'cr-pair'+(second?' split':'')}>{viewer(first,false)}{second&&viewer(second,true)}</div>
    {(d.previous||second)&&<div className="cr-dock-foot">
      {d.previous&&<button onClick={()=>change(prev=>moveTo(prev,docs,d.previous!.doc,d.previous!.page,d.previous!.quote))}>
        <ArrowLeft size={14}/>回到 {lectureLabel(docs.find(x=>x.id===d.previous?.doc)?.name??'原文')} · P{d.previous.page}</button>}
      {second&&<button onClick={compare}>请老师对照这两页</button>}
    </div>}
  </>;
}
