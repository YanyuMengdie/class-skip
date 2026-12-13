import React,{useLayoutEffect,useRef,useState} from 'react';
import './slideSplit.css';

type Props={slide:React.ReactNode;below:React.ReactNode;storageKey?:string};
const minSlide=110,minHandout=136;

function storedRatio(key?:string){
  if(!key)return;
  try{
    const value=Number(localStorage.getItem(key));
    if(value>0&&value<1)return value;
  }catch{/* Storage may be disabled. */}
}

export function SlideSplit({slide,below,storageKey}:Props){
  const open=below!=null&&below!==false;
  const root=useRef<HTMLDivElement>(null),grip=useRef<HTMLDivElement>(null);
  const drag=useRef<{y:number;height:number;next?:number}>(undefined);
  const [ratio,setRatio]=useState<number>();
  const [preview,setPreview]=useState<number>();
  const [{available,fit},setSize]=useState({available:300,fit:150});

  useLayoutEffect(()=>setRatio(storedRatio(storageKey)),[storageKey]);
  useLayoutEffect(()=>{
    setPreview(undefined);
    drag.current=undefined;
    const frame=root.current,divider=grip.current;
    if(!open||!frame||!divider)return;
    const measure=()=>{
      const viewport=frame.firstElementChild;
      if(!viewport||!frame.clientHeight)return;
      // The viewer uses tighter padding on narrow screens and in comparison mode.
      const style=getComputedStyle(viewport);
      const width=frame.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
      const landscape=width*9/16+parseFloat(style.paddingTop)+parseFloat(style.paddingBottom);
      const available=frame.clientHeight-divider.offsetHeight;
      setSize({available,fit:Math.min(Math.ceil(landscape),Math.round(available*.54))});
    };
    const observer=new ResizeObserver(measure);
    observer.observe(frame);
    observer.observe(divider);
    measure();
    return ()=>observer.disconnect();
  },[open,storageKey]);

  const maxSlide=available-minHandout;
  const constrain=(px:number)=>Math.max(minSlide,Math.min(maxSlide,px));
  const height=constrain(preview??(ratio===undefined?fit:Math.round(available*ratio)));
  const percent=(px:number)=>Math.round(100*px/available);
  function save(px?:number){
    const next=px===undefined?undefined:constrain(px)/available;
    setRatio(next);
    if(!storageKey)return;
    try{
      if(next===undefined)localStorage.removeItem(storageKey);
      else localStorage.setItem(storageKey,String(next));
    }catch{/* Keep the current adjustment in memory. */}
  }
  return <div className={'cr-slide-split'+(open?' has-handout':'')} ref={root}
    style={open?{'--slide-height':height+'px'} as React.CSSProperties:undefined}>
    {slide}
    {open&&<>
      <div ref={grip} className="cr-slide-grip" role="separator" tabIndex={0} aria-orientation="horizontal"
        aria-label="调整原文与讲解高度" aria-valuenow={percent(height)}
        aria-valuemin={percent(minSlide)} aria-valuemax={percent(maxSlide)}
        title="拖动或按上下键调整高度，双击或按回车复原"
        onDoubleClick={()=>save()}
        onKeyDown={e=>{
          const step=Math.round(available*(e.shiftKey ? .01 : .05));
          switch(e.key){
            case 'ArrowUp':save(height-step);break;
            case 'ArrowDown':save(height+step);break;
            case 'Home':save(minSlide);break;
            case 'End':save(maxSlide);break;
            case 'Enter':save();break;
            default:return;
          }
          e.preventDefault();e.stopPropagation();
        }}
        onPointerDown={e=>{
          if(e.button!==0||!e.isPrimary)return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current={y:e.clientY,height};
        }}
        onPointerMove={e=>{
          const start=drag.current;
          if(!start||!e.currentTarget.hasPointerCapture(e.pointerId))return;
          start.next=constrain(start.height+e.clientY-start.y);
          setPreview(start.next);
        }}
        onLostPointerCapture={()=>{
          if(drag.current?.next!==undefined)save(drag.current.next);
          drag.current=undefined;setPreview(undefined);
        }}/>
      <div className="cr-slide-below">{below}</div>
    </>}
  </div>;
}
