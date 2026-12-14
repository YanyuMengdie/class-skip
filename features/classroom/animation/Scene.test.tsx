import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe,expect,it} from 'vitest';
import Scene from './Scene';
import type {AnimatedLesson,SceneNode} from './types';

const node=(id:string,icon:SceneNode['icon'],x:number,y=50):SceneNode=>({
  id,label:id,icon,x,y,tone:'teal'
});
const narration={look:'看球的位置',explain:'移球',plain:'看看球去了哪里'};
const lesson:AnimatedLesson={title:'找球',steps:[
  {...narration,name:'放球',nodes:[node('眼睛','eye',15),node('红球','ball',50),node('盒子','box',85)],
    links:[{from:'眼睛',to:'红球',label:'看见'}]},
  {...narration,name:'移球',nodes:[node('红球','ball',30,22),node('小禾','person',65,65)],
    links:[{from:'小禾',to:'红球',label:'寻找'}]}
]};
const frame=(index:number,t:number)=>renderToStaticMarkup(<Scene lesson={lesson} index={index} t={t}/>);
const labels=(svg:string)=>[...svg.matchAll(/<text [^>]*>([^<]*)<\/text>/g)].map(m=>m[1]).sort();

describe('animated classroom scene',()=>{
  it('starts with an illustrated scene, continues the last frame and can seek backwards',()=>{
    expect(labels(frame(0,0))).toEqual(expect.arrayContaining(['眼睛','红球','盒子']));
    const end=labels(frame(0,1));
    expect(labels(frame(1,0))).toEqual(end);
    expect(labels(frame(1,1))).toEqual(['红球','小禾','寻找'].sort());
    expect(labels(frame(1,0))).toEqual(end);
    expect(frame(1,.36)).toContain('translate(');
    for(const t of [0,.1,.3,.49,.5,.8,.999,1]){
      expect(frame(1,t)).not.toMatch(/NaN|undefined|Infinity/);
    }
  });
  it('isolates SVG definitions and renders model strings only as text',()=>{
    const data={...lesson,steps:[{...lesson.steps[0],nodes:[node('<script>','text',50)],links:[]}]};
    const html=renderToStaticMarkup(<><Scene lesson={data} index={0} t={1}/><Scene lesson={data} index={0} t={1}/></>);
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>');
    const ids=[...html.matchAll(/ id="([^"]+)"/g)].map(m=>m[1]);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
