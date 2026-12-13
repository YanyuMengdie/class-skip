import type {Cite} from './lesson';

export type FlashItem={
  id:string;front:string;back:string;hint:string;concept:string;cite?:Cite;table?:string[][];
};
export type Grade=0|1|2|3;
export const ratings=['没想起来','靠提示想起','独立想起','非常熟悉'] as const;
type Progress={at:number;due:number;grade:Grade;days:number;seen:number;independent:number};
export type Deck={
  type:'flashcard';items:FlashItem[];
  // IDs survive reordering. The cursor and the schedule are saved with the room.
  queue:string[];done:number;records:Record<string,Progress>;
  paused?:boolean;reverse?:boolean;hinted?:string[];
};
export type StudyScope='due'|'all'|'weak';
export const day=86400000;

export function createDeck(items:FlashItem[]):Deck{
  return appendCards({type:'flashcard',items:[],queue:[],done:0,records:{}},items);
}

export function appendCards(deck:Deck,items:FlashItem[]):Deck{
  const ids=new Set(deck.items.map(c=>c.id));
  const additions=items.filter(c=>{
    if(!c.id||ids.has(c.id)||!c.front.trim()||!c.back.trim())return false;
    ids.add(c.id);return true;
  });
  if(!additions.length)return deck;
  return {...deck,items:[...deck.items,...additions],queue:[...deck.queue,...additions.map(c=>c.id)],
    done:deck.queue.length?deck.done:0};
}

export function deckSummary(d:Deck,now=Date.now()){
  let reviewed=0,known=0,due=0;
  const weak:FlashItem[]=[];
  for(const item of d.items){
    const r=d.records[item.id];
    if(!r||r.due<=now)due++;
    if(r){
      reviewed++;
      if(r.grade>=2)known++;else weak.push(item);
    }
  }
  return {total:d.items.length,due,reviewed,known,weak};
}

export function beginRound(deck:Deck,scope:StudyScope,now=Date.now()):Deck{
  const queue=deck.items.map(c=>c.id).filter(id=>{
    const r=deck.records[id];
    return scope==='due'?(!r||r.due<=now):scope==='weak'?r?.grade<=1:true;
  });
  if(scope==='due')queue.sort((a,b)=>(deck.records[a]?.due??Infinity)-(deck.records[b]?.due??Infinity));
  return {...deck,queue,done:0,paused:false,hinted:[]};
}

export function shuffled(deck:Deck,random=Math.random):Deck{
  const queue=[...deck.queue];
  for(let i=queue.length-1;i>0;i--){
    const j=Math.floor(random()*(i+1));
    [queue[j],queue[i]]=[queue[i],queue[j]];
  }
  return {...deck,queue};
}

export function nextDelay(deck:Deck,id:string,grade:Grade,now=Date.now()){
  if(grade===0)return 10*60000;
  if(grade===1)return 6*3600000;
  const prev=deck.records[id];
  // Extra practice before a scheduled review should not compound the interval.
  if(prev&&prev.grade>=2&&prev.due>now)return prev.due-now;
  const base=grade===3?4:1;
  return day*Math.min(180,Math.max(base,Math.ceil((prev?.days??0)*(grade===3?3:2))));
}

export function rateCard(deck:Deck,id:string,grade:Grade,at=Date.now()):Deck{
  if(deck.paused||deck.queue[0]!==id||grade>1&&deck.hinted?.includes(id))return deck;
  const r=deck.records[id],delay=nextDelay(deck,id,grade,at);
  const days=r&&r.due>at&&grade>=2&&r.grade>=2?r.days:delay/day;
  const record={at,due:at+delay,grade,days,seen:(r?.seen??0)+1,independent:(r?.independent??0)+(grade>=2?1:0)};
  return {...deck,done:deck.done+1,queue:deck.queue.slice(1),hinted:deck.hinted?.filter(k=>k!==id),
    records:{...deck.records,[id]:record}};
}

export function removeCard(deck:Deck,id:string):Deck{
  const records={...deck.records};
  delete records[id];
  return {...deck,queue:deck.queue.filter(k=>k!==id),hinted:deck.hinted?.filter(k=>k!==id),
    items:deck.items.filter(c=>c.id!==id),records};
}

export function saveCard(deck:Deck,item:FlashItem):Deck{
  const items=deck.items.map(c=>c.id===item.id?item:c);
  return items.includes(item)?{...deck,items}:appendCards(deck,[item]);
}

// A comparison tests recall in both directions: attributes or the row labels.
export function comparisonMask(row:number,col:number,reverse=false){
  return row>0&&(reverse?col===0:col>0);
}

// Explicit marks avoid hiding ordinary double braces in equations and code.
export function clozeText(text:string,reveal:boolean){
  return text.replace(/\{\{c1::([^{}\n]+)\}\}/g,reveal?'$1':'〔　?　〕');
}
