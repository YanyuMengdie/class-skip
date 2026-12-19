import type {Action, Block, Cite, Room} from './lesson';

export type InkStep={id:string; text:string; rows:string[][]; cite?:Cite; refs?:Cite[]};
const verbs=new Set(['write','arrow','circle','underline','highlight','point','erase','stroke']);
const colors=new Set(['ink','green','red','blue','gold']);
const key=(s:string)=>s?.trim().slice(0,36);
const coord=(s:string)=>Number.isFinite(Number.parseFloat(s))?String(Math.min(100,Math.max(0,Number.parseFloat(s)))):'50';
export function inkRows(rows:string[][]){
  const result:string[][]=[];
  for(const [op,a,b,c,d,e] of rows.slice(0,8)){
    if(!verbs.has(op)||!key(a))continue;
    if(op==='write'){
      if(b)result.push([op,key(a),Array.from(b).slice(0,42).join(''),coord(c),coord(d),colors.has(e)?e:'ink']);
    }else if(op==='stroke'){
      const pts=a.match(/-?\d+(?:\.\d+)?/g)?.slice(0,48).map(coord);
      if(pts&&pts.length>=4&&pts.length%2===0)result.push([op,pts.join(' '),colors.has(b)?b:'blue']);
    }else if(op==='arrow'){
      if(key(b)&&key(a)!==key(b))result.push([op,key(a),key(b),colors.has(c)?c:'green']);
    }else result.push([op,key(a),colors.has(b)?b:'red']);
  }
  return result;
}
export function inkDuration(rows:string[][]){
  return Math.min(6500,Math.max(2250,rows.length*720+600));
}

// Validate references against the actual sheet, including prior turns. Every accepted
// step keeps its own caption and source so seeking never depends on later messages.
export function appendInk(r:Room,a:Action,id:string):Room{
  const sheet=r.board.find(b=>b.id===(a.target||r.focus)&&b.kind==='ink'&&!b.locked);
  const steps=sheet?.steps??[];
  const live=new Set<string>();
  function accept([op,k,to]:string[]){
    if(op==='write')live.add(k);
    if(op==='erase')return live.delete(k);
    return op==='stroke'||(live.has(k)&&(op!=='arrow'||live.has(to)));
  }
  for(const step of steps)step.rows.forEach(accept);
  const rows=a.rows.filter(accept);
  if(!rows.length)return a.text?{...r,messages:[...r.messages,{role:'teacher',text:a.text,cite:a.cite,refs:a.refs,taughtNode:a.taughtNode,topic:a.title}]}:r;
  const block:Block={...a,id:sheet?.id??id,title:sheet?.title||a.title||'课堂板书',
    x:sheet?.x??(r.board.length%2)*425,y:sheet?.y??Math.floor(r.board.length/2)*630,
    steps:[...steps,{id,text:a.text,rows,cite:a.cite,refs:a.refs}],rows,text:''};
  return {...r,view:r.preferred==='auto'?'ink':r.preferred,focus:block.id,
    board:sheet?r.board.map(b=>b===sheet?block:b):[...r.board,block],
    messages:[...r.messages,{role:'teacher',text:a.text||block.title,block:block.id,stepId:id,cite:a.cite,refs:a.refs,taughtNode:a.taughtNode,topic:block.title}]};
}

export function inkContext(block:Block){
  const labels=new Map<string,string[]>(),connections:string[][]=[];
  for(const s of block.steps??[])for(const row of s.rows){
    if(row[0]==='write')labels.set(row[1],row);
    else if(row[0]==='erase')labels.delete(row[1]);
    else if(row[0]==='arrow')connections.push(row);
  }
  return {labels:[...labels.values()].slice(-30),arrows:connections.filter(r=>labels.has(r[1])&&labels.has(r[2])).slice(-18)};
}

// Geometry in a logical 720 × 460 coordinate system. Keep the AI's chosen layout
// where possible, nudging overlapping phrases into the nearest available space.
export type Label={x:number;y:number;rx:number;ry:number;lines:string[];font:number};
const units=(s:string)=>Array.from(s).reduce((n,c)=>n+(/[\x00-\xff]/.test(c)?0.57:1),0);
const bound=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
export function place(row:string[],others:Label[]):Label{
  const text=row[2],font=units(text)>10?22:28;
  const lines:string[]=[];
  let line='';
  for(const c of text){
    if(units(line+c)>(font===22?12:10)){lines.push(line);line='';}
    line+=c;
  }
  if(line)lines.push(line);
  const rx=Math.max(...lines.map(units))*font/2+10,ry=lines.length*font*.61+4;
  const cx=bound(+row[3]*7.2,rx+17,703-rx),cy=bound(+row[4]*4.6,ry+13,447-ry);
  let best={x:cx,y:cy},score=Infinity;
  function tryPoint(x:number,y:number){
    const overlap=others.reduce((n,b)=>n+Math.max(0,b.rx+rx+26-Math.abs(x-b.x))*Math.max(0,b.ry+ry+28-Math.abs(y-b.y)),0);
    const cost=overlap*100+Math.hypot(x-cx,y-cy);
    if(cost<score){score=cost;best={x,y};}
  }
  tryPoint(cx,cy);
  if(score>0)for(let y=ry+13;y<=447-ry;y+=12)for(let x=rx+17;x<=703-rx;x+=14)tryPoint(x,y);
  return {...best,rx,ry,font,lines};
}

export function connector(a:Label,b:Label,obstacles:Label[]){
  const dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy)||1;
  const edge=(l:Label)=>Math.min((l.rx+10)/Math.abs(dx||.001),(l.ry+10)/Math.abs(dy||.001),.44);
  const x=a.x+dx*edge(a),y=a.y+dy*edge(a),endX=b.x-dx*edge(b),endY=b.y-dy*edge(b);
  let cx=0,cy=0,best=Infinity;
  for(const bend of [9,-9,82,-82,155,-155,230,-230]){
    const u=(x+endX)/2-dy*bend/length,v=(y+endY)/2+dx*bend/length;
    let cost=Math.abs(bend);
    for(let i=1;i<20;i++){
      const t=i/20,s=1-t,px=s*s*x+2*s*t*u+t*t*endX,py=s*s*y+2*s*t*v+t*t*endY;
      if(px<6||px>714||py<6||py>454||obstacles.some(l=>l!==a&&l!==b&&Math.abs(l.x-px)<l.rx+4&&Math.abs(l.y-py)<l.ry+4))cost+=500;
    }
    if(cost<best){best=cost;cx=u;cy=v;}
  }
  const angle=Math.atan2(endY-cy,endX-cx);
  const wing=(offset:number)=>[endX-13*Math.cos(angle+offset),endY-13*Math.sin(angle+offset)].join(' ');
  return 'M'+x+' '+y+' Q'+cx+' '+cy+' '+endX+' '+endY+' L'+wing(.5)+' M'+endX+' '+endY+' L'+wing(-.5);
}
