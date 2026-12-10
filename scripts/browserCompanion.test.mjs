import test from 'node:test';
import assert from 'node:assert/strict';
import {canvas,intent,safeLink} from '../public/browser-companion/core.js';
import {calendarDraft} from '../public/browser-companion/calendar.js';
import {createDictation} from '../public/browser-companion/dictation.js';

test('prepares the requested calendar entry with a local date and an optional time',()=>{
  const today = new Date(2026, 11, 10);
  assert.deepEqual(calendarDraft('你能不能在这个逃课神器的页面里帮我在日历里面记录我有个考试在12月13号', today),
    { title:'考试', dateStr:'2026-12-13', startTime:'', type:'exam' });
  assert.deepEqual(calendarDraft('帮我记下十二月十三号下午三点半的 PSY473 期末考试', today),
    { title:'PSY473 期末考试', dateStr:'2026-12-13', startTime:'15:30', type:'exam' });
  assert.equal(calendarDraft('帮我记下2月30日的考试', today).dateStr, '');
  assert.equal(calendarDraft('帮我查查考试范围', today), null);
  assert.equal(calendarDraft('不要记录12月13号的考试', today), null);
});

test('dictation revises interim words and survives a native no-speech cycle until stopped', async t=>{
  const browser = new EventTarget();
  t.mock.method(globalThis, 'setTimeout', (fn, ms) => setImmediate(fn));
  let rec, starts = 0;
  browser.SpeechRecognition = class {
    constructor(){rec = this;}
    start(){starts++;}
    stop(){this.onend();}
    abort(){}
  };
  const previous = globalThis.window;
  globalThis.window = browser;
  t.after(()=>{if(previous)globalThis.window=previous;else delete globalThis.window;});
  const input = {value:'原稿。'}, button = {}, notices = [];
  const control = createDictation({input,button,inStudy:false,notice:text=>notices.push(text),onActive(){}});
  control.toggle();
  assert.ok(rec.continuous && rec.interimResults);
  rec.onresult({results:[[{transcript:'第'}]]});
  rec.onresult({results:[[{transcript:'First sentence.'}]]});
  rec.onerror({error:'no-speech'}); rec.onend();
  await new Promise(setImmediate);
  assert.equal(starts,2);
  rec.onresult({results:[[{transcript:'Second sentence.'}]]});
  control.toggle();
  assert.equal(input.value,'原稿。First sentence. Second sentence.');
  assert.equal(input.readOnly,false);
  assert.deepEqual(notices,[]);
});

let handler;
globalThis.chrome={
  action:{onClicked:{addListener(){}}},
  runtime:{onMessage:{addListener:fn=>{handler=fn;}}},
  tabs:{query:async()=>[],onRemoved:{addListener(){}},onUpdated:{addListener(){}}}
};
await import('../public/browser-companion/worker.js');
const sender={tab:{id:8},url:canvas+'/'};
const run=(mode,query)=>new Promise(resolve=>handler({action:'run',mode,query},sender,resolve));
let visited;
function courseBrowser(text=''){
  visited=[];
  chrome.tabs.create=async t=>{visited.push(t.url);return {id:9};};
  chrome.tabs.update=async (_,t)=>{visited.push(t.url);};
  chrome.tabs.get=async()=>({status:'complete',url:visited.at(-1)});
  chrome.tabs.sendMessage=async()=>true;
  chrome.scripting={executeScript:async()=>[{result:text}]};
}

test('creates a browser search tab and activates the unique matching course tab',async()=>{
  const actions=[];
  chrome.tabs.create=async t=>actions.push(t);
  chrome.tabs.update=async id=>actions.push(id);
  chrome.tabs.query=async()=>[{id:42,title:'PSY473HF1 course',url:canvas+'/courses/42'}];
  await run('browser','搜索细胞凋亡的视频');
  assert.equal(new URL(actions[0].url).searchParams.get('q'),'细胞凋亡的视频');
  const result=await run('browser','切到 PSY473HF1 那个标签页');
  assert.match(result.message,/已切到/);
  assert.equal(actions[1],42);
  chrome.tabs.query=async()=>[];
});

test('routes explicit scopes and prevents executable source links',()=>{
  assert.equal(intent('帮我找细胞凋亡的资料'),'materials');
  assert.equal(intent('帮我找刚才的标签页'),'tabs');
  assert.equal(intent('这是什么意思','assigned reading'),'explain');
  assert.equal(safeLink('javascript:alert(1)'),'');
});
test('both screenshot requests search only BCH210 and return its exam evidence',async()=>{
  courseBrowser();
  const paths=[];
  globalThis.fetch=async url=>{
    const path=new URL(url).pathname;paths.push(path);
    if(path==='/api/v1/courses')return Response.json([{id:7,name:'BCH210H1'},{id:8,name:'PSY473'}]);
    if(path.endsWith('/discussion_topics'))return Response.json([{title:'Term Test',message:'The term test covers lectures 3 and 4.',html_url:canvas+'/courses/7/discussion_topics/1'}]);
    return Response.json([]);
  };
  for(const query of ['帮我看看bch210考什么','帮我看看bch210考什么，帮我去quercus page里找']){
    assert.equal(intent(query),'examScope');
    const result=await run(intent(query),query);
    assert.match(result.message,/covers lectures 3 and 4/);
    assert.ok(result.rows[0].url.startsWith(canvas+'/courses/7/'));
  }
  assert.ok(!paths.some(path=>path.includes('/courses/8/')));
});
test('reads paginated courses, reports partial access and preserves submission uncertainty',async()=>{
  courseBrowser();
  globalThis.fetch=async url=>{
    const u=new URL(url);
    if(u.pathname==='/api/v1/courses')return Response.json(u.searchParams.has('page')?[]:[{id:1,name:'BIO'}],{
      headers:u.searchParams.has('page')?{}:{link:'<'+canvas+'/api/v1/courses?page=2>; rel="next"'}
    });
    if(u.pathname.endsWith('/assignments'))return Response.json([{name:'Worksheet',due_at:new Date().toISOString(),html_url:canvas+'/courses/1/assignments/2'}]);
    if(u.pathname.endsWith('/files'))return new Response('',{status:403});
    return Response.json([]);
  };
  const result=await run('overview','最近有什么作业');
  assert.match(result.message,/文件读取失败/);
  assert.match(result.rows[0].detail,/提交状态未知/);
});

test('answers from the matching exam description and omits unrelated assessments',async()=>{
  courseBrowser();
  const url=canvas+'/courses/7/assignments/1';
  globalThis.fetch=async input=>{
    const path=new URL(input).pathname;
    if(path==='/api/v1/courses')return Response.json([{id:7,name:'BCH210 LEC'},{id:8,name:'BCH210 TUT'}]);
    if(path==='/api/v1/courses/7/assignments')return Response.json([
      {name:'Final Assignment',description:'The final paper covers all lectures.',html_url:url+'2'},
      {name:'Midterm Exam',description:'The midterm exam covers lectures 1-12.',html_url:url+'3'},
      {name:'Final Exam (35%)',description:'The final exam will cover Lectures 13-23.',html_url:url}
    ]);
    return Response.json([]);
  };
  const result=await run('examScope','帮我看看BCH210考什么');
  assert.match(result.message,/第 13 至 23 讲/);
  assert.deepEqual(result.rows.map(r=>r.url),[url]);
  assert.equal(visited.at(-1),url);
});
test('stop aborts a pending course request',async()=>{
  courseBrowser();
  globalThis.fetch=async (url,{signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('aborted'))));
  const result=run('overview','最近');
  handler({action:'stop'},sender,()=>{});
  assert.match((await result).error,/已停止/);
});

test('finds final coverage from course evidence using the original mixed-language question',async()=>{
  courseBrowser('Final exam covers weeks 5–10.');
  const query='帮我去quercus上查找我final要考什么内容';
  assert.equal(intent(query),'examScope');
  globalThis.fetch=async url=>{
    const path=new URL(url).pathname;
    if(path==='/api/v1/courses')return new Response('while(1);'+JSON.stringify([{id:7,name:'PSY473'}]));
    return Response.json([]);
  };
  const result=await run(intent(query),query);
  assert.match(result.rows[0].detail,/Final exam covers weeks 5–10/);
  assert.equal(result.rows[0].url,canvas+'/courses/7/assignments/syllabus');
  assert.deepEqual(visited,[canvas+'/',canvas+'/courses/7/assignments/syllabus']);
});

test('continues after Quercus redirects to the course home, follows an announcement attachment and returns its page citation',async()=>{
  courseBrowser();
  chrome.tabs.get=async()=>({status:'complete',url:canvas+'/courses/7',active:true});
  chrome.tabs.query=async()=>[{id:8,url:'http://127.0.0.1:3001/'}];
  chrome.tabs.sendMessage=async(_,m)=>m.pdf?{pages:['Final exam covers chapters 3 and 6.']}:true;
  globalThis.fetch=async url=>{
    const path=new URL(url).pathname;
    if(path==='/api/v1/courses')return Response.json([{id:7,name:'PSY473'},{id:12,name:'BCH210'}]);
    if(path.endsWith('discussion_topics'))return Response.json([{title:'Final review',message:'Read <a href="/courses/7/files/55">the attachment</a>.',html_url:canvas+'/courses/7/discussion_topics/3'}]);
    if(path==='/api/v1/files/55')return Response.json({display_name:'Week 12.pdf',size:5,url:canvas+'/download'});
    if(path==='/download')return new Response('%PDF-');
    return Response.json([]);
  };
  const result=await run('examScope','帮我查一下PSY473的final考什么');
  assert.match(result.message,/chapters 3 and 6/);
  assert.match(result.rows[0].title,/第 1 页/);
  assert.equal(result.rows[0].url,canvas+'/courses/7/files/55');
  assert.ok(!visited.some(u=>u?.includes('/courses/12')));
});
