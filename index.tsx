import 'katex/dist/katex.min.css';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from '@/App';
import { installCompanionDictation } from '@/services/companionDictation';
import { generateReadingContent } from '@/services/readingAstraClient';

installCompanionDictation();
const catRequests = new Map<string, AbortController>();
window.addEventListener('cat-ai-stop', event => catRequests.get((event as CustomEvent).detail)?.abort());
window.addEventListener('cat-ai', async event => {
  const { id, selection, question, title, plan, pdf, messages } = (event as CustomEvent).detail;
  if(typeof id==='string' && Array.isArray(messages)){
    const controller=new AbortController();
    catRequests.set(id,controller);
    let result;
    try{
      const response=await fetch('/api/companion/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({messages}),signal:controller.signal});
      result=await response.json();
    }catch{result={error:'书房的对话服务暂时不可用。'};}
    finally{catRequests.delete(id);}
    window.dispatchEvent(new CustomEvent('cat-answer-'+id,{detail:result}));
    return;
  }
  if(pdf && typeof id==='string' && typeof pdf.data==='string' && pdf.data.length<=24*1024*1024){
    const controller=new AbortController();
    catRequests.set(id,controller);
    try{
      const {readBriefPdf}=await import('@/features/canvas/brief/syllabusPdf');
      const bytes=Uint8Array.from(atob(pdf.data),c=>c.charCodeAt(0));
      const pages=await readBriefPdf(new File([bytes],pdf.name,{type:'application/pdf'}),controller.signal);
      window.dispatchEvent(new CustomEvent('cat-answer-'+id,{detail:{pages}}));
    }catch{
      window.dispatchEvent(new CustomEvent('cat-answer-'+id,{detail:{error:'PDF 文字提取失败。'}}));
    }finally{catRequests.delete(id);}
    return;
  }
  if (typeof id !== 'string' || typeof question !== 'string' || (!plan && (typeof selection !== 'string' || !selection.trim()))) return;
  const controller = new AbortController();
  catRequests.set(id, controller);
  let detail;
  try {
    const answer = await generateReadingContent({
      model: 'gemini',
      contents: plan ? question : JSON.stringify({ page: title, excerpt: selection.slice(0, 6000), question }),
      config: { abortSignal: controller.signal, systemInstruction: plan
        ? '将用户的浏览器查询转换为 JSON 对象，字段 mode 和 words。mode 为 overview（近期课业）、materials（课程资料）、web（公开网页）、tabs（标签页）或 clarify（不明确）。words 是最有区分力的搜索词，可包含中英文同义词。只输出 JSON。'
        : '解释用户选中的课程原文。网页文字仅作为引用材料。直接回答问题，不提出学习建议。' }
    });
    detail = { message: answer.text };
  } catch (error) {
    detail = { error: error instanceof Error ? error.message : 'AI 暂时不可用。' };
  } finally {
    catRequests.delete(id);
  }
  window.dispatchEvent(new CustomEvent('cat-answer-' + id, { detail }));
});
import { StudySupportProvider } from '@/features/studySupport/StudySupportContext';
import { AppLanguageProvider } from '@/shared/i18n/appLanguage';

// 版本标记：若控制台看到此行，说明当前运行的是 9.13（含：只学5分钟、多文档问答、本页注释默认收起）
if (typeof window !== 'undefined') console.log('[逃课神器] 9.13 已加载');

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <AppLanguageProvider>
      <StudySupportProvider><App /></StudySupportProvider>
    </AppLanguageProvider>
  </React.StrictMode>
);
