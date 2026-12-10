import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpenCheck, X } from 'lucide-react';
import type { CloudSession } from '@/types';
import { useAppLanguage } from '@/shared/i18n/appLanguage';
import { defaultReadingModel, isReadingModel, type ReadingModel } from '@/shared/readingModels';
import { assessRecall, planQuestions, type LecturePage, type RecallQuestion, type RecallFeedback } from './lectureRecall';
import './recallPractice.css';

type Section = { title: string; focus: string; pages: LecturePage[] };
type Props = { scope: string; model?: ReadingModel; section?: ()=>Section; files?: CloudSession[] };
type Item = { question: RecallQuestion; answer: string; hint?: boolean; feedback?: RecallFeedback };
type Round = { items: Item[]; index: number; finished: boolean };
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
function preferredModel() {
  try { const m = localStorage.getItem('classskip-reading-model'); if (isReadingModel(m)) return m; } catch { /* Use the default. */ }
  return defaultReadingModel;
}

export function RecallEntry(props: Props) {
  const [open,setOpen] = useState(false);
  const {text} = useAppLanguage();
  const title = props.section ? text('用自己的话说说','Explain in your own words') : text('知识提取','Recall practice');
  return <>
    <button type="button" className={props.section ? 'recall-entry-inline' : 'recall-entry-library'} onClick={()=>setOpen(true)}>
      <BookOpenCheck size={17}/><span>{title}{!props.section && <small>{text('选一讲或几讲，回忆实验设计与结论。','Choose lectures and recall their methods and findings.')}</small>}</span>
    </button>
    {open && <RecallPractice key={props.scope} {...props} title={title} close={()=>setOpen(false)}/>}
  </>;
}

function RecallPractice({scope, section, files = [], model, title, close}: Props & {title:string; close:()=>void}) {
  const {text:t,language} = useAppLanguage();
  const key = 'classskip:recall:v1:'+scope;
  const [round,setRound] = useState<Round|null>(()=>savedRound(key));
  const [choosing,setChoosing] = useState(!section && !round);
  const [selected,setSelected] = useState<string[]>([]);
  const [busy,setBusy] = useState('');
  const [error,setError] = useState('');
  const [storageError,setStorageError] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const running = useRef<AbortController|null>(null);
  const microphone = useRef<Dictation|null>(null);
  const [listening,setListening] = useState(false);
  const speechWindow=window as Window & {SpeechRecognition?:new()=>Dictation;webkitSpeechRecognition?:new()=>Dictation};
  const Speech=speechWindow.SpeechRecognition??speechWindow.webkitSpeechRecognition;
  const item = round?.items[round.index];

  useEffect(()=>{
    if (!round) return;
    try { localStorage.setItem(key,JSON.stringify(round)); setStorageError(false); } catch { setStorageError(true); }
  },[key,round]);
  useEffect(()=>{
    const d = dialog.current!;
    d.showModal();
    if (section && !round) void prepare();
    return ()=>{
      running.current?.abort(); running.current=null;
      const rec=microphone.current;
      if(rec){rec.onresult=null;rec.onerror=null;rec.onend=null;rec.abort();}
      d.close();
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
      const options={signal,language,model:model??preferredModel()};
      const byLecture: RecallQuestion[][]=[];
      if (section) {
        const current=section();
        byLecture.push(await planQuestions(current.title,current.pages,current.focus,options));
      }
      else {
        const { extractPdfText, fetchFileFromUrl }=await import('@/lib/pdf/pdfUtils');
        for (const id of selected) {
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
      const questions=[0,1].flatMap(i=>byLecture.flatMap(q=>q[i]?[q[i]]:[]));
      if (!questions.length) return;
      setRound({items:questions.map(question=>({question,answer:''})),index:0,finished:false}); setChoosing(false);
    });
  }
  function patch(change: Partial<Item>) {
    setRound(prev=>prev && ({...prev,items:prev.items.map((it,i)=>i===prev.index?{...it,...change}:it)}));
  }
  function dictate() {
    if (microphone.current) { microphone.current.stop(); return; }
    if (!Speech) return;
    const rec=new Speech(); rec.lang=language; rec.continuous=true;
    rec.onresult=e=>{
      const words=Array.from(e.results).slice(e.resultIndex).filter(r=>r.isFinal).map(r=>r[0].transcript).join(' ').trim();
      if (words) setRound(prev=>prev && ({...prev,items:prev.items.map((it,i)=>i===prev.index?{...it,answer:[it.answer,words].filter(Boolean).join(' ')}:it)}));
    };
    rec.onerror=()=>setError(t('语音输入未完成，仍可编辑并提交文字。','Dictation was interrupted. You can still edit and submit the text.'));
    rec.onend=()=>{microphone.current=null;setListening(false);};
    try {rec.start();microphone.current=rec;setError('');setListening(true);} catch {rec.onerror();}
  }
  function submit(answer:string) {
    if (!item) return;
    void perform(t('正在逐句核对原文…','Checking your answer against the original…'),async signal=>{
      const feedback=await assessRecall(item.question,answer,{model:model??preferredModel(),language,signal});
      signal.throwIfAborted(); patch({answer,feedback});
    });
  }
  function retryMissed() {
    if (!round) return;
    setRound({index:0,finished:false,items:round.items.filter(needsPractice).map(i=>({question:i.question,answer:''}))});
  }
  const labels={correct:t('讲对了','Correct'),missing:t('还漏了一点','Missing point'),mistaken:t('理解有偏差','Misunderstanding'),unsupported:t('这些原文页未能确认','Unconfirmed by these pages')};
  const pdfs=files.filter(f=>f.type==='file' && f.fileUrl && /\.pdf$/i.test(f.fileName));
  return createPortal(<dialog ref={dialog} className="recall-dialog" aria-label={title} onCancel={e=>{e.preventDefault();close();}}>
    <header><strong><BookOpenCheck size={17}/> {title}</strong><button type="button" onClick={close} aria-label={t('收起练习','Close practice')}><X size={18}/></button></header>
    <div className="recall-content">
      {choosing ? <>
        <h2>{t('想回忆哪几讲？','Which lectures would you like to recall?')}</h2>
        {!pdfs.length && <p>{t('先在资料库添加一份 PDF 讲义。','Add a lecture PDF to the library first.')}</p>}
        {pdfs.map(f=><label key={f.id} className="recall-file"><input type="checkbox" disabled={!!busy} checked={selected.includes(f.id)}
          onChange={e=>setSelected(e.target.checked?[...selected,f.id]:selected.filter(id=>id!==f.id))}/>{f.customTitle||f.fileName}</label>)}
        <div className="recall-actions"><button disabled={!selected.length||!!busy} onClick={prepare}>{t('开始提取','Start practice')}</button>
          {round && <button disabled={!!busy} onClick={()=>{setChoosing(false);setError('');}}>{t('回到原练习','Resume practice')}</button>}</div>
      </> : round?.finished ? <>
        <h2>{t('本轮回顾','Practice review')}</h2>
        {round.items.map((it,i)=><details key={i} className="recall-summary"><summary>{it.question.lecture} · {it.question.prompt}</summary>
          <p>{it.answer||t('这次没想起来。','Did not recall this time.')}</p>
          {it.feedback?.findings.map((f,j)=><p key={j}><b>{labels[f.kind]}</b> · {f.explanation} <small>p. {f.page}</small></p>)}
          <button onClick={()=>setRound({...round,index:i,finished:false})}>{t('回看讲评','Review feedback')}</button></details>)}
        <div className="recall-actions">{round.items.some(needsPractice)&&<button onClick={retryMissed}>{t('再练没讲全的题','Retry missed points')}</button>}
          {section?<button onClick={close}>{t('回到领读','Back to reading')}</button>:<button onClick={()=>setChoosing(true)}>{t('重新选讲义','Choose lectures')}</button>}</div>
      </> : item && round ? <>
        <small>{item.question.lecture} · {round.index+1} / {round.items.length}</small>
        <h2>{item.question.prompt}</h2>
        {!item.feedback ? <>
          <label>{t('凭记忆，用自己的话说说。','Recall it in your own words.')}<textarea value={item.answer} disabled={!!busy}
            onChange={e=>patch({answer:e.target.value})} placeholder={t('就像讲给同学听一样…','Explain it to a classmate…')}/></label>
          {item.hint&&<p>{item.question.hint}</p>}
          <div className="recall-actions"><button disabled={!!busy||listening||!item.answer.trim()} onClick={()=>submit(item.answer)}>{t('讲好了，看讲评','Check my explanation')}</button>
            {Speech&&<button disabled={!!busy} aria-pressed={listening} onClick={dictate}>{listening?t('结束口述','Stop dictation'):t('口述输入','Dictate')}</button>}
            {!item.hint&&item.question.hint&&<button disabled={!!busy} onClick={()=>patch({hint:true})}>{t('给我一点提示','Show a hint')}</button>}
            {!item.answer.trim()&&<button disabled={!!busy||listening} onClick={()=>submit('')}>{t('想不起来','I can’t recall')}</button>}</div>
        </> : <>
          <h3>{t('我的复述','My answer')}</h3><blockquote>{item.answer||t('这次没想起来。','Did not recall this time.')}</blockquote>
          {item.feedback.findings.map((f,i)=><section className="recall-finding" key={i}><strong>{labels[f.kind]}</strong>
            {f.learnerQuote&&<blockquote>“{f.learnerQuote}”</blockquote>}<p>{f.explanation}</p>
            <details><summary>{t('讲义依据','Source')} · {item.question.lecture} · p. {f.page}</summary><blockquote data-preserve-language="true">{f.sourceQuote}</blockquote></details></section>)}
          {item.feedback.followUp&&<p><b>{t('再试着讲一句','One follow-up')}</b><br/>{item.feedback.followUp}</p>}
          <div className="recall-actions"><button onClick={()=>patch({feedback:undefined})}>{t('修改复述，再核对','Revise and check again')}</button>
            <button onClick={()=>setRound(round.index+1===round.items.length?{...round,finished:true}:{...round,index:round.index+1})}>
              {round.index+1===round.items.length?t('看本轮回顾','Finish and review'):t('下一题','Next question')}</button></div>
        </>}
        {!section && <button disabled={!!busy||listening} onClick={()=>{setError('');setChoosing(true);}}>{t('重新选讲义','Choose lectures')}</button>}
      </> : !busy && <button onClick={prepare}>{t('重新读取讲义','Read lecture again')}</button>}
      {busy&&<p role="status">{busy}</p>}{error&&<p role="alert">{error}</p>}
      {storageError&&<p role="status">{t('浏览器空间不足或存储不可用，本次练习暂时无法保存在此设备。','Browser storage is unavailable. This practice cannot be saved on this device.')}</p>}
    </div>
  </dialog>,document.body);
}
