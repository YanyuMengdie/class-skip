import {beforeEach,describe,expect,it,vi} from 'vitest';
import {streamLesson} from '../../server/lessonStream';
import {authenticatedApiFetch} from '@/services/authenticatedApi';
import {emptyRoom} from './lesson';
import {studyIntent} from './studyTools';
import {summarizeTurn} from './summarizeTurn';
import {teach} from './transport';
import {turnIntent,type TurnIntent} from './turnIntent';

vi.mock('@/services/authenticatedApi',()=>({authenticatedApiFetch:vi.fn()}));
const api=vi.mocked(authenticatedApiFetch);
const signal=new AbortController().signal;
beforeEach(()=>api.mockReset());

describe('hand-picked board entries',()=>{
  it.each([
    '这道题怎么做？','讲讲这个概念','别出题，举个例子','不想每次都来一个 quiz',
    '我之前做过的 Quiz 表现怎么样？','我做过几道题？','你来带我复习，先规划主线，再讲第一小步。',
    '我复习得怎么样了？按讲义说说哪些聊过、有哪些练习记录、哪些还没涉及。',
    '请解释之前的 Flashcard','刚才那个 Quiz 第 3 题哪里错了？','这个研究是如何分组的？',
    'I have a question','What is the answer to question 3?', 'Please explain this quiz',
    'No quizzes, just explain','这张闪卡我不明白','给我分析这个研究','Quiz 第 3 题我没懂',
    '给我讲解这张表格','What conclusions can we draw from this paper?', '这个 quiz 看起来很难',
    '关于第 2 页的讲解，请结合原文，举个例子讲清楚。',
    '请讲解这道题，逐项解释理由。\n出题人要我画一张流程图。',
  ])('does not generate artifacts for %s',request=>{
    expect(studyIntent(request)).toBeUndefined();
    expect(turnIntent(request,'auto')).toBe('chat');
  });
  it.each(['请边讲边画','帮我画一下','用手写白板讲解这道题','整理成一张对照表','画一个关系图','把这段放进白板','Draw me a diagram','在画板上画一张图'])('permits requested visuals for %s',request=>{
    expect(turnIntent(request,'auto')).toBe('board');
  });
  it('keeps explicit study and legacy mode requests',()=>{
    expect(turnIntent('考考我','auto')).toBe('quiz');
    expect(turnIntent('请根据材料讲解','atlas','quiz')).toBe('quiz');
    expect(turnIntent('请根据材料讲解','auto','ink')).toBe('board');
    expect(turnIntent('举个例子','page')).toBe('board');
    expect(turnIntent('不要画图，只用文字','ink')).toBe('chat');
    expect(studyIntent('Quiz me on the first lecture')?.task).toBe('quiz');
    expect(studyIntent('Give me 3 questions')?.task).toBe('quiz');
    expect(studyIntent('请做一组闪卡')?.task).toBe('flashcard');
    expect(studyIntent('用 lecture7 做20张闪卡')).toMatchObject({task:'flashcard',count:20});
  });
});

async function shape(ctx:Record<string,unknown>){
  let options;
  await streamLesson('test',JSON.stringify(ctx),signal,async(_url,init)=>{
    options=JSON.parse(String(init?.body)).generationConfig.responseJsonSchema;
    return new Response('test');
  });
  return options;
}
describe('classroom response policy',()=>{
  it('only allows a plan during an explicit planning or teaching turn',async()=>{
    for(const direction of ['answer','stop','report','plan','guide','resume']){
      const policy=await shape({intent:'chat',tutor:{direction}});
      expect(policy.items.properties.kind.enum).toEqual(['answer','stop','report'].includes(direction)?['say']:['say','plan']);
      expect(policy.items.properties).toHaveProperty('topic');
    }
  });
  it.each(['ink','page','canvas','auto','atlas'])('restricts actions server-side in %s',async layout=>{
    const chat=await shape({intent:'chat',layout});
    expect(chat.items.properties.kind.enum).toEqual(['say','plan']);
    const board=await shape({intent:'board',layout});
    expect(board.items.properties.kind.enum).not.toContain('quiz');
    expect(board.items.properties.kind.enum).toContain(layout==='ink'?'ink':'table');
    const quiz=await shape({intent:'quiz',layout});
    expect(quiz.items.properties.kind.enum).toEqual(['quiz']);
  });
  it('retains dedicated study schemas ahead of turn modes',async()=>{
    const active=await shape({intent:'chat',study:{task:'flashcard',count:2}});
    expect(active.maxItems).toBe(2);
    expect(active.items.properties).toHaveProperty('front');
  });
});

function complete(items:unknown[]){
  return new Response([JSON.stringify({text:JSON.stringify(items)}),JSON.stringify({done:true}), ''].join('\n'));
}
const say={kind:'say',text:'这里的重点。'};
const quiz={kind:'quiz',title:'What?',rows:[['A','no'],['B','yes']],target:'old'};
const actions=[say,{kind:'note',text:'Note'},{kind:'focus',target:'old'},quiz,quiz];
async function collect(intent:TurnIntent){
  api.mockResolvedValueOnce(complete(actions));
  const result=[];
  for await(const a of teach(emptyRoom(),'看看',{},'zh',signal,{},intent))result.push(a);
  return result;
}
describe('stream defenses and manual summarization',()=>{
  it('keeps an interruption from overwriting the teaching plan even with an old backend',async()=>{
    api.mockResolvedValueOnce(complete([{kind:'plan',rows:[['unexpected']]},...actions]));
    const beats=[];
    for await(const a of teach(emptyRoom(),'为什么？',{},'zh',signal,{},'chat',{direction:'answer'}))beats.push(a.kind);
    expect(beats).toEqual(['say']);
  });
  it('rejects unrequested actions from a mixed or outdated model response',async()=>{
    expect((await collect('chat')).map(a=>a.kind)).toEqual(['say']);
    expect((await collect('board')).map(a=>a.kind)).toEqual(['say','note','focus']);
    const single=await collect('quiz');
    expect(single).toHaveLength(1);
    expect(single[0]).toMatchObject({kind:'quiz',target:''});
    expect(api.mock.calls.map(([,init])=>JSON.parse(JSON.parse(String(init?.body)).lesson).intent)).toEqual(['chat','board','quiz']);
  });
  it('sends only one exchange to organize a note, never the room, PDFs or actions',async()=>{
    const note={title:'证据',text:'**对比**'};
    api.mockResolvedValueOnce(complete([note]));
    await expect(summarizeTurn('为什么？','有依据。','zh',signal)).resolves.toEqual(note);
    const payload=JSON.parse(String(api.mock.calls[0][1]?.body));
    expect(JSON.parse(payload.lesson)).toEqual({intent:'summary',language:'zh',question:'为什么？',answer:'有依据。'});
    const policy=await shape({intent:'summary'});
    expect(policy.maxItems).toBe(1);
    expect(policy.items.required).toEqual(['title','text']);
  });
  it('rejects incomplete or cancelled summaries instead of silently losing text',async()=>{
    api.mockResolvedValueOnce(complete([{title:'没有内容'}]));
    await expect(summarizeTurn('标题','原话','zh',signal)).rejects.toThrow('保留原话');
    await expect(summarizeTurn('标题','原话','zh',AbortSignal.abort())).rejects.toThrow();
    expect(api).toHaveBeenCalledOnce();
  });
});
