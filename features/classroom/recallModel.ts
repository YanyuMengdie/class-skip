import {references} from './citations';
import {uid, type Cite, type Page} from './lesson';
import {generate} from './transport';

type Branch = {answer:string; aliases:string[]; suffix?:string; clue:string; hint:string};
export type RecallMap = {id:string; title:string; question:string; branches:Branch[]; cite?:Cite; refs?:Cite[]};
type Scope = {pages:Record<string, Page>; notes?:string; topic?:string; language:string};
type Candidate = {map:RecallMap; evidence:string[]};
type Data = Record<string,unknown>;

export const demoRecall:RecallMap[] = [
  {id:'training', title:'Klimecki et al. (2014)', question:'与各自训练前相比，哪种训练对应哪项变化？',
    branches:[
      {answer:'共情', suffix:'训练', aliases:['同理心','同理','Empathy','Empathy training'], clue:'负性情绪升高', hint:'练习体会他人的痛苦。'},
      {answer:'慈悲', suffix:'训练', aliases:['慈悲心','慈心','Compassion','Compassion training'], clue:'负性情绪降低', hint:'练习对他人产生温暖和关怀。'}
    ]},
  {id:'friend', title:'朋友考试失利，在你面前哭了', question:'三种反应分别对应哪个心理过程？',
    branches:[
      {answer:'心智化', aliases:['Mentalizing','Mentalisation','Mentalization'], clue:'我猜他担心让家人失望。', hint:'试着推断他在想什么。'},
      {answer:'共情', aliases:['同理心','同理','Empathy'], clue:'他很难过，我也跟着难过。', hint:'自己也体验到对方的感受。'},
      {answer:'慈悲', aliases:['慈悲心','慈心','Compassion'], clue:'我希望能减轻他的痛苦。', hint:'关心他，希望他好受些。'}
    ]}
];

const clean=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[\s\u00ad\u200b]+/gu,'').replace(/[。.!！?？,，]+$/u,'');
const words=(s:string)=>clean(s).replace(/[^\p{L}\p{N}]+/gu,'');
const asText=(v:unknown,max:number)=>typeof v==='string'&&v.trim().length<=max?v.trim():'';
const record=(x:unknown):x is Data=>!!x&&typeof x==='object'&&!Array.isArray(x);
const terms=(b:Branch)=>[b.answer,...b.aliases];

// Only exact terms and their explicit variants count. A substring or an
// answer containing both alternatives must not pass as a single term.
export function recallMatches(branch:Branch,value:string) {
  const guess=clean(value), suffix=clean(branch.suffix??'');
  if(!guess)return false;
  return terms(branch).some(term=>{
    const name=clean(term);
    if(name===guess)return true;
    if(!suffix)return false;
    return name.endsWith(suffix)?guess+suffix===name:guess===name+suffix;
  });
}

function containsTerm(text:string,term:string) {
  // Short Latin acronyms such as AI must not match the middle of "pain".
  if(/^[a-z0-9]+$/i.test(term))
    return new RegExp('(?:^|[^a-z0-9])'+term+'(?=$|[^a-z0-9])','i').test(text.normalize('NFKC'));
  return clean(text).includes(clean(term));
}

function candidate(raw:Data,pages:Scope['pages'],notes:string):Candidate|undefined {
  const title=asText(raw.title,100), question=asText(raw.question,150);
  if(!title||!question||!Array.isArray(raw.branches)||raw.branches.length<2||raw.branches.length>3)return;
  const fromNotes=!Object.keys(pages).length;
  const branches:Branch[]=[], evidence:string[]=[], refs:Cite[]=[];
  for(const item of raw.branches){
    if(!record(item)||!Array.isArray(item.aliases)||item.aliases.length>6)return;
    const source=asText(item.source,80);
    if(fromNotes?source!=='NOTES':!Object.hasOwn(pages,source))return;
    const answer=asText(item.answer,60), suffix=asText(item.suffix,16);
    const aliases=item.aliases.map(alias=>asText(alias,80));
    const clue=asText(item.clue,140), hint=asText(item.hint,140), quote=asText(item.quote,300);
    if(!answer||!hint||words(clue).length<2||words(quote).length<4||words(clue)===words(hint))return;
    if(suffix&&clean(answer).endsWith(clean(suffix)))return;
    if(branches.length&&clean(suffix)!==clean(branches[0].suffix??''))return;
    const branch={answer,aliases,clue,hint,suffix:suffix||undefined};
    if(terms(branch).some(a=>!words(a)||/^(?:[a-z]|yes|no|true|false|答案|正确|错误|未知|某个概念)$/i.test(words(a))))return;
    if(!terms(branch).some(a=>containsTerm(quote,a)))return;
    if(fromNotes){
      if(!clean(notes).includes(clean(quote)))return;
    }else{
      const found=references({source,quote},pages)[0];
      if(!found||refs.length&&refs[0].doc!==found.doc)return;
      if(!refs.some(c=>c.page===found.page))refs.push(found);
    }
    if(branches.some(b=>words(b.clue)===words(clue)
        ||terms(b).some(a=>recallMatches(branch,a))
        ||terms(branch).some(a=>recallMatches(b,a))))return;
    branches.push(branch);
    evidence.push(quote);
  }
  const visible=[title,question,...branches.flatMap(b=>[b.clue,b.hint,b.suffix??''])];
  if(branches.flatMap(terms).some(term=>visible.some(t=>containsTerm(t,term))))return;
  return {map:{id:uid(),title,question,branches,cite:refs[0],refs:refs.length?refs:undefined},evidence};
}

// Hide the proposed pairing. A clue that also fits a second answer fails
// even when the proposed answer happens to be listed first.
function review({map,evidence}:Candidate,index:number) {
  const {title,question,branches}=map;
  const options=branches.map(terms).sort((a,b)=>a[0].localeCompare(b[0]));
  const clues=branches.map(({clue,suffix})=>({clue,suffix}));
  const key=branches.map(b=>options.findIndex(o=>o[0]===b.answer));
  return {item:{index,title,question,clues,options,evidence:[...evidence].sort()},key};
}

async function collect(data:Data,signal:AbortSignal){
  const items:Data[]=[];
  signal.throwIfAborted();
  for await(const raw of generate(JSON.stringify(data),signal)){
    if(record(raw)&&items.length<4)items.push(raw);
  }
  signal.throwIfAborted();
  return items;
}

export async function generateRecall(input:Scope,signal:AbortSignal):Promise<RecallMap[]> {
  const {language,pages}=input;
  const topic=input.topic?.trim().slice(0,500);
  const notes=input.notes?.slice(0,24000).trim()??'';
  const hasPages=Object.keys(pages).length>0;
  const excerpts=hasPages?Object.fromEntries(Object.entries(pages).map(([k,p])=>[k,p.text])):{NOTES:notes};
  if(!Object.values(excerpts).some(t=>t.trim()))throw Error('没有可用于回忆的文字，请选有正文的讲义或笔记。');
  const context={language,topic,excerpts,notes:hasPages&&notes?notes:undefined};
  for(let attempt=0;attempt<2;attempt++){
    const raw=await collect({...context,study:{task:'recall',stage:'write',repair:attempt>0}},signal);
    if(!raw.length)break;
    const proposed=raw.map(row=>candidate(row,pages,notes)).filter((x):x is Candidate=>!!x);
    if(!proposed.length)continue;
    const checks=proposed.map(review);
    const results=await collect({language,topic,study:{task:'recall',stage:'verify',maps:checks.map(c=>c.item)}},signal);
    const good:RecallMap[]=[], seen=new Set<string>();
    proposed.forEach(({map},i)=>{
      const matches=results.filter(r=>r.index===i), fits=matches[0]?.fits;
      if(matches.length!==1||matches[0].valid!==true||!Array.isArray(fits)||fits.length!==map.branches.length)return;
      if(!checks[i].key.every((k,j)=>Array.isArray(fits[j])&&fits[j].length===1&&fits[j][0]===k))return;
      const key=map.branches.map(b=>words(b.clue)).sort().join('|');
      if(!seen.has(key)){good.push(map);seen.add(key);}
    });
    if(good.length)return good;
  }
  throw Error('这段材料还没找到能唯一确定答案的线索。试试选一段有对比、定义或实验结果的内容。');
}
