import React, { useEffect, useRef, useState } from 'react';
import { loadPdfDocumentFromFile } from '@/lib/pdf/pdfUtils';
import { normalize, type Question, type Source } from './model';
import { sourceFile } from './generate';

export function Evidence({source,q}:{source?:Source;q:Question}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [message,setMessage]=useState('正在打开原页…');
  const [zoom,setZoom]=useState(1);
  useEffect(()=>{
    let active=true;
    const render=async()=>{
      const pdf=await loadPdfDocumentFromFile(await sourceFile(source));
      try {
        if (!active) return;
        const page=await pdf.getPage(q.page);
        const text=await page.getTextContent();
        const items=text.items.filter(item=>'str' in item);
        const needle=normalize(q.quote);
        const start=items.map(item=>normalize(item.str)).join('').indexOf(needle);
        if (!active) return;
        if (start<0) throw new Error('此页未匹配摘录，文件可能已经变化。');
        const viewport=page.getViewport({scale:Math.min(3,2000/page.getViewport({scale:1}).width)});
        const el=canvas.current!;
        el.width=viewport.width; el.height=viewport.height;
        const ctx=el.getContext('2d')!;
        await page.render({canvas:el,canvasContext:ctx,viewport}).promise;
        if (!active) return;
        let offset=0;
        ctx.fillStyle='rgba(246,196,44,.35)';
        for (const item of items) {
          const end=offset+normalize(item.str).length;
          if (end>start && offset<start+needle.length && item.width>0) {
            const [, , , , x,y]=item.transform;
            const [x1,y1,x2,y2]=viewport.convertToViewportRectangle([x,y-item.height*.2,x+item.width,y+item.height]);
            ctx.fillRect(x1,y1,x2-x1,y2-y1);
          }
          offset=end;
        }
        setMessage('');
      } finally { await pdf.destroy(); }
    };
    void render().catch(e=>{if(active) setMessage('原页加载失败。'+e.message);});
    return ()=>{active=false;};
  },[source?.id,q]);
  return <div className="pq-evidence">
    <div className="pq-row"><strong>第 {q.page} 页</strong><button onClick={()=>setZoom(z=>z===1?1.8:1)}>{zoom===1?'放大':'适应宽度'}</button></div>
    {message && <p role="status">{message}</p>}
    <div style={{overflow:'auto'}}><canvas ref={canvas} aria-label={'原文第 '+q.page+' 页'} style={{width:zoom*100+'%',maxWidth:'none',display:message?'none':'block'}} /></div>
  </div>;
}
