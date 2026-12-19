import type {Cite, Material, Page, Room} from './lesson';
import type {LectureSelection} from './LectureViewer';
import {includeNote,type NoteRequest} from './notePrompt';

export const layouts={
  three:'三栏对照', read:'原文＋对话', study:'原文＋白板', old:'对话＋白板', talk:'仅对话',
};
export type Layout=keyof typeof layouts;
export type Pane='reader'|'talk'|'board';
export const panes:Record<Layout,Pane[]>={
  three:['reader','talk','board'],read:['reader','talk'],study:['reader','board'],old:['talk','board'],talk:['talk']
};
export const proportions:Record<Layout,number[]>={
  three:[40,28,32],read:[56,44],study:[53,47],old:[46,54],talk:[100]
};
export type PageState={page:number;zoom:number;quote?:string};
export type Desk={
  primary?:string; secondary?:string; follow?:boolean; layout?:Layout;
  positions?:Record<string,PageState>;
  previous?:{doc:string;page:number;quote?:string};
  sizes?:Partial<Record<Layout,number[]>>;
};
export const position=(d:Desk,id:string):PageState=>d.positions?.[id]??{page:1,zoom:1};
export function currentLayout(r:Room):Layout{
  const mode=r.desk?.layout;
  if(mode&&(r.docs.length||!panes[mode].includes('reader')))return mode;
  const hasBoard=r.board.length>0||!!r.notebook;
  return r.docs.length?(hasBoard?'three':'read'):(hasBoard?'old':'talk');
}
export function withPane(r:Room,p:Pane):Room{
  const mode=currentLayout(r);
  if(panes[mode].includes(p))return r;
  const layout=mode==='talk'?(p==='board'?'old':'read'):'three';
  return {...r,desk:{...r.desk,layout}};
}
export function moveTo(d:Desk,docs:Material[],doc:string,page?:number,quote?:string,
    side:'primary'|'secondary'='primary',automatic=false):Desk{
  const target=docs.find(x=>x.id===doc);
  if(!target||!Number.isInteger(page??1)||(page??1)<1||(page??1)>target.count)return d;
  const primary=d.primary??docs[0]?.id;
  const previousId=side==='primary'?primary:d.secondary;
  const oldPage=previousId&&position(d,previousId);
  const swap=side==='primary'?d.secondary===doc:primary===doc;
  const dest=position(d,doc);
  const moved={...d,primary,follow:automatic&&d.follow};
  if(swap){
    if(side==='secondary'&&!previousId)return d;
    moved[side==='primary'?'secondary':'primary']=previousId;
  }
  moved[side]=doc;
  if(side==='primary'&&oldPage&&previousId&&(previousId!==doc||oldPage.page!==(page??dest.page))){
    moved.previous={doc:previousId,page:oldPage.page,quote:oldPage.quote};
  }
  if(page!==undefined)moved.positions={...d.positions,[doc]:{...dest,page,quote}};
  return moved;
}
export function followSource(r:Room,cite?:Cite):Room{
  if(!cite||!r.desk?.follow||!panes[currentLayout(r)].includes('reader'))return r;
  const side=r.desk.secondary===cite.doc?'secondary':'primary';
  return {...r,desk:moveTo(r.desk,r.docs,cite.doc,cite.page,cite.quote,side,true)};
}

type SourceContext={source:string;page:number;name:string;quote?:string};
export type ReadingContext={reading?:SourceContext[]; selection?:SourceContext;regionImage?:string;lectureNote?:ReturnType<typeof includeNote>;
  learningMap?:ReturnType<typeof import('./mapProgress').teachingMap>};
// Guarantee that an explicit crop and the two compared pages have addressable
// source keys even on long decks where sampling would normally skip them.
export function includeVisible(r:Room,books:{doc:Material;pages:string[]}[],pages:Record<string,Page>,visible:boolean,selection?:LectureSelection,note?:NoteRequest):ReadingContext{
  const desk=r.desk??{};
  function include(doc:string,page:number,quote?:string){
    const i=books.findIndex(b=>b.doc.id===doc&&b.doc.enabled);
    const raw=books[i]?.pages[page-1];
    if(raw===undefined)return;
    const source='D'+(i+1)+'P'+page;
    const name=books[i].doc.name;
    const text=raw.replace(/\s+/g,' ').trim();
    const at=quote?text.toLowerCase().indexOf(quote.slice(0,80).toLowerCase()):-1;
    const start=Math.max(0,at-800);
    if(text&&(at>=0||!pages[source]))pages[source]={doc,page,name,text:text.slice(start,start+4800)};
    return {source,page,name,quote:quote?.slice(0,600)};
  }
  const reading:SourceContext[]=[];
  if(visible)for(const id of [desk.primary??r.docs[0]?.id,desk.secondary]){
    if(!id)continue;
    const pos=position(desk,id);
    const context=include(id,pos.page,pos.quote);
    if(context)reading.push(context);
  }
  const result:ReadingContext=reading.length?{reading}:{};
  if(note){
    result.lectureNote=includeNote(note,books);
    include(note.doc,note.page);
  }
  if(selection){
    const chosen=include(selection.doc,selection.page,selection.text);
    if(!chosen)throw Error('请先勾选框选内容对应的讲义。');
    result.selection={...chosen,quote:selection.text.slice(0,4000)};
    if(selection.image)result.regionImage=selection.image;
  }
  return result;
}
