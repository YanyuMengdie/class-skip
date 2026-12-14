import React,{useEffect,useMemo,useRef,useState} from 'react';
import {ArrowLeft, ArrowUp, BookOpen, Check, ChevronRight, FileText, FolderOpen, Layers, NotebookPen, Maximize2, Minimize2, Network, PanelLeft, PenLine, Play, Presentation, RotateCcw, Sparkles, Square, Trash2, Upload, X} from 'lucide-react';
import type {CloudSession} from '@/types';
import {fetchFileFromUrl, loadPdfDocumentFromFile} from '@/lib/pdf/pdfUtils';
import {turnIntent} from './turnIntent';
import {activePage,collectTurns,editPage,fromBoard,notebookOf,pinnedPractice,pinItem,recallText,type Notebook,type PageItem} from './notebook';
import {applyAction, emptyRoom, excerpts, uid, type Block, type Cite, type Room, type View} from './lesson';
import {classroomStore} from './store';
import {demo, penDemo, teach} from './transport';
import {Board, Card} from './Board';
import {FindLecture,SourceLink} from './Sources';
import {LectureNotesProvider} from './lectureNotes';
import {RequestNote} from './Handout';
import {noteDraft,type NoteRequest} from './notePrompt';
import {LectureDock} from './LectureDock';
import {DeskLayout,LayoutPicker} from './DeskLayout';
import type {LectureSelection} from './LectureViewer';
import {currentLayout,followSource,includeVisible,moveTo,panes,position,withPane,type Desk,type Layout,type Pane} from './lectureDesk';
import {InkBoard, type LivePen} from './InkBoard';
import {inkDuration} from './ink';
import './classroom.css';
import './desk.css';
import {Atlas} from './Atlas';
import {atlasAdded,atlasCommand,atlasReveal} from './atlasModel';
import {StudyHost,StudyMenu,type Setup} from './StudyUI';
import {studyIntent,studyBlock,type StudySpec} from './studyTools';
import {insertBlock,migrate,runStudy} from './studySession';
import {createDeck,type FlashItem} from './flashDeckModel';
import {useQuizBank} from './useQuizBank';
import './study.css';
import {NotebookView,PaperText,PinButton} from './NotebookView';
import {RecallPractice} from './RecallPractice';
import {Clapperboard} from 'lucide-react';
import {animateAnswer,asksForAnimation} from './animation/requests';
import type {AnimationRoute} from './animation/types';

const AnimationStudio=React.lazy(()=>import('./animation/AnimationStudio'));

type Props={owner:string;files:CloudSession[];language:string;back:()=>void};
const sleep=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
const narrow=()=>window.innerWidth<880;
const modes={auto:'课堂板书',page:'讲义页',canvas:'画布',ink:'手写白板',atlas:'无限白板'};

function Illustration(){
  return <svg aria-hidden="true" className="cr-art" viewBox="0 0 340 162">
    <g strokeLinecap="round" strokeLinejoin="round">
      <ellipse cx="172" cy="147" rx="130" ry="7" fill="#e9e6d8"/>
      <path d="M112 102l-17 42m134-42 16 42" stroke="#ac7647" strokeWidth="8"/>
      <g transform="rotate(-3 175 74)">
        <rect x="71" y="16" width="203" height="115" rx="7" fill="#ca945d"/>
        <rect x="77" y="22" width="191" height="103" rx="3" fill="#255a4e"/>
        <g fill="none" stroke="#faf6dd" strokeWidth="2">
          <path d="M127 50q-15 28 8 42m-5-11 5 11-10-1m41-46 38 18m-9 1 9-1-4-8m1 21-26 17m4-9-4 9 10 1"/>
          <ellipse cx="138" cy="43" rx="22" ry="11" stroke="#ffdb92"/>
          <rect x="211" y="59" width="26" height="17" rx="4" stroke="#bddbc7"/>
          <ellipse cx="156" cy="99" rx="15" ry="9"/>
          <path d="M222 34v12m-6-6h12M102 70l6-4m-3 9 6-1" stroke="#ffce7b"/>
        </g>
        <path d="M68 127h210" stroke="#966137" strokeWidth="6"/>
      </g>
      <path d="M64 142c-32 6-39-28-20-26" stroke="#e5a05b" strokeWidth="10" fill="none"/>
      <path d="M58 142q-6-29 8-44L58 73q-2-10 18 1 13-5 25 1 17-14 16-2l-3 19q4 20-12 24l5 26z" fill="#f1ba76" stroke="#b87544" strokeWidth="2"/>
      <path d="M80 78l3 7m7-8 1 7m9-6-2 6" stroke="#cb8047" strokeWidth="4"/>
      <path d="m116 119 32-62" stroke="#d3a577" strokeWidth="4"/>
      <path d="M93 123q12 7 24-8" stroke="#f1ba76" strokeWidth="12" fill="none"/>
      <g fill="#694128"><circle cx="86" cy="97" r="3"/><circle cx="107" cy="96" r="3"/></g>
      <path d="M93 103q3 4 6 0" fill="none" stroke="#694128" strokeWidth="2"/>
      <path d="M237 140h52m-48-10h40m-38-10h43" stroke="#c38654" strokeWidth="9"/>
      <path d="M236 140h49m-43-10h35m-35-10h38" stroke="#f4deb2" strokeWidth="5"/>
      <path d="M48 35v16m-8-8h16m240 34v14m-7-7h14" stroke="#d49e52" strokeWidth="3"/>
    </g>
  </svg>;
}

export default function Classroom({owner,files,language,back}:Props){
  const t=(cn:string,en:string)=>language==='en'?en:cn;
  const store=useMemo(()=>classroomStore(owner),[owner]);
  const [rooms,setRooms]=useState<Room[]>([]);
  const [room,setRoom]=useState<Room>(emptyRoom);
  const [surface,setSurface]=useState<'paper'|'archive'|'recall'|'animation'>('paper');
  const [animation,setAnimation]=useState<AnimationRoute>({kind:'demo',id:'bio'});
  const [anchor,setAnchor]=useState<{id:string}>();
  const book=useMemo(()=>notebookOf(room),[room.notebook,room.id]);
  const paper=activePage(book);
  const turns=useMemo(()=>collectTurns(room.messages),[room.messages]);
  const lastQuestion=useMemo(()=>room.messages.reduce((last,m,i)=>m.role==='user'?i:last,-1),[room.messages]);
  const saved=useMemo(()=>new Set(paper.items.map(i=>i.id)),[paper.items]);
  const blocks=useMemo(()=>new Map(room.board.map(b=>[b.id,b])),[room.board]);
  const [ready,setReady]=useState(false),[storageError,setStorageError]=useState(false);
  const [busy,setBusy]=useState(false),[upload,setUpload]=useState(''),[error,setError]=useState('');
  const [panel,setPanel]=useState(!narrow()&&window.innerWidth>1120);
  const [compact,setCompact]=useState(narrow),[mobile,setMobile]=useState<Pane>('talk');
  const [max,setMax]=useState<Pane>(),[lookup,setLookup]=useState<{q:string}>(),[selection,setSelection]=useState<LectureSelection>();
  const [attachedNote,setAttachedNote]=useState<NoteRequest>();
  const [returnNote,setReturnNote]=useState<Cite>();
  const [reveal,setReveal]=useState(0);
  const [solo,setSolo]=useState<string>(),[setup,setSetup]=useState<Setup>();
  const [progress,setProgress]=useState('');
  const record=useQuizBank(owner,room.docs,setError);
  const exercise=solo?room.board.find(b=>b.id===solo):undefined;
  const mode=currentLayout(room),single=compact?mobile:max;
  const visible=(p:Pane)=>single?single===p:panes[mode].includes(p);
  const board=visible('board'),wide=max==='board';
  useEffect(()=>{
    if(surface!=='paper'||solo||!board)setAnchor(undefined);
  },[surface,solo,board]);
  const [preview,setPreview]=useState<Cite>();
  const [library,setLibrary]=useState(false),[search,setSearch]=useState(''),[picked,setPicked]=useState<string[]>([]);
  const [note,setNote]=useState(false),[noteText,setNoteText]=useState('');
  const fileInput=useRef<HTMLInputElement>(null),input=useRef<HTMLTextAreaElement>(null),log=useRef<HTMLDivElement>(null);
  const running=useRef<AbortController|null>(null),alive=useRef(false),undo=useRef<Room[]>([]);
  const [canUndo,setCanUndo]=useState(false);
  const [live,setLive]=useState<LivePen>(),[paused,setPaused]=useState(false);
  const [seek,setSeek]=useState<{id:string}>();
  const frozen=useRef(false);
  const selected=room.board.find(b=>b.id===room.focus)??room.board.at(-1);
  function freeze(value:boolean){
    frozen.current=value;
    if(live)live.paused=value;
    setPaused(value);
  }
  const enabled=room.docs.filter(d=>d.enabled);
  const title=room.name||t('新课堂','New class');
  const blocked=busy||!!upload;
  const libraryItems=files.filter(f=>/\.pdf$/i.test(f.fileName)&&f.fileName.toLowerCase().includes(search.trim().toLowerCase()));
  function change(edit:(d:Desk)=>Desk){
    setRoom(r=>({...r,desk:edit(r.desk??{})}));
  }
  function choose(layout:Layout){
    setMax(undefined);setPanel(false);change(d=>({...d,layout}));
  }
  function changeBook(edit:(b:Notebook)=>Notebook){
    setRoom(r=>r.id===room.id?{...r,notebook:edit(notebookOf(r))}:r);
  }
  function pin(item:PageItem){
    if(paused)freeze(false);
    setSurface('paper');setSolo(undefined);setNote(false);
    if(!board)showPane('board');
    setPanel(false);
    setRoom(r=>{
      const notebook=editPage(notebookOf(r),paper.id,p=>pinItem(p,item));
      return withPane({...r,notebook},'board');
    });
    setAnchor({id:item.id});
  }
  function trace(message:number){
    showPane('talk');
    requestAnimationFrame(()=>{
      const line=log.current?.querySelector<HTMLElement>('[data-message="'+message+'"]');
      if(!line)return;
      line.scrollIntoView({block:'center'});
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
        line.animate([{boxShadow:'0 0 0 3px #ceb57c'},{boxShadow:'0 0 0 3px transparent'}],{duration:1600});
    });
  }
  function pinControl(item:PageItem){
    return <PinButton saved={saved.has(item.id)} onClick={()=>pin(item)}/>;
  }
  function animate(route:AnimationRoute){
    if(paused)freeze(false);
    setNote(false);setSolo(undefined);setAnimation(route);setSurface('animation');
    if(!board)showPane('board');
    setPanel(false);
  }
  function showPane(p:Pane){
    setMax(undefined);setMobile(p);setPanel(false);
    if(!compact)setRoom(r=>withPane(r,p));
  }
  function closePane(p:Pane){
    if(compact){setMobile('talk');return;}
    if(p==='reader')choose(panes[mode].includes('board')?'old':'talk');
    else if(p==='board')choose(panes[mode].includes('reader')?'read':'talk');
    else choose('study');
  }
  function openSource(c:Cite){
    if(wide)setRoom(r=>withPane(r,'board'));
    showPane('reader');setLookup(undefined);
    setReturnNote(c.note?{...c}:undefined);
    change(d=>moveTo(d,room.docs,c.doc,c.page,c.quote,d.secondary===c.doc?'secondary':'primary'));
  }
  function findLecture(q:string){
    showPane('reader');setLookup({q});
  }
  function switchRoom(next:Room){
    setAnimation({kind:'demo',id:'bio'});
    setSurface('paper');setAnchor(undefined);
    next=migrate(next);setSetup(undefined);setSolo(undefined);
    setSeek(undefined);
    setReturnNote(undefined);
    setRoom(next);setMax(undefined);setMobile('talk');setLookup(undefined);setSelection(undefined);setAttachedNote(undefined);
    setError('');setNote(false);setNoteText('');undo.current=[];setCanUndo(false);
    if(narrow()||next.docs.length)setPanel(false);
  }
  useEffect(()=>{
    const resize=()=>{setCompact(narrow());if(narrow())setMax(undefined);};
    window.addEventListener('resize',resize);
    return ()=>window.removeEventListener('resize',resize);
  },[]);
  useEffect(()=>{
    alive.current=true;let valid=true;
    void store.list().then(list=>{
      if(!valid)return;
      setRooms(list);
      if(list.length)switchRoom(list[0]);
    }).catch(()=>{if(valid)setStorageError(true);}).finally(()=>{if(valid)setReady(true);});
    return ()=>{valid=false;alive.current=false;running.current?.abort();};
  },[store]);
  useEffect(()=>{
    if(!ready||(!room.name&&!room.docs.length&&!room.messages.length&&!room.draft&&!room.board.length&&!room.notebook))return;
    const snapshot={...room,updated:Date.now()};
    setRooms(prev=>[snapshot,...prev.filter(r=>r.id!==room.id)]);
    void store.save(snapshot).catch(()=>setStorageError(true));
  },[room,ready,store]);
  useEffect(()=>{
    if(log.current)log.current.scrollTop=log.current.scrollHeight;
  },[room.messages,room.id,visible('talk'),preview]);
  useEffect(()=>{
    function escape(e:KeyboardEvent){
      if(e.key!=='Escape')return;
      if(setup)setSetup(undefined);
      else if(solo)setSolo(undefined);
      else if(library)setLibrary(false);
      else if(note)setNote(false);
      else if(panel)setPanel(false);
      else if(surface==='recall'||surface==='animation')setSurface('paper');
      else if(max)setMax(undefined);
      else setMobile('talk');
    }
    window.addEventListener('keydown',escape);return ()=>window.removeEventListener('keydown',escape);
  },[library,note,max,panel,setup,solo,surface]);
  function remember(r:Room){
    undo.current=[...undo.current.slice(-14),r];setCanUndo(true);
  }
  function restore(){
    const last=undo.current.pop();
    if(last)setRoom(prev=>({...prev,atlas:last.atlas,preferred:last.preferred,focus:last.focus,view:last.view,
      board:last.board.map(b=>{
        const current=prev.board.find(x=>x.id===b.id);
        return current?.study?{...b,study:current.study}:b;
      }).concat(prev.board.filter(b=>pinnedPractice(prev,b.id)&&!last.board.some(old=>old.id===b.id)))}));
    setCanUndo(!!undo.current.length);
  }
  async function remove(r:Room){
    if(blocked||!confirm('删除本机这间课堂及其对话、讲义、板书和练习记录？资料库中的原 PDF 会保留。'))return;
    try{await store.remove(r);}catch{setStorageError(true);return;}
    setRooms(prev=>prev.filter(x=>x.id!==r.id));
    if(room.id===r.id)switchRoom(emptyRoom());
  }

  async function add(items:(File|CloudSession)[]){
    if(blocked||!ready||!items.length)return;
    setLibrary(false);setPicked([]);setPanel(true);setError('');
    const errors:string[]=[];
    const names=new Set(room.docs.map(d=>d.name));
    for(const item of items){
      const name=item instanceof File?item.name:item.fileName;
      if(names.has(name)||!name.toLowerCase().endsWith('.pdf')) {errors.push(name+' 已有同名文件或格式不支持');continue;}
      setUpload(name);
      try{
        const file=item instanceof File?item:await fetchFileFromUrl(item.fileUrl!,name);
        const pdf=await loadPdfDocumentFromFile(file);
        const pages:string[]=[];
        try{
          for(let i=1;i<=pdf.numPages;i++){
            if(!alive.current)return;
            setUpload(name+' · '+i+'/'+pdf.numPages);
            const text=await (await pdf.getPage(i)).getTextContent();
            pages.push(text.items.map(x=>'str' in x?x.str:'').join(' ').trim());
          }
        }finally{await pdf.destroy();}
        if(!alive.current)return;
        const id=uid();
        await store.add(id,{file,pages});
        names.add(name);
        const sessionId=item instanceof File?undefined:item.id;
        setRoom(r=>({...r,name:r.name||name.replace(/\.pdf$/i,''),docs:[...r.docs,{id,name,sessionId,count:pages.length,enabled:true}]}));
      }catch(e){errors.push(name+' · '+(e instanceof Error?e.message:'无法读取'));}
    }
    setError(errors.join(' / '));setUpload('');setPanel(false);
    if(errors.length)showPane('talk');
    else if(!compact)setRoom(r=>withPane(r,'reader'));
  }
  function stop(){
    if(!running.current)return;
    freeze(false);setLive(undefined);
    running.current.abort();running.current=null;setBusy(false);setPreview(undefined);
    setRoom(r=>({...r,messages:[...r.messages,{role:'system',text:'已暂停，可以追问或继续主线。'}]}));
    input.current?.focus();
  }
  function show(id:string,stepId?:string){
    setSetup(undefined);setSolo(undefined);
    setSurface('archive');
    setSeek(stepId?{id:stepId}:undefined);
    showPane('board');
    setRoom(r=>{
      const block=r.board.find(b=>b.id===id);
      const cite=block?.steps?.find(s=>s.id===stepId)?.cite??block?.cite;
      const next={...r,focus:id};
      return block?.study?atlasReveal(next,id):followSource(atlasReveal(next,id),cite);
    });
    setReveal(n=>n+1);
  }
  function layout(v:View|'auto'|'paper'){
    setSolo(undefined);
    setNote(false);
    setSurface(v==='paper'?'paper':'archive');
    if(!board)showPane('board');
    if(paused)freeze(false);
    if(v!=='paper')setRoom(r=>({...r,preferred:v,view:v==='auto'?'page':v}));
  }
  function update(b:Block){
    remember(room);
    setRoom(r=>({...r,board:r.board.map(old=>old.id===b.id?b:old)}));
  }
  function ask(b:Block){
    if(room.view==='ink'&&busy)stop();
    showPane('talk');
    setRoom(r=>({...r,focus:b.id,draft:'关于「'+(b.title||b.text.slice(0,36))+'」，'+r.draft}));
    setTimeout(()=>input.current?.focus(),50);
  }
  function askNote(n:NoteRequest){
    if(busy)stop();
    showPane('talk');setSelection(undefined);setAttachedNote(n);setError('');
    const draft=noteDraft(n);
    setRoom(r=>{
      const old=attachedNote?noteDraft(attachedNote):'';
      const screenshotPrompt=selection&&['请在手写白板上讲解这部分内容。','请讲讲这一页。','请帮我讲清楚框选的部分。'].includes(r.draft);
      const prior=screenshotPrompt?'':old&&r.draft.startsWith(old)?r.draft.slice(old.length):r.draft;
      return {...r,draft:prior.trim()?draft+' '+prior.trim():draft};
    });
    setTimeout(()=>{
      input.current?.focus();
      if(n.action==='ask'&&input.current?.value===draft)input.current.select();
    },50);
  }
  function removeNote(){
    if(attachedNote){
      const auto=noteDraft(attachedNote);
      setRoom(r=>r.draft.startsWith(auto)?{...r,draft:r.draft.slice(auto.length).trimStart()}:r);
    }
    setAttachedNote(undefined);
  }
  function askRegion(s:LectureSelection,ink:boolean){
    if(busy)stop();
    removeNote();
    showPane('talk');setSelection(s);setError('');
    setRoom(r=>({...r,...(ink?{preferred:'ink' as const,view:'ink' as const}:{}),
      draft:r.draft||(ink?'请在手写白板上讲解这部分内容。':s.fullPage?'请讲讲这一页。':'请帮我讲清楚框选的部分。')}));
    setTimeout(()=>input.current?.focus(),50);
  }
  function compare(){
    const d=room.desk??{};
    const pair=[d.primary??room.docs[0]?.id,d.secondary].map(id=>room.docs.find(doc=>doc.id===id));
    showPane('talk');
    if(pair.some(doc=>!doc?.enabled)){setError('请在资料栏同时勾选要对照的两份讲义。');setPanel(true);return;}
    const names=pair.map(doc=>doc!.name+' 第 '+position(d,doc!.id).page+' 页').join(' 和 ');
    removeNote();setSelection(undefined);setError('');
    setRoom(r=>({...r,draft:'请对照 '+names+'，讲清楚两页的联系和区别。'+r.draft}));
    setTimeout(()=>input.current?.focus(),50);
  }
  function promptStudy(id:string,text:string){
    setSolo(undefined);
    showPane('talk');setSelection(undefined);removeNote();setError('');
    setRoom(r=>({...r,focus:id,draft:text+(r.draft?'\n'+r.draft:'')}));
    setTimeout(()=>input.current?.focus(),60);
  }
  function makeCards(items:FlashItem[],ids:string[]){
    if(!items.length)return;
    const b=studyBlock(createDeck(items),'Flashcard · '+items.length+' 张');
    remember(room);setSetup(undefined);showPane('board');setSolo(b.id);
    setRoom(r=>insertBlock(r,b,ids));setReveal(n=>n+1);
  }
  function action(op:'merge'|'quiz'|'flashcard'|'explain',ids:string[]){
    if(op==='quiz'||op==='flashcard'){setSetup({type:op,ids});return;}
    if(op==='explain'){
      const names=room.board.filter(b=>ids.includes(b.id)).map(b=>b.title);
      promptStudy(ids[0],'请讲解这些板书之间的关系。'+names.join('、'));return;
    }
    void send('把选中的 '+ids.length+' 块板书拼成一张去重的综合对照表。',false,undefined,undefined,{task:'merge',ids});
  }
  async function send(raw:string,example=false,region?:LectureSelection,handout?:NoteRequest,spec?:StudySpec){
    const request=raw.trim();
    const chosen=handout&&!request.includes(noteDraft(handout))?{...handout,action:'ask' as const}:handout;
    const work=example||chosen?.action==='quiz'?undefined:spec??studyIntent(request);
    setProgress('');
    if(!request||!ready||upload)return;
    if(!example&&!busy&&!work&&!region&&!handout&&asksForAnimation(request)){
      const refer=/这个|这段|刚才|上面|上一条|this|that/i.test(request)?[...turns.values()].at(-1):undefined;
      const route=animateAnswer(refer);
      if(route.kind==='create')animate({...route,request});
      return;
    }
    if(!example&&room.docs.length&&!enabled.length){setError('请在资料栏勾选至少一份 PDF。');setPanel(true);return;}
    if(region&&!enabled.some(doc=>doc.id===region.doc)){setError('请勾选截图所在的讲义后再发送。');setPanel(true);return;}
    if(handout&&!enabled.some(doc=>doc.id===handout.doc)){setError('请勾选这条讲解所在的讲义后再发送。');setPanel(true);return;}
    const interrupted=!!running.current;
    running.current?.abort();
    const ctl=new AbortController();running.current=ctl;
    setBusy(true);setError('');setPreview(undefined);
    if(region)setSelection(undefined);
    if(handout)setAttachedNote(undefined);
    if(narrow())setPanel(false);
    freeze(false);setLive(undefined);setSeek(undefined);
    const start=example?{...emptyRoom(),preferred:room.preferred,view:room.view}:room;
    if(example){switchRoom(start);setPanel(false);}
    const preference=surface==='archive'?start.preferred:'auto';
    const force=work?.task==='merge'||work?.task==='organize'||/(?:用|在|切到|换成|打开)无限白板/.test(request)?'atlas':
      /用手写白板|换成手写|切到手写|用手写板书|use handwriting/i.test(request)?'ink':/用画布|换成画布|切到画布|用无限画布|use canvas/i.test(request)?'canvas':
      /用讲义页|切到讲义|换成讲义|use page/i.test(request)?'page':/自动选择|自动模式/.test(request)?'auto':preference;
    const intent=turnIntent(request,force,chosen?.action);
    const wantsBoard=example||!!work||intent!=='chat';
    if(wantsBoard){
      remember(start);setSolo(undefined);
      if(!work||work.task==='organize'||work.task==='merge')setSurface('archive');
    }
    const next:Room={...start,preferred:force,view:force==='auto'?start.view:force,name:start.name||request.slice(0,30),
      draft:'',messages:[...start.messages,...(interrupted?[{role:'system' as const,text:'已打断上一段，保留完成的板书。'}]:[]),
        {role:'user',text:request,cite:region?{doc:region.doc,name:region.name,page:region.page,quote:region.text.slice(0,120)}:
          handout?{doc:handout.doc,name:handout.name,page:handout.page,quote:'',
            note:{entryId:handout.entryId,index:handout.index}}:undefined}]};
    if(wantsBoard)setMax(undefined);
    setRoom(wantsBoard?withPane(next,'board'):next);
    try{
      const books=await Promise.all(start.docs.filter(d=>d.enabled).map(async doc=>{
        const book=await store.read(doc.id);
        if(!book) throw Error('找不到 '+doc.name+'，请重新添加。');
        return {doc,pages:book.pages};
      }));
      const pages=excerpts(books,[start.plan[start.step],start.board.find(b=>b.id===start.focus)?.title,request].join(' '));
      if(ctl.signal.aborted)return;
      const context=includeVisible(start,books,pages,compact||visible('reader'),region,chosen);
      if(books.length&&!Object.keys(pages).length&&!context.regionImage&&!context.lectureNote&&!work?.ids&&work?.task!=='organize'&&work?.task!=='merge')throw Error('这些讲义没有文字层，请在原文里框选或选择整页提问。');
      if(work){
        const apply=await runStudy(start,request,work,pages,language,context,ctl.signal,s=>{if(!ctl.signal.aborted)setProgress(s);});
        if(ctl.signal.aborted)return;
        if(work.task==='quiz'||work.task==='flashcard'){
          setSolo(apply(next).focus);
          if(surface==='recall'||surface==='animation')setSurface('paper');
        }
        setRoom(prev=>prev.id===start.id?apply(prev):prev);
        if(narrow())setMobile('board');
        if(window.innerWidth<1400)setPanel(false);
        setReveal(n=>n+1);
        return;
      }
      const first=Object.values(pages).find(p=>p.text.length>=40);
      if(first&&chosen?.action!=='quiz')setPreview({doc:first.doc,page:first.page,name:first.name,quote:first.text.slice(0,160)});
      const seq=example?(force==='ink'?penDemo:demo):teach({...start,preferred:force},request,pages,language,ctl.signal,context,intent);
      let last=0,openedMobileBoard=false;
      let sheetId=start.board.find(b=>b.id===start.focus&&b.kind==='ink'&&!b.locked)?.id;
      for await(const action of seq){
        if(ctl.signal.aborted)return;
        const delay=(example&&force!=='ink'?1550:480)-(Date.now()-last);
        if(delay>0)await sleep(delay);
        while(frozen.current&&!ctl.signal.aborted)await sleep(65);
        if(ctl.signal.aborted)return;
        last=Date.now();
        if(action.kind!=='plan')setPreview(undefined);
        const id=uid();
        const pen=action.kind==='ink'?{id,elapsed:0,paused:false}:undefined;
        setLive(pen);
        // Do not let navigating to another drawing redirect incoming strokes.
        let beat=action;
        if(pen){
          const target=action.target||sheetId;
          const existing=start.board.some(b=>b.kind==='ink'&&b.id===target&&!b.locked);
          sheetId=target&&(existing||target===sheetId)?target:id;
          beat={...action,target:sheetId};
        }
        setRoom(prev=>{
          let next=migrate(applyAction(prev,beat,id));
          if(next.view==='atlas'&&next.focus&&beat.kind!=='plan'&&beat.kind!=='say'){
            const selectedByRequest=/选中|这[个几一块张]|刚才|上面|继续/.test(request)?start.atlas?.selected:undefined;
            next=next.focus===id?atlasAdded(next,[id],beat.related?.length?beat.related:selectedByRequest):atlasReveal(next,next.focus);
          }
          return followSource(next,beat.cite);
        });
        if(action.kind!=='plan'&&action.kind!=='say'){
          if(narrow()&&!openedMobileBoard&&wantsBoard){
            openedMobileBoard=true;setMobile('board');
          }
          if(!start.board.length&&window.innerWidth<1400)setPanel(false);
          setReveal(n=>n+1);
        }
        if(pen){
          // Hold the next streamed action until the pen and caption have played.
          // Each run owns its clock, so a cancelled turn cannot resume on a new sheet.
          let then=performance.now();
          const duration=inkDuration(action.rows);
          while(pen.elapsed<duration||frozen.current){
            await sleep(frozen.current?65:24);
            if(ctl.signal.aborted)return;
            const now=performance.now();
            if(!frozen.current)pen.elapsed+=now-then;
            then=now;
          }
        }
      }
    }catch(e){
      if(!ctl.signal.aborted){
        if(region||handout||work){
          setSelection(region);
          setAttachedNote(handout);
          setRoom(r=>r.draft?r:{...r,draft:request});
        }
        setError((e instanceof Error?e.message:'请求失败')+' 可以重新发送，已写好的内容会保留。');
      }
    }finally{
      if(running.current===ctl){running.current=null;setBusy(false);setPreview(undefined);setLive(undefined);freeze(false);}
    }
  }
  if(!ready)return <div className="cr-root">正在打开课堂…</div>;
  return <LectureNotesProvider key={owner} owner={owner} files={files} target={returnNote} onLocated={()=>setReturnNote(undefined)}><FindLecture.Provider value={findLecture}><RequestNote.Provider value={askNote}>
    <StudyHost.Provider value={{room,language,record,solo,focus:setSolo,setup:setSetup,prompt:promptStudy,cards:makeCards,
      restore:ids=>{setSolo(undefined);remember(room);setRoom(r=>atlasCommand(r,'show',ids));},
      edit:(id,study)=>setRoom(r=>({...r,board:r.board.map(b=>b.id===id?{...b,study}:b)}))}}>
    <div className="cr-root" data-preserve-language="true"
      onDragOver={e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault();}}
      onDrop={e=>{e.preventDefault();void add([...e.dataTransfer.files]);}}>
    <header className="cr-top">
      <button onClick={back} aria-label="返回 Dashboard"><ArrowLeft size={18}/></button>
      <button onClick={()=>setPanel(!panel)} aria-label="课堂和资料" aria-pressed={panel}><PanelLeft size={18}/></button>
      <b><Presentation size={19}/>{t('复习教室','Classroom')}</b><span className="cr-title">{title}</span>
      {!compact&&<LayoutPicker mode={mode} hasDocs={!!room.docs.length} choose={choose} single={!!max}/>}
      {!compact&&<button className="nb-only" aria-pressed={wide} onClick={()=>{setPanel(false);setMax(wide?undefined:'board');}}>
        {wide?<Minimize2 size={15}/>:<Maximize2 size={15}/>}{wide?'返回分栏':'只看白板'}
      </button>}
      <button className="cr-study-link" onClick={()=>setSetup({type:'quiz'})}><Check size={15}/>Quiz</button>
      <button className="cr-study-link" onClick={()=>setSetup({type:'flashcard'})}><Layers size={15}/>Flashcard</button>
      <button onClick={()=>{setPanel(true);setLibrary(true);}} disabled={blocked}><FolderOpen size={16}/>{t('资料','PDFs')} {enabled.length}</button>
      {!compact&&!wide&&!room.docs.length&&<button onClick={()=>board?closePane('board'):showPane('board')}>
        <Layers size={16}/>{board?t('收起白板','Hide board'):t('对话＋白板','Chat + board')}</button>}
    </header>
    {compact&&<nav className="cr-mobile" aria-label="课堂布局">
      {!!room.docs.length&&<button aria-pressed={mobile==='reader'} onClick={()=>showPane('reader')}>原文</button>}
      <button aria-pressed={mobile==='talk'} onClick={()=>showPane('talk')}>对话</button>
      <button aria-pressed={mobile==='board'} onClick={()=>showPane('board')}>只看白板</button>
    </nav>}
    {error&&!visible('talk')&&<div role="alert" className="cr-alert">{error}<button onClick={()=>showPane('talk')}>查看对话</button></div>}
    {storageError&&<div role="alert" className="cr-alert">本机存储不可用或已满，课堂可能未保存。</div>}
    <div className={'cr-body'+(room.docs.length?' has-docs':'')}>
      {panel&&<>
        <button className="cr-shade" aria-label="收起资料" onClick={()=>setPanel(false)}/>
        <aside className="cr-side">
          <div className="cr-row"><strong>{t('课堂资料','Materials')}</strong><button onClick={()=>setPanel(false)}><X size={16}/></button></div>
          <button className="cr-drop" onClick={()=>fileInput.current?.click()} disabled={blocked}>
            <Upload size={18}/>{upload||t('拖入或添加 PDF','Add PDFs')}</button>
          <input hidden type="file" multiple accept=".pdf,application/pdf" ref={fileInput} onChange={e=>{void add([...(e.currentTarget.files??[])]);e.currentTarget.value='';}}/>
          <button className="cr-outline" disabled={blocked} onClick={()=>setLibrary(true)}><FolderOpen size={16}/>{t('从资料库多选','Choose from library')}</button>
          <div className="cr-docs">{room.docs.map(d=><label key={d.id}>
            <input type="checkbox" disabled={blocked} checked={d.enabled} onChange={()=>setRoom(r=>({...r,docs:r.docs.map(x=>x.id===d.id?{...x,enabled:!x.enabled}:x)}))}/>
            <span title={d.name}>{d.name}</span><small>{d.count}p</small>
          </label>)}</div>
          <p>勾选的讲义按页检索文字。取消勾选不会清除历史对话和板书。</p>
          <div className="cr-row"><strong>{t('我的课堂','History')}</strong><button disabled={blocked} onClick={()=>switchRoom(emptyRoom())}>＋ 新建</button></div>
          <div className="cr-history">{rooms.map(r=><div key={r.id} className={room.id===r.id?'current':''}>
            <button title={r.name} disabled={blocked} onClick={()=>switchRoom(r)}>{r.name||(r.notebook&&activePage(r.notebook).title)||'新课堂'}</button>
            <button aria-label={'删除课堂 '+r.name} disabled={blocked} onClick={()=>void remove(r)}><Trash2 size={14}/></button>
          </div>)}</div>
          <small>课堂与 PDF 保存于本机浏览器</small>
        </aside>
      </>}
      <DeskLayout mode={mode} single={single} sizes={room.desk?.sizes?.[mode]}
        save={widths=>change(d=>({...d,sizes:{...d.sizes,[mode]:widths}}))}
        reader={room.docs.length?<LectureDock key={room.id} room={room} read={store.read} change={change} onAsk={askRegion} compare={compare}
          wide={max==='reader'} expand={()=>setMax(max==='reader'?undefined:'reader')} close={()=>closePane('reader')}
          lookup={lookup} clear={()=>setLookup(undefined)}/>:null}
        talk={<>
        {!compact&&!!room.docs.length&&<div className="cr-talk-bar">
          <b>课堂对话</b>
          <button aria-label={max==='talk'?'还原对话':'放大对话'} onClick={()=>setMax(max==='talk'?undefined:'talk')}>
            {max==='talk'?<Minimize2 size={15}/>:<Maximize2 size={15}/>}</button>
          <button aria-label="收起对话" onClick={()=>closePane('talk')}><X size={16}/></button>
        </div>}
        {!!room.plan.length&&<details className="cr-plan">
          <summary>教学计划　{room.step+1} / {room.plan.length}　·　{room.plan[room.step]}</summary>
          {room.plan.map((p,i)=><button key={i} onClick={()=>void send('请从教学计划的第 '+(i+1)+' 步开始：'+p)}>
            {i===room.step?<ChevronRight size={15}/>:i+1} {p}</button>)}
        </details>}
        <div className="cr-log" ref={log} aria-live="polite">
          {!room.messages.length?<div className="cr-intro">
            <Illustration/>
            <h1>{t('今天，想从哪里讲起？','Where shall we start?')}</h1>
            <p>{enabled.length?'已选 '+enabled.length+' 份讲义。直接问一个问题，或者让我规划这节课。':'选几份讲义，边聊边画。随时可以打断，换个方式讲。'}</p>
            <div className="cr-choices">
              {!enabled.length&&<button className="cr-solid" disabled={blocked} onClick={()=>setLibrary(true)}><FolderOpen size={17}/>选择讲义</button>}
              {!!enabled.length&&<>
                <button disabled={blocked} className="cr-solid" onClick={()=>void send('你来带我复习，先规划主线，再用板书讲第一小步。')}><Sparkles size={16}/>老师带我复习</button>
                <button disabled={blocked} onClick={()=>void send('跨讲义找出重要概念的联系，帮我画一张关系图。')}><Network size={16}/>串起知识点</button>
                <button disabled={blocked} onClick={()=>void send('先考我一道应用选择题，等我回答后再讲。')}><Check size={16}/>先考我</button>
              </>}
              <button disabled={blocked} onClick={()=>void send('示例课 · 共情和慈悲',true)}><Play size={15}/>体验示例课</button>
              <button onClick={()=>animate({kind:'demo',id:'bio'})}><Clapperboard size={15}/>动画讲解</button>
            </div>
            <small>示例使用本地预设内容，另开一间课堂</small>
          </div>:room.messages.map((m,i)=><div key={room.id+i} data-message={i} className={'cr-line '+m.role}>
            {m.stepId?<div className="cr-rich"><PaperText text={m.text}/><SourceLink cite={m.cite} refs={m.refs} open={openSource}/>
              <button className="cr-to-ink" disabled={!room.board.some(b=>b.id===m.block)} onClick={()=>show(m.block!,m.stepId)}><PenLine size={13}/>看这一步</button></div>
            :m.block?<><button onClick={()=>{show(m.block!);if(blocks.get(m.block!)?.study)setSolo(m.block);}} disabled={!blocks.has(m.block)}><Presentation size={16}/>{m.text}<ChevronRight size={15}/></button>
              {blocks.has(m.block)&&pinControl(fromBoard(blocks.get(m.block)!,i))}</>
              :m.role==='teacher'?<><PaperText text={m.text}/><SourceLink cite={m.cite} refs={m.refs} open={openSource}/></>:<>{m.text}<SourceLink cite={m.cite} open={openSource}/></>}
            {turns.has(i)&&(!busy||i<lastQuestion)&&<div>{pinControl(turns.get(i)!)}
              <button className="nb-pin" onClick={()=>animate(animateAnswer(turns.get(i)))}><Clapperboard size={14}/>动画讲解</button>
            </div>}
          </div>)}
          {busy&&<div className="cr-pulse">{paused?<button onClick={()=>freeze(false)}>板书已暂停，点此继续</button>:progress||'正在讲解，可以随时打断…'}</div>}
          {busy&&preview&&<aside className="cr-preview">
            <small>等老师时，可以先看一眼讲义</small>
            <p>{preview.quote}</p>
            <SourceLink cite={preview} open={openSource}/>
          </aside>}
        </div>
        <div className="cr-bottom">
          {error&&<div role="alert" className="cr-alert">{error}
            <button onClick={()=>setError('')}><X size={15}/></button></div>}
          {!!room.messages.length&&!busy&&<div className="cr-next">
            <button onClick={()=>void send('继续教学主线，接着上次停下的地方，讲下一步。')}><Play size={13}/>继续主线</button>
            <button onClick={()=>void send('用一个简单的例子再讲一遍刚才的重点。')}>换个例子</button>
            <button onClick={()=>void send('围绕刚才的内容出一道新选择题让我试试。')}>考考我</button>
            {error&&!selection&&!attachedNote&&<button onClick={()=>void send([...room.messages].reverse().find(m=>m.role==='user')?.text||'继续')}>重试</button>}
          </div>}
          <form className="cr-input" onSubmit={e=>{e.preventDefault();void send(room.draft,false,selection,attachedNote);}}>
            {attachedNote&&<div className="cr-attachment cr-note-attachment">
              <BookOpen size={16}/><details>
                <summary>{attachedNote.name} · P{attachedNote.page} · {attachedNote.title}</summary>
                {attachedNote.text.slice(0,8000)}
              </details>
              <button type="button" aria-label="移除讲解" onClick={removeNote}><X size={15}/></button>
            </div>}
            {selection&&<div className="cr-attachment">
              <img alt="待发送的讲义截图" src={selection.image}/>
              <span>{selection.name} · P{selection.page}<br/>发送时将附上{selection.fullPage?'整页':'框选'}截图</span>
              <button type="button" aria-label="移除截图" onClick={()=>setSelection(undefined)}><X size={15}/></button>
            </div>}
            <textarea ref={input} rows={2} maxLength={4000} aria-label="给老师发消息" value={room.draft}
              onChange={e=>setRoom(r=>({...r,draft:e.target.value}))}
              onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();void send(room.draft,false,selection,attachedNote);}}}
              placeholder={busy?'想打断老师？直接输入并发送…':'说说想学什么，或让我画出来…'}/>
            <div className="cr-row">
              <button type="button" onClick={()=>setLibrary(true)} disabled={blocked}><BookOpen size={15}/>{enabled.length?enabled.length+' 份资料':'添加资料'}</button>
              {busy&&<button type="button" onClick={stop}><Square size={12} fill="currentColor"/>停止</button>}
              <button className="cr-solid" disabled={!room.draft.trim()||!!upload} aria-label="发送">{busy&&'打断并提问'}<ArrowUp size={17}/></button>
            </div>
          </form>
          <small>内置 Gemini · {attachedNote?(attachedNote.text.length>8000?'将附上讲解前 8000 字及相关原文':'将附上所选讲解及相关原文'):selection?'发送截图和勾选资料的相关文字':enabled.length?'发送选中资料的相关文字，请核对原页':'未选讲义，将按通用知识讲解'}</small>
        </div>
        </>}
        board={<>
        {((surface!=='recall'&&surface!=='animation')||exercise)&&<div className="cr-tools nb-toolbar">
          {exercise?<><button style={{marginRight:'auto'}} onClick={()=>setSolo(undefined)}><ArrowLeft size={15}/>{surface==='paper'?'返回讲义':'返回白板'}</button>
            {pinControl(fromBoard(exercise,room.messages.findIndex(m=>m.block===exercise.id)))}</>:<>
          <label className="nb-views"><NotebookPen size={15}/>
            <select aria-label="白板视图" value={surface==='paper'?'paper':room.preferred} onChange={e=>layout(e.target.value as View|'auto'|'paper')}>
              <option value="paper">我的讲义</option>
              {(Object.keys(modes) as (keyof typeof modes)[]).map(v=><option key={v} value={v}>{modes[v]}</option>)}
            </select>
          </label>
          {surface==='archive'&&<>
            <button title="添加便签" onClick={()=>setNote(!note)}><PenLine size={16}/></button>
            <button title="撤销白板修改" disabled={!canUndo||busy} onClick={restore}><RotateCcw size={16}/></button>
          </>}
          <button className="nb-animate" onClick={()=>animate(animation)}><Clapperboard size={15}/>动画讲解</button>
          <button className="nb-recall" onClick={()=>{if(paused)freeze(false);setNote(false);setSurface('recall');}}><Network size={15}/>自己回忆</button>
          </>}
          <button title="收起白板" onClick={()=>closePane('board')}><X size={16}/></button>
        </div>}
        {note&&surface==='archive'&&!exercise&&<form className="cr-add" onSubmit={e=>{
          e.preventDefault();if(!noteText.trim())return;
          remember(room);const id=uid();
          setRoom(r=>{const next=applyAction(r,{kind:'note',title:'我的便签',text:noteText.trim(),target:'',rows:[],view:r.view},id);
            const pasted={...next,board:next.board.map(b=>b.id===id?{...b,locked:true}:b)};
            return r.view==='atlas'?atlasAdded(pasted,[id],r.atlas?.selected):pasted;});setNote(false);setNoteText('');setSolo(undefined);setReveal(n=>n+1);
        }}>
          <textarea autoFocus placeholder="记录自己的理解…" value={noteText} onChange={e=>setNoteText(e.target.value)} maxLength={2000}/>
          <button className="cr-solid">贴到白板</button>
        </form>}
        {busy&&progress&&!visible('talk')&&<div className="cr-study-wait">{progress}<button onClick={stop}>停止</button></div>}
        {exercise?<div className={'cr-pages cr-solo'+(exercise.kind==='table'?' cr-solo-table':'')}><Card key={exercise.id} b={exercise} active update={update} ask={ask} open={openSource}/></div>
          :surface==='animation'?<React.Suspense fallback={<div className="cr-empty">正在打开动画讲解…</div>}>
            <AnimationStudio key={room.id+'/'+paper.id} room={room} route={animation} language={language}
              read={store.read} notes={recallText(paper,room.board)} saved={saved} pin={pin}
              change={setAnimation} open={openSource} close={()=>setSurface('paper')}
              created={(entry,request)=>{
                setAnimation({kind:'view',entry});
                if(request)setRoom(r=>r.draft.trim()===request?{...r,draft:''}:r);
              }}
              ask={text=>{
                showPane('talk');removeNote();setSelection(undefined);
                setRoom(r=>({...r,draft:text+(r.draft?'\n'+r.draft:'')}));
                setTimeout(()=>input.current?.focus(),60);
              }}/>
          </React.Suspense>
          :surface==='recall'?<RecallPractice key={room.id+'/'+paper.id} room={room} pageId={paper.id}
            language={language} read={store.read} notes={recallText(paper,room.board)} state={paper.recall}
            save={recall=>changeBook(b=>editPage(b,paper.id,p=>({...p,recall})))}
            open={openSource} close={()=>setSurface('paper')}/>
          :surface==='paper'?<NotebookView key={room.id} room={room} change={changeBook} trace={trace} anchor={anchor}
            language={language} open={openSource} show={setSolo} play={entry=>animate({kind:'view',entry})}/>
          :room.view==='atlas'?<Atlas room={room} reveal={reveal} update={update} open={openSource} ask={ask}
            change={(edit,silent)=>{if(!silent)remember(room);setRoom(edit);}} onAction={action}/>
          :selected&&room.view==='ink'?<>
          <div className="cr-sheet-picker">
            <select aria-label="切换板书" value={selected.id} onChange={e=>show(e.target.value)}>
              {room.board.map((b,i)=><option key={b.id} value={b.id}>{i+1} · {b.title||b.text.slice(0,32)}</option>)}
            </select>
            {paused&&!selected.steps&&<button onClick={()=>freeze(false)}>继续</button>}
          </div>
          {selected.steps?.length?<InkBoard key={selected.id} block={selected} live={live} busy={busy} paused={paused} pause={()=>freeze(!paused)} seek={seek} update={update} ask={ask} open={openSource}/>
            :<div className="cr-pages"><Card key={selected.id} b={selected} active update={update} ask={ask} open={openSource}/>
              {!selected.study&&!busy&&<button className="cr-solid" onClick={()=>void send('请把当前选中的「'+selected.title+'」用手写白板重新讲一遍，保留原来的内容。')}><PenLine size={15}/>用手写白板重讲这块</button>}</div>}
        </>:room.board.length?<Board room={room} reveal={reveal} update={update} ask={ask} open={openSource}/>:<div className="cr-empty"><Presentation size={34}/>{room.view==='ink'?'手写白板已就绪，发送问题开始讲解':'老师的板书会出现在这里'}</div>}
        </>}/>
    </div>
    {library&&<div className="cr-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)setLibrary(false);}}>
      <section role="dialog" aria-label="添加课堂资料">
        <div className="cr-row"><strong>添加课堂资料</strong><button onClick={()=>setLibrary(false)}><X size={18}/></button></div>
        <label className="cr-drop"><Upload size={17}/>从电脑添加多份 PDF
          <input hidden type="file" multiple accept=".pdf,application/pdf" onChange={e=>void add([...(e.currentTarget.files??[])])}/></label>
        <input value={search} placeholder="搜索资料库中的 PDF" onChange={e=>setSearch(e.target.value)}/>
        <div className="cr-files">
          {!libraryItems.length&&<small>暂无匹配的讲义，可以直接拖入 PDF。</small>}
          {libraryItems.map(f=>{
            const added=room.docs.some(d=>d.name===f.fileName);
            return <label key={f.id}><input type="checkbox" checked={added||picked.includes(f.id)} disabled={added}
              onChange={()=>setPicked(prev=>prev.includes(f.id)?prev.filter(x=>x!==f.id):[...prev,f.id])}/>
              <FileText size={15}/>{f.fileName}</label>;
          })}
        </div>
        <div className="cr-row"><small>扫描件可框选提问</small>
          <button className="cr-solid" disabled={!picked.length||blocked} onClick={()=>void add(files.filter(f=>picked.includes(f.id)))}>添加所选 · {picked.length}</button>
        </div>
      </section>
    </div>}
    {setup&&<StudyMenu room={room} config={setup} busy={blocked} close={()=>setSetup(undefined)} cards={makeCards}
      show={id=>{show(id);setSolo(id);}} create={(message,spec)=>{setSetup(undefined);void send(message,false,undefined,undefined,spec);}}/>}
  </div></StudyHost.Provider></RequestNote.Provider></FindLecture.Provider></LectureNotesProvider>;
}
