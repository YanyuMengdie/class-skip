import type {Cite} from './lesson';

export const quizTypes={
  single:'单选题', multiple:'多选题', tf:'判断题', fill:'填空题', short:'简答题',
  case:'案例分析',design:'实验设计',match:'配对题',order:'排序题',
};
export type QuizQuestion={
  id:string;kind:keyof typeof quizTypes;question:string;concept:string;
  options:string[];correct:number[];answer:string;rubric:string[];explanation:string;
  hint:string;cite?:Cite;pairs?:string[][];
};
export type QuizGrade={hits:boolean[];feedback:string};
export type QuizMode='practice'|'exam';
export type Confidence='guess'|'unsure'|'sure';
export type QuizResult={score:number;max:number;correct:boolean;hits?:boolean[];feedback?:string};
export type QuizAnswer={
  selected:number[];text:string;confidence?:Confidence;hinted?:boolean;skipped?:boolean;
  revising?:boolean;result?:QuizResult;
};
type Attempt={
  index:number;at:number;mode:QuizMode;answer:string;confidence?:Confidence;hinted?:boolean;
  revising?:boolean;result:QuizResult;
};
export type QuizPack={
  type:'quiz';questions:QuizQuestion[];mode:QuizMode;current:number;answers:QuizAnswer[];
  history:Attempt[];report?:boolean;submitted?:number;
};

export function createQuiz(questions:QuizQuestion[],mode:QuizMode='practice'):QuizPack{
  return {type:'quiz',questions,mode,current:0,answers:questions.map(()=>({selected:[],text:''})),history:[]};
}
export function supportsRubric(q:QuizQuestion){
  return q.kind==='case'||q.kind==='short'||q.kind==='design';
}
export function optionsFor(q:QuizQuestion){
  return q.kind==='tf'&&!q.options.length?['正确','错误']:q.options;
}
function expected(q:QuizQuestion){
  if(q.kind==='match')return (q.pairs||[]).map((_,i)=>i);
  if(q.kind==='order'&&q.correct.length===0)return q.options.map((_,i)=>i);
  return q.correct;
}

// A stable, non-answer permutation keeps matching and ordering usable after reopening the room.
export function questionOrder(q:QuizQuestion){
  const source=expected(q);
  const out=source.slice();
  let seed=2166136261;
  for(const c of q.id+q.question)seed=Math.imul(seed^c.charCodeAt(0),16777619);
  for(let i=out.length-1;i>0;i--){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const j=seed%(i+1);
    [out[i],out[j]]=[out[j],out[i]];
  }
  if(out.length>1&&out.every((v,i)=>v===source[i]))out.push(out.shift()!);
  return out;
}

function formatSelected(q:QuizQuestion,selected:number[]){
  if(q.kind==='match')return (q.pairs||[]).map(([term],i)=>term+' → '+(q.pairs?.[selected[i]]?.[1]??'未配对')).join('；');
  const opts=optionsFor(q);
  return selected.map(i=>opts[i]).filter(Boolean).join(q.kind==='order'?' → ':'、');
}
export function responseText(q:QuizQuestion,a:QuizAnswer){
  return a.text.trim()||formatSelected(q,a.selected);
}
export function solutionText(q:QuizQuestion){
  if(supportsRubric(q))return q.answer||q.rubric.join('；');
  if(q.kind==='fill')return q.answer.split('|').map(x=>x.trim()).join(' / ');
  return formatSelected(q,expected(q))||q.answer;
}
export function ready(q:QuizQuestion,a:QuizAnswer){
  if(supportsRubric(q)||q.kind==='fill')return !!a.text.trim();
  if(q.kind==='match'||q.kind==='order'){
    const n=q.kind==='match'?q.pairs?.length||0:q.options.length;
    return n>=2&&a.selected.length===n&&new Set(a.selected).size===n&&
      Array.from(a.selected).every(i=>Number.isInteger(i)&&i>=0&&i<n);
  }
  return a.selected.length>0&&(q.kind==='multiple'||a.selected.length===1)&&
    new Set(a.selected).size===a.selected.length&&a.selected.every(i=>Number.isInteger(i)&&!!optionsFor(q)[i]);
}
export function needsReview(a:QuizAnswer){
  return !!a.result&&(!a.result.correct||!!a.hinted||a.confidence==='guess'||a.confidence==='unsure');
}
export function summary(pack:QuizPack){
  const weak:QuizQuestion[]=[],wrong:QuizQuestion[]=[];
  let answered=0,correct=0;
  pack.questions.forEach((q,i)=>{
    const a=pack.answers[i];
    if(!a?.result)return;
    answered++;
    if(a.result.correct)correct++;
    else wrong.push(q);
    if(needsReview(a))weak.push(q);
  });
  return {total:pack.questions.length,answered,correct,weak,wrong,
    complete:!!pack.submitted||(answered>0&&answered===pack.questions.length)};
}

function normal(value:string){
  return value.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
}
export function evaluate(q:QuizQuestion,a:QuizAnswer,grade?:QuizGrade):QuizResult{
  if(!ready(q,a))throw Error('请先完成作答。');
  if(supportsRubric(q)){
    if(!grade||!grade.hits?.length||grade.hits.length!==q.rubric.length||grade.hits.some(v=>typeof v!=='boolean'))
      throw Error('评分结果与评分点数量不一致，请再次提交。');
    const score=grade.hits.filter(Boolean).length,max=q.rubric.length;
    return {score,max,correct:score===max,hits:grade.hits,feedback:grade.feedback};
  }
  let correct:boolean;
  if(q.kind==='fill')correct=q.answer.split('|').map(normal).includes(normal(a.text));
  else{
    const key=expected(q);
    correct=key.length===a.selected.length&&key.every((v,i)=>
      q.kind==='multiple'?a.selected.includes(v):a.selected[i]===v);
  }
  return {score:Number(correct),max:1,correct};
}

// Grade into an immutable snapshot. If any request fails the caller retains all
// drafts and can retry without recording partial exam scores as completed.
export async function submitQuiz(pack:QuizPack,grade:(q:QuizQuestion,text:string)=>Promise<QuizGrade>,
  progress?:(index:number)=>void){
  const answers=pack.answers.slice(),attempts:Attempt[]=[];
  const exam=pack.mode==='exam'&&!pack.submitted;
  for(let index=0;index<pack.questions.length;index++){
    if(!exam&&pack.current!==index)continue;
    const original=pack.questions[index],a=answers[index];
    if(a.result||!ready(original,a))continue;
    const answer=responseText(original,a);
    const q=supportsRubric(original)&&!original.rubric.length?
      {...original,rubric:['回答覆盖参考答案中的关键点']}:original;
    if(supportsRubric(q))progress?.(index);
    const result=evaluate(q,a,supportsRubric(q)?await grade(q,answer):undefined);
    answers[index]={...a,result,skipped:false};
    attempts.push({index,at:Date.now(),mode:exam?'exam':'practice',answer,result,
      confidence:a.confidence,hinted:a.hinted,revising:a.revising});
  }
  const next:QuizPack={...pack,answers,history:pack.history.concat(attempts)};
  if(exam){next.submitted=Date.now();next.report=true;}
  return {next,attempts};
}

export function reviseAnswer(pack:QuizPack,index:number):QuizPack{
  const answers=pack.answers.slice();
  const prev=answers[index];
  const writing=supportsRubric(pack.questions[index]);
  answers[index]={selected:[],text:writing?prev.text:'',revising:true};
  return {...pack,answers,current:index,report:false};
}

// Review outcomes should not mistake seeing an answer and immediately
// resubmitting it for recalling it independently.
export function progressReport(pack:QuizPack,previous:QuizPack[]=[]){
  const mastered:string[]=[],assisted:string[]=[],improved:string[]=[],uncertain:string[]=[],omitted:string[]=[];
  const key=(q:QuizQuestion)=>q.concept.trim()||q.question;
  pack.questions.forEach((q,index)=>{
    const a=pack.answers[index],name=key(q);
    if(!a.result)omitted.push(name);
    else if(!a.result.correct||a.confidence==='guess'||a.confidence==='unsure')uncertain.push(name);
    else if(a.hinted||a.revising)assisted.push(name);
    else mastered.push(name);
    if(!a.result?.correct)return;
    const prior=pack.history.some(x=>x.index===index&&!x.result.correct)||
      previous.some(p=>p!==pack&&p.questions.some((item,i)=>
        p.answers[i]?.result?.correct===false&&normal(item.question)===normal(q.question)&&item.cite?.doc===q.cite?.doc));
    if(prior)improved.push(name);
  });
  return {mastered,assisted,improved,uncertain,omitted};
}
