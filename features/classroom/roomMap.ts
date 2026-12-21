import type {LearningNode,LearningRoute,MapSource} from '../learningMap/model';
import {lectureLabel,references} from './citations';
import {excerpts,type Book,type Material,type Page} from './lesson';
import {generate} from './transport';

// Books are immutable within a room. Reselecting the same set reopens the same
// node IDs and citations, even when a different selection has since been used.
export function mapKey(docs:Material[],language:string){
  return JSON.stringify([language,...docs.filter(d=>d.enabled).map(d=>d.id).sort()]);
}

const clip=(v:unknown,n:number)=>typeof v==='string'?v.trim().slice(0,n):'';
const icons=new Set(['bind','time','vial','curve','slope','top','loop','energy','block','tune','half','coop','generic']);
export const conceptKey=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/\s+/g,'');

export function parseRoomMap(raw:unknown,pages:Record<string,Page>,docs:Material[]):LearningRoute {
  const data=raw as Record<string,unknown>;
  const question=clip(data?.question,240);
  const nodes:LearningNode[]=[];
  const byIndex=new Map<number,LearningNode>(),byTitle=new Map<string,LearningNode>();
  const selected=docs.filter(d=>d.enabled);
  const labels=selected.map(d=>lectureLabel(d.name));
  const represented=new Set<string>();
  if(Array.isArray(data?.nodes))data.nodes.slice(0,24).forEach((item,i)=>{
    const title=clip(item?.title,64),summary=clip(item?.summary,360),relation=clip(item?.relation,80);
    if(!title||!summary||!relation)return;
    const sources:MapSource[]=[];
    for(const cite of references(item,pages)){
      const doc=selected.find(d=>d.id===cite.doc);
      if(!doc||cite.page<1||cite.page>doc.count)continue;
      const short=lectureLabel(doc.name);
      const name=labels.indexOf(short)===labels.lastIndexOf(short)?short:doc.name;
      sources.push({docId:doc.id,page: cite.page,quote:cite.quote,label:name+' · P'+cite.page});
      represented.add(doc.id);
    }
    if(!sources.length)return;
    const key=conceptKey(title),duplicate=byTitle.get(key);
    if(duplicate){
      for(const s of sources)if(!duplicate.sources.some(p=>p.docId===s.docId&&p.page===s.page))duplicate.sources.push(s);
      byIndex.set(i+1,duplicate);
      return;
    }
    const parent=byIndex.get(item.parent);
    const landmark=clip(item.landmark,36);
    const steps=Array.isArray(item.illustration)?item.illustration.slice(0,3).map((v:unknown)=>clip(v,64)).filter(Boolean):[];
    const node:LearningNode={
      id:'N'+(i+1),title,summary,relation,sources,parentId:parent&&!parent.parentId?parent.id:undefined,
      ...(landmark && !parent ? {landmark} : {}),
      subtitle:clip(item.subtitle,32)||undefined,question:clip(item.question,160)||undefined,
      icon:icons.has(item.icon)?item.icon:undefined,illustration:steps.length>=2?steps:undefined
    };
    nodes.push(node);
    byIndex.set(i+1,node);
    byTitle.set(key,node);
  });
  if(!question||!nodes.length)throw Error('没有收到能核对原文的知识点，请重试。');
  const missing=selected.filter(d=>!represented.has(d.id));
  if(missing.length)throw Error('没有核对到 '+missing.map(d=>d.name).join('、')+' 的原文引用。请重试或调整勾选的资料。');
  return {question,nodes,layout:data.layout==='parallel'?'parallel':'sequence'};
}

export async function buildRoomMap(docs:Material[],read:(id:string)=>Promise<Book|undefined>,language:string,signal:AbortSignal){
  const selected=docs.filter(d=>d.enabled);
  if(!selected.length)throw Error('请先勾选讲义。');
  const books=await Promise.all(selected.map(async doc=>{
    const book=await read(doc.id);
    if(!book)throw Error('找不到 '+doc.name+'，请重新添加。');
    if(!book.pages.some(p=>p.trim()))throw Error(doc.name+' 没有可读文字。请取消勾选这份讲义，或换用带文字层的 PDF。');
    return {doc,pages:book.pages};
  }));
  signal.throwIfAborted();
  const pages=excerpts(books,'');
  const input=JSON.stringify({
    language,study:{task:'learningMap'},
    request:language==='en'?'Connect all selected lectures in one learning map.':'把勾选的讲义串成一张学习地图。',
    documents:selected.map((d,i)=>['D'+(i+1),d.name,d.count]),
    excerpts:Object.fromEntries(Object.entries(pages).map(([key,p])=>[key,p.text]))
  });
  let result:unknown;
  for await(const item of generate(input,signal))result=item;
  signal.throwIfAborted();
  return parseRoomMap(result,pages,selected);
}
