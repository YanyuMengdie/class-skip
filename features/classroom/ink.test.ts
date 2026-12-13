import {describe,expect,it} from 'vitest';
import {applyAction,emptyRoom,parseAction,prompt} from './lesson';
import {connector,inkRows,place} from './ink';
import {streamLesson} from '../../server/lessonStream';

const write=['write','a','共情','25','40','green'];
const beat=(rows:string[][],target='')=>parseAction({kind:'ink',text:'请看这里',title:'图',rows,target},{})!;
describe('live blackboard',()=>{
  it('sanitizes gesture names, coordinates, points and colors',()=>{
    expect(inkRows([['html','bad'],['arrow','a','a'],['write','a','重点','-20','220','url()'],['stroke','88 99 1']]))
      .toEqual([['write','a','重点','0','100','ink']]);
  });
  it('extends one drawing across streamed steps, citations and interruptions',()=>{
    const a=applyAction(emptyRoom(),beat([write],'new'),'sheet');
    const b=applyAction(a,beat([['write','b','慈悲','75','40'],['arrow','a','b'],['circle','a']]),'second');
    expect(b.board).toHaveLength(1);
    expect(b.board[0].steps).toHaveLength(2);
    expect(a.board[0].steps).toHaveLength(1);
    expect(b.messages[1]).toMatchObject({stepId:'second',block:'sheet'});
    expect(JSON.parse(prompt(b,'why?',{},'zh')).board[0].content.arrows).toEqual([['arrow','a','b','green']]);
    const c=applyAction(b,beat([['erase','a'],['circle','a'],['point','b']],'sheet'),'third');
    expect(c.board[0].steps?.[2].rows.map(r=>r[0])).toEqual(['erase','point']);
    expect(JSON.parse(prompt(c,'why?',{},'zh')).board[0].content.arrows).toEqual([]);
  });
  it('keeps legacy cards and locked sheets intact, respects a midstream view switch',()=>{
    const a=applyAction(emptyRoom(),beat([write]),'sheet');
    a.board[0].locked=true;
    const b=applyAction({...a,preferred:'canvas'},beat([write],'sheet'),'two');
    expect(b.board).toHaveLength(2);
    expect(b.board[0]).toEqual(a.board[0]);
    expect(b.view).toBe('canvas');
    const c=applyAction(b,parseAction({kind:'note',target:'two',text:'note'},{})!,'three');
    expect(c.board.map(x=>x.kind)).toEqual(['ink','ink','note']);
  });
  it('avoids coincident labels and routes a finite path between them',()=>{
    const a=place(write,[]),b=place(write,[a]);
    expect(Math.abs(a.x-b.x)>a.rx+b.rx||Math.abs(a.y-b.y)>a.ry+b.ry).toBe(true);
    expect(connector(a,b,[a,b])).not.toMatch(/NaN|Infinity/);
  });
  it('requests ink actions only in the selected mode',async()=>{
    for(const layout of ['ink','auto','page','canvas']){
      let kinds:string[]=[];
      await streamLesson('test',JSON.stringify({layout}),new AbortController().signal,async(_url,init)=>{
        kinds=JSON.parse(String(init?.body)).generationConfig.responseJsonSchema.items.properties.kind.enum;
        return new Response('data: {}');
      });
      expect(kinds.includes('ink')).toBe(layout==='ink');
      expect(kinds.includes('table')).toBe(layout!=='ink');
    }
  });
});
