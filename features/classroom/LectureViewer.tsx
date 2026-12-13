import React,{useEffect,useMemo,useRef,useState} from 'react';
import {ChevronLeft,ChevronRight,MessageCircleQuestion,PenLine,Scan,X,ZoomIn,ZoomOut} from 'lucide-react';
import type {PDFDocumentProxy,RenderTask} from 'pdfjs-dist';
import {loadPdfDocumentFromFile} from '@/lib/pdf/pdfUtils';
import type {Book,Material} from './lesson';
import {lectureLabel} from './citations';
import {highlightBoxes,jpegCrop,selectedText,textRuns,type Box} from './lectureViewerGeometry';
import {LectureNotesPanel,LectureNotesToggle,NoteModes,useLectureNotes} from './lectureNotes';
import {useHandout} from './Handout';
import {SlideSplit} from './SlideSplit';
import './lectureViewer.css';

export type LectureSelection={doc:string;name:string;page:number;text:string;image:string;fullPage?:boolean};
type Props={
  doc:Material;docs:Material[];read:(id:string)=>Promise<Book|undefined>;
  page:number;zoom:number;onPage:(page:number)=>void;onZoom:(z:number)=>void;onDoc:(id:string)=>void;
  onAsk:(s:LectureSelection,ink:boolean)=>void;highlight?:string;label?:string;
  toolbar?:React.ReactNode;overlay?:React.ReactNode;footer?:React.ReactNode;
};
const full:Box={x:0,y:0,w:1,h:1};
const bounds=(b:Box)=>({left:b.x*100+'%',top:b.y*100+'%',width:b.w*100+'%',height:b.h*100+'%'});

function LectureTabs({docs,doc,onDoc,label}:Pick<Props,'docs'|'doc'|'onDoc'|'label'>){
  const tabs=useRef<HTMLElement>(null);
  useEffect(()=>{
    const row=tabs.current,active=row?.querySelector<HTMLElement>('[aria-pressed=true]');
    if(!active||!row)return;
    if(active.offsetLeft<row.scrollLeft||active.offsetLeft+active.offsetWidth>row.scrollLeft+row.clientWidth)
      row.scrollLeft=active.offsetLeft-(row.clientWidth-active.offsetWidth)/2;
  },[doc.id,docs.length]);
  const names=docs.map(d=>lectureLabel(d.name));
  return <nav className="cr-lv-tabs" aria-label={(label||'')+'讲义标签页'} ref={tabs}>
    {label&&<b>{label}</b>}
    {docs.map((d,i)=><button key={d.id} type="button" aria-pressed={doc.id===d.id}
      title={d.name} aria-label={d.name} onClick={()=>onDoc(d.id)}>
      <span>{names.indexOf(names[i])===names.lastIndexOf(names[i])?names[i]:d.name.replace(/\.pdf$/i,'')}</span>
    </button>)}
  </nav>;
}

type Loaded={id:string;file:File;pdf:PDFDocumentProxy};
export function LectureViewer(props:Props){
  const {doc,read,page,onPage,zoom,onZoom,label}=props;
  const [source,setSource]=useState<Loaded>();
  const [error,setError]=useState(''),[retry,setRetry]=useState(0);
  const current=source?.id===doc.id?source:undefined;
  const notes=useLectureNotes(doc,current?.file,page);
  useEffect(()=>{
    let active=true,pdf:PDFDocumentProxy|undefined;
    setError('');setSource(undefined);
    async function open(){
      const book=await read(doc.id);
      if(!active)return;
      if(!book)throw Error();
      pdf=await loadPdfDocumentFromFile(book.file);
      if(active)setSource({id:doc.id,file:book.file,pdf});
      else await pdf.destroy();
    }
    void open().catch(()=>{if(active)setError('本机无法读取该讲义，请确认文件仍然可用。');});
    return ()=>{active=false;void pdf?.destroy();};
  },[doc.id,read,retry]);
  function commit(input:HTMLInputElement){
    const next=input.value?Math.max(1,Math.min(doc.count,Math.trunc(Number(input.value))||page)):page;
    input.value=String(next);
    if(next!==page)onPage(next);
  }
  return <section className="cr-lecture-viewer" aria-label={label?'讲义原文 '+label:'讲义原文'}>
    <LectureTabs {...props}/>
    <div className="cr-lv-tools">
      <div>
        <button title="上一页" aria-label="上一页" onClick={()=>onPage(page-1)} disabled={page<=1}><ChevronLeft size={16}/></button>
        <input key={doc.id+'-'+page} aria-label="原文页码" type="number" min={1} max={doc.count} inputMode="numeric" defaultValue={page}
          onFocus={e=>e.currentTarget.select()} onBlur={e=>commit(e.currentTarget)}
          onKeyDown={e=>{
            if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}
            if(e.key==='Escape'){e.stopPropagation();e.currentTarget.value=String(page);e.currentTarget.blur();}
          }}/>
        <span>/ {doc.count}</span>
        <button title="下一页" aria-label="下一页" onClick={()=>onPage(page+1)} disabled={page>=doc.count}><ChevronRight size={16}/></button>
      </div>
      <div>
        <button title="缩小原文" aria-label="缩小原文" onClick={()=>onZoom(Math.max(.5,zoom-.25))} disabled={zoom<=.5}><ZoomOut size={16}/></button>
        <button title="适应栏宽" aria-label="适应栏宽" onClick={()=>onZoom(1)}>{Math.round(zoom*100)}%</button>
        <button title="放大原文" aria-label="放大原文" onClick={()=>onZoom(Math.min(3,zoom+.25))} disabled={zoom>=3}><ZoomIn size={16}/></button>
      </div>
      <LectureNotesToggle notes={notes} onPage={onPage}/>{props.toolbar}
    </div>
    {current?<Slide key={doc.id+'-'+page} {...props} source={current} notes={notes}/>
      :<div className="cr-lv-status" role="status">{error||'正在打开讲义…'}{error&&<button onClick={()=>setRetry(i=>i+1)}>重试</button>}</div>}
  </section>;
}

function Slide({doc,source,notes,page,zoom,highlight,onAsk,overlay,footer,label}:Props&{source:Loaded;notes:ReturnType<typeof useLectureNotes>}){
  const handout=useHandout(notes,doc,page);
  const canvas=useRef<HTMLCanvasElement>(null),scroll=useRef<HTMLDivElement>(null);
  const [aspect,setAspect]=useState(1);
  const [rendered,setRendered]=useState(false),[failed,setFailed]=useState(false),[retry,setRetry]=useState(0);
  const [runs,setRuns]=useState<ReturnType<typeof textRuns>>([]);
  const [selecting,setSelecting]=useState(false),[region,setRegion]=useState<Box>(),[draft,setDraft]=useState<Box>();
  const anchor=useRef<{x:number;y:number;id:number}|undefined>(undefined);
  const [message,setMessage]=useState('');
  useEffect(()=>{
    let active=true,task:RenderTask|undefined;
    setRendered(false);setFailed(false);
    async function render(){
      const slide=await source.pdf.getPage(page);
      if(!active)return;
      const raw=slide.getViewport({scale:1});
      // Draw once per page, independently of divider motion and CSS zoom.
      const scale=Math.min(3000/Math.max(raw.width,raw.height),Math.sqrt(4_800_000/(raw.width*raw.height)));
      const viewport=slide.getViewport({scale});
      const target=canvas.current!;
      target.width=Math.ceil(viewport.width);target.height=Math.ceil(viewport.height);
      const context=target.getContext('2d');
      if(!context)throw Error();
      task=slide.render({canvas:target,canvasContext:context,viewport});
      await task.promise;
      if(!active)return;
      setAspect(raw.width/raw.height);setRendered(true);
      try{
        const content=await slide.getTextContent();
        if(active)setRuns(textRuns(content,raw));
      }catch{/* A page with no readable text can still be cropped and sent. */}
    }
    void render().catch(()=>{if(active)setFailed(true);});
    return ()=>{active=false;task?.cancel();};
  },[source.pdf,page,retry]);
  const highlights=useMemo(()=>highlightBoxes(runs,highlight||''),[runs,highlight]);
  useEffect(()=>{
    const frame=scroll.current,mark=frame?.querySelector<HTMLElement>('.cr-lv-match');
    if(!frame||!mark)return;
    function reveal(){
      if(!frame||!mark)return;
      const a=mark.getBoundingClientRect(),b=frame.getBoundingClientRect();
      if(a.left<b.left||a.right>b.right||a.top<b.top||a.bottom>b.bottom)
        frame.scrollBy({left:a.left+a.width/2-b.left-b.width/2,top:a.top-b.top-b.height*.35});
    }
    const observer=new ResizeObserver(reveal);
    observer.observe(frame);reveal();
    return ()=>observer.disconnect();
  },[highlights,zoom,label]);
  function cancel(){
    anchor.current=undefined;setSelecting(false);setRegion(undefined);setDraft(undefined);setMessage('');
  }
  useEffect(()=>{
    if(!selecting)return;
    const escape=(event:KeyboardEvent)=>{
      if(event.key==='Escape'){event.stopPropagation();cancel();}
    };
    window.addEventListener('keydown',escape,true);
    return ()=>window.removeEventListener('keydown',escape,true);
  },[selecting]);
  function point(e:React.PointerEvent){
    const b=e.currentTarget.getBoundingClientRect();
    return {x:Math.min(1,Math.max(0,(e.clientX-b.left)/b.width)),y:Math.min(1,Math.max(0,(e.clientY-b.top)/b.height))};
  }
  function drag(e:React.PointerEvent,finish=false){
    const start=anchor.current;
    if(!start||start.id!==e.pointerId)return;
    const p=point(e),area={x:Math.min(start.x,p.x),y:Math.min(start.y,p.y),w:Math.abs(p.x-start.x),h:Math.abs(p.y-start.y)};
    if(!finish){setDraft(area);return;}
    const b=e.currentTarget.getBoundingClientRect();
    anchor.current=undefined;setDraft(undefined);
    if(area.w*b.width<6||area.h*b.height<6)setMessage('请拖动框选一块内容。');
    else {setMessage('');setRegion(area);}
  }
  function ask(ink:boolean){
    if(!canvas.current||!rendered||selecting&&!region)return;
    const area=region||full;
    const image=jpegCrop(canvas.current,area);
    if(!image){setMessage('无法截取图片，请缩小选区再试。');return;}
    onAsk({doc:doc.id,name:doc.name,page,text:selectedText(runs,area),image,fullPage:!region},ink);
    cancel();
  }
  const selection=draft||region;
  return <>
    <div className="cr-lv-actions">
      {selecting?<>{region?<><button className="cr-solid" onClick={()=>ask(false)}><MessageCircleQuestion size={15}/>问选区</button>
        <button onClick={()=>ask(true)}><PenLine size={15}/>白板讲这块</button></>:<small>在原文上拖动框选</small>}
        <button onClick={cancel}><X size={15}/>取消</button></>:
        <>{notes.pages.length?<NoteModes notes={notes}/>:<span title={doc.name}>{doc.name}</span>}
          <button onClick={()=>ask(false)} disabled={!rendered}><MessageCircleQuestion size={15}/>问本页</button>
          <button disabled={!rendered} onClick={()=>{setMessage('');setSelecting(true);}}><Scan size={15}/>框选</button></>}
    </div>
    {message&&<div className="cr-lv-status" role="alert">{message}</div>}
    <LectureNotesPanel notes={notes}/>
    <SlideSplit storageKey={'cs:slide-split:'+notes.owner} below={handout.below} slide={<div className="cr-lv-scroll" ref={scroll}>
      {!rendered&&<div className="cr-lv-status" role="status">{failed?'这页未能显示。':'正在绘制原页…'}
        {failed&&<button onClick={()=>setRetry(i=>i+1)}>重试</button>}</div>}
      <div className="cr-lv-sheet" style={{width:zoom*100+'%',maxWidth:label||handout.below?zoom*aspect*100+'cqh':undefined,display:rendered?'block':'none'}}>
        <canvas ref={canvas} aria-label={doc.name+' 第 '+page+' 页'}/>
        {highlights.map((box,i)=><span aria-hidden="true" className="cr-lv-match" style={bounds(box)} key={i}/>)}
        {rendered&&!selecting&&handout.overlay}{!selecting&&overlay}
        {selecting&&<div className="cr-lv-select" onPointerDown={e=>{
          if(e.button!==0||!e.isPrimary)return;
          e.currentTarget.setPointerCapture(e.pointerId);
          anchor.current={...point(e),id:e.pointerId};
          setMessage('');setRegion(undefined);
        }} onPointerMove={e=>drag(e)} onPointerUp={e=>drag(e,true)} onPointerCancel={cancel}>
          {selection&&<span style={bounds(selection)}/>}
        </div>}
      </div>
      {footer}
    </div>}/>
  </>;
}
