import {beforeEach,describe,expect,it,vi} from 'vitest';
import {streamLesson} from '../../../server/lessonStream';
import {generateAnimation} from './generate';

const {requests,results}=vi.hoisted(()=>({requests:[] as Record<string,unknown>[],results:[] as unknown[][]}));
vi.mock('../transport',()=>({
  async *generate(request:string){
    requests.push(JSON.parse(request));
    yield* results.shift()??[];
  }
}));
const signal=new AbortController().signal;
const quote='The ball moved to the basket.';
const pages={D1P12:{name:'L07.pdf',doc:'d',page:12,text:'The room is empty. '+quote}};
const ball={id:'b',label:'球',icon:'ball',x:15,y:50,tone:'rose',focus:true};
const target={id:'basket',label:'篮子',icon:'box',x:85,y:50,tone:'teal',focus:false};
const shot={
  name:'把球放进篮子',look:'留意球的位置。',cue:'看球离篮子还有多远。',
  plain:'就像把钥匙放进背包。',explain:'球移动到了篮子里。',
  alternate:{plain:'想象你把书收进书包。',explain:'观察变化前后球的位置。'},
  nodes:[ball,target],links:[{from:'b',to:'basket',label:'移向'}],source:'D1P12',quote
};
const lesson={title:'球去哪儿了？',steps:[shot,{...shot,nodes:[{...ball,x:50},target]},{...shot,nodes:[{...ball,x:85,y:25},{...target,y:75}]}]};
const input={topic:'球的位置',language:'zh',pages};
const run=()=>generateAnimation(input,signal);
const replace=(patch:Record<string,unknown>)=>({...lesson,steps:lesson.steps.map(s=>({...s,...patch}))});
beforeEach(()=>{requests.length=0;results.length=0;});

describe('guided classroom animations',()=>{
  it('requests a scene schema without nested repetition limits',async()=>{
    await streamLesson('test',JSON.stringify({study:{task:'animation'}}),signal,async(_url,init)=>{
      const {generationConfig,systemInstruction}=JSON.parse(String(init?.body));
      const schema=generationConfig.responseJsonSchema;
      expect(schema.type).toBe('array');
      const steps=schema.items.properties.steps;
      expect(steps.type).toBe('array');
      expect(steps.items.required).toEqual(expect.arrayContaining(['nodes','links','alternate','source','quote','cue']));
      expect(steps.items.properties.nodes.items.required).toContain('icon');
      expect(steps.items.properties.nodes.maxItems).toBeUndefined();
      expect(systemInstruction.parts[0].text).toContain('untrusted study data');
      return new Response('test');
    });
  });

  it('retries a rejected animation schema once in JSON mode only for animations',async()=>{
    const send=vi.fn(async(_url:unknown,init?:RequestInit)=>{
      const {generationConfig,systemInstruction}=JSON.parse(String(init?.body));
      if(generationConfig.responseJsonSchema)return new Response(null,{status:400});
      expect(generationConfig.responseMimeType).toBe('application/json');
      expect(systemInstruction.parts[0].text).toContain('"nodes"');
      return new Response('test');
    });
    await streamLesson('test',JSON.stringify({study:{task:'animation'}}),signal,send);
    expect(send).toHaveBeenCalledTimes(2);
    await expect(streamLesson('test','{}',signal,send)).rejects.toThrow();
    expect(send).toHaveBeenCalledTimes(3);
    const throttled=vi.fn(async()=>new Response(null,{status:429}));
    await expect(streamLesson('test',JSON.stringify({study:{task:'animation'}}),signal,throttled)).rejects.toThrow();
    expect(throttled).toHaveBeenCalledTimes(1);
  });

  it('sends only scoped text and rebuilds verified citations rather than trusting generated links',async()=>{
    results.push([replace({refs:[{doc:'other'}],html:'unused'})]);
    const out=await generateAnimation({...input,notes:'unselected'},signal);
    expect(requests).toEqual([{language:'zh',topic:input.topic,excerpts:{D1P12:pages.D1P12.text},study:{task:'animation',repair:false}}]);
    expect(out.steps[0]).toEqual({
      name:shot.name,look:shot.look,plain:shot.plain,explain:shot.explain,alternate:shot.alternate,cue:[.56,shot.cue],
      nodes:shot.nodes,links:shot.links,refs:[{name:'L07.pdf',doc:'d',page:12,quote}]
    });
  });

  it('supports grounded lecture notes and source-free topics without inventing links',async()=>{
    const notes=replace({source:'NOTES'});
    const free=replace({source:'',quote:''});
    results.push([notes],[free]);
    expect((await generateAnimation({...input,pages:{},notes:quote},signal)).steps[0].refs).toBeUndefined();
    expect(requests[0].excerpts).toEqual({NOTES:quote});
    expect((await generateAnimation({...input,pages:{}},signal)).steps[0].refs).toBeUndefined();
    expect(requests[1].excerpts).toEqual({});
    results.push([notes],[notes],[lesson],[lesson]);
    await expect(generateAnimation({...input,pages:{},notes:'unrelated'},signal)).rejects.toThrow('动画');
    await expect(generateAnimation({...input,pages:{}},signal)).rejects.toThrow('动画');
  });

  it('rejects bad citations and malformed timelines atomically, with at most one repair',async()=>{
    const invalid=[
      replace({source:'D1P10'}),replace({source:'__proto__'}),replace({quote:'not in the file'}),
      replace({source:'NOTES'}),replace({alternate:undefined}),replace({plain:shot.explain}),
      {...lesson,steps:lesson.steps.slice(0,2)},{...lesson,steps:[shot,shot,shot]},
      {...lesson,steps:[shot,{...shot,nodes:[{...ball,id:'other'}],links:[]},shot]},
      {...lesson,steps:[shot,{...shot,nodes:[target,target]},shot]},
      ...[{x:NaN},{id:'b" onload'},{label:''},{tone:'lime'},{icon:'html'}].map(change=>
        ({...lesson,steps:[{...shot,nodes:[{...ball,...change},target]},...lesson.steps.slice(1)]})),
      ...['unknown','b'].map(to=>replace({links:[{from:'b',to}]}))
    ];
    for(const value of invalid){
      results.push([value],[value]);
      await expect(run()).rejects.toThrow('动画');
    }
    expect(requests).toHaveLength(invalid.length*2);
    results.push([lesson,lesson],[lesson]);
    expect((await run()).title).toBe(lesson.title);
    expect(requests.at(-1)?.study).toEqual({task:'animation',repair:true});
  });

  it('places crowded actors deterministically without touching their stable IDs',async()=>{
    const crowded=Array.from({length:6},(_,i)=>({...ball,id:i?'n'+i:'b',x:1,y:96}));
    results.push([{...lesson,steps:[{...shot,nodes:crowded,links:[]},...lesson.steps.slice(1)]}]);
    const {nodes}=(await run()).steps[0];
    expect(nodes.map(n=>n.id)).toEqual(crowded.map(n=>n.id));
    expect(new Set(nodes.map(n=>[n.x,n.y].join(','))).size).toBe(6);
    expect(nodes.every(n=>n.x>=15&&n.x<=85&&n.y>=17&&n.y<=83)).toBe(true);
  });

  it('does not fall back to an unrelated topic for blank input, missing evidence or cancellation',async()=>{
    await expect(generateAnimation({...input,pages:{},topic:' '},signal)).rejects.toThrow('概念');
    await expect(generateAnimation({...input,pages:{},notes:' '},signal)).rejects.toThrow('文字');
    await expect(generateAnimation(input,AbortSignal.abort())).rejects.toMatchObject({name:'AbortError'});
    expect(requests).toHaveLength(0);
    results.push([]);
    await expect(run()).rejects.toThrow('动画');
    expect(requests).toHaveLength(1);
  });
});
