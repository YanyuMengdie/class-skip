import { describe, expect, it } from 'vitest';
import type { ChatMessage, SkimReadingRoute, SkimRecordDeck } from '@/types';
import { buildSkimRecordDeck, validateSkimReadingRoute } from '@/features/reader/skim/recordDeck';
import { cardForConcept, completionRanges, lectureSegments, regroupRecords, repartitionRoute, sectionRanges } from './lectureSections';
import { readingMapContext, readingTrace, readerRoute } from './readerMap';
import type { LearningRoute } from './model';

const bounds={pageStart:25,pageEnd:76};
const map:LearningRoute={
  question:'如何衡量酶的催化能力？',
  nodes:[25,29,32,37,42,48,48,50,53,59,69,73].map((page,i)=>({
    id:'c'+i, title:['活性位点','酶特异性','底物结合','初速度','米氏方程','双倒数图','测量误差','催化常数','催化机制','酶抑制','别构调节','协同效应'][i],
    question:'如何理解这一步？',summary:'概念解释',relation:i===6?'限制':'推导',
    ...(i===6?{parentId:'c5'}:{}),sources:[{page,label:'P'+page}],
  })),
};
const route:SkimReadingRoute={
  id:'enzymes',kind:'lecture',version:1,title:'酶动力学',generatedAt:1,moduleCount:5,skimPace:'module',
  conceptMap:map,nodes:[25,37,53,59,69].map((pageStart,i)=>({
    id:'m'+i,kind:'module',index:i+1,title:'原分段 '+i,pageStart,pageEnd:[36,52,58,68,76][i],
  })),
};
const digest=(rows:ChatMessage[])=>({updatedAt:rows.length,clarified:[],unresolved:[]});
const cards=(deck:SkimRecordDeck)=>deck.orderedCardIds.map(id=>deck.cards[id]);
const dialogue:ChatMessage[]=[
  {id:'m',timestamp:1,role:'model',text:'催化常数',skimMapTurn:{kind:'main',topic:'催化常数',page:50,nodeId:'m1'}},
  {id:'u',timestamp:2,role:'user',text:'第 48 页的双倒数图怎么理解？'},
  {id:'q',timestamp:3,role:'model',text:'双倒数图',skimMapTurn:{kind:'detour',topic:'双倒数图',page:48,nodeId:'c5'}},
];

describe('independent reading sections',()=>{
  it('keeps the same graph for every pace and recovers the original five sections and ids',()=>{
    let next=route;
    for(const n of [2,3,4,6,7,5]){
      next=repartitionRoute(next,bounds,n,false);
      expect(next.conceptMap).toBe(map);
      expect(next.nodes).toHaveLength(n);
      expect(validateSkimReadingRoute(next,25,76).errors).toEqual([]);
      const segments=lectureSegments(next,bounds,false);
      expect(segments.map(s=>s.nodeIds.length)).not.toContain(0);
      expect(segments.flatMap(s=>s.nodeIds)).toEqual(map.nodes.map(n=>n.id));
      expect(segments.find(s=>s.nodeIds.includes('c5'))?.nodeIds).toContain('c6');
      expect(readerRoute(next,null,'zh-CN','').nodes.map(n=>n.id)).toEqual(map.nodes.map(n=>n.id));
    }
    expect(next.nodes).toBe(route.nodes);
    expect(route.originalSections).toBeUndefined();
    expect(repartitionRoute(next,bounds,8,false)).toBe(next);
    expect(sectionRanges(map,{pageStart:25,pageEnd:25},2)).toEqual([]);
    expect(sectionRanges(map,{pageStart:25,pageEnd:25},1)).toEqual([{pageStart:25,pageEnd:25}]);
  });

  it('uses the same repaired ranges in the continuous tutor and on the map for old outlines without pages',()=>{
    const legacy={...route,nodes:route.nodes.map(n=>({...n,pageStart:undefined,pageEnd:undefined}))};
    const fixed=repartitionRoute(legacy,bounds,5,false);
    expect(validateSkimReadingRoute(fixed,25,76).valid).toBe(true);
    const context=readingMapContext(map,readingTrace(map,dialogue),'resume',null,fixed.nodes);
    const data=JSON.parse(context.text.split('\n')[1]);
    expect(data.groups.map((g:{from:number;to:number})=>g.from+'–'+g.to+' 页')).toEqual(lectureSegments(fixed,bounds,false).map(s=>s.range));
    expect(data.main.id).toBe('c7');
    expect(data.aside.id).toBe('c5');
  });

  it('keeps a main explanation together with its questions across a new cut, a reload and a round trip',()=>{
    let deck=buildSkimRecordDeck(route,'module');
    const current=cards(deck)[1];
    current.lastPage=48;
    current.messages=dialogue;
    current.status='in_progress';
    deck.activeCardId=current.id;
    deck.view='reader';
    const untouched=JSON.stringify(deck);
    const cut=repartitionRoute(route,bounds,2,false);
    expect(cut.nodes[1].pageStart).toBe(50);
    const split=regroupRecords(deck,cut,digest);
    expect(JSON.stringify(deck)).toBe(untouched);
    expect(cardForConcept(split,map.nodes[5])?.pageEnd).toBe(49);
    expect(split.cards[split.activeCardId!].pageStart).toBe(50);
    for(const count of [2,7,3,5]){
      deck=JSON.parse(JSON.stringify(regroupRecords(deck,repartitionRoute(cut,bounds,count,false),digest)));
      expect(cards(deck).flatMap(c=>c.messages.map(m=>m.id))).toEqual(['m','u','q']);
      expect(deck.cards[deck.activeCardId!].digest?.updatedAt).toBe(3);
      const result=readingTrace(map,[],deck);
      expect(result.position).toMatchObject({mainId:'c7',detourId:'c5',coveredIds:['c7']});
      expect(result.main?.messageId).toBe('m');
      expect(result.detour?.messageId).toBe('q');
    }
    expect(deck.activeCardId).toBe(current.id);
  });

  it('resumes an older active discussion when merging it with a later one',()=>{
    const deck=buildSkimRecordDeck(route,'module');
    const current=cards(deck)[1];
    current.messages=dialogue;
    deck.activeCardId=current.id;
    cards(deck)[2].messages=[{role:'model',text:'催化机制',timestamp:100,id:'other',
      skimMapTurn:{kind:'main',page:53,topic:'催化机制',nodeId:'c8'}}];
    const merged=regroupRecords(deck,repartitionRoute(route,bounds,2,false),digest);
    expect(merged.cards[merged.activeCardId!].messages.map(m=>m.id)).toEqual(['other','m','u','q']);
    expect(readingTrace(map,[],merged).position).toMatchObject({mainId:'c7',detourId:'c5'});
  });

  it('keeps partial completion on merge, and explicit unmarking only clears the selected pages',()=>{
    const deck=buildSkimRecordDeck(route,'module');
    cards(deck)[1].status='completed';
    cards(deck)[2].status='completed';
    const merged=regroupRecords(deck,repartitionRoute(route,bounds,2,false),digest);
    expect(completionRanges(merged)).toEqual([[37,58]]);
    expect(cards(merged).every(c=>c.status!=='completed')).toBe(true);
    const restored=regroupRecords(merged,route,digest);
    expect(cards(restored).filter(c=>c.status==='completed').map(c=>c.moduleIndex)).toEqual([2,3]);
    expect(completionRanges(restored,{card:cards(restored)[1],completed:false})).toEqual([[53,58]]);
    expect(completionRanges(merged)).toEqual([[37,58]]);
  });

  it('keeps original part boundaries, preserving ids when switching back',()=>{
    const part:SkimReadingRoute={...route,skimPace:'part',nodes:route.nodes.map((n,i)=>i!==1?n:{...n,children:[
      {id:'part1',index:1,kind:'part',title:'第一节',pageStart:37,pageEnd:47},
      {id:'part2',index:2,kind:'part',title:'第二节',pageStart:48,pageEnd:52},
    ]})};
    const deck=buildSkimRecordDeck(part,'part');
    cards(deck)[2].messages=dialogue;
    const cut=repartitionRoute(part,bounds,2,true);
    const next=regroupRecords(deck,cut,digest);
    expect(cards(next).some(c=>c.pageStart===48)).toBe(true);
    const restored=regroupRecords(next,repartitionRoute(cut,bounds,5,true),digest);
    expect(restored.orderedCardIds).toEqual(deck.orderedCardIds);
    expect(cards(restored)[2].messages.map(m=>m.id)).toEqual(['m','u','q']);
  });

  it('uses the taught concept instead of covering every node on that page',()=>{
    const result=(nodeId:string,topic:string)=>readingTrace(map,[
      {...dialogue[0],skimMapTurn:{kind:'main',page:48,topic,nodeId}},
    ]).position;
    expect(result('c5','看图').coveredIds).toEqual(['c5']);
    expect(result('m1','测量误差如何影响结果').mainId).toBe('c6');
    expect(result('m1','看图').mainId).toBeUndefined();
  });
});
