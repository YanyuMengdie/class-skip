import 'fake-indexeddb/auto';
import {beforeEach,describe,expect,it,vi} from 'vitest';
import {authenticatedApiFetch} from '@/services/authenticatedApi';
import {streamLesson} from '../../server/lessonStream';
import {applyAction,emptyRoom,excerpts,parseAction,type Room} from './lesson';
import {finishTeaching,lessonPosition,resumeMap,roomSegments,segmentRequest,teachingMap} from './mapProgress';
import {buildRoomMap,mapKey,parseRoomMap} from './roomMap';
import {classroomStore} from './store';
import {teach} from './transport';
import {direct,reviewContext} from './tutoring';

vi.mock('@/services/authenticatedApi',()=>({authenticatedApiFetch:vi.fn()}));
const api=vi.mocked(authenticatedApiFetch);
const signal=new AbortController().signal;
beforeEach(()=>api.mockReset());
const a={id:'lecture-a',name:'Lecture 3.pdf',count:2,enabled:true};
const b={...a,id:'lecture-b',name:'L04.pdf'};
const off={...a,id:'unselected',name:'private.pdf',enabled:false};
const docs=[a,b,off];
const books=[{doc:a,pages:['Working memory can hold several items','Digit span measures capacity']},
  {doc:b,pages:['Working memory has limited capacity','Chunking groups items into units']}];
const pages=excerpts(books,'');
const key=mapKey(docs,'zh');
const ref={source:'D1P1',quote:'Working memory'};
const concept={title:'工作记忆',summary:'短时存储有容量限制',relation:'先分清能临时保存什么',parent:0,refs:[ref]};
const raw={question:'为什么分组更容易记住？',layout:'sequence',nodes:[
  concept,
  {...concept,title:'工作 记忆',refs:[{source:'D2P1',quote:'limited capacity'}]},
  {...concept,title:'数字广度',parent:2,relation:'用数字测量这个限制',refs:[{source:'D1P2',quote:'Digit span'}]},
  {...concept,title:'组块',relation:'把信息合并就能腾出位置',refs:[{source:'D2P2',quote:'Chunking groups'}]},
  {...concept,title:'编造的知识点',refs:[{source:'D2P2',quote:'invented evidence'}]},
]};
const route=parseRoomMap(raw,pages,docs);
const room=():Room=>({...emptyRoom(),docs,plan:['原计划'],learningMaps:{[key]:route}});
const say={kind:'say',text:'工作记忆只能保留有限数量的项目。',topic:'工作记忆',...ref,taughtNode:'N1'};
const next={kind:'say',text:'把零散的项目组成有意义的组块。',topic:'组块',source:'D2P2',quote:'Chunking',taughtNode:'N4'};
function append(r:Room,action:unknown){
  return applyAction(r,parseAction(action,pages)!,'action');
}
function response(items:unknown[],ok=true){
  return new Response([JSON.stringify({text:JSON.stringify(items)}),JSON.stringify(ok?{done:true}:{error:'interrupted'}),''].join('\n'));
}
describe('classroom learning map',()=>{
  it('connects concepts across books and attaches evidence to the merged parent',()=>{
    const signed=parseRoomMap({...raw,nodes:raw.nodes.map(n=>({...n,landmark:'Capacity'}))},pages,docs);
    expect(signed.nodes[0].landmark).toBe('Capacity');
    expect(signed.nodes[1].landmark).toBeUndefined();
    expect(route.nodes.map(n=>n.title)).toEqual(['工作记忆','数字广度','组块']);
    expect(route.nodes[0].sources).toMatchObject([{docId:a.id,label:'L03 · P1',quote:ref.quote},{docId:b.id,page:1}]);
    expect(route.nodes[1].parentId).toBe(route.nodes[0].id);
    expect(()=>parseRoomMap({...raw,nodes:[concept]},pages,docs)).toThrow(b.name);
    expect(()=>parseRoomMap({...raw,nodes:[raw.nodes[4]]},pages,docs)).toThrow('核对原文');
  });
  it('generates from selected books only and uses the classroom study schema',async()=>{
    api.mockResolvedValueOnce(response([raw]));
    const read=vi.fn(async(id:string)=>({file:new File(['x'],'test.pdf'),pages:books.find(x=>x.doc.id===id)!.pages}));
    expect(await buildRoomMap(docs,read,'zh',signal)).toEqual(route);
    expect(read).toHaveBeenCalledTimes(2);
    const lesson=JSON.parse(String(api.mock.calls[0][1]?.body)).lesson;
    expect(JSON.parse(lesson)).toMatchObject({study:{task:'learningMap'},excerpts:{D2P2:books[1].pages[1]}});
    expect(lesson).not.toMatch(/private|outline|history|board|draft|lecture-a/);
    await streamLesson('test',lesson,signal,async(_,init)=>{
      const {generationConfig,systemInstruction}=JSON.parse(String(init?.body));
      const schema=generationConfig.responseJsonSchema;
      expect(schema.items.required).toEqual(['question','layout','nodes']);
      expect(schema.items.properties.nodes.items.required).toEqual(expect.arrayContaining(['question','subtitle','icon','illustration','refs']));
      expect(JSON.stringify(schema.items)).not.toMatch(/"(?:minItems|maxItems|enum)"/);
      expect(systemInstruction.parts[0].text).toContain('1–24 nodes');
      return new Response('test');
    });
    await expect(buildRoomMap(docs,read,'zh',AbortSignal.abort())).rejects.toThrow();
    await expect(buildRoomMap(docs,async()=>({file:new File([],'scan.pdf'),pages:['']}),'zh',signal)).rejects.toThrow('没有可读文字');
    expect(api).toHaveBeenCalledTimes(1);
  });
  const mapLesson=JSON.stringify({study:{task:'learningMap'},excerpts:{D1P1:'Working memory'}});
  const rejected=(status=400,reason='INVALID_ARGUMENT')=>Response.json({error:{status:reason}},{status});
  it('retries map creation once in JSON mode with the same excerpts, schema and deadline',async()=>{
    const send=vi.fn(async(_url:unknown,init?:RequestInit)=>
      JSON.parse(String(init?.body)).generationConfig.responseJsonSchema?rejected():new Response('test'));
    await streamLesson('test',mapLesson,signal,send);
    expect(send).toHaveBeenCalledTimes(2);
    const [initial,retry]=send.mock.calls.map(([,init])=>JSON.parse(String(init?.body)));
    expect(send.mock.calls[1][1]?.signal).toBe(send.mock.calls[0][1]?.signal);
    expect(retry.contents).toEqual(initial.contents);
    expect(retry.generationConfig.responseMimeType).toBe('application/json');
    expect(retry.generationConfig.responseJsonSchema).toBeUndefined();
    expect(retry.systemInstruction.parts[0].text).toContain(JSON.stringify(initial.generationConfig.responseJsonSchema));
    const repeat=vi.fn(async()=>rejected());
    await expect(streamLesson('test',mapLesson,signal,repeat)).rejects.toThrow();
    expect(repeat).toHaveBeenCalledTimes(2);
  });
  it('never retries unrelated failures, ordinary map chat, or cancelled map creation',async()=>{
    for(const [lesson,failure] of [
      [mapLesson,rejected(429)],
      [mapLesson,rejected(400,'FAILED_PRECONDITION')],
      [mapLesson,new Response('bad request',{status:400})],
      [JSON.stringify({intent:'chat',learningMap:{nodes:[]}}),rejected()],
      [JSON.stringify({study:{task:'flashcard',count:1}}),rejected()],
    ] as const){
      const send=vi.fn(async()=>failure);
      await expect(streamLesson('test',lesson,signal,send)).rejects.toThrow();
      expect(send).toHaveBeenCalledTimes(1);
    }
    const controller=new AbortController();
    const send=vi.fn(async()=>{controller.abort();return rejected();});
    await expect(streamLesson('test',mapLesson,controller.signal,send)).rejects.toThrow();
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('preserves the last actually taught concept through detours and across stored selections',async()=>{
    const r=finishTeaching(append(room(),say),0,key,'guide',{node:route.nodes[0],follow:true});
    const side=finishTeaching(append(r,next),1,key,'answer');
    const progress=lessonPosition(side.messages,key,route);
    expect(progress.position).toMatchObject({mainId:'N1',detourId:'N4',coveredIds:['N1']});
    expect(progress.main?.index).toBe(0);
    expect(progress.next?.id).toBe('N4');
    expect(progress.lastByNode.get('N4')).toBe(1);
    const store=classroomStore('classroom-maps');
    await store.save(side);
    const [saved]=await store.list();
    expect(saved.plan).toEqual(['原计划']);
    expect(saved.learningMaps?.[mapKey([b,a],'zh')]).toEqual(route);
    expect(lessonPosition(saved.messages,mapKey([a],'zh'),route).position.mainId).toBeUndefined();
    expect(lessonPosition(saved.messages,key,route).position).toEqual(progress.position);
    const resumed=finishTeaching(append(side,next),2,key,'resume',{node:route.nodes[2],follow:true});
    expect(lessonPosition(resumed.messages,key,route).position).toMatchObject({mainId:'N4',detourId:undefined,coveredIds:['N1','N4']});
  });
  it('resumes a mapped explanation even without a separate teaching plan',()=>{
    const r={...room(),plan:[],guidance:undefined};
    expect(direct(r,'我懂了，继续',Date.now(),true).direction).toBe('resume');
    expect(direct(r,'下一段',Date.now(),true)).toMatchObject({direction:'resume',nextSegment:true});
    expect(direct(r,'下一段为什么和之前不一样？',Date.now(),true).direction).toBe('answer');
    expect(direct(r,'继续讲讲刚才那个例子',Date.now(),true).direction).toBe('answer');
    expect(direct(r,'继续').direction).toBe('answer');
  });
  it('does not advance on mismatched evidence, a plan, a progress report, or an interrupted stream',async()=>{
    const wrong=append(room(),{...say,taughtNode:'N4'});
    expect(finishTeaching(wrong,0,key,'guide').messages[0].teaching).toBeUndefined();
    expect(finishTeaching(append(room(),say),0,key,'report').messages[0].teaching).toBeUndefined();
    const map=teachingMap(route,undefined,{node:route.nodes[0],follow:true},books,pages,false);
    const plan={kind:'plan',rows:[['unexpected']],text:'1'};
    api.mockResolvedValueOnce(response([plan,say],false));
    let r=room();
    await expect((async()=>{
      for await(const a of teach(r,'从这里讲',pages,'zh',signal,{learningMap:map},'chat',reviewContext(r,books,{direction:'guide'})))
        r=applyAction(r,a,'action');
      r=finishTeaching(r,0,key,'guide',{node:route.nodes[0],follow:true});
    })()).rejects.toThrow('中断');
    expect(r.plan).toEqual(['原计划']);
    expect(r.messages).toHaveLength(1);
    expect(lessonPosition(r.messages,key,route).position.coveredIds).toEqual([]);
    const lesson=JSON.parse(String(api.mock.calls[0][1]?.body)).lesson;
    await streamLesson('test',lesson,signal,async(_,init)=>{
      const schema=JSON.parse(String(init?.body)).generationConfig.responseJsonSchema;
      expect(schema.items.required).toContain('taughtNode');
      expect(schema.items.properties.kind.enum).toEqual(['say']);
      return new Response('test');
    });
  });
  it('grounds earlier teaching by exact topic and page and restores a main anchor beyond the history window',()=>{
    let r=finishTeaching(append({...room(),learningMaps:undefined},{...say,taughtNode:undefined}),0,key,'guide');
    r={...r,guidance:direct(r,'老师带我复习所有讲义').guidance};
    for(let i=0;i<20;i++){
      r={...r,guidance:direct(r,'为什么？').guidance};
      r=finishTeaching(append(r,next),r.messages.length,key,'answer');
    }
    expect(direct(r,'继续').direction).toBe('resume');
    const progress=lessonPosition(r.messages,key,route);
    const sample={};
    const map=teachingMap(route,progress.main,{node:route.nodes[2],follow:true},books,sample,false);
    expect(map.lastMain).toEqual({id:'N1',topic:say.topic,explanation:say.text});
    expect(map.target?.id).toBe('N4');
    expect(sample).toHaveProperty('D2P2');
  });
});

describe('classroom concept groups',()=>{
  const extended={...route,nodes:[...route.nodes,...Array.from({length:6},(_,i)=>({
    ...route.nodes[2],id:'T'+i,title:'后续概念 '+i,question:'还可以怎样组织信息？'
  }))]};
  it('keeps supported diagram details while accepting older maps and dropping malformed illustrations',()=>{
    const rich={...concept,subtitle:'WM',question:'为什么很难记住长串数字？',icon:'top',illustration:['需要记八个数字','记忆容量有限','来不及复述']};
    const bad={...raw.nodes[2],icon:'<img>',illustration:[' ',{},'孤立步骤']};
    const parsed=parseRoomMap({...raw,nodes:[rich,raw.nodes[1],bad,raw.nodes[3]]},pages,docs);
    expect(parsed.nodes[0]).toMatchObject({subtitle:'WM',question:rich.question,icon:'top',illustration:rich.illustration});
    expect(parsed.nodes[1]).toMatchObject({parentId:parsed.nodes[0].id,icon:undefined,illustration:undefined});
    expect(parsed.nodes[2].title).toBe('组块');
    expect(route.nodes.map(n=>n.id)).toEqual(parsed.nodes.map(n=>n.id));
  });
  it('groups only the main concepts and stores a per-selection count without modifying the map',async()=>{
    expect(roomSegments(route,7,false,docs)).toMatchObject({count:2,max:2,items:[{range:'L03/L04'},{range:'L04'}]});
    expect(roomSegments({...route,nodes:route.nodes.slice(0,2)},5,false,docs).items).toEqual([]);
    expect(roomSegments(extended,undefined,false,docs)).toMatchObject({count:5,max:7});
    for(let n=2;n<=7;n++){
      const groups=roomSegments(extended,n,false,docs);
      expect(groups.items).toHaveLength(n);
      expect(groups.items[0].nodeIds).toContain('N3');
      expect(groups.items.flatMap(s=>s.nodeIds)).toEqual(extended.nodes.map(n=>n.id));
    }
    const store=classroomStore('classroom-groups');
    const other=mapKey([a],'zh');
    await store.save({...room(),learningMaps:{[key]:extended,[other]:route},learningSegmentCounts:{[key]:7,[other]:2}});
    const [saved]=await store.list();
    expect(saved.learningSegmentCounts).toEqual({[key]:7,[other]:2});
    expect(saved.learningMaps?.[key]).toEqual(extended);
    expect(api).not.toHaveBeenCalled();
  });
  it('teaches a selected segment and resumes from real evidence after a follow-up and a new split',async()=>{
    const groups=roomSegments(extended,2,false,docs).items;
    const target=segmentRequest(extended,groups,groups[0].id)!;
    expect(target.segment?.nodeIds).toEqual(['N1','N4','T0','T1']);
    const sample={};
    const map=teachingMap(extended,undefined,target,books,sample,false);
    expect(map.target).toBeUndefined();
    expect(sample).toMatchObject({D1P1:{doc:a.id},D2P1:{doc:b.id},D2P2:{doc:b.id}});
    await streamLesson('test',JSON.stringify({intent:'chat',learningMap:map}),signal,async(_,init)=>{
      const request=JSON.parse(String(init?.body));
      expect(request.systemInstruction.parts[0].text).toContain('segment.nodeIds');
      const schema=request.generationConfig.responseJsonSchema;
      expect(schema.maxItems).toBe(4);
      expect(schema.items.properties.kind.enum).toEqual(['say']);
      return new Response('test');
    });
    let r:Room={...room(),learningMaps:{[key]:extended}};
    for(const action of [say,next,{...next,taughtNode:'T4'}])r=append(r,action);
    r=finishTeaching(r,0,key,'guide',target);
    expect(r.messages[2].teaching).toBeUndefined();
    r=finishTeaching(append(r,{...say,topic:'数字广度',taughtNode:'N3',source:'D1P2',quote:'Digit span'}),3,key,'answer');
    const progress=lessonPosition(r.messages,key,extended);
    expect(progress.position).toMatchObject({mainId:'N4',detourId:'N3'});
    expect(resumeMap(extended,groups,progress)?.segment).toMatchObject({number:1,nodeIds:['T0','T1']});
    expect(resumeMap(extended,groups,progress,true)?.segment).toMatchObject({number:2,nodeIds:['T2','T3','T4','T5']});
    const newGroups=roomSegments(extended,4,false,docs).items;
    const resumed=resumeMap(extended,newGroups,progress);
    expect(resumed?.segment).toMatchObject({number:2,nodeIds:['T0','T1']});
    expect(teachingMap(extended,progress.main,resumed,books,{},false).lastMain?.id).toBe('N4');
    expect(r.plan).toEqual(['原计划']);
  });
});
