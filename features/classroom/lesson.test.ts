import { describe,it,expect } from 'vitest';
import { actionDecoder, applyAction, emptyRoom, excerpts, parseAction, prompt, type Action } from './lesson';
import { geminiDeltas, streamLesson } from '../../server/lessonStream';

const note:Action={kind:'note',text:'a { "quoted" } with \\ braces',rows:[],target:'',title:'first',view:'page'};
const doc={id:'one',name:'A.pdf',count:2,enabled:true};
const books=[{doc,pages:['noise','First evidence']},{doc:{...doc,id:'two'},pages:['Second evidence']}];

describe('classroom',()=>{
  it('decodes an action once at its closing brace regardless of packet boundaries',()=>{
    const decoder=actionDecoder();
    const items=[note,{...note,kind:'table',rows:[['{}','[abc]'],['x','y']]}];
    expect(Array.from(JSON.stringify(items)).flatMap(decoder)).toEqual(items);
    expect(decoder('[{"kind":"say"')).toEqual([]);
  });
  it('retains exact page links only for matching evidence across two books',()=>{
    const pages=excerpts(books,'First');
    const a={...note,source:'D1P2',quote:'First evidence'};
    expect(parseAction(a,pages)?.cite).toMatchObject({doc:'one',page:2});
    expect(parseAction({...a,source:'D2P1'},pages)?.cite).toBeUndefined();
    expect(parseAction({...a,source:'D1P8'},pages)?.cite).toBeUndefined();
    expect(prompt(emptyRoom(),'compare',pages,'en')).toContain('Second evidence');
  });
  it('finds the requested term near the end of a long page',()=>{
    const pages=excerpts([{doc,pages:['x'.repeat(5000)+' Empathy training']}],'Empathy');
    expect(pages.D1P1.text).toContain('Empathy training');
  });
  it('updates in place, respects layout preference and never overwrites a locked block',()=>{
    const r=applyAction(emptyRoom(),note,'a');
    const next=applyAction({...r,preferred:'page'},{...note,view:'canvas',target:'a',text:'new'},'b');
    expect(next.board).toHaveLength(1);
    expect(next.board[0].text).toBe('new');
    expect(next.view).toBe('page');
    next.board[0].locked=true;
    const changed=applyAction(next,{...note,target:'a'},'c');
    expect(changed.board.map(b=>b.id)).toEqual(['a','c']);
    expect(changed.board[0].text).toBe('new');
  });
  it('discards ambiguous quizzes and invalid charts',()=>{
    expect(parseAction({...note,kind:'quiz',rows:[['X','yes'],['Y','yes']]},{})).toBeUndefined();
    expect(parseAction({...note,kind:'bars',rows:[['X','NaN']]},{})).toBeUndefined();
  });
  it('reads fragmented UTF-8 SSE and excludes model thoughts',async()=>{
    const data='data: '+JSON.stringify({candidates:[{content:{parts:[{thought:true,text:'hidden'},{text:'第一步'}]},finishReason:'STOP'}]})+'\r\n\r\n';
    const bytes=new TextEncoder().encode(data);
    const deltas=[];
    for await(const d of geminiDeltas(new ReadableStream({start(c){
      for(const byte of bytes)c.enqueue(Uint8Array.of(byte));c.close();
    }})))deltas.push(d);
    expect(deltas).toEqual(['第一步']);
  });
  it('does not report success on truncated provider responses',async()=>{
    const body=new Response('data: {"candidates":[]}\n\n').body!;
    await expect(geminiDeltas(body).next()).rejects.toThrow('Interrupted');
  });
  it('asks for a single exercise without any introductory answer, even after a drawing',async()=>{
    for(const layout of ['ink','page','auto']){
      const lesson={layout,lectureNote:{source:'D1P1',action:'quiz',text:'Three sides'}};
      await streamLesson('test',JSON.stringify(lesson),new AbortController().signal,async(_,init)=>{
        const {generationConfig}=JSON.parse(String(init?.body));
        const schema=generationConfig.responseJsonSchema;
        expect(schema).toMatchObject({minItems:1,maxItems:1});
        expect(schema.items.properties.kind.enum).toEqual(['quiz']);
        return new Response('test');
      });
    }
  });
  it('passes the explicit JPEG crop separately from text in ink lessons',async()=>{
    const data=Buffer.from([255,216,255,224,1,2,3,4,255,217]).toString('base64');
    const lesson={layout:'ink',selection:{source:'D1P2'},regionImage:'data:image/jpeg;base64,'+data};
    let sent=false;
    await streamLesson('test',JSON.stringify(lesson),new AbortController().signal,async(_,init)=>{
      const {contents,generationConfig}=JSON.parse(String(init?.body));
      const [text,image]=contents[0].parts;
      expect(JSON.parse(text.text)).toEqual({layout:'ink',selection:lesson.selection});
      expect(image.inlineData).toEqual({mimeType:'image/jpeg',data});
      expect(generationConfig.responseJsonSchema.items.properties.kind.enum).toContain('ink');
      sent=true;
      return new Response('test');
    });
    expect(sent).toBe(true);
  });
  it('rejects unsupported images and oversized lesson text before sending',async()=>{
    const invalid=[{regionImage:'data:image/png;base64,YQ=='},{regionImage:'data:image/jpeg;base64,YQ=='},{request:'x'.repeat(180001)}];
    for(const item of invalid){
      await expect(streamLesson('test',JSON.stringify(item),new AbortController().signal,async()=>{throw Error('unexpected request');})).rejects.toMatchObject({status:400});
    }
  });
});
