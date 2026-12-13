import type { Cite, Material, Page } from './lesson';

export type Reference = Cite & {row?:number; col?:number};
const plain=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[\s\u00ad\u200b]+/g,'');
const searchText=(s:string)=>s.normalize('NFKC').replace(/[\u00ad\u200b]/g,'')
  .replace(/(\p{Script=Han})\s+(?=\p{Script=Han})/gu,'$1').replace(/\s+/g,' ').trim();
const lecture=/(?:^|[^a-z0-9])l(?:ec(?:ture)?)?[\s_.-]*(\d{1,3})(?!\d)/i;
const lectureNo=(name:string)=>name.normalize('NFKC').match(lecture)?.[1];

export function lectureLabel(name:string){
  const number=lectureNo(name);
  return number?'L'+String(Number(number)).padStart(2,'0'):name.replace(/\.pdf$/i,'');
}

function coordinate(n:unknown){
  if(typeof n==='number'&&Number.isInteger(n))return n;
  return typeof n==='string'&&/^\d{1,2}$/.test(n)?Number(n):-1;
}

/** Only the supplied page catalogue can resolve a model's source ID. An action
 * from an older server may have only source/quote. Never use a lecture name or
 * a page number written by the model as a substitute for verified evidence. */
export function references(raw:unknown,pages:Record<string,Page>):Reference[]{
  if(!raw||typeof raw!=='object')return [];
  const a=raw as Record<string,unknown>;
  const rows=a.kind==='table'&&Array.isArray(a.rows)?a.rows:[];
  const result:Reference[]=[];
  for(const ref of [a,...(Array.isArray(a.refs)?a.refs.slice(0,48):[])]){
    if(typeof ref?.source!=='string'||typeof ref.quote!=='string')continue;
    const source=ref.source.trim(),quote=ref.quote.trim();
    if(!Object.hasOwn(pages,source)||quote.length>350)continue;
    const page=pages[source],needle=plain(quote);
    if(!page?.text||needle.length<4||!plain(page.text).includes(needle))continue;
    const cite:Reference={doc:page.doc,name:page.name,page:page.page,quote};
    const row=coordinate(ref.row),col=coordinate(ref.col);
    if(ref!==a&&(row!==-1||col!==-1)){
      if(row<1||row>=37||col<0||col>=6||!Array.isArray(rows[row])||typeof rows[row][col]!=='string')continue;
      // If a cell explicitly names lectures, a different lecture's excerpt
      // must not appear as its source even if that excerpt exists.
      const actual=lectureNo(page.name);
      const mentions=Array.from(rows[row][col].matchAll(new RegExp(lecture,'gi')),m=>Number(m[1]));
      if(actual&&mentions.length&&!mentions.includes(Number(actual)))continue;
      cite.row=row;
      cite.col=col;
    }
    const duplicate=result.findIndex(r=>r.doc===cite.doc&&r.page===cite.page&&
      (r.row===undefined||cite.row===undefined||(r.row===row&&r.col===col)));
    if(duplicate===-1)result.push(cite);
    else if(result[duplicate].row===undefined&&cite.row!==undefined)result[duplicate]=cite;
  }
  return result;
}

/** Search the full local text of the supplied books, independently of the
 * smaller excerpts used for generation. Prefer exact phrases and rotate
 * through books so a long lecture cannot crowd all other lectures out. */
export function searchLectures(books:{doc:Material;pages:string[]}[],query:string,limit=60):Cite[]{
  const input=searchText(query).slice(0,180);
  if(!input||limit<=0)return [];
  const lectureFilter=lectureNo(input);
  const pagePattern=/(?:\b(?:page|p)\.?\s*(\d{1,5})\b|第\s*(\d{1,5})\s*页)/i;
  const page=input.match(pagePattern);
  const wanted=page?Number(page[1]||page[2]):undefined;
  const words=input.replace(lecture,' ').replace(pagePattern,' ').trim().toLowerCase().split(/\s+/)
    .filter(word=>word&&!/^[·•|]$/.test(word));
  if(!words.length&&!lectureFilter&&wanted===undefined)return [];
  const phrase=words.join(' ');
  const buckets=books.map(({doc,pages})=>{
    const n=lectureNo(doc.name);
    if(lectureFilter&&(!n||Number(n)!==Number(lectureFilter)))return [];
    const hits:{cite:Cite;rank:number}[]=[];
    for(let i=0;i<pages.length;i++){
      if(wanted!==undefined&&wanted!==i+1)continue;
      const text=searchText(pages[i]);
      const lower=text.toLowerCase();
      const exact=lower.indexOf(phrase);
      const positions=words.map(w=>lower.indexOf(w));
      if(exact<0&&positions.some(p=>p<0))continue;
      const position=exact>=0?exact:Math.min(...positions);
      const start=Math.max(0,position-34);
      const quote=text.slice(start,Math.max(start+114,position+phrase.length));
      hits.push({cite:{doc:doc.id,name:doc.name,page:i+1,quote},rank:(exact<0?2:0)+(position<80?0:1)});
    }
    return hits.sort((a,b)=>a.rank-b.rank||a.cite.page-b.cite.page);
  });
  const result:Cite[]=[];
  for(let i=0;result.length<limit;i++){
    const group=buckets.map(b=>b[i]).filter(Boolean);
    if(!group.length)break;
    result.push(...group.sort((a,b)=>a.rank-b.rank).map(h=>h.cite));
  }
  return result.slice(0,limit);
}
