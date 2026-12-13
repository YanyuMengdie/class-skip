import {describe,expect,it} from 'vitest';
import type {TextContent} from 'pdfjs-dist/types/src/display/api';
import {highlightBoxes,selectedText,textRuns} from './lectureViewerGeometry';

function item(str:string,x:number,y:number,width:number){
  return {str,transform:[10,0,0,10,x,y],width,height:10,fontName:'A',dir:'ltr',hasEOL:false};
}
const text:TextContent={items:[item('TEST',10,80,40),item('page',50,80,40),item('New',10,20,30)],styles:{},lang:null};
const page={width:100,height:100,convertToViewportPoint:(x:number,y:number)=>[x,100-y]};

describe('lecture viewer coordinates',()=>{
  it('highlights a wrapped quote across items without requiring identical whitespace or case',()=>{
    const runs=textRuns(text,page);
    const result=highlightBoxes(runs,'st \u00adPa');
    expect(result).toHaveLength(2);
    expect(result[0].x).toBeCloseTo(.3);
    expect(result[0].w).toBeCloseTo(.2);
    expect(result[1].x).toBeCloseTo(.5);
    expect(result[1].w).toBeCloseTo(.2);
    expect(highlightBoxes(runs,'absent')).toEqual([]);
    expect(highlightBoxes(runs,'')).toEqual([]);
  });
  it('restricts the text excerpt to the selected region',()=>{
    const runs=textRuns(text,page);
    expect(selectedText(runs,{x:0,y:0,w:.49,h:.5})).toBe('TEST');
    expect(selectedText(runs,{x:0,y:.5,w:1,h:.5})).toBe('New');
    expect(selectedText(runs,{x:0,y:0,w:1,h:1})).toBe('TEST page New');
    expect(selectedText(runs,{x:.6,y:.5,w:.35,h:.45})).toBe('');
  });
  it('correctly rotates the text geometry with the viewport',()=>{
    const runs=textRuns(text,{...page,convertToViewportPoint:(x,y)=>[y,x]});
    const [a]=highlightBoxes(runs,'ST');
    expect(a.y).toBeCloseTo(.3);
    expect(a.h).toBeCloseTo(.2);
    expect(selectedText(runs,{x:.5,y:0,w:.5,h:.49})).toBe('TEST');
  });
});
