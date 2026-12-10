import {browserCommand,intent,safeLink,studyOrigins,productionStudy} from './core.js';
import {createDictation} from './dictation.js';
import {calendarDraft,showCalendarDraft} from './calendar.js';
export async function mount({css,send,prefs}){
  const old=document.querySelector('#class-skip-companion');
  if(old && (!send||old.dataset.live))return;
  old?.remove();
  const host=document.createElement('div');host.id='class-skip-companion';
  if(send)host.dataset.live='yes';
  document.body.append(host);
  const root=host.attachShadow({mode:'closed'});
  root.innerHTML='<link rel="stylesheet"><div class="study-companion"><section hidden role="dialog" aria-label="浏览器小猫"><header><div><small></small><h2>浏览器小猫</h2></div><button id="close" aria-label="收起">×</button></header><main aria-live="polite"></main><form><label for="query">想让我看看什么？</label><textarea id="query" rows="2" placeholder="切到 PSY473HF1 那个标签页…"></textarea><div class="tools"><button type="button" id="voice">语音输入</button><button type="button" id="stop" hidden>停止</button><button id="submit">发送 ↗</button></div></form><footer><label>问候 <select><option value="0">关闭</option><option value="30">每半小时</option><option value="60">每小时</option></select></label></footer></section><aside hidden>嗨，我在这里。</aside><button id="cat" aria-label="打开浏览器小猫" aria-expanded="false"><span class="companion-cat"><span class="ear"></span><span class="ear r"></span><span class="face"><span class="stripe"></span><span class="eye"></span><span class="eye r"></span><span class="blush"></span><span class="blush r"></span><span class="mouth"></span></span></span></button></div>';
  const $=sel=>root.querySelector(sel);
  $('link').href=css;
  const panel=$('section'), log=$('main'), input=$('textarea');
  $('small').textContent=send?'已连接浏览器扩展':'书房操作 · 打开网页和搜索';
  if(!send){
    const setup=document.createElement('details');
    const title=document.createElement('summary');title.textContent='启用跨标签页操作';
    const instructions=document.createElement('p');
    instructions.textContent='在 Chrome 或 Edge 的扩展管理页打开开发者模式，加载本项目的 public/browser-companion 文件夹。刷新书房后，可以列出和切换当前窗口的标签页。在其他网页点工具栏的小猫扩展，即可在那一页叫它。';
    setup.append(title,instructions);$('footer').append(setup);
  }
  let generation=0, selected='',timer, busy=false, dictating=false;
  const inStudy=studyOrigins.includes(location.origin) || !send;
  const studyUrl=inStudy?location.origin:productionStudy;
  const memoryKey='class-skip-cat-conversation-v1';
  let history=[];
  if(inStudy){
    try{const saved=JSON.parse(sessionStorage.getItem(memoryKey)||'[]');if(Array.isArray(saved))history=saved.slice(-12);}catch{}
  }
  function remember(role,content){
    history.push({role,content:String(content).slice(0,1600)});
    history=history.slice(-12);
    if(inStudy)try{sessionStorage.setItem(memoryKey,JSON.stringify(history));}catch{}
  }
  for(const turn of history)line(turn.content,turn.role==='user'?'user':'');
  input.placeholder='和我聊聊，或让我帮你查资料…';
  let chatController;
  function line(value,klass){const p=document.createElement('p');p.textContent=value;p.className=klass||'';log.append(p);log.scrollTop=log.scrollHeight;}
  function link(title,url,tabId){
    const a=document.createElement('a');a.textContent=title;a.href=url;
    a.target='_blank';a.rel='noopener noreferrer';
    if(tabId)a.onclick=async e=>{e.preventDefault();if(!await send({action:'focus',tabId}))line('这个标签页已经关闭。');};
    log.append(a);
  }
  const voice=createDictation({input,button:$('#voice'),inStudy,notice:line,onActive(active){
    dictating=active;$('#submit').disabled=busy||active;
  }});
  window.addEventListener('pagehide',()=>voice.cancel());
  function toggle(open){panel.hidden=!open;$('#cat').setAttribute('aria-expanded',String(open));$('aside').hidden=true;if(open)input.focus();else voice.cancel();}
  $('#cat').onclick=()=>toggle(panel.hidden);$('#close').onclick=()=>toggle(false);
  document.addEventListener('class-skip-cat-open',()=>{if(host.isConnected)toggle(true);});
  function existing(){return document.querySelector('.companion-launcher');}
  const sync=()=>{$('#cat').hidden=!!existing();};
  const obs=new MutationObserver(()=>{if(host.isConnected)sync();else {voice.cancel();obs.disconnect();clearInterval(timer);}});
  obs.observe(document.body,{childList:true,subtree:true});sync();
  document.addEventListener('selectionchange',()=>{const s=window.getSelection()?.toString().trim();if(s)selected=s.slice(0,6000);});
  function schedule(minutes){clearInterval(timer);if(minutes>0)timer=setInterval(()=>{if(host.isConnected&&panel.hidden&&!document.hidden&&!existing()){$('aside').hidden=false;setTimeout(()=>$('aside').hidden=true,4200);}},minutes*60000);}
  const saved=await prefs.get();$('select').value=String(saved??60);schedule(+$('select').value);
  $('select').onchange=()=>{const minutes=+$('select').value;prefs.set(minutes);schedule(minutes);};
  function running(state){busy=state;$('#submit').disabled=state||dictating;$('#stop').hidden=!state;}
  $('#stop').onclick=()=>{generation++;running(false);chatController?.abort();send?.({action:'stop'});line('已停止。');};
  $('#voice').onclick=voice.toggle;
  $('form').onsubmit=async e=>{
    e.preventDefault();const q=input.value.trim();if(!q||busy||dictating)return;input.value='';line(q,'user');
    const previous=history.filter(t=>t.role==='user').reverse().find(t=>intent(t.content)==='examScope');
    const course=q.match(/[A-Z]{2,5}\s*\d{3}/i)?.[0];
    let query=previous && course && /^(?:那|换成|再查)|呢[？?]?$/.test(q) && q.length<30 && !/作业|课件/.test(q)
      ? course+' 的期末考试范围' : q;
    remember('user',q);
    const report=message=>{remember('assistant',message);line(message);};
    const draft=calendarDraft(q);
    if(draft){
      if(inStudy)showCalendarDraft(log,draft,report);
      else { report('回到书房里的小猫，就能把这条日程保存到你的日历。');link('打开书房',studyUrl); }
      return;
    }
    const destination=q.match(/^(?:小猫[，, ]*|请|麻烦|帮我)*(?:打开|去|进入|切到)(?:书房的|我的)?(日历|便签|设置|资料库)[。！!]?$/);
    if(inStudy && destination){
      const tab={日历:'calendar',便签:'memo',设置:'settings',资料库:'library'}[destination[1]];
      if(!window.dispatchEvent(new CustomEvent('cat-dashboard-open',{cancelable:true,detail:tab})))report('已打开'+destination[1]+'。');
      else report('回到书房首页后，可以让我打开'+destination[1]+'。');
      return;
    }
    if(/(?:能|可以|会).{0,8}(?:控制|操控|操作)(?:我的?)?(?:电脑|浏览器)(?:吗|么|嘛|[?？]|$)/.test(q)){
      report((inStudy?'我能在书房里记日程，也能打开网页、搜索和滚动当前页。':'我能打开网页、搜索和滚动当前页。')+
        (send?'扩展已连接，也能列出和切换标签页。':'连接浏览器扩展后，还能列出和切换标签页。')+'桌面上的其他软件由你操作。');
      return;
    }
    const command=browserCommand(query);
    let mode=command?'browser':intent(query,selected);
    const ticket=++generation;
    if(!command && inStudy && query===q && mode==='clarify'){
      running(true);chatController=new AbortController();
      try{
        const r=await fetch('/api/companion/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({messages:history,route:true}),signal:chatController.signal});
        const plan=await r.json();
        if(['examScope','materials','overview'].includes(plan.mode)){
          mode=plan.mode;
          if(plan.query && !course)query=plan.query;
        }
      }catch{/* Use the explicit command when the local model is unavailable. */}
      if(ticket!==generation)return;
      running(false);
    }
    if(mode==='clarify'||(!command && /^(?:你刚才|你说的|能解释|为什么|换句话|用中文|什么意思|我刚才|我说的)/.test(q))){
      running(true);
      chatController=new AbortController();
      try{
        let result;
        if(inStudy){
          const response=await fetch('/api/companion/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({messages:history}),signal:chatController.signal});
          result=await response.json();
        }else if(send)result=await send({action:'run',mode:'chat',id:crypto.randomUUID(),messages:history,query:q});
        if(ticket!==generation)return;
        if(!result?.message)throw Error(result?.error?.message||result?.error||'对话服务未连接。');
        remember('assistant',result.message);line(result.message);
      }catch(err){if(ticket===generation)line(err.message);}
      finally{if(ticket===generation){running(false);input.focus();}}
      return;
    }
    if(command?.kind==='scroll'){
      window.scrollBy({top:command.direction*innerHeight*.8,behavior:'smooth'});line('已滚动当前网页。');return;
    }
    if(command?.kind==='follow'){
      const key=command.key.toLowerCase();
      const links=Array.from(document.links).filter(a=>a.getClientRects().length && safeLink(a.href) && a.innerText.trim().toLowerCase().includes(key));
      const unique=[...new Map(links.map(a=>[a.href,a])).values()];
      if(unique.length===1){window.open(unique[0].href,'_blank','noopener');line('已请求打开 '+unique[0].innerText.trim());}
      else if(unique.length){line('找到多个链接：');unique.forEach(a=>link(a.innerText.trim(),a.href));}
      else line('当前页面没有找到文字匹配的链接。');
      return;
    }
    if(!send && command?.kind==='open'){
      window.open(command.url,'_blank','noopener');line('已请求在新标签页打开 '+command.url);return;
    }
    if(mode==='reader'){link('打开逃课神器 · 领读入口',studyUrl+'/?read=1');return;}
    if(!send){
      if(mode==='examScope'||mode==='materials'){
        const goal=mode==='examScope'?'期末考试范围':'课程资料';
        line('当前书房没有收到浏览器扩展的连接，暂时无法读取'+goal+'。');
        sessionStorage.setItem('class-skip-pending-lookup',q);
      }else if(mode==='overview'){line('当前书房没有收到浏览器扩展的连接，暂时无法读取你的课程。');}
      else line('这条请求目前无法执行。读取或切换已有网页需要连接浏览器扩展。');
      $('details').open=true;return;
    }
    running(true);
    if(['overview','materials','examScope'].includes(mode))line('正在查阅 Quercus'+(course?' · '+course.toUpperCase():'')+'…');
    try{
      const result=await send({action:'run',id:crypto.randomUUID(),mode,query,selection:mode==='explain'?selected:'',title:document.title});
      if(ticket!==generation)return;
      if(result.error){remember('assistant','这次查询失败：'+result.error);line(result.error);return;}
      remember('assistant',[result.message,...(result.rows||[]).map(r=>r.title+' '+r.detail+' '+r.url)].join('\n'));
      line(result.message);for(const r of result.rows||[]){const url=safeLink(r.url);if(url)link(r.title,url,r.tabId);else line(r.title);line(r.detail.slice(0,550),'detail');if(r.fileId)link('在逃课神器领读这份 PDF',studyUrl+'/?companionFile='+encodeURIComponent(r.fileId));}
      if(result.rows?.length===0)line('没有匹配条目。');
    }catch(error){if(ticket===generation)line(error.message);}
    finally{if(ticket===generation)running(false);log.scrollTop=log.scrollHeight;}
  };
  if(send && inStudy){
    const pending=sessionStorage.getItem('class-skip-pending-lookup');
    if(pending){input.value=pending;sessionStorage.removeItem('class-skip-pending-lookup');toggle(true);}
  }
  const fileId=new URLSearchParams(location.search).get('companionFile');
  if(send && inStudy && /^\d+$/.test(fileId||'')){
    toggle(true);
    const take=document.createElement('button');take.textContent='导入这份 PDF 到我的书房并打开领读';log.append(take);
    take.onclick=async()=>{
      take.disabled=true;const ticket=++generation;running(true);
      try {
        const r=await send({action:'run',mode:'pdf',fileId});
        if(ticket!==generation)return;
        if(!r.data)throw Error(r.error||'文件读取失败。');
        const data=Uint8Array.from(atob(r.data),v=>v.charCodeAt(0));
        const event=new CustomEvent('class-skip-read-file',{cancelable:true,detail:new File([data],r.name,{type:'application/pdf'})});
        if(window.dispatchEvent(event))throw Error('书房尚未就绪，请稍后再试。');
        take.remove();toggle(false);
      }catch(err){if(ticket===generation)line(err.message);}
      finally{take.disabled=false;if(ticket===generation)running(false);}
    };
  }
  return {report(result){
    toggle(true);
    running(!!result.inProgress);
    line(result.message);
    if(!result.inProgress)remember('assistant',[result.message,...(result.rows||[]).map(r=>r.title+' '+r.detail)].join('\n'));
    for(const row of result.rows||[]){
      if(safeLink(row.url))link(row.title,row.url);
      line(row.detail,'detail');
    }
  }};
}
