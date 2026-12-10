import {browserCommand,canvas, plain, terms, rank, safeLink, studyOrigins,productionStudy} from './core.js';

const pending = new Map();
function canvasJson(text){
  // Canvas can prefix cookie-authenticated JSON returned to a browser.
  return JSON.parse(text.replace(/^\s*while\s*\(\s*1\s*\)\s*;\s*/,''));
}
async function list(path, signal) {
  const values = [];
  let url = new URL(path, canvas);
  url.searchParams.set('per_page','100');
  while (url) {
    if (url.origin !== canvas || !url.pathname.startsWith('/api/v1/')) throw Error('分页地址无效。');
    const response = await fetch(url,{credentials:'include',signal,redirect:'error'});
    if (!response.ok) throw Error('Quercus 返回 '+response.status+'；请检查登录状态或课程权限。');
    const data = canvasJson(await response.text());
    if (!Array.isArray(data)) throw Error('请先登录 Quercus。');
    values.push(...data);
    const next = response.headers.get('link')?.match(/<([^>]+)>;\s*rel="next"/i)?.[1];
    url = next ? new URL(next,canvas) : null;
  }
  return values;
}
async function downloadPdf(fileId,signal){
    const meta=await fetch(canvas+'/api/v1/files/'+fileId,{credentials:'include',signal,redirect:'error'});
    if(!meta.ok)throw Error('无法读取文件信息。');
    const f=canvasJson(await meta.text());
    if(!/\.pdf$/i.test(f.display_name)||!f.size||f.size>16*1024*1024)throw Error('直接领读支持 16 MB 以内的 PDF。');
    const download=new URL(f.url);
    if(download.origin!==canvas)throw Error('请从课程原文下载此文件，再在书房打开。');
    const res=await fetch(download,{credentials:'include',signal});
    if(!res.ok)throw Error('文件下载失败。');
    const bytes=new Uint8Array(await res.arrayBuffer());
    if(bytes.length>16*1024*1024||new TextDecoder().decode(bytes.slice(0,5))!=='%PDF-')throw Error('文件不是支持的 PDF。');
    let binary='';
    for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return {name:f.display_name,data:btoa(binary)};
}
async function courses(mode, query, signal, visit) {
  const all = await list('/api/v1/courses?enrollment_state=active&include[]=syllabus_body',signal);
  const rows = [], notes = [];
  const since = Date.now()-7*86400000, until = Date.now()+14*86400000;
  const code=query.match(/[A-Z]{2,5}\s*\d{3}/i)?.[0].replace(/\s/g,'').toUpperCase();
  const targets=all.filter(c=>c.name && (!code||(c.name+' '+c.course_code).replace(/\s/g,'').toUpperCase().includes(code)));
  const examAssignments=new Map();
  if(mode==='examScope' && code){
    const midterm=/期中|midterm|term test/i.test(query);
    const examTitle=midterm?/期中|midterm|term test/i:/期末考试|final exam/i;
    const answers=[];
    for(const c of targets){
      try{
        const assignments=await list('/api/v1/courses/'+c.id+'/assignments',signal);
        examAssignments.set(c.id,assignments);
        for(const a of assignments){
          if(!examTitle.test(a.name))continue;
          const sentences=plain(a.description).split(/(?<=[.!?。])\s+|\n+/);
          const scope=sentences.filter(s=>/(?:exam|test).{0,60}(?:cover|include|cumulative)|考试范围|涵盖/i.test(s)).join(' ');
          if(scope)answers.push({title:a.name,detail:scope,url:a.html_url,course:c.name});
        }
      }catch{signal.throwIfAborted();}
    }
    if(answers.length){
      const answer=answers[0];
      if(safeLink(answer.url) && new URL(answer.url).origin===canvas)await visit(answer.url);
      const lectures=answer.detail.match(/\b(?:exam|test)\s+(?:will\s+)?covers?\s+lectures?\s+(\d+)\s*(?:[-–—]|to|through)\s*(\d+)\b/i);
      const description=lectures && answers.length===1?'范围包括第 '+lectures[1]+' 至 '+lectures[2]+' 讲。':'的范围见下方课程原文。';
      return {message:code+' '+(midterm?'期中考试':'期末考试')+description,rows:answers.map(a=>({title:a.title,url:a.url,detail:a.course+' · '+a.detail}))};
    }
  }
  for (const c of targets) {
    const base = '/courses/'+c.id, home = canvas+base;
    const add = (title,detail,url)=>rows.push({title,detail:c.name+' · '+detail,url});
    const read = async (suffix, label, fn) => {
      try { for(const item of await list('/api/v1'+base+suffix,signal)) fn(item); }
      catch(error) { signal.throwIfAborted(); notes.push(c.name+'的'+label+'读取失败'); }
    };
    if(mode==='examScope'){
      const review=/final|exam|midterm|term test|review|study guide|revision|syllabus|复习|期中|期末|考试范围/i;
      const evidence=(title,body,url)=>{
        const content=plain(body);
        const sections=content.split(/(?<=[.!?。；;])\s+|\n+/);
        for(const [i,section] of sections.entries()){
          const match=section.match(/\b(covers?|covering|coverage|cumulative|non[- ]cumulative|lectures?|chapters?|weeks?|topics?|units?)\b|考试范围|涵盖|考查|第.{1,8}[周章节讲]/i);
          if(!match || !review.test(title+' '+section+' '+(sections[i-1]||'').slice(-140)))continue;
          const start=Math.max(0,match.index-100);
          const excerpt=section.slice(start,start+480)+(section.endsWith(':')?' '+(sections[i+1]||'').slice(0,220):'');
          if(!rows.some(r=>r.url===url && r.detail.endsWith(excerpt)))add(title,excerpt,url);
        }
      };
      const pages=new Map(), files=new Map();
      const findReferences=(title,html)=>{
        for(const match of String(html||'').matchAll(/<a\b[^>]*\bhref=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)){
          const label=plain(match[2]);
          if(!review.test(title+' '+label))continue;
          let url;
          try{url=new URL(match[1].replace(/&amp;/g,'&'),home+'/');}catch{continue;}
          if(url.origin!==canvas || !url.pathname.startsWith(base+'/'))continue;
          const path=url.pathname.slice(base.length);
          const file=path.match(/^\/files\/(\d+)(?:\/|$)/);
          if(file)files.set(Number(file[1]),label||title);
          if(/^\/pages\/[^/]+$/.test(path))pages.set(decodeURIComponent(path.slice(7)),label||title);
        }
      };
      const inspectAssignment=a=>{
        evidence(a.name,a.description,a.html_url);
        findReferences(a.name,a.description);
      };
      if(examAssignments.has(c.id))examAssignments.get(c.id).forEach(inspectAssignment);
      else await read('/assignments','考试说明',inspectAssignment);
      findReferences('Syllabus',c.syllabus_body);
      evidence('Syllabus',c.syllabus_body,home+'/assignments/syllabus');
      const page=await visit(home+'/assignments/syllabus');
      evidence('Syllabus',page,home+'/assignments/syllabus');
      await read('/discussion_topics?only_announcements=true','公告',a=>{evidence(a.title,a.message,a.html_url);findReferences(a.title,a.message);});
      await read('/pages','课程页面',p=>{if(review.test(p.title))pages.set(p.url,p.title);});
      await read('/files','课程文件',f=>{if(review.test(f.display_name)&&/\.pdf$/i.test(f.display_name))files.set(f.id,f.display_name);});
      const modules=[];
      await read('/modules?include[]=items','模块',m=>modules.push(m));
      for(const module of modules){
        const items=module.items||[];
        if(!module.items)await read('/modules/'+module.id+'/items','模块条目',i=>items.push(i));
        for(const i of items){
          if(!review.test(module.name+' '+i.title))continue;
          if(i.type==='Page' && i.page_url)pages.set(i.page_url,i.title);
          if(i.type==='File' && i.content_id)files.set(i.content_id,i.title);
        }
      }
      for(const [slug,title] of pages){
        const url=home+'/pages/'+encodeURIComponent(slug);
        evidence(title,await visit(url),url);
      }
      for(const [id,title] of files){
        try{
          signal.throwIfAborted();
          const pdf=await downloadPdf(id,signal);
          const result=await askApp({id:crypto.randomUUID(),question:query,pdf},signal);
          if(!Array.isArray(result?.pages))throw Error('PDF 文字提取失败');
          result.pages.forEach((body,i)=>evidence(title+' · 第 '+(i+1)+' 页',body,home+'/files/'+id));
          if(!result.pages.some(s=>s.trim()))notes.push(title+' 没有可提取文字');
        }catch(error){signal.throwIfAborted();notes.push(title+' 未能读取');}
      }
      continue;
    }
    await visit(home+(mode==='overview'?'/assignments':'/modules'));
    if(mode==='materials' && c.syllabus_body) add('Syllabus',plain(c.syllabus_body),home+'/assignments/syllabus');
    if(mode==='overview') await read('/assignments?include[]=submission','作业',a=>{
      const time=Date.parse(a.due_at);
      if(time >= since && time <= until) add(a.name,new Date(time).toLocaleString('zh-CN')+' 截止 · '+(a.submission?.submitted_at?'已提交':a.submission?.workflow_state==='unsubmitted'?'未提交':'提交状态未知'),a.html_url);
    });
    await read('/discussion_topics?only_announcements=true','公告',a=>{
      if(mode==='materials'||Date.parse(a.posted_at)>=since) add(a.title,'公告 · '+plain(a.message),a.html_url);
    });
    await read('/files','文件',f=>{
      if(mode==='materials'||Date.parse(f.created_at)>=since) {
        add(f.display_name,'课程文件 · 阅读情况未知',home+'/files/'+f.id);
        if (/\.pdf$/i.test(f.display_name)) rows.at(-1).fileId=f.id;
      }
    });
    if(mode==='materials') await read('/modules?include[]=items','模块',m=>{
      add(m.name,'课程模块',home+'/modules#module_'+m.id);
      for(const i of m.items||[]) add(i.title,m.name,i.html_url||home+'/modules');
      if(!m.items) notes.push(c.name+'的模块仅检索标题');
    });
  }
  if(mode==='examScope'){
    const examTitle=/期中|midterm|term test/i.test(query)?/期中|midterm|term test/i:/期末|final exam/i;
    const score=row=>(examTitle.test(row.title)?4:0)+(/(?:exam|test).{0,24}(?:cover|include)|考试范围/i.test(row.detail)?2:0);
    rows.sort((a,b)=>score(b)-score(a));
    return {message:(!targets.length?'没有找到匹配的在读课程'+(code?' '+code:'')+'。':rows.length?'查到与考试范围有关的原文：'+rows[0].detail:'在可读取的资料里没有找到明确的考试范围。')+(notes.length?' 未查全：'+[...new Set(notes)].join('；'):''),rows};
  }
  return {message:(mode==='overview'?'近 7 天至未来 14 天的作业，以及近 7 天发布的公告和文件。':'已查课程大纲、公告、文件名和模块标题。')+' 已检查 '+targets.length+' 门课程。'+[...new Set(notes)].join('；'),rows:mode==='overview'?rows:rank(rows,terms(query))};
}
async function askApp(m,signal) {
  const tabs=await chrome.tabs.query({url:studyOrigins.map(o=>new URL(o).protocol+'//'+new URL(o).hostname+'/*')});
  const tab=tabs.filter(t=>t.url && studyOrigins.includes(new URL(t.url).origin) && new URL(t.url).pathname==='/')
    .sort((a,b)=>(b.lastAccessed||0)-(a.lastAccessed||0))[0];
  if(!tab) throw Error('请先在另一个标签页打开逃课神器首页。');
  signal.throwIfAborted();
  const cancel=()=>chrome.tabs.sendMessage(tab.id,{action:'abortExplanation',id:m.id}).catch(()=>{});
  signal.addEventListener('abort',cancel,{once:true});
  try {return await chrome.tabs.sendMessage(tab.id,{action:'explanation',...m});}
  finally {signal.removeEventListener('abort',cancel);}
}
async function run(m,signal,sender) {
  if(m.mode==='pagePlan'){
    const response=await fetch(productionStudy+'/api/companion/chat',{
      method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',redirect:'error',
      body:JSON.stringify(m.body),signal
    });
    const result=await response.json();
    if(!response.ok)throw Error(result.error?.message || '网页操作服务暂时不可用。');
    return result;
  }
  if(m.mode==='chat')return askApp({id:m.id,question:m.query,messages:m.messages},signal);
  if(m.mode==='browser'){
    const command=browserCommand(m.query);
    if(command?.kind==='open'){
      await chrome.tabs.create({url:command.url,windowId:sender.tab.windowId,active:true});
      return {message:'已在新标签页打开 '+command.url};
    }
    if(command?.kind==='list'||command?.kind==='switch'){
      const tabs=await chrome.tabs.query({windowId:sender.tab.windowId});
      const rows=tabs.filter(t=>safeLink(t.url)).map(t=>({title:t.title||t.url,url:t.url,detail:t.url,tabId:t.id}));
      if(command.kind==='list')return {message:'当前窗口的网页标签',rows};
      const matches=command.key?rank(rows,[command.key]):[];
      if(matches.length===1){
        signal.throwIfAborted();
        await chrome.tabs.update(matches[0].tabId,{active:true});
        return {message:'已切到 '+matches[0].title};
      }
      return {message:matches.length?'有多个匹配的标签页，点一个即可切换。':'未找到匹配的标签页。',rows:matches};
    }
    throw Error('无法识别这条浏览器指令。');
  }
  if(['clarify','materials','web','tabs'].includes(m.mode)){
    try{
      const result=await askApp({id:m.id,plan:true,question:m.query},signal);
      const plan=JSON.parse(result.message.replace(/^`{3}(json)?\s*|\s*`{3}$/g,''));
      if(m.mode==='clarify' && ['materials','overview','tabs'].includes(plan.mode))m.mode=plan.mode;
      if(m.mode===plan.mode && Array.isArray(plan.words))m.query=plan.words.filter(w=>typeof w==='string').slice(0,8).join(' ')||m.query;
    }catch{signal.throwIfAborted();}
    if(m.mode==='clarify')return {message:'请说明想查的范围和关键词，例如「帮我找课程里的 apoptosis」。'};
  }
  if(m.mode==='pdf' && studyOrigins.includes(new URL(sender.url).origin) && /^\d+$/.test(m.fileId)){
    return downloadPdf(m.fileId,signal);
  }
  if(m.mode==='tabs'){
    const tabs=await chrome.tabs.query({currentWindow:true});
    return {message:'按当前窗口的标签页标题和网址匹配。',rows:rank(tabs.filter(t=>safeLink(t.url)).map(t=>({title:t.title,detail:t.url,url:t.url,tabId:t.id})),terms(m.query))};
  }
  if(m.mode==='web'){
    const q=terms(m.query).join(' ');
    if(!q) throw Error('请输入要搜索的主题。');
    const lang=/[\u3400-\u9fff]/.test(q)?'zh':'en';
    const host='https://'+lang+'.wikipedia.org';
    const search='https://www.google.com/search?q='+encodeURIComponent(q);
    const more={title:'打开网页搜索结果',url:search,detail:q};
    try {
      const res=await fetch(host+'/w/api.php?action=query&list=search&format=json&srsearch='+encodeURIComponent(q),{signal});
      const data=await res.json();
      return {message:'公开网页检索 · Wikipedia',rows:[...data.query.search.map(x=>({title:x.title,detail:plain(x.snippet),url:host+'/?curid='+x.pageid})),more]};
    } catch(error){signal.throwIfAborted();return {message:'百科检索暂不可用。',rows:[more]};}
  }
  if(m.mode==='explain'){
    return askApp({id:m.id,question:m.query,selection:m.selection,title:m.title},signal);
  }
  if(['overview','materials','examScope'].includes(m.mode)){
    const tab=await chrome.tabs.create({url:canvas+'/',active:false,windowId:sender.tab.windowId});
    const controller=pending.get(sender.tab.id);
    pending.set(tab.id,controller);
    try{
      signal.throwIfAborted();
      const visit=async url=>{
        signal.throwIfAborted();
        await chrome.tabs.update(tab.id,{url});
        const deadline=Date.now()+20000;
        while(Date.now()<deadline){
          signal.throwIfAborted();
          const state=await chrome.tabs.get(tab.id);
          if(state.status==='complete' && !state.pendingUrl){
            if(new URL(state.url).origin!==canvas)throw Error('Quercus 已转到站外登录页。请先完成登录。');
            if(new URL(state.url).pathname.replace(/\/$/,'')!==new URL(url).pathname.replace(/\/$/,''))return '';
            await chrome.tabs.sendMessage(tab.id,{action:'courseReport',message:'正在查阅：'+m.query,inProgress:true}).catch(()=>{});
            signal.throwIfAborted();
            const [view]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>{
              const content=document.querySelector('#course_syllabus')||document.querySelector('#content')||document.querySelector('main');
              return content?.innerText?.slice(0,100000)||'';
            }}).catch(()=>[]);
            return view?.result||'';
          }
          await new Promise(resolve=>setTimeout(resolve,200));
        }
        return '';
      };
      const result=await courses(m.mode,m.query,signal,visit);
      signal.throwIfAborted();
      await chrome.tabs.sendMessage(tab.id,{action:'courseReport',...result}).catch(()=>{});
      if((await chrome.tabs.get(tab.id)).active && !signal.aborted)await chrome.tabs.update(sender.tab.id,{active:true});
      return result;
    }catch(error){
      await chrome.tabs.sendMessage(tab.id,{action:'courseReport',message:signal.aborted?'已停止。':error.message}).catch(()=>{});
      throw error;
    }finally{if(pending.get(tab.id)===controller)pending.delete(tab.id);}
  }
  throw Error('暂不支持这项操作。');
}
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
  if(!sender.tab || !safeLink(sender.url) || sender.frameId>0) return;
  const id=sender.tab.id;
  if(m.action==='page-task-state'){
    const key='page-task-'+id, origin=new URL(sender.url).origin;
    const storage=chrome.storage.session;
    (async()=>{
      if(m.operation==='get'){
        const task=(await storage.get(key))[key];
        return task?.origin===origin ? task : null;
      }
      if(m.operation==='clear'){await storage.remove(key);return true;}
      if(m.operation==='set' && m.task?.origin===origin && typeof m.task.goal==='string'){
        await storage.set({[key]:m.task});return true;
      }
      throw Error('无法保存本页任务进度。');
    })().then(reply,e=>reply({error:e.message}));
    return true;
  }
  if(m.action==='stop'){pending.get(id)?.abort(); reply(true);return;}
  if(m.action==='focus'){chrome.tabs.update(m.tabId,{active:true}).then(()=>reply(true),()=>reply(false));return true;}
  if(m.action!=='run')return;
  pending.get(id)?.abort();
  const ctrl=new AbortController();pending.set(id,ctrl);
  run(m,ctrl.signal,sender).then(reply,e=>reply({error:ctrl.signal.aborted?'已停止。':e.message})).finally(()=>{if(pending.get(id)===ctrl)pending.delete(id);});
  return true;
});
chrome.tabs.onRemoved.addListener(id=>{
  pending.get(id)?.abort();pending.delete(id);
  void chrome.storage.session.remove('page-task-'+id);
});
chrome.tabs.onUpdated.addListener(async(id,change,tab)=>{
  if(change.status!=='complete')return;
  const key='page-task-'+id;
  const task=(await chrome.storage.session.get(key))[key];
  if(!task)return;
  if(!safeLink(tab.url) || new URL(tab.url).origin!==task.origin || Date.now()-task.started>=15*60_000){
    await chrome.storage.session.remove(key);return;
  }
  await chrome.scripting.executeScript({target:{tabId:id},files:['connect.js']}).catch(()=>{});
});
chrome.action.onClicked.addListener(async tab=>{
  if(!safeLink(tab.url))return;
  await chrome.scripting.executeScript({target:{tabId:tab.id},files:['connect.js']});
  await chrome.scripting.executeScript({target:{tabId:tab.id},func:async()=>{
    await globalThis.classSkipCatReady;
    document.dispatchEvent(new Event('class-skip-cat-open'));
  }});
});
