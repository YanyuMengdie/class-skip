import type {Material} from './lesson';

export type NoteRequest={
  doc:string;
  name:string;
  page:number;
  title:string;
  text:string;
  action:'ask'|'ink'|'quiz'|'review';
  index?:number;
  // For the local "return to note" link only. Never sent to the tutor.
  entryId?:string;
};

const requests:Record<NoteRequest['action'],string>={
  ask:'请结合原文，举个例子讲清楚。',
  ink:'请用手写白板边讲边画，把关键概念连起来。',
  quiz:'请出一道应用选择题，等我回答后再讲解。',
  review:'请带我复习重点，再问我一个问题让我凭记忆回答。',
};

// Keep note contents out of editable text and the ordinary chat transcript.
export function noteDraft(n:NoteRequest):string{
  const scope=n.index===undefined?'的讲解':'第 '+n.index+' 条讲解';
  return '关于第 '+n.page+' 页'+scope+'，'+requests[n.action];
}

function trimmed(value:string,limit:number){
  return value.trim().slice(0,limit).replace(/[\ud800-\udbff]$/,'').trimEnd();
}

// Use the same per-turn catalogue as excerpts and includeVisible. Never resolve
// a stale note by file name or copy an entire annotation record into the prompt.
export function includeNote(n:NoteRequest,books:{doc:Material;pages:string[]}[]){
  const i=books.findIndex(b=>b.doc.id===n.doc&&b.doc.enabled);
  if(i<0)throw Error('请先勾选这条笔记对应的讲义。');
  const {doc,pages}=books[i];
  if(!Number.isInteger(n.page)||n.page<1||n.page>doc.count||typeof pages[n.page-1]!=='string')
    throw Error('找不到笔记对应的原页，请重新选择笔记。');
  if(n.index!==undefined&&(!Number.isSafeInteger(n.index)||n.index<1))
    throw Error('笔记序号无效，请重新选择笔记。');
  if(!Object.hasOwn(requests,n.action))throw Error('请选择一种复习方式。');
  const text=trimmed(n.text,8000);
  if(!text)throw Error('这条笔记没有文字，请选择有内容的笔记。');
  return {
    source:'D'+(i+1)+'P'+n.page,name:doc.name,page:n.page,
    title:trimmed(n.title,160),text,action:n.action,
    ...(n.index===undefined?{}:{index:n.index}),
  };
}
