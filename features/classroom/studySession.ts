import {references,lectureLabel} from './citations';
import {atlasAdded,atlasCommand,atlasPatch,connect,heading,lenses} from './atlasModel';
import {createDeck,deckSummary,type FlashItem} from './flashDeckModel';
import {uid,type Room,type Block,type Page} from './lesson';
import {collectTurns} from './notebook';
import {withPane,type ReadingContext} from './lectureDesk';
import {createQuiz,summary,type QuizQuestion,type QuizGrade} from './quizStudioModel';
import {decodeQuestion,decodeCard,fromQuestions,legacy,maxItems,overview,scopePages,studyBlock,textOf,type StudySpec} from './studyTools';
import {generate} from './transport';

type Data=Record<string,unknown>;
type Edit=(r:Room)=>Room;
const objects=async function*(context:Data,signal:AbortSignal){
  for await(const x of generate(JSON.stringify(context),signal)){
    if(x&&typeof x==='object'&&!Array.isArray(x))yield x as Data;
  }
};

export async function gradeResponse(q:QuizQuestion,response:string,language:string,signal:AbortSignal):Promise<QuizGrade>{
  const {question,rubric,answer,explanation,cite}=q;
  const study={task:'grade',response:response.slice(0,6000),question:{question,rubric,answer,explanation,quote:cite?.quote}};
  let grade:QuizGrade|undefined;
  for await(const {hits,feedback} of objects({language,request:'根据评分点逐项核对我的回答。',study},signal)){
    if(Array.isArray(hits)&&hits.length===rubric.length&&hits.every(x=>typeof x==='boolean')&&textOf(feedback)){
      grade={hits,feedback:textOf(feedback)};
    }
  }
  if(!grade)throw Error('评分点不完整，请重试。');
  return grade;
}

export function migrate(r:Room):Room{
  if(!r.board.some(b=>b.kind==='quiz'&&!b.study))return r;
  return {...r,board:r.board.map(b=>b.kind==='quiz'&&!b.study?{...b,study:legacy(b)}:b)};
}

export function insertBlock(r:Room,b:Block,ids:string[]=[]):Room{
  const block={...b,x:(r.board.length%2)*425,y:Math.floor(r.board.length/2)*630};
  const next:Room={...r,name:r.name||block.title,focus:block.id,board:[...r.board,block],
    messages:[...r.messages,{role:'teacher',text:block.title,block:block.id}]};
  return withPane(atlasAdded(next,[block.id],ids,b.originals?'合并来源':'练习'),'board');
}

export function combineTable(raw:Data,blocks:Block[],pages:Record<string,Page>):Block|undefined{
  const rows=Array.isArray(raw.rows)?raw.rows.slice(0,37).map(row=>Array.isArray(row)?row.slice(0,6).map(v=>textOf(v,700)):[]):[];
  if(rows.length<2||rows[0].length<2||!rows.every(r=>r.length===rows[0].length&&r[0]))return;
  const refs=references({...raw,kind:'table',rows},pages);
  const origins=Array.isArray(raw.origins)?raw.origins:[];
  const used=new Set<string>();
  rows.slice(1).forEach((_,i)=>{
    const ids=origins.length===rows.length-1?origins[i]:origins[i+1];
    if(!Array.isArray(ids))return;
    for(const b of blocks.filter(b=>ids.includes(b.id))){
      used.add(b.id);
      // These links are provenance for the row, not evidence for a particular claim in a cell.
      if(b.cite&&!refs.some(c=>c.row===i+1&&c.doc===b.cite!.doc&&c.page===b.cite!.page))
        refs.push({...b.cite,row:i+1,col:0});
    }
  });
  return {id:uid(),kind:'table',title:textOf(raw.title,120)||'综合对照表',topic:textOf(raw.concept,80),view:'atlas',rows,
    x:0,y:0,text:'',target:'',refs,cite:refs[0],originals:[...used]};
}

export function directCommand(request:string){
  if(/^(?:请|帮我|请帮我)?(?:全部显示|显示全部|显示所有|恢复全部|回到全图|全局视图)(?:的)?(?:板书|内容|模块|卡片|图层)?[。！! ]*$/.test(request.trim()))return 'show';
  if(/重连|擦掉.{0,8}连线/.test(request))return 'reconnect';
  if(/按.{0,3}(掌握|熟练)/.test(request))return 'mastery';
  if(/按.{0,3}(讲义|课件|章节|lecture|pdf)/i.test(request))return 'lecture';
  if(/按.{0,3}(实验|研究)/.test(request))return 'experiment';
  if(/按.{0,3}(概念|知识点|主题)/.test(request))return 'concept';
  if(/按.{0,3}(易混|混淆)/.test(request))return 'confusion';
  if(/^(请|帮我|把|重新|一下|白板|画布|整理|排列|布局|排版|重排|全部|[，。 ])+$/.test(request))return 'arrange';
}

export function organize(ops:Data[],blocks:Block[]):Edit{
  const valid=new Set(blocks.map(b=>b.id));
  const actions:Edit[]=[];
  for(const op of ops){
    const cmd=textOf(op.command);
    const ids=Array.isArray(op.ids)?[...new Set(op.ids.filter((v):v is string=>valid.has(v)))]:[];
    if(Object.hasOwn(lenses,cmd)||['arrange','reconnect'].includes(cmd))actions.push(r=>atlasCommand(r,cmd));
    else if(ids.length&&['hide','show','focus','fold','expand','group','ungroup','recall','left','right','above','below'].includes(cmd))actions.push(r=>atlasCommand(r,cmd,ids));
    else if(cmd==='link'&&ids.length>=2)actions.push(r=>{
      let next=r;
      for(const target of ids.slice(1)){
        if([target,ids[0]].every(id=>r.board.some(b=>b.id===id)))next=atlasPatch(next,{links:connect(next.atlas??{},ids[0],target,textOf(op.label,32)||'关联')});
      }
      return next;
    });
  }
  if(!actions.length)throw Error('没有找到对应的板书，可以先选中要整理的部分。');
  return r=>{
    const next=actions.reduce((room,edit)=>edit(room),r);
    return atlasPatch({...next,view:'atlas',preferred:'atlas',messages:[...next.messages,{role:'system',text:'白板已整理，可用右上角的撤销恢复。'}]},
      {revision:(next.atlas?.revision??0)+1,viewport:undefined});
  };
}

function snippet(b:Block,max:number){
  const d=b.study;
  const content=d?.type==='quiz'?d.questions.map(q=>q.question):d?.type==='flashcard'?d.items.map(i=>i.front):
    b.steps?b.steps.map(s=>s.text):[b.text,b.rows];
  return {id:b.id,title:heading(b).slice(0,180),topic:b.topic,experiment:b.experiment,locked:b.locked,progress:overview(b),
    sources:[...new Set((b.refs?.length?b.refs:b.cite?[b.cite]:[]).map(c=>lectureLabel(c.name)+' P'+c.page))].slice(0,8),
    content:JSON.stringify(content).slice(0,max)};
}

export async function runStudy(r:Room,request:string,spec:StudySpec,all:Record<string,Page>,language:string,
  context:ReadingContext,signal:AbortSignal,progress:(s:string)=>void):Promise<Edit>{
  const {task}=spec;
  const enabled=r.docs.filter(d=>d.enabled);
  const pages=scopePages(request,all,spec.doc);
  const docs=new Set(Object.values(pages).map(p=>p.doc));
  if((task==='quiz'||task==='flashcard')&&!docs.size&&Object.keys(all).length&&!context.regionImage&&!context.lectureNote)throw Error('没找到这份讲义的文字，请核对讲次或资料勾选。');
  const active=r.view==='atlas'?r.atlas?.selected:undefined;
  const global=/所有|全部|整块|整个|全都/.test(request);
  const useSelection=!global&&(task==='merge'&&Number(active?.length)>1||/选中|选的|这几[块张个]|这些板书/.test(request));
  const chosen=spec.ids?.length?spec.ids:useSelection?active:undefined;
  const selected=r.board.filter(b=>chosen?.includes(b.id));
  const editing=task==='merge'||task==='organize';
  const direct=task==='organize'&&directCommand(request);
  if(direct==='show')return room=>atlasCommand(room,'show');
  if(direct)return organize([{command:direct}],r.board);
  // After ordinary conversation the focused board can be many turns old.
  // Use the just-completed exchange only for follow-ups without a narrower scope.
  const recent=!chosen&&!editing&&!spec.weak&&!spec.doc&&pages===all&&!context.selection&&!context.lectureNote
    &&/刚才|这段|上面|考考我|quiz me on (?:this|that)/i.test(request)
    ?collectTurns(r.messages).get(r.messages.length-1):undefined;
  const lastExchange=recent?.type==='dialogue'&&recent.refs.every(ref=>docs.has(ref.doc))
    ?{question:recent.title.slice(0,600),answer:recent.text.slice(0,4200)}:undefined;
  const relevant=chosen?selected:editing?r.board:!lastExchange&&!spec.doc&&!spec.weak&&/刚才|这[个道一]|当前|再来|再出|考考我/.test(request)?r.board.filter(b=>b.id===r.focus):[];
  const blocks=relevant.filter(b=>!b.cite||enabled.some(d=>d.id===b.cite!.doc)&&(editing||docs.has(b.cite.doc)));
  if(!editing&&!Object.keys(pages).length&&spec.doc&&!context.regionImage)throw Error('所选讲义没有可用的文字，试试框选原页出题。');
  if((editing||chosen)&&!blocks.length)throw Error('请先选中板书，并勾选对应的讲义。');
  const detail=blocks.map(b=>({...snippet(b,Math.min(6000,Math.floor(44000/blocks.length))),
    selected:global?undefined:active?.includes(b.id),hidden:r.atlas?.hidden?.includes(b.id)}));
  const weak=spec.weak?r.board.filter(b=>!chosen||chosen.includes(b.id)).flatMap(b=>b.study?.type==='quiz'?summary(b.study).weak:[])
    .filter(q=>!q.cite||docs.has(q.cite.doc)):[];
  const weakCards=spec.weak?r.board.filter(b=>!chosen||chosen.includes(b.id)).flatMap(b=>b.study?.type==='flashcard'?deckSummary(b.study).weak:[])
    .filter(c=>!c.cite||docs.has(c.cite.doc)):[];
  if(spec.weak&&!weak.length&&!weakCards.length)throw Error('这次范围里还没有错题、拿不准的题或待加强的卡片。');
  if(task==='flashcard'&&weak.length){
    const qs=weak.slice(-(spec.count||maxItems));
    const b=studyBlock(createDeck(fromQuestions(qs)),'错题与不确定项 · '+qs.length+' 张');
    return room=>insertBlock(room,b,chosen);
  }
  const inputs={language,request,lastExchange,...(editing?{}:context),
    topic:!lastExchange&&!blocks.length&&!docs.size?r.plan[r.step]||r.name:undefined,
    reading:editing?undefined:context.reading?.filter(v=>Object.hasOwn(pages,v.source)),
    documents:enabled.flatMap((d,i)=>docs.has(d.id)?[['D'+(i+1),d.name,d.count]]:[]),
    excerpts:task==='organize'?{}:Object.fromEntries(Object.entries(pages).map(([key,p])=>[key,p.text]))};
  if(editing){
    progress(task==='merge'?'正在核对来源，整理对照表…':'正在整理白板…');
    const ops:Data[]=[];
    for await(const op of objects({...inputs,study:{task,blocks:detail}},signal))ops.push(op);
    if(task==='organize')return organize(ops,blocks);
    const table=ops[0]&&combineTable(ops[0],blocks,pages);
    if(!table)throw Error('这张表不完整，原板书已保留。');
    // A global or explicit selection defines the sources even when the tutor
    // omits a row attribution. Keep decks and assessments visible.
    const full=chosen||global;
    const ids=full?blocks.map(b=>b.id):table.originals??[];
    table.originals=ids;
    return room=>{
      const hide=room.board.filter(b=>ids.includes(b.id)&&!b.locked&&!b.study).map(b=>b.id);
      return insertBlock(atlasCommand(room,'hide',hide),table,ids);
    };
  }
  const total=spec.kinds?.length??spec.count??0;
  if(!Number.isSafeInteger(total)||total<1||total>maxItems||task==='quiz'&&!spec.kinds?.length)throw Error('每次可生成 1–'+maxItems+' 道题或卡片。');
  const quiz=task==='quiz',items=new Map<number,QuizQuestion|FlashItem>();
  const avoid:string[]=[],used=new Set<string>();
  const weakTopics=[...weak,...weakCards].map(q=>[q.concept,('front' in q?q.front:q.question).slice(0,180)]).slice(-40);
  const missing=()=>Array.from({length:total},(_,i)=>i).filter(i=>!items.has(i));
  const format=()=>progress('正在准备'+(quiz?'题组':'闪卡')+' · 已核对 '+items.size+' / '+total);
  format();
  for(let round=0;round<2&&items.size<total;round++){
    const pending=missing();
    while(pending.length){
      const indices=pending.splice(0,8);
      const study={task,blocks:detail,weakTopics,avoid:avoid.slice(-36),kinds:spec.kinds&&indices.map(i=>spec.kinds![i]),count:indices.length};
      for await(const raw of objects({...inputs,study},signal)){
        const item=quiz?decodeQuestion(raw,pages):decodeCard(raw,pages);
        if(!item)continue;
        const prompt='question' in item?item.question:item.front;
        const key=prompt.replace(/^(Q?\d+[.、\s]*)|\s+/gi,'').toLocaleLowerCase();
        if(!key||used.has(key))continue;
        const i=indices.find(i=>!items.has(i)&&(!quiz||spec.kinds![i]===raw.kind));
        if(i===undefined)continue;
        items.set(i,item);avoid.push(prompt.slice(0,160));used.add(key);format();
      }
    }
  }
  if(items.size!==total)throw Error('题目或卡片有重复、缺项，未能凑齐 '+total+' 项。请缩小题量或扩大材料范围。');
  const ordered=Array.from({length:total},(_,i)=>items.get(i)!);
  const label=docs.size===1?lectureLabel(Object.values(pages)[0].name):selected.length?heading(selected[0]).slice(0,26):'课堂';
  const title=label+' · '+(quiz?(spec.mode==='exam'?'模拟考试':'Quiz')+' '+total+' 题':'Flashcard '+total+' 张');
  const block=studyBlock(quiz?createQuiz(ordered as QuizQuestion[],spec.mode):createDeck(ordered as FlashItem[]),title);
  return room=>insertBlock(room,block,chosen);
}
