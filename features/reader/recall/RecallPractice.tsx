import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, BookOpenCheck, ChevronRight, RotateCcw, X } from 'lucide-react';
import { activeLibraryItems } from '@/features/library/archive';
import { watchLibraryMetadata } from '@/services/libraryArchiveService';
import type { WorkspaceUser } from '@/services/workspaceUser';
import type { CloudSession } from '@/types';
import { useAppLanguage } from '@/shared/i18n/appLanguage';
import { preferredReadingModel } from '@/services/readingConnection';
import { type ReadingModel } from '@/shared/readingModels';
import { assessRecall, planQuestions, type LecturePage, type RecallQuestion, type RecallFeedback } from './lectureRecall';
import './recallPractice.css';

type Section = { title: string; focus: string; pages: LecturePage[] };
type Props = { scope: string; model?: ReadingModel; section?: ()=>Section; files?: CloudSession[] };
type Item = { question: RecallQuestion; answer: string; hint?: boolean; feedback?: RecallFeedback;
  previousAttempt?: { answer: string; feedback: RecallFeedback } };
type Drill = Item & { id: string };
type Round = { items: Item[]; index: number; finished: boolean; drills?: Drill[]; activeDrill?: string; lectureIds?: string[] };
type Dictation = {
  lang:string; continuous:boolean; start:()=>void; stop:()=>void; abort:()=>void;
  onresult:((event:{resultIndex:number;results:ArrayLike<{isFinal:boolean;0:{transcript:string}}>})=>void)|null;
  onerror:(()=>void)|null; onend:(()=>void)|null;
};
const needsPractice = (i: Item) => !i.feedback || i.feedback.findings.some(f => f.kind !== 'correct');
function savedRound(key: string): Round | null {
  try {
    const r = JSON.parse(localStorage.getItem(key) || 'null') as Round;
    return Array.isArray(r?.items) && r.items.length && r.items[r.index] && r.items.every(i =>
      typeof i.answer === 'string' && typeof i.question?.prompt === 'string' && Array.isArray(i.question.pages)
      && (!i.feedback || Array.isArray(i.feedback.findings))) ? r : null;
  } catch { return null; }
}

export function RecallLibraryEntry({onOpen}: {onOpen:()=>void}) {
  const {text} = useAppLanguage();
  return <button type="button" className="recall-entry-library" onClick={onOpen}>
    <BookOpenCheck size={19}/><span>{text('知识提取','Recall practice')}<small>{text('选一讲或几讲，用自己的话复述，再对照讲义重练漏点。','Recall one or more lectures, check the evidence and revisit missed points.')}</small></span><ChevronRight size={17}/>
  </button>;
}

export function RecallLibraryPage({user,close}: {user:WorkspaceUser;close:()=>void}) {
  const {text} = useAppLanguage();
  const [rows,setRows] = useState<CloudSession[]>([]);
  const [status,setStatus] = useState<'loading'|'ready'|'error'>('loading');
  const [attempt,setAttempt] = useState(0);
  useEffect(()=>watchLibraryMetadata(user, items=>{
    setRows(activeLibraryItems(items)); setStatus('ready');
  },()=>setStatus('error')), [user.uid,attempt]);
  return <RecallPractice scope={'library:'+user.uid} files={rows} title={text('知识提取','Recall practice')} close={close}
    libraryStatus={status} reloadLibrary={()=>{setStatus('loading');setAttempt(n=>n+1);}}/>;
}

export function RecallEntry(props: Props & {section:()=>Section}) {
  const [open,setOpen] = useState(false);
  const {text} = useAppLanguage();
  const title = text('用自己的话说说','Explain in your own words');
  return <>
    <button type="button" className="recall-entry-inline" onClick={()=>setOpen(true)}>
      <BookOpenCheck size={17}/><span>{title}</span>
    </button>
    {open && <RecallPractice key={props.scope} {...props} title={title} close={()=>setOpen(false)}/>}
  </>;
}

function RecallPractice({scope, section, files = [], model, title, close, libraryStatus, reloadLibrary}: Props & {
  title:string; close:()=>void; libraryStatus?:'loading'|'ready'|'error'; reloadLibrary?:()=>void;
}) {
  const {text:t,language} = useAppLanguage();
  const key = 'classskip:recall:v1:'+scope;
  const [round,setRound] = useState<Round|null>(()=>savedRound(key));
  const [choosing,setChoosing] = useState(!section && !round);
  const [selected,setSelected] = useState<string[]>(()=>round?.lectureIds ?? []);
  const [showQueue,setShowQueue] = useState(false);
  const [busy,setBusy] = useState('');
  const [error,setError] = useState('');
  const [storageError,setStorageError] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const running = useRef<AbortController|null>(null);
  const microphone = useRef<Dictation|null>(null);
  const [listening,setListening] = useState(false);
  const speechWindow=window as Window & {SpeechRecognition?:new()=>Dictation;webkitSpeechRecognition?:new()=>Dictation};
  const Speech=speechWindow.SpeechRecognition??speechWindow.webkitSpeechRecognition;
  const drills = round?.drills ?? [];
  const drill = drills.find(d=>d.id===round?.activeDrill);
  const item = drill ?? round?.items[round.index];
  const locked = !!busy || listening;
  const allReviewed = round?.items.every(it => !!it.feedback);
  const answerBox = useRef<HTMLTextAreaElement>(null);
  const inlinePractice = !!section;

  useEffect(() => {
    if (!inlinePractice || !item) return;
    if (dialog.current) dialog.current.scrollTop = 0;
    answerBox.current?.focus({preventScroll:true});
  }, [inlinePractice, round?.index, round?.finished, item?.feedback, item?.question]);

  useEffect(()=>{
    if (!round) return;
    try { localStorage.setItem(key,JSON.stringify(round)); setStorageError(false); } catch { setStorageError(true); }
  },[key,round]);
  useEffect(()=>{
    const d = dialog.current;
    d?.showModal();
    if (section && !round) void prepare();
    return ()=>{
      running.current?.abort(); running.current=null;
      const rec=microphone.current;
      if(rec){rec.onresult=null;rec.onerror=null;rec.onend=null;rec.abort();}
      d?.close();
    };
    // The dialog is mounted per session/message. An open dialog owns one operation at a time.
  },[]);

  async function perform(label: string, task: (signal: AbortSignal)=>Promise<void>) {
    if (running.current) return;
    const controller = new AbortController();
    running.current=controller; setError(''); setBusy(label);
    try { await task(controller.signal); } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : t('这次未能完成，可以重试。','Could not complete this request. Please retry.'));
    } finally {
      if (running.current===controller) { running.current=null; setBusy(''); }
    }
  }
  async function prepare() {
    await perform(t('正在对照讲义出题…','Preparing questions from the lecture…'),async signal=>{
      const options={signal,language,model:model??preferredReadingModel()};
      const byLecture: RecallQuestion[][]=[];
      if (section) {
        const current=section();
        const previous = round?.items ?? [];
        const questions = await planQuestions(current.title,current.pages,current.focus,options,
          previous.map(it => it.question.prompt));
        signal.throwIfAborted();
        setRound({
          items: [...previous, ...questions.map(question => ({question, answer:''}))],
          index: previous.length, finished: false,
        });
        return;
      }
      else {
        const { extractPdfText, fetchFileFromUrl }=await import('@/lib/pdf/pdfUtils');
        for (const id of picked) {
          signal.throwIfAborted();
          const file=files.find(f=>f.id===id);
          if (!file) throw new Error(t('选中的讲义已从资料库移除。','A selected lecture is no longer in the library.'));
          const name=file.customTitle||file.fileName;
          setBusy(t('正在读讲义','Reading lecture')+' · '+name);
          try {
            const pdf=await fetchFileFromUrl(file.fileUrl,file.fileName);
            signal.throwIfAborted();
            const pages=(await extractPdfText(pdf)).map((value,i)=>({page:i+1,text:value}));
            signal.throwIfAborted();
            byLecture.push(await planQuestions(name,pages,'',options));
          } catch (e) { throw new Error(name+' · '+(e instanceof Error ? e.message : t('无法读取讲义','Could not read the lecture'))); }
        }
      }
      signal.throwIfAborted();
      const questions=[0,1,2].flatMap(i=>byLecture.flatMap(q=>q[i]?[q[i]]:[]));
      if (!questions.length) return;
      setRound(prev=>({items:questions.map(question=>({question,answer:''})),index:0,finished:false,
        lectureIds:picked,drills:prev?.drills})); setChoosing(false); setShowQueue(false);
    });
  }
  function patch(change: Partial<Item> | ((it:Item)=>Partial<Item>)) {
    const update=<T extends Item,>(it:T) => ({...it,...(typeof change==='function'?change(it):change)});
    setRound(prev=>{
      if (!prev) return prev;
      if (prev.activeDrill) return {...prev, drills:prev.drills?.map(d=>d.id===prev.activeDrill?update(d):d)};
      return {...prev,items:prev.items.map((it,i)=>i===prev.index?update(it):it)};
    });
  }
  function dictate() {
    if (microphone.current) { microphone.current.stop(); return; }
    if (!Speech) return;
    const rec=new Speech(); rec.lang=language; rec.continuous=true;
    rec.onresult=e=>{
      const words=Array.from(e.results).slice(e.resultIndex).filter(r=>r.isFinal).map(r=>r[0].transcript).join(' ').trim();
      if (words) patch(it=>({answer:[it.answer,words].filter(Boolean).join(' ')}));
    };
    rec.onerror=()=>setError(t('语音输入未完成，仍可编辑并提交文字。','Dictation was interrupted. You can still edit and submit the text.'));
    rec.onend=()=>{microphone.current=null;setListening(false);};
    try {rec.start();microphone.current=rec;setError('');setListening(true);} catch {rec.onerror();}
  }
  function submit(answer:string) {
    if (!item) return;
    void perform(t('正在逐句核对原文…','Checking your answer against the original…'),async signal=>{
      const feedback=await assessRecall(item.question,answer,{model:model??preferredReadingModel(),language,signal});
      signal.throwIfAborted(); patch({answer,feedback,previousAttempt:undefined});
    });
  }
  function retryMissed() {
    if (!round) return;
    setRound({index:0,finished:false,items:round.items.filter(needsPractice).map(i=>({question:i.question,answer:''}))});
  }
  function openQuestion(index:number) {
    setRound(prev=>prev&&({...prev,index,finished:false,activeDrill:undefined}));
    setShowQueue(false); setChoosing(false); setError('');
  }
  function nextQuestion() {
    if (!round || locked) return;
    const next = round.items.findIndex((it,i) => i > round.index && !it.feedback);
    const remaining = next < 0 ? round.items.findIndex(it => !it.feedback) : next;
    if (remaining >= 0) openQuestion(remaining);
    else if (section) void prepare();
    else setRound({...round,finished:true});
  }
  function retryAnswer(clear: boolean) {
    if (!item?.feedback || locked) return;
    setError('');
    patch({
      previousAttempt: {answer:item.answer, feedback:item.feedback},
      answer: clear ? '' : item.answer, feedback: undefined, hint: false,
    });
  }
  function openQueue() {setShowQueue(true);setChoosing(false);setError('');}
  function openDrill(id:string) {
    setRound(prev=>prev&&({...prev,activeDrill:id}));setShowQueue(false);setError('');
  }
  function toggleDrill(question:RecallQuestion, id:string) {
    setRound(prev=>{
      if (!prev) return prev;
      const saved=prev.drills??[];
      if (saved.some(d=>d.id===id)) {
        return {...prev,activeDrill:prev.activeDrill===id?undefined:prev.activeDrill,drills:saved.filter(d=>d.id!==id)};
      }
      return {...prev,drills:[...saved,{id,question,answer:''}]};
    });
  }
  const labels={correct:t('讲对了','Correct'),missing:t('还漏了一点','Missing point'),mistaken:t('理解有偏差','Misunderstanding'),unsupported:t('这些原文页未能确认','Unconfirmed by these pages')};
  const pdfs=files.filter(f=>f.type==='file' && f.fileUrl && /\.pdf$/i.test(f.fileName));
  const picked = selected.filter(id=>pdfs.some(f=>f.id===id));
  const content = <div className="recall-content">
      {showQueue ? <>
        <h2>{t('待重练','Retry list')}</h2>
        {!drills.length && <p>{t('看完一道题的讲评后，点「加入重练」就能把那一个漏点留在这里。','After checking an answer, save a specific gap here to practice it again.')}</p>}
        {drills.map(d=><section className="recall-queue-row" key={d.id}>
          <small>{d.question.lecture}</small><h3>{d.question.prompt}</h3>
          <div className="recall-actions"><button onClick={()=>openDrill(d.id)}>{d.feedback?t('回看讲评','Review feedback'):t('练这一步','Practice this point')}</button>
            <button onClick={()=>toggleDrill(d.question,d.id)}>{t('移出重练','Remove')}</button></div>
        </section>)}
      </> : choosing ? <>
        <h2>{t('想回忆哪几讲？','Which lectures would you like to recall?')}</h2>
        {libraryStatus==='loading' && <p role="status">{t('正在加载资料库…','Loading your library…')}</p>}
        {libraryStatus==='error' && <p role="alert">{t('资料库加载失败。','Could not load the library.')} <button onClick={reloadLibrary}>{t('重试','Retry')}</button></p>}
        {libraryStatus==='ready' && !pdfs.length && <p>{t('先在资料库添加一份 PDF 讲义。','Add a lecture PDF to the library first.')}</p>}
        {pdfs.map(f=><label key={f.id} className="recall-file"><input type="checkbox" disabled={!!busy} checked={selected.includes(f.id)}
          onChange={e=>setSelected(e.target.checked?[...selected,f.id]:selected.filter(id=>id!==f.id))}/>{f.customTitle||f.fileName}</label>)}
        <div className="recall-actions"><button disabled={!picked.length||!!busy||libraryStatus!=='ready'} onClick={prepare}>{t('开始提取','Start practice')}</button>
          {round && <button disabled={!!busy} onClick={()=>{setChoosing(false);setError('');}}>{t('回到原练习','Resume practice')}</button>}</div>
      </> : round?.finished && !drill ? <>
        <h2>{t('本轮回顾','Practice review')}</h2>
        {round.items.map((it,i)=><details key={i} className="recall-summary"><summary>{it.question.lecture} · {it.question.prompt}</summary>
          <p>{it.answer||t('这次没想起来。','Did not recall this time.')}</p>
          {it.feedback?.findings.map((f,j)=><p key={j}><b>{labels[f.kind]}</b> · {f.explanation} <small>p. {f.page}</small></p>)}
          <button disabled={locked} onClick={()=>openQuestion(i)}>{t('回看讲评','Review feedback')}</button></details>)}
        <div className="recall-actions">{section && <button disabled={locked} onClick={nextQuestion}>{t('下一题','Next question')}</button>}
          {section && round.items.some(needsPractice)&&<button disabled={locked} onClick={()=>{setError('');retryMissed();}}>{t('再练没讲全的题','Retry missed points')}</button>}
          {!section && drills.length>0 && <button onClick={openQueue}>{t('练习已保存的漏点','Practice saved points')}</button>}
          {section?<button onClick={close}>{t('回到领读','Back to reading')}</button>:<button onClick={()=>setChoosing(true)}>{t('重新选讲义','Choose lectures')}</button>}</div>
      </> : item && round ? <>
        <small>{item.question.lecture} · {drill?t('漏点重练','Targeted retry'):`${round.index+1} / ${round.items.length}`}</small>
        <h2>{item.question.prompt}</h2>
        {!item.feedback ? <>
          <label>{t('凭记忆，用自己的话说说。','Recall it in your own words.')}<textarea ref={answerBox} value={item.answer} disabled={!!busy}
            onChange={e=>patch({answer:e.target.value})} placeholder={t('就像讲给同学听一样…','Explain it to a classmate…')}/></label>
          {item.hint&&<p>{item.question.hint}</p>}
          <div className="recall-actions"><button disabled={!!busy||listening||!item.answer.trim()} onClick={()=>submit(item.answer)}>{t('讲好了，看讲评','Check my explanation')}</button>
            {Speech&&<button disabled={!!busy} aria-pressed={listening} onClick={dictate}>{listening?t('结束口述','Stop dictation'):t('口述输入','Dictate')}</button>}
            {!item.hint&&item.question.hint&&<button disabled={!!busy} onClick={()=>patch({hint:true})}>{t('给我一点提示','Show a hint')}</button>}
            {!item.answer.trim()&&<button disabled={locked} onClick={()=>submit('')}>{t('想不起来','I can’t recall')}</button>}
            {item.previousAttempt && <button disabled={locked} onClick={()=>{
              setError(''); patch({...item.previousAttempt,previousAttempt:undefined,hint:false});
            }}>{t('返回上次讲评','Back to feedback')}</button>}</div>
        </> : <>
          <h3>{t('我的复述','My answer')}</h3><blockquote>{item.answer||t('这次没想起来。','Did not recall this time.')}</blockquote>
          {item.feedback.findings.map((f,i)=>{
            const prompt = f.practicePrompt?.trim() || (i===item.feedback!.findings.findIndex(f=>f.kind!=='correct')?item.feedback!.followUp:'');
            const id=JSON.stringify([item.question.lecture,f.page,f.sourceQuote,prompt]);
            return <section className="recall-finding" key={i}><strong>{labels[f.kind]}</strong>
            {f.learnerQuote&&<blockquote>“{f.learnerQuote}”</blockquote>}<p>{f.explanation}</p>
            <details><summary>{t('讲义依据','Source')} · {item.question.lecture} · p. {f.page}</summary><blockquote data-preserve-language="true">{f.sourceQuote}</blockquote></details>
            {!section && !drill && f.kind!=='correct' && prompt && <button className="recall-save-point" aria-pressed={drills.some(d=>d.id===id)}
              onClick={()=>toggleDrill({lecture:item.question.lecture,prompt,hint:'',pages:f.practicePrompt?item.question.pages.filter(p=>p.page===f.page):item.question.pages},id)}>
              <RotateCcw size={14}/>{drills.some(d=>d.id===id)?t('已加入重练','Saved for retry'):t('加入重练','Save for retry')}</button>}
          </section>})}
          {item.feedback.followUp&&<p><b>{t('再试着讲一句','One follow-up')}</b><br/>{item.feedback.followUp}</p>}
          <div className="recall-actions">
            {section ? <>
              <button disabled={locked} onClick={nextQuestion}>{t('下一题','Next question')}</button>
              <button disabled={locked} onClick={()=>retryAnswer(true)}>{t('再说一次','Try again')}</button>
              {item.answer.trim() && <button disabled={locked} onClick={()=>retryAnswer(false)}>{t('修改原回答','Edit my answer')}</button>}
              {allReviewed && <button disabled={locked} onClick={()=>{setError('');setRound({...round,finished:true});}}>{t('看本轮回顾','Finish and review')}</button>}
            </> : <>
              <button onClick={()=>patch(drill?{answer:'',feedback:undefined,hint:false}:{feedback:undefined})}>{drill?t('再凭记忆说一次','Try again from memory'):t('修改复述，再核对','Revise and check again')}</button>
              {drill?<button onClick={openQueue}>{t('返回待重练','Back to retry list')}</button>:<button onClick={nextQuestion}>{allReviewed?t('看本轮回顾','Finish and review'):t('下一题','Next question')}</button>}
            </>}
          </div>
        </>}
      </> : !busy && <button onClick={prepare}>{t('重新读取讲义','Read lecture again')}</button>}
      {busy&&<p role="status">{busy}</p>}{error&&<p role="alert">{error}</p>}
      {storageError&&<p role="status">{t('浏览器空间不足或存储不可用，本次练习暂时无法保存在此设备。','Browser storage is unavailable. This practice cannot be saved on this device.')}</p>}
    </div>;
  if (section) return createPortal(<dialog ref={dialog} className="recall-dialog" aria-label={title} onCancel={e=>{e.preventDefault();close();}}>
    <header><strong><BookOpenCheck size={17}/> {title}</strong><button type="button" onClick={close} aria-label={t('收起练习','Close practice')}><X size={18}/></button></header>
    {content}</dialog>,document.body);
  return <div className="recall-page">
    <header><button onClick={close}><ArrowLeft size={16}/>{t('返回资料库','Back to library')}</button><span>{t('逃课神器','Class Skip')}</span></header>
    <div className="recall-workspace"><aside aria-label={t('练习导航','Practice navigation')}>
      <button disabled={locked} aria-current={choosing?'page':undefined} onClick={()=>{setChoosing(true);setShowQueue(false);setError('');}}><BookOpenCheck size={17}/>{t('选择讲义','Choose lectures')}</button>
      {round && <nav aria-label={t('本轮题目','Round questions')}><h2>{t('本轮题目','This round')}</h2>
        {round.items.map((it,i)=><button disabled={locked} key={i} aria-current={!showQueue&&!choosing&&!round.finished&&!drill&&round.index===i?'step':undefined}
          onClick={()=>openQuestion(i)}><span>{String(i+1).padStart(2,'0')}</span><span>{it.question.title || it.question.prompt}<small>{it.question.lecture} · {it.feedback?t('已讲评','Reviewed'):it.answer?t('草稿','Draft'):t('未回答','Unanswered')}</small></span></button>)}
      </nav>}
      <button disabled={locked} aria-current={showQueue?'page':undefined} onClick={openQueue}><RotateCcw size={16}/>{t('待重练','Retry list')} · {drills.length}</button>
    </aside><main><h1>{title}</h1>{content}</main></div>
  </div>;
}
