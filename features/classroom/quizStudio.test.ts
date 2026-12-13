import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe,expect,it,vi} from 'vitest';
import {QuizStudio} from './QuizStudio';
import {createQuiz,evaluate,needsReview,progressReport,questionOrder,ready,responseText,
  reviseAnswer,solutionText,submitQuiz,summary,type QuizPack,type QuizQuestion} from './quizStudioModel';

const single:QuizQuestion={
  id:'q1',kind:'single',concept:'辨析概念',question:'哪一个正确？',options:['选项一','选项二'],correct:[1],
  answer:'选项二',rubric:[],explanation:'这段解析应在提交后显示',hint:'先试着排除',
  cite:{doc:'doc',name:'原文.pdf',page:14,quote:'核对讲义'},
};
const essay:QuizQuestion={...single,id:'q2',kind:'case',concept:'应用概念',question:'你会怎样解释这个案例？',
  options:[],correct:[],answer:'样例答案',rubric:['指出变量','说明依据']};
const fill:QuizQuestion={...single,id:'q3',kind:'fill',options:[],correct:[],answer:'PFC|前额叶'};
const choice=(...selected:number[])=>({text:'',selected});
const mark=async()=>({hits:[true,false],feedback:'还可以补充依据'});
function render(pack:QuizPack){
  return renderToStaticMarkup(React.createElement(QuizStudio,{pack,update:vi.fn(),open:vi.fn(),ask:vi.fn(),
    cards:vi.fn(),grade:mark,record:vi.fn()}));
}

describe('课堂题组',()=>{
  it('grades multiple answers as a set and rejects missing, repeated and out-of-range options',()=>{
    const q:QuizQuestion={...single,kind:'multiple',options:['甲','乙','丙'],correct:[0,2]};
    expect(evaluate(q,choice(2,0)).correct).toBe(true);
    expect(evaluate(q,choice(0)).correct).toBe(false);
    expect(evaluate(q,choice(0,1,2)).correct).toBe(false);
    expect(ready(q,choice(0,0))).toBe(false);
    expect(ready(q,choice(-1))).toBe(false);
    expect(solutionText(q)).toBe('甲、丙');
    expect(responseText(q,choice(2))).toBe('丙');
  });

  it('matches fill aliases with width and case normalization and supplies true/false options',()=>{
    for(const text of ['前额叶',' pＦＣ '])expect(evaluate(fill,{text,selected:[]}).correct).toBe(true);
    expect(ready(fill,{text:' ',selected:[]})).toBe(false);
    expect(evaluate(fill,{text:'PC',selected:[]}).correct).toBe(false);
    const q:QuizQuestion={...single,kind:'tf',correct:[0],options:[]};
    expect(solutionText(q)).toBe('正确');
    expect(evaluate(q,choice(1)).correct).toBe(false);
  });

  it('keeps matching and ordering choices stable across reloads without presenting the answer sequence',()=>{
    const order:QuizQuestion={...single,kind:'order',options:['乙','丙','甲'],correct:[2,0,1]};
    const match:QuizQuestion={...single,kind:'match',options:[],correct:[],pairs:[['A','甲'],['B','乙'],['C','丙']]};
    for(const q of [order,match]){
      const positions=questionOrder(q);
      expect(positions).toEqual(questionOrder(JSON.parse(JSON.stringify(q))));
      expect(evaluate(q,choice(...positions)).correct).toBe(false);
      expect(ready(q,choice(2,0))).toBe(false);
      expect(ready(q,choice(2,0,0))).toBe(false);
      expect(ready(q,choice(2,-1,0))).toBe(false);
    }
    expect(solutionText(order)).toBe('甲 → 乙 → 丙');
    expect(solutionText(match)).toBe('A → 甲；B → 乙；C → 丙');
    expect(evaluate(match,choice(0,1,2)).correct).toBe(true);
    expect(evaluate(order,choice(2,0,1)).correct).toBe(true);
  });

  it('commits one practice question only and records uncertainty separately from accuracy',async()=>{
    const pack=createQuiz([single,essay]);
    pack.answers[0]={...choice(1),confidence:'guess'};
    pack.answers[1].text='草稿';
    const grade=vi.fn(mark);
    const {next,attempts}=await submitQuiz(pack,grade);
    expect(grade).not.toHaveBeenCalled();
    expect(attempts).toHaveLength(1);
    expect(summary(next)).toEqual({total:2,answered:1,correct:1,weak:[single],wrong:[],complete:false});
    expect(next.answers[1].text).toBe('草稿');
    expect(pack.answers[0].result).toBeUndefined();
    expect(needsReview({...next.answers[0],confidence:'sure',hinted:true})).toBe(true);
    expect((await submitQuiz(next,grade)).attempts).toHaveLength(0);
  });

  it('hands in an exam atomically and omits skipped questions from wrong answers',async()=>{
    const pack=createQuiz([single,essay,fill],'exam');
    pack.answers[0]=choice(1);pack.answers[1].text='我的答案';pack.answers[2].skipped=true;
    await expect(submitQuiz(pack,async()=>{throw Error('暂时无法批改');})).rejects.toThrow('暂时无法批改');
    expect(pack.history).toEqual([]);
    expect(pack.answers.every(v=>!v.result)).toBe(true);
    expect(pack.answers[1].text).toBe('我的答案');
    const {next,attempts}=await submitQuiz(pack,mark);
    expect(next.submitted).toBeTruthy();
    expect(next.report).toBe(true);
    expect(attempts.map(a=>a.answer)).toEqual(['选项二','我的答案']);
    expect(next.answers[1].result).toMatchObject({score:1,max:2,correct:false,hits:[true,false]});
    expect(summary(next)).toMatchObject({answered:2,correct:1,complete:true,wrong:[essay]});
    expect(progressReport(next).omitted).toHaveLength(1);
  });

  it('does not rewrite the exam score when a learner later corrects an answer',async()=>{
    const pack=createQuiz([single],'exam');
    pack.answers[0]=choice(0);
    const {next:first}=await submitQuiz(pack,mark);
    const retry=reviseAnswer(first,0);
    retry.answers[0].selected=[1];
    const {next}=await submitQuiz(retry,mark);
    expect(summary(next).correct).toBe(1);
    expect(render({...next,report:true})).toContain('交卷时得分 0 / 1');
    expect(render(next)).toContain('考后订正');
    expect(next.history.map(h=>h.mode)).toEqual(['exam','practice']);
  });

  it('validates subjective rubric scores before saving a new attempt',async()=>{
    for(const kind of ['case','design','short'] as const){
      const pack=createQuiz([{...essay,kind}]);
      pack.answers[0].text='答题';
      await expect(submitQuiz(pack,async()=>({hits:[true],feedback:''}))).rejects.toThrow('评分点');
      const {next}=await submitQuiz(pack,mark);
      const retry=reviseAnswer(next,0);
      expect(retry.answers[0].text).toBe('答题');
      expect(retry.answers[0].result).toBeUndefined();
    }
  });

  it('distinguishes corrections from independent retrieval and keeps the previous answer',async()=>{
    const pack=createQuiz([single]);
    pack.answers[0]=choice(0);
    const {next:first}=await submitQuiz(pack,mark);
    const retry=reviseAnswer(first,0);
    retry.answers[0].selected=[1];
    const {next}=await submitQuiz(retry,mark);
    expect(next.history.map(attempt=>attempt.answer)).toEqual(['选项一','选项二']);
    expect(progressReport(next)).toMatchObject({assisted:['辨析概念'],mastered:[],improved:['辨析概念']});
    const fresh=createQuiz([single]);
    fresh.answers[0]=choice(1);
    const {next:recalled}=await submitQuiz(fresh,mark);
    expect(progressReport(recalled,[first])).toMatchObject({assisted:[],mastered:['辨析概念'],improved:['辨析概念']});
  });

  it('does not leak answers, references, grading controls or hints during the exam',async()=>{
    const pack=createQuiz([single,essay],'exam');
    pack.answers[0]=choice(1);
    pack.answers[1].text='作答';
    const html=render(pack);
    for(const hidden of [single.explanation,'原文.pdf','正确选项','给我提示','答对了','做成记忆卡','参考答案']){
      expect(html).not.toContain(hidden);
    }
    expect(html).toContain('交卷');
    expect(render({...pack,current:1})).not.toContain('指出变量');
    const {next}=await submitQuiz(pack,mark);
    expect(render({...next,report:false})).toContain('原文.pdf');
    const reviewed=render({...next,current:1,report:false});
    expect(reviewed).toContain('指出变量');
    expect(reviewed).toContain('还可以补充依据');
  });
});
