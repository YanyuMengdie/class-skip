import {scopeKey,type Round} from '../review/practice/model';
import {optionsFor,quizTypes,solutionText,type QuizQuestion} from './quizStudioModel';
import type {Material} from './lesson';

// The reader's shared bank accepts one best option. For non-choice exercises
// provide an explicit comparison between the submitted and reference answers.
export function bankRound(owner:string,docs:Material[],q:QuizQuestion,answer:string,
  correct:boolean,guessed:boolean,id:string,at:number):Round|undefined{
  if(!q.cite||!answer.trim()||correct&&guessed)return;
  const {doc,page,quote}=q.cite;
  const source=docs.find(d=>d.id===doc);
  const docId=source?.sessionId;
  if(!source||!docId||docId.startsWith('local:')!==(owner==='local')||
    !Number.isInteger(page)||page<1||page>source.count||!quote?.trim())return;

  const native=q.kind==='single'||q.kind==='tf';
  let options=optionsFor(q),correctIndex=q.correct[0],index=options.indexOf(answer);
  if(native){
    if(index<0||!options[correctIndex]||correct!==(index===correctIndex))return;
  }else{
    const target=solutionText(q);
    if(!target||(!correct&&answer===target))return;
    correctIndex=1;
    index=correct?1:0;
    options=[correct?'暂时想不起来':answer,target];
  }
  const reasons=options.map((_,i)=>i===correctIndex?'参考答案':native?'请核对下方解析。':'这次作答未覆盖全部要求，请对照参考答案。');
  const section='复习教室 · '+quizTypes[q.kind]+(native?'':' · 答案对照');
  const item={
    docId,name:source.name,concept:q.concept||q.question,quote,page,section,reasons,
    question:q.question,options,correctIndex,
    explanation:(native?'':'原题为'+quizTypes[q.kind]+'，此处仅对照作答与参考答案。课堂作答为「'+answer+'」。\n\n')+q.explanation,
  };
  return {id:'classroom-'+id,createdAt:at,scope:scopeKey([docId]),items:[item],answers:{0:{index,at}}};
}
