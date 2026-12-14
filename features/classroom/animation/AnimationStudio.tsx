import React,{useEffect,useRef,useState} from 'react';
import {ArrowLeft,BookmarkCheck,BookmarkPlus,Clapperboard,PlayCircle,Sparkles,X} from 'lucide-react';
import {uid,type Book,type Cite,type Room} from '../lesson';
import {position} from '../lectureDesk';
import {recallExcerpts} from '../recallPracticeModel';
import type {AnimationEntry,AnimationRoute,DemoId} from './types';
import {generateAnimation} from './generate';
import {demos} from './demos';
import Player from './Player';
import './studio.css';

type Props={
  room:Room; language:string; route:AnimationRoute; notes:string; saved:Set<string>;
  read:(id:string)=>Promise<Book|undefined>;
  open:(cite:Cite)=>void; close:()=>void; ask:(message:string)=>void;
  change:(route:AnimationRoute)=>void; pin:(entry:AnimationEntry)=>void;
  created:(entry:AnimationEntry,request?:string)=>void;
};
const subjects:Record<DemoId,string>={bio:'生物',math:'数学',stats:'统计',light:'物理',psych:'心理'};
const first:AnimationRoute={kind:'demo',id:'bio'};
function sample(id:DemoId):AnimationEntry {
  const lesson=demos[id];
  return {type:'animation',id:'demo-'+id,title:lesson.title,clip:{kind:'demo',id,
    transcript:lesson.steps.map(s=>s.explain).join('\n')}};
}

function Create({room,language,route,read,notes,created}:Pick<Props,'room'|'language'|'read'|'notes'|'created'>&{
  route:Extract<AnimationRoute,{kind:'create'}>;
}){
  const {turn,request}=route;
  const docs=room.docs.filter(d=>d.enabled);
  const primary=docs.find(d=>d.id===room.desk?.primary)??docs[0];
  const [scope,setScope]=useState(turn?'turn':primary?.id??(notes?'notes':'topic'));
  const [topic,setTopic]=useState(request?.slice(0,500)??'');
  const [range,setRange]=useState<'page'|'all'|'custom'>('page');
  const [from,setFrom]=useState(''),[to,setTo]=useState('');
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const current=useRef<AbortController|null>(null);
  const doc=docs.find(d=>d.id===scope);
  const enabled=!!doc||scope==='turn'&&!!turn||scope==='notes'&&!!notes||scope==='topic';
  const page=doc?position(room.desk??{},doc.id).page:1;
  const start=range==='page'?page:range==='all'?1:Number(from);
  const end=range==='page'?page:range==='all'?doc?.count??1:Number(to);
  const text=scope==='turn'&&turn?[turn.title,turn.text].join('\n\n'):scope==='notes'?notes:undefined;
  useEffect(()=>()=>{
    current.current?.abort();current.current=null;
  },[enabled,scope,route]);
  useEffect(()=>{if(!enabled)setBusy(false)},[enabled]);
  async function submit(){
    if(!enabled||current.current)return;
    const ctl=new AbortController();
    current.current=ctl;setBusy(true);setError('');
    try{
      let pages={};
      let origin=scope==='turn'?'这轮对话':scope==='notes'?'本页讲义':'自选主题';
      if(doc){
        const saved=await read(doc.id);
        if(!saved)throw Error('本机找不到这份 PDF，请重新添加。');
        pages=recallExcerpts(doc,saved.pages,start,end,topic);
        origin=doc.name+' · '+(range==='all'?'整讲':'P'+start+(start===end?'':'–'+end));
      }
      const lesson=await generateAnimation({pages,notes:text,topic,language},ctl.signal);
      if(!ctl.signal.aborted)created({id:uid(),type:'animation',title:lesson.title,clip:{kind:'lesson',lesson,origin},
        source:scope==='turn'?turn?.source:undefined},request);
    }catch(e){
      if(!ctl.signal.aborted)setError(e instanceof Error?e.message:'这次没有生成成功，请再试试。');
    }finally{
      if(current.current===ctl){current.current=null;setBusy(false)}
    }
  }
  return <form className="an-create" onSubmit={e=>{e.preventDefault();void submit()}}>
    <Clapperboard size={30} strokeWidth={1.4}/>
    <h2>想看哪个过程？</h2>
    <fieldset disabled={busy}>
      <label>讲解范围
        <select value={scope} onChange={e=>{setScope(e.target.value);setRange('page');setError('')}}>
          {!enabled&&<option value={scope} disabled>资料已取消勾选，请重新选择</option>}
          {turn&&<option value="turn">刚选的这轮对话</option>}
          {docs.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}
          {notes&&<option value="notes">我的复习讲义 · 当前页</option>}
          <option value="topic">自选主题 · 不使用讲义</option>
        </select>
      </label>
      {scope==='turn'&&turn&&<div className="an-excerpt">{turn.title.slice(0,146)}</div>}
      {doc&&<>
        <div className="an-tabs" role="group" aria-label="动画页码范围">
          <button type="button" aria-pressed={range==='page'} onClick={()=>setRange('page')}>当前页 · P{page}</button>
          <button type="button" aria-pressed={range==='custom'} onClick={()=>{
            if(range!=='custom'){setFrom(String(page));setTo(String(page))}setRange('custom');
          }}>指定页码</button>
          <button type="button" aria-pressed={range==='all'} onClick={()=>setRange('all')}>整讲</button>
        </div>
        {range==='custom'&&<div className="an-range">
          <input aria-label="起始页" type="number" value={from} required min={1} max={doc.count} onChange={e=>setFrom(e.target.value)}/>
          至
          <input aria-label="结束页" type="number" value={to} required min={Number(from)||1} max={doc.count} onChange={e=>setTo(e.target.value)}/>
          <small>共 {doc.count} 页</small>
        </div>}
      </>}
      <label>想弄懂的地方{scope!=='topic'?'（选填）':''}
        <textarea rows={3} maxLength={500} value={topic} required={scope==='topic'}
          onChange={e=>setTopic(e.target.value)} placeholder="例如，为什么小禾会先去盒子里找球？请把她看见和没看见的过程画出来。"/>
      </label>
      <small>{doc?'只使用指定范围的 PDF 文字。讲解时可以点页码回看原文。':scope==='topic'?'只发送这个问题，AI 会用通用知识讲解。':
        '只发送选中的文字'+((text?.length??0)>24000?'（前 24,000 字）':'')+'和你的问题。'}生成的示意图会用图形和箭头分步说明。</small>
    </fieldset>
    {error&&<p role="alert" className="cr-alert">{error}</p>}
    {busy?<div className="an-wait">
      <span role="status">正在编排动作和白话讲解…</span>
      <button type="button" onClick={()=>{current.current?.abort();current.current=null;setBusy(false)}}>取消</button>
    </div>:<button className="cr-solid" type="submit" disabled={!enabled||scope==='topic'&&!topic.trim()}><Sparkles size={15}/>生成动画</button>}
  </form>;
}

export default function AnimationStudio(props:Props){
  const {route,change,close,saved,open,ask,pin}=props;
  const [rate,setRate]=useState(1);
  const [previous,setPrevious]=useState<AnimationRoute>();
  const [recent,setRecent]=useState<AnimationEntry>();
  const scroll=useRef<HTMLDivElement>(null);
  const entry=route.kind==='create'?undefined:route.kind==='demo'?sample(route.id):route.entry;
  const demo=entry?.clip.kind==='demo'?entry.clip.id:undefined;
  useEffect(()=>{
    scroll.current?.scrollTo(0,0);
    if(route.kind==='view'&&route.entry.clip.kind==='lesson')setRecent(route.entry);
  },[route]);
  return <div className="an-studio">
    <div className="an-bar">
      <button type="button" onClick={close}><ArrowLeft size={16}/>返回讲义</button>
      {route.kind==='create'?<button type="button" onClick={()=>change(previous??first)}><PlayCircle size={15}/>{previous?'返回动画':'看五科示范'}</button>:
        <button type="button" className="an-new" onClick={()=>{setPrevious(route);change({kind:'create'})}}><Sparkles size={14}/>画我的内容</button>}
      <button type="button" aria-label="关闭动画讲解" onClick={close}><X size={16}/></button>
    </div>
    <div className="an-scroll" ref={scroll}>
      {route.kind==='create'?<Create {...props} route={route} key={route.turn?.source??route.request??'new'}/>:entry&&
        <div className="an-frame">
          <div className="an-library">
            {demo?<div className="an-tabs" role="group" aria-label="动画示范">
              {recent&&<button type="button" onClick={()=>change({kind:'view',entry:recent})}>我的动画</button>}
              {(Object.keys(subjects) as DemoId[]).map(id=>
                <button type="button" key={id} aria-pressed={id===demo} onClick={()=>change({kind:'demo',id})}>{subjects[id]}</button>)}
            </div>:<button type="button" onClick={()=>change(first)}><PlayCircle size={15}/>看五科示范</button>}
            <button type="button" className="an-save" onClick={()=>pin(entry)}>
              {saved.has(entry.id)?<><BookmarkCheck size={15}/>查看已收录</>:<><BookmarkPlus size={15}/>放进白板</>}
            </button>
          </div>
          <Player clip={entry.clip} key={entry.id} open={open} ask={ask} rate={rate} setRate={setRate}/>
          {!demo&&!saved.has(entry.id)&&<small>想留着复习，点「放进白板」保存到当前讲义。</small>}
        </div>}
    </div>
  </div>;
}
