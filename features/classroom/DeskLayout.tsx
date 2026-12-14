import React,{useRef,useState} from 'react';
import {Columns2,Columns3,MessagesSquare,PanelLeftOpen} from 'lucide-react';
import {layouts,panes,proportions,type Layout,type Pane} from './lectureDesk';

const icons={three:Columns3,old:MessagesSquare,study:Columns2,read:PanelLeftOpen,talk:MessagesSquare};
export function LayoutPicker({mode,hasDocs,choose,single}:{mode:Layout;hasDocs:boolean;choose:(m:Layout)=>void;single?:boolean}){
  if(!hasDocs)return null;
  return <nav className="cr-layouts" aria-label="课堂布局">
    {(['three','read','study','old'] as const).map(m=>{
      const Icon=icons[m];
      return <button key={m} aria-pressed={!single&&mode===m} onClick={()=>choose(m)}><Icon size={15}/>{layouts[m]}</button>;
    })}
  </nav>;
}

type Props={
  mode:Layout; single?:Pane; sizes?:number[]; save:(widths:number[])=>void;
  reader:React.ReactNode;talk:React.ReactNode;board:React.ReactNode;
};
export function DeskLayout({mode,single,sizes,save,...sections}:Props){
  const keys=single?[single]:panes[mode];
  const root=useRef<HTMLDivElement>(null);
  const drag=useRef<{x:number;widths:number[];next?:number[]}|undefined>(undefined);
  const [preview,setPreview]=useState<number[]>();
  const widths=single?[100]:preview?.length===keys.length?preview:sizes??proportions[mode];
  function resize(i:number,values:number[],delta:number){
    const area=(root.current?.clientWidth||1)-8*(values.length-1);
    const min=Math.min(100/values.length-1,30000/Math.max(area,1));
    const width=Math.max(min,Math.min(values[i]+values[i+1]-min,values[i]+100*delta/area));
    const next=[...values];next[i]=width;next[i+1]=values[i]+values[i+1]-width;
    return next;
  }
  return <div className="cr-work" ref={root}>
    {keys.map((key,i)=><React.Fragment key={key}>
      <section className={'cr-'+key} style={{flex:widths[i]+' 1 0%'}}>{sections[key]}</section>
      {i<keys.length-1&&<div className="cr-seam" role="separator" aria-label="拖动调整分栏宽度" tabIndex={0} aria-orientation="vertical"
        aria-valuenow={Math.round(widths[i])} title="拖动调整宽度，双击复原"
        onKeyDown={e=>{
          if(!['ArrowLeft','ArrowRight','Home'].includes(e.key))return;
          e.preventDefault();save(e.key==='Home'?proportions[mode]:resize(i,widths,e.key==='ArrowLeft'?-25:25));
        }}
        onDoubleClick={()=>save(proportions[mode])}
        onPointerDown={e=>{if(e.button===0){e.currentTarget.setPointerCapture(e.pointerId);drag.current={x:e.clientX,widths};}}}
        onPointerMove={e=>{
          if(!drag.current||!e.currentTarget.hasPointerCapture(e.pointerId))return;
          const start=drag.current;start.next=resize(i,start.widths,e.clientX-start.x);setPreview(start.next);
        }}
        onLostPointerCapture={()=>{if(drag.current?.next)save(drag.current.next);setPreview(undefined);drag.current=undefined;}}/>}
    </React.Fragment>)}
  </div>;
}
