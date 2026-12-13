import React,{useEffect,useRef,useState} from 'react';
import {ArrowLeftRight,ArrowRight,Check,ChevronLeft,CircleHelp,Eye,Layers,Lightbulb,List,Pause,Pencil,Play,Plus,RotateCcw,Shuffle,Trash2} from 'lucide-react';
import {PassageReply} from '@/features/reader/skim/PassageReply';
import {SourceLink} from './Sources';
import type {Cite} from './lesson';
import {beginRound,clozeText,comparisonMask,day,deckSummary,nextDelay,rateCard,ratings,removeCard,saveCard,shuffled,
  type Deck,type FlashItem,type Grade,type StudyScope} from './flashDeckModel';
import './flashDeck.css';

type Props={
  deck:Deck;update:(deck:Deck)=>void;open:(c:Cite)=>void;ask:(item:FlashItem)=>void;
};

function interval(ms:number){
  if(ms<60000)return '1 分钟内';
  if(ms<3600000)return Math.ceil(ms/60000)+' 分钟';
  if(ms<day)return Math.ceil(ms/3600000)+' 小时';
  return Math.ceil(ms/day)+' 天';
}

function Comparison({rows,answer,reverse}:{rows:string[][];answer:boolean;reverse:boolean}){
  return <div className="cr-scroll" aria-label="对比记忆表"><table><tbody>
    {rows.map((row,i)=><tr key={i}>{row.map((text,j)=>{
      const test=comparisonMask(i,j,reverse);
      return <td key={j} className={test?'fd-test':''}>{test&&!answer?
        <span className="fd-gap" aria-label="待回忆">?</span>:<PassageReply text={text}/>}</td>;
    })}</tr>)}
  </tbody></table></div>;
}

function CardEditor({item,cancel,save}:{item:FlashItem;cancel:()=>void;save:(next:FlashItem)=>void}){
  const [entry,set]=useState(item);
  const [selection,select]=useState<[number,number]>();
  const preview=clozeText(entry.front,false);
  function mark(){
    if(!selection)return;
    const [start,end]=selection;
    const text=entry.front;
    set({...entry,front:text.slice(0,start)+'{{c1::'+text.slice(start,end)+'}}'+text.slice(end)});
    select(undefined);
  }
  return <form className="fd-edit" onSubmit={e=>{
    e.preventDefault();e.stopPropagation();
    if(entry.front.trim()&&entry.back.trim())save({...entry,front:entry.front.trim(),back:entry.back.trim(),hint:entry.hint.trim()});
  }}>
    {(['front','back','hint','concept'] as const).map((field,i)=><React.Fragment key={field}><label>
      {['正面问题','背面答案','提示（可选）','知识点（可选）'][i]}
      <textarea rows={[2,4,1,1][i]} value={entry[field]} required={i<2} maxLength={Math.max(entry[field].length,4000)}
        onSelect={i!==0?undefined:e=>{
          const {value,selectionStart:s,selectionEnd:t}=e.currentTarget;
          const selected=value.slice(s,t),prefix=value.slice(0,s);
          const nested=prefix.lastIndexOf('{{c1::')>prefix.lastIndexOf('}}');
          select(!nested&&selected.trim()&&!/[{}\n]/.test(selected)?[s,t]:undefined);
        }}
        onChange={e=>{if(i===0)select(undefined);set({...entry,[field]:e.target.value});}}/>
    </label>
      {i===0&&<>
        <button type="button" disabled={!selection} className="fd-cloze" onMouseDown={e=>e.preventDefault()} onClick={mark}>选中正面文字挖空</button>
        {preview!==entry.front&&<small>正面预览 · {preview}</small>}
      </>}
    </React.Fragment>)}
    {entry.table&&<details><summary>编辑对比表</summary><div className="cr-scroll"><table><tbody>
      {entry.table.map((r,i)=><tr key={i}>{r.map((v,j)=><td key={j}>
        <textarea aria-label={'第 '+(i+1)+' 行第 '+(j+1)+' 列'} rows={2} maxLength={Math.max(1200,v.length)}
          value={v} onChange={e=>set({...entry,table:entry.table!.map((row,ri)=>ri===i?row.map((x,c)=>c===j?e.target.value:x):row)})}/>
      </td>)}</tr>)}
    </tbody></table></div></details>}
    <div className="fd-row"><button type="button" onClick={cancel}>取消</button>
      <button className="cr-solid" disabled={!entry.front.trim()||!entry.back.trim()}><Check size={15}/>保存卡片</button>
    </div>
  </form>;
}

export function FlashDeck({deck,update,open,ask}:Props){
  const [now,tick]=useState(Date.now);
  const [list,setList]=useState(false);
  const [edit,setEdit]=useState<FlashItem>();
  const [removal,setRemoval]=useState('');
  const [shown,setShown]=useState(false);
  const [hint,setHint]=useState(false);
  const wrap=useRef<HTMLDivElement>(null);
  const active=deck.items.find(c=>c.id===deck.queue[0]);
  const current=active?.id;
  const used=!!current&&deck.hinted?.includes(current);
  const {total,due,reviewed,known,weak}=deckSummary(deck,now);
  const left=deck.queue.length;
  const reverse=!!deck.reverse;
  const record=current?deck.records[current]:undefined;
  const nearest=deck.items.reduce((at,item)=>{
    const when=deck.records[item.id]?.due;
    return when>now?Math.min(at,when):at;
  },Infinity);
  const labels:Record<StudyScope,string>={due:'到期 '+due,weak:'再练 '+weak.length,all:'全部 '+total};
  useEffect(()=>{
    if(!Number.isFinite(nearest)||nearest<=now)return;
    const timeout=setTimeout(()=>tick(Date.now()),Math.min(nearest-now,60000));
    return ()=>clearTimeout(timeout);
  },[nearest,now]);
  useEffect(()=>{setShown(false);setHint(false);},[current,reverse]);
  function commit(next:Deck,refocus=false){
    setShown(false);setHint(false);setEdit(undefined);setRemoval('');tick(Date.now());
    update(next);
    if(refocus)wrap.current?.focus({preventScroll:true});
  }
  function grade(rating:Grade){
    if(!shown||!active||deck.paused||list||edit||used&&rating>1)return;
    commit(rateCard(deck,active.id,rating),true);
  }
  function round(scope:StudyScope){
    setList(false);commit(beginRound(deck,scope),true);
  }
  function flip(){
    setShown(v=>!v);setHint(false);
    wrap.current?.focus({preventScroll:true});
  }
  function keys(e:React.KeyboardEvent<HTMLDivElement>){
    if(edit||list||deck.paused||!active||e.repeat||e.nativeEvent.isComposing||e.metaKey||e.altKey||e.ctrlKey)return;
    if(e.key===' '&&e.target===wrap.current)flip();
    else if(/^[1-4]$/.test(e.key)&&shown)grade((+e.key-1) as Grade);
    else return;
    e.preventDefault();e.stopPropagation();
  }
  const rounds=<div className="fd-row fd-options">{(['due','weak','all'] as const).map(scope=>
    <button key={scope} disabled={!(scope==='due'?due:scope==='weak'?weak.length:total)}
      type="button" onClick={()=>round(scope)}>{labels[scope]}</button>)}</div>;
  const enter=<button type="button" onClick={()=>setEdit({id:crypto.randomUUID(),front:'',back:'',hint:'',concept:''})}><Plus size={14}/>新建卡片</button>;
  const masked=active?.table&&active.table.length>1&&active.table[0].length>=2;
  const side=active&&(reverse&&!masked?active.back:clozeText(active.front,shown));
  const back=active&&(reverse&&!masked?clozeText(active.front,true):active.back);
  const clue=active&&!reverse&&active.hint;
  return <div className="fd" role="group" aria-label="记忆卡组" tabIndex={0} ref={wrap} onKeyDown={keys}>
    {edit?<CardEditor key={edit.id} item={edit} cancel={()=>setEdit(undefined)} save={item=>commit(saveCard(deck,item))}/>:
    list?<div>
      <div className="fd-row"><button type="button" onClick={()=>{setList(false);setRemoval('');}}><ChevronLeft size={14}/>回到练习</button>{enter}</div>
      <div className="fd-summary">共 {total} 张 · 已练 {reviewed} 张 · 最近自评能独立想起 {known} 张</div>
      {rounds}
      <div className="fd-catalog">{deck.items.map(item=>{
        const p=deck.records[item.id];
        return <div className="fd-entry" key={item.id}>
          <div><b>{clozeText(item.front,false)}</b><small>{item.concept&&item.concept+' · '}{p?ratings[p.grade]+' · '+p.independent+'/'+p.seen+' 次独立回忆 · '+(p.due<=now?'已到期':interval(p.due-now)+'后'):'新卡'}</small></div>
          {removal===item.id?<div className="fd-row">
            <button type="button" onClick={()=>setRemoval('')}>取消</button>
            <button type="button" className="fd-danger" onClick={()=>commit(removeCard(deck,item.id))}>确认删除</button>
          </div>:<div className="fd-row">
            <button type="button" onClick={()=>{setList(false);commit({...deck,paused:false,queue:[item.id,...deck.queue.filter(id=>id!==item.id)]},true);}}>练这张</button>
            <button type="button" aria-label="编辑卡片" title="编辑卡片" onClick={()=>setEdit(item)}><Pencil size={15}/></button>
            <button type="button" aria-label="删除卡片" title="删除卡片" onClick={()=>setRemoval(item.id)}><Trash2 size={15}/></button>
          </div>}
        </div>;
      })}</div>
    </div>:<>
      <div className="fd-row fd-tools">
        <span aria-live="polite" className="fd-count"><Layers size={15}/>{left&&!deck.paused?'第 '+(deck.done+1)+' / '+(left+deck.done)+' 张':'共 '+total+' 张'}</span>
        <div className="fd-row">
          {active&&!deck.paused&&<>
            <button type="button" aria-pressed={reverse} onClick={()=>commit({...deck,reverse:!reverse},true)}><ArrowLeftRight size={14}/>反向</button>
            <button type="button" title="打乱剩余卡片" aria-label="打乱剩余卡片" disabled={left<2} onClick={()=>commit(shuffled(deck),true)}><Shuffle size={15}/></button>
            <button type="button" title="暂停复习" aria-label="暂停复习" onClick={()=>commit({...deck,paused:true})}><Pause size={15}/></button>
          </>}
          <button type="button" onClick={()=>setList(true)}><List size={15}/>管理</button>
        </div>
      </div>
      {active&&deck.paused?<div className="fd-face fd-rest">
        <b>已暂停 · 还剩 {left} 张</b>
        <button type="button" className="cr-solid" onClick={()=>commit({...deck,paused:false},true)}><Play size={15}/>继续复习</button>
      </div>:!active?<div className="fd-face fd-rest" aria-live="polite">
        <b>{total?'本轮完成':'卡组是空的'}</b>
        {total?<><p>已练 {reviewed} 张，最近自评能独立想起 {known} 张。</p>
          <small>{due?'有 '+due+' 张新卡或到期卡可复习。':'下次复习约在 '+interval(nearest-now)+'后。'}</small>
          {rounds}</>:enter}
      </div>:<>
        <progress aria-label="本轮已完成" value={deck.done} max={deck.done+left}/>
        <div className={'fd-face'+(shown?' fd-back':'')} key={active.id+String(shown)} aria-live="polite">
          <div className="fd-row fd-tags">
            <span>{shown?'背面 · 核对':masked?reverse?'回忆第一列':'回忆表格内容':reverse?'反向提问':'正面 · 回忆'}</span>
            <small>{record?'已练 '+record.seen+' 次':'新卡'}</small>
          </div>
          <div className="cr-rich fd-question"><PassageReply text={side!}/></div>
          {masked&&<Comparison rows={active.table!} reverse={reverse} answer={shown}/>}
          {hint&&!shown&&<div className="fd-hint">{clue}</div>}
          {shown&&<>
            <div className="cr-rich fd-answer"><PassageReply text={back!}/></div>
            {active.concept&&<small>{active.concept}</small>}
            <SourceLink cite={active.cite} open={open}/>
          </>}
        </div>
        <div className="fd-row fd-control">
          {!shown&&clue?<button type="button" onClick={()=>{
            if(!used)update({...deck,hinted:[...(deck.hinted||[]),active.id]});
            setHint(!hint);
          }}><Lightbulb size={14}/>{hint?'收起提示':'给点提示'}</button>
            :<button type="button" onClick={()=>ask(active)}><CircleHelp size={14}/>请老师讲</button>}
          <button type="button" className={shown?'':'cr-solid'} onClick={flip}>
            {shown?<><RotateCcw size={14}/>回到正面</>:<><Eye size={15}/>翻看答案</>}
          </button>
        </div>
        {shown&&<div className="fd-ratings" aria-label="回忆情况">
          {ratings.map((label,i)=><button type="button" key={label} disabled={used&&i>1} onClick={()=>grade(i as Grade)}>
            <span>{label}</span><small>{interval(nextDelay(deck,active.id,i as Grade,now))}后</small>
          </button>)}
        </div>}
        <small className="fd-shortcut">{used&&shown?'已查看提示，这次按有提示的回忆记录。':shown?'按 1–4 自评，进入下一张':'聚焦卡组后，空格翻面'} <ArrowRight size={12}/></small>
      </>}
    </>}
  </div>;
}
