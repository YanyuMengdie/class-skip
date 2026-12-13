import {describe,expect,it} from 'vitest';
import {currentLayout,followSource,includeVisible,moveTo,panes,position,proportions,withPane,type Desk,type Layout} from './lectureDesk';
import {emptyRoom,type Block,type Page,type Room} from './lesson';

const a={id:'a',name:'L06.pdf',count:2,enabled:true};
const b={id:'b',name:'L09.pdf',count:3,enabled:true};
const off={id:'off',name:'unchecked.pdf',count:1,enabled:false};
const docs=[a,off,b];
const books=[{doc:a,pages:['intro','  trial\n one ']},{doc:b,pages:['intro','', 'trial two']}];
const slide:Block={id:'s',kind:'note',title:'',text:'',rows:[],view:'page',target:'',x:0,y:0};
const desk:Desk={primary:a.id,follow:true,positions:{
  a:{page:2,zoom:1.5,quote:'trial one'},b:{page:3,zoom:1.25},
}};
const room=():Room=>({...emptyRoom(),docs,desk});
const crop={doc:b.id,name:b.name,page:2,text:'',image:'data:image/jpeg;base64,AAAA'};

describe('lecture desk layout',()=>{
  it('opens the reader only when there is a lecture and respects explicit layouts',()=>{
    expect(currentLayout(emptyRoom())).toBe('talk');
    expect(currentLayout({...emptyRoom(),board:[slide],desk:{layout:'three'}})).toBe('old');
    expect(currentLayout(room())).toBe('read');
    expect(currentLayout({...room(),board:[slide]})).toBe('three');
    for(const layout of Object.keys(panes) as Layout[]){
      expect(currentLayout({...room(),desk:{layout}})).toBe(layout);
      expect(proportions[layout]).toHaveLength(panes[layout].length);
      expect(proportions[layout].reduce((a,b)=>a+b,0)).toBe(100);
    }
  });
  it('reveals a requested pane while preserving open panes and reading positions',()=>{
    const talk=room();
    talk.desk={...desk,layout:'talk'};
    expect(withPane(talk,'talk')).toBe(talk);
    const read=withPane(talk,'reader');
    expect(currentLayout(read)).toBe('read');
    expect(withPane(read,'board').desk).toEqual({...desk,layout:'three'});
    const old=withPane(talk,'board');
    expect(currentLayout(old)).toBe('old');
    expect(currentLayout(withPane(old,'reader'))).toBe('three');
  });
});

describe('lecture navigation',()=>{
  it('recalls page and zoom per lecture, clears stale quotes and can return to the previous passage',()=>{
    expect(position({},a.id)).toEqual({page:1,zoom:1});
    const tab=moveTo(desk,docs,b.id);
    expect(position(tab,b.id)).toEqual({page:3,zoom:1.25});
    expect(tab.follow).toBe(false);
    const jump=moveTo(desk,docs,b.id,1,'intro');
    expect(jump.previous).toEqual({doc:a.id,page:2,quote:'trial one'});
    const prev=jump.previous!;
    const back=moveTo(jump,docs,prev.doc,prev.page,prev.quote);
    expect(position(back,a.id)).toEqual(desk.positions!.a);
    expect(position(back,b.id)).toEqual({page:1,zoom:1.25,quote:'intro'});
    const next=moveTo(back,docs,a.id,1);
    expect(position(next,a.id)).toEqual({page:1,zoom:1.5});
    expect(next.previous).toEqual(prev);
    expect(position(back,a.id).quote).toBe('trial one');
  });
  it('ignores nonexistent targets and invalid pages without changing navigation state',()=>{
    expect(moveTo(desk,docs,'missing',1)).toBe(desk);
    for(const page of [0,-1,1.5,3,NaN])expect(moveTo(desk,docs,a.id,page)).toBe(desk);
    expect(moveTo(desk,docs,a.id,1,undefined,'secondary')).toBe(desk);
  });
  it('swaps compared documents instead of duplicating the other pane',()=>{
    const paired=moveTo(desk,docs,b.id,undefined,undefined,'secondary');
    expect(paired.previous).toBeUndefined();
    const swapped=moveTo(paired,docs,b.id);
    expect(swapped).toMatchObject({primary:b.id,secondary:a.id,positions:desk.positions});
    const restored=moveTo(swapped,docs,b.id,undefined,undefined,'secondary');
    expect(restored).toMatchObject({primary:a.id,secondary:b.id,positions:desk.positions});
  });
  it('follows citations on the matching side only until a manual navigation or hidden reader',()=>{
    const cite={doc:b.id,name:b.name,page:1,quote:'intro'};
    const r={...room(),desk:{...desk,secondary:b.id}};
    const next=followSource(r,cite);
    expect(next.desk).toMatchObject({primary:a.id,secondary:b.id,follow:true,
      positions:{a:desk.positions!.a,b:{page:1,zoom:1.25,quote:'intro'}}});
    expect(next.desk?.previous).toBeUndefined();
    const pinned={...next,desk:moveTo(next.desk!,docs,b.id,3,undefined,'secondary')};
    expect(followSource(pinned,cite)).toBe(pinned);
    const hidden:Room={...r,desk:{...r.desk,layout:'old'}};
    expect(followSource(hidden,cite)).toBe(hidden);
    expect(followSource(room(),cite).desk).toMatchObject({primary:b.id,follow:true});
  });
});

describe('visible lecture context',()=>{
  it('includes only an explicitly attached note and keeps its original page after navigation',()=>{
    const pages:Record<string,Page>={};
    const note={doc:b.id,name:b.name,page:3,index:1,text:'selected words',title:'example',action:'quiz' as const};
    expect(includeVisible(room(),books,pages,true)).not.toHaveProperty('lectureNote');
    expect(pages).not.toHaveProperty('D2P3');
    const context=includeVisible(room(),books,pages,true,undefined,note);
    expect(context.lectureNote).toMatchObject({source:'D2P3',text:note.text,action:'quiz'});
    expect(pages.D2P3).toEqual({doc:b.id,name:b.name,page:3,text:'trial two'});
    expect(pages.D1P2.text).toBe('trial one');
  });
  it('indexes both compared pages by enabled book order even when sampling omitted them',()=>{
    const pages:Record<string,Page>={};
    const r={...room(),desk:{...desk,secondary:b.id}};
    expect(includeVisible(r,books,pages,true).reading).toEqual([
      {source:'D1P2',name:a.name,page:2,quote:'trial one'},
      {source:'D2P3',name:b.name,page:3},
    ]);
    expect(pages).toEqual({
      D1P2:{doc:a.id,name:a.name,page:2,text:'trial one'},
      D2P3:{doc:b.id,name:b.name,page:3,text:'trial two'},
    });
  });
  it('keeps explicit image-only selections when the reader is hidden',()=>{
    const pages:Record<string,Page>={};
    expect(includeVisible(room(),books,pages,false)).toEqual({});
    expect(includeVisible(room(),books,pages,false,crop)).toEqual({
      selection:{source:'D2P2',name:b.name,page:2,quote:''},regionImage:crop.image,
    });
    expect(pages).toEqual({});
  });
  it('anchors selected text near the end of a page even if sampling kept only the beginning',()=>{
    const pages={'D1P1':{doc:a.id,name:a.name,page:1,text:'intro'}};
    const selection={doc:a.id,name:a.name,page:1,text:'Empathy training',image:''};
    const long=[{doc:a,pages:['intro '+'x'.repeat(6000)+' Empathy training']}];
    const context=includeVisible(room(),long,pages,false,selection);
    expect(context.selection).toMatchObject({source:'D1P1',quote:selection.text});
    expect(pages.D1P1.text).toContain(selection.text);
    expect(context.regionImage).toBeUndefined();
  });
  it('omits unchecked pages and rejects their selections even if the file is available',()=>{
    const r={...room(),desk:{primary:off.id}};
    const pages:Record<string,Page>={};
    const all=[...books,{doc:off,pages:['private']}];
    expect(includeVisible(r,all,pages,true)).toEqual({});
    const selection={...crop,doc:off.id,name:off.name,page:1};
    expect(()=>includeVisible(r,all,pages,true,selection)).toThrow(/勾选/);
    expect(pages).toEqual({});
  });
});
