import {beforeEach,describe,expect,it,vi} from 'vitest';
import {studyInstruction} from '../../server/classroomStudy';
import {streamLesson} from '../../server/lessonStream';
import {demoRecall,generateRecall,recallMatches} from './recallModel';

const {log,replies}=vi.hoisted(()=>({log:[] as any[],replies:[] as unknown[][]}));
vi.mock('./transport',()=>({generate:async function*(lesson:string){
  log.push(JSON.parse(lesson));
  yield* replies.shift()??[];
}}));

const square={answer:'Square',aliases:['正方形'],clue:'Four equal sides, four right angles',hint:'All edges are straight.',source:'D1P42',quote:'Square has four equal sides and four right angles.',suffix:''};
const circle={answer:'Circle',aliases:['圆形'],clue:'Every point is equally far from the center',hint:'It has a constant radius.',source:'D1P42',quote:'Circle has a constant radius.',suffix:''};
const text=square.quote+' '+circle.quote;
const pages={D1P42:{name:'L09.pdf',page:42,doc:'lecture',text}};
const shape={title:'Plane figures',question:'Which figure has these properties?',branches:[square,circle]};
const pass={index:0,valid:true,fits:[[1],[0]]};
const signal=new AbortController().signal;
const run=()=>generateRecall({pages,topic:'Plane figures',language:'en'},signal);
beforeEach(()=>{log.length=0;replies.length=0;});

describe('classroom recall',()=>{
  it('uses a dedicated structured task with a separate, bounded check',async()=>{
    for(const stage of ['write','verify']){
      const lesson=JSON.stringify({layout:'ink',study:{task:'recall',stage}});
      await streamLesson('key',lesson,signal,async(_,init)=>{
        const {generationConfig}=JSON.parse(String(init?.body));
        const schema=generationConfig.responseJsonSchema;
        expect(schema.maxItems).toBe(4);
        expect(schema.items.required).toContain(stage==='write'?'branches':'fits');
        expect(schema.items.required).not.toContain('kind');
        return new Response('test');
      });
    }
    expect(studyInstruction({task:'recall',stage:'bogus'})).toBeUndefined();
  });

  it('accepts Chinese and English equivalents with or without the displayed suffix',()=>{
    const [a,b]=demoRecall[0].branches;
    for(const term of ['共情','共情训练','同理心','ＥＭＰＡＴＨＹ','empathy training',' Empathy！']){
      expect(recallMatches(a,term)).toBe(true);
      expect(recallMatches(b,term)).toBe(false);
    }
    for(const term of ['训练','共','共情或慈悲','负性情绪','共情训练训练','']){
      expect(recallMatches(a,term)).toBe(false);
    }
    expect(recallMatches(b,'慈悲训练')).toBe(true);
    expect(recallMatches(b,'compassion')).toBe(true);
  });

  it('sends only selected text, blinds the proposed answer order and links to the original source',async()=>{
    replies.push([shape],[pass]);
    const result=await run();
    expect(log[0]).toEqual({excerpts:{D1P42:text},language:'en',topic:'Plane figures',study:{stage:'write',task:'recall',repair:false}});
    expect(log[1].excerpts).toBeUndefined();
    const item=log[1].study.maps[0];
    expect(item.options).toEqual([['Circle','圆形'],['Square','正方形']]);
    expect(item.clues).toEqual([{clue:square.clue},{clue:circle.clue}]);
    expect(item).not.toHaveProperty('key');
    expect(result[0].cite).toEqual({doc:'lecture',name:'L09.pdf',page:42,quote:square.quote});
    expect(result[0].branches[0]).not.toHaveProperty('quote');
  });

  it('rejects wrong sources, unsupported branches, leaked terms, overlapping aliases and duplicate clues',async()=>{
    const invalid=[
      {...shape,branches:[{...square,source:'D1P41'},circle]},
      {...shape,branches:[{...square,source:'__proto__'},circle]},
      {...shape,branches:[square,{...circle,quote:'A circle is round.'}]},
      {...shape,branches:[square,{...circle,quote:square.quote}]},
      {...shape,title:'Square and Circle'},
      {...shape,branches:[square,{...circle,hint:'正方形与它不同。'}]},
      {...shape,branches:[square,{...circle,clue:'four equal sides, four right angles.'}]},
      {...shape,branches:[square,{...circle,aliases:['正方形']}]},
      {...shape,branches:[square,{...circle,answer:'A',aliases:['Circle']}]},
      {...shape,branches:[square]},
      {...shape,branches:[square,{...circle,clue:''}]}
    ];
    for(const x of invalid){
      replies.push([x],[x]);
      await expect(run()).rejects.toThrow('唯一');
    }
    expect(log.every(i=>i.study.stage==='write')).toBe(true);
    expect(log.length).toBe(invalid.length*2);
  });

  it('drops ambiguous or swapped answers and returns only verified, unique maps',async()=>{
    const swapped={...shape,branches:[{...square,clue:circle.clue},{...circle,clue:square.clue}]};
    replies.push([swapped,shape,shape,shape],[
      {...pass,fits:[[0],[1]]},{...pass,index:1,fits:[[1],[1,0]]},{...pass,index:2},{...pass,index:3}
    ]);
    const result=await run();
    expect(result).toHaveLength(1);
    expect(result[0].branches[0].clue).toBe(square.clue);
    expect(log).toHaveLength(2);
  });

  it('requests one repair at most and fails closed on an empty or malformed check',async()=>{
    replies.push([shape],[{...pass,valid:false}],[shape],[{...pass,fits:[[1]]}]);
    await expect(run()).rejects.toThrow('唯一');
    expect(log.map(x=>x.study.stage)).toEqual(['write','verify','write','verify']);
    expect(log[2].study.repair).toBe(true);
  });

  it('keeps both page links for a two-slide comparison without mixing separate documents',async()=>{
    const two={...shape,branches:[square,{...circle,source:'D1P43'}]};
    const next={...pages.D1P42,page:43,text:circle.quote};
    replies.push([two],[pass]);
    const [result]=await generateRecall({pages:{...pages,D1P43:next},language:'en'},signal);
    expect(result.refs?.map(c=>c.page)).toEqual([42,43]);
    replies.push([two],[two]);
    await expect(generateRecall({pages:{...pages,D1P43:{...next,doc:'other'}},language:'en'},signal)).rejects.toThrow('唯一');
  });

  it('checks note evidence without attaching a made-up PDF and rejects a note-only cite for a scoped lecture',async()=>{
    const note={...shape,branches:shape.branches.map(b=>({...b,source:'NOTES'}))};
    replies.push([note],[pass]);
    const [result]=await generateRecall({pages:{},language:'en',notes:text},signal);
    expect(log[0].excerpts).toEqual({NOTES:text});
    expect(result.cite).toBeUndefined();
    replies.push([note],[note]);
    await expect(generateRecall({pages,notes:text,language:'en'},signal)).rejects.toThrow('唯一');
  });

  it('makes no network request without a source or after cancellation',async()=>{
    await expect(generateRecall({language:'zh',pages:{}},signal)).rejects.toThrow('文字');
    await expect(generateRecall({language:'zh',pages},AbortSignal.abort())).rejects.toMatchObject({name:'AbortError'});
    expect(log).toHaveLength(0);
  });
});
