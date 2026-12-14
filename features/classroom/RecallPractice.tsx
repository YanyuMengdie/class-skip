import React, {useEffect, useId, useLayoutEffect, useRef, useState} from 'react';
import {ArrowLeft, ChevronLeft, ChevronRight, FileText, Lightbulb, Network, Play, Plus, Sparkles} from 'lucide-react';
import {position} from './lectureDesk';
import {lectureLabel} from './citations';
import type {Book, Cite, Room} from './lesson';
import {demoRecall, generateRecall, type RecallMap} from './recallModel';
import {
  addRecallSet, blankAnswers, clues, feedback, recallExcerpts, showSuffix, solved,
  type RecallAnswer, type RecallState,
} from './recallPracticeModel';
import './recallPractice.css';

export type {RecallState} from './recallPracticeModel';

type Props = {
  room:Room; notes:string; pageId:string; language:string;
  read:(id:string)=>Promise<Book|undefined>;
  state?:RecallState; save:(value:RecallState)=>void;
  open:(cite:Cite)=>void; close:()=>void;
};

function RecallSetup({room,notes,pageId,language,read,state,save,back}:Props & {back?:()=>void}) {
  const docs=room.docs.filter(doc=>doc.enabled);
  const hasNotes=!!notes.trim();
  const [scope,setScope]=useState(hasNotes?'notes':docs.find(d=>d.id===room.desk?.primary)?.id??docs[0]?.id??'');
  const [range,setRange]=useState<'all'|'page'|'custom'>('all');
  const [first,setFirst]=useState(''),[last,setLast]=useState('');
  const [topic,setTopic]=useState(''),[error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const controller=useRef<AbortController|null>(null);
  const doc=docs.find(d=>d.id===scope);
  const page=doc?position(room.desk??{},doc.id).page:1;
  const start=range==='all'?1:range==='page'?page:Number(first);
  const end=range==='all'?doc?.count??1:range==='page'?page:Number(last);
  const canUse=scope==='notes'?hasNotes:!!doc;
  const options=hasNotes||docs.length>0;

  useEffect(()=>{
    if(!canUse){
      setBusy(false);
      setScope(hasNotes?'notes':docs[0]?.id??'');
      setRange('all');
    }
  },[canUse,hasNotes,docs[0]?.id]);
  useEffect(()=>{
    return ()=>{controller.current?.abort();controller.current=null;};
  },[canUse,scope,pageId,room.id]);

  function cancel(){
    controller.current?.abort();
    controller.current=null;
    setBusy(false);
  }
  async function generate(){
    if(controller.current||!canUse)return;
    const task=new AbortController();
    controller.current=task;
    setBusy(true);setError('');
    try{
      const query=topic.trim();
      let label='本页讲义';
      let pages={};
      if(doc){
        const book=await read(doc.id);
        if(task.signal.aborted)return;
        if(!book)throw Error('找不到这份 PDF，请重新添加。');
        pages=recallExcerpts(doc,book.pages,start,end,query);
        label=doc.name.replace(/\.pdf$/i,'')+' · '+(range==='all'?'整讲':'P'+start+(end===start?'':'–'+end));
      }
      const maps=await generateRecall({pages,notes:doc?undefined:notes.trim().slice(0,24000),topic:query,language},task.signal);
      // Topics often name both answers. Keep them out of the exercise header.
      if(!task.signal.aborted)save(addRecallSet(state,maps,label));
    }catch(e){
      if(!task.signal.aborted)setError(e instanceof Error?e.message:'生成失败，请重试。');
    }finally{
      if(controller.current===task){controller.current=null;setBusy(false);}
    }
  }

  return <div className="cr-rc-setup">
    <Network size={30} strokeWidth={1.45}/>
    <h3>想回忆哪一部分？</h3>
    {options?<form onSubmit={e=>{e.preventDefault();void generate();}}>
      <fieldset disabled={busy}>
        <label>练习范围
          <select value={scope} onChange={e=>{setScope(e.target.value);setRange('all');setError('');}}>
            {hasNotes&&<option value="notes">我的复习讲义 · 当前页</option>}
            {docs.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </label>
        {doc&&<>
          <div className="cr-rc-scope" role="group" aria-label="页码范围">
            <button type="button" aria-pressed={range==='all'} onClick={()=>setRange('all')}>整讲</button>
            <button type="button" aria-pressed={range==='page'} onClick={()=>setRange('page')}>当前页 · P{page}</button>
            <button type="button" aria-pressed={range==='custom'} onClick={()=>{
              if(range!=='custom'){setFirst(String(page));setLast(String(page));setRange('custom');}
            }}>指定页码</button>
          </div>
          {range==='custom'&&<div className="cr-rc-pages">
            <input type="number" aria-label="起始页" required min={1} max={doc.count}
              value={first} onChange={e=>setFirst(e.target.value)}/>
            <span>至</span>
            <input type="number" aria-label="结束页" required min={1} max={doc.count}
              value={last} onChange={e=>setLast(e.target.value)}/>
            <small>共 {doc.count} 页</small>
          </div>}
        </>}
        <label>主题（选填）
          <input type="text" value={topic} onChange={e=>setTopic(e.target.value)} maxLength={240}
            placeholder="例如，两个实验的关键区别"/>
        </label>
        <small>{doc?'只将所选范围内的文字摘录发给模型。':'只将本页讲义'+(notes.trim().length>24000?'的前 24,000 字':'内容')+'发给模型。'}</small>
      </fieldset>
      {error&&<div className="cr-rc-error" role="alert">{error}</div>}
      {busy?<div className="cr-rc-actions">
        <span className="cr-pulse" role="status">正在生成并核对线索…</span>
        <button type="button" onClick={cancel}>取消</button>
      </div>:<button type="submit" className="cr-solid" disabled={!canUse}><Sparkles size={15}/>生成回忆图</button>}
    </form>:<p>把一段对话放进这页讲义，或在资料里勾选一份 PDF，就能生成自己的回忆图。</p>}
    <div className="cr-rc-actions">
      {back&&<button type="button" onClick={back}><ArrowLeft size={15}/>继续上次练习</button>}
      <button type="button" className={options?'':'cr-solid'} disabled={busy} onClick={()=>save(addRecallSet(state,demoRecall,'本地示例'))}>
        <Play size={14}/>试试本地示例
      </button>
    </div>
  </div>;
}

type GraphProps = {
  map:RecallMap; answers:RecallAnswer[]; save:(answers:RecallAnswer[])=>void;
};
function RecallGraph({map,answers,save}:GraphProps) {
  const id=useId();
  const graph=useRef<HTMLDivElement>(null);
  const inputs=useRef<HTMLInputElement[]>([]);
  const [focus,setFocus]=useState(0),[empty,setEmpty]=useState(false);
  const {branches}=map;
  const pending=branches.findIndex((branch,i)=>!solved(branch,answers[i]));
  const done=pending<0;
  const pick=!done&&solved(branches[focus],answers[focus])?pending:focus;
  const hintCount=clues(branches[pick]).length,step=answers[pick].hint;

  // Draw against actual column centres. In a narrow three-way comparison the
  // same connections turn into a vertical trunk beside the three rows.
  useLayoutEffect(()=>{
    const root=graph.current!;
    const title=root.querySelector('h3')!;
    const nodes=Array.from(root.querySelectorAll('.cr-rc-node'));
    const facts=Array.from(root.querySelectorAll('.cr-rc-clue'));
    const paths=root.querySelectorAll('g path');
    function draw(){
      const r=root.getBoundingClientRect();
      const box=(el:Element)=>{
        const b=el.getBoundingClientRect();
        return {x:(b.left+b.right)/2-r.left,y:(b.top+b.bottom)/2-r.top,
          l:b.left-r.left,t:b.top-r.top,r:b.right-r.left,b:b.bottom-r.top};
      };
      const a=box(title);
      nodes.forEach((node,i)=>{
        const b=box(node),c=box(facts[i]),mid=(a.b+b.t)/2;
        const side=c.l>b.r;
        const toNode=side?
          ['M',a.x,a.b,'C',a.x,a.b+33,6,a.b+5,6,a.b+40,'V',b.y-8,'Q',6,b.y,14,b.y,'H',b.l-4]:
          ['M',a.x,a.b,'C',a.x,mid+9,b.x,mid-9,b.x,b.t-5];
        const toClue=side?['M',b.r+2,b.y,'L',c.l-4,c.y]:['M',b.x,b.b+2,'L',c.x,c.t-5];
        paths[2*i].setAttribute('d',toNode.join(' '));
        paths[2*i+1].setAttribute('d',toClue.join(' '));
      });
    }
    draw();
    const observer=new ResizeObserver(draw);
    [root,title,...nodes,...facts,...root.querySelectorAll('.cr-rc-branch')].forEach(el=>observer.observe(el));
    return ()=>observer.disconnect();
  },[map]);

  function patch(index:number, value:Partial<RecallAnswer>){
    setEmpty(false);
    save(answers.map((a,i)=>i===index?{...a,...value,assisted:a.assisted||!!value.hint}:a));
  }
  function check(){
    if(done){save(blankAnswers(map));inputs.current[0].focus();return;}
    if(!answers.some(a=>a.value.trim())){
      inputs.current[focus].focus();setEmpty(true);return;
    }
    save(answers.map((a,i)=>{
      if(!a.value.trim()||a.checked)return a;
      const checked={...a,checked:true,hint:0,assisted:a.assisted||!!a.hint,at:Date.now()};
      return {...checked,matched:solved(branches[i],checked)};
    }));
  }
  return <>
    <div ref={graph} className={'cr-rc-graph'+(branches.length===3?' cr-rc-triple':'')}>
      <svg className="cr-rc-wires" aria-hidden="true" focusable="false" width="100%" height="100%">
        <defs><marker id={id+'arrow'} markerUnits="userSpaceOnUse" markerWidth={8} markerHeight={8} refX={7} refY={4} orient="auto">
          <path d="M0,0 L8,4 L0,8 Z"/>
        </marker></defs>
        <g fill="none" strokeWidth={1.5} strokeLinecap="round" markerEnd={'url(#'+id+'arrow)'}>
          {branches.map((_,i)=><React.Fragment key={i}><path/><path/></React.Fragment>)}
        </g>
      </svg>
      <h3>{map.title}</h3>
      <div className="cr-rc-branches">
        {branches.map((b,i)=>{
          const a=answers[i],ok=solved(b,a),msg=feedback(map,i,a);
          return <div className="cr-rc-branch" key={i}>
            <label className="cr-rc-node" data-result={ok?'correct':a.checked?'review':''} data-target={a.hint&&pick===i?'on':undefined}>
              <input type="text" maxLength={100} ref={el=>{if(el)inputs.current[i]=el;}} value={a.value} spellCheck={false} autoComplete="off"
                aria-label={'第 '+(i+1)+' 空 · '+map.question+' '+b.clue} aria-describedby={id+'tip'+i}
                enterKeyHint={i===branches.length-1?'done':'next'} onFocus={()=>setFocus(i)}
                onChange={e=>patch(i,{value:e.target.value,checked:false,hint:a.hint===clues(b).length?0:a.hint})}
                onKeyDown={e=>{
                  if(e.key!=='Enter'||e.nativeEvent.isComposing||e.keyCode===229)return;
                  e.preventDefault();
                  const other=answers.findIndex((x,j)=>i!==j&&!x.value.trim());
                  if(other>=0)inputs.current[other].focus();else if(!done)check();
                }}/>
              {showSuffix(b,a.value)&&<span>{b.suffix}</span>}
            </label>
            <div className="cr-rc-clue">{b.clue}</div>
            <div className="cr-rc-feedback" id={id+'tip'+i} data-ok={ok} aria-live="polite">{msg}</div>
          </div>;
        })}
      </div>
    </div>
    <div className="cr-rc-bottom">
      {!done&&<button type="button" onClick={()=>{setFocus(pick);patch(pick,{hint:(step+1)%(hintCount+1)});}}>
        <Lightbulb size={15}/>{step===0?'给点提示':step===hintCount?'收起答案':step===hintCount-1?'只看这一空':'再提示一点'}
      </button>}
      <span aria-live="polite">{done?'都对上了。':empty?'先填任意一空就能核对。':map.question}</span>
      <button type="button" className="cr-solid" onClick={check}>{done?'再填一次':'核对答案'}</button>
    </div>
  </>;
}

export function RecallPractice(props:Props){
  const {state,save,close,open}=props;
  const [setup,setSetup]=useState(false);
  const set=state?.sets[state.current];
  const map=set?.maps[set.active];
  const refs=map?.refs?.length?map.refs:map?.cite?[map.cite]:[];
  const creating=setup||!set||!map;
  function update(changes:Partial<NonNullable<typeof set>>){
    if(state)save({...state,sets:state.sets.map((s,i)=>i===state.current?{...s,...changes}:s)});
  }
  return <section className="cr-recall" aria-label="自己回忆">
    <header className="cr-rc-header">
      <button type="button" onClick={close}><ArrowLeft size={15}/>返回白板</button>
      <strong>自己回忆</strong>
      {!creating&&<button type="button" onClick={()=>setSetup(true)}><Plus size={15}/>新建</button>}
    </header>
    <div className="cr-rc-scroll">
      {creating?<RecallSetup {...props} back={map?()=>setSetup(false):undefined} save={value=>{save(value);setSetup(false);}}/>:
        <div className="cr-rc-practice">
          <div className="cr-rc-toolbar">
            {state.sets.length>1?<select value={state.current} aria-label="切换回忆练习" onChange={e=>save({...state,current:Number(e.target.value)})}>
              {state.sets.map((s,i)=><option value={i} key={i}>{state.sets.length-i} · {s.label}</option>)}
            </select>:<span>{set.label}</span>}
            {set.maps.length>1&&<div>
              <button type="button" aria-label="上一张回忆图" disabled={!set.active} onClick={()=>update({active:set.active-1})}><ChevronLeft size={16}/></button>
              <span>{set.active+1} / {set.maps.length}</span>
              <button type="button" aria-label="下一张回忆图" disabled={set.active===set.maps.length-1} onClick={()=>update({active:set.active+1})}><ChevronRight size={16}/></button>
            </div>}
          </div>
          <div className="cr-rc-paper">
            {refs.length>0&&<div className="cr-rc-refs">{refs.map(cite=>
              <button key={cite.doc+':'+cite.page} type="button" className="cr-source" onClick={()=>open(cite)}
                aria-label={'打开原文 '+cite.name+' 第 '+cite.page+' 页'}>
                <FileText size={13}/><span>{lectureLabel(cite.name)}</span> · P{cite.page}
              </button>
            )}</div>}
            <RecallGraph key={state.current+'-'+set.active} map={map} answers={set.answers[set.active]}
              save={next=>update({answers:set.answers.map((answers,i)=>i===set.active?next:answers)})}/>
          </div>
        </div>}
    </div>
  </section>;
}
