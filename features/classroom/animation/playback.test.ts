import {describe,expect,it} from 'vitest';
import {blankPage,collectTurns,pinItem,recallText} from '../notebook';
import {animateAnswer,asksForAnimation} from './requests';
import {motionTime,playback,readingTime,start} from './playback';
import type {AnimationEntry} from './types';

const step={name:'开始',look:'看看球在哪里',plain:'像收好一件玩具',explain:'小禾看到球在盒子里'};
const toggle={type:'toggle',count:3} as const;
const end={type:'tick',count:3,amount:1} as const;

describe('animation player',()=>{
  it('gives the user time to look and to read both captions',()=>{
    expect(motionTime(.06)).toBe(0);
    expect(motionTime(.9)).toBe(1);
    expect(readingTime(step,false)).toBeGreaterThanOrEqual(13000);
    expect(readingTime(step,true)).toBeGreaterThan(readingTime(step,false));
  });
  it('advances, pauses without jumping and stops after the last step',()=>{
    const run=playback(start,toggle);
    const paused=playback(run,{type:'pause'});
    expect(playback(paused,end)).toBe(paused);
    const last=playback(playback(playback(paused,toggle),end),end);
    expect(last).toMatchObject({index:2,playing:true});
    const done=playback(last,end);
    expect(done).toMatchObject({index:2,playing:false,fraction:1});
    expect(playback(done,toggle)).toEqual(run);
  });
  it('stays on a manually chosen or rephrased step until continued',()=>{
    const chosen=playback(start,{type:'go',index:1});
    const rephrased=playback(playback(chosen,end),{type:'rephrase'});
    expect(rephrased).toMatchObject({index:1,playing:true,alternate:true,fraction:0});
    const stop=playback(rephrased,end);
    expect(stop).toMatchObject({index:1,playing:false});
    expect(playback(stop,toggle)).toMatchObject({index:2,playing:true,alternate:false});
  });
  it('suspends the timeline for a hands-on experiment',()=>{
    const manual=playback(playback(start,toggle),{type:'explore',step});
    expect(playback(manual,end)).toMatchObject({exploration:step,playing:false});
    expect(playback(manual,toggle)).toEqual(playback(start,toggle));
  });
});

describe('classroom animation requests',()=>{
  it.each(['请用动画讲解这个概念','做一段动画给我看','把这个过程画成动画','animate this example'])('opens the creator for %s',text=>{
    expect(asksForAnimation(text)).toBe(true);
  });
  it.each(['请用白话讲','不要做动画','刚才的动画讲解是什么意思？','关于「如何用动画讲解」，还有个问题','这段动画里球在哪？'])('keeps %s in chat',text=>{
    expect(asksForAnimation(text)).toBe(false);
  });
  it('preselects the requested turn only',()=>{
    const turns=collectTurns([{role:'user',text:'上一题'},{role:'teacher',text:'别的回答'},
      {role:'user',text:'球在哪儿？'},{role:'teacher',text:step.explain}]);
    expect(animateAnswer(turns.get(3))).toEqual({kind:'create',turn:{title:'球在哪儿？',text:step.explain,source:2}});
  });
  it('pins once and includes only the saved explanation in recall',()=>{
    const card:AnimationEntry={type:'animation',id:'id',title:'找球',clip:{kind:'lesson',origin:'自选主题',
      lesson:{title:'找球',steps:[{...step,nodes:[],links:[]}]}}};
    const saved=pinItem(blankPage('lecture'),card);
    expect(pinItem(saved,card)).toBe(saved);
    expect(recallText(JSON.parse(JSON.stringify(saved)),[])).toBe('找球\n'+step.explain);
  });
});
