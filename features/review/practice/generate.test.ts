import { expect,it,vi } from 'vitest';
import type { SkimRecordCardState } from '@/types';
import { generate, type Plan } from './generate';

const request = vi.hoisted(()=>vi.fn());
vi.mock('@/services/readingAstraClient',()=>({generateReadingContent:request}));
vi.mock('@/services/readingConnection',()=>({preferredReadingModel:()=> 'test'}));
vi.mock('@/services/firebase',()=>({fetchSessionDetails:vi.fn()}));
vi.mock('@/lib/pdf/pdfUtils',()=>({extractPdfText:vi.fn(),fetchFileFromUrl:vi.fn()}));
const card = {id:'test',title:'Part',pageStart:2,pageEnd:2,messages:[
  {role:'model',text:'Relevant reading'}, {role:'user',text:'Private answer'},
]} as SkimRecordCardState;
const plan:Plan = {count:1,sources:[{id:'a',name:'Test',pages:['Outside part','Inside part','Outside part']}],
  language:'zh-CN',kind:'综合练习',difficulty:'考试',previous:[],focus:[]};
const q = {question:'Sample?',options:['a','b','c','d'],correctIndex:0,reasons:['yes','no','no','no'],
  concept:'Example',quote:'Inside part',page:2,explanation:'Reason',docId:'a',name:'Test',section:''};
const response = (items:unknown[])=>({text:JSON.stringify({items})});
it('keeps prompts confined to the section and discards unsupported or repeated questions',async()=>{
  const previous = {...q,page:1,question:'Other part question'};
  request.mockResolvedValueOnce(response([{...q,page:1,quote:'Outside part'}])).mockResolvedValueOnce(response([q]));
  const result=await generate({...plan,card,previous:[previous]},new AbortController().signal);
  expect(result).toHaveLength(1);
  expect(result[0].page).toBe(2);
  for (const [params] of request.mock.calls) {
    expect(params.contents).toContain('Relevant reading');
    expect(params.contents).not.toMatch(/Outside part|Private answer|Other part question/);
  }
});
it('only accepts a new variant of the missed concept on the same page',async()=>{
  request.mockResolvedValueOnce(response([q,{...q,concept:'Different',question:'Unrelated?'},{...q,question:'New example?'}]));
  const result=await generate({...plan,focus:[{q,a:{index:1,at:1}}],previous:[q]},new AbortController().signal);
  expect(result.map(item=>item.question)).toEqual(['New example?']);
  expect(JSON.parse(request.mock.calls.at(-1)![0].contents).weaknesses[0].chosen).toBe('b');
});
it('assigns each question to its actual source, even for identical file names',async()=>{
  request.mockResolvedValueOnce(response([q])).mockResolvedValueOnce(response([{...q,question:'Second?',quote:'Another source',page:1}]));
  const result=await generate({...plan,count:2,sources:[...plan.sources,{id:'b',name:'Test',pages:['Another source']}]},new AbortController().signal);
  expect(result.map(item=>[item.docId,item.page])).toEqual([['a',2],['b',1]]);
});
