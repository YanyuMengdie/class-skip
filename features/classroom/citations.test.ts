import {describe,it,expect,vi} from 'vitest';
import {streamLesson} from '../../server/lessonStream';
import {lectureLabel,references,searchLectures} from './citations';
import {actionDecoder,parseAction} from './lesson';

const a={id:'a',name:'PSY473_LEC07.pdf',count:3,enabled:true};
const b={...a,id:'b',name:'PSY473 Lecture 09.pdf',count:1};
const pages={
  D1P2:{doc:a.id,name:a.name,page:2,text:'The rTPJ is active.'},
  D2P1:{doc:b.id,name:b.name,page:1,text:'Compare the mechanisms of cognition.'}
};
const one={source:'D1P2',quote:'rTPJ is active'};
const two={source:'D2P1',quote:'compare the mechanisms'};

describe('source-linked lectures',()=>{
  it('accepts multiple verified page links for one cell without duplicating its primary source',()=>{
    const refs=references({kind:'table',rows:[['Topic','Lectures'],['Cognition','L07, L09']],...one,
      refs:[one,two,one].map(ref=>({...ref,row:1,col:1}))},pages);
    expect(refs).toEqual([
      {doc:'a',name:a.name,page:2,quote:one.quote,row:1,col:1},
      {doc:'b',name:b.name,page:1,quote:two.quote,row:1,col:1},
    ]);
  });
  it('rejects invented pages, wrong lectures, invalid cells and fabricated quotes',()=>{
    const raw={kind:'table',rows:[['Lecture'],['L07']],refs:[
      {...two,row:1,col:0},{...one,row:1,col:3},{...one,row:0,col:0},
      {...one,source:'D2P1'},{...two,source:'D2P91'},{...one,source:'constructor'},
      {...one,quote:'unrelated'},{...one,quote:'the'},null,
    ]};
    expect(references(raw,pages)).toEqual([]);
  });
  it('preserves single legacy citations and admits repeated cells when independently verified',()=>{
    expect(references(one,pages)[0]).toEqual({doc:'a',name:a.name,page:2,quote:one.quote});
    const rows=[['Topic'],['A'],['B']];
    const raw={kind:'table',rows,refs:[{...one,row:'1',col:0},{...one,row:2,col:0},{...two,row:-1,col:-1}]};
    expect(references(raw,pages).map(c=>c.row)).toEqual([1,2,undefined]);
  });
  it('reconstructs streamed nested citations in one table action',()=>{
    const action={kind:'table',rows:[['Topic','Source'],['Cognition','L07 / L09']],
      refs:[one,two].map(ref=>({...ref,row:1,col:1}))};
    const decoded=Array.from(JSON.stringify([action])).flatMap(actionDecoder());
    expect(decoded).toHaveLength(1);
    const resolved=parseAction(decoded[0],pages);
    expect(resolved?.cite?.doc).toBe('a');
    expect(resolved?.refs?.map(c=>c.doc)).toEqual(['a','b']);
  });
  it('uses actual lecture numbers instead of course numbers or internal excerpt indices',()=>{
    expect(lectureLabel(a.name)).toBe('L07');
    expect(lectureLabel(b.name)).toBe('L09');
    expect(lectureLabel('F26-PSY270H1-L5101-Lecture-11.pdf')).toBe('L11');
    expect(lectureLabel('Notes.pdf')).toBe('Notes');
  });
  it('searches whole pages, includes each matching lecture, and supports page filters',()=>{
    const books=[{doc:a,pages:['rTPJ and rTMS','rTPJ experiment','No match']},
      {doc:b,pages:['x'.repeat(4000)+' rTPJ experiment']}];
    const matches=searchLectures(books,'Rtpj',2);
    expect(matches.map(c=>c.doc)).toEqual(['a','b']);
    expect(matches[1].quote).toContain('rTPJ experiment');
    expect(searchLectures(books,'L07 P2')).toEqual([{doc:'a',name:a.name,page:2,quote:'rTPJ experiment'}]);
    expect(searchLectures(books,'第1页 rTPJ')).toHaveLength(2);
    expect(searchLectures(books,'lecture 9 experiment')).toHaveLength(1);
    expect(searchLectures(books,'L09 · P1')).toHaveLength(1);
    expect(searchLectures([{doc:b,pages:['共 情 训 练']}],'共情训练')).toHaveLength(1);
    expect(searchLectures(books,'')).toEqual([]);
  });
});

describe('streamed lesson region context',()=>{
  const data=Buffer.from([255,216,255,224,0,2,255,217]).toString('base64');
  const signal=new AbortController().signal;
  it('attaches the selected image separately from the prompt and requests cell evidence even in ink mode',async()=>{
    const context={selection:{source:'D2P1'},layout:'ink'};
    await streamLesson('test',JSON.stringify({...context,regionImage:'data:image/jpeg;base64,'+data}),signal,async(_url,init)=>{
      const body=JSON.parse(String(init?.body));
      expect(body.contents[0].parts).toEqual([{text:JSON.stringify(context)},{inlineData:{mimeType:'image/jpeg',data}}]);
      expect(body.generationConfig.responseJsonSchema.items.properties.refs.items.required).toContain('row');
      return new Response('data: {}');
    });
  });
  it('rejects oversized text, malformed and oversized image payloads before calling the model',async()=>{
    const request=vi.fn();
    for(const input of [
      {regionImage:'https://example.test/remote'},
      {regionImage:'data:image/jpeg;base64,ZmFrZQ=='},
      {regionImage:'data:image/jpeg;base64,'+'A'.repeat(2097156)},
      {request:'a'.repeat(180000)},
    ])await expect(streamLesson('test',JSON.stringify(input),signal,request)).rejects.toMatchObject({status:400});
    expect(request).not.toHaveBeenCalled();
  });
});
