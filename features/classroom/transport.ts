import { authenticatedApiFetch } from '@/services/authenticatedApi';
import type {ReadingContext} from './lectureDesk';
import type {TurnIntent} from './turnIntent';
import type {reviewContext} from './tutoring';
import { actionDecoder, parseAction, prompt, type Action, type Page, type Room } from './lesson';

export async function* teach(r:Room, request:string, pages:Record<string,Page>, language:string, signal:AbortSignal,context?:ReadingContext,intent?:TurnIntent,tutor?:ReturnType<typeof reviewContext>) {
  let count=0;
  for await(const item of generate(prompt(r,request.slice(0,5000),pages,language,context,intent,tutor),signal)){
    const action=parseAction(item,pages);
    if(!action)continue;
    if(action.kind==='plan'&&(context?.learningMap?.follow||tutor&&!['guide','resume','plan'].includes(tutor.direction)))continue;
    // Enforce the chosen turn even if a model or older backend emits extra
    // actions. In particular, a focus action also changes the visible board.
    if(intent==='quiz'||context?.lectureNote?.action==='quiz'){
      if(action.kind!=='quiz'||count)continue;
      action.target='';
    }else if(intent==='chat'&&action.kind!=='say'&&action.kind!=='plan')continue;
    else if(intent==='board'&&action.kind==='quiz')continue;
    if(!['plan','focus'].includes(action.kind))count++;
    yield action;
  }
  if(!count)throw Error('没有收到有效讲解，请换个问法再试。');
}

export async function* generate(lesson:string,signal:AbortSignal) {
  if(lesson.length>180000&&!lesson.includes('"regionImage"'))throw Error('选中的内容太长了，请缩小本次复习范围。');
  const response=await authenticatedApiFetch('/api/reading/gemini',{
    method:'POST',signal,headers:{'Content-Type':'application/json'},
    body:JSON.stringify({profile:'classroom',lesson})
  });
  if(!response.ok || !response.body) throw Error(response.status===429?'模型请求过多，请稍后重试。':response.status===503?'内置模型尚未配置。':'暂时无法连接课堂，请重试。');
  const decoder=actionDecoder();
  const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer='';
  try {
    while(true) {
      const {value,done}=await reader.read();
      if(done) throw Error('回答中断，已保留写好的内容。');
      buffer+=value;
      const lines=buffer.split('\n');
      buffer=lines.pop()!;
      for(const line of lines) {
        if(!line.trim()) continue;
        const packet=JSON.parse(line);
        if(packet.error) throw Error('讲解中断了，已保留完成的板书。');
        if(packet.done)return;
        yield* decoder(packet.text);
      }
    }
  } finally { await reader.cancel().catch(()=>{}); }
}

// A short local lesson without sending files or a model request.
export const demo:Action[]=[
  {kind:'plan',rows:[['认识三个概念'],['对比情境'],['试一道题']],text:'1'},
  {kind:'say',text:'想象一下，朋友考试失利，坐在你旁边哭。\n\n你脑海里冒出的第一句话，会是什么？我们把三种可能的反应画在一起。'},
  {kind:'map',view:'canvas',title:'朋友正在哭',rows:[['心智化 · Mentalizing','他可能担心让家人失望。'],['共情 · Empathy','看到他难过，我也感到难过。'],['慈悲 · Compassion','我希望能减轻他的痛苦。']]},
  {kind:'say',text:'这三种体验可以同时出现。留意一下，你在**推测他的想法**、**感受他的情绪**，还是**希望减轻他的痛苦**？'},
  {kind:'table',title:'看同一件事，关注点有什么不同？',rows:[['过程','关注点'],['心智化','他在想什么？'],['共情','我感受到了什么？'],['慈悲','怎样让他的痛苦少一点？']]},
  {kind:'plan',rows:[['认识三个概念'],['对比情境'],['试一道题']],text:'3'},
  {kind:'quiz',title:'“我猜他害怕让家人失望”最直接体现了什么？',rows:[['慈悲','no'],['心智化','yes'],['情绪共鸣','no']],text:'这里的关键是“猜”。你正在推断他人的心理状态。'},
  {kind:'say',text:'选一个答案试试看。想留着复习的内容，点「放进白板」就能收录到当前页。'}
].map(a=>({title:'',text:'',rows:[],view:'page',target:'',...a} as Action));

function beat(text:string,rows:string[][]):Action{
  return {kind:'ink',title:'共情与慈悲训练',text,view:'ink',target:'',rows};
}
export const penDemo:Action[]=[
  beat('先看左边。做完共情训练，看到别人受苦时，参与者的共情评分上升了。',[
    ['write','em','共情训练后','24','12','ink'],['write','score','共情评分 ↑','24','40','green'],['arrow','em','score','green']]),
  beat('但自己也更难受了。把这两项放在一起看，它们都上升了。',[
    ['write','neg','负面情绪 ↑','24','68','red'],['arrow','score','neg','ink'],['underline','neg','red']]),
  beat('同一批人接着做慈悲训练。顺着绿线看，共情评分依然很高。',[
    ['write','co','再做慈悲训练','76','12','ink'],['write','high','仍在高位','76','40','green'],['arrow','co','high','green'],['arrow','score','high','green']]),
  beat('再看下面这个方向。负面情绪降了下来，积极情绪还上升了。',[
    ['write','less','负面情绪 ↓','76','68','red'],['arrow','neg','less','red'],['write','more','积极情绪 ↑','76','89','green']]),
  beat('把圈起来的两处放在一起看。自己没那么痛苦了，依然能感受到别人的痛苦。',[
    ['circle','high','red'],['circle','less','red'],['write','take','痛苦减轻≠共情减弱','25','89','ink'],['highlight','take','gold']])
];
