import React,{useEffect,useLayoutEffect,useReducer,useRef,useState} from 'react';
import {ChevronLeft,ChevronRight,Eye,MessageCircleQuestion,Pause,Play,Repeat2,RotateCcw} from 'lucide-react';
import {SourceLink} from '../Sources';
import type {Cite} from '../lesson';
import {captionAt,demos,mountDemo} from './demos';
import {motionTime,playback,readingTime,start} from './playback';
import Scene from './Scene';
import type {AnimationClip,AnimationStep,DemoId} from './types';

type MountedDemo=ReturnType<typeof mountDemo>;
function Demo({id,index,t,manual,explore}:{
  id:DemoId;index:number;t:number;manual:boolean;explore:(step:AnimationStep)=>void;
}){
  const host=useRef<HTMLDivElement>(null);
  const ref=useRef<MountedDemo|null>(null);
  useLayoutEffect(()=>{
    const module=mountDemo(id,host.current!,explore);
    ref.current=module;
    return ()=>{module.destroy();ref.current=null};
  },[id,explore]);
  useLayoutEffect(()=>{
    if(!manual)ref.current?.draw(index,t);
  },[id,index,t,manual]);
  return <div ref={host} className="an-demo"/>;
}

export default function Player({clip,open,ask,rate,setRate}:{
  clip:AnimationClip;open:(c:Cite)=>void;ask:(message:string)=>void;
  rate:number;setRate:(n:number)=>void;
}){
  const [state,dispatch]=useReducer(playback,start);
  const [reduce,setReduce]=useState(()=>typeof matchMedia!=='undefined'&&matchMedia('(prefers-reduced-motion: reduce)').matches);
  const {index,playing,alternate,exploration,fraction}=state;
  const t=reduce?1:motionTime(fraction);
  const lesson=clip.kind==='demo'?demos[clip.id]:clip.lesson;
  const count=lesson.steps.length;
  const step=exploration??(clip.kind==='demo'?captionAt(clip.id,index,t):lesson.steps[index]);
  const text=alternate&&step.alternate?step.alternate:step;
  const cue=!exploration&&step.cue&&t>=step.cue[0]?step.cue[1]:step.look;
  const duration=clip.kind==='demo'&&clip.id==='psych'&&index===3?20500:readingTime(lesson.steps[index],alternate);
  const refs=clip.kind==='lesson'?clip.lesson.steps[index].refs:undefined;
  const explore=React.useCallback((part:AnimationStep)=>dispatch({type:'explore',step:part}),[]);
  useEffect(()=>{
    const pause=()=>{if(document.hidden)dispatch({type:'pause'})};
    const query=matchMedia('(prefers-reduced-motion: reduce)');
    const preference=()=>setReduce(query.matches);
    query.addEventListener('change',preference);
    document.addEventListener('visibilitychange',pause);
    return ()=>{
      query.removeEventListener('change',preference);
      document.removeEventListener('visibilitychange',pause);
    };
  },[]);
  useEffect(()=>{
    if(!playing)return;
    let frame=0,previous=performance.now();
    const draw=(now:number)=>{
      const elapsed=Math.min(100,Math.max(0,now-previous));
      previous=now;
      dispatch({type:'tick',count,amount:elapsed*rate/duration});
      frame=requestAnimationFrame(draw);
    };
    frame=requestAnimationFrame(draw);
    return ()=>cancelAnimationFrame(frame);
  },[playing,rate,count,duration,index]);
  const finished=index===count-1&&fraction>=1;
  const playText=playing?'暂停':exploration?'回到讲解':finished?'从头再看':index===0&&!fraction?'开始讲解':'继续讲解';
  return <div className="an-player">
    <div className="an-heading">
      <small>{clip.kind==='lesson'?clip.origin:'内置示范'}</small>
      <h2>{lesson.title}</h2>
    </div>
    <div className="an-cue"><Eye size={16}/><span><b>{step.name}</b>　{cue}</span></div>
    {clip.kind==='demo'
      ?<Demo id={clip.id} index={index} t={t} manual={!!exploration} explore={explore}/>
      :<Scene lesson={clip.lesson} index={index} t={t}/>}
    <div className="an-progress" role="group" aria-label="选择讲解步骤">
      <small>{exploration?'自由探索':(index+1)+' / '+count}</small>
      {lesson.steps.map((s,i)=><button type="button" key={i} title={s.name}
        aria-label={'第 '+(i+1)+' 步，'+s.name} aria-current={index===i?'step':undefined}
        onClick={()=>dispatch({type:'go',index:i})}>
        <span><i style={{transform:'scaleX('+(i<index?1:i===index?fraction:0)+')'}}/></span>
      </button>)}
    </div>
    <div className="an-controls">
      <div>
        <button type="button" className="cr-solid" onClick={()=>dispatch({type:'toggle',count})}>
          {playing?<Pause size={15}/>:finished?<RotateCcw size={15}/>:<Play size={15}/>} {playText}
        </button>
        <button type="button" aria-label="上一步" disabled={index===0} onClick={()=>dispatch({type:'go',index:index-1})}><ChevronLeft size={16}/><span>上一步</span></button>
        <button type="button" title="重看这一步，讲完暂停" aria-label="重看这一步" onClick={()=>dispatch({type:'go',index})}><RotateCcw size={15}/></button>
        <button type="button" aria-label="下一步" disabled={index===count-1} onClick={()=>dispatch({type:'go',index:index+1})}><span>下一步</span><ChevronRight size={16}/></button>
      </div>
      <div>
        {lesson.steps[index].alternate&&<button type="button" className="an-second" aria-pressed={alternate} title="放慢一点，换个角度讲这一步"
          onClick={()=>dispatch({type:'rephrase'})}><Repeat2 size={15}/>{alternate?'原来的讲法':'换个说法'}</button>}
        <select aria-label="讲解速度" value={rate} onChange={e=>setRate(Number(e.target.value))}>
          {[.5,.75,1,1.25,1.5].map(n=><option key={n} value={n}>{n}×</option>)}
        </select>
      </div>
    </div>
    <div className="an-caption" aria-live="polite" aria-atomic="true">
      <p><b>白话</b><span>{text.plain}</span></p>
      <p><b>讲解</b><span>{text.explain}</span></p>
    </div>
    <div className="an-foot">
      <SourceLink refs={refs} open={c=>{dispatch({type:'pause'});open(c)}}/>
      <button type="button" onClick={()=>{
        dispatch({type:'pause'});
        ask('关于「'+lesson.title+'」里的「'+step.name+'」，这段我还不太明白。请举个更简单的例子。\n\n'+text.explain);
      }}><MessageCircleQuestion size={15}/>追问这一步</button>
    </div>
  </div>;
}
