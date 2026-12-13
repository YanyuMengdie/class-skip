import React,{useEffect,useRef,useState} from 'react';
import {ArrowDown,ArrowLeft,ArrowRight,ArrowUp,BookOpen,Check,ChevronRight,ChevronsRight,
  CircleHelp,ClipboardList,Layers,Lightbulb,PenLine,RotateCcw,X} from 'lucide-react';
import {PassageReply} from '@/features/reader/skim/PassageReply';
import type {Cite} from './lesson';
import {SourceLink} from './Sources';
import {needsReview,optionsFor,progressReport,questionOrder,quizTypes,ready,responseText,
  reviseAnswer,solutionText,submitQuiz,summary,supportsRubric} from './quizStudioModel';
import type {Confidence,QuizAnswer,QuizGrade,QuizPack,QuizQuestion} from './quizStudioModel';
import './quizStudio.css';

type Props={
  pack:QuizPack;
  previous?:QuizPack[];
  update:(p:QuizPack)=>void;
  open:(c:Cite)=>void;
  grade:(q:QuizQuestion,answer:string)=>Promise<QuizGrade>;
  cancelGrade?:()=>void;
  ask:(q:QuizQuestion,action:'why'|'plain'|'ink'|'similar'|'mistake',answer:string)=>void;
  cards:(qs:QuizQuestion[])=>void;
  record:(q:QuizQuestion,answer:string,correct:boolean,guessed:boolean)=>void;
};
type InputProps={
  q:QuizQuestion;a:QuizAnswer;readonly:boolean;change:(patch:Partial<QuizAnswer>)=>void;
};
const confidence:Record<Confidence,string>={guess:'纯猜的',unsure:'不太确定',sure:'很确定'};
const matches=(q:QuizQuestion,a:QuizAnswer)=>a.selected.filter(i=>i>=0).length===q.pairs?.length;
const label=(s:string)=>s.length>60?s.slice(0,59)+'…':s;

function AnswerInput({q,a,readonly,change}:InputProps){
  const {selected}=a;
  const choose=(next:number[])=>change({selected:next});
  if(supportsRubric(q)||q.kind==='fill'){
    if(readonly)return <div className="qs-writing"><small>你的回答</small><p>{a.text||'未填写'}</p></div>;
    return <label className="qs-editor">
      {supportsRubric(q)&&<small>按自己的思路作答 · 提交后按评分点给出模拟评分</small>}
      <textarea value={a.text} rows={q.kind==='fill'?2:6} maxLength={4000}
        aria-label={q.kind==='fill'?'填空答案':'你的回答'} placeholder={q.kind==='fill'?'填写答案…':'可以先写出你想到的第一点…'}
        onKeyDown={e=>e.stopPropagation()} onChange={e=>change({text:e.target.value})}/>
    </label>;
  }
  if(q.kind==='match'){
    const options=questionOrder(q);
    return <div className="qs-pairs">
      {q.pairs?.map(([left],i)=>{
        const value=selected[i]??-1;
        return <label key={i} className={readonly?(value===i?'qs-right':'qs-wrong'):''}>
          <span>{left}</span>
          {readonly?<span>{q.pairs?.[value]?.[1]??'未配对'} {value===i?'✓':'✕'}</span>:
            <select value={value} onChange={e=>{
              const chosen=Number(e.target.value),next=q.pairs!.map((_,n)=>selected[n]??-1);
              const other=next.indexOf(chosen);
              if(chosen>=0&&other>=0)next[other]=value;
              next[i]=chosen;choose(next);
            }}>
              <option value={-1}>选择对应项</option>
              {options.map(key=><option value={key} key={key}>{q.pairs?.[key]?.[1]}</option>)}
            </select>}
        </label>;
      })}
      {!readonly&&!matches(q,a)&&<small>同一项只能用一次。已配对的选项会自动交换。</small>}
    </div>;
  }
  if(q.kind==='order'){
    function swap(i:number,k:number){
      const next=selected.slice();
      [next[i],next[k]]=[next[k],next[i]];
      choose(next);
    }
    return <div className="qs-order">
      {!readonly&&<small>依次点选步骤，用上下箭头调整顺序。</small>}
      {selected.map((key,i)=><div key={key} className="qs-line">
        <b>{i+1}</b><span>{q.options[key]}</span>
        {!readonly&&<>
          <button type="button" aria-label={'上移步骤 '+(i+1)} disabled={!i} onClick={()=>swap(i,i-1)}><ArrowUp size={15}/></button>
          <button type="button" aria-label={'下移步骤 '+(i+1)} disabled={i===selected.length-1} onClick={()=>swap(i,i+1)}><ArrowDown size={15}/></button>
          <button type="button" aria-label={'移除步骤 '+(i+1)} onClick={()=>choose(selected.filter(v=>v!==key))}><X size={15}/></button>
        </>}
      </div>)}
      {!readonly&&<div className="qs-actions">
        {questionOrder(q).filter(key=>!selected.includes(key)).map(key=>
          <button key={key} type="button" onClick={()=>choose([...selected,key])}>＋ {q.options[key]}</button>)}
      </div>}
    </div>;
  }
  return <div className="qs-choices" role="group" aria-label={quizTypes[q.kind]}>
    {optionsFor(q).map((option,i)=>{
      const picked=selected.includes(i),right=q.correct.includes(i),multi=q.kind==='multiple';
      const status=readonly?right?' right':picked?' wrong':'':'';
      return <button key={i} type="button" disabled={readonly} aria-pressed={picked}
        className={'cr-option'+status} onClick={()=>choose(multi?
          picked?selected.filter(v=>v!==i):[...selected,i]:[i])}>
        <span className={'qs-letter'+(multi?' square':'')}>{String.fromCharCode(65+i)}</span>
        <span className="qs-option-text"><PassageReply text={option}/></span>
        {readonly&&picked&&<small>你的选择</small>}
        {readonly&&(right?<Check aria-label="正确选项" size={17}/>:picked?<X aria-label="选错" size={17}/>:null)}
      </button>;
    })}
  </div>;
}

function Report({pack,previous,cards,update}:Pick<Props,'pack'|'previous'|'cards'|'update'>){
  const {total,answered,correct,weak}=summary(pack);
  const {mastered,assisted,uncertain,improved,omitted}=progressReport(pack,previous);
  const rows:[string,string[]][]=[
    ['独立答对',mastered],['提示或订正后答对',assisted],['还想再练',uncertain],['留待下次',omitted]
  ];
  const points=pack.answers.reduce((n,a)=>n+(a.result?.score||0),0);
  const examScore=pack.history.reduce((n,h)=>n+(h.mode==='exam'?h.result.score:0),0);
  const max=pack.questions.reduce((n,q)=>n+(supportsRubric(q)?Math.max(1,q.rubric.length):1),0);
  return <div className="qs-report" aria-live="polite">
    <div className="qs-result">
      <strong>答对 {correct} / {total} 题</strong>
      <span>{pack.submitted?'交卷时得分 '+examScore+' / '+max:answered<total?'已批改 '+answered+' 题':'模拟得分 '+points+' / '+max}</span>
    </div>
    {rows.map(([name,items])=>items.length>0&&<div key={name} className="qs-outcome">
      <b>{name} · {items.length}</b><span>{[...new Set(items.map(label))].join('、')}</span>
    </div>)}
    {!!improved.length&&<p className="qs-growth">上次没答对，这次已答对 · {[...new Set(improved.map(label))].join('、')}</p>}
    {weak.length>0&&<p>下一步建议先复习「{label(weak[0].concept||weak[0].question)}」。</p>}
    <div className="qs-actions">
      {weak.length>0&&<button type="button" onClick={()=>cards(weak)}><Layers size={15}/>错题和不确定的做成卡片</button>}
      <button type="button" onClick={()=>cards(pack.questions)}>全套做成卡片</button>
    </div>
    <ol>
      {pack.questions.map((q,i)=>{
        const a=pack.answers[i],r=a.result;
        return <li key={i}><button type="button" onClick={()=>update({...pack,current:i,report:false})}>
          <span>{i+1}. {label(q.question)}</span>
          <span>{r?r.score+' / '+r.max:'未交'}{needsReview(a)?' · 再练':''}</span>
          <ChevronRight size={14}/>
        </button></li>;
      })}
    </ol>
    <button type="button" className="cr-solid" onClick={()=>update({...pack,report:false,
      current:Math.max(0,pack.answers.findIndex(a=>!a.result||needsReview(a)))})}>回看题目<ArrowRight size={14}/></button>
  </div>;
}

export function QuizStudio(props:Props){
  const {pack,update,open,ask,grade,cards,record}=props;
  const [confirm,setConfirm]=useState(false),[marking,setMarking]=useState<number>();
  const [error,setError]=useState('');
  const latest=useRef(pack),run=useRef(0),active=useRef(false);
  const root=useRef<HTMLDivElement>(null);
  const page=pack.report?'report':pack.current;
  const priorPage=useRef(page);
  latest.current=pack;
  useEffect(()=>()=>{run.current++;active.current=false;},[]);
  useEffect(()=>{
    if(page===priorPage.current)return;
    priorPage.current=page;
    const node=root.current;
    // Keep page mode in view after leaving a long explanation. Don't move the
    // surrounding canvas or scroll the rest of the classroom.
    const card=node?.closest('.ca-body');
    if(card)card.scrollTop=0;
    const container=node?.closest('.cr-pages');
    if(node&&container){
      const top=node.getBoundingClientRect().top-container.getBoundingClientRect().top;
      if(top<0||top>container.clientHeight*.6)container.scrollTop+=top-18;
    }
  },[page]);
  const index=pack.current,q=pack.questions[index],a=pack.answers[index];
  if(!q||!a)return <p role="alert">这套练习还没有可用的题目。</p>;
  if(pack.report)return <div ref={root} className="qs"><Report {...props}/></div>;
  const total=pack.questions.length;
  const exam=pack.mode==='exam'&&!pack.submitted;
  const submitted=!!a.result;
  const omitted=!!pack.submitted&&!a.revising&&!submitted;
  const readonly=submitted||omitted;
  const locked=marking!==undefined;
  const count=pack.answers.filter((v,i)=>exam?ready(pack.questions[i],v):!!v.result).length;
  const canSwitch=!pack.history.length&&!pack.submitted&&!pack.answers.some(v=>v.hinted||v.result);
  const last=index===total-1;
  const canSubmit=ready(q,a);
  const attempts=pack.history.filter(x=>x.index===index);
  function change(patch:Partial<QuizAnswer>){
    if(locked||readonly)return;
    const answers=pack.answers.slice();
    answers[index]={...a,skipped:false,...patch};
    setConfirm(false);setError('');update({...pack,answers});
  }
  function go(i:number,skip=false){
    if(locked||i<0||i>=total)return;
    setConfirm(false);setError('');
    const answers=pack.answers.slice();
    if(skip&&!readonly)answers[index]={...a,skipped:true};
    update({...pack,current:i,answers});
  }
  function advance(skip=false){
    if(!last){go(index+1,skip);return;}
    const remaining=pack.answers.findIndex((v,i)=>i!==index&&!v.result&&(!pack.submitted||v.revising)&&(!exam||!ready(pack.questions[i],v)));
    if(remaining>=0){go(remaining,skip);return;}
    if(exam){setConfirm(true);return;}
    update({...pack,report:true});
  }
  function cancel(){
    run.current++;active.current=false;setMarking(undefined);setConfirm(false);
    props.cancelGrade?.();
  }
  async function submit(){
    if(active.current||(!exam&&!canSubmit))return;
    active.current=true;
    const token=++run.current;
    const current=()=>token===run.current&&latest.current===pack;
    setError('');
    try{
      const {next,attempts:graded}=await submitQuiz(pack,async(item,text)=>{
        if(!current())throw Error('已取消');
        return grade(item,text);
      },i=>{if(current())setMarking(i);});
      if(!current())return;
      update(next);
      for(const g of graded)record(pack.questions[g.index],g.answer,g.result.correct,
        !!g.hinted||g.confidence==='guess'||g.confidence==='unsure');
    }catch(e){
      if(current())setError((e instanceof Error?e.message:'暂时无法批改。')+' 答案已保留，可以重新提交。');
    }finally{
      if(token===run.current){active.current=false;setMarking(undefined);setConfirm(false);}
    }
  }
  const prompt=(action:Parameters<Props['ask']>[1])=>ask(q,action,responseText(q,a));
  return <div ref={root} className="qs">
    <div className="qs-meta">
      {canSwitch?<div className="qs-modes" role="group" aria-label="测验模式">
        {(['practice','exam'] as const).map(mode=><button key={mode} type="button"
          aria-pressed={pack.mode===mode} disabled={locked}
          onClick={()=>{setConfirm(false);update({...pack,mode});}}>{mode==='exam'?'模拟考试':'练习模式'}</button>)}
      </div>:<b>{exam?'模拟考试':pack.submitted?'考后订正':'练习模式'}</b>}
      <small>{exam?'已作答':'已批改'} {count} / {total}</small>
    </div>
    <nav className="qs-index" aria-label="题号">
      {pack.questions.map((item,i)=>{
        const v=pack.answers[i],done=ready(item,v);
        const state=!exam&&v.result?(v.result.correct?'right':'wrong'):v.skipped?'skip':done?'filled':'empty';
        const status={right:'答对',wrong:'待订正',skip:'已跳过',filled:'已填写',empty:'未作答'}[state];
        return <button key={i} type="button" disabled={locked} aria-current={index===i?'step':undefined}
          aria-label={'第 '+(i+1)+' 题，'+status} data-state={state} onClick={()=>go(i)}>
          {i+1}{state==='right'?' ✓':state==='wrong'?' ×':state==='skip'?' ·':''}
        </button>;
      })}
    </nav>
    <div className="qs-type">第 {index+1} 题 · {quizTypes[q.kind]}{exam?' · 交卷后统一批改':a.revising?' · 订正':''}</div>
    <div className="qs-title cr-rich"><PassageReply text={q.question}/></div>
    <fieldset disabled={locked}>
      <AnswerInput {...{q,a,readonly,change}}/>
      {!readonly&&<>
        <div className="qs-confidence" role="group" aria-label="作答把握">
          <small>有多确定？</small>
          {(Object.keys(confidence) as Confidence[]).map(level=><button key={level} type="button"
            aria-pressed={a.confidence===level}
            onClick={()=>change({confidence:a.confidence===level?undefined:level})}>{confidence[level]}</button>)}
        </div>
        {!exam&&q.hint&&(a.hinted?<div className="qs-hint"><Lightbulb size={15}/><PassageReply text={q.hint}/></div>:
          <button type="button" className="qs-quiet" onClick={()=>change({hinted:true})}><Lightbulb size={15}/>给我提示</button>)}
        {!exam&&supportsRubric(q)&&<small>提交后会将本题和你的回答交给 AI 批改。</small>}
      </>}
    </fieldset>
    {readonly&&<div className="qs-review">
      {a.result?<div className={'qs-verdict '+(a.result.correct?'qs-right':'qs-wrong')} role="status">
        <strong>{a.result.correct?'答对了':a.result.score?'还有要点可以补充':'再看一下这题'}</strong>
        {supportsRubric(q)&&<span>AI 模拟评分 · {a.result.score} / {a.result.max}</span>}
        {a.confidence&&<span>{confidence[a.confidence]}</span>}
        {a.hinted&&<span>用过提示</span>}
      </div>:<b>交卷时未作答</b>}
      {a.result?.hits&&<ul className="qs-rubric" aria-label="评分点">
        {a.result.hits.map((hit,i)=><li key={i}>
          {hit?<Check size={15} aria-label="已覆盖"/>:<X size={15} aria-label="可补充"/>}
          <span>{q.rubric[i]||'回答覆盖参考答案中的关键点'}</span>
        </li>)}
      </ul>}
      {a.result?.feedback&&<div className="cr-rich"><PassageReply text={a.result.feedback}/></div>}
      <div className="qs-reference">
        <small>{q.concept?label(q.concept)+' · ':''}参考答案</small>
        <div className="cr-rich"><PassageReply text={solutionText(q)}/></div>
        {q.explanation&&q.explanation!==solutionText(q)&&<div className="cr-rich"><PassageReply text={q.explanation}/></div>}
        {q.cite?<SourceLink cite={q.cite} open={open}/>:<small>这道题暂无可核对的原页</small>}
      </div>
      {submitted&&a.result?.correct&&needsReview(a)&&<p>可以换个情境再试一次，看看能否独立答出来。</p>}
      {submitted&&!a.result?.correct&&a.confidence==='sure'&&<p>这次很有把握却没答对，可以对照原文看看哪一步想岔了。</p>}
      <div className="qs-actions">
        {a.result&&!a.result.correct&&<button type="button" onClick={()=>prompt('mistake')}>帮我找错因</button>}
        {['single','multiple','tf'].includes(q.kind)&&<button type="button" onClick={()=>prompt('why')}>逐项讲解</button>}
        <button type="button" onClick={()=>prompt('plain')}><CircleHelp size={14}/>用白话讲</button>
        <button type="button" onClick={()=>prompt('ink')}><PenLine size={14}/>画到白板</button>
        <button type="button" onClick={()=>prompt('similar')}>换道类似题</button>
        <button type="button" onClick={()=>cards([q])}><Layers size={14}/>做成记忆卡</button>
        <button type="button" onClick={()=>update(reviseAnswer(pack,index))}><RotateCcw size={14}/>{omitted?'补做这题':supportsRubric(q)?'修改答案':'重做这题'}</button>
      </div>
    </div>}
    {attempts.length>0&&<details className="qs-history">
      <summary>本题作答记录 · {attempts.length} 次</summary>
      {attempts.map((attempt,i)=><p key={i}>
        <b>第 {i+1} 次 · {attempt.result.score} / {attempt.result.max} 分</b>
        {attempt.hinted?' · 有提示':''}{attempt.confidence?' · '+confidence[attempt.confidence]:''}
        <br/>{attempt.answer}
        {attempt.result.feedback&&<><br/><small>当时的反馈 · {attempt.result.feedback}</small></>}
      </p>)}
    </details>}
    {error&&<p role="alert" className="qs-error">{error}</p>}
    {locked?<div className="qs-nav">
      <span role="status">正在批改第 {marking!+1} 题…</span>
      <button type="button" onClick={cancel}>取消批改</button>
    </div>:confirm?<div className="qs-confirm">
      <p>确认交卷？{count<total?'还有 '+(total-count)+' 题未完成，交卷后会标记为未作答。':'交卷后可以逐题回看。'}</p>
      {pack.questions.some(supportsRubric)&&<small>已完成的主观题会交给 AI 模拟评分。</small>}
      <div className="qs-nav">
        <button type="button" onClick={()=>setConfirm(false)}>再检查一下</button>
        <button type="button" className="cr-solid" onClick={()=>void submit()}>确认交卷</button>
      </div>
    </div>:<div className="qs-nav">
      <button type="button" disabled={!index} onClick={()=>go(index-1)}><ArrowLeft size={14}/>上一题</button>
      {!readonly&&total>1&&(!exam||!canSubmit)&&<button type="button" onClick={()=>advance(true)}>跳过<ChevronsRight size={14}/></button>}
      {!exam&&(count>0||pack.submitted)&&!(readonly&&last&&(count===total||pack.submitted))&&<button type="button" onClick={()=>update({...pack,report:true})}>
        <ClipboardList size={15}/>本轮回顾</button>}
      {exam&&<button type="button" disabled={!count} className={last?'cr-solid':''} onClick={()=>setConfirm(true)}>交卷</button>}
      {!exam&&!readonly?<button type="button" className="cr-solid" disabled={!canSubmit} onClick={()=>void submit()}>提交答案</button>:
        !last?<button type="button" className="cr-solid" onClick={()=>advance()}>下一题<ArrowRight size={14}/></button>:
        !exam&&<button type="button" className="cr-solid" onClick={()=>advance()}>
          <BookOpen size={14}/>{count<total&&!pack.submitted?'继续未答题':'查看结果'}</button>}
    </div>}
  </div>;
}
