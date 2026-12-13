import {describe,expect,it} from 'vitest';
import {includeNote,noteDraft,type NoteRequest} from './notePrompt';

const books=[
  {doc:{id:'first',name:'A.pdf',enabled:false,count:1},pages:['hidden page']},
  {doc:{id:'second',name:'B.pdf',enabled:true,count:2},pages:['other page','']},
];
const note:NoteRequest={
  doc:'second',name:'stale name',page:2,index:1,
  action:'ask',title:'  私人标题  ',text:'  选中的内容  ',
};

describe('classroom note prompts',()=>{
  it('prefills distinct, editable prompts without copying notes or filenames into the draft',()=>{
    for(const action of ['ask','ink','quiz','review'] as const){
      const draft=noteDraft({...note,action});
      expect(draft).toContain('第 2 页第 1 条');
      expect(draft).toContain({ask:'例子',ink:'手写白板',quiz:'选择题',review:'复习'}[action]);
      expect(draft).not.toMatch(/stale name|选中的内容|私人标题/);
    }
    expect(noteDraft({...note,index:undefined})).not.toContain('undefined');
  });
  it('sends only the requested note and its verified source, even on a page without text',()=>{
    const annotated={...note,entryId:'local-only',hidden:'private',comments:['unselected'],fileUrl:'secret'};
    expect(includeNote(annotated,books)).toEqual({
      source:'D2P2',name:'B.pdf',page:2,index:1,title:'私人标题',text:'选中的内容',action:'ask',
    });
    const current=includeNote({...note,index:undefined},books.slice(1));
    expect(current.source).toBe('D1P2');
    expect(current).not.toHaveProperty('index');
  });
  it('rejects disabled or missing documents without falling back to the name',()=>{
    for(const doc of ['first','missing']){
      expect(()=>includeNote({...note,doc,name:'B.pdf',page:1},books)).toThrow('勾选');
    }
  });
  it('validates one-based page and note numbers against available pages',()=>{
    for(const page of [0,-1,1.5,3,NaN])expect(()=>includeNote({...note,page},books)).toThrow('原页');
    for(const index of [0,-1,1.5])expect(()=>includeNote({...note,index},books)).toThrow('序号');
    expect(()=>includeNote(note,[{...books[1],pages:['one']}])).toThrow('原页');
  });
  it('bounds content without truncating in the middle of an emoji and rejects empty notes',()=>{
    expect(includeNote({...note,text:'   '+'字'.repeat(8100)},books).text.length).toBe(8000);
    expect(includeNote({...note,text:'a'.repeat(7999)+'💡'},books).text.length).toBe(7999);
    expect(()=>includeNote({...note,text:'  '},books)).toThrow('没有文字');
  });
});
