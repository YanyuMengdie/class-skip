import {useCallback} from 'react';
import {savePracticeRound} from '../review/practice/store';
import type {Material} from './lesson';
import type {QuizQuestion} from './quizStudioModel';
import {bankRound} from './quizBankModel';

export function useQuizBank(owner:string,docs:Material[],onError:(msg:string)=>void){
  return useCallback((q:QuizQuestion,answer:string,correct:boolean,guessed:boolean)=>{
    const round=bankRound(owner,docs,q,answer,correct,guessed,crypto.randomUUID(),Date.now());
    if(!round)return;
    void savePracticeRound(owner,round).catch(()=>{
      onError('已保留课堂作答，但错题本写入失败。请检查浏览器存储。');
    });
  },[owner,docs,onError]);
}
