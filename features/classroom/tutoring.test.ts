import 'fake-indexeddb/auto';
import {describe,it,expect} from 'vitest';
import {emptyRoom,applyAction,parseAction,type Room} from './lesson';
import {direct,offerRecall,reviewContext,teachingScope} from './tutoring';
import {classroomStore,readerRoom} from './store';
import {createDeck,rateCard} from './flashDeckModel';
import {studyBlock} from './studyTools';
import {createQuiz,submitQuiz} from './quizStudioModel';

const a={id:'a',name:'PSY473_LEC06.pdf',enabled:true,count:3};
const b={...a,id:'b',name:'L07.pdf'};
const books=[{doc:a,pages:['Some text about attention','Judgment task','']},{doc:b,pages:['Other material']}];
const cite={doc:'a',name:a.name,page:1,quote:'attention'};
const start=10000, later=start+21*60000;
function lesson():Room{
  const say=parseAction({kind:'say',text:'讲过的内容',topic:'Attention',source:'D1P1',quote:'attention'},
    {D1P1:{...cite,text:books[0].pages[0]}})!;
  return applyAction({...emptyRoom(),docs:[a,b]},say,'turn',start);
}
describe('learner-led tutoring',()=>{
  it('keeps a detour separate from an explicit handoff and preserves a deadline',()=>{
    const r=lesson();
    const handoff=direct(r,'我只有两个小时，你带我复习 Lecture 6',start);
    expect(handoff).toMatchObject({direction:'guide',minutes:120,scope:['a']});
    expect(teachingScope(r,handoff).docs.filter(d=>d.enabled)).toEqual([a]);
    expect(r.docs.filter(d=>d.enabled)).toHaveLength(2);
    r.guidance=handoff.guidance;
    const aside=direct(r,'等一下，先讲讲 Lecture 7 的实验',later);
    expect(aside).toMatchObject({direction:'answer',guidance:{active:false,scope:['a']}});
    expect(reviewContext(r,books,aside)).toEqual({direction:'answer'});
    r.guidance=aside.guidance;
    const resume=direct(r,'好了，接下来你继续安排',later);
    expect(resume).toMatchObject({direction:'resume',minutes:99,scope:['a']});
    expect(direct(r,'换成30分钟，帮我安排',later).minutes).toBe(30);
    expect(direct(r,'继续主线',start+130*60000).minutes).toBe(0);
    expect(direct(r,'不要再带我复习了，我来问').guidance).toBeUndefined();
    expect(direct(r,'这个实验为什么只有10分钟？').direction).toBe('answer');
    expect(direct(r,'你会怎么带我复习？').direction).toBe('answer');
  });
  it('offers recall at a natural break, once, on an enabled page with a verified citation',()=>{
    const r=lesson();
    const resume=direct(r,'继续主线');
    const optOut=direct(r,'先别问我问题');
    expect(direct({...r,guidance:optOut.guidance},'继续主线').guidance?.recall).toBe(false);
    expect(reviewContext(r,books,resume,start+60000).revisit).toBeUndefined();
    const due=reviewContext(r,books,resume,later).revisit;
    expect(due).toEqual(cite);
    expect(reviewContext(r,books,direct(r,'先别考我，继续主线'),later).revisit).toBeUndefined();
    expect(reviewContext(r,books,direct(r,'举个例子'),later).revisit).toBeUndefined();
    expect(reviewContext(r,books.slice(1),resume,later).revisit).toBeUndefined();
    const asked=offerRecall(r,due!,later,'zh');
    expect(asked.messages.at(-1)?.text).toContain('Attention');
    expect(asked.board).toEqual([]);
    expect(reviewContext(asked,books,resume,later+1).revisit).toBeUndefined();
    asked.messages.push({role:'user',text:'继续'});
    expect(reviewContext(asked,books,resume,later+2).revisit).toBeUndefined();
  });
  it('separates source discussion from assessment and excludes uncited summaries and drafts',async()=>{
    const r=lesson();
    r.draft='private draft';
    r.messages.push({role:'user',text:'这个实验呢？'},r.messages[0],r.messages[0]);
    r.messages.push({role:'teacher',text:'只是回顾',cite:{...cite,page:2},report:true});
    const card={id:'c',front:'front',back:'secret answer',concept:'task',hint:'',cite};
    r.board.push(studyBlock(rateCard(createDeck([card]),'c',1,start+100),'cards'));
    const quiz=createQuiz([{id:'q',kind:'single',question:'Q?',concept:'quiz topic',answer:'A',options:['A','B'],
      correct:[0],hint:'',explanation:'',rubric:[],cite}]);
    quiz.answers[0]={selected:[0],hinted:true,text:''};
    const {next}=await submitQuiz(quiz,async()=>{throw Error()});
    r.board.push(studyBlock(next,'quiz'));
    const report=reviewContext(r,books,direct(r,'Lecture 6 我复习得怎么样了？'));
    expect(report.lectures).toHaveLength(1);
    expect(report.lectures?.[0].repeated).toEqual([{page:1,turns:2}]);
    expect(report.lectures?.[0]).toMatchObject({discussedPages:1,noRecordSample:[{page:2}],unreadable:1});
    const body=JSON.stringify(report);
    expect(body).toContain('hint used');
    expect(body).toContain('靠提示想起');
    expect(body).not.toMatch(/secret answer|private draft|Other material/);
    expect(reviewContext(r,books,direct(r,'Lecture 9 学得怎么样')).requestedLectureUnavailable).toBe(true);
  });
  it('reopens the reader PDF and page without adding it to an unrelated class',async()=>{
    const store=classroomStore('reader');
    const source={file:new File(['mock'],a.name,{type:'application/pdf'}),hash:'unique',pages:books[0].pages,page:2};
    const old=lesson();
    const single=await readerRoom([old],source,store);
    expect(single.id).not.toBe(old.id);
    expect(single.docs).toHaveLength(1);
    expect((await store.read(single.docs[0].id))?.pages).toEqual(source.pages);
    await store.save({...single,draft:'Remember me'});
    const reopened=await readerRoom(await store.list(),{...source,page:3},store);
    expect(reopened.id).toBe(single.id);
    expect(reopened.draft).toBe('Remember me');
    expect(reopened.desk.positions[single.docs[0].id].page).toBe(3);
    expect(await classroomStore('unrelated').list()).toHaveLength(0);
  });
});
