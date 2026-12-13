import React,{createContext,useContext,useEffect,useId,useMemo,useRef,useState} from 'react';
import {BookOpen,Brain,ChevronDown,ChevronsDownUp,ChevronsUpDown,CircleHelp,Eye,EyeOff,MessageCircleQuestion,PenLine,Search,X} from 'lucide-react';
import type {Material} from './lesson';
import {formatNote} from './NoteContent';
import {markLabel,type PageNotes} from './lectureNotes';
import type {NoteRequest} from './notePrompt';
import {FindLecture} from './Sources';
import './handout.css';

export const RequestNote=createContext<(request:NoteRequest)=>void>(()=>{});
type Entry=ReturnType<typeof formatNote>&{id:string};
type Jump={index:number};
type Picked={text:string;index:number;x:number;y:number};

function entries(notes:PageNotes):Entry[]{
  return [
    ...notes.sticky.map(s=>({id:'sticky:'+s.id,...formatNote(s.text,'原文便签')})),
    ...notes.comments.map(c=>({id:'comment:'+c.id,...formatNote(c.text,'本页注释')})),
    ...notes.notebook.map(c=>({id:'notebook:'+c.id,...formatNote(c.text,'笔记')})),
    ...notes.marks.map(m=>{
      const tags=m.types.map(t=>markLabel(m,t));
      const label=tags.join(' · ')||'页面标记';
      const content=m.note?formatNote(m.note,''):null;
      return {id:'mark:'+m.id,title:label,plain:[label,content?.plain].filter(Boolean).join(' '),
        body:<>{tags.map((tag,i)=><span className="cr-lecture-mark" key={i}>{tag}</span>)}
          {content?.title&&<p>{content.title}</p>}{content?.body}</>};
    })
  ];
}

export function useHandout(notes:PageNotes,doc:Material,page:number){
  const [jump,setJump]=useState<Jump>();
  const [active,setActive]=useState<number|null>(0);
  const [masked,setMasked]=useState(false);
  const {sticky,comments,notebook,marks,mode}=notes;
  const hidden=mode==='hidden';
  const items=useMemo(()=>hidden?[]:entries(notes),[sticky,comments,notebook,marks,hidden]);
  useEffect(()=>{setJump(undefined);setActive(0);setMasked(false);},[items,mode]);
  useEffect(()=>{
    if(!notes.focus||notes.loading||mode!=='below'||notes.picker)return;
    const target=notes.focus.note?.entryId;
    // A new annotation can change the numbering. Never jump to a different
    // note just because it now has the same number as the old one.
    const index=target?items.findIndex(item=>item.id===target):0;
    if(index>=0&&items.length){setMasked(false);setJump({index});}
    notes.onLocated?.();
  },[notes.focus,notes.loading,notes.picker,mode,items]);
  if(!items.length||mode==='hidden'||notes.picker)return {below:null,overlay:null};
  const aside=mode==='sticky';
  const current=aside&&active!==null?sticky[active]:undefined;
  function locate(index:number){
    if(aside)setActive(v=>v===index?null:index);
    else{setMasked(false);setJump({index});}
  }
  // Place numbers against the original vertical positions, reserving a row
  // per pin so even coincident notes can be opened independently.
  const pins=sticky.length>0&&!masked&&<div className="cr-note-pins">
    <div style={{minHeight:sticky.length*26}}>
      {sticky.map((note,i)=>{
        const y=Math.min(1,Math.max(0,note.y/100||0));
        return <button key={note.id} type="button" aria-label={'定位讲解 '+(i+1)} title={items[i].title}
          aria-pressed={aside?active===i:jump?.index===i}
          style={{top:'calc('+y*100+'% + '+(i-y*sticky.length)*26+'px)'}}
          onClick={()=>locate(i)}>{i+1}</button>;
      })}
    </div>
  </div>;
  const overlay=<>{pins}
    {current&&active!==null&&<div className="cr-lecture-overlay">
      <div key={current.id} className="cr-lecture-sticky" role="region" aria-label={'原文便签 '+(active+1)}
        style={{left:'clamp(28px,'+current.x+'%,max(28px,100% - '+Math.max(230,current.width||320)+'px))',
          top:'clamp(0px,'+current.y+'%,max(0px,100% - '+Math.max(124,current.height||170)+'px))',
          width:'min('+Math.max(230,current.width||320)+'px, 100% - 30px)',
          maxHeight:'min('+Math.max(124,current.height||170)+'px, 100%)'}}>
        <div className="cr-sticky-head"><strong>{items[active].title}</strong>
          <button aria-label="收起便签" onClick={()=>setActive(null)}><X size={15}/></button></div>
        <div className="cr-note-content">{items[active].body}</div>
      </div>
    </div>}
  </>;
  const offset=aside?sticky.length:0;
  const below=items.length>offset?<Handout key={mode} {...{items,offset,doc,page,jump,masked,setMasked}}/>:null;
  return {below,overlay};
}

type Props={
  items:Entry[];offset:number;doc:Material;page:number;jump?:Jump;masked:boolean;setMasked:(value:boolean)=>void;
};
function Handout({items,offset,doc,page,jump,masked,setMasked}:Props){
  const id=useId(),request=useContext(RequestNote),find=useContext(FindLecture);
  const [closed,setClosed]=useState<Set<number>>(()=>new Set());
  const [hint,setHint]=useState(false);
  const [picked,setPicked]=useState<Picked>();
  const root=useRef<HTMLElement>(null),log=useRef<HTMLDivElement>(null);
  const count=items.length-offset;
  const folded=closed.size===count;
  useEffect(()=>{
    if(!jump)return;
    setClosed(prev=>{const next=new Set(prev);next.delete(jump.index);return next;});
    const frame=requestAnimationFrame(()=>{
      const box=log.current;
      const node=box?.querySelector<HTMLElement>('[data-entry="'+jump.index+'"]');
      if(node&&box){
        box.scrollTop+=node.getBoundingClientRect().top-box.getBoundingClientRect().top;
        if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches)
          node.animate([{background:'#fcf2cd'},{background:'transparent'}],{duration:1250});
      }
    });
    return ()=>cancelAnimationFrame(frame);
  },[jump]);
  useEffect(()=>{
    function selected(){
      const s=window.getSelection();
      if(!s||s.isCollapsed||!s.rangeCount||!root.current||!log.current){setPicked(undefined);return;}
      const area=s.anchorNode?.parentElement?.closest<HTMLElement>('[data-note-body]');
      if(!area||!log.current.contains(area)||!area.contains(s.focusNode)){setPicked(undefined);return;}
      const text=s.toString().trim();
      if(!text)return;
      const r=s.getRangeAt(0).getBoundingClientRect(),bounds=root.current.getBoundingClientRect();
      const y=r.top-bounds.top>48?r.top-bounds.top-45:Math.min(bounds.height-42,r.bottom-bounds.top+4);
      setPicked({text,index:Number(area.dataset.noteBody),x:r.left+r.width/2-bounds.left,y:Math.max(y,0)});
    }
    function hide(){setPicked(undefined);}
    function escape(e:KeyboardEvent){
      if(e.key==='Escape'&&root.current?.querySelector('.cr-note-pop')){e.stopPropagation();hide();window.getSelection()?.removeAllRanges();}
    }
    document.addEventListener('selectionchange',selected);
    window.addEventListener('resize',hide);
    window.addEventListener('keydown',escape,true);
    return ()=>{
      document.removeEventListener('selectionchange',selected);
      window.removeEventListener('resize',hide);
      window.removeEventListener('keydown',escape,true);
    };
  },[]);
  function send(action:NoteRequest['action'],index?:number,excerpt?:string){
    const part=index===undefined?undefined:items[index];
    const text=excerpt??part?.plain??items.slice(offset).map(item=>item.plain).join('\n\n');
    request({action,index:index===undefined?undefined:index+1,entryId:part?.id,doc:doc.id,name:doc.name,page,
      title:part?.title||'本页讲解',text});
    if(excerpt)window.getSelection()?.removeAllRanges();
    setPicked(undefined);
  }
  function actions(index:number,excerpt?:string){
    return <>
      <button onClick={()=>send('ask',index,excerpt)}><MessageCircleQuestion size={14}/>问这段</button>
      <button onClick={()=>send('ink',index,excerpt)}><PenLine size={14}/>画到白板</button>
      <button onClick={()=>send('quiz',index,excerpt)}><CircleHelp size={14}/>考考我</button>
      {excerpt&&<button title="跨讲义查找" aria-label="跨讲义查找" onClick={()=>{
        setPicked(undefined);window.getSelection()?.removeAllRanges();find(excerpt.slice(0,180));
      }}><Search size={14}/></button>}
    </>;
  }
  function cover(value:boolean){
    setHint(false);setPicked(undefined);setMasked(value);
    if(!value&&folded)setClosed(new Set());
  }
  return <section className="cr-handout" ref={root} aria-label="本页讲解">
    <header className="cr-handout-head">
      <b><BookOpen size={16}/>本页讲解 <small>{count}</small></b>
      {!masked&&<button onClick={()=>{
        setClosed(folded?new Set():new Set(items.map((_,i)=>i).slice(offset)));
        if(log.current)log.current.scrollTop=0;
      }}>{folded?<ChevronsUpDown size={14}/>:<ChevronsDownUp size={14}/>}{folded?'全部展开':'全部收起'}</button>}
      <button className="cr-cover" aria-pressed={masked} onClick={()=>cover(!masked)}>
        {masked?<Eye size={14}/>:<EyeOff size={14}/>}{masked?'显示讲解':'遮住讲解'}</button>
    </header>
    {masked&&<div className="cr-recall-sheet">
      <Brain size={26}/>
      <b>第 {page} 页讲了什么？</b>
      <p>试着用自己的话说出一个要点。</p>
      {hint&&<p className="cr-recall-hint">{items[offset].title} · {items[offset].plain.replace(items[offset].title,'').trim().slice(0,36)}…</p>}
      <div>{!hint&&<button onClick={()=>setHint(true)}>给点提示</button>}
        <button className="cr-solid" onClick={()=>cover(false)}>揭晓讲解</button></div>
    </div>}
    <div ref={log} className="cr-handout-log" hidden={masked} onScroll={()=>setPicked(undefined)}>
      {items.map((item,i)=>i<offset?null:<article key={i} data-entry={i}>
        <button className="cr-note-title" aria-expanded={!closed.has(i)} aria-controls={id+'-'+i}
          onClick={()=>setClosed(prev=>{const next=new Set(prev);if(next.has(i))next.delete(i);else next.add(i);return next;})}>
          <span>{String(i+1).padStart(2,'0')}</span>{item.title}<ChevronDown size={15}/>
        </button>
        <div hidden={closed.has(i)} id={id+'-'+i}>
          <div className="cr-note-content" data-note-body={i}>{item.body}</div>
          <div className="cr-note-actions">{actions(i)}</div>
        </div>
      </article>)}
      <button className="cr-note-review" onClick={()=>send('review')}><BookOpen size={14}/>结合本页讲解带我复习</button>
    </div>
    {picked&&!masked&&<div className="cr-note-pop" role="group" aria-label="选中文字操作"
      style={{left:'clamp(50% - max(0px, 50% - 142px), '+picked.x+'px, 50% + max(0px, 50% - 142px))',top:picked.y}}
      onPointerDown={e=>e.preventDefault()}>{actions(picked.index,picked.text)}</div>}
  </section>;
}
