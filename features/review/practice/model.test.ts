import { describe,it,expect } from 'vitest';
import type { SkimRecordCardState } from '@/types';
import { notebook,validate,evidencePage,scopeKey,attempts,type Round,type Question } from './model';

const q:Question={question:'A?',options:['One','Two','Three','Four'],correctIndex:0,explanation:'Reason',
  reasons:['1','2','3','4'],docId:'one',name:'lecture.pdf',concept:'Framing',quote:'Framing effects',page:39,section:''};
const pages=[{page:37,text:'Condition one'},{page:39,text:'Framing   effects on choices'}];
const source={id:'one',name:'lecture.pdf'};
const card={id:'c1',pageStart:37,pageEnd:38,title:'Intro'} as SkimRecordCardState;
function round(at:number,index:number,question='A?',docId='one'):Round {
  return {id:String(at),scope:'scope',createdAt:at,items:[{...q,question,docId}],answers:{0:{at,index}}};
}
describe('grounding',()=>{
  it('uses actual numbered text and corrects only an unambiguous misnumbered quote',()=>{
    expect(validate({...q,page:37},source,pages)?.page).toBe(39);
    expect(evidencePage([...pages,{page:40,text:q.quote}],q.quote,37)).toBeUndefined();
    expect(validate({...q,quote:'not in this document'},source,pages)).toBeNull();
  });
  it('rejects another part or a different target',()=>{
    expect(validate(q,source,pages,card)).toBeNull();
    expect(validate(q,source,pages,undefined,{...q,concept:'Probability'})).toBeNull();
    expect(validate(q,source,pages,undefined,{...q,page:37})).toBeNull();
  });
  it('requires four distinct options and a valid answer',()=>{
    expect(validate({...q,options:['a','A','b','c']},source,pages)).toBeNull();
    expect(validate({...q,correctIndex:4},source,pages)).toBeNull();
    expect(validate({...q,reasons:[]},source,pages)).toBeNull();
  });
});
describe('notebook',()=>{
  it('ignores unopened questions and persists progress independent of source order',()=>{
    expect(attempts({...round(1,0),answers:{}})).toEqual([]);
    expect(scopeKey(['a','b'])).toBe(scopeKey(['b','a']));
    expect(scopeKey(['a'],card)).not.toBe(scopeKey(['a']));
  });
  it('groups repeated wrong attempts and requires different questions after a mistake',()=>{
    const rows=[round(2,1),round(1,2),round(3,0),round(4,0,'A！')];
    expect(notebook(rows)[0]).toMatchObject({count:2,stage:1,last:2});
    rows.push(round(5,0,'B?'));
    expect(notebook(rows)[0].stage).toBe(2);
    rows.push(round(6,2,'C?'));
    expect(notebook(rows).map(m=>m.stage)).toEqual([0,0]);
  });
  it('keeps same name files and their concept streaks separate',()=>{
    expect(notebook([round(1,1),round(2,0,'B?','two'),round(3,0,'C?','two')])[0].stage).toBe(0);
    expect(notebook([round(1,1),round(2,1,'A?','two')])).toHaveLength(2);
  });
});
