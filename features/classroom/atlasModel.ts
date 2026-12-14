import type {Block,Room} from './lesson';
import {pinnedPractice} from './notebook';
import {lectureLabel} from './citations';
import {mastery} from './studyTools';

export const lenses={map:'自由布局',lecture:'按讲义',concept:'按知识点',experiment:'按实验',confusion:'易混淆点',mastery:'掌握程度'};
export type Lens=keyof typeof lenses;
type Point={x:number;y:number};
export type Positions=Record<string,Point>;
export type Link={source:string;target:string;label:string};
export type Stroke={points:number[];color:string;anchor?:string;lens?:Lens};
export type AtlasState={
  lens?:Lens;selected?:string[];hidden?:string[];folded?:string[];
  groups?:string[][];links?:Link[];notes?:Record<string,string>;strokes?:Stroke[];
  spots?:Partial<Record<Lens,Positions>>;viewport?:Point&{zoom:number};
  exercise?:'recall'|'reconnect';masked?:string[];revision?:number;
};

export function atlasPatch(r:Room,p:Partial<AtlasState>):Room{
  return {...r,atlas:{...r.atlas,...p}};
}
export const heading=(b:Block)=>b.title||b.text.slice(0,60)||'板书';
const unique=(ids:string[])=>Array.from(new Set(ids));
const omit=(all:string[]|undefined,ids:string[])=>(all??[]).filter(k=>!ids.includes(k));
export function members(s:AtlasState,ids:string[]){
  return unique(ids.flatMap(k=>s.groups?.find(g=>g.includes(k))??[k]));
}
export function connect(s:AtlasState,source:string,target:string,label='关联'){
  const links=s.links??[];
  if(source===target)return links;
  return [...links.filter(e=>e.source!==source||e.target!==target),{source,target,label:label.trim().slice(0,42)||'关联'}];
}

function hints(b:Block){
  return [heading(b),b.topic,b.text.slice(0,100),...b.rows.slice(0,5).map(row=>row[0])].filter(Boolean).join(' ');
}
function concept(b:Block){
  const name=heading(b).replace(/^(?:第\s*\d+\s*[页讲题]|lecture\s*\d+|Q\s*\d+)\s*[·.、:：]?\s*/i,'');
  return b.topic||name.split(/[，。？•·：:、|（(]/)[0].trim().slice(0,24)||'其他主题';
}
function experiment(b:Block){
  const text=hints(b);
  return b.experiment||text.match(/[A-Z][a-z]+(?:\s+et al\.?)?\s*[(（]?(?:19|20)\d\d[)）]?/)?.[0]||
    text.match(/[一-龥a-zA-Z]{2,12}(?:实验|范式|研究|任务|博弈)/)?.[0]||'背景与其他材料';
}
export function category(b:Block,lens:Lens):string{
  if(lens==='map')return b.topic||'';
  if(lens==='lecture'){
    const items=b.study?.type==='quiz'?b.study.questions:b.study?.items;
    const refs=unique([b.cite,...b.refs??[],...b.steps?.map(step=>step.cite)??[],...items?.map(item=>item.cite)??[]]
      .flatMap(c=>c?[lectureLabel(c.name)]:[]));
    return refs.length?refs.sort().join(' · '):'未标讲义';
  }
  if(lens==='concept')return concept(b);
  if(lens==='experiment')return experiment(b);
  const value=mastery(b);
  if(lens==='mastery')return value===undefined?'尚未自测':value<.5?'优先回顾':value<.85?'继续巩固':'已能回忆';
  if(lens==='confusion'){
    if(value!==undefined&&value<.85)return '需要再辨析';
    return b.kind==='table'||/区分|易混|区别|比较|辨析|对照|vs\b|混淆/i.test(hints(b))?'对比与易混点':'其他线索';
  }
  return b.topic||'';
}
const dx=520,dy=584;
const collides=(a:Point,b:Point)=>Math.abs(a.x-b.x)<dx-28&&Math.abs(a.y-b.y)<dy-24;
function available(spots:Positions,p:Point){
  const taken=Object.values(spots);
  let next=p;
  for(let j=1;taken.some(old=>collides(old,next));j++)next={x:p.x,y:p.y+j*dy};
  return next;
}

// Alternate reading orders are projections over the same blocks. Moving a
// block in one projection never destroys the hand-arranged desktop.
export function positions(r:Room,lens:Lens=r.atlas?.lens??'map'):Positions{
  const spots=r.atlas?.spots;
  const resolved:Positions={};
  const pivots=new Map<string,number>();
  const blocks=r.board;
  if(lens!=='map'){
    const keys=unique(blocks.map(b=>category(b,lens)));
    if(lens==='lecture')keys.sort((a,b)=>a.localeCompare(b,'zh',{numeric:true}));
    if(lens==='mastery'||lens==='confusion'){
      const rank=['优先回顾','需要再辨析','对比与易混点','继续巩固','尚未自测','已能回忆','其他线索'];
      keys.sort((a,b)=>rank.indexOf(a)-rank.indexOf(b));
    }
    keys.forEach((key,i)=>pivots.set(key,i));
  }
  for(const b of blocks){
    const pos=b.locked?spots?.map?.[b.id]??spots?.[lens]?.[b.id]:spots?.[lens]?.[b.id];
    if(pos)resolved[b.id]=pos;
  }
  const cols=Math.max(1,Math.ceil(Math.sqrt(blocks.length)));
  const width=Math.min(pivots.size,Math.max(3,cols));
  const rowHeights:number[]=[],counts=new Map<number,number>();
  for(const b of blocks){
    const lane=pivots.get(category(b,lens))??0;
    counts.set(lane,(counts.get(lane)??0)+1);
  }
  if(width)for(const [lane,n] of counts){
    const row=Math.floor(lane/width);
    rowHeights[row]=Math.max(rowHeights[row]??0,n);
  }
  const lanes=new Map<number,number>();
  blocks.forEach((b,i)=>{
    if(resolved[b.id])return;
    const lane=pivots.get(category(b,lens))??0;
    const row=lanes.get(lane)??0;
    lanes.set(lane,row+1);
    const point=lens==='map'?{x:(i%cols)*dx,y:Math.floor(i/cols)*dy}:{
      x:(lane%width)*dx,
      y:(row+rowHeights.slice(0,Math.floor(lane/width)).reduce((a,n)=>a+n+.2,0))*dy
    };
    resolved[b.id]=available(resolved,point);
  });
  return resolved;
}

export function atlasMove(r:Room,updates:Positions){
  const s=r.atlas??{},lens=s.lens??'map';
  const saved={...(lens==='map'?positions(r):s.spots?.[lens])};
  for(const b of r.board)if(!b.locked&&updates[b.id])saved[b.id]=updates[b.id];
  return atlasPatch(r,{spots:{...s.spots,[lens]:saved}});
}
export function atlasReveal(r:Room,id:string){
  if(!r.atlas)return r;
  return atlasPatch(r,{hidden:omit(r.atlas.hidden,[id]),folded:omit(r.atlas.folded,[id]),
    selected:[id],masked:omit(r.atlas.masked,[id])});
}
export function atlasAdded(r:Room,ids:string[],related:string[]=[],label='关联'):Room{
  const s=r.atlas??{},valid=new Set(r.board.map(b=>b.id));
  const added=unique(ids.filter(id=>valid.has(id)));
  if(!added.length)return r;
  const anchors=unique(related.filter(id=>valid.has(id)&&!added.includes(id)));
  const coords=positions({...r,board:r.board.filter(b=>!added.includes(b.id)||s.spots?.map?.[b.id])},'map');
  const links={links:s.links};
  for(const id of added){
    const block=r.board.find(b=>b.id===id)!;
    const peer=block.topic&&r.board.find(b=>b.topic===block.topic&&b.id!==id&&coords[b.id]);
    const near=anchors.length?anchors:peer?[peer.id]:[];
    const base=coords[near[0]];
    if(!coords[id]){
      const n=Object.keys(coords).length,columns=Math.max(2,Math.ceil(Math.sqrt(n+1)));
      coords[id]=available(coords,base?{x:base.x+dx,y:base.y}:{x:(n%columns)*dx,y:Math.floor(n/columns)*dy});
    }
    for(const k of near)links.links=connect(links,k,id,label);
  }
  return atlasPatch(r,{spots:{...s.spots,map:coords},...links,
    hidden:omit(s.hidden,added),folded:omit(s.folded,added),selected:added,exercise:undefined,masked:[]});
}

export function atlasCommand(room:Room,command:string,ids?:string[]):Room{
  const s=room.atlas??{};
  const r={...room,view:'atlas' as const,preferred:'atlas' as const};
  const all=r.board.map(b=>b.id),shown=omit(all,s.hidden??[]);
  const chosen=unique((ids??(s.selected?.length?s.selected:room.focus?[room.focus]:[])).filter(k=>all.includes(k)));
  const refresh={revision:(s.revision??0)+1,viewport:undefined};
  const visible=omit(chosen,s.hidden??[]);
  if(Object.hasOwn(lenses,command)){
    const map=s.spots?.map??positions(r,'map');
    return atlasPatch(r,{lens:command as Lens,spots:{...s.spots,map},...refresh});
  }
  switch(command){
    case 'left':case 'right':case 'above':case 'below':{
      const move=members(s,visible).filter(k=>all.includes(k)&&!r.board.find(b=>b.id===k)?.locked);
      if(!move.length)return r;
      const coords=positions(r);
      const others=shown.filter(k=>!move.includes(k)).map(k=>coords[k]);
      const left=Math.min(0,...others.map(p=>p.x)),top=Math.min(0,...others.map(p=>p.y));
      const right=Math.max(0,...others.map(p=>p.x)),bottom=Math.max(0,...others.map(p=>p.y));
      const next=Object.fromEntries(move.map((k,i)=>[k,command==='left'||command==='right'
        ?{x:command==='left'?left-dx:right+dx,y:top+i*dy}
        :{x:left+i*dx,y:command==='above'?top-dy:bottom+dy}]));
      return atlasPatch(atlasMove(r,next),{selected:move,...refresh});
    }
    case 'arrange':{
      const lens=s.lens??'map',old=positions(r);
      const pinned=Object.fromEntries(r.board.filter(b=>b.locked).map(b=>[b.id,old[b.id]]));
      const cleared=atlasPatch(r,{spots:{...s.spots,[lens]:pinned}});
      return atlasPatch(cleared,lens==='map'?{spots:{...s.spots,map:positions(cleared)},...refresh}:refresh);
    }
    case 'group':{
      const group=members(s,visible);
      if(group.length<2)return r;
      const grouped=atlasPatch(r,{groups:[...(s.groups??[]).filter(g=>!g.some(k=>group.includes(k))),group],selected:group});
      const coords=positions(grouped),anchor=group.find(k=>r.board.find(b=>b.id===k)?.locked)??group[0];
      const next=Object.fromEntries(Object.entries(coords).filter(([k])=>!group.includes(k)||k===anchor||r.board.find(b=>b.id===k)?.locked));
      let col=1;
      const cols=Math.ceil(Math.sqrt(group.length));
      for(const id of group){
        if(next[id])continue;
        next[id]=available(next,{x:coords[anchor].x+(col%cols)*dx,y:coords[anchor].y+Math.floor(col/cols)*dy});col++;
      }
      return atlasMove(grouped,Object.fromEntries(group.map(k=>[k,next[k]])));
    }
    case 'ungroup':return atlasPatch(r,{groups:s.groups?.filter(g=>!g.some(k=>chosen.includes(k)))});
    case 'link':{
      const chain={links:s.links};
      visible.slice(1).forEach((target,i)=>chain.links=connect(chain,visible[i],target));
      return atlasPatch(r,chain);
    }
    case 'hide':return atlasPatch(r,{hidden:unique([...s.hidden??[],...chosen]),selected:omit(s.selected,chosen)});
    case 'show':return atlasPatch(r,{hidden:ids?.length?omit(s.hidden,chosen):[],...refresh});
    case 'focus':return chosen.length?atlasPatch(r,{hidden:omit(all,chosen),folded:omit(s.folded,chosen),selected:chosen,...refresh}):r;
    case 'fold':return atlasPatch(r,{folded:unique([...s.folded??[],...chosen])});
    case 'expand':return atlasPatch(r,{folded:ids?.length?omit(s.folded,chosen):[]});
    case 'lock':case 'unlock':{
      const pos=positions(r),map=positions(r,'map');
      for(const id of chosen)if(command==='lock')map[id]=pos[id];
      return atlasPatch({...r,board:r.board.map(b=>chosen.includes(b.id)?{...b,locked:command==='lock'}:b)},
        {spots:{...s.spots,map}});
    }
    case 'delete':{
      const remove=chosen.filter(k=>!r.board.find(b=>b.id===k)?.locked&&!pinnedPractice(r,k));
      const clean=<T,>(record:Record<string,T>)=>Object.fromEntries(Object.entries(record).filter(([k])=>!remove.includes(k)));
      return atlasPatch({...r,board:r.board.filter(b=>!remove.includes(b.id)),focus:remove.includes(r.focus??'')?undefined:r.focus},{
        selected:omit(s.selected,remove),hidden:omit(s.hidden,remove),folded:omit(s.folded,remove),masked:omit(s.masked,remove),
        groups:s.groups?.map(g=>omit(g,remove)).filter(g=>g.length>1),notes:clean(s.notes??{}),
        spots:Object.fromEntries(Object.entries(s.spots??{}).map(([key,d])=>[key,clean(d)])),
        links:s.links?.filter(e=>!remove.includes(e.source)&&!remove.includes(e.target)),
        strokes:s.strokes?.filter(p=>!remove.includes(p.anchor??''))
      });
    }
    case 'recall':{
      const masked=ids?.length?visible:shown;
      return atlasPatch(r,{exercise:'recall',masked,folded:omit(s.folded,masked)});
    }
    case 'reconnect':return atlasPatch(r,{exercise:'reconnect',masked:[],...refresh});
    case 'finish':return atlasPatch(r,{exercise:undefined,masked:[]});
    default:return room;
  }
}
