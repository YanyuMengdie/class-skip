import {generate} from './transport';

// A pin is scoped to this exchange alone. Never send the whole room or use
// the teaching stream's board actions to replace a student's existing notes.
export async function summarizeTurn(question:string,answer:string,language:string,signal:AbortSignal):Promise<{title:string;text:string}> {
  signal.throwIfAborted();
  if (!answer.trim()) throw Error('这段对话里还没有可整理的回答。');
  const input=JSON.stringify({intent:'summary',language,question,answer});
  let note:{title:string;text:string}|undefined;
  for await (const item of generate(input,signal)) {
    if (!item||typeof item!=='object') continue;
    const {title,text}=item as {title?:unknown;text?:unknown};
    if (typeof title==='string'&&title.trim()&&typeof text==='string'&&text.trim()) {
      note={title:title.trim().slice(0,120),text:text.trim()};
    }
  }
  signal.throwIfAborted();
  if (!note) throw Error('这段内容没整理好，可以重试或保留原话。');
  return note;
}
