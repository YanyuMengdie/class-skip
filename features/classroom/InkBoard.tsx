import React,{useEffect,useId,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {ChevronLeft,ChevronRight,Pause,Play,RotateCcw,ZoomIn,ZoomOut,MessageCircleQuestion,Lock,LockOpen} from 'lucide-react';
import {PassageReply} from '@/features/reader/skim/PassageReply';
import {connector,inkDuration,place,type InkStep,type Label} from './ink';
import type {Block,Cite} from './lesson';

export type LivePen={id:string; elapsed:number; paused:boolean};
const colors:Record<string,string>={ink:'#233f39',red:'#c04c32',green:'#1d7b68',blue:'#34639e',gold:'#a76d13'};
type Mark={row:string[];index:number;box?:Label;path?:string};
const font='KaiTi,STKaiti,"Kaiti SC","FangSong","Microsoft YaHei",serif';

function geometry(steps:InkStep[],end:number,through:number){
  const labels=new Map<string,Label>();
  let marks:Mark[]=[];
  for(let i=0;i<=end;i++){
    steps[i].rows.forEach((row,j)=>{
      if(i===end&&j>through)return;
      const [op,k,b]=row,index=i===end?j:-1;
      if(op==='write'||op==='erase'){
        labels.delete(k);
        marks=marks.filter(m=>m.row[1]!==k&&!(m.row[0]==='arrow'&&m.row[2]===k));
        if(op==='write'){
          const box=place(row,[...labels.values()]);
          labels.set(k,box);marks.push({index,row,box});
        }
      }else if(op==='stroke'){
        const xy=k.split(' ').map((v,n)=>Number(v)*(n%2?4.6:7.2));
        marks.push({index,row,path:'M'+xy.join(' ')});
      }else{
        const box=labels.get(k);
        if(!box)return;
        const {x,y,rx,ry}=box;
        let path='';
        if(op==='arrow'&&labels.has(b))path=connector(box,labels.get(b)!,[...labels.values()]);
        if(op==='circle'){
          const w=rx+5,h=ry+6;
          path='M'+(x+w-8)+' '+(y-h*.62)+' C'+(x+w*.42)+' '+(y-h*1.37)+' '+(x-w-5)+' '+(y-h*1.1)+' '+(x-w)+' '+(y+2)+' S'+(x+w-6)+' '+(y+h*1.39)+' '+(x+w)+' '+y+' Q'+(x+w+1)+' '+(y-h*.62)+' '+(x+w*.61)+' '+(y-h*.86);
        }
        if(op==='underline'||op==='highlight'){
          const cy=y+(op==='highlight'?4:ry);
          path='M'+(x-rx+5)+' '+cy+' q'+rx+' 4 '+(rx*2-10)+' -2';
        }
        if(op==='point')path='M'+(x-rx+6)+' '+(y+ry+2)+' l'+(rx*2-12)+' -3';
        if(path)marks.push({row,index,path});
      }
    });
  }
  // Route around text written later in the same step too.
  for(const m of marks)if(m.row[0]==='arrow')m.path=connector(labels.get(m.row[1])!,labels.get(m.row[2])!,[...labels.values()]);
  return marks;
}

export function Drawing({steps,index=steps.length-1,progress=1}:{steps:InkStep[]; index?:number;progress?:number}){
  const id=useId().replace(/:/g,'');
  const active=Math.min(index,steps.length-1);
  const pos=progress*(steps[active]?.rows.length||1);
  const through=Math.floor(pos);
  const marks=useMemo(()=>geometry(steps,active,through),[steps,active,through]);
  const paths=useRef(new Map<number,SVGPathElement>()),tip=useRef<SVGGElement>(null);
  useLayoutEffect(()=>{
    const pen=tip.current!;
    pen.style.visibility='hidden';
    if(progress>=1)return;
    const m=marks.find(m=>m.index===Math.floor(pos));
    if(!m)return;
    const path=paths.current.get(m.index),p=pos-m.index;
    const point=m.box?{x:m.box.x+(p*2-1)*m.box.rx,y:m.box.y+m.box.ry*.65}:path?.getPointAtLength(path.getTotalLength()*p);
    if(point){
      pen.setAttribute('transform','translate('+point.x+' '+point.y+')');
      pen.style.visibility='visible';
    }
  },[marks,pos,progress]);
  return <svg viewBox="0 0 720 460" className="cr-drawing" role="img" aria-label={marks.map(m=>m.row[0]==='write'?m.row[2]:'').filter(Boolean).join('，')||'板书'}>
    {marks.map(({row,index:i,box,path},n)=>{
      const p=i<0?1:Math.max(0,Math.min(1,pos-i));
      if(!p)return null;
      const [op,,b,c]=row;
      if(box){
        const {x,y,rx,ry,font:size,lines}=box;
        return <g key={n} transform={'rotate('+(n%2 ? 0.5 : -0.65)+' '+x+' '+y+')'}>
          {p<1&&<clipPath id={id+'clip'+n}><rect x={x-rx} y={y-ry} width={2*rx*p} height={2*ry}/></clipPath>}
          <g clipPath={p===1?undefined:'url(#'+id+'clip'+n+')'}>{lines.map((line,j)=>
            <text key={j} x={x} y={y+(j-(lines.length-1)/2)*size*1.2+size*.34} fontSize={size} fontWeight="600" fontFamily={font} textAnchor="middle" fill={colors[row[5]]}>{line}</text>)}</g>
        </g>;
      }
      const high=op==='highlight',point=op==='point';
      if(point&&p===1)return null;
      return <path key={n} ref={el=>{if(el&&i>=0)paths.current.set(i,el);}} d={path}
        stroke={high?'#f4be45':colors[op==='arrow'?c:b]} strokeWidth={high?24:point?5:3.4}
        strokeLinejoin="round" strokeLinecap="round" fill="none" opacity={high ? 0.38 : 0.94}
        pathLength={1} strokeDasharray="1 2" strokeDashoffset={1-p}/>;
    })}
    <g ref={tip} visibility="hidden" pointerEvents="none">
      <circle r="9" fill="#cb533d" opacity=".14"/><circle r="4.2" fill="#be3e29"/>
      <path d="M2 -3 L6 -15 L29 -38 Q36 -39 37 -31 L14 -8 Z" fill="#dfa765" stroke="#745336" strokeWidth="1.4"/>
      <path d="M2 -3 L5 -10 L9 -6 Z" fill="#412f27"/>
    </g>
  </svg>;
}

type Props={block:Block; live?:LivePen; pause:()=>void; paused:boolean; seek?:{id:string};
  ask:(b:Block)=>void;update:(b:Block)=>void;open:(cite:Cite)=>void; busy:boolean};
export function InkBoard({block,live,pause,paused,seek,ask,update,open,busy}:Props){
  const steps=block.steps!,last=steps.length-1;
  const [cursor,setCursor]=useState(last),[progress,setProgress]=useState(1),[playing,setPlaying]=useState(false);
  const [zoom,setZoom]=useState(false);
  const idx=Math.min(cursor,last);
  const step=steps[idx];
  const current=live?.id===steps[last].id?live:undefined;
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function jump(i:number){
    setPlaying(false);setCursor(i);setProgress(1);
  }
  useLayoutEffect(()=>{
    if(busy||!seek)jump(last);
    else {
      const i=steps.findIndex(s=>s.id===seek.id);
      jump(i<0?last:i);
    }
  },[last,seek,busy]);
  useLayoutEffect(()=>{
    if(!current)return;
    let frame=0;
    function tick(){
      const p=current!.elapsed/inkDuration(steps[last].rows);
      setProgress(reduced?1:Math.min(1,p*1.15));
      if(p<1&&!current!.paused&&!reduced)frame=requestAnimationFrame(tick);
    }
    tick();return ()=>cancelAnimationFrame(frame);
  },[current,paused,last,reduced]);
  useEffect(()=>{
    if(!playing||busy)return;
    let frame=0;
    const duration=inkDuration(step.rows),start=performance.now()-progress*duration;
    function tick(now:number){
      const p=Math.min(1,(now-start)/duration);
      setProgress(p);
      if(p<1)frame=requestAnimationFrame(tick);
      else if(idx===last)setPlaying(false);
      else {setCursor(idx+1);setProgress(0);}
    }
    frame=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(frame);
  },[playing,busy,idx,last]);
  function play(){
    if(!playing&&progress===1){setCursor(idx===last?0:idx+1);setProgress(0);}
    setPlaying(!playing);
  }
  const source=step.cite;
  return <div className="cr-ink-stage">
    <div className="cr-ink-actions">
      <span>第 {idx+1} / {steps.length} 步</span>
      <button title={zoom?'还原':'放大板书'} onClick={()=>setZoom(!zoom)}>{zoom?<ZoomOut size={16}/>:<ZoomIn size={16}/>}</button>
      <button title={block.locked?'解锁':'锁定板书'} disabled={busy} onClick={()=>update({...block,locked:!block.locked})}>{block.locked?<Lock size={15}/>:<LockOpen size={15}/>}</button>
      <button onClick={()=>ask({...block,title:step.text||block.title})}><MessageCircleQuestion size={16}/>插问</button>
    </div>
    <div className={'cr-ink-paper'+(zoom?' zoom':'')}>
      <Drawing steps={steps} index={idx} progress={reduced?1:progress}/>
    </div>
    <div className="cr-ink-caption" aria-live="polite">
      <PassageReply text={step.text||block.title}/>
      {source&&<button className="cr-source" title={source.quote} onClick={()=>open(source)}><span>{source.name}</span> · P{source.page}</button>}
    </div>
    <div className="cr-ink-play">
      {busy?<button className="cr-solid" onClick={pause}>{paused?<><Play size={14}/>继续板书</>:<><Pause size={14}/>暂停板书</>}</button>:<>
        <button disabled={idx===0} onClick={()=>jump(idx-1)}><ChevronLeft size={16}/>上一步</button>
        <button className="cr-solid" onClick={play}>{playing?<><Pause size={14}/>暂停</>:idx===last&&progress===1?<><RotateCcw size={14}/>回放</>:<><Play size={14}/>播放</>}</button>
        <button disabled={idx===last} onClick={()=>jump(idx+1)}>下一步<ChevronRight size={16}/></button>
      </>}
    </div>
  </div>;
}
