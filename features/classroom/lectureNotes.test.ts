import {beforeEach, describe, expect, it, vi} from 'vitest';
import {fetchFileFromUrl, generateFileHash} from '@/lib/pdf/pdfUtils';
import {fetchSessionDetails} from '@/services/firebase';
import {annotatedPages, lectureSources, loadLectureNotes, pageNotes, sameLecture, sourceFor} from './lectureNotes';

vi.mock('@/lib/pdf/pdfUtils',()=>({generateFileHash:vi.fn(),fetchFileFromUrl:vi.fn()}));
vi.mock('@/services/firebase',()=>({fetchSessionDetails:vi.fn()}));
const first={id:'A',userId:'reader',fileName:'slides.pdf',fileUrl:'A-url'};
const second={...first,id:'B',fileUrl:'B-url'};
const doc={id:'C',name:'slides.pdf'};

describe('original lecture notes',()=>{
  beforeEach(()=>vi.resetAllMocks());
  it('numbers notes top to bottom then left to right without moving the originals',()=>{
    const sticky=[{id:'a',text:'bottom',x:5,y:80},{id:'b',text:'right',x:30,y:15},
      {id:'c',text:'left',x:12,y:15},{id:'d',text:'   ',x:2,y:3}];
    const data={hash:'hash',fileName:doc.name,annotations:{'slide-hash-0':sticky}};
    expect(pageNotes(data,1).sticky.map(s=>s.id)).toEqual(['c','b','a']);
    expect(sticky.map(s=>s.id)).toEqual(['a','b','c','d']);
  });
  it('separates active library PDFs by owner and storage scope',()=>{
    const active={...first,type:'file' as const,parentId:null,createdAt:1};
    const local={...active,id:'local:1',userId:'local'};
    const list=[active,local,{...active,id:'archived',archived:true},{...active,id:'local:2'},{...active,id:'other',userId:'someone'}];
    expect(lectureSources('local',list)).toEqual([local]);
    expect(lectureSources('reader',list)).toEqual([active]);
  });
  it('uses exact session IDs, never falling back on the first namesake',()=>{
    expect(sourceFor({...doc,sessionId:'A'},[second,first])).toBe(first);
    expect(sourceFor({...doc,sessionId:'A'},[second])).toBeUndefined();
    expect(sourceFor(doc,[second,first])).toBeUndefined();
    expect(sourceFor(doc,[second,first],'A')).toBe(first);
  });
  it('checks the entire legacy PDF, including differences beyond the hash prefix',async()=>{
    const head=new Uint8Array(1024*1024);
    const a=new File([head,'a'],doc.name);
    const b=new File([head,'b'],doc.name);
    expect(await sameLecture(a,b)).toBe(false);
    vi.mocked(fetchFileFromUrl).mockResolvedValue(b);
    await expect(loadLectureNotes(a,doc,first)).rejects.toThrow();
    expect(fetchSessionDetails).not.toHaveBeenCalled();
  });
  it('reads linked sessions without re-downloading the PDF or activating a reading session',async()=>{
    const file=new File(['abc'],doc.name);
    vi.mocked(generateFileHash).mockResolvedValue('hash');
    vi.mocked(fetchSessionDetails).mockResolvedValue({pageComments:{'slide-hash-2':[{id:'x',orderIndex:0,text:'comment'}]}});
    const notes=await loadLectureNotes(file,{...doc,sessionId:first.id},first);
    expect(fetchFileFromUrl).not.toHaveBeenCalled();
    expect(fetchSessionDetails).toHaveBeenCalledWith('A',false);
    expect(pageNotes(notes,3).comments[0].text).toBe('comment');
  });
  it('never exposes the details of a different owner',async()=>{
    vi.mocked(fetchSessionDetails).mockResolvedValue({userId:'other'});
    await expect(loadLectureNotes(new File(['abc'],doc.name),{...doc,sessionId:'A'},first)).rejects.toThrow();
  });
  it('uses the original reader filename for an identical renamed PDF',async()=>{
    const file=new File(['abc'],'renamed.pdf');
    vi.mocked(fetchFileFromUrl).mockResolvedValue(new File(['abc'],doc.name));
    vi.mocked(generateFileHash).mockImplementation(async f=>f.name);
    vi.mocked(fetchSessionDetails).mockResolvedValue({});
    expect((await loadLectureNotes(file,doc,first)).hash).toBe(first.fileName);
  });
  it('combines zero-based annotations with one-based marks and notes, sorting comments non-destructively',()=>{
    const comments=[{id:'b',orderIndex:1,text:'second'},{id:'a',orderIndex:0,text:'first'}];
    const data={hash:'hash',fileName:doc.name,
      annotations:{'slide-hash-1':[{id:'s',text:'sticky',x:30,y:60}]},
      pageComments:{'slide-hash-1':comments},
      pageMarks:{[doc.name]:{2:[{id:'m',createdAt:10,types:['exam' as const],priority:'high' as const,pageNumber:2}]}},
      notebookData:{[doc.name]:{2:[{id:'n',createdAt:10,text:'notebook'}]}}
    };
    const n=pageNotes(data,2);
    expect(n.count).toBe(5);
    expect(n.comments.map(c=>c.id)).toEqual(['a','b']);
    expect(comments[0].id).toBe('b');
    expect(pageNotes(data,1).count).toBe(0);
    expect(annotatedPages(data,3)).toEqual([{page:2,text:'考试重点 · 便签 · 注释 · 笔记'}]);
    expect(annotatedPages(data,1)).toEqual([]);
  });
});
