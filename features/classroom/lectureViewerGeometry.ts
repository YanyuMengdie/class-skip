import type {PageViewport} from 'pdfjs-dist';
import type {TextContent} from 'pdfjs-dist/types/src/display/api';

// A fraction of the rendered page. Keeping these coordinates independent of
// device pixels allows highlights and selections to survive resizing and zoom.
export type Box={x:number;y:number;w:number;h:number};
type Run=Box & {text:string;vertical:boolean;reverse:boolean};
const clamp=(n:number)=>Math.max(0,Math.min(1,n));

export function textRuns(content:TextContent,view:Pick<PageViewport,'width'|'height'|'convertToViewportPoint'>):Run[]{
  const runs:Run[]=[];
  for(const item of content.items){
    if(!('str' in item)||!item.str.trim())continue;
    const [a,b,c,d,x,y]=item.transform;
    const style=content.styles[item.fontName];
    const len=Math.hypot(a,b)||1, ascent=style?.ascent||.84;
    const [dx,dy]=style?.vertical?[0,-item.height]:[item.width*a/len,item.width*b/len];
    const [ux,uy]=style?.vertical?[item.width,0]:[c,d];
    const coords=[[0,0],[0,1],[1,0],[1,1]].map(([along,down])=>
      view.convertToViewportPoint(x+along*dx+(ascent-down)*ux,y+along*dy+(ascent-down)*uy));
    const xs=coords.map(([u])=>u/view.width),ys=coords.map(([,v])=>v/view.height);
    const left=Math.min(...xs),top=Math.min(...ys);
    const w=Math.max(...xs)-left,h=Math.max(...ys)-top;
    const vertical=Math.abs(ys[2]-ys[0])>Math.abs(xs[2]-xs[0]);
    const axis=vertical?ys:xs;
    if(w>0&&h>0)runs.push({x:left,y:top,w,h,text:item.str,vertical,reverse:(axis[2]<axis[0])!==(item.dir==='rtl')});
  }
  return runs;
}

const clean=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[\s\u00ad\u200b]/g,'');

// PDF text runs may contain a word or an entire line. Approximate character
// offsets inside each run; the attached image always uses the exact crop.
function range(run:Run,start:number,end:number):Box{
  if(run.reverse)[start,end]=[1-end,1-start];
  return run.vertical?{x:run.x,y:run.y+start*run.h,w:run.w,h:(end-start)*run.h}
    :{x:run.x+start*run.w,y:run.y,w:(end-start)*run.w,h:run.h};
}

export function highlightBoxes(runs:Run[],term:string){
  const needle=clean(term),boxes:Box[]=[];
  if(!needle)return boxes;
  let joined='';
  const spans=runs.map(run=>{
    const start=joined.length;
    joined+=clean(run.text);
    return {run,start,end:joined.length};
  });
  let cursor=0;
  for(let at=joined.indexOf(needle);at!==-1&&boxes.length<100;at=joined.indexOf(needle,at+needle.length)){
    const stop=at+needle.length;
    while(cursor<spans.length&&spans[cursor].end<=at)cursor++;
    for(let i=cursor;i<spans.length&&spans[i].start<stop;i++){
      const {run,start,end}=spans[i];
      if(end===start)continue;
      boxes.push(range(run,clamp((at-start)/(end-start)),clamp((stop-start)/(end-start))));
    }
  }
  return boxes;
}

export function selectedText(runs:Run[],area:Box){
  const result:string[]=[];
  for(const r of runs){
    const left=clamp((area.x-r.x)/r.w),top=clamp((area.y-r.y)/r.h);
    const right=clamp((area.x+area.w-r.x)/r.w),bottom=clamp((area.y+area.h-r.y)/r.h);
    if((r.vertical?right-left:bottom-top)<.25)continue;
    let [s,e]=r.vertical?[top,bottom]:[left,right];
    if(e<=s)continue;
    if(r.reverse)[s,e]=[1-e,1-s];
    const chars=Array.from(r.text);
    result.push(chars.slice(Math.floor(s*chars.length),Math.ceil(e*chars.length)).join(''));
  }
  return result.join(' ').trim().slice(0,4000);
}

export function jpegCrop(page:HTMLCanvasElement,area:Box){
  const target=document.createElement('canvas');
  const w=area.w*page.width,h=area.h*page.height;
  let scale=Math.min(1,1600/Math.max(w,h));
  for(let pass=0;pass<4;pass++){
    target.width=Math.max(1,Math.round(w*scale));target.height=Math.max(1,Math.round(h*scale));
    const ctx=target.getContext('2d');
    if(!ctx)return '';
    ctx.drawImage(page,page.width*area.x,page.height*area.y,w,h,0,0,target.width,target.height);
    const url=target.toDataURL('image/jpeg',.88-pass*.08);
    if(url.startsWith('data:image/jpeg;base64,')&&url.length<1_500_000)return url;
    scale*=.75;
  }
  return '';
}
