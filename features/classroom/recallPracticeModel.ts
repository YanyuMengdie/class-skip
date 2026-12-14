import {excerpts, type Material, type Page} from './lesson';
import {recallMatches, type RecallMap} from './recallModel';

type Branch = RecallMap['branches'][number];
export type RecallAnswer = {value:string; checked:boolean; hint:number; assisted?:boolean; matched?:boolean; at?:number};
export type RecallSet = {
  label:string;
  maps:RecallMap[];
  active:number;
  answers:RecallAnswer[][];
};
export type RecallState = {sets:RecallSet[]; current:number};
export const blankAnswers = (map:RecallMap) => map.branches.map(() => ({value:'',checked:false,hint:0}));

export function addRecallSet(state:RecallState|undefined, maps:RecallMap[], label:string):RecallState {
  if(!maps.length)throw Error('没有可用的回忆图，请换一个范围试试。');
  return {
    sets:[{label,maps,active:0,answers:maps.map(blankAnswers)},...(state?.sets??[])],
    current:0,
  };
}

// Keep the PDF's original page numbers and stable D1P keys, even if a range
// starts halfway through the lecture or a slide inside it has no text.
export function recallExcerpts(doc:Material, pages:string[], from:number, to:number, topic:string):Record<string,Page> {
  if(!doc.enabled)throw Error('请先在资料栏勾选这份 PDF。');
  if(!Number.isInteger(from)||!Number.isInteger(to)||from<1||from>to||to>doc.count){
    throw Error('请填写第 1 到 '+doc.count+' 页之间的有效范围。');
  }
  const selected=pages.map((page,i)=>i+1>=from&&i+1<=to?page:'');
  const result=excerpts([{doc,pages:selected}],topic);
  if(!Object.keys(result).length)throw Error('所选页没有可读取的文字。可以换一个页码范围，或用自己整理的讲义生成。');
  return result;
}

export const solved = (b:Branch, a:RecallAnswer) => a.checked&&recallMatches(b,a.value);
export const showSuffix = (b:Branch, value:string) => !!b.suffix&&!value.trim().toLowerCase().endsWith(b.suffix.toLowerCase())
  &&!(/[a-z]/i.test(value)&&/\p{Script=Han}/u.test(b.suffix));
export function fullTerm(b:Branch){
  return b.answer+(showSuffix(b,b.answer)?b.suffix:'');
}

// Never infer a spoiler from the selected lecture or show an entire answer
// as a "first letter" when its English label is only one character.
export function clues(b:Branch):string[] {
  const hints=[b.hint];
  const english=[b.answer,...b.aliases].find(word=>/^[A-Za-z][a-zA-Z-]+/.test(word));
  if(english)hints.push('英文首字母是 '+english[0].toUpperCase()+'。');
  else if(/^\p{Script=Han}{2,}$/u.test(b.answer))hints.push('关键词有 '+Array.from(b.answer).length+' 个字。');
  return [...hints,fullTerm(b)];
}

export function feedback(map:RecallMap, index:number, answer:RecallAnswer) {
  const branch=map.branches[index];
  if(solved(branch,answer))return '正确 · '+fullTerm(branch);
  if(answer.hint)return clues(branch)[answer.hint-1];
  if(!answer.checked)return '';
  if(map.branches.some((b,i)=>i!==index&&recallMatches(b,answer.value)))return '这个词对应另一条线索。';
  return '还没匹配上，可以再想想或看提示。';
}
