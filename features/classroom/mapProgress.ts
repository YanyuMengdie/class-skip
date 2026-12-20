import type {LearningNode,LearningPosition,LearningRoute,LearningSegment} from '../learningMap/model';
import {groupConcepts} from '../learningMap/segments';
import type {Material,Message,Page,Room} from './lesson';
import type {Direction} from './tutoring';
import {lectureLabel} from './citations';
import {conceptKey} from './roomMap';

export type TeachingMark={
  key:string; role:'main'|'detour'; nodeId?:string; follow?:boolean; bySegment?:boolean;
};
export type MapRequest={node:LearningNode; follow:boolean; segment?:{number:number; title:string; nodeIds:string[]}};

export function roomSegments(route:LearningRoute|undefined,saved:number|undefined,english:boolean,docs:Material[]){
  const max=Math.min(7,route?.nodes.filter(n=>!n.parentId).length??0);
  const preferred=typeof saved==='number'&&Number.isInteger(saved)?saved:5;
  const count=Math.min(max,Math.max(2,preferred));
  const selected=docs.filter(d=>d.enabled);
  const items=route&&max>1?groupConcepts(route,count,english).map(segment=>{
    const nodes=route.nodes.filter(n=>segment.nodeIds.includes(n.id));
    const main=nodes.filter(n=>!n.parentId);
    const sources=nodes.flatMap(n=>n.sources);
    const labels=selected.filter(d=>sources.some(s=>s.docId===d.id)).map(d=>lectureLabel(d.name));
    const pages=sources.flatMap(s=>s.page?[s.page]:[]);
    // Page numbers cannot be compared across different PDFs.
    let range=labels.length+' PDF'+(english&&labels.length>1?'s':'');
    if(selected.length===1&&pages.length){
      range='P'+[...new Set([Math.min(...pages),Math.max(...pages)])].join('–');
    }else if(labels.length&&labels.join('/').length<=7)range=labels.join('/');
    return {...segment,range,title:main.length===1&&main[0].question||segment.title};
  }):[];
  return {max,count,items};
}

// Persist the actual concept, never the bracket number. On resume we may be
// halfway through a different bracket after the learner changed the split.
export function segmentRequest(route:LearningRoute,segments:LearningSegment[],id:string,from?:string):MapRequest|undefined{
  const i=segments.findIndex(s=>s.id===id);
  if(i===-1)return;
  const segment=segments[i];
  const main=route.nodes.filter(n=>!n.parentId&&segment.nodeIds.includes(n.id));
  const start=from?main.findIndex(n=>n.id===from):0;
  if(!main[start])return;
  return {node:main[start],follow:true,
    segment:{number:i+1,title:segment.title,nodeIds:main.slice(start).map(n=>n.id)}};
}
const cited=(m:Message)=>m.refs?.length?m.refs:m.cite?[m.cite]:[];
const matches=(n:LearningNode,m:Message)=>n.sources.some(s=>cited(m).some(c=>c.doc===s.docId&&c.page===s.page));

// The client stores evidence on the actual teacher messages, never on the
// request. A stopped stream may have visible text, but no committed marks.
export function finishTeaching(room:Room,first:number,key:string,direction:Direction,target?:MapRequest):Room{
  if(!['guide','resume','answer'].includes(direction))return room;
  const route=room.learningMaps?.[key];
  const side=target?.follow===false||direction==='answer'&&(
    !!room.plan.length||room.messages.some(m=>m.teaching?.key===key&&m.teaching.role==='main')
  );
  const messages=room.messages.slice();
  for(let i=first;i<messages.length;i++){
    const m=messages[i];
    if(m.role!=='teacher'||m.report||m.revisit||!cited(m).length)continue;
    const block=m.block?room.board.find(b=>b.id===m.block):undefined;
    if(block?.study||block?.kind==='quiz')continue;
    const body=block&&!m.stepId?[block.text,...block.rows.flat()].join(' '):m.text;
    if(conceptKey(body).length<8)continue;
    const node=route?.nodes.find(n=>n.id===m.taughtNode&&matches(n,m));
    if(target?.segment&&(!node||!target.segment.nodeIds.includes(node.id)))continue;
    // An unverified or unknown id must not move the main marker. Before
    // a map exists we retain only a grounded topic for later matching.
    if(!node&&(!m.topic||route&&!side))continue;
    const role=side||node?.parentId?'detour':'main';
    messages[i]={...m,teaching:{key,role,nodeId:node?.id,follow:!!target?.follow&&role==='main',bySegment:!!target?.segment}};
  }
  return {...room,messages};
}

type Point={index:number; message:Message; node?:LearningNode};
function label(p:Point){
  const cite=cited(p.message)[0];
  return [p.message.topic||p.node?.title,cite&&lectureLabel(cite.name)+' · P'+cite.page].filter(Boolean).join(' · ');
}

export function lessonPosition(messages:Message[],key:string,route?:LearningRoute){
  const covered=new Set<string>(),lastByNode=new Map<string,number>();
  let main:Point|undefined,detour:Point|undefined;
  messages.forEach((message,index)=>{
    const mark=message.teaching;
    if(!mark||mark.key!==key)return;
    const node=route?.nodes.find(n=>mark.nodeId?n.id===mark.nodeId:
      conceptKey(n.title)===conceptKey(message.topic||'')&&matches(n,message));
    const point={message,index,node};
    if(node)lastByNode.set(node.id,index);
    if(mark.role==='detour'||node?.parentId){
      detour=point;
      if(node?.parentId)covered.add(node.id);
    }else{
      main=point;
      detour=undefined;
      if(node)covered.add(node.id);
    }
  });
  const position:LearningPosition={coveredIds:[...covered],mainId:main?.node?.id,mainLabel:main&&label(main),
    detourId:detour?.node?.id,detourLabel:detour&&label(detour)};
  const steps=route?.nodes.filter(n=>!n.parentId)??[];
  const next=steps[steps.findIndex(n=>n.id===position.mainId)+1];
  return {position,main,detour,next,lastByNode};
}

export function resumeMap(route:LearningRoute|undefined,segments:LearningSegment[],progress:ReturnType<typeof lessonPosition>,nextSegment=false):MapRequest|undefined{
  const {main,next}=progress;
  if(!route||!next||!main?.node)return;
  if(nextSegment){
    const index=segments.findIndex(s=>s.nodeIds.includes(main.node!.id));
    const group=index>=0&&segments[index+1];
    return group?segmentRequest(route,segments,group.id):undefined;
  }
  if(!main.message.teaching?.follow)return;
  const group=segments.find(s=>s.nodeIds.includes(next.id));
  return group&&main.message.teaching.bySegment
    ?segmentRequest(route,segments,group.id,next.id)
    :{node:next,follow:true};
}

// The model sees transient excerpt keys, never local document IDs. A targeted
// step may need a page that was outside normal retrieval's sampling budget.
export function teachingMap(route:LearningRoute,main:Point|undefined,target:MapRequest|undefined,
    books:{doc:Material;pages:string[]}[],pages:Record<string,Page>,detour:boolean){
  const requested=new Set(target?.segment?.nodeIds??(target?[target.node.id]:[]));
  let extra=20000;
  const nodes=route.nodes.flatMap(n=>{
    const keys=n.sources.flatMap(s=>{
      const i=books.findIndex(b=>b.doc.id===s.docId);
      if(i===-1||!s.page)return [];
      const source='D'+(i+1)+'P'+s.page;
      if(requested.has(n.id)&&s.quote&&!pages[source]?.text.includes(s.quote)){
        const {doc,pages:full}=books[i];
        const raw=full[s.page-1]?.replace(/\s+/g,' ').trim()||'';
        const at=raw.indexOf(s.quote);
        const text=at<0||extra<1100?s.quote:raw.slice(Math.max(0,at-300),at+800);
        // Several concepts can share one long page. Recovering one passage
        // must not displace another already selected for the same segment.
        if(extra>=text.length){
          extra-=text.length;
          const previous=pages[source]?.text;
          pages[source]={doc:doc.id,name:doc.name,page:s.page,text:previous?previous+'\n…\n'+text:text};
        }
      }
      return pages[source]?[source]:[];
    });
    return keys.length?[{id:n.id,title:n.title,pages:keys,parent:n.parentId,
      ...(requested.has(n.id)?{question:n.question,relation:n.relation}:{})}]:[];
  });
  return {question:route.question,nodes,detour,follow:target?.follow,segment:target?.segment,
    target:target&&!target.segment?{id:target.node.id,summary:target.node.summary,relation:target.node.relation}:undefined,
    lastMain:main&&{id:main.node?.id,topic:main.message.topic,explanation:main.message.text.slice(-650)}};
}
