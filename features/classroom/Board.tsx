import React, {useEffect, useMemo, useRef, useState} from 'react';
import { ReactFlow, ReactFlowProvider, Background, Controls, useReactFlow, type Node, type NodeProps } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { ArrowDown, Check, Eye, EyeOff, FileText, GripHorizontal, Lock, LockOpen, MessageCircleQuestion, Pencil, X } from 'lucide-react';
import { PassageReply } from '@/features/reader/skim/PassageReply';
import { loadPdfDocumentFromFile } from '@/lib/pdf/pdfUtils';
import type {Block, Book, Cite, Room} from './lesson';
import { Drawing } from './InkBoard';

export function SourceLink({cite,open}:{cite?:Cite;open:(c:Cite)=>void}) {
  return cite?<button type="button" className="cr-source" title={cite.quote} onClick={()=>open(cite)}>
    <FileText size={13}/><span>{cite.name}</span> · P{cite.page}</button>:null;
}

export function Original({cite,read,close}:{cite:Cite;read:(id:string)=>Promise<Book|undefined>;close:()=>void}){
  const ref=useRef<HTMLCanvasElement>(null);
  const [msg,setMsg]=useState('正在打开原页…');
  useEffect(()=>{
    let gone=false;
    async function show(){
      const book=await read(cite.doc);
      if(!book) throw Error();
      const pdf=await loadPdfDocumentFromFile(book.file);
      try{
        const page=await pdf.getPage(cite.page);
        if(gone) return;
        const viewport=page.getViewport({scale:Math.min(3,1800/page.getViewport({scale:1}).width)});
        const canvas=ref.current!;
        canvas.width=viewport.width;canvas.height=viewport.height;
        await page.render({canvas,canvasContext:canvas.getContext('2d')!,viewport}).promise;
        if(!gone) setMsg('');
      } finally {await pdf.destroy();}
    }
    void show().catch(()=>{if(!gone)setMsg('这份原文已移除或无法读取。');});
    return ()=>{gone=true;};
  },[cite,read]);
  return <div className="cr-original">
    <header><b>{cite.name} · P{cite.page}</b><button onClick={close}><X size={17}/>回到课堂</button></header>
    <blockquote>{cite.quote}</blockquote>{msg}<canvas ref={ref} aria-label="讲义原页"/>
  </div>;
}

type Props={
  room:Room; reveal:number; update:(b:Block)=>void; open:(c:Cite)=>void; ask:(b:Block)=>void;
};
type CardProps=Omit<Props,'room'|'reveal'> & {b:Block;active:boolean;canvas?:boolean};
const labels={flow:'步骤',table:'对比表',note:'板书',quiz:'随堂练习',map:'关系图',bars:'数据',say:'',plan:'',focus:'',ink:'手写白板'};
export function Card({b,active,canvas,update,open,ask}:CardProps) {
  const [recall,setRecall]=useState(false);
  const [edit,setEdit]=useState(false);
  const [draft,setDraft]=useState('');
  const quiz=b.kind==='quiz', answered=b.answer!==undefined;
  const max=Math.max(1,...b.rows.map(r=>Number(r[1])||0));
  return <article className={'cr-card'+(active?' selected':'')} data-id={b.id}>
    <header className="cr-handle">
      {canvas&&<GripHorizontal size={16}/>}<small>{labels[b.kind]}</small>
      <div className="nodrag">
        {!quiz&&<button title={recall?'显示内容':'遮住内容，试着回忆'} onClick={()=>setRecall(!recall)}>{recall?<Eye size={15}/>:<EyeOff size={15}/>}</button>}
        {b.kind==='note'&&<button title="编辑笔记" onClick={()=>{setDraft(b.text);setEdit(!edit);}}><Pencil size={14}/></button>}
        <button title={b.locked?'允许 AI 修改':'锁定，禁止 AI 修改'} onClick={()=>update({...b,locked:!b.locked})}>{b.locked?<Lock size={15}/>:<LockOpen size={15}/>}</button>
        <button title="就这块提问" onClick={()=>ask(b)}><MessageCircleQuestion size={16}/></button>
      </div>
    </header>
    <section className="nodrag nowheel">
      {b.title&&<h3>{b.title}</h3>}
      {recall?<button className="cr-mask" onClick={()=>setRecall(false)}>试着复述，再点这里核对</button>:<>
        {b.steps&&<Drawing steps={b.steps}/>}
        {b.kind==='table'&&<div className="cr-scroll"><table><tbody>{b.rows.map((r,i)=>
          <tr key={i} style={{animationDelay:i*110+'ms'}}>{r.map((v,j)=><td key={j}><PassageReply text={v}/></td>)}</tr>)}</tbody></table></div>}
        {(b.kind==='flow'||b.kind==='map')&&<div className={'cr-steps '+b.kind}>
          {b.rows.map(([label,detail],i)=><div key={i} style={{animationDelay:i*170+'ms'}}>
            {b.kind==='flow'&&i>0&&<ArrowDown size={17}/>}<div><b>{label}</b>{detail&&<PassageReply text={detail}/>}</div>
          </div>)}
        </div>}
        {b.kind==='bars'&&b.rows.map(([label,n],i)=><div className="cr-bar" key={i}>
          {label}<b>{n}</b><div><i style={{width:100*Number(n)/max+'%',animationDelay:i*110+'ms'}}/></div>
        </div>)}
        {quiz&&b.rows.map(([label,correct],i)=><button key={i} disabled={answered}
          className={'cr-option '+(!answered?'':correct==='yes'?'right':b.answer===i?'wrong':'')}
          onClick={()=>update({...b,answer:i})}><b>{'ABCDEF'[i]}</b>{label}{answered&&correct==='yes'&&<Check size={16}/>}</button>)}
        {quiz&&answered&&<strong className="cr-feedback">{b.rows[b.answer!][1]==='yes'?'答对了':'再看一下标出的正确选项'}</strong>}
        {edit?<form onSubmit={e=>{e.preventDefault();if(draft.trim()){update({...b,text:draft.trim(),locked:true});setEdit(false);}}}>
          <textarea autoFocus maxLength={2000} value={draft} onChange={e=>setDraft(e.target.value)}/><button>保存并锁定</button>
        </form>:b.text&&(!quiz||answered)&&<div className="cr-rich"><PassageReply text={b.text}/></div>}
        {quiz&&answered&&<button onClick={()=>update({...b,answer:undefined})}>再试一次</button>}
        <SourceLink cite={b.cite} open={open}/>
      </>}
    </section>
  </article>;
}

type BoardNode=Node<CardProps,'card'>;
const nodeTypes={card:({data}:NodeProps<BoardNode>)=><Card {...data} canvas/>};
function Canvas({room,reveal,...props}:Props){
  const flow=useReactFlow();
  const [drag,setDrag]=useState<{id:string;x:number;y:number}>();
  const nodes=useMemo<BoardNode[]>(()=>room.board.map(b=>({
    id:b.id,type:'card',position:drag?.id===b.id?{x:drag.x,y:drag.y}:{x:b.x,y:b.y},dragHandle:'.cr-handle',
    data:{...props,b,active:b.id===room.focus},zIndex:b.id===room.focus?2:1,
  })),[room.board,room.focus,drag,props.ask,props.open,props.update]);
  useEffect(()=>{
    if(!room.focus) return;
    const timer=setTimeout(()=>void flow.fitView({nodes:[{id:room.focus!}],duration:260,maxZoom:1,padding:.12}),100);
    return ()=>clearTimeout(timer);
  },[room.focus,reveal,flow]);
  return <ReactFlow<BoardNode> nodes={nodes} nodeTypes={nodeTypes} fitView minZoom={.12} maxZoom={2}
    elementsSelectable={false} nodesConnectable={false} deleteKeyCode={null}
    onNodeDrag={(_,n)=>setDrag({id:n.id,...n.position})}
    onNodeDragStop={(_,n)=>{setDrag(undefined);props.update({...n.data.b,...n.position});}}>
    <Background gap={18} color="#c3c4b6"/><Controls showInteractive={false}/>
  </ReactFlow>;
}
export function Board({room,reveal,...props}:Props){
  const wrap=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(room.view!=='page'||!room.focus) return;
    const el=wrap.current?.querySelector<HTMLElement>('[data-id="'+room.focus+'"]');
    if(el&&wrap.current) wrap.current.scrollTo({top:el.offsetTop-20,behavior:'smooth'});
  },[room.focus,room.view,reveal]);
  if(room.view==='canvas') return <ReactFlowProvider><Canvas room={room} reveal={reveal} {...props}/></ReactFlowProvider>;
  return <div className="cr-pages" ref={wrap}>{room.board.map(b=><Card key={b.id} b={b} active={b.id===room.focus} {...props}/>)}</div>;
}
