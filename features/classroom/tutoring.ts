import type {Cite, Material, Room} from './lesson';
import {lectureLabel} from './citations';
import {ratings} from './flashDeckModel';

// Permission to lead is local to a room. Only an explicit handoff or a
// continuation of an existing lesson advances it. A detour keeps its place.
export type Guidance={active:boolean; paused?:boolean; until?:number; recall:boolean; scope?:string[]};
export type Direction='answer'|'report'|'guide'|'plan'|'resume'|'stop';
export type Turn={direction:Direction; guidance?:Guidance; minutes?:number; scope?:string[]; nextSegment?:boolean};

function minutesIn(text:string){
  const m=text.match(/(\d+(?:\.\d+)?|半|[一二两三四五六七八九十]+)个?(小时|分钟|hours?|hrs?|minutes?|mins?)/i);
  if(!m)return;
  const digit=(s:string)=>'零一二三四五六七八九'.indexOf(s==='两'?'二':s);
  const [a,b]=m[1].split('十');
  const n=m[1]==='半' ? 0.5 : Number(m[1])||(b===undefined?digit(a):10*(a?digit(a):1)+(b?digit(b):0));
  const mins=Math.round(n*(/小时|^h/i.test(m[2])?60:1));
  return mins>0&&mins<=1440?mins:undefined;
}

function requestedDocs(request:string,docs:Material[]){
  const numbers=new Set([...request.matchAll(/(?:lecture|lec|l)[_.-]*0*(\d{1,3})(?!\d)|第(\d+)讲/gi)].map(m=>Number(m[1]||m[2])));
  const range=request.match(/(?:lecture|lec|l|第)(\d{1,3})(?:讲)?(?:到|至|[-~–])(?:lecture|lec|l|第)?(\d{1,3})/i);
  if(range)for(let n=+range[1];n<=+range[2];n++)numbers.add(n);
  if(!numbers.size||!docs.some(d=>/^L\d+$/.test(lectureLabel(d.name))))return;
  return docs.filter(d=>d.enabled&&/^L\d+$/.test(lectureLabel(d.name))&&numbers.has(Number(lectureLabel(d.name).slice(1)))).map(d=>d.id);
}

export function direct(r:Room,request:string,now=Date.now(),hasMapMain=false):Turn {
  const text=request.normalize('NFKC').toLowerCase().split('\n',1)[0].replace(/\s+/g,'');
  const prev=r.guidance;
  const scope=requestedDocs(text,r.docs);
  const stop=/(?:不要|不用|先别|先不|停止|退出|结束|暂停|别再|别)(?:再|你|继续|帮我|给我|教学)*(?:带[着我]|带练|主线|引导|安排|规划|教学)|自由提问|我来问|我自己来|我自己安排|只回答|stopguiding|justanswer/.test(text);
  const report=/复习[得的]?怎么样|学[得的]?怎么样|复习情况|复习到哪|复习进度|掌握(?:情况|程度|了哪些|得?怎么样)|查漏补缺|还有哪些.{0,14}(?:没|漏)|(?:哪些|什么|哪几|哪里).{0,16}(?:讲过|聊过|学过|没学|漏掉|没讲|没涉及|没有涉及|没聊|没复习|没碰|问过)|(?:漏了|聊过|学过|讲过)(?:哪些|什么)|覆盖(?:了哪些|情况|进度)|(?:quiz|闪卡|练习|答题|做题|做过的题).{0,10}(?:怎么样|情况|记录|表现)|(?:做过|答过|答对)(?:几|多少)道题|myprogress|whathavei(?:learned|covered)|what(?:haven'ti|didimiss)/.test(text);
  const noRecall=/(?:不要|先别|不用|先不|别|不想).{0,6}(?:考|出题|提问|回忆|复述|练习|问我)|只讲|noquiz|noquestions/.test(text);
  const nextSegment=hasMapMain&&/^(?:(?:继续讲?|讲|接着讲)?下一段|next(?:segment|part))[。.!]*$/.test(text);
  const resume=nextSegment||/继续(?:教学)?主线|继续(?:带我|安排|带练)|回到(?:教学)?主线|接着(?:上次|带我)|从教学计划|resumethelesson/.test(text)
    ||hasMapMain&&/^继续讲?这一段[。.!]*$/.test(text)
    ||!!(hasMapMain||prev?.active||prev?.paused)&&/^(?:(?:好[的啊]?|那就|我?(?:明白了|理解了|懂了|知道了)|gotit)[,。.!]?)?(?:继续|继续讲|下一步|下一个|往下讲|接着讲|回到刚才的主线|continue|next)[。.!]*$/.test(text);
  const guide=!/(?:怎么|如何|什么叫).{0,6}带(?:着)?我/.test(text)&&/(?:你|老师)(?:来|继续|先|帮我)*(?:安排|带[着我]|带练|引导我|主导)|带(?:着)?我(?:一起)?(?:学|复习|过一遍|梳理)|guideme|takethelead|walkmethrough/.test(text);
  const planning=/帮我(?:做个?|制定|做一份)?(?:规划|安排|计划)|(?:制定|做|给我|排).{0,8}复习计划|规划主线|planmy|makeastudyplan/.test(text);
  const duration=minutesIn(text);
  const timing=duration!==undefined&&/我只[有剩]|^只[有剩]|我还[有剩]|^还[有剩]|剩下.{0,8}(?:复习|时间)|我有|时间改|改成|改为|within|ihave|minutesleft/.test(text);
  const direction:Direction=stop?'stop':report&&!guide?'report':resume?'resume':guide?'guide':planning||timing?'plan':'answer';
  const leading=direction==='guide'||direction==='resume';
  const prior=stop?undefined:prev;
  const until=duration&&(timing||leading||planning)?now+duration*60000
    :/不限时|不计时|取消时间|取消限时|notimelimit/.test(text)||(guide&&prior?.until&&prior.until<=now)?undefined:prior?.until;
  const bounded=leading||direction==='plan'
    ? scope??(/全部讲义|所有讲义|所有课程|所有资料/.test(text)?undefined:prior?.scope)
    : prior?.scope;
  const guidance=stop?undefined:leading||direction==='plan'||prior||noRecall?{
    active:leading||direction==='plan',paused:!leading&&direction!=='plan'&&!!(prior?.active||prior?.paused),until,scope:bounded,
    recall:noRecall?false:/可以(?:考|提问|让我回忆)/.test(text)?true:prior?.recall??true
  }:undefined;
  return {direction,guidance,...(nextSegment?{nextSegment}:{}),scope:scope??(leading||direction==='plan'?bounded:undefined),
    minutes:until&&(leading||direction==='plan')?Math.max(0,Math.ceil((until-now)/60000)):undefined};
}

type Source={doc:Material;pages:string[]};
export function teachingScope(room:Room,turn:Turn){
  if(!turn.scope||turn.direction==='answer'||turn.direction==='stop')return room;
  return {...room,docs:room.docs.map(d=>({...d,enabled:d.enabled&&turn.scope!.includes(d.id)}))};
}
type Event={page:number; topic:string; observation:string; at?:number};
// Project the existing local records on demand. Do not make a second
// transcript, infer ability from time spent or send the learner's drafts.
export function reviewContext(room:Room,books:Source[],turn:Turn,now=Date.now()){
  const {direction,minutes}=turn;
  if(direction==='answer'||direction==='stop')return {direction};
  const scope=books.filter(b=>b.doc.enabled&&(!turn.scope||turn.scope.includes(b.doc.id)));
  const events=new Map(scope.map(b=>[b.doc.id,[] as Event[]]));
  function add(c:Cite|undefined,topic:string,observation:string,at?:number){
    if(!c||!c.quote.trim())return;
    events.get(c.doc)?.push({page:c.page,topic:(topic||c.quote).slice(0,80),observation,at});
  }
  const blocks=new Map(room.board.map(b=>[b.id,b]));
  let question=0;
  const turnsByPage=new Map<string,Set<number>>();
  for(const m of room.messages){
    if(m.role==='user')question++;
    if(m.role!=='teacher'||m.report)continue;
    const block=m.block?blocks.get(m.block):undefined;
    if(block?.study)continue;
    const cites=m.refs?.length?m.refs:block?.refs?.length?block.refs:[m.cite??block?.cite];
    for(const c of cites){
      if(!c||!events.has(c.doc)||!c.quote.trim())continue;
      const key=c.doc+':'+c.page;
      if(!m.revisit){
        const turns=turnsByPage.get(key)??new Set<number>();
        turns.add(question);
        turnsByPage.set(key,turns);
      }
      add(c,m.topic||block?.title||'',m.revisit?'recall offered':'discussed',m.at);
    }
  }
  for(const {study} of room.board){
    if(study?.type==='quiz')for(const a of study.history){
      const q=study.questions[a.index];
      if(q)add(q.cite,q.concept||q.question,[q.kind,a.result.correct?'correct':'incomplete',a.hinted?'hint used':'no hint recorded',
        a.revising?'retry':'',a.confidence].filter(Boolean).join(', '),a.at);
    }
    if(study?.type==='flashcard')for(const card of study.items){
      const rec=study.records[card.id];
      if(rec)add(card.cite,card.concept||card.front,'flashcard self-report: '+ratings[rec.grade],rec.at);
    }
  }
  for(const p of room.notebook?.pages??[])for(const s of p.recall?.sets??[])s.maps.forEach((map,i)=>{
    s.answers[i]?.forEach(a=>{
      if(a.checked&&a.matched!==undefined)add(map.cite,map.title,'map blank: '+(a.matched?'matched':'not matched')+
        (a.assisted?', hint opened':', no hint recorded'),a.at);
    });
  });
  const limit=Math.max(1,scope.length);
  const lectures=scope.map(({doc,pages})=>{
    const log=events.get(doc.id)!.sort((a,b)=>(b.at??0)-(a.at??0));
    const discussed=new Set(log.filter(e=>e.observation==='discussed').map(e=>e.page));
    const seen=new Set(log.map(e=>e.page));
    const candidates=pages.flatMap((text,i)=>!seen.has(i+1)&&text.trim()?[{page:i+1,heading:text.trim().replace(/\s+/g,' ').slice(0,55)}]:[]);
    const n=Math.max(1,Math.floor(54/limit)),k=Math.max(1,Math.floor(48/limit));
    const repeated=[...discussed].map(page=>({page,turns:turnsByPage.get(doc.id+':'+page)?.size??0}))
      .filter(x=>x.turns>1).sort((a,b)=>b.turns-a.turns).slice(0,k);
    return {lecture:doc.name.slice(0,100),pages:doc.count,discussedPages:discussed.size,
      repeated,records:log.slice(0,k),recordsOmitted:Math.max(0,log.length-k),
      noRecordSample:candidates.length<=n?candidates:Array.from({length:n},(_,i)=>candidates[Math.floor(i*candidates.length/n)]),
      otherUnverified:Math.max(0,candidates.length-n),
      unreadable:pages.filter(x=>!x.trim()).length};
  });
  // Ask at a natural continuation only, never on a timer or a side question.
  let revisit:Cite|undefined;
  const recentRecall=room.messages.some(m=>m.revisit&&m.at&&now-m.at<20*60000);
  if(direction==='resume'&&turn.guidance?.recall&&!recentRecall&&(minutes===undefined||minutes>=2)){
    for(const {doc} of scope){
      const latest=new Map<number,Event>();
      for(const e of events.get(doc.id)!)if(!latest.has(e.page))latest.set(e.page,e);
      revisit=room.messages.find(m=>m.cite?.doc===doc.id&&m.at&&m.topic&&!m.report&&!m.revisit&&
        now-m.at>=20*60000&&latest.get(m.cite.page)?.at===m.at)?.cite;
      if(revisit)break;
    }
  }
  return {direction,minutes,lectures,revisit,requestedLectureUnavailable:!!turn.scope&&!scope.length};
}

export function offerRecall(r:Room,cite:Cite,at:number,language:string):Room{
  const topic=[...r.messages].reverse().find(m=>m.cite?.doc===cite.doc&&m.cite.page===cite.page&&m.topic&&!m.report)?.topic;
  const label=lectureLabel(cite.name)+' · P'+cite.page;
  const text=language==='en'
    ? 'Before we move on, what do you remember about **'+topic+'** ('+label+')? A sentence is enough. Say “continue” to skip.'
    : '往下讲之前，还记得 **'+topic+'**（'+label+'）主要讲了什么吗？用自己的话说一句就行，也可以直接说「继续」。';
  return {...r,messages:[...r.messages,{role:'teacher',text,cite,at,revisit:true,topic}]};
}
