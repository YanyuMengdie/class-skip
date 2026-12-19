import type {LearningNode,LearningPosition,LearningRoute} from '../learningMap/model';
import type {Material,Message,Page,Room} from './lesson';
import type {Direction} from './tutoring';
import {lectureLabel} from './citations';
import {conceptKey} from './roomMap';

export type TeachingMark={
  key:string; role:'main'|'detour'; nodeId?:string; follow?:boolean;
};
export type MapRequest={node:LearningNode; follow:boolean};
const cited=(m:Message)=>m.refs?.length?m.refs:m.cite?[m.cite]:[];
const matches=(n:LearningNode,m:Message)=>n.sources.some(s=>cited(m).some(c=>c.doc===s.docId&&c.page===s.page));

// The client stores evidence on the actual teacher messages, never on the
// request. A stopped stream may have visible text, but no committed marks.
export function finishTeaching(room:Room,first:number,key:string,direction:Direction,follow=false,aside=false):Room{
  if(!['guide','resume','answer'].includes(direction))return room;
  const route=room.learningMaps?.[key];
  const side=aside||direction==='answer'&&(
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
    // An unverified or unknown id must not move the main marker. Before
    // a map exists we retain only a grounded topic for later matching.
    if(!node&&(!m.topic||route&&!side))continue;
    const role=side||node?.parentId?'detour':'main';
    messages[i]={...m,teaching:{key,role,nodeId:node?.id,follow:follow&&role==='main'}};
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
  return {position,main,next,lastByNode};
}

// The model sees transient excerpt keys, never local document IDs. A targeted
// step may need a page that was outside normal retrieval's sampling budget.
export function teachingMap(route:LearningRoute,main:Point|undefined,target:MapRequest|undefined,
    books:{doc:Material;pages:string[]}[],pages:Record<string,Page>,detour:boolean){
  const nodes=route.nodes.flatMap(n=>{
    const keys=n.sources.flatMap(s=>{
      const i=books.findIndex(b=>b.doc.id===s.docId);
      if(i===-1||!s.page)return [];
      const source='D'+(i+1)+'P'+s.page;
      if(target?.node.id===n.id&&s.quote&&!pages[source]?.text.includes(s.quote)){
        const {doc,pages:full}=books[i];
        const raw=full[s.page-1]?.replace(/\s+/g,' ').trim()||'';
        const at=raw.indexOf(s.quote);
        const text=at<0?s.quote:raw.slice(Math.max(0,at-300),at+800);
        pages[source]={doc:doc.id,name:doc.name,page:s.page,text};
      }
      return pages[source]?[source]:[];
    });
    return keys.length?[{id:n.id,title:n.title,pages:keys,parent:n.parentId}]:[];
  });
  return {question:route.question,nodes,detour,follow:target?.follow,
    target:target&&{id:target.node.id,summary:target.node.summary,relation:target.node.relation},
    lastMain:main&&{id:main.node?.id,topic:main.message.topic,explanation:main.message.text.slice(-650)}};
}
