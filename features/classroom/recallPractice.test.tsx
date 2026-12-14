import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe, expect, it} from 'vitest';
import {emptyRoom, type Material} from './lesson';
import {demoRecall} from './recallModel';
import {RecallPractice} from './RecallPractice';
import {addRecallSet, clues, feedback, recallExcerpts, showSuffix, solved} from './recallPracticeModel';

const doc:Material={id:'lecture7',name:'L07.pdf',count:5,enabled:true};
const pages=['first page','second page','', 'fourth page','last page'];
const [map]=demoRecall;
const answer={value:'',checked:false,hint:0};
const first=map.branches[0];
const view=(props:Partial<React.ComponentProps<typeof RecallPractice>>={})=>renderToStaticMarkup(
  <RecallPractice room={{...emptyRoom(),docs:[doc]}} notes="" pageId="abc" read={async()=>undefined}
    language="zh" save={()=>{}} open={()=>{}} close={()=>{}} {...props}/>
);

describe('classroom self-recall UI',()=>{
  it('keeps real page numbers, skips blank pages and excludes the rest of a selected lecture',()=>{
    const scoped=recallExcerpts(doc,pages,2,4,'first page');
    expect(Object.keys(scoped).sort()).toEqual(['D1P2','D1P4']);
    expect(scoped.D1P4).toEqual({doc:doc.id,name:doc.name,page:4,text:'fourth page'});
    expect(Object.keys(recallExcerpts(doc,pages,4,4,''))).toEqual(['D1P4']);
  });

  it('never falls back to other sources for disabled, empty or invalid ranges',()=>{
    for(const [a,b] of [[0,1],[1,6],[3,3],[2,1],[1.1,2],[NaN,3]])
      expect(()=>recallExcerpts(doc,pages,a,b,'')).toThrow();
    expect(()=>recallExcerpts({...doc,enabled:false},pages,1,5,'')).toThrow();
  });

  it('starts from a single selected source or the local demo',()=>{
    const room={...emptyRoom(),docs:[doc,{...doc,id:'hidden',name:'hidden.pdf',enabled:false}]};
    expect(view({room})).toContain('L07.pdf');
    expect(view({room,notes:'some handout'})).toContain('我的复习讲义 · 当前页');
    expect(view({room})).not.toContain('hidden.pdf');
    expect(view({room:emptyRoom()})).toContain('试试本地示例');
    expect(view({room:emptyRoom()})).not.toContain('生成回忆图');
  });

  it('keeps single-branch hints separate from the answer key until a reveal',()=>{
    expect(feedback(map,0,answer)).toBe('');
    const steps=clues(first);
    expect(steps.length).toBe(3);
    expect(steps.slice(0,-1).join('')).not.toContain(first.answer);
    expect(feedback(map,0,{...answer,hint:steps.length})).toContain(first.answer);
    expect(feedback(map,0,{...answer,checked:true,value:map.branches[1].answer})).toContain('另一条线索');
    expect(solved(first,{...answer,checked:true,value:'Empathy'})).toBe(true);
    expect(showSuffix(first,'共情')).toBe(true);
    expect(showSuffix(first,'共情训练')).toBe(false);
    expect(showSuffix(first,'Empathy')).toBe(false);
  });

  it('does not leak aliases, reference answers or quote text and keeps earlier progress on new sets',()=>{
    const cite={name:doc.name,doc:doc.id,page:4,quote:'secret answer'};
    const old=addRecallSet(undefined,[{...map,cite,refs:[cite,{...cite,page:5}]}],'本页讲义');
    const html=view({state:old});
    expect(html).toContain('打开原文 L07.pdf 第 4 页');
    expect(html).toContain('打开原文 L07.pdf 第 5 页');
    expect(html).toContain(first.clue);
    for(const secret of [first.answer,first.hint,...first.aliases,cite.quote])expect(html).not.toContain(secret);
    old.sets[0].answers[0][0]={...answer,value:'Empathy',checked:true};
    const next=addRecallSet(old,demoRecall,'示例');
    expect(next.sets[0].answers[0][0]).toEqual(answer);
    expect(view({state:{...next,current:1}})).toContain('正确 · 共情训练');
    expect(next.sets[1].answers[0][1]).toEqual(answer);
  });
});
