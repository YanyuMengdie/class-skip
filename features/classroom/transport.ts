import { authenticatedApiFetch } from '@/services/authenticatedApi';
import { actionDecoder, parseAction, prompt, type Action, type Page, type Room } from './lesson';

export async function* teach(r:Room, request:string, pages:Record<string,Page>, language:string, signal:AbortSignal) {
  const response=await authenticatedApiFetch('/api/reading/gemini',{
    method:'POST',signal,headers:{'Content-Type':'application/json'},
    body:JSON.stringify({profile:'classroom',lesson:prompt(r,request.slice(0,5000),pages,language)})
  });
  if(!response.ok || !response.body) throw Error(response.status===429?'模型请求过多，请稍后重试。':response.status===503?'内置模型尚未配置。':'暂时无法连接课堂，请重试。');
  const decoder=actionDecoder();
  const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer='',count=0;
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
        if(packet.done) {
          if(!count) throw Error('没有收到有效讲解，请换个问法再试。');
          return;
        }
        for(const item of decoder(packet.text)){
          const action=parseAction(item,pages);
          if(!action) continue;
          if(!['plan','focus'].includes(action.kind)) count++;
          yield action;
        }
      }
    }
  } finally { await reader.cancel().catch(()=>{}); }
}

// A short local lesson lets learners try both layouts without sending files or a model request.
export const demo:Action[]=[
  {kind:'plan',rows:[['认识三个概念'],['对比情境'],['试一道题']],text:'1'},
  {kind:'say',text:'想象一下，朋友考试失利，坐在你旁边哭。\n\n你脑海里冒出的第一句话，会是什么？我们把三种可能的反应画在一起。'},
  {kind:'map',view:'canvas',title:'朋友正在哭',rows:[['心智化 · Mentalizing','他可能担心让家人失望。'],['共情 · Empathy','看到他难过，我也感到难过。'],['慈悲 · Compassion','我希望能减轻他的痛苦。']]},
  {kind:'say',text:'这三种体验可以同时出现。留意一下，你在**推测他的想法**、**感受他的情绪**，还是**希望减轻他的痛苦**？'},
  {kind:'table',title:'看同一件事，关注点有什么不同？',rows:[['过程','关注点'],['心智化','他在想什么？'],['共情','我感受到了什么？'],['慈悲','怎样让他的痛苦少一点？']]},
  {kind:'plan',rows:[['认识三个概念'],['对比情境'],['试一道题']],text:'3'},
  {kind:'quiz',title:'“我猜他害怕让家人失望”最直接体现了什么？',rows:[['慈悲','no'],['心智化','yes'],['情绪共鸣','no']],text:'这里的关键是“猜”。你正在推断他人的心理状态。'},
  {kind:'say',text:'点白板上的选项试试看。你也可以切换到画布，把三个例子放在一起回顾。'}
].map(a=>({title:'',text:'',rows:[],view:'page',target:'',...a} as Action));
