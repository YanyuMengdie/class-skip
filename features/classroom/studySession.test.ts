import {beforeEach,describe,expect,it,vi} from 'vitest';
import {studyInstruction} from '../../server/classroomStudy';
import {emptyRoom,type Block,type Page,type Room} from './lesson';
import {combineTable,gradeResponse,migrate,organize,runStudy} from './studySession';
import {decodeQuestion,fromBlocks,scopePages,studyIntent} from './studyTools';
import {positions} from './atlasModel';

const {output,inputs}=vi.hoisted(()=>({output:[] as any[][],inputs:[] as any[]}));
vi.mock('./transport',()=>({generate:async function*(s:string){inputs.push(JSON.parse(s));yield* output.shift()??[];}}));
const pages:Record<string,Page>={
  D1P3:{name:'PSY_LEC06.pdf',page:3,text:'A triangle has three sides.',doc:'tri'},
  D2P2:{name:'PSY_LEC07.pdf',page:2,text:'A square has four sides.',doc:'sq'},
  D3P1:{name:'LEC10.pdf',page:1,text:'A circle has no corners.',doc:'round'},
};
const ref={source:'D1P3',quote:'A triangle has three sides'};
const q={kind:'single',question:'How many sides?',options:['three','four'],correct:[0],explanation:'count sides',...ref};
const a:Block={title:'Triangle',id:'a',rows:[],kind:'note',view:'page',x:0,y:0,text:'3 sides',target:'',cite:{...pages.D1P3,quote:ref.quote}};
const b:Block={...a,id:'b',title:'Square',text:'4 sides',cite:{...pages.D2P2,quote:'A square has four sides'}};
const fixture=():Room=>({...emptyRoom(),board:[a,b],docs:Object.values(pages).map(p=>({id:p.doc,count:5,name:p.name,enabled:true}))});
const signal=new AbortController().signal;
const request=async(raw:string,r=fixture())=>(await runStudy(r,raw,studyIntent(raw)!,pages,'zh',{},signal,()=>{}))(r);
beforeEach(()=>{inputs.length=0;output.length=0;});

describe('shared classroom practice',()=>{
  it('constrains the model schema and rejects invalid sizes',()=>{
    expect(studyInstruction({task:'quiz',kinds:['single','case']})?.schema).toMatchObject({minItems:2,maxItems:2});
    expect(studyInstruction({task:'quiz',kinds:[]})).toBeUndefined();
    expect(studyInstruction({task:'flashcard',count:11})).toBeUndefined();
    expect(studyInstruction({task:'delete'})).toBeUndefined();
  });
  it('uses the requested lecture range only',()=>{
    expect(Object.keys(scopePages('L06 到 L07',pages))).toEqual(['D1P3','D2P2']);
    expect(scopePages('lecture 9',pages)).toEqual({});
    expect(Object.keys(scopePages('第 7 讲',pages))).toEqual(['D2P2']);
  });
  it('uses the most recent conversation for 考考我 without reusing a stale focused board or overriding a named lecture',async()=>{
    const room=fixture();
    room.focus='b';
    room.messages=[{role:'user',text:'How many sides in a triangle?'},{role:'teacher',text:'Three sides.',cite:a.cite}];
    output.push([q],[q]);
    await request('围绕刚才的内容出一道新选择题让我试试。',room);
    expect(inputs[0].lastExchange.answer).toBe('Three sides.');
    expect(inputs[0].study.blocks).toEqual([]);
    await request('考考我 L07，给我一道单选题',room);
    expect(inputs[1].lastExchange).toBeUndefined();
    expect(Object.keys(inputs[1].excerpts)).toEqual(['D2P2']);
  });
  it('keeps mixed kinds in order, retries only missing questions and creates one resumable set',async()=>{
    output.push([q,q],[{...q,kind:'case',options:[],question:'Explain a case.',correct:[],answer:'Three',rubric:['side count']}]);
    await expect(request('关于lecture6，给我两道单选题，一道应用题')).rejects.toThrow('缺项');
    output.push([q,q],[{...q,kind:'case',options:[],question:'Explain a case.',correct:[],answer:'Three',rubric:['side count']}]);
    const r=await request('关于lecture6，给我一道单选题，一道应用题');
    expect(r.board).toHaveLength(3);
    const pack=r.board[2].study!;
    if(pack.type!=='quiz')throw Error();
    expect(pack.questions.map(q=>q.kind)).toEqual(['single','case']);
    expect(pack.questions[0].cite?.page).toBe(3);
    expect(pack.history).toEqual([]);
    expect(inputs.at(-1).study.kinds).toEqual(['case']);
    expect(Object.keys(inputs[0].excerpts)).toEqual(['D1P3']);
    expect(r.messages).toHaveLength(1);
    expect(fromBlocks([r.board[2]])).toEqual([]);
  });
  it('never assigns an unverified quote, invalid indices, or incomplete AI scores',async()=>{
    expect(decodeQuestion({...q,quote:'unknown page'},pages)?.cite).toBeUndefined();
    expect(decodeQuestion({...q,correct:[-1]},pages)).toBeUndefined();
    expect(decodeQuestion({...q,correct:[1,1]},pages)).toBeUndefined();
    output.push([{hits:[true],feedback:'ok'}]);
    await expect(gradeResponse({...decodeQuestion(q,pages)!,kind:'case',rubric:['A','B']},'a','zh',signal)).rejects.toThrow();
  });
  it('makes a deck and retains old classroom mode',async()=>{
    const room=fixture();room.view='ink';room.preferred='ink';
    output.push([{front:'What?',back:'3',...ref}]);
    const r=await request('生成一张闪卡',room);
    expect(r.view).toBe('ink');
    expect(r.board.at(-1)?.study?.type).toBe('flashcard');
    expect(r.board.at(-1)?.cite?.doc).toBe('tri');
  });
  it('migrates legacy quiz attempts without changing their answers',()=>{
    const r=fixture();
    r.board=[{...a,kind:'quiz',rows:[['three','yes'],['four','no']],answer:1}];
    const result=migrate(r);
    expect(result.board[0].study).toMatchObject({answers:[{result:{correct:false},selected:[1]}]});
    expect(migrate(result)).toBe(result);
  });
});

describe('board instructions',()=>{
  it('restores every hidden block locally even if only one is selected',async()=>{
    const next=await request('显示全部',{...fixture(),atlas:{hidden:['a'],selected:['b']}});
    expect(next.atlas?.hidden).toEqual([]);
    expect(inputs).toHaveLength(0);
  });
  it('accepts row provenance arrays without a header slot',()=>{
    const m=combineTable({rows:[['形状','边数'],['三角形','3'],['正方形','4']],origins:[['a'],['b']]},[a,b],pages);
    expect(m?.refs?.map(c=>[c.row,c.doc])).toEqual([[1,'tri'],[2,'sq']]);
  });
  it('keeps original rows accessible and preserves locked blocks',async()=>{
    const r=fixture();r.board=[a,{...b,locked:true}];
    output.push([{title:'Comparison',rows:[['Shape','Sides'],['Triangle','3'],['Square','4']],origins:[[],['a'],['b','unknown']]}]);
    const next=await request('把全部拼成一张表',r);
    expect(next.board[2].originals).toEqual(['a','b']);
    expect(next.board[2].refs?.map(c=>c.page)).toEqual([3,2]);
    expect(next.atlas?.hidden).toEqual(['a']);
    expect(next.board[1]).toEqual(r.board[1]);
    expect(combineTable({rows:[['one'],[]]},[],pages)).toBeUndefined();
  });
  it('only changes real blocks with allowed operations, and supports directional placement',()=>{
    const r=fixture();
    expect(()=>organize([{command:'delete',ids:['a']}],r.board)).toThrow();
    expect(()=>organize([{command:'hide',ids:['invented']}],r.board)).toThrow();
    const f=organize([{command:'right',ids:['a']},{command:'link',ids:['b','a'],label:'对照'}],r.board);
    const next=f(r);
    expect(positions(next).a.x).toBeGreaterThan(positions(next).b.x);
    expect(next.atlas?.links).toEqual([{source:'b',target:'a',label:'对照'}]);
  });
});
