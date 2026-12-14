import React, {memo, useId, useLayoutEffect, useMemo, useRef, useState} from 'react';
import type {AnimatedLesson, SceneLink, SceneNode, SceneStep} from './types';

type Props = {lesson:AnimatedLesson; index:number; t:number};
type Point = {x:number; y:number};
type Box = Point & {w:number; h:number};
type Figure = Box & {node:SceneNode; lines:string[]; widths:number[]; size:number; variant:number; offset:number};
type Edge = {link:SceneLink; a:Point; c:Point; b:Point; tag?:Box};
type Layout = {figures:Map<string,Figure>; edges:Map<string,Edge>};

const colors = {
  teal:   {ink:'#136458', mid:'#35a796', pale:'#b7ebdb'},
  amber:  {ink:'#924e15', mid:'#e49b32', pale:'#ffe3a5'},
  blue:   {ink:'#295e8c', mid:'#579fd6', pale:'#cae9fc'},
  rose:   {ink:'#964452', mid:'#dc7487', pale:'#ffd4d9'},
  violet: {ink:'#604688', mid:'#9c83ca', pale:'#e4dafa'},
};
const mix = (a:number,b:number,t:number)=>a+(b-a)*t;
const clamp = (n:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,n));
const ease = (n:number,a:number,b:number)=>{
  const x=clamp((n-a)/(b-a),0,1);
  return x*x*(3-2*x);
};
const point = (a:Point,b:Point,t:number)=>({x:mix(a.x,b.x,t),y:mix(a.y,b.y,t)});
const fmt = (a:Point)=>a.x+' '+a.y;
const onCurve = (a:Point,c:Point,b:Point,t:number)=>point(point(a,c,t),point(c,b,t),t);
const overlap = (a:Box,b:Box)=>Math.abs(a.x-b.x)<(a.w+b.w)/2+4&&Math.abs(a.y-b.y)<(a.h+b.h)/2+4;
const inside = ({x,y}:Point,b:Box)=>Math.abs(x-b.x)<b.w/2+3&&Math.abs(y-b.y)<b.h/2+3;

// Measure only when the lesson or container width changes, never mid-frame.
function metrics(){
  const ctx=typeof document==='object'?document.createElement('canvas').getContext('2d'):null;
  return (s:string,px:number)=>{
    if(!ctx)return Array.from(s).length*px;
    ctx.font='600 '+px+'px system-ui, sans-serif';
    return ctx.measureText(s).width;
  };
}
function wrap(text:string,width:number,measure:(s:string)=>number){
  if(measure(text)<=width)return [text];
  const words=Array.from(text);
  let cut=1,best=Infinity;
  for(let i=1;i<words.length;i++){
    const left=words.slice(0,i).join(''),right=words.slice(i).join('');
    const cost=Math.max(measure(left),measure(right))+(/[a-z0-9]$/i.test(left)&&/^[a-z0-9]/i.test(right)?15:0);
    if(cost<best){best=cost;cut=i}
  }
  return [words.slice(0,cut).join('').trim(),words.slice(cut).join('').trim()];
}

// Enter and leave illustrated objects at their silhouette, keeping arrows clear
// of the caption underneath. Horizontal arrows point at the picture itself.
function endpoint(fig:Figure,to:Point,side:boolean){
  const x=fig.x,y=fig.y+(side?fig.offset:0);
  const dx=to.x-x,dy=to.y-y;
  const round=side&&fig.node.icon!=='text';
  const w=(round?fig.size:fig.w)/2+5,h=(round?fig.size:fig.h)/2+5;
  const distance=round?Math.hypot(dx/w,dy/h):Math.max(Math.abs(dx)/w,Math.abs(dy)/h);
  return point({x,y},to,Math.min(.92,1/Math.max(.01,distance)));
}
function route(link:SceneLink,from:Figure,to:Figure,figs:Figure[],used:Box[],w:number,h:number,labelWidth:number){
  const side=Math.abs(from.y-to.y)<.43*Math.abs(from.x-to.x);
  const mid=point(from,to,.5);
  if(side)mid.y+=(from.offset+to.offset)/2;
  const angle=Math.atan2(to.y-from.y,to.x-from.x),nx=-Math.sin(angle),ny=Math.cos(angle);
  const others=figs.filter(f=>f!==from&&f!==to);
  let best:Edge|undefined,bestCost=Infinity;
  // Prefer a slight bend; route a longer connection around intervening objects.
  for(const offset of [-16,16,0,-75,75,-145,145,-225,225]){
    const c={x:mid.x+nx*offset,y:mid.y+ny*offset};
    const a=endpoint(from,c,side),b=endpoint(to,c,side);
    const path={link,a,c,b};
    let cost=Math.abs(offset||28)*.03;
    for(let j=1;j<=12;j++){
      const p=onCurve(a,c,b,j/13);
      if(p.x<6||p.x>w-6||p.y<6||p.y>h-6)cost+=90;
      if(others.some(f=>inside(p,f)))cost+=24;
      if(used.some(r=>inside(p,r)))cost+=5;
    }
    let tag:Box|undefined;
    if(link.label){
      let price=Infinity;
      for(const shift of [-14,14,-31,31,0,-49,49]){
        const p=onCurve(a,c,b,.5);
        const r={x:p.x+nx*shift,y:p.y+ny*shift,w:labelWidth,h:17};
        const collisions=used.filter(f=>overlap(f,r)).length+figs.filter(f=>{
          if(f.node.icon==='text')return overlap(f,r);
          const dx=Math.max(0,Math.abs(r.x-f.x)-r.w/2);
          const dy=Math.max(0,Math.abs(r.y-f.y-f.offset)-r.h/2);
          return Math.hypot(dx,dy)<f.size/2+1||overlap(r,{...f,y:f.y+f.size/2,h:f.h-f.size});
        }).length;
        const clipped=r.x<r.w/2+2||r.x>w-r.w/2-2||r.y<10||r.y>h-10;
        const penalty=(clipped?400:0)+collisions*28+Math.abs(shift||35)*.08;
        if(penalty<price){price=penalty;tag=r}
      }
      cost+=price;
    }
    if(cost<bestCost){bestCost=cost;best={...path,tag}}
  }
  if(best?.tag)used.push(best.tag);
  return best!;
}
function layout(step:SceneStep,w:number,h:number,font:number,actors:string[],measure:ReturnType<typeof metrics>):Layout{
  const figures=new Map<string,Figure>(),edges=new Map<string,Edge>(),used:Box[]=[];
  const size=Math.min(w*.177,h*.211,82);
  for(const node of step.nodes){
    const lines=wrap(node.label,w*.274,s=>measure(s,font));
    const widths=lines.map(s=>Math.min(w*.27-3,measure(s,font)));
    const caption=Math.max(...widths)+3;
    const text=node.icon==='text';
    const labelH=lines.length*(font+3);
    const height=text?labelH+14:size+labelH+4;
    const width=text?caption+6:Math.max(caption,size);
    const offset=text?0:-(labelH+4)/2;
    const x=clamp(w*node.x/100,width/2+3,w-width/2-3);
    const y=clamp(h*node.y/100,height/2+5,h-height/2-5);
    figures.set(node.id,{x,y,w:width,h:height,offset,size,lines,widths,node,variant:actors.indexOf(node.id)});
  }
  for(const link of step.links){
    const from=figures.get(link.from),to=figures.get(link.to);
    if(!from||!to||from===to)continue;
    const edge=route(link,from,to,[...figures.values()],used,w,h,Math.min(.27*w,measure(link.label||'',font-1)+4));
    edges.set(JSON.stringify([link.from,link.to]),edge);
  }
  return {figures,edges};
}

// Original teaching illustrations share a 100-unit coordinate space. Animation
// interpolates the scene geometry, leaving the detailed artwork itself stable.
const Artwork=memo(function Artwork({icon,tone,variant,prefix}:{icon:SceneNode['icon'];tone:SceneNode['tone'];variant:number;prefix:string}){
  const {mid,ink,pale}=colors[tone];
  const fill='url(#'+prefix+tone+')';
  const dark='#453934',white='#fffefa';
  switch(icon){
    case 'person':{
      const skin=['#ffd6b1','#f3bb8e','#ae7654'][variant%3]||'#ffd6b1';
      return <g strokeLinecap="round" strokeLinejoin="round">
        <ellipse cx="0" cy="44" rx="32" ry="4" fill={ink} opacity=".13"/>
        <path d="M-10 18l-1 22h-6M10 18l1 22h6" fill="none" stroke="#34485b" strokeWidth="9"/>
        {variant%2===0&&<path d="M-17-35Q-41-36-40 0Q-16-4-17-35" fill={dark}/>}
        <path d="M-16 4Q-27 8-27 22M16 4Q25 12 31 0" fill="none" stroke={ink} strokeWidth="10"/>
        <g fill={skin}><circle cx="-27" cy="23" r="5"/><circle cx="32" cy="-2" r="5"/></g>
        <path d="M-20 25L-18 6Q-16-1 0-1T18 6L20 25Q0 30-20 25" fill={fill} stroke={ink} strokeWidth="1.8"/>
        <path d="M-9 0Q0 18 9 0" fill={white}/>
        <ellipse cy="-21" rx="26" ry="24" fill={skin} stroke={dark} strokeWidth="1.5"/>
        <path d={variant%2===0?'M-25-13Q-38-42-6-46Q27-52 26-17Q12-19 1-35Q-5-25-18-26L-14-30Q-21-26-25-13':'M-25-15Q-38-24-27-34Q-30-47-14-43Q-5-55 6-46Q23-50 24-37Q36-32 25-15L17-30Q1-22-11-31L-16-25L-19-30Z'} fill={dark}/>
        <g fill={dark}><ellipse cx="-9" cy="-18" rx="2.4" ry="3.4"/><ellipse cx="9" cy="-18" rx="2.4" ry="3.4"/></g>
        <path d="M-4-10Q0-5 4-10" fill="none" stroke={dark} strokeWidth="2"/>
        <g fill="#d96862" opacity=".5"><ellipse cx="-16" cy="-12" rx="5" ry="2.4"/><ellipse cx="16" cy="-12" rx="5" ry="2.4"/></g>
      </g>
    }
    case 'cell':return <g stroke={ink} strokeLinejoin="round">
      <path d="M-39 12C-51-11-33-42-11-42C15-42 36-36 43-9S29 36 8 41Q-24 47-39 12Z" fill={fill} strokeWidth="2.8"/>
      <path d="M-34 10C-46-12-27-38-11-37C15-36 34-31 38-7S25 31 7 36Q-23 39-34 10Z" fill={pale} opacity=".7" strokeDasharray="3 3" strokeWidth="2"/>
      <circle cx="-6" cy="-5" r="17" fill={mid} strokeWidth="2"/>
      <circle cx="-8" cy="-6" r="7" fill={ink}/>
      <path d="M13-23Q36-5 14 15M8-20Q26-3 10 10" fill="none" strokeWidth="3" strokeLinecap="round"/>
      {[-1,1].map((i)=><g key={i} transform={i<0?'translate(-25 14) rotate(45)':'translate(13 24) rotate(-20)'}>
        <rect x="-10" y="-5" width="20" height="10" rx="5" stroke="#b26934" fill="#ffd097"/>
        <path d="M-8 2l3-5 3 6 3-6 3 6 3-5" stroke="#b26934" fill="none" strokeWidth="1.6"/>
      </g>)}
      <g fill={ink}><circle cx="-26" cy="-19" r="1.7"/><circle cx="-29" cy="-13" r="1.1"/><circle cx="-1" cy="24" r="2"/><circle cx="29" cy="-3" r="1.5"/></g>
    </g>;
    case 'brain':return <g fill={fill} stroke={ink} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round">
      <path d="M-5 11Q5 39 26 43L30 37Q14 25 15 13"/>
      <path d="M8 17C10 39 43 32 39 10"/>
      <path d="M-42 10Q-53 0-42-13Q-44-28-28-27Q-23-40-8-35Q5-45 15-35Q30-38 34-24Q48-22 44-6Q54 13 34 15Q23 22 10 13Q-5 30-22 17Q-37 22-42 10Z"/>
      <path d="M-42-13Q-23-16-25 0M-26-26Q-14-23-16-8M-7-34Q-7-21 5-20T13-8M15-35Q12-23 23-20T34-24M-42 9Q-29 4-22 16Q-21 5-4 3T14-1Q17-9 28-11M-5 3Q-4-11-10-13M11 13Q22 2 35 4M18 21Q26 25 35 19" fill="none"/>
    </g>;
    case 'eye':return <g>
      <path d="M-47 0Q0-59 47 0Q0 58-47 0Z" fill={white} stroke={ink} strokeWidth="3"/>
      <circle r="22" fill={fill} stroke={mid} strokeWidth="2"/>
      <circle r="13" fill="#223943"/><circle cx="-5" cy="-6" r="5" fill={white}/>
      <path d="M-32-24Q-1-49 31-24" fill="none" stroke={ink} strokeLinecap="round" strokeWidth="4"/>
    </g>;
    case 'molecule':return <g>
      <path d="M-31 22L0-4L28-31M0-4L31 19M0-4L-28-29" fill="none" stroke={ink} strokeWidth="6"/>
      {[[-31,22,13],[28,-31,11],[31,19,14],[-28,-29,9],[0,-4,19]].map(([x,y,r])=><g key={x} transform={'translate('+x+' '+y+')'}>
        <circle r={r} fill={fill} stroke={ink} strokeWidth="1.8"/>
        <circle cx={-r*.3} cy={-r*.38} r={r*.27} fill={white} opacity=".8"/>
      </g>)}
    </g>;
    case 'heart':return <g>
      <path d="M0-19C31-62 79-9 0 42C-79-9-31-62 0-19Z" fill={fill} stroke={ink} strokeWidth="3"/>
      <path d="M-39-1H-14L-7-12L2 16L10-8L15-1H37" fill="none" stroke={white} strokeWidth="4" strokeLinejoin="round"/>
    </g>;
    case 'light':return <g strokeLinejoin="round" strokeLinecap="round">
      <path d="M-12 23C-12 10-31 8-31-11A31 31 0 0 1 31-11C31 8 12 10 12 23Z" fill="#ffe592" stroke="#ab7031" strokeWidth="2.6"/>
      <path d="M-6 22L-13-8L0 3L13-8L6 22" fill="none" stroke="#c18427" strokeWidth="3"/>
      <path d="M-14 22H14V35L7 43H-7L-14 35Z" fill={fill} stroke={ink} strokeWidth="2"/>
      <path d="M-15 28H15M-15 34H15" stroke={ink} strokeWidth="3"/>
      <path d="M-22-13Q-20-28-6-32" stroke={white} strokeWidth="5" fill="none"/>
    </g>;
    case 'box':return <g fill={fill} stroke={ink} strokeWidth="2.5" strokeLinejoin="round">
      <path d="M-41-19L-21-34H43V18L24 35H-41Z"/>
      <path d="M24-18L43-34V18L24 35Z" fill={mid}/>
      <path d="M-45-19L-23-36H46V-21L25-5H-45Z" fill={pale}/>
      <path d="M-45-19H25L46-36M25-19V-5" fill="none"/>
      <rect x="-22" y="-11" width="24" height="13" rx="3" fill={white}/>
    </g>;
    case 'ball':return <g>
      <ellipse cy="41" rx="32" ry="5" fill={ink} opacity=".17"/>
      <circle r="38" fill={fill} stroke={ink} strokeWidth="2.6"/>
      <path d="M-37 5Q-3 12 24-29M-17-35Q18-10 7 37" fill="none" stroke={ink} opacity=".7" strokeWidth="2.5"/>
      <ellipse cx="-16" cy="-20" rx="11" ry="5" transform="rotate(-43 -16 -20)" fill={white}/>
    </g>;
    case 'book':return <g stroke={ink} strokeWidth="2.4" strokeLinejoin="round">
      <path d="M-46-16H46V36Q0 30-46 36Z" fill={fill}/>
      <path d="M-40-28Q-20-33 0-20Q18-34 40-28V23Q18 20 0 31Q-18 20-40 23Z" fill={white}/>
      <path d="M0-20V31" stroke={mid}/>
      {[-13,-2,9].map(y=><path key={y} d="M-32 0Q-19-2-9 4M9 4Q17-1 32 0" transform={'translate(0 '+y+')'} stroke={mid} fill="none" strokeLinecap="round"/>)}
    </g>;
    case 'chart':return <g>
      <path d="M-42-39V38H44" stroke={ink} strokeWidth="3.5" fill="none" strokeLinecap="round"/>
      {[-22,2,26].map((x,i)=><rect key={x} fill={fill} stroke={ink} strokeWidth="1.6" x={x-8} y={8-i*19} width="16" height={26+i*19} rx="3"/>)}
    </g>;
    case 'number':return <g fill="none" strokeLinecap="round">
      <path d="M-45 10H45M34 0L45 10L34 20" stroke={ink} strokeWidth="3.2"/>
      <path d="M-33 2V17M-18 4V15M-3 2V17M12 4V15M27 2V17" stroke={ink} strokeWidth="2.3"/>
      <path d="M-3-13V-1" stroke={mid} strokeWidth="3"/>
      <circle cx="-3" cy="-15" r="10" fill={fill} stroke={ink} strokeWidth="2"/>
    </g>;
    default:return null;
  }
});

type Timing = {t:number; first:boolean; order:number; prefix:string; font:number};
type Motion = {from:Point;to:Point;position:Point};
function travel(previous:Figure|undefined,current:Figure|undefined,t:number,w:number,h:number):Motion{
  const from=previous??current!,to=current??previous!,u=ease(t,.08,.62);
  const p=point(from,to,u),distance=Math.hypot(from.x-to.x,from.y-to.y);
  // Objects exchanging places take opposite arcs, staying within the viewport.
  const sweep=Math.min(38,distance*.17)*4*u*(1-u)/Math.max(1,distance);
  const padX=mix(from.w,to.w,u)/2+2,padY=mix(from.h,to.h,u)/2+4;
  p.x=clamp(p.x-(to.y-from.y)*sweep,padX,w-padX);
  p.y=clamp(p.y+(to.x-from.x)*sweep,padY,h-padY);
  return {from,to,position:p};
}
function Arrow({before,after,t,first,order,prefix,font,motion}:Timing & {before?:Edge; after?:Edge; motion:Map<string,Motion>}){
  const start=before??after!,end=after??before!;
  const move=ease(t,.08,.62),progress=ease(t,.22+order*.18,.72+order*.19);
  const shift=(id:string)=>{
    const {from,to,position}=motion.get(id)!;
    const base=before&&after?point(from,to,move):after?to:from;
    return {x:position.x-base.x,y:position.y-base.y};
  };
  const attach=(u:Point,v:Point,offset:Point)=>{
    const p=point(u,v,move);
    return {x:p.x+offset.x,y:p.y+offset.y};
  };
  const left=shift(start.link.from),right=shift(start.link.to),center=point(left,right,.5);
  const a=attach(start.a,end.a,left),c=attach(start.c,end.c,center),b=attach(start.b,end.b,right);
  const d='M'+fmt(a)+'Q'+fmt(c)+' '+fmt(b);
  const trace=before?1:progress;
  const active=onCurve(a,c,b,progress);
  const tag=start.tag&&end.tag?attach(start.tag,end.tag,center):end.tag||start.tag;
  const same=before&&after&&before.link.label===after.link.label;
  const text=move<.5?start:end;
  const labelAlpha=same||!after?1:before?Math.abs(move*2-1):progress;
  const fade=after?1:1-ease(t,0,.2);
  if(!fade)return null;
  return <g opacity={fade}>
    <path d={d} fill="none" stroke="#9dbcb2" opacity={first?.51:.22*progress} strokeWidth="1.5" strokeDasharray="3 5"/>
    {trace>0&&<path d={d} fill="none" stroke="#477e70" strokeWidth="2" strokeLinecap="round"
      pathLength="1" strokeDasharray={trace+' 2'} markerEnd={trace>.97?'url(#'+prefix+'arrow)':undefined}/>}
    {progress>0&&progress<1&&<g transform={'translate('+fmt(active)+')'} opacity={Math.min(1,8*(1-progress),8*progress)}>
      <circle r="8" fill="#eda842" opacity=".28"/><circle r="3.5" fill="#d38b23" stroke="white"/>
    </g>}
    {labelAlpha>0&&tag&&text.link.label&&<text x={tag.x} y={tag.y} textAnchor="middle" dominantBaseline="central" fontSize={font-1}
      textLength={Math.max(1,text.tag!.w-4)} lengthAdjust="spacingAndGlyphs"
      paintOrder="stroke" stroke="#fffefa" strokeWidth="5" strokeLinejoin="round" fill="#355d52" opacity={labelAlpha}>{text.link.label}</text>}
  </g>;
}

function Subject({before,after,t,first,order,prefix,font,position}:Timing & {before?:Figure; after?:Figure; position:Point}){
  const a=before??after!,b=after??before!,u=ease(t,.08,.62);
  const enter=first||before?1:ease(t,.04+order*.17,.34+order*.17);
  const alpha=after?enter:1-ease(t,0,.22);
  if(!alpha)return null;
  const fig=u<.5?a:b;
  const {node,size,variant,lines}=fig;
  const {pale,mid,ink}=colors[node.tone];
  const focus=mix(first?0:Number(!!a.node.focus),Number(!!b.node.focus),ease(t,.13,.63));
  const spotlight=node.focus?Math.sin(Math.PI*ease(t,.2,.94)):0;
  const offset=mix(a.offset,b.offset,u),textOnly=node.icon==='text';
  const change=a.node.label!==b.node.label||a.node.icon!==b.node.icon||a.node.tone!==b.node.tone;
  const replace=change?Math.min(1,Math.abs(2*u-1)*3):1;
  const zoom=.8+alpha*.2+.05*spotlight;
  const labelY=textOnly?0:size/2+2;
  return <g transform={'translate('+fmt(position)+') scale('+zoom+')'} opacity={alpha}>
    <g transform={'translate(0 '+offset+')'}>
      {!textOnly&&<>
        <circle r={size*(.55+.045*spotlight)} fill={pale} opacity={.25+.55*focus}/>
        <circle r={size*.56} pathLength="1" stroke={mid} strokeWidth={2.1} fill="none"
          strokeLinecap="round" strokeDasharray={focus+' 2'} opacity={focus*.85} transform="rotate(-80)"/>
        <g transform={'scale('+size/100+')'} opacity={a.node.icon===b.node.icon?1:replace}>
          <Artwork icon={node.icon} tone={node.tone} variant={variant} prefix={prefix}/>
        </g>
      </>}
    </g>
    <g transform={'translate(0 '+labelY+')'} opacity={replace}>
      {textOnly&&<path d={'M'+(-fig.w/2)+' -1L'+(fig.w/2)+' -4'} stroke={pale} opacity={.65+.25*focus} strokeWidth={fig.h-9}/>}
      {lines.map((line,i)=><text key={i} x={0} y={(i-(lines.length-1)/2)*(font+3)} fontSize={font}
        textAnchor="middle" dominantBaseline="central" fontWeight="600" strokeLinejoin="round" paintOrder="stroke"
        textLength={fig.widths[i]} lengthAdjust="spacingAndGlyphs"
        stroke={textOnly?'none':'#fffefa'} strokeWidth="4" fill={node.focus?ink:'#223e37'}>{line}</text>)}
      {focus>0&&<path d={'M'+(-fig.w*.47)+' 1Q0 -2 '+(fig.w*.47)+' 0'} transform={'translate(0 '+(lines.length*(font+3)/2+1)+')'}
        pathLength="1" fill="none" stroke={mid} strokeWidth="2.3" strokeLinecap="round" opacity={focus} strokeDasharray={focus+' 2'}/>}
    </g>
  </g>;
}

export default function Scene({lesson,index,t}:Props){
  const ref=useRef<SVGSVGElement>(null);
  const prefix='scene'+useId().replace(/[^\w-]/g,'');
  const [w,setW]=useState(620);
  useLayoutEffect(()=>{
    const svg=ref.current!;
    if(!svg)return;
    const resize=()=>{if(svg.clientWidth)setW(svg.clientWidth)};
    resize();
    if(typeof ResizeObserver==='undefined')return;
    const observer=new ResizeObserver(resize);observer.observe(svg);
    return ()=>observer.disconnect();
  },[]);
  const {h,font,layouts}=useMemo(()=>{
    const dense=lesson.steps.some(step=>step.nodes.some(a=>step.nodes.some(b=>a!==b&&Math.abs(a.x-b.x)<29&&Math.abs(a.y-b.y)<50)));
    const h=clamp(Math.round(.25*w+228)+(dense?48:0),dense?356:308,424);
    const font=clamp(Math.round(w/23),13,16);
    const actors=[...new Set(lesson.steps.flatMap(s=>s.nodes.filter(n=>n.icon==='person').map(n=>n.id)))];
    const measure=metrics();
    return {h,font,layouts:lesson.steps.map(s=>layout(s,w,h,font,actors,measure))};
  },[lesson,w]);
  const previous=layouts[index-1],current=layouts[index];
  if(!current)return null;
  const nodes=[...new Set([...current.figures.keys(),...previous?.figures.keys()??[]])];
  const edges=[...new Set([...current.edges.keys(),...previous?.edges.keys()??[]])];
  const common={t:clamp(t,0,1),first:!previous,prefix,font};
  const motion=new Map(nodes.map(key=>[key,travel(previous?.figures.get(key),current.figures.get(key),common.t,w,h)]));
  const step=lesson.steps[index];
  const describe=(id:string)=>current.figures.get(id)?.node.label;
  const rel=step.links.map(l=>[describe(l.from),l.label||'→',describe(l.to)].join(' '));
  const summary=[step.name,step.nodes.map(n=>n.label).join('、'),...rel].join('。');
  return <svg ref={ref} viewBox={'0 0 '+w+' '+h} height={h} style={{width:'100%',display:'block',background:'#fffefa'}} role="img" aria-label={summary}>
    <defs>
      {Object.entries(colors).map(([tone,c])=><linearGradient key={tone} id={prefix+tone} x1="0" y1="0" x2=".65" y2="1">
        <stop stopColor={c.pale}/><stop offset=".85" stopColor={c.mid}/>
      </linearGradient>)}
      <pattern id={prefix+'dots'} width="18" height="18" patternUnits="userSpaceOnUse"><circle cx="9" cy="9" r=".95" fill="#e3eae2"/></pattern>
      <marker id={prefix+'arrow'} markerUnits="userSpaceOnUse" markerWidth="11" markerHeight="10" refX="8" refY="5" orient="auto">
        <path d="M1 1L9 5L1 9L3 5Z" fill="#477e70"/>
      </marker>
    </defs>
    <rect width="100%" height="100%" fill={'url(#'+prefix+'dots)'}/>
    {edges.map((key,i)=><Arrow key={'edge'+key} {...common} motion={motion} order={i/edges.length} before={previous?.edges.get(key)} after={current.edges.get(key)}/>)}
    {nodes.map((key,i)=><Subject key={'node'+key} {...common} position={motion.get(key)!.position} order={i/nodes.length} before={previous?.figures.get(key)} after={current.figures.get(key)}/>)}
  </svg>;
}
