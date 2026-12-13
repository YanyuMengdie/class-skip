import {describe,expect,it} from 'vitest';
import {notebook} from '../review/practice/model';
import {bankRound} from './quizBankModel';
import type {QuizQuestion} from './quizStudioModel';

const file={id:'lecture',sessionId:'book',count:9,enabled:true,name:'L01'};
const cite={doc:file.id,name:file.name,page:5,quote:'Two plus two is four.'};
const q:QuizQuestion={id:'q1',kind:'single',concept:'Addition',question:'2 + 2 = ?',options:['3','4'],correct:[1],
  answer:'4',rubric:[],hint:'',explanation:'explanation',cite};

describe('classroom to practice notebook',()=>{
  it('keeps the original options, source and concept so the existing bank can track retries',()=>{
    const miss=bankRound('user',[file],q,'3',false,false,'a',10)!;
    const hit=bankRound('user',[file],q,'4',true,false,'b',20)!;
    const [entry]=notebook([miss,hit]);
    expect(entry.q).toMatchObject({docId:'book',page:5,quote:cite.quote,options:q.options,concept:q.concept});
    expect(entry.a.index).toBe(0);
    expect(entry.stage).toBe(1);
    expect(bankRound('user',[file],q,'4',true,true,'c',30)).toBeUndefined();
    expect(notebook([miss,hit,{...hit,id:'c'}])[0].stage).toBe(1);
  });
  it('labels open-ended work as a comparison and retains the actual answer',()=>{
    const miss=bankRound('user',[file],{...q,kind:'short'},'my answer',false,false,'a',1)!;
    const [entry]=notebook([miss]);
    expect(entry.q.section).toContain('答案对照');
    expect(entry.q.options).toEqual(['my answer','4']);
    expect(entry.q.correctIndex).toBe(1);
    expect(entry.q.explanation).toContain('my answer');
  });
  it('never creates a source from an unlinked file, invalid quote, invalid page or another workspace',()=>{
    for(const doc of [{...file,sessionId:undefined},{...file,sessionId:'local:book'}])
      expect(bankRound('user',[doc],q,'3',false,false,'a',1)).toBeUndefined();
    for(const source of [undefined,{...cite,doc:'other'},{...cite,page:0},{...cite,page:10},{...cite,quote:' '}])
      expect(bankRound('user',[file],{...q,cite:source},'3',false,false,'a',1)).toBeUndefined();
    expect(bankRound('local',[file],q,'3',false,false,'a',1)).toBeUndefined();
    expect(bankRound('local',[{...file,sessionId:'local:book'}],q,'3',false,false,'a',1)).toBeDefined();
  });
});
