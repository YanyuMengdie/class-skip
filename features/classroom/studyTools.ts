import {references,lectureLabel} from './citations';
import {uid, type Block, type Page} from './lesson';
import {quizTypes,ready,createQuiz,summary,solutionText,questionOrder,supportsRubric,type QuizQuestion,type QuizPack,type QuizMode} from './quizStudioModel';
import {deckSummary,type FlashItem} from './flashDeckModel';

type Kind=QuizQuestion['kind'];
export type Work='quiz'|'flashcard'|'merge'|'organize';
export type StudySpec={task:Work;kinds?:Kind[];mode?:QuizMode;count?:number;ids?:string[];doc?:string;weak?:boolean};
export const maxItems=40;
const kindMap:Record<string,Kind>={单选:'single',选择:'single',单项选择:'single',多项选择:'multiple',多选:'multiple',判断:'tf',填空:'fill',
  简答:'short',案例:'case',应用:'case',情景:'case',情境:'case',分析:'case',论述:'short',实验设计:'design',配对:'match',匹配:'match',连线:'match',排序:'order'};
const quantity='(?:[0-9]+|[零一二两三四五六七八九十]+)';
const questionType=new RegExp(
  '('+quantity+')?(?:道|个|题)?(?:经典|综合|高难度|高仿真|基础|简单|较难|难一点的)*'+
  // In 应用选择题 the answer format is choice, even though the context is applied.
  '(?:(?:应用|案例|情景|情境)(?:型|类|式|分析)?(?=多选|单选|单项选择|多项选择|选择|判断|填空|简答))?'+
  '(实验设计|多项选择|单项选择|多选|单选|选择|判断|填空|简答|案例|应用|情景|情境|分析|论述|配对|匹配|连线|排序)'+
  '(?:分析|应用|选择)?(题)?','g');
function amount(raw?:string){
  if(!raw)return 0;
  if(/^\d+$/.test(raw))return +raw;
  const digit=(c:string)=>Math.max(0,'零一二三四五六七八九'.indexOf(c==='两'?'二':c));
  const [t,u]=raw.split('十');
  return u===undefined?digit(t):(digit(t)||1)*10+digit(u);
}

export function studyIntent(raw:string):StudySpec|undefined{
  // Keep lecture and page numbers out of quantity parsing, but retain the
  // actual request verbatim for generation and source filtering elsewhere.
  const normalized=raw.normalize('NFKC').toLowerCase();
  const t=normalized.replace(/(?:lecture|lec|l|p)\s*\d+/g,'#').replace(/\s+/g,'');
  // A request to inspect past practice must never generate a fresh set.
  if(/(?:quiz|闪卡|练习|答题|做题|做过的题).{0,10}(?:怎么样|情况|记录|表现)|(?:做过|答过|答对)(?:几|多少)道题/.test(t)&&
    !/(?:生成|制作|再出|再来|做成|考考我)/.test(t))return;
  // An explanation or re-test action can append an entire previous question.
  // A word like 分组 in that quoted passage is not a whiteboard instruction.
  if(/^请?(?:用白话|用手写白板)?(?:解释|讲解|分析)(?:这|那|刚才)/.test(t))return;
  const similar=t.match(/^请?再?出(?:一|1)道同类型的([^,。!?\n]+)/)?.[1];
  if(similar){
    const kind=(Object.keys(quizTypes) as Kind[]).find(k=>similar===quizTypes[k]);
    if(kind)return {task:'quiz',mode:'practice',kinds:[kind],weak:false};
  }
  if(/(?:不要|先不|(?<!分)别|不用|不想)(?:再|给我)?(?:出|生成|做|考|练|整理|拼|合并|隐藏|分组)/.test(t))return;
  if(/(?:不要|先不|(?<!分)别|不用|不想|不需要|无需|取消)[^,。!?]{0,12}(?:题|考我|考考|练习|quiz|测验|卡片|闪卡|flashcard)/.test(t)||
     /\b(?:no|without|don['’]?t|do not|stop)\b[^.?!,]{0,36}\b(?:quiz\w*|questions?|flashcards?|test\w*)\b/.test(normalized))return;
  // Avoid interpreting references to an existing exercise (including English
  // "question") or scientific terminology such as 实验分组 as new work.
  const explicit=new RegExp('(?:出|来|生成|给我|做|练)(?:一套|几|'+quantity+')(?:道|个|题|[单双多]|应用|案例|判断)|出题|考考我');
  const asksAbout=/为什么|怎么|如何|什么是|是什么|什么意思|哪里|哪儿|讲解|解释|说说|讲讲|介绍|区别|没懂|不明白|不懂|错了|不理解|没看懂|第[一二两三四五六七八九十\d]+题/.test(t)||
    /\b(?:why|how|what|which|explain|understand|clarify)\b/.test(normalized);
  if(asksAbout&&!explicit.test(t)&&!/(?:出|生成|制作|做成|来一套|考我|帮我把|请把|give|generate|create|make|askme|quizme)/.test(t))return;
  // Commands to move existing blocks can mention quizzes, matching and decks.
  if(/拼成|合并|汇成|拼到|拼起来|合成一张|整合成|拼凑|拼表|merge/.test(t))return {task:'merge'};
  const visibility=/隐藏|收起|折叠|全部显示|显示全部|显示所有|恢复全部|只[留看]|只显示|遮[住掉]|回到全图|全局视图/;
  const grouping=/放在一起|分组|成组|解组|重新排|重排|整理(?:一下)?(?:白板|画布)|按.{0,12}(?:整理|排列|排版|布局|分类|分开)/;
  const moving=/(?:放|移|挪|拖)(?:到|在|去)(?:最)?[左右上下](?:方|边|角|侧)/;
  const links=/擦掉.{0,8}连线|重连|连起来|连接起来|用(?:箭头|线)连|(?:把|将).{1,35}(?:连线|连接到|连接对应)/;
  if([visibility,grouping,moving,links].some(rule=>rule.test(t)))return {task:'organize'};
  const weak=/错题|错的|做错|答错|蒙对|不确定|猜对|没掌握|不熟/.test(t);
  const size=amount(t.match(new RegExp('('+quantity+')(?:道|个|题|questions?)'))?.[1]);
  const cards=/(?:flashcards?|闪卡|记忆卡|复习卡|制卡|抽认卡|卡片)/;
  const create=/(?:生成|制作|制卡|创建|整理[成为]|给我|帮我做|做成|(?:来|做|出)(?:个|点|几|[一二两三四五六七八九十\d]|quiz|flashcard|闪卡|测验)|转成|变成|换成|转换为|换一|新增|练习|create|give|make|generate|prepare|askme|quizme|testme)/;
  const cardRequest=new RegExp('(?:^|'+quantity+'(?:张|个)?)'+cards.source+'[.!。]*$');
  if(cards.test(t)&&(create.test(t)||cardRequest.test(t))&&!/(?:转|做|变|改)成(?:一套)?(?:测验|quiz|练习题|选择题)/.test(t)){
    const n=t.match(new RegExp('('+quantity+')(?:张|个)?(?:新的)?'+cards.source))?.[1];
    return {task:'flashcard',count:amount(n)||amount(t.match(new RegExp('('+quantity+')张(?!表|图)'))?.[1])||6,weak};
  }
  const exam=/模拟考|考试模式|模拟卷|整卷|mockexam|mocktest/.test(t);
  const explain=/为什么|错在哪|再解释|怎么解|(?:这|那|上|刚才)(?:一)?道题|(?:这|那)题[我哪]|(?:讲解|分析|解释|如何|怎么|什么是|给我讲).{0,12}(?:题|quiz|测验)|(?:题|测验|quiz).{0,6}(?:怎么|是什么|为什么)/;
  if(!explicit.test(t)&&explain.test(t))return;
  const request=/出|来|给我|做|生成|准备|考考|考我|练|一套|模拟|quiz|测验/;
  const kinds:Kind[]=[];
  for(const m of t.matchAll(questionType)){
    // 选择性注意、分析这个研究 and 判断依据 name topics, not formats.
    const endsHere=/^(?:$|[，,、。.!！?？+和或及])/u.test(t.slice(m.index!+m[0].length));
    const before=t.slice(0,m.index);
    if(!m[3]&&m[0].includes('个'))continue;
    if(!m[3]&&(!endsHere||(!m[1]&&!/(?:考我|考考我|给我出|来套|练习|一套|模拟|quiz)$/.test(before))))continue;
    if(!m[1]&&m[0]!==t&&!request.test(before))continue;
    const n=amount(m[1])||(kinds.length?1:size||(/一套|模拟卷|模拟考/.test(t)?5:1));
    if(n+kinds.length>maxItems)return {task:'quiz',count:n+kinds.length};
    kinds.push(...Array<Kind>(n).fill(kindMap[m[2]]));
  }
  const named=/quiz|测验|multiplechoice|questions?/.test(t)&&
    (create.test(t)||!!size||/^(?:来一套|一套)?(?:quiz|测验|multiplechoice)[.!。]*$/.test(t));
  if(!kinds.length&&(exam||named||/考考我|考我|练一练|出题|出几道|再练|随堂练习|testme/.test(t)||
    /(?:出|来|做|给我|生成|练)(?:一套|几|\d+|[一二两三四五六七八九十]+)?(?:道|个)?(?:类似|同类|新|练习|综合|模拟|测试)?题/.test(t))){
    const n=size||(/一套|测验|quiz|questions|模拟/.test(t)?5:1);
    if(n>maxItems)return {task:'quiz',count:n};
    kinds.push(...Array<Kind>(n).fill('single'));
  }
  if(kinds.length)return {task:'quiz',kinds,mode:exam?'exam':'practice',weak};
}

export function mastery(b:Block){
  const d=b.study;
  if(d?.type==='quiz'){
    const p=summary(d);
    return p.answered?d.answers.filter(a=>a.result?.correct&&!a.hinted&&!a.revising&&a.confidence!=='guess'&&a.confidence!=='unsure').length/p.answered:undefined;
  }
  if(d?.type==='flashcard'){
    const p=deckSummary(d);
    return p.reviewed?p.known/p.reviewed:undefined;
  }
  if(b.answer!==undefined)return b.rows[b.answer]?.[1]==='yes'?1:0;
}
export function overview(b:Block){
  const d=b.study;
  if(d?.type==='quiz'){
    const p=summary(d);
    const answered=d.mode==='exam'&&!d.submitted?d.answers.filter((a,i)=>ready(d.questions[i],a)).length:p.answered;
    return (d.mode==='exam'?'模拟考试':'练习')+' · 已答 '+answered+' / '+p.total;
  }
  if(d?.type==='flashcard'){
    const p=deckSummary(d);
    return p.total+' 张 · 待复习 '+p.due;
  }
  return '';
}
export function legacy(b:Block):QuizPack{
  const q:QuizQuestion={id:b.id,kind:'single',question:b.title,concept:b.topic||b.title.slice(0,50),options:b.rows.map(r=>r[0]),
    correct:[b.rows.findIndex(r=>r[1]==='yes')],answer:b.rows.find(r=>r[1]==='yes')?.[0]||'',hint:'',explanation:b.text,rubric:[],cite:b.cite};
  const pack=createQuiz([q]);
  if(b.answer!==undefined){
    const yes=b.answer===q.correct[0];
    pack.answers[0]={selected:[b.answer],text:'',result:{correct:yes,score:Number(yes),max:1}};
  }
  return pack;
}
export function fromQuestions(qs:QuizQuestion[]):FlashItem[]{
  return qs.map(q=>{
    const choices=q.kind==='match'?q.pairs?.map(([left])=>left)||[]:
      q.kind==='order'?questionOrder(q).map(i=>q.options[i]):q.options;
    const front=[q.question,...choices.map((opt,i)=>String.fromCharCode(65+i)+' · '+opt)].join('\n\n');
    return {id:uid(),front,concept:q.concept,hint:q.hint,back:[solutionText(q),q.explanation].filter(Boolean).join('\n\n'),cite:q.cite};
  });
}
export function fromBlocks(blocks:Block[]):FlashItem[]{
  return blocks.flatMap((b):FlashItem[]=>{
    if(b.study?.type==='quiz'){
      const pack=b.study;
      return fromQuestions(pack.questions.filter((_,i)=>pack.answers[i].result));
    }
    if(b.study?.type==='flashcard')return b.study.items.map(c=>({...c,id:uid()}));
    if(b.kind==='quiz')return b.answer!==undefined?fromQuestions(legacy(b).questions):[];
    const title=b.title||'板书',base={id:uid(),concept:b.topic||title,cite:b.cite,hint:''};
    if(b.kind==='table'&&b.rows.length>1)return [{...base,front:title,back:b.text||'对照各行的异同。',table:b.rows}];
    if(b.steps?.length)return [{...base,front:title,back:b.steps.map(row=>row.text).join('\n')}];
    if(b.rows.length)return b.rows.filter(row=>row.length>1).map(row=>({...base,id:uid(),front:title+' · '+row[0],back:row.slice(1).join(' · ')}));
    return b.text?[{...base,front:title,back:b.text}]:[];
  });
}
export const textOf=(input:unknown,n=1500)=>typeof input==='string'?input.trim().slice(0,n):'';
const list=(v:unknown,n=8)=>Array.isArray(v)?v.slice(0,n).map(t=>textOf(t,700)):[];
const grid=(v:unknown,h=16,w=6)=>Array.isArray(v)?v.slice(0,h).map(r=>list(r,w)):[];
export function itemCitation(a:Record<string,unknown>,pages:Record<string,Page>){
  const cite=references(a,pages)[0];
  if(cite)return cite;
  const quote=textOf(a.quote,350);
  if(quote.length<5)return;
  // Recover a misnumbered unique quote, never guess a page from a filename.
  const matches=Object.keys(pages).map(source=>references({source,quote},pages)[0]).filter(Boolean);
  return matches.length===1?matches[0]:undefined;
}
export function decodeQuestion(a:Record<string,unknown>,pages:Record<string,Page>):QuizQuestion|undefined{
  const kind=a.kind as Kind;
  if(!Object.hasOwn(quizTypes,kind))return;
  const question=textOf(a.question),options=list(a.options,8),pairs=grid(a.pairs,8,2);
  const indices=Array.isArray(a.correct)?a.correct:[];
  const correct=[...new Set(indices.filter((x):x is number=>Number.isInteger(x)&&x>=0&&x<options.length))];
  const q:QuizQuestion={kind,id:uid(),concept:textOf(a.concept,80)||question.slice(0,32),question,options,correct,pairs,
    answer:textOf(a.answer),rubric:list(a.rubric).filter(Boolean),hint:textOf(a.hint,360),explanation:textOf(a.explanation),cite:itemCitation(a,pages)};
  if(!question||!q.explanation)return;
  if(supportsRubric(q))return q.rubric.length&&q.answer?q:undefined;
  if(kind==='fill')return q.answer?q:undefined;
  if(kind==='match')return pairs.length>=2&&pairs.every(([a,b])=>a&&b)&&[0,1].every(i=>new Set(pairs.map(p=>p[i])).size===pairs.length)?q:undefined;
  if(correct.length!==indices.length||options.length<2||options.some(t=>!t)||new Set(options).size!==options.length)return;
  if(kind==='order')return correct.length===options.length?q:undefined;
  if(kind==='multiple')return correct.length>=2&&correct.length<options.length?q:undefined;
  return correct.length===1&&(kind!=='tf'||options.length===2)?q:undefined;
}
export function decodeCard(a:Record<string,unknown>,pages:Record<string,Page>):FlashItem|undefined{
  const front=textOf(a.front),back=textOf(a.back),table=grid(a.table);
  if(!front||!back)return;
  return {id:uid(),front,back,concept:textOf(a.concept,80)||front.slice(0,36),hint:textOf(a.hint),cite:itemCitation(a,pages),
    table:table.length>1&&table.every(r=>r.length===table[0].length&&r.length>1)?table:undefined};
}
export function studyBlock(study:NonNullable<Block['study']>,title:string):Block{
  const items=study.type==='quiz'?study.questions:study.items;
  const ref=items.flatMap(q=>q.cite?[q.cite]:[]);
  return {id:uid(),study,title,kind:study.type==='quiz'?'quiz':'note',view:'page',x:0,y:0,rows:[],target:'',text:'',
    cite:ref[0],refs:ref,topic:items[0]?.concept};
}
export function scopePages(raw:string,pages:Record<string,Page>,doc?:string){
  const numbers=[...raw.matchAll(/(?:lecture|lec|L)[\s_.-]*0*(\d{1,3})(?!\d)|第\s*(\d+)\s*讲/gi)].map(m=>Number(m[1]||m[2]));
  const range=raw.match(/(?:lecture|lec|L)\s*(\d{1,3})\s*(?:到|至|[-~–])\s*(?:lecture|lec|L)?\s*(\d{1,3})(?!\d)/i);
  if(range){
    const lo=Math.min(+range[1],+range[2]),hi=Math.max(+range[1],+range[2]);
    for(let n=lo;n<=hi;n++)numbers.push(n);
  }
  const names=new Set(numbers.map(n=>'L'+String(n).padStart(2,'0')));
  const filterByName=names.size&&Object.values(pages).some(p=>/^L\d+$/.test(lectureLabel(p.name)));
  return doc||filterByName?Object.fromEntries(Object.entries(pages).filter(([,p])=>doc?p.doc===doc:names.has(lectureLabel(p.name)))):pages;
}
