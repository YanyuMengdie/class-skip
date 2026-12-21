import type { ChatMessage, SkimReadingRoute, SkimReadingRouteNode, SkimRecordCardState, SkimRecordDeck, SkimRecordDigest } from '@/types';
import { buildSkimRecordDeck, validateSkimReadingRoute } from '@/features/reader/skim/recordDeck';
import type { LearningNode, LearningRoute, LearningSegment } from './model';
import { readingMessageId } from './readerMap';
import { segmentTitle } from './segments';

type Interval = [number, number];
type PageScope = {pageStart: number; pageEnd: number};
type Digest = (messages:ChatMessage[])=>SkimRecordDigest;
const within = (page: number, range: PageScope) => page >= range.pageStart && page <= range.pageEnd;
const startOf = (node:LearningNode) => node.sources.find(s => s.page)?.page;
const byPage = (page: number, cards:SkimRecordCardState[]) => cards.find(card => within(page,card));
const atPage = (node:LearningNode, page:number) => node.sources.some(src => src.page && src.page <= page && page <= (src.end ?? src.page));

export function cardForConcept(deck:SkimRecordDeck,node:LearningNode, preferredPage?:number) {
  const cards=deck.orderedCardIds.map(id=>deck.cards[id]).filter(Boolean);
  const page = preferredPage && atPage(node,preferredPage) ? preferredPage : startOf(node);
  return page ? byPage(page,cards) : undefined;
}

// Compute cuts near the learner's preferred pace. Prefer a real change of topic
// to an arbitrary page, keep consecutive coverage, and reserve pages for the
// remaining groups. Even a one-page topic can have several independent nodes.
export function sectionRanges(map:LearningRoute,scope:PageScope,count:number):PageScope[] {
  const {pageStart:start,pageEnd:end}=scope;
  const total=end-start+1;
  if (!Number.isInteger(count)||count<1||count>total||!Number.isInteger(total)||start<1) return [];
  const anchors = [...new Set(map.nodes.filter(n=>!n.parentId).map(startOf)
    .filter((p):p is number => !!p && within(p,scope)))].sort((a,b)=>a-b);
  const ranges:PageScope[]=[];
  let pageStart=start;
  for(let i=1;i<count;i++){
    const ideal=start+Math.round(total*i/count);
    const limit=end-(count-i)+1;
    const candidates=anchors.filter(p=>p>pageStart&&p<=limit);
    // Avoid a bracket with no topics whenever this is possible.
    const balanced=anchors.length>=count?candidates.filter(p=>{
      const before=anchors.filter(x=>x<p).length;
      return before>=i && anchors.length-before>=count-i;
    }):candidates;
    const cut=balanced.reduce<number|undefined>((best,p)=>
      best==null||Math.abs(p-ideal)<Math.abs(best-ideal)?p:best,undefined);
    const next=cut??Math.min(limit,Math.max(pageStart+1,ideal));
    ranges.push({pageStart,pageEnd:next-1});
    pageStart=next;
  }
  ranges.push({pageStart,pageEnd:end});
  return ranges;
}

function topicsIn(map:LearningRoute,scope:PageScope) {
  const main=map.nodes.filter(n=>!n.parentId&&within(startOf(n)??0,scope));
  const ids=new Set(main.map(n=>n.id));
  return map.nodes.filter(n=>ids.has(n.parentId||n.id));
}

const displayRange=({pageStart:a,pageEnd:b}:PageScope,en:boolean) =>
  en ? a===b?'P'+a:'P'+a+'–'+b : (a===b?String(a):a+'–'+b)+' 页';

function validRanges(route:SkimReadingRoute,scope:PageScope){
  return validateSkimReadingRoute(route,scope.pageStart,scope.pageEnd).valid;
}

export function lectureSegments(route:SkimReadingRoute,scope:PageScope,en:boolean):LearningSegment[]{
  const map=route.conceptMap;
  if(!map)return [];
  const modules=validRanges(route,scope)?route.nodes:
    sectionRanges(map,scope,Math.min(scope.pageEnd-scope.pageStart+1,route.moduleCount||route.nodes.length||1));
  return modules.map((mod,i)=>{
    const bounds=mod as PageScope;
    const topics=topicsIn(map,bounds);
    return {
      id:'module-'+(i+1),
      pageStart:bounds.pageStart,
      title:('title' in mod && typeof mod.title==='string' && mod.title) ||
        segmentTitle(topics.filter(t=>!t.parentId),en) || (en?'Section ':'第 ')+(i+1)+(en?'':' 段'),
      range: displayRange(bounds,en),
      nodeIds:topics.map(t=>t.id),
    };
  });
}

function sectionNodes(map:LearningRoute,scope:PageScope,count:number,en:boolean,parts:number[]) {
  const make=(bounds:PageScope,index:number,kind:'part'|'module'):SkimReadingRouteNode=>{
    const topics=topicsIn(map,bounds);
    const main=topics.filter(n=>!n.parentId);
    const title=segmentTitle(main,en)||displayRange(bounds,en);
    return {
      ...bounds,id:'pages-'+kind+'-'+bounds.pageStart+'-'+bounds.pageEnd,index,kind,title,
      pageLabel:displayRange(bounds,en),
      summary:main[0]?.question||topics[0]?.summary||title,
    };
  };
  return sectionRanges(map,scope,count).map((bounds,i)=>{
    const mod=make(bounds,i+1,'module');
    const starts=[bounds.pageStart,...parts.filter(p=>p>bounds.pageStart&&p<=bounds.pageEnd)];
    if(starts.length>1)mod.children=starts.map((pageStart,j)=>make({
      pageStart,pageEnd:(starts[j+1]??bounds.pageEnd+1)-1
    },j+1,'part'));
    return mod;
  });
}

export function repartitionRoute(route:SkimReadingRoute,scope:PageScope,count:number,en:boolean) {
  if(!route.conceptMap||route.kind!=='lecture'||count>7||count<1||!Number.isInteger(count)||count>scope.pageEnd-scope.pageStart+1)return route;
  const originalSections=route.originalSections??route.nodes;
  const parts=route.skimPace==='part'?originalSections.flatMap(mod=>mod.children?.map(c=>c.pageStart!)??[])
    .filter(n=>Number.isInteger(n)).sort((a,b)=>a-b):[];
  const nodes=originalSections.length===count && validRanges({...route,nodes:originalSections},scope)
    ? originalSections : sectionNodes(route.conceptMap,scope,count,en,parts);
  return {...route, originalSections, nodes, moduleCount:count};
}

// Only store coverage intervals, not duplicates of the lecture chat or notes.
// Explicitly undoing completion also unmarks the interval inside a merged card.
export function completionRanges(deck:SkimRecordDeck, change?:{card:SkimRecordCardState;completed:boolean}):Interval[] {
  const spans:Interval[]=[...(deck.completedRanges??[])];
  for(const c of Object.values(deck.cards))if(c.status==='completed')spans.push([c.pageStart,c.pageEnd]);
  if(change?.completed)spans.push([change.card.pageStart,change.card.pageEnd]);
  const result:Interval[]=[];
  for(const [a,b] of spans.sort(([a],[b])=>a-b)){
    const prev=result.at(-1);
    if(prev&&prev[1]+1>=a)prev[1]=Math.max(prev[1],b);
    else result.push([a,b]);
  }
  if(!change||change.completed)return result;
  const {pageStart:x,pageEnd:y}=change.card;
  const rest:Interval[]=[];
  for(const [a,b] of result){
    if(a<x)rest.push([a,Math.min(b,x-1)]);
    if(b>y)rest.push([Math.max(y+1,a),b]);
  }
  return rest;
}

function lessonPage(message:ChatMessage) {
  if(message.skimMapTurn?.kind==='detour'||message.skimMapTurn===null||message.skimTermLesson||message.isQuiz||
      message.skimKnowledgeExtraction||message.skimKnowledgeExtractionFeedback)return;
  if(message.skimMapTurn?.page)return message.skimMapTurn.page;
  const state=message.skimExplanation;
  const original=state?.variants['normal-standard'];
  if(!state||!original)return;
  return state.spineItems.filter(item=>original.coveredSpineItemIds.includes(item.id)).at(-1)?.pageRefs[0];
}

// A user question precedes its answer. Move them as a unit. A detour stays
// attached to the main explanation even when it cites a different page.
function distribute(source:SkimRecordCardState,targets:SkimRecordCardState[]) {
  let anchor=source.pageStart;
  let buffer:ChatMessage[]=[];
  const flush=()=>{
    const dest=byPage(anchor,targets);
    if(!dest)throw new Error('No destination for reading transcript');
    for(const m of buffer)dest.messages.push({...m,skimSectionPage:anchor});
    buffer=[];
  };
  source.messages.forEach((m,i)=>{
    buffer.push(m.id?m:{...m,id:readingMessageId(m,i)});
    if(m.role!=='model')return;
    const page=m.skimSectionPage??lessonPage(m);
    if(page&&within(page,source))anchor=page;
    flush();
  });
  if(buffer.length)flush();
  return anchor;
}

export function regroupRecords(deck:SkimRecordDeck,route:SkimReadingRoute,digest:Digest):SkimRecordDeck {
  const next=buildSkimRecordDeck(route,route.skimPace??'module');
  const old=deck.orderedCardIds.map(id=>deck.cards[id]).filter(Boolean);
  const cards=next.orderedCardIds.map(id=>next.cards[id]);
  const done=completionRanges(deck);
  const active=deck.activeCardId&&deck.cards[deck.activeCardId];
  let focusPage=active?active.lastPage:undefined;
  // Keep each discussion intact. The active transcript stays at the end of a
  // merged section, including when the student has reopened an earlier lesson.
  const discussions=[...old].sort((a,b)=>Number(a===active)-Number(b===active)
    ||(a.messages.at(-1)?.timestamp??0)-(b.messages.at(-1)?.timestamp??0));
  for(const c of discussions){
    const latest=distribute(c,cards);
    if(c===active&&c.messages.length)focusPage=latest;
  }
  for(const c of cards){
    const overlap=old.filter(o=>o.pageStart<=c.pageEnd&&o.pageEnd>=c.pageStart);
    const previous=overlap.filter(o=>within(o.lastPage,c)).sort((a,b)=>Number(b===active)-Number(a===active)
      ||(b.lastOpenedAt||0)-(a.lastOpenedAt||0))[0];
    const complete=done.some(([a,b])=>a<=c.pageStart&&b>=c.pageEnd);
    const touched=c.messages.length>0 || overlap.some(o=>o.status!=='not_started' && within(o.lastPage,c))
      ||done.some(([a,b])=>a<=c.pageEnd&&b>=c.pageStart);
    c.status=complete?'completed':touched?'in_progress':'not_started';
    if(complete)c.completedAt=Math.max(...overlap.map(o=>o.completedAt??0))||undefined;
    c.lastPage=previous?.lastPage??c.messages.at(-1)?.skimSectionPage??c.pageStart;
    c.lastOpenedAt=previous?.lastOpenedAt;
    if(c.messages.length) {
      c.digest=digest(c.messages);
    }
  }
  const card=focusPage&&byPage(focusPage,cards)||cards[0];
  return {...next,createdAt:deck.createdAt,completedRanges:done,view:deck.view,
    activeCardId:active?card.id:null,selectedModuleIndex:active?card.moduleIndex:null};
}
