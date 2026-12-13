import {describe,expect,it} from 'vitest';
import {emptyRoom,type Room,type Block} from './lesson';
import {atlasAdded,atlasCommand,atlasMove,atlasPatch,atlasReveal,category,connect,members,positions} from './atlasModel';

const card=(id:string,topic:string):Block=>({
  id,kind:'table',view:'page',topic,title:id,text:'实验笔记',target:'',x:0,y:0,
  rows:[['区域','功能'],['脑区','记忆']]
});
const room=():Room=>({...emptyRoom(),board:[card('a','决策'),card('b','情绪'),card('c','决策')]});

describe('无限白板',()=>{
  it('keeps hand-arranged layouts when switching study lenses',()=>{
    const start=atlasMove(room(),{a:{x:-1000,y:45}});
    const sorted=atlasCommand(start,'concept');
    const {a,b,c}=positions(sorted);
    expect(c.x).toEqual(a.x);
    expect(b.x).not.toEqual(a.x);
    const moved=atlasMove(sorted,{a:{x:50,y:-700}});
    const restored=atlasCommand(moved,'map');
    expect(positions(restored)).toEqual(positions(start));
    expect(positions(atlasCommand(restored,'concept')).a).toEqual({x:50,y:-700});
    expect(positions(atlasCommand(moved,'arrange'))).toEqual(positions(sorted));
    expect(restored.board).toEqual(start.board);
  });
  it('places related material near its source and updates the same edge on replacement',()=>{
    const source=atlasMove({...room(),board:room().board.slice(0,2)},{a:{x:-1000,y:100}});
    const next=atlasAdded({...source,board:[...source.board,card('new','决策')]},['new']);
    expect(positions(next).new).toEqual({x:-480,y:100});
    expect(positions(next).a).toEqual(positions(source).a);
    const updated=connect(next.atlas!,'a','new','提供证据');
    expect(updated).toEqual([{source:'a',target:'new',label:'提供证据'}]);
    expect(connect({links:updated},'a','a')).toEqual(updated);
  });
  it('links new siblings and includes deck sources in the lecture view',()=>{
    const batch=atlasAdded(room(),['a','b','c']);
    expect(batch.atlas?.links).toEqual([{source:'a',target:'c',label:'关联'}]);
    const cite={doc:'x',name:'PSY473_LEC06.pdf',page:14,quote:'example'};
    expect(category({...card('d','决策'),study:{
      type:'flashcard',items:[{id:'f',front:'正面',back:'背面',hint:'',concept:'',cite}],records:{},queue:[],done:0
    }},'lecture')).toEqual('L06');
  });
  it('supports group membership and reversible hiding without losing original data',()=>{
    const grouped=atlasCommand(room(),'group',['a','b']);
    const joined=atlasCommand(grouped,'group',['b','c']);
    expect(members(joined.atlas!,['a'])).toEqual(['a','b','c']);
    const visible=atlasCommand(joined,'focus',['b']);
    expect(visible.atlas?.hidden).toEqual(['a','c']);
    const opened=atlasReveal(atlasCommand(visible,'fold',['a']),'a');
    expect(opened.atlas).toMatchObject({selected:['a'],hidden:['c'],folded:[]});
    const ungrouped=atlasCommand(atlasCommand(opened,'show'),'ungroup',['b']);
    expect(ungrouped.atlas).toMatchObject({hidden:[],groups:[]});
    expect(ungrouped.board).toEqual(joined.board);
  });
  it('protects locked cards and removes only dependent annotations, edges and group data',()=>{
    const grouped=atlasCommand(room(),'group',['a','b']);
    const locked=atlasCommand(grouped,'lock',['a']);
    const before=positions(locked);
    const next=atlasPatch(atlasMove(locked,{a:{x:900,y:-350}}),{
      links:connect({},'a','b'),notes:{a:'保留',b:'移除'},
      strokes:[{points:[1,2,3,4],anchor:'b',color:'blue'},{points:[2,3,4,5],color:'red'}]
    });
    const deleted=atlasCommand(next,'delete',['a','b']);
    expect(positions(deleted).a).toEqual(before.a);
    expect(deleted.board.map(b=>b.id)).toEqual(['a','c']);
    expect(deleted.atlas).toMatchObject({notes:{a:'保留'},links:[],groups:[],strokes:[{color:'red'}]});
    expect(deleted.atlas?.spots?.map).not.toHaveProperty('b');
    expect(next.atlas?.links).toHaveLength(1);
    expect(next.board).toHaveLength(3);
  });
  it('keeps recall and reconnect drills separate from original content',()=>{
    const source=atlasCommand(room(),'link',['a','c']);
    const prompt=atlasCommand(source,'recall',['b']);
    expect(prompt.atlas?.masked).toEqual(['b']);
    const test=atlasCommand(prompt,'reconnect');
    expect(test.atlas?.exercise).toBe('reconnect');
    const done=atlasCommand(test,'finish');
    expect(done.atlas?.exercise).toBeUndefined();
    expect(done.atlas?.links).toEqual(source.atlas?.links);
    expect(done.board).toEqual(source.board);
  });
  it('recognizes explicit topic, experiment and performance signals',()=>{
    const weak:Block={...card('a','决策'),kind:'quiz',answer:1,rows:[['A','yes'],['B','no']],experiment:'实验 1'};
    expect(category(weak,'concept')).toEqual('决策');
    expect(category(weak,'experiment')).toEqual('实验 1');
    expect(category(weak,'mastery')).toEqual('优先回顾');
    expect(category(weak,'confusion')).toEqual('需要再辨析');
    expect(category({...weak,answer:0},'mastery')).toEqual('已能回忆');
    expect(category({...weak,answer:undefined},'mastery')).toEqual('尚未自测');
  });
});
