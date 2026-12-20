import {appendInk, inkContext, inkRows, type InkStep} from './ink';
import {references, type Reference} from './citations';
import type {Desk, ReadingContext} from './lectureDesk';
import type {AtlasState} from './atlasModel';
import type {QuizPack} from './quizStudioModel';
import type {Deck} from './flashDeckModel';
import type {TurnIntent} from './turnIntent';
import type {Guidance,reviewContext} from './tutoring';
import type {LearningRoute} from '../learningMap/model';
import type {TeachingMark} from './mapProgress';
export type View = 'page' | 'canvas' | 'ink' | 'atlas';
export type Material = {id:string; name:string; count:number; enabled:boolean; sessionId?:string};
export type Book = {pages:string[]; file:File};
export type Page = {doc:string; page:number; text:string; name:string};
export type Cite = {doc:string; name:string; page:number; quote:string; note?:{entryId?:string;index?:number}};
export type Visual = 'flow'|'map'|'table'|'bars'|'note'|'quiz'|'ink';
export type Action = {
  kind:Visual|'say'|'plan'|'focus'; title:string; text:string; rows:string[][];
  view:View; target:string; cite?:Cite; refs?:Reference[];
  topic?:string; experiment?:string; related?:string[]; taughtNode?:string;
};
export type Block = Action & {id:string; x:number; y:number; answer?:number; locked?:boolean; steps?:InkStep[];
  study?:QuizPack|Deck; originals?:string[]};
export type Message = {role:'user'|'teacher'|'system'; text:string; cite?:Cite; refs?:Reference[]; block?:string; stepId?:string;
  topic?:string; at?:number; report?:boolean; revisit?:boolean; taughtNode?:string; teaching?:TeachingMark};
export type Room = {
  learningMaps?:Record<string,LearningRoute>;
  learningSegmentCounts?:Record<string,number>;
  readerHash?:string;
  guidance?:Guidance;
  notebook?:import('./notebook').Notebook;
  atlas?:AtlasState;
  desk?:Desk;
  id:string; name:string; updated:number; docs:Material[]; messages:Message[]; board:Block[];
  plan:string[]; step:number; preferred:View|'auto'; view:View; focus?:string; draft:string;
};
export const uid = () => crypto.randomUUID();
export const emptyRoom = ():Room => ({
  id:uid(), name:'', updated:Date.now(), docs:[], messages:[], board:[], plan:[], step:0,
  preferred:'auto', view:'page', draft:''
});

const terms = (s:string) => [...new Set(s.toLowerCase().match(/[a-z0-9]{3,}|[\p{Script=Han}]{2}/gu) ?? [])];

// Keep a share of the budget for every PDF, including when the query is broad.
export function excerpts(books:{doc:Material; pages:string[]}[], query:string, limit=92000) {
  const result:Record<string,Page> = {};
  const words = terms(query).slice(-80);
  const wanted = [...query.matchAll(/(?:第\s*|page\s*|p\.?\s*)(\d+)\s*页?/gi)].map(m=>+m[1]);
  books.forEach(({doc,pages},i) => {
    let budget = Math.floor(limit/books.length);
    const ranked = pages.map((raw,index)=>{
      const text = raw.replace(/\s+/g,' ').trim(), lower=text.toLowerCase();
      const score = words.reduce((n,w)=>n+Number(lower.includes(w)),0)+(wanted.includes(index+1)?1000:0);
      return {text,index,score};
    }).filter(p=>p.text);
    // On long decks sample across the whole lecture rather than just the first slides.
    const stride = Math.max(1,Math.ceil(ranked.length/12));
    const sample = new Set(ranked.filter((_,j)=>j%stride===0));
    ranked.sort((a,b)=>b.score-a.score || Number(sample.has(b))-Number(sample.has(a)) || a.index-b.index);
    for (const {text,index} of ranked) {
      if(budget<140) break;
      const size=Math.min(budget,books.length>4?1100:2600);
      const lower=text.toLowerCase();
      const hit=text.length>size?words.slice().reverse().find(w=>lower.includes(w)):undefined;
      const start=hit?Math.max(0,Math.min(text.length-size,lower.indexOf(hit)-Math.floor(size/3))):0;
      const excerpt=text.slice(start,start+size);
      result['D'+(i+1)+'P'+(index+1)]={doc:doc.id, name:doc.name, page:index+1, text:excerpt};
      budget-=excerpt.length+65;
    }
  });
  return result;
}

export function parseAction(raw:unknown, pages:Record<string,Page>):Action | undefined {
  if (!raw || typeof raw!=='object') return;
  const a=raw as Record<string,unknown>;
  const clip=(v:unknown,n=2000)=>typeof v==='string'?v.trim().slice(0,n):'';
  const kind=clip(a.kind) as Action['kind'], title=clip(a.title,240), text=clip(a.text);
  const rows:string[][]=Array.isArray(a.rows)?a.rows.slice(0,12).filter(Array.isArray).map(r=>r.slice(0,6).map(v=>clip(v,500))):[];
  const refs=references(raw,pages);
  const base={title,text,rows,view:a.view==='canvas'?'canvas' as const:'page' as const,target:clip(a.target,64),cite:refs[0],refs,taughtNode:clip(a.taughtNode,32)||undefined,
    topic:clip(a.topic,80)||undefined,experiment:clip(a.experiment,100)||undefined,
    related:Array.isArray(a.related)?a.related.slice(0,15).map(s=>clip(s,64)).filter(Boolean):undefined};
  switch (kind) {
    case 'ink': {
      const commands=inkRows(rows);
      if(!commands.length)return text?{...base,kind:'say'}:undefined;
      return {...base,kind,view:'ink',rows:commands};
    }
    case 'focus': if (!base.target) return; break;
    case 'say': case 'note': if (!text) return; break;
    case 'plan': if (!rows.length || rows.some(r=>!r[0])) return; break;
    case 'table': if(rows.length<2 || rows[0].length<2 || rows.some(r=>r.length!==rows[0].length)) return; break;
    case 'quiz':
      if(!title || rows.length<2 || rows.length>6 || rows.filter(r=>r[1]==='yes').length!==1 ||
        rows.some(r=>!r[0] || !['yes','no'].includes(r[1]))) return;
      break;
    case 'bars': if(!rows.length || rows.some(r=>!r[0]||!r[1]||!Number.isFinite(+r[1])||+r[1]<0)) return; break;
    case 'flow': case 'map': if(!rows.length || rows.some(r=>!r[0])) return; break;
    default: return;
  }
  return {...base,kind};
}

// Each array element is committed once, only after its closing brace, even inside split SSE chunks.
export function actionDecoder() {
  let depth=0, quoted=false, escape=false, part='', bytes=0;
  return (delta:string) => {
    const actions:unknown[]=[];
    bytes+=delta.length;
    if(bytes>180000) throw Error('这轮回答太长，请拆开提问。');
    for(const c of delta) {
      if(!depth && c!=='{') continue;
      part+=c;
      if(escape) { escape=false; continue; }
      if(quoted && c==='\\') {escape=true;continue;}
      if(c==='"') quoted=!quoted;
      if(quoted) continue;
      if(c==='{') depth++;
      if(c==='}' && --depth===0) { actions.push(JSON.parse(part));part=''; }
    }
    return actions;
  };
}

export function applyAction(r:Room,a:Action,id:string,at?:number,report=false):Room {
  if(a.kind==='ink')return appendInk(r,a,id);
  if(a.kind==='plan') return {...r,plan:a.rows.map(row=>row[0]),step:Math.max(0,Math.min(a.rows.length-1,(Number.parseInt(a.text)||1)-1))};
  if(a.kind==='say') return {...r,messages:[...r.messages,{role:'teacher',text:a.text,cite:a.cite,refs:a.refs,topic:a.topic,at,report,taughtNode:a.taughtNode}]};
  const target=r.board.find(b=>b.id===a.target);
  if(a.kind==='focus') return target?{...r,focus:target.id}:r;
  const old=target?.locked||target?.kind==='ink'||target?.study||target?.kind==='quiz'?undefined:target;
  const block:Block={...a,originals:old?.originals,id:old?.id??id,x:old?.x??(r.board.length%2)*425,
    y:old?.y??Math.floor(r.board.length/2)*630};
  return {...r,view:r.preferred==='auto'?a.view:r.preferred,focus:block.id,
    board:old?r.board.map(b=>b.id===old.id?block:b):[...r.board,block],
    messages:[...r.messages,{role:'teacher',text:a.title||a.text.slice(0,50),block:block.id,taughtNode:a.taughtNode,refs:a.refs,topic:a.topic||a.title}]};
}

export function prompt(r:Room, request:string, pages:Record<string,Page>,language:string,context?:ReadingContext,intent?:TurnIntent,tutor?:ReturnType<typeof reviewContext>) {
  // Keep page IDs stable for the duration of a response. Do not send file URLs or hidden documents.
  return JSON.stringify({
    language,request,layout:r.preferred,outline:r.plan,step:r.step+1,focus:r.focus,...context,intent,tutor,
    history:r.messages.slice(-16).map(m=>[m.role,m.text.slice(0,650)]),
    board:[...r.board.filter(b=>b.id!==r.focus).slice(r.preferred==='atlas'?-26:-9),...r.board.filter(b=>b.id===r.focus)].map(b=>({
      id:b.id,locked:!!b.locked||!!b.study,title:b.title,kind:b.study?.type??b.kind,topic:b.topic,experiment:b.experiment,
      selected:r.atlas?.selected?.includes(b.id),hidden:r.atlas?.hidden?.includes(b.id),
      content:b.study?.type==='quiz'?b.study.questions.map(q=>q.question).join(' | ').slice(0,900)
        :b.study?.type==='flashcard'?b.study.items.map(c=>c.front).join(' | ').slice(0,900)
        :b.kind==='ink'?inkContext(b):JSON.stringify([b.text,b.rows]).slice(0,1400),answer:b.answer===undefined?null:b.rows[b.answer]?.[0]
    })),
    documents:r.docs.filter(d=>d.enabled).map((d,i)=>['D'+(i+1),d.name,d.count]),
    excerpts:Object.fromEntries(Object.entries(pages).map(([key,p])=>[key,p.text]))
  });
}
