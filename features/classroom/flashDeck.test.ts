import {describe,expect,it} from 'vitest';
import {appendCards,beginRound,clozeText,comparisonMask,createDeck,day,deckSummary,rateCard,removeCard,saveCard,shuffled} from './flashDeckModel';

const cards=['a','b','c'].map(id=>({id,front:id,back:'answer '+id,concept:'example',hint:''}));

describe('classroom flashcards',()=>{
  it('keeps a serializable remaining queue, rejects duplicate ratings and resumes after pausing',()=>{
    const fresh=createDeck(cards);
    const rated=rateCard(fresh,'a',0,100);
    expect(rateCard(rated,'a',2,110)).toBe(rated);
    const paused={...rated,paused:true};
    expect(rateCard(paused,'b',2,120)).toBe(paused);
    expect(shuffled(JSON.parse(JSON.stringify(paused)),()=>0).queue).toEqual(['c','b']);
    expect(rated.queue).toEqual(['b','c']);
    expect(fresh.queue).toEqual(['a','b','c']);
    expect(deckSummary(rated,101)).toEqual({reviewed:1,known:0,total:3,due:2,weak:[cards[0]]});
    expect(beginRound(paused,'weak').queue).toEqual(['a']);
    expect(beginRound(paused,'due',101).queue).toEqual(['b','c']);
    expect(beginRound(paused,'due',100+600000).queue).toEqual(['a','b','c']);
  });
  it('uses spaced intervals, preserves earlier due dates for extra practice and tracks independent recall',()=>{
    const first=rateCard(createDeck(cards),'a',2,0);
    const second=rateCard(beginRound(first,'all'),'a',3,100);
    expect(second.records.a.due).toBe(day);
    const third=rateCard(beginRound(second,'due',day),'a',2,day);
    expect(third.records.a).toMatchObject({seen:3,independent:3,due:3*day});
    const fourth=rateCard(beginRound(third,'due',3*day),'a',1,3*day);
    expect(fourth.records.a).toMatchObject({seen:4,independent:3,due:3.25*day});
    expect(deckSummary(fourth).known).toBe(0);
  });
  it('preserves reviews across edits and only adds unique complete cards',()=>{
    const one=rateCard(createDeck(cards.slice(0,1)),'a',3,0);
    expect(one.records.a.due).toBe(4*day);
    const edited=saveCard(one,{...cards[0],front:'revised'});
    const expanded=appendCards(edited,[...cards,{...cards[1],id:'d',front:' '}]);
    expect(expanded.queue).toEqual(['b','c']);
    expect(expanded.items[0].front).toBe('revised');
    expect(expanded.records.a).toEqual(one.records.a);
    expect(removeCard(expanded,'a').records).toEqual({});
    expect(removeCard(expanded,'c').queue).toEqual(['b']);
  });
  it('preserves table headers and alternates masking row labels versus values',()=>{
    expect(comparisonMask(0,1)).toBe(false);
    expect(comparisonMask(1,1)).toBe(true);
    expect(comparisonMask(1,0)).toBe(false);
    expect(comparisonMask(0,0,true)).toBe(false);
    expect(comparisonMask(1,0,true)).toBe(true);
    expect(comparisonMask(1,1,true)).toBe(false);
  });
  it('masks marked phrases only and reveals the original text',()=>{
    const front='{{c1::This}} tests {{c1::memory}}. {{a}}';
    expect(clozeText(front,false)).toBe('〔　?　〕 tests 〔　?　〕. {{a}}');
    expect(clozeText(front,true)).toBe('This tests memory. {{a}}');
  });
  it('remembers hints within a round, including after pausing and restoring',()=>{
    const deck={...createDeck(cards),hinted:['a']};
    expect(rateCard(deck,'a',2)).toBe(deck);
    expect(rateCard(deck,'a',1).hinted).toEqual([]);
    expect(beginRound(deck,'all').hinted).toEqual([]);
  });
});
