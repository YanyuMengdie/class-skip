import React, { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkCjkFriendly from 'remark-cjk-friendly/parseOnly';
import rehypeKatex from 'rehype-katex';
import {
  ArrowDown, ArrowUp, BookmarkCheck, BookmarkPlus, Check, ChevronDown,
  Eye, EyeOff, FilePlus2, Layers, ListChecks, MessageSquareText, NotebookPen,
  PencilLine, PlayCircle, Plus, Sparkles, Trash2, X,
} from 'lucide-react';
import { uid, type Block, type Cite, type Room } from './lesson';
import {
  activePage, blankPage, editPage, fromBoard, notebookOf, pageTitle, pinItem,
  reorder, type Notebook, type PageItem, type Paper,
} from './notebook';
import { Card } from './Board';
import { SourceLink } from './Sources';
import { summarizeTurn } from './summarizeTurn';
import { lenses, type Stroke } from './atlasModel';
import type { AnimationEntry } from './animation/types';
import './notebook.css';

export const PaperText = React.memo(function PaperText({text}: {text: string}) {
  return <div className="cr-rich nb-prose">
    <ReactMarkdown skipHtml remarkPlugins={[remarkGfm, remarkMath, remarkCjkFriendly]}
      rehypePlugins={[rehypeKatex]} components={{img: () => null}}>{text}</ReactMarkdown>
  </div>;
});

export function PinButton({saved, onClick}: {saved:boolean; onClick:()=>void}) {
  return <button type="button" className="nb-pin" onClick={onClick}>
    {saved ? <><BookmarkCheck size={14}/>查看已收录</> : <><BookmarkPlus size={14}/>放进白板</>}
  </button>;
}

type Props = {
  room: Room; language: string;
  change: (edit:(book:Notebook)=>Notebook)=>void;
  trace: (message:number)=>void;
  open: (cite:Cite)=>void;
  show: (id:string)=>void;
  play: (entry:AnimationEntry)=>void;
  anchor?: {id:string};
};

function Editor({item, language, update, pageHeading}: Pick<Props,'language'> & {
  pageHeading: string;
  item: Extract<PageItem,{type:'dialogue'|'note'}>;
  update: (item:PageItem)=>void;
}) {
  const [editing,setEditing] = useState(item.type==='note'&&!item.text);
  const [loading,setLoading] = useState(false);
  const [error,setError] = useState('');
  const current = useRef<AbortController | null>(null);
  useEffect(()=>()=>current.current?.abort(),[]);
  const dialogue = item.type==='dialogue' ? item : undefined;
  const original = dialogue?.original;
  const isOriginal = original && item.text===original.text && item.title===original.title;
  const isSummary = dialogue?.summary && item.text===dialogue.summary.text && item.title===dialogue.summary.title;
  function canReplace() {
    return isOriginal || isSummary || confirm('替换这一段手动编辑的文字？原对话仍会保留。');
  }
  async function organize() {
    if (!dialogue || loading || !canReplace()) return;
    setError('');
    if (dialogue.summary) {
      update({...dialogue,...dialogue.summary});
      return;
    }
    const controller = new AbortController();
    current.current = controller;
    setLoading(true);
    try {
      const summary = await summarizeTurn(dialogue.original.title, dialogue.original.text, language, controller.signal);
      if (!controller.signal.aborted) update({...dialogue,summary,...summary});
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : '整理失败，原话已保留。');
    } finally {
      if (current.current===controller) { current.current=null;setLoading(false); }
    }
  }
  return <>
    {editing ? <div className="nb-edit">
      <input aria-label="段落标题" value={item.title} placeholder="小标题" onChange={e=>update({...item,title:e.target.value})}/>
      <textarea autoFocus rows={Math.min(18,Math.max(5,item.text.split('\n').length+2))}
        value={item.text} aria-label="段落内容" placeholder="写下你的理解，可使用 Markdown 表格和公式"
        onChange={e=>update({...item,text:e.target.value})}/>
    </div> : <>
      {dialogue && !isOriginal && dialogue.original.title !== pageHeading && dialogue.original.title !== item.title &&
        <p className="nb-question">{dialogue.original.title}</p>}
      {item.title && item.title !== pageHeading && <h3>{item.title}</h3>}
      <PaperText text={item.text}/>
    </>}
    <div className="nb-inline">
      {!loading && <button onClick={()=>setEditing(!editing)}>{editing ? <><Check size={14}/>完成</> : <><PencilLine size={13}/>编辑</>}</button>}
      {dialogue && !editing && <>
        {loading ? <button onClick={()=>{current.current?.abort();setLoading(false);}}>整理中 · 取消</button> :
          !isSummary && <button onClick={()=>void organize()} title="只发送这一轮问答，整理成简明讲义">
            <Sparkles size={13}/>{dialogue.summary ? '看整理版' : 'AI 整理'}
          </button>}
        {!isOriginal&&!loading&&<button onClick={()=>{if(canReplace()) update({...dialogue,...dialogue.original});}}>保留原话</button>}
      </>}
    </div>
    {error&&<small role="alert">{error}</small>}
  </>;
}

// Preserve old pen marks without reopening an editable canvas. Anchored
// strokes use local block coordinates, unanchored ones belong to a layout.
function OldMarks({room}:{room:Room}) {
  const groups=new Map<string,Stroke[]>();
  for(const line of room.atlas?.strokes??[]){
    if(line.points.length<4)continue;
    const key=line.anchor?'block-'+line.anchor:'page-'+(line.lens??'map');
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key)!.push(line);
  }
  if(!groups.size)return null;
  return <details><summary>以前的手写批注 · {groups.size} 组</summary>
    {[...groups].map(([key,lines])=>{
      const {anchor,lens}=lines[0];
      const name=anchor?room.board.find(b=>b.id===anchor)?.title||'板书':lenses[lens??'map'];
      let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
      for(const {points} of lines)for(let i=0;i+1<points.length;i+=2){
        left=Math.min(left,points[i]);right=Math.max(right,points[i]);
        top=Math.min(top,points[i+1]);bottom=Math.max(bottom,points[i+1]);
      }
      return <section key={key}><small>{name}</small>
        <svg className="nb-old-ink" role="img" aria-label={name+'的笔迹'}
          viewBox={[left-12,top-12,right-left+24,bottom-top+24].join(' ')}>
          {lines.map((line,i)=><polyline key={i} points={line.points.join(' ')} stroke={line.color}
            fill="none" strokeWidth={line.color==='#e9ad2b'?12:3} strokeLinecap="round" strokeLinejoin="round"/>)}
        </svg></section>;
    })}
  </details>;
}

export function NotebookView({room,change,language,trace,open,show,play,anchor}: Props) {
  const book = notebookOf(room), page = activePage(book);
  const [retell,setRetell] = useState(false);
  const [rename,setRename] = useState(false);
  const [library,setLibrary] = useState(false);
  const [annotating,setAnnotating] = useState<string>();
  const scroller = useRef<HTMLDivElement>(null);
  const practice = page.items.filter(i=>i.type==='practice');
  const content = page.items.filter(i=>i.type!=='practice');
  const update = (edit:(p:Paper)=>Paper) => change(b=>editPage(b,page.id,edit));
  const added = new Set(page.items.map(item=>item.id));

  useEffect(()=>{
    setRetell(false);setRename(false);setLibrary(false);setAnnotating(undefined);
    scroller.current?.scrollTo(0,0);
  },[page.id]);
  useEffect(()=>{
    if(!anchor)return;
    setRetell(false);setLibrary(false);
    const frame=requestAnimationFrame(()=>{
      const target=Array.from(scroller.current?.querySelectorAll<HTMLElement>('[data-entry]')??[])
        .find(el=>el.dataset.entry===anchor.id);
      if(!target)return;
      target.scrollIntoView({block:'center'});
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
        target.animate([{backgroundColor:'#f9edc8'},{backgroundColor:'transparent'}],{duration:1250});
    });
    return ()=>cancelAnimationFrame(frame);
  },[anchor]);
  function newPage() {
    const p=blankPage(uid());
    change(b=>({pages:[...b.pages,p],active:p.id}));
  }
  function deletePage() {
    if(!confirm('移除这页讲义、个人笔记和本页回忆练习？原对话、板书和题组都将保留。'))return;
    const fallback=blankPage(uid());
    change(b=>{
      const rest=b.pages.filter(p=>p.id!==page.id);
      return rest.length ? {pages:rest,active:rest[0].id} : {pages:[fallback],active:fallback.id};
    });
  }
  function addNote() {
    const id=uid();
    setRetell(false);setLibrary(false);
    update(p=>pinItem(p,{type:'note',id,title:'',text:''}));
  }
  function remove(item: PageItem) {
    if(!confirm(item.type==='note'?'删除这一段个人笔记？':item.type==='animation'?'从这页移除动画讲解？':'从这页移除？原课堂内容会保留。'))return;
    update(p=>({...p,items:p.items.filter(i=>i.id!==item.id)}));
  }
  const prompt = content.find(i=>i.type==='dialogue')?.original.title || page.title;
  return <div className="nb-scroll" ref={scroller}>
    <div className="nb-pagebar">
      <select value={page.id} aria-label="选择复习讲义" onChange={e=>{const active=e.target.value;change(b=>({...b,active}));}}>
        {book.pages.map((p,i)=><option key={p.id} value={p.id}>{i+1} · {pageTitle(p)}</option>)}
      </select>
      <button title="新建一页讲义" onClick={newPage}><FilePlus2 size={15}/>新页</button>
      <button title="移除本页" onClick={deletePage}><Trash2 size={14}/></button>
      <button className="nb-mask" aria-pressed={retell} onClick={()=>{setRetell(!retell);setLibrary(false);}}>
        {retell?<><Eye size={14}/>对照讲义</>:<><EyeOff size={14}/>我来讲</>}
      </button>
    </div>
    <article className="nb-paper" key={page.id}>
      <div className="nb-kicker"><NotebookPen size={15}/>我的复习讲义<span>{room.name!==page.title&&room.name}</span></div>
      {rename ? <input className="nb-rename" aria-label="讲义标题" value={page.title} autoFocus maxLength={100}
        onChange={e=>{const title=e.target.value;update(p=>({...p,title}));}}
        onBlur={()=>setRename(false)} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing)setRename(false);}}/>
        : <h2><button title="修改讲义标题" onClick={()=>setRename(true)}>{pageTitle(page)}<PencilLine size={15}/></button></h2>}
      {retell ? <div className="nb-retell">
        <small>合上讲义，试着用自己的话讲一遍</small>
        <h3>{prompt||'这页里，你记住了什么？'}</h3>
        <textarea autoFocus aria-label="我的复述" rows={8} value={page.retelling} placeholder="从记得的那一点开始…"
          onChange={e=>{const retelling=e.target.value;update(p=>({...p,retelling}));}}/>
        <button className="cr-solid" onClick={()=>setRetell(false)}>对照讲义</button>
      </div> : <div className="nb-grid">
        <div>
          {!page.items.length&&<p className="nb-empty">在课堂回答下点「放进白板」，把值得再看的问答留在这里。也可以直接写笔记。</p>}
          {content.map((item,i)=><section data-entry={item.id} key={item.id} className="nb-entry">
            <div className="nb-inline nb-entrybar">
              <span>{item.type==='note'?'我的笔记':item.type==='drawing'?'图文讲解':item.type==='animation'?'动画讲解':'我当时的疑问'}</span>
              <button aria-pressed={annotating===item.id} onClick={()=>setAnnotating(annotating===item.id?undefined:item.id)}>
                <PencilLine size={13}/>批注</button>
              {item.type==='drawing'&&room.board.some(b=>b.id===item.snapshot.id)&&
                <button onClick={()=>show(item.snapshot.id)}>{item.snapshot.steps?.length?'回放':'查看原件'}</button>}
              {'source' in item&&item.source!==undefined&&<button onClick={()=>trace(item.source!)}><MessageSquareText size={13}/>回看对话</button>}
              {content.length>1&&<>
                <button disabled={!i} title="上移" onClick={()=>update(p=>reorder(p,item.id,-1))}><ArrowUp size={14}/></button>
                <button disabled={i===content.length-1} title="下移" onClick={()=>update(p=>reorder(p,item.id,1))}><ArrowDown size={14}/></button>
              </>}
              <button title="移除这一段" onClick={()=>remove(item)}><Trash2 size={14}/></button>
            </div>
            {item.type==='animation'?
              <button className="nb-animation-link" onClick={()=>play(item)}><PlayCircle size={21}/>
                <span>{item.title}<small>{item.clip.kind==='lesson'?item.clip.origin:'内置示范'} · 点击播放</small></span>
              </button>:item.type==='drawing'?
              <Card b={item.snapshot} excerpt active={false} update={()=>{}} open={open} ask={()=>{}}/> :
              <Editor item={item} pageHeading={page.title} language={language} update={next=>update(p=>({...p,items:p.items.map(other=>item.id===other.id?next:other)}))}/>}
            {item.type==='dialogue'&&<SourceLink refs={item.refs} open={open}/>}
            {annotating===item.id?<div className="nb-comment">
              <textarea autoFocus rows={3} aria-label="这段的批注" placeholder="写下对这段内容的理解…" value={item.annotation??''}
                onChange={e=>{const annotation=e.target.value;update(p=>({...p,items:p.items.map(entry=>entry.id===item.id?{...entry,annotation}:entry)}));}}/>
              <button onClick={()=>setAnnotating(undefined)}><Check size={14}/>完成批注</button>
            </div>:item.annotation&&<div className="nb-comment">{item.annotation}</div>}
          </section>)}
          <div className="nb-inline nb-add">
            <button onClick={addNote}><Plus size={14}/>写笔记</button>
            {(!!room.board.length||!!room.atlas?.strokes?.length)&&<button aria-expanded={library} onClick={()=>setLibrary(!library)}>历史板书与练习<ChevronDown size={14}/></button>}
          </div>
          {library&&<div className="nb-pick"><OldMarks room={room}/>{[...room.board].reverse().map(b=>{
            const item=fromBoard(b,room.messages.findIndex(m=>m.block===b.id));
            const has=added.has(item.id);
            const annotation=room.atlas?.notes?.[b.id];
            return <div key={b.id}>
              <button onClick={()=>show(b.id)}><span>{b.title||b.text.slice(0,70)||'板书'}{annotation&&<small>原批注 · {annotation}</small>}</span></button>
              <button disabled={has} onClick={()=>{update(p=>pinItem(p,item));setLibrary(false);}}>
                {has?<><Check size={15}/>已收录</>:<><Plus size={15}/>收录</>}
              </button>
            </div>;
          })}</div>}
          {!!practice.length&&<div className="nb-practice">
            <small>这一页的练习</small>
            {practice.map(item=>{
              const block=room.board.find(b=>b.id===item.block);
              return <div key={item.id} data-entry={item.id}>
                <button disabled={!block} onClick={()=>show(item.block)}>{block?.study?.type==='quiz'?<ListChecks size={16}/>:<Layers size={16}/>}
                  {item.title}</button>
                <button title="移除练习链接" onClick={()=>remove(item)}><X size={14}/></button>
              </div>;
            })}
          </div>}
        </div>
        <aside>
          <label><span><PencilLine size={14}/>用我自己的话</span>
            <textarea value={page.voice} rows={6} placeholder="我之前把……和……当成了一回事。"
              onChange={e=>{const voice=e.target.value;update(p=>({...p,voice}));}}/>
          </label>
          {page.retelling&&<div className="nb-replay"><b>我的复述</b><p>{page.retelling}</p></div>}
        </aside>
      </div>}
    </article>
  </div>;
}
