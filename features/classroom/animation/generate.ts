import {references} from '../citations';
import type {Page} from '../lesson';
import {generate} from '../transport';
import type {AnimatedLesson, SceneStep, SceneNode, SceneLink} from './types';

type Input = {pages:Record<string,Page>; notes?:string; topic:string; language:string};
type Data = Record<string,unknown>;
const icons:SceneNode['icon'][] = ['person','cell','molecule','brain','eye','heart','light','box','ball','book','chart','number','text'];
const tones:SceneNode['tone'][] = ['teal','amber','blue','rose','violet'];
const record = (v:unknown):v is Data => !!v && typeof v==='object' && !Array.isArray(v);
const text = (s:unknown,max:number) => typeof s==='string' && s.trim().length<=max ? s.trim() : '';
const clean = (s:string) => s.normalize('NFKC').toLowerCase().replace(/[\s\u00ad\u200b]+/gu,'');
const id = (v:unknown) => typeof v==='string' && /^[a-zA-Z0-9_-]{1,32}$/.test(v) && !Object.hasOwn(Object.prototype,v) ? v : '';
const label = (v:unknown,size:number) => {
  const value = text(v,size);
  return value.replace(/[^\x20-\x7e]/gu,'xx').length<=size ? value : '';
};

function node(raw:unknown):SceneNode|undefined {
  if(!record(raw))return;
  const key=id(raw.id), name=label(raw.label,24);
  const {x,y,focus}=raw, icon=raw.icon as SceneNode['icon'], tone=raw.tone as SceneNode['tone'];
  if(!key||!name||!icons.includes(icon)||!tones.includes(tone))return;
  if(typeof x!=='number'||typeof y!=='number'||!(x>=0&&x<=100&&y>=0&&y<=100))return;
  if(focus!==undefined&&typeof focus!=='boolean')return;
  return {id:key,label:name,icon,tone,x:Math.min(85,Math.max(15,x)),y:Math.min(83,Math.max(17,y)),focus:focus===true};
}

// Keep authored motion intact when possible. For a crowded shot use distinct
// slots, minimizing total displacement (at most 6! possible assignments).
function separate(nodes:SceneNode[]) {
  if(!nodes.some((a,i)=>nodes.slice(i+1).some(b=>Math.abs(a.x-b.x)<30&&Math.abs(a.y-b.y)<33)))return;
  const slots=[23,77].flatMap(y=>[15,50,85].map(x=>({x,y})));
  let best:number[]=[],cost=Infinity;
  function place(used:number[],distance:number) {
    if(distance>=cost)return;
    const target=nodes[used.length];
    if(!target){best=used;cost=distance;return;}
    slots.forEach(({x,y},i)=>{
      if(!used.includes(i))place([...used,i],distance+(x-target.x)**2+(y-target.y)**2);
    });
  }
  place([],0);
  nodes.forEach((n,i)=>Object.assign(n,slots[best[i]]));
}

function step(raw:unknown,pages:Input['pages'],notes?:string):SceneStep|undefined {
  if(!record(raw)||!record(raw.alternate))return;
  const name=text(raw.name,80),look=text(raw.look,220),cue=text(raw.cue,220);
  const explain=text(raw.explain,500),plain=text(raw.plain,500);
  const alternate={explain:text(raw.alternate.explain,500),plain:text(raw.alternate.plain,500)};
  if(!name||!look||!plain||!explain||!alternate.plain||!alternate.explain||
     clean(explain)===clean(plain)||clean(plain)===clean(alternate.plain)||clean(alternate.explain)===clean(alternate.plain))return;
  if(!Array.isArray(raw.nodes)||!raw.nodes.length||raw.nodes.length>6||!Array.isArray(raw.links)||raw.links.length>6)return;
  const nodes:SceneNode[]=[],links:SceneLink[]=[];
  const ids=new Set<string>();
  for(const value of raw.nodes){
    const n=node(value);
    if(!n||ids.has(n.id))return;
    ids.add(n.id);nodes.push(n);
  }
  for(const value of raw.links){
    if(!record(value))return;
    const from=id(value.from),to=id(value.to),caption=label(value.label,12);
    if(!ids.has(from)||!ids.has(to)||from===to||links.some(l=>l.from===from&&l.to===to))return;
    if(value.label!==undefined&&value.label!==''&&!caption)return;
    links.push({from,to,label:caption});
  }
  separate(nodes);
  const result:SceneStep={name,look,explain,plain,alternate,nodes,links};
  if(cue&&cue!==look)result.cue=[.56,cue];
  const source=text(raw.source,80),quote=text(raw.quote,300);
  if(Object.keys(pages).length){
    const [cite]=references({source,quote},pages);
    if(!cite)return;
    result.refs=[cite];
  }else if(notes!==undefined){
    if(source!=='NOTES'||clean(quote).length<4||!clean(notes).includes(clean(quote)))return;
  }else if(raw.source!==''||raw.quote!=='')return;
  return result;
}

function parse(raw:unknown,pages:Input['pages'],notes?:string):AnimatedLesson|undefined {
  if(!record(raw)||!Array.isArray(raw.steps)||raw.steps.length<3||raw.steps.length>6)return;
  const title=text(raw.title,150);
  if(!title)return;
  const steps:SceneStep[]=[];
  const poses=new Set<string>();
  for(const data of raw.steps){
    const shot=step(data,pages,notes);
    if(!shot)return;
    const before=steps.at(-1);
    if(before&&!shot.nodes.some(n=>before.nodes.some(prev=>prev.id===n.id)))return;
    poses.add(JSON.stringify([shot.nodes.map(n=>JSON.stringify(n)).sort(),shot.links.map(l=>JSON.stringify(l)).sort()]));
    steps.push(shot);
  }
  return poses.size>1 ? {title,steps} : undefined;
}

export async function generateAnimation(input:Input,signal:AbortSignal):Promise<AnimatedLesson> {
  signal.throwIfAborted();
  const {pages,language}=input;
  const topic=input.topic.trim().slice(0,500);
  const hasPages=Object.keys(pages).length>0;
  const notes=hasPages?undefined:input.notes?.slice(0,24000).trim();
  const excerpts=Object.fromEntries(Object.entries(pages).map(([key,page])=>[key,page.text]));
  if(notes!==undefined)excerpts.NOTES=notes;
  if(hasPages||notes!==undefined){
    if(!Object.values(excerpts).some(s=>s.trim()))throw Error('选中的资料没有可读取的文字，请换一段内容。');
  }else if(!topic)throw Error('写下想弄懂的概念，或选择一段资料。');

  for(const repair of [false,true]){
    const request=JSON.stringify({language,topic,excerpts,study:{task:'animation',repair}});
    const rows:unknown[]=[];
    for await(const row of generate(request,signal)){
      signal.throwIfAborted();
      rows.push(row);
      if(rows.length>1)break;
    }
    signal.throwIfAborted();
    if(!rows.length)break;
    const result=rows.length===1&&parse(rows[0],pages,notes);
    if(result)return result;
  }
  throw Error('还没生成可以连起来讲的动画。试试一个具体的过程，或选择有相关内容的讲义页。');
}
