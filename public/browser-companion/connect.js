if(!globalThis.classSkipCatConnected){
  globalThis.classSkipCatConnected=true;
  globalThis.classSkipCatReady=import(chrome.runtime.getURL('widget.js')).then(({mount})=>mount({
    css:chrome.runtime.getURL('companion.css'),
    send:m=>chrome.runtime.sendMessage(m),
    prefs:{get:()=>chrome.storage.local.get('minutes').then(v=>v.minutes),set:minutes=>chrome.storage.local.set({minutes})}
  }));
  chrome.runtime.onMessage.addListener((m,sender,reply)=>{
    if(m.action!=='courseReport')return;
    globalThis.classSkipCatReady.then(view=>{view?.report(m);reply(true);},()=>reply(false));
    return true;
  });
  if(['https://class-skip-flash.vercel.app','http://127.0.0.1:3001','http://localhost:3001'].includes(location.origin)) chrome.runtime.onMessage.addListener((m,sender,reply)=>{
    if(m.action==='abortExplanation'){window.dispatchEvent(new CustomEvent('cat-ai-stop',{detail:m.id}));return;}
    if(m.action!=='explanation')return;
    const event='cat-answer-'+m.id;
    const receive=e=>{clearTimeout(timer);reply(e.detail);};
    window.addEventListener(event,receive,{once:true});
    const timer=setTimeout(()=>{window.removeEventListener(event,receive);reply({error:'应用 AI 未响应，请打开逃课神器首页并检查 AI 配置。'});},185000);
    window.dispatchEvent(new CustomEvent('cat-ai',{detail:m}));
    return true;
  });
}
