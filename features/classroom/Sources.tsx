import React,{createContext,useContext} from 'react';
import {FileText,Search} from 'lucide-react';
import {lectureLabel} from './citations';
import type {Cite} from './lesson';

export const FindLecture=createContext<(query:string)=>void>(()=>{});
export function SourceLink({cite,refs,open,compact=false}:{cite?:Cite;refs?:Cite[];open:(c:Cite)=>void;compact?:boolean}){
  const links=refs?.length?refs:cite?[cite]:[];
  if(!links.length)return null;
  return <span className="cr-sources">{links.map((c,i)=><button key={i} type="button" className="cr-source"
    aria-label={'打开 '+c.name+' 第 '+c.page+' 页'+(c.note?'讲解 '+(c.note.index??''):'')} title={c.name+' · P'+c.page+'\n'+c.quote} onClick={()=>open(c)}>
    {!compact&&<FileText size={13}/>}<span>{compact?lectureLabel(c.name):c.name}</span> · P{c.page}
    {c.note&&(' · 讲解'+(c.note.index?' '+String(c.note.index).padStart(2,'0'):''))}</button>)}</span>;
}

// Historical tables often list just "L06, L07, L09". Offer a lookup without
// inventing a page number or implying a model quote has been verified.
export function TableSources({text,term,refs,open}:{text:string;term:string;refs:Cite[];open:(c:Cite)=>void}){
  const lookup=useContext(FindLecture);
  const labels=[...new Set(Array.from(text.matchAll(/\bL(?:ec(?:ture)?)?\s*([0-9]{1,3})\b/gi),m=>'L'+String(Number(m[1])).padStart(2,'0')))];
  const keyword=term.match(/\b[a-zA-Z]*[A-Z][a-zA-Z]{1,10}\b/)?.[0]??'';
  return <>
    <SourceLink refs={refs} open={open} compact/>
    {labels.filter(label=>!refs.some(c=>lectureLabel(c.name)===label)).map(label=>
      <button key={label} className="cr-find-source" title="这处没有可核对的页码，搜索原文" onClick={()=>lookup((label+' '+keyword).trim())}>
        <Search size={12}/>{label}
      </button>)}
  </>;
}
