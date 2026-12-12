import React, {useEffect, useRef, useState} from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, BookOpenCheck, X } from 'lucide-react';
import type { QuizRound, SkimRecordCardState, TrapItem } from '@/types';
import { useAppLanguage } from '@/shared/i18n/appLanguage';
import ExplanationMarkdown from '@/shared/i18n/ExplanationMarkdown';
import { attempts, correct, inSection, states, scopeKey, sectionName, topic, type Question, type Attempt, type Source, type Round } from './model';
import { explain, generate, locateLegacy } from './generate';
import { Evidence } from './Evidence';
import type { usePractice } from './store';
import './practice.css';

type Store = ReturnType<typeof usePractice>;
export type Target = {ids:string[]; card?:SkimRecordCardState; view:'book'|'setup'|'focus'|'resume'};
type Props = {
  store:Store; target:Target; sources:Source[]; mode:'standard'|'case'; legacy:TrapItem[]; history:QuizRound[];
  onClose:()=>void; onComplete:(r:Round)=>void; onJump:(q:Question)=>void; onLegacy:()=>void;
};
export function SectionPractice({store,id,card,open}:{store:Store;id:string;card:SkimRecordCardState;open:(target:Target)=>void}) {
  const scope=scopeKey([id],card);
  const rounds=store.rounds.filter(r=>r.scope===scope);
  const rows=rounds.flatMap(attempts);
  const unfinished=rounds.some(r=>attempts(r).length<r.items.length);
  const count=store.mistakes.filter(m=>m.q.docId===id && inSection(m.q,card) && m.stage<2).length;
  return <div className="pq-section" onPointerDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}>
    <button type="button" onClick={()=>open({ids:[id],card,view:unfinished?'resume':'setup'})}>{unfinished?'继续本段练习':'练一练本段'}</button>
    {rows.length>0 && <span>答对 {rows.filter(correct).length}/{rows.length}</span>}
    <button type="button" onClick={()=>open({ids:[id],card,view:'book'})}>本段错题 · {count}</button>
  </div>;
}
function Feedback({entry}:{entry:Attempt}) {
  const {q,a}=entry;
  return <div className="pq-feedback">
    {!correct(entry) && <p className="pq-wrong">你的选择 · {q.options[a.index]}<br/>{q.reasons[a.index]}</p>}
    <p><b>{correct(entry)?'答对了':'正确答案'} · {q.options[q.correctIndex]}</b></p>
    <ExplanationMarkdown>{q.explanation}</ExplanationMarkdown>
    <blockquote>{q.quote}</blockquote>
  </div>;
}
const labels=['综合练习','概念辨析','案例应用'];
export function PracticePanel({store,target,sources,mode,legacy,history,onClose,onComplete,onJump,onLegacy}:Props) {
  const {language}=useAppLanguage();
  const {ids,card}=target;
  const scoped=(q:Question)=>(!ids.length || ids.includes(q.docId)) && inSection(q,card);
  const source=(id:string)=>sources.find(s=>s.id===id);
  const scope=scopeKey(ids,card);
  const relevant=store.rounds.filter(r=>r.items.some(scoped));
  const drafts=relevant.filter(r=>(!ids.length || r.scope===scope || (!card && r.items.every(scoped))) && attempts(r).length<r.items.length);
  const resume=target.view==='resume' ? drafts[0] : undefined;
  const [view,setView]=useState<'book'|'setup'|'doing'|'done'|'history'>(resume?'doing':target.view==='book'?'book':'setup');
  const [roundId,setRoundId]=useState(resume?.id);
  const round=store.rounds.find(r=>r.id===roundId);
  const [pos,setPos]=useState(resume ? resume.items.findIndex((_,i)=>!resume.answers[i]) : 0);
  const [pick,setPick]=useState<number>();
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [course,setCourse]=useState('');
  const [doc,setDoc]=useState('');
  const [concept,setConcept]=useState('');
  const [status,setStatus]=useState('pending');
  const [kind,setKind]=useState(mode==='case'?labels[2]:labels[0]);
  const [difficulty,setDifficulty]=useState('考试');
  const [count,setCount]=useState('5');
  const [evidence,setEvidence]=useState<Attempt>();
  const [plain,setPlain]=useState('');
  const area=useRef<HTMLDivElement>(null);
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  const abort=useRef<AbortController | null>(null);
  const lock=useRef(false);
  const scroll=useRef(0);
  useEffect(()=>()=>abort.current?.abort(),[]);
  const mistakes=store.mistakes.filter(m=>scoped(m.q));
  const courseOf=(q:Question)=>source(q.docId)?.course || '未分组';
  const byCourse=mistakes.filter(m=>!course || courseOf(m.q)===course);
  const byDoc=byCourse.filter(m=>!doc || m.q.docId===doc);
  const filtered=byDoc.filter(m=>(!concept || m.q.concept===concept) && (status==='all' || (status==='pending'?m.stage<2:m.stage===Number(status))));
  const [focus,setFocus]=useState<Attempt[]>(()=>target.view==='focus'?filtered:[]);
  const [selected,setSelected]=useState<string[]>(ids);
  const sourceIds=focus.length ? [...new Set(focus.map(m=>m.q.docId))] : selected;
  const rows=round ? attempts(round) : [];
  const wrong=rows.filter(r=>!correct(r));
  const q=round?.items[pos], answer=round?.answers[pos];
  const title=card?sectionName(card):ids.length===1 ? source(ids[0])?.name || mistakes[0]?.q.name : ids.length ? ids.length+' 份讲义' : '全部讲义';
  function show(next:typeof view) {
    if (view==='book' && next!=='book') scroll.current=area.current?.scrollTop ?? 0;
    setView(next); setError(''); setNotice(''); setEvidence(undefined); setPlain('');
    requestAnimationFrame(()=>area.current?.scrollTo(0,next==='book'?scroll.current:0));
  }
  function openRound(r:Round) {
    const first=r.items.findIndex((_,i)=>!r.answers[i]);
    setRoundId(r.id); setPick(undefined); setPos(Math.max(0,first)); show(first<0?'done':'doing');
  }
  async function run(label:string,action:(signal:AbortSignal)=>Promise<void>) {
    if (lock.current) return;
    lock.current=true; setBusy(label); setError('');
    const ctl=new AbortController(); abort.current=ctl;
    try { await action(ctl.signal); }
    catch(e) { if(!ctl.signal.aborted) setError(e instanceof Error ? e.message : '操作失败，请重试。'); }
    finally {lock.current=false;setBusy('');}
  }
  async function start(items:Question[]) {
    if (!items.length) return;
    const r:Round={id:crypto.randomUUID(),createdAt:Date.now(),scope:scopeKey(items.map(q=>q.docId),card),items,answers:{}};
    await store.save(r); openRound(r);
  }
  function retry(entries:Attempt[]) {
    void run('准备原题…',async()=>{
      await start(entries.slice(0,20).map(m=>m.q));
      if (entries.length>20) setNotice('本轮先练 20 道，掌握后可继续练习其余错题。');
    });
  }
  function setup(targets:Attempt[]=[]) {
    setFocus(targets); setSelected(ids.length?ids:doc?[doc]:[...new Set(byCourse.map(m=>m.q.docId))]);
    setCount(String(Math.min(20,Math.max(5,new Set(targets.map(t=>t.q.docId)).size)))); show('setup');
  }
  function create(similar?:Attempt) {
    void run('正在出题并核对原页…',async signal=>{
      const docs=similar?[similar.q.docId]:sourceIds;
      const n=similar?1:Number(count);
      if (!Number.isInteger(n) || n<1 || n>20) throw new Error('每轮可练 1 到 20 题。');
      const material=docs.map(source).filter((s):s is Source=>!!s);
      if (material.length!==docs.length) throw new Error('部分讲义已不可用，请检查资料库。');
      const items=await generate({sources:material,card,count:n,kind:similar?'案例应用':kind,difficulty,focus:similar?[similar]:focus,
        previous:store.rounds.flatMap(r=>r.items).filter(q=>docs.includes(q.docId)),language},signal);
      signal.throwIfAborted(); await start(items);
      if (items.length<n) setNotice('本轮有 '+items.length+' 道题通过原文核对，已跳过重复或无法核对的题。');
    });
  }
  function submit() {
    if (!round || !q || answer || pick==null) return;
    void run('保存作答…',async()=>{
      const next={...round,answers:{...round.answers,[pos]:{index:pick,at:Date.now()}}};
      await store.save(next,pos);
      if (attempts(next).length===next.items.length) onComplete(next);
    });
  }
  const jump=(entry:Attempt)=><button onClick={()=>{setEvidence(entry);setPlain('');setError('');}}>追溯原文 · 第 {entry.q.page} 页 ↗</button>;
  const renderEntry=(entry:Attempt,key:string,meta?:string)=>{
    const {q}=entry;
    return <details key={key} className="pq-item">
      <summary><small>{meta || (correct(entry)?'答对':'答错')} · {source(q.docId)?.name || q.name} · 第 {q.page} 页</small>
        <b>{q.concept}</b><span>{q.question}</span></summary>
      <p className="pq-meta">{q.section}</p>
      <ol type="A">{q.options.map((o,i)=><li key={i}>{o}{q.correctIndex===i?' ✓':i===entry.a.index?' · 你的选择':''}</li>)}</ol>
      <Feedback entry={entry}/>
      <div className="pq-row">{jump(entry)}<button onClick={()=>retry([entry])}>重做原题</button><button onClick={()=>create(entry)}>再来一道类似题</button></div>
    </details>;
  };
  const legacyItems=legacy.filter(t=>!store.rounds.some(r=>r.id==='legacy-'+t.id) && !card && (!ids.length || ids.some(id=>source(id)?.name===t.source)));
  const choices=(options:string[],value:string,choose:(v:string)=>void)=><div className="pq-row">{options.map(o=><button key={o} aria-pressed={o===value} onClick={()=>choose(o)}>{o}</button>)}</div>;
  const actions=<div className="pq-row">
    {filtered.length>0 && <><button className="primary" onClick={()=>retry(filtered)}>重练原题 · {Math.min(filtered.length,20)}</button>
      <button onClick={()=>setup(filtered)}>薄弱点强化</button></>}
    <button onClick={()=>setup()}>综合练习</button>
  </div>;
  return createPortal(<dialog className="pq-backdrop" ref={dialog} aria-label="练习与错题本" onKeyDown={e=>e.stopPropagation()} onCancel={e=>{
    e.preventDefault();
    if (busy) abort.current?.abort();
    else if (evidence) setEvidence(undefined);
    else onClose();
  }}>
    <section className={'pq-window'+(evidence?' pq-wide':'')}>
      <header>
        {evidence && <button onClick={()=>{setEvidence(undefined);setError('');}}><ArrowLeft size={16}/>返回</button>}
        <div><h2><BookOpenCheck size={21}/> {evidence?'原文对照':view==='book'?'错题本':view==='history'?'练习记录':view==='done'?'本轮回顾':card?'练一练本段':'练一练'}</h2>
        <small>{evidence?evidence.q.name:title} {card && !evidence && ' · 第 '+card.pageStart+'–'+card.pageEnd+' 页'}</small></div>
        <button aria-label="关闭练习" onClick={()=>{abort.current?.abort();onClose();}}><X size={19}/></button>
      </header>
      {(busy || error || notice) && <p role="status" className="pq-note">{busy || error || notice}</p>}
      <div className="pq-body" inert={!!busy} ref={area} hidden={!!evidence}>
      {view==='book' && <>
        <div className="pq-row">
        {ids.length!==1 && <>
          <select aria-label="课程" value={course} onChange={e=>{setCourse(e.target.value);setDoc('');setConcept('');}}><option value="">所有课程</option>{[...new Set(mistakes.map(m=>courseOf(m.q)))].map(c=><option key={c}>{c}</option>)}</select>
          <select aria-label="讲义" value={doc} onChange={e=>{setDoc(e.target.value);setConcept('');}}><option value="">所有讲义</option>{[...new Map(byCourse.map(({q})=>[q.docId,source(q.docId)?.name || q.name]))].map(([id,name])=><option value={id} key={id}>{name}</option>)}</select>
        </>}
        <select aria-label="概念" value={concept} onChange={e=>setConcept(e.target.value)}><option value="">所有概念</option>{[...new Set(byDoc.map(m=>m.q.concept))].map(c=><option key={c}>{c}</option>)}</select>
        <select aria-label="掌握状态" value={status} onChange={e=>setStatus(e.target.value)}><option value="pending">尚未掌握</option><option value="all">全部状态</option>{states.map((s,i)=><option value={i} key={s}>{s}</option>)}</select>
        </div>
        <p className="pq-meta">共 {filtered.length} 道 · 同一概念连续答对两道不同题，标记为已掌握。再次答错会重新收录。</p>
        {actions}
        {!filtered.length && <p className="pq-empty">这里暂时没有符合条件的错题。提交答案后，错题会自动归入对应讲义。</p>}
        {filtered.map(m=>renderEntry(m,topic(m.q)+m.q.question,states[m.stage]+' · 错过 '+m.count+' 次 · '+courseOf(m.q)))}
        {legacyItems.length>0 && <><h3>以前手动保存的题目</h3>
          {legacyItems.map(t=><details key={t.id} className="pq-item"><summary><small>{t.source} · 待定位</small>{t.question}</summary>
            <p>{t.explanation}</p>
            {t.answerKind!=='written' && t.userSelectedIndex>=0 && t.userSelectedIndex!==t.correctIndex && <button onClick={()=>run('核对旧题来源…',async signal=>{
              const match=sources.filter(s=>s.name===t.source);
              if (match.length!==1) throw new Error('无法唯一匹配旧讲义，保留为待定位。');
              const item=await locateLegacy(t,match[0],language,signal);
              await store.save({id:'legacy-'+t.id,createdAt:t.createdAt,items:[item],scope:scopeKey([item.docId]),answers:{0:{at:t.createdAt,index:t.userSelectedIndex}}});
            })}>核对原文并归档</button>}
          </details>)}
        </>}
        {!!legacy.length && <button onClick={onLegacy}>管理旧题与手写题</button>}
      </>}

      {view==='setup' && <>
        {drafts.map(d=><button className="pq-draft" key={d.id} onClick={()=>openRound(d)}>继续未完成的练习 · {attempts(d).length}/{d.items.length} · {d.items[0].name}</button>)}
        {focus.length>0 ? <><h3>薄弱点强化</h3><p>{[...new Set(focus.map(m=>m.q.concept))].join('、')}</p>
          <p className="pq-meta">根据上次选错的选项换情境出题，仍以对应原页为依据。</p>
          {sourceIds.length>20 && <p role="alert">每轮最多 20 份讲义，请回到错题本筛选课程或概念。</p>}</> :
          <><h3>练习范围</h3>
          {ids.length===0 ? <div className="pq-sources">{sources.map(s=><label key={s.id}><input type="checkbox" checked={selected.includes(s.id)} onChange={e=>setSelected(e.target.checked?[...selected,s.id]:selected.filter(id=>id!==s.id))}/> {s.course} · {s.name}</label>)}</div> :
          <p>{card?'仅依据本段 PDF 页和领读内容出题，不改变阅读进度。':ids.map(id=>source(id)?.name).join('、')}</p>}</>}
        <h3>题量 · 四选一</h3><div className="pq-row">{choices(['5','10','15','20'],count,setCount)}
          <input aria-label="自定义题数" type="number" min={1} max={20} value={count} onChange={e=>setCount(e.target.value)}/> 题</div>
        <h3>练习方式</h3>{choices(labels,kind,setKind)}
        <h3>难度</h3>{choices(['基础','考试','挑战'],difficulty,setDifficulty)}
        <div className="pq-row pq-bottom"><button className="primary" disabled={!!busy || !sourceIds.length} onClick={()=>create()}>开始练习</button>
          {!!mistakes.length && <button onClick={()=>show('book')}>重练错题</button>}</div>
      </>}
      {view==='doing' && q && round && <>
        <div className="pq-row"><small>{pos+1} / {round.items.length} · {q.name}</small>
          <progress max={round.items.length} value={rows.length}/></div>
        <h3 className="pq-question">{q.question}</h3>
        {q.options.map((o,i)=><button key={i} className={'pq-option '+(answer && i===q.correctIndex?'good':answer && i===answer.index?'bad':'')}
          aria-pressed={(answer?.index ?? pick)===i} disabled={!!answer || !!busy} onClick={()=>setPick(i)}>
          <b>{'ABCD'[i]}</b> {o} {answer && (i===q.correctIndex?' ✓':i===answer.index?' ✕':'')}</button>)}
        {!answer ? <button className="primary pq-bottom" disabled={pick==null || !!busy} onClick={submit}>提交答案</button> : <>
          <h3>{q.concept} · 第 {q.page} 页</h3>
          <Feedback entry={{q,a:answer}}/>
          <div className="pq-row"><button className="primary" onClick={()=>{
            const next=round.items.findIndex((_,i)=>!round.answers[i]);
            if (next<0) show('done'); else {setPos(next);setPick(undefined);area.current?.scrollTo(0,0);}
          }}>{rows.length===round.items.length?'查看本轮结果':'下一题'}</button>{jump({q,a:answer})}</div>
        </>}
      </>}
      {view==='done' && round && <>
        <div className="pq-score"><strong>{Math.round(100*(rows.length-wrong.length)/rows.length)}%</strong>
          <div><b>答对 {rows.length-wrong.length} / {rows.length} 题</b><p>{wrong.length?wrong.length+' 道错题已自动归入对应讲义':'全部答对了'}</p></div></div>
        {[...new Set(rows.map(({q})=>topic(q)))].map(key=>{
          const group=rows.filter(m=>topic(m.q)===key);
          const missed=group.filter(m=>!correct(m)).length;
          return <div key={key} className="pq-group"><span>{group[0].q.concept} <small>{ids.length!==1 && group[0].q.name} · 第 {[...new Set(group.map(m=>m.q.page))].sort((a,b)=>a-b).join('、')} 页</small></span>
            <b className={missed?'pq-wrong':''}>答对 {group.length-missed}/{group.length}</b></div>;
        })}
        <div className="pq-row pq-bottom">{wrong.length>0 && <><button className="primary" onClick={()=>retry(wrong)}>重练本轮错题</button>
          <button onClick={()=>setup(wrong)}>薄弱点强化</button></>}
          <button onClick={()=>setup()}>继续练习</button><button onClick={onClose}>返回</button></div>
        <h3>本轮逐题回顾</h3>{rows.map((m,i)=>renderEntry(m,String(i)))}
      </>}
      {view==='history' && <>
        <h3>历史练习</h3>
        {!relevant.length && <p>还没有练习记录。</p>}
        {relevant.map(r=>{
          const all=attempts(r), subset=all.filter(m=>scoped(m.q));
          return <details key={r.id} className="pq-item"><summary>{new Date(r.createdAt).toLocaleString()} · 已答 {all.length}/{r.items.length}
            <small>当前范围答对 {subset.filter(correct).length}/{subset.length}</small></summary>
            {drafts.includes(r) && <button onClick={()=>openRound(r)}>继续作答</button>}
            {subset.map((m,i)=>renderEntry(m,String(i)))}
          </details>;
        })}
        {!card && history.filter(r=>!store.rounds.some(v=>v.id===r.id)).map(r=><details key={r.id} className="pq-item"><summary>旧版练习 · {r.items.length} 题 · 未记录作答</summary>
          {r.items.map((item,i)=><div key={i}><h3>{item.question}</h3><b>{item.options[item.correctIndex]}</b><p>{item.explanation}</p></div>)}</details>)}
      </>}
      </div>
      {evidence && <div className="pq-split" inert={!!busy}>
        <Evidence q={evidence.q} source={source(evidence.q.docId)}/>
        <div className="pq-detail">
          <small>{evidence.q.section}</small><h3>{evidence.q.concept}</h3><b>{evidence.q.question}</b>
          <Feedback entry={evidence}/>
          {plain && <ExplanationMarkdown>{plain}</ExplanationMarkdown>}
          <div className="pq-row"><button onClick={()=>run('正在讲解…',async signal=>setPlain(await explain(evidence,language,signal)))}>白话讲解</button>
            <button onClick={()=>create(evidence)}>再来一道类似题</button>
            {source(evidence.q.docId) && <button className="primary" onClick={()=>onJump(evidence.q)}>进入讲义第 {evidence.q.page} 页</button>}</div>
        </div>
      </div>}
      <footer inert={!!busy}><small>{store.status}</small>
        {!evidence && <div className="pq-row">
          {view!=='book' && <button onClick={()=>show('book')}>错题本 · {mistakes.filter(m=>m.stage<2).length}</button>}
          {view!=='history' && <button onClick={()=>show('history')}>练习记录</button>}
          {view==='history' && <button onClick={()=>setup()}>练一练</button>}
        </div>}
      </footer>
    </section>
  </dialog>,document.body);
}
