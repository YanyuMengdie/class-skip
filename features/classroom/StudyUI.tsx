import React,{createContext,useContext,useEffect,useRef,useState} from 'react';
import {ChevronRight, ClipboardList, Focus, Layers, Plus, Sparkles, X} from 'lucide-react';
import {FlashDeck} from './FlashDeck';
import {QuizStudio} from './QuizStudio';
import {type FlashItem} from './flashDeckModel';
import {quizTypes,solutionText,type QuizQuestion,type QuizMode} from './quizStudioModel';
import {uid,type Block,type Cite,type Room} from './lesson';
import {fromBlocks,fromQuestions,maxItems,overview,type StudySpec} from './studyTools';
import {gradeResponse} from './studySession';

type Kind=QuizQuestion['kind'];
type Study=NonNullable<Block['study']>;
export type Setup={type:Study['type'];ids?:string[]};
type Host={
  room:Room;language:string;solo?:string;focus:(id?:string)=>void;
  edit:(id:string,study:Study)=>void;prompt:(id:string,text:string)=>void;
  record:React.ComponentProps<typeof QuizStudio>['record'];setup:(s:Setup)=>void;
  cards:(items:FlashItem[],ids:string[])=>void;restore:(ids:string[])=>void;
};
export const StudyHost=createContext<Host|null>(null);
export function StudyTools({b}:{b:Block}){
  const h=useContext(StudyHost);
  if(!h)return null;
  if(b.study)return <button title={h.solo?'返回整块白板':'专注练习'} onClick={()=>h.focus(h.solo?undefined:b.id)}><Focus size={15}/>{h.solo?'返回':'专注'}</button>;
  return <>
    {b.kind==='table'&&<button title={h.solo?'返回白板':'展开整张表格'} onClick={()=>h.focus(h.solo?undefined:b.id)}><Focus size={14}/>{h.solo?'返回':'展开'}</button>}
    {!!b.originals?.length&&<button title="在无限白板上找回原板书" onClick={()=>h.restore(b.originals!)}>查看原板书</button>}
    <button title="基于这块板书出题" onClick={()=>h.setup({type:'quiz',ids:[b.id]})}>Quiz</button>
    <button title="把这块板书转成闪卡" onClick={()=>h.setup({type:'flashcard',ids:[b.id]})}>闪卡</button>
  </>;
}

export function StudyPanel({b,open}:{b:Block;open:(c:Cite)=>void}){
  const h=useContext(StudyHost);
  const controller=useRef<AbortController|null>(null);
  useEffect(()=>()=>controller.current?.abort(),[]);
  const study=b.study;
  if(!h||!study)return null;
  const update=(d:Study)=>h.edit(b.id,d);
  if(study.type==='flashcard')return <FlashDeck deck={study} update={update} open={open}
    ask={i=>h.prompt(b.id,'请解释这张闪卡的要点，并举例说明。\n'+i.front+'\n'+i.back)}/>;
  const previous=h.room.board.slice(0,h.room.board.indexOf(b)).flatMap(old=>old.study?.type==='quiz'?[old.study]:[]);
  return <QuizStudio pack={study} update={update} open={open} previous={previous}
    cancelGrade={()=>{controller.current?.abort();controller.current=null;}}
    grade={(q,answer)=>{
      if(!controller.current)controller.current=new AbortController();
      return gradeResponse(q,answer,h.language,controller.current.signal);
    }}
    ask={(q,action,answer)=>{
      const task={why:'请讲解这道题，逐项解释理由。',plain:'请用白话讲解这道题。',ink:'请用手写白板讲解这道题。',
        similar:'请再出一道同类型的'+quizTypes[q.kind]+'，换一个情境。',mistake:'请讲解这道题，帮我定位推理中的偏差。'}[action];
      h.prompt(b.id,task+'\n'+q.question+(action==='similar'?'':'\n我的作答是 '+answer+'\n参考答案是 '+solutionText(q)));
    }}
    cards={qs=>h.cards(fromQuestions(qs),[b.id])} record={h.record}/>;
}

type Props={config:Setup;room:Room;close:()=>void;show:(id:string)=>void;busy:boolean;
  create:(message:string,spec:StudySpec)=>void;cards:Host['cards']};
const keys=Object.keys(quizTypes) as Kind[];
const clamp=(value:number)=>Math.max(0,Math.min(maxItems,Math.floor(value)||0));
export function StudyMenu({config,room,close,show,busy,create,cards}:Props){
  const [type,setType]=useState(config.type);
  const [mode,setMode]=useState<QuizMode>('practice');
  const [counts,setCounts]=useState<Partial<Record<Kind,number>>>({single:5});
  const [count,setCount]=useState(8);
  const [topic,setTopic]=useState('');
  const [front,setFront]=useState(''),[back,setBack]=useState('');
  const ids=config.ids??(room.view==='atlas'&&room.atlas?.selected?.length?room.atlas.selected:room.focus?[room.focus]:[]);
  const [scope,setScope]=useState(config.ids?.length?'board':'');
  const quiz=type==='quiz',total=quiz?Object.values(counts).reduce((n,v)=>n+(v??0),0):count;
  const history=room.board.filter(b=>b.study?.type===type).reverse();
  const selected=room.board.filter(b=>ids.includes(b.id));
  const local=!quiz&&scope==='board'?fromBlocks(selected):[];
  const docs=room.docs.filter(d=>d.enabled),doc=docs.find(d=>d.id===scope);
  function generate(){
    const kinds=keys.flatMap(k=>Array<Kind>(counts[k]||0).fill(k));
    const task=quiz?(mode==='exam'?'模拟考试，':'')+'请出'+keys.filter(k=>counts[k]).map(k=>counts[k]+' 道'+quizTypes[k]).join('，'):'制作 '+count+' 张闪卡';
    const based=scope==='board'?'选中的 '+ids.length+' 块板书':scope==='weak'?'错题和不确定项':doc?.name||(docs.length?'勾选的讲义':'指定主题');
    create('根据'+based+'，'+task+'。'+topic,{task:type,kinds:quiz?kinds:undefined,count:total,mode,
      ids:scope==='board'?ids:undefined,doc:doc?.id,weak:scope==='weak'});
  }
  return <div className="cr-overlay cr-studio" onMouseDown={e=>{if(e.target===e.currentTarget)close();}}>
    <section aria-label="课堂练习" role="dialog" aria-modal="true">
      <div className="cr-row"><div className="cr-studio-choice">
        <button aria-pressed={quiz} onClick={()=>setType('quiz')}><ClipboardList size={16}/>Quiz</button>
        <button aria-pressed={!quiz} onClick={()=>setType('flashcard')}><Layers size={16}/>Flashcard</button>
      </div><button aria-label="关闭课堂练习" onClick={close}><X size={17}/></button></div>
      {!!history.length&&<div className="cr-resume">
        {history.map(b=><button key={b.id} onClick={()=>show(b.id)}><span>{b.title}</span><small>{overview(b)}</small><ChevronRight size={15}/></button>)}
      </div>}
      <strong>{quiz?'创建一套题':'创建卡组'}</strong>
      <select aria-label="练习范围" value={scope} onChange={e=>setScope(e.target.value)}>
        <option value="">{docs.length?'全部勾选的讲义 · '+docs.length+' 份':'自由主题'}</option>
        {!!selected.length&&<option value="board">选中的板书 · {selected.length} 块</option>}
        <option value="weak">本课堂的错题与不确定项</option>
        {docs.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}
      </select>
      {scope==='board'&&<small>{selected.map(b=>b.title).join('、').slice(0,130)}</small>}
      {!!local.length&&<button className="cr-outline" onClick={()=>cards(local,ids)}><Layers size={16}/>直接转成 {local.length} 张闪卡，保留对照表</button>}
      {quiz?<><div className="cr-studio-choice">
        <button aria-pressed={mode==='practice'} onClick={()=>setMode('practice')}>练习 · 逐题讲解</button>
        <button aria-pressed={mode==='exam'} onClick={()=>setMode('exam')}>模拟考试 · 交卷后讲解</button>
      </div>
      <div className="cr-studio-grid">
        {keys.map(k=><label key={k} className={counts[k]?'is-on':''}>{quizTypes[k]}
          <input type="number" aria-label={quizTypes[k]+'数量'} min="0" max={maxItems} value={counts[k]||''} placeholder="0"
            onChange={e=>setCounts({...counts,[k]:clamp(+e.target.value)})}/>
        </label>)}
      </div></>:<label className="cr-row">卡片数量<input aria-label="卡片数量" type="number" value={count||''} min="1" max={maxItems} onChange={e=>setCount(clamp(+e.target.value))}/></label>}
      <input value={topic} maxLength={900} onChange={e=>setTopic(e.target.value)} aria-label="练习要求" placeholder="想练什么？例如区分易混概念，侧重实验设计"/>
      <button className="cr-solid" disabled={busy||!total||total>maxItems||(!docs.length&&!scope&&!topic.trim())} onClick={generate}>
        <Sparkles size={16}/>{total>maxItems?'一次最多 '+maxItems+' 题':'生成 '+total+(quiz?' 道题':' 张闪卡')}</button>
      {!quiz&&<details><summary>手动写一张卡</summary>
        <textarea placeholder="正面问题" value={front} onChange={e=>setFront(e.target.value)} maxLength={1000}/>
        <textarea placeholder="背面答案" value={back} onChange={e=>setBack(e.target.value)} maxLength={2000}/>
        <button disabled={!front.trim()||!back.trim()} onClick={()=>cards([{front:front.trim(),back:back.trim(),hint:'',concept:front.slice(0,30),id:uid()}],[])}><Plus size={14}/>创建并打开</button></details>}
      <small>进度保存在本机的这间课堂里。{quiz?'有资料库原页依据的错题会同步至错题本。':'可在卡组管理中添加、编辑和挖空。'}</small>
    </section>
  </div>;
}
