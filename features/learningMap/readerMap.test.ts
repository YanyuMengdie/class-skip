import { describe,expect,it } from 'vitest';
import type { ChatMessage, SkimReadingRoute } from '@/types';
import type { SkimExplanationTurnDraft } from '@/features/reader/skim/skimExplanation';
import { createSkimExplanationState } from '@/features/reader/skim/skimExplanation';
import { buildSkimRecordDeck } from '@/features/reader/skim/recordDeck';
import { mapTurn, readerIntent, readingMapContext, readerRoute, readingTrace, recordForNode } from './readerMap';

const outline: SkimReadingRoute = {
  kind:'lecture', id:'a',version:1,generatedAt:0,title:'Lecture',mapQuestion:'速度怎么测？',
  nodes: [
    {id:'a',index:1,kind:'module',title:'速度',mapTitle:'反应有多快',pageStart:1,pageEnd:4,children:[
      {id:'a1',kind:'part',index:1,title:'现象',pageStart:1,pageEnd:2},
      {id:'a2',kind:'part',index:2,title:'初速度',pageStart:3,pageEnd:4},
    ]},
    {id:'b',index:2,kind:'module',title:'测量',relation:'通过数据验证',pageStart:5,pageEnd:7},
    {id:'c',index:3,kind:'module',title:'例子',mapParentIndex:2,pageStart:8,pageEnd:10}
  ]
};
const route = readerRoute(outline,null,'zh-CN','');
function draft(page:number, topic = '测量速度'):SkimExplanationTurnDraft {
  return {responseKind:'explanation',messageMarkdown:topic,pageRefs:[page],
    mapTurn:{kind:'main',topic,page,nodeId:'b'},
    spineItems:[{id:'1',titleZh:topic,kind:'concept',summary:topic,pageRefs:[page]}],
    coveredSpineItemIds:['1'],deferredSpineItemIds:[]};
}
function reply(page:number, question=false, topic?:string):ChatMessage {
  const detail = draft(page,topic);
  return {role:'model',text:'content',id:'m'+page,timestamp:page,
    skimMapTurn:mapTurn(detail,question?'question':'resume',route),
    skimExplanation:createSkimExplanationState(detail,'normal')};
}

describe('Reader learning map',()=>{
  it('uses concept labels and relationships and never changes a saved section id',()=>{
    const deck=buildSkimRecordDeck(outline,'part');
    const result=readerRoute(outline,deck,'zh-CN','');
    expect(result.question).toBe(outline.mapQuestion);
    expect(result.nodes.map(n=>n.id)).toEqual(['a','a1','a2','b','c']);
    expect(result.nodes[0].title).toBe('反应有多快');
    expect(result.nodes[2].parentId).toBe('a');
    expect(result.nodes.at(-1)?.parentId).toBe('b');
    expect(recordForNode(deck,'a2')?.pageStart).toBe(3);
    expect(recordForNode(deck,'a')?.pageStart).toBe(1);
    expect(readerRoute(null,deck,'en','Old').nodes[0].sources[0].label).toBe('Pages 1–2');
  });
  it('restores main and latest aside after multiple questions or a reload, then resets only the aside',()=>{
    const messages = [reply(6),reply(2,true,'速度'),reply(8,true,'例子')];
    const trace=readingTrace(route,JSON.parse(JSON.stringify(messages)));
    expect(trace.position).toMatchObject({mainId:'b',mainLabel:'测量速度 · 第 6 页',detourId:'c',coveredIds:['b']});
    expect(trace.main?.messageId).toBe('m6');
    const context=readingMapContext(route,trace,'resume').text;
    expect(context).toContain('"main":{"id":"b"');
    expect(context).toContain('"aside":{"id":"c"');
    expect(readingTrace(route,[...messages,reply(9)]).position).toMatchObject({mainId:'c',detourId:undefined,coveredIds:['b','c']});
  });
  it('does not infer progress from PDF browsing, guessed outline anchors, transitions or a cancelled request',()=>{
    const messages:ChatMessage[]=[reply(3),{role:'user',text:'继续',timestamp:4},
      {role:'model',text:'收到。',timestamp:5,skimReadingFormal:true,skimReadingAnchors:[{id:'a',index:2,kind:'module',title:'测量',routeNodeId:'b'}]},
      {role:'user',text:'下一段',timestamp:6}];
    expect(readingTrace(route,messages).position.mainId).toBe('a');
    expect(mapTurn({...draft(8),responseKind:'transition'},'resume',route)).toBeNull();
  });
  it('accepts only covered pages, not a future item, stale ID, or a deferred reference',()=>{
    const d=draft(3);
    d.pageRefs.push(9);
    d.spineItems.push({...d.spineItems[0],id:'2',pageRefs:[9]});
    d.deferredSpineItemIds=['2'];
    d.mapTurn={kind:'main',topic:'初速度',nodeId:'c',page:9};
    expect(mapTurn(d,'resume',route)).toMatchObject({nodeId:'a',page:3});
    d.coveredSpineItemIds=[];
    expect(mapTurn(d,'resume',route)).toBeNull();
  });
  it('resolves actual parts, recovers legacy confirmed pages, and does not use a stale route after replanning',()=>{
    const model=readerRoute({...outline,skimPace:'part'},null,'zh-CN','');
    const legacy={...reply(3),skimReadingFormal:true,skimMapTurn:undefined};
    expect(readingTrace(model,[legacy]).position.mainId).toBe('a2');
    expect(readingTrace(model,[reply(1)]).position.mainId).toBe('a1');
    const changed=readerRoute({...outline,nodes:[{...outline.nodes[0],id:'changed'}]},null,'zh-CN','');
    expect(readingTrace(changed,[reply(1)]).position.mainId).toBe('changed');
  });
  it('does not treat a switch of section, viewing a PDF or completing a record as teaching',()=>{
    const deck=buildSkimRecordDeck(outline,'module');
    const [first,second]=deck.orderedCardIds.map(id=>deck.cards[id]);
    Object.assign(first,{lastPage:9,status:'completed',messages:[reply(2),reply(3,true)]});
    deck.activeCardId=second.id;
    expect(readingTrace(route,[],deck).position).toMatchObject({mainId:'a',coveredIds:['a']});
    second.messages=[reply(7)];
    expect(readingTrace(route,[],deck).position.mainId).toBe('b');
    deck.activeCardId=first.id;
    expect(readingTrace(route,[],deck).position).toMatchObject({mainId:'a',detourId:'a'});
  });
  it('protects a follow-up and term lesson even if the model says main',()=>{
    for(const s of ['先别继续','继续讲讲这个','这里的 NADH 是啥？','why?','麻烦解释这行','再讲一遍','NADH']) {
      expect(mapTurn(draft(2),readerIntent(s),route)?.kind).toBe('detour');
    }
    expect(readerIntent('继续',false,true)).toBe('question');
    expect(mapTurn(draft(2),'question',route,null,'术语一、术语二')?.topic).toBe('术语一、术语二');
    for (const s of ['继续','回到主线','下一段','继续刚才的','continue','懂了，继续','我明白了，回到刚才的主线继续讲']) {
      expect(readerIntent(s)).toBe('resume');
    }
  });
  it('links a confirmed opening page even when the outline arrived after the first explanation',()=>{
    const d=draft(3);
    delete d.mapTurn;
    d.pageRefs.push(6);
    d.spineItems.push({...d.spineItems[0],id:'2',pageRefs:[6]});
    d.coveredSpineItemIds.push('2');
    const turn=mapTurn(d,'begin',readerRoute(null,null,'zh-CN',''));
    expect(turn).toMatchObject({kind:'main',page:6});
    expect(readingTrace(route,[{...reply(6),skimMapTurn:turn}]).position.mainId).toBe('b');
  });
});
