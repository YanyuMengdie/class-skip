import React from 'react';
import {jsx,jsxs} from 'react/jsx-runtime';
import type {Element, ElementContent, Root, RootContent} from 'hast';
import {fromHtmlIsomorphic} from 'hast-util-from-html-isomorphic';
import {toJsxRuntime} from 'hast-util-to-jsx-runtime';
import {unified} from 'unified';
import remarkParse from 'remark-parse';
import remarkCjkFriendly from 'remark-cjk-friendly/parseOnly';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkRehype from 'remark-rehype';
import rehypeKatex from 'rehype-katex';

const markdown=unified().use(remarkParse).use(remarkGfm).use(remarkMath).use(remarkCjkFriendly).use(remarkRehype);
const math=unified().use(rehypeKatex,{trust:false,maxSize:10});
const skip=new Set(['script','style','template','iframe','object','embed','svg','noscript','audio','video']);
const tableTags=new Set(['caption','thead','tbody','tfoot','tr','th','td']);
const blocks=new Set(['ol','ul','table','pre']);
const headings=/^h[1-6]$/;
const hasClass=(node:Element,name:string)=>Array.isArray(node.properties.className)&&node.properties.className.includes(name);
const textNode=(value:string):ElementContent=>({type:'text',value});
const element=(tagName:string,children:ElementContent[]=[]):Element=>({type:'element',tagName,children,properties:{}});

// Read the text before KaTeX emits both MathML and a visual copy.
function readable(node:RootContent|Root):string{
  if(node.type==='text')return node.value;
  if(node.type==='root')return node.children.map(readable).join('');
  if(node.type!=='element'||skip.has(node.tagName))return '';
  const text=node.children.map(readable).join('');
  if(node.tagName==='sub'||node.tagName==='sup')return (node.tagName==='sub'?'_':'^')+text;
  if(node.tagName==='td'||node.tagName==='th')return text.trim()+'\t';
  return /^(p|h[1-6]|br|li|tr|pre|blockquote)$/.test(node.tagName)?text+'\n':text;
}

// Pasted KaTeX contains many nested layout spans. Only re-typeset the source.
function formula(node:Element):string{
  if(node.tagName==='annotation')return readable(node);
  for(const child of node.children)if(child.type==='element'){
    const value=formula(child);
    if(value)return value;
  }
  return '';
}

function prepare(text:string){
  const slots:Element[]=[];
  const slot=(node:Element)=>'\uE000'+(slots.push(node)-1)+'\uE001';

  // Parse the stored HTML as an inert fragment. Rebuild only known structures,
  // never copy source attributes, styles, event handlers or external resources.
  function table(node:Element):Element{
    const children=/^(td|th|caption)$/.test(node.tagName)
      ?parse(node.children.map(convert).join(''))
      :node.children.flatMap(c=>c.type==='element'&&tableTags.has(c.tagName)?[table(c)]:[]);
    const out=element(node.tagName,children);
    for(const key of ['colSpan','rowSpan']){
      const n=Number(node.properties[key]);
      if(Number.isInteger(n)&&n>1&&n<=100)out.properties[key]=n;
    }
    return out;
  }
  function convert(node:RootContent):string{
    if(node.type==='text')return node.value.replace(/[\uE000\uE001]/g,'');
    if(node.type!=='element'||skip.has(node.tagName))return '';
    let tag=node.tagName;
    if(tag==='span'&&typeof node.properties.style==='string'){
      const style=node.properties.style;
      if(/vertical-align\s*:\s*super\b/i.test(style))tag='sup';
      else if(/vertical-align\s*:\s*sub\b/i.test(style))tag='sub';
      else if(/font-weight\s*:\s*(bold|[6-9]00)\b/i.test(style))tag='strong';
    }
    if(tag==='br')return '\n';
    if(tag==='img')return String(node.properties.alt||'');
    if(tag==='table')return '\n\n'+slot(table(node))+'\n\n';
    if(hasClass(node,'katex')||hasClass(node,'katex-display')||tag==='math'){
      const source=formula(node);
      if(source&&hasClass(node,'katex-display'))return '\n\n$$\n'+source+'\n$$\n\n';
      return source?'$'+source+'$':readable(node);
    }
    if(tag==='ol'||tag==='ul'){
      const list=element(tag,node.children.flatMap(child=>child.type==='element'&&child.tagName==='li'?
        [element('li',inline(convert(child)))]:[]));
      if(tag==='ol'&&Number.isInteger(node.properties.start))list.properties.start=node.properties.start;
      return '\n\n'+slot(list)+'\n\n';
    }
    const inner=node.children.map(convert).join('');
    if(!inner.trim())return inner;
    if(headings.test(tag))return '\n\n'+'#'.repeat(Number(tag[1]))+' '+inner.trim()+'\n\n';
    if(tag==='p')return '\n\n'+inner.trim()+'\n\n';
    if(tag==='div'||tag==='section')return '\n'+inner;
    if(tag==='blockquote')return '\n\n> '+inner.trim().replace(/\n/g,'\n> ')+'\n\n';
    if(tag==='code'||tag==='pre')return slot(element(tag,[textNode(readable(node).trim())]));
    if(['sub','sup','mark','u','del','strong','b','em','i'].includes(tag)){
      return slot(element(tag==='b'?'strong':tag==='i'?'em':tag,inline(inner)));
    }
    return inner;
  }

  function clean(node:RootContent):ElementContent[]{
    if(node.type==='text'){
      return node.value.split(/(\uE000\d+\uE001|\n)/).flatMap((s):ElementContent[]=>{
        if(!s)return [];
        if(s==='\n')return [element('br')];
        if(s.startsWith('\uE000'))return [slots[Number(s.slice(1,-1))]||textNode('')];
        return [textNode(s)];
      });
    }
    if(node.type!=='element')return [];
    if(node.tagName==='img')return [textNode(String(node.properties.alt||''))];
    if(node.tagName==='input')return [textNode(node.properties.checked?'☑ ':'☐ ')];
    if(node.tagName==='code'){
      if(hasClass(node,'language-math')){
        for(const child of node.children)if(child.type==='text')child.value=child.value.replace(/(\d)%/g,'$1\\%');
      }
      return [node];
    }
    node.children=node.children.filter(c=>!(c.type==='text'&&!c.value.trim()&&/^(ul|ol|table|thead|tbody|tr|blockquote)$/.test(node.tagName))).flatMap(clean);
    if(node.tagName==='a')return node.children;
    const first=node.children[0];
    if(node.tagName==='p'&&node.children.length===1&&first?.type==='element'&&blocks.has(first.tagName))return [first];
    return [node];
  }

  function parse(source:string):ElementContent[]{
    source=source.replace(/\\\((.+?)\\\)/g,'$$$1$$').replace(/\\\[([\s\S]+?)\\\]/g,'\n\n$$$$\n$1\n$$$$\n\n');
    const tree=markdown.runSync(markdown.parse(source));
    return tree.children.filter(n=>!(n.type==='text'&&!n.value.trim())).flatMap(clean);
  }
  function inline(source:string){
    const nodes=parse(source.replace(/^(\s*\d+)([.)])(?=\s)/,'$1\\$2'));
    return nodes.length===1&&nodes[0].type==='element'&&nodes[0].tagName==='p'?nodes[0].children:nodes;
  }
  // A raw comparison like p<q must not be parsed as an unfinished HTML tag.
  const raw=text.replace(/&lt;br\s*\/?&gt;/gi,'<br>')
    .replace(/<(?=[a-zA-Z])(?![\w:-]+(?:\s+[^<>]*)?\/?>)/g,'&lt;');
  let source=fromHtmlIsomorphic(raw,{fragment:true}).children.map(convert).join('')
    .replace(/\u00a0/g,' ').replace(/\r\n?/g,'\n').trim();
  const [first,...rest]=source.split('\n');
  const next=rest.find(line=>line.trim());
  const initial=first.match(/^\uE000(\d+)\uE001/);
  const firstNode=initial&&slots[Number(initial[1])];
  const lead=first.replace(/\uE000(\d+)\uE001/g,(_,i)=>slots[i]?readable(slots[i]):'').trim();
  // A short section name copied from a slide often has no heading markup.
  // Keep an actual numbered list or table intact.
  if(next&&!blocks.has(firstNode?.tagName)&&firstNode?.tagName!=='code'&&lead.length<=68&&
      !/^(?:[#>|]|[-+*]\s|\x60)|[。！？；，.!?;](?:\*\*|__)?$|[|$]/.test(lead)&&
      !(/^\d+[.)]\s/.test(lead)&&/^\s*\d+[.)]\s/.test(next))&&
      !/^\s*[-=]+\s*$/.test(next)&&
      (lead.length<=32||/^(?:\d+[.)、]|[*_]{2}|\uE000)/.test(first))){
    source='### '+source;
  }
  const tree:Root={type:'root',children:parse(source)};
  return tree;
}

function renderNote(text:string,fallback:string){
  const tree=prepare(text);
  const plain=readable(tree).replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
  const first=tree.children[0];
  let title=fallback;
  if(fallback==='原文便签'&&/^(?:简单来说|简单说|说白了|打个比方|用白话|通俗地说)/.test(plain))title='白话讲解';
  if(first?.type==='element'&&headings.test(first.tagName)){
    const candidate=readable(first).trim();
    if(candidate&&candidate.length<=88){title=candidate;tree.children.shift();}
  }
  const body=toJsxRuntime(math.runSync(tree) as Root,{Fragment:React.Fragment,jsx,jsxs});
  return {title,body,plain};
}

export function formatNote(text:string,fallback:string):{title:string;body:React.ReactNode;plain:string}{
  try{return renderNote(text,fallback);}
  catch{
    // One malformed imported annotation must not block reading the PDF.
    const plain=text.replace(/<[^>]*>/g,' ').trim();
    return {title:fallback,body:<p style={{whiteSpace:'pre-wrap'}}>{plain}</p>,plain};
  }
}
