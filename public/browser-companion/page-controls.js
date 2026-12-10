const selector = 'a[href],button,input,select,textarea,[role=button],[role=tab],[role=option],[role=checkbox],[role=radio],[role=combobox],[role=switch],[contenteditable=true]';
const excluded = '#class-skip-companion,.companion-launcher,[hidden],[inert],[aria-hidden=true],script,style,noscript,.monaco-editor,.CodeMirror,.cm-editor,.xterm';
const privateField = /pass(word|code)|one.time|otp|secret|api.?key|access.?token|cc-|card.?number|cvc|cvv|验证码|密码|密钥|信用卡|银行卡/i;
const manual = /删除|永久移除|清空|购买|付款|支付|转账|授权访问|delete|erase|purchase|pay now|place order|transfer money/i;
const tidy = (value, max = 180) => String(value || '').replace(/\s+/g,' ').trim().slice(0,max);
function visible(el) {
  if (!el.isConnected || el.closest(excluded) || !el.getClientRects().length) return false;
  return el.checkVisibility ? el.checkVisibility({visibilityProperty:true,opacityProperty:true}) : getComputedStyle(el).visibility !== 'hidden';
}
function label(el) {
  const referenced = (el.getAttribute('aria-labelledby') || '').split(/\s+/).map(id=>document.getElementById(id)?.textContent || '').join(' ').trim();
  const wrapper=el.labels?.[0]?.cloneNode(true);
  wrapper?.querySelectorAll('input,select,textarea,button,[hidden]').forEach(node=>node.remove());
  return tidy(referenced || el.getAttribute('aria-label') || wrapper?.textContent?.trim() ||
    (el.matches('button,a,[role]') && !el.matches('input,select,textarea') ? el.innerText : '') ||
    (el.matches('input[type=button],input[type=submit]') ? el.value : '') ||
    el.placeholder || el.title || el.name || el.getAttribute('alt'));
}
function describe(el, goal) {
  const name = label(el);
  if (!name && !el.matches('input,textarea,select')) return null;
  if (el.matches('input[type=password],input[type=file],input[type=hidden]') ||
      privateField.test([name,el.name,el.autocomplete,el.id,el.placeholder].join(' '))) return null;
  const field = el.matches('textarea,[contenteditable=true]') || el.matches('input') &&
    ['text','search','email','tel','url','number','date','time','datetime-local','month'].includes(el.type);
  const kind = el.matches('select') ? 'select' : field ? 'fill' : 'click';
  const item = {kind, name, role:el.getAttribute('role') || el.type || el.localName};
  const group=el.closest('fieldset,article,li,tr,[role=group]');
  const heading=group?.querySelector('legend,h1,h2,h3,h4,th');
  if(heading && visible(heading))item.context=tidy(heading.innerText);
  if (el.disabled || el.readOnly || el.getAttribute('aria-disabled') === 'true') item.disabled = true;
  if (el.required || el.getAttribute('aria-required') === 'true') item.required = true;
  if (el.matches('select')) {
    item.options = Array.from(el.options).filter(o=>!o.disabled).slice(0,80).map(o=>tidy(o.text));
    item.state = tidy(el.selectedOptions[0]?.text);
  } else if (kind === 'fill') {
    const value = el.isContentEditable ? el.innerText : el.value;
    item.state = value ? (goal.includes(value) ? '已填入目标中的值 '+tidy(value) : '已填写') : '空';
  } else if (el.matches('input[type=checkbox],input[type=radio]')) item.state = el.checked ? '已选中' : '未选中';
  else if (el.hasAttribute('aria-checked')) item.state = el.getAttribute('aria-checked') === 'true' ? '已选中' : '未选中';
  return item;
}
export function observePage(goal) {
  const dialogs = Array.from(document.querySelectorAll('dialog[open],[role=dialog][aria-modal=true]')).filter(visible);
  const area = dialogs.at(-1) || document.body;
  const controls = [], targets = new Map(), evidence = [];
  let controlSize=0;
  for (const el of area.querySelectorAll(selector)) {
    if (controls.length >= 100) break;
    if (!visible(el)) continue;
    const item = describe(el,goal);
    if (!item) continue;
    const id = String(controls.length+1);
    targets.set(id,{el,item}); controls.push({id,...item});
    controlSize+=JSON.stringify(item).length;
    if (controlSize>22000) break;
  }
  // Prefer explicit notices even when the page has a long navigation or article.
  const add = value => {
    const s = tidy(value,220);
    if (s && !privateField.test(s) && !evidence.includes(s) && evidence.length < 80) evidence.push(s);
  };
  for (const el of area.querySelectorAll('[role=status],[role=alert],h1,h2,h3,legend')) {
    if (visible(el) && !el.closest(selector)) add(el.innerText);
  }
  const walker = document.createTreeWalker(area, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(), n = 0; node && n < 2800 && evidence.length < 80; node=walker.nextNode(), n++) {
    const el = node.parentElement;
    if (!el || !node.textContent.trim() || el.closest(selector+',label,option') || !visible(el)) continue;
    add(node.textContent);
  }
  const fieldEvidence = controls.filter(c=>c.state && c.state!=='空').map(c=>c.name+' · '+c.state);
  return {page:{title:tidy(document.title), controls, evidence:[...evidence,...fieldEvidence]},targets};
}

export function applyPageAction(step, observed, goal) {
  const target = observed.targets.get(String(step.target));
  if (!target || !visible(target.el)) return false;
  const {el,item} = target;
  const current = describe(el,goal);
  if (!current || JSON.stringify(current)!==JSON.stringify(item)) return false;
  if (current.disabled) throw Error('这个控件目前不可用。');
  if (manual.test(item.name)) throw Error('这一步涉及删除、付款或授权，请在网页上亲自操作。');
  const anchor = el.closest('a[href]');
  const submit = el.form && ['submit','image'].includes(el.type);
  if (submit && Array.from(el.form.elements).some(node=>node.matches('input[type=password],input[type=file]') ||
      privateField.test([node.name,node.autocomplete,label(node)].join(' ')))) {
    throw Error('这个表单包含密码、文件或敏感资料，请亲自提交。');
  }
  const destination = anchor?.href || (submit && (el.getAttribute('formaction') || el.form.action));
  if (destination) {
    const url = new URL(destination,location.href);
    if (!['http:','https:'].includes(url.protocol) || url.origin!==location.origin ||
        anchor?.hasAttribute('download') || !['','_self'].includes(anchor?.target || (submit && (el.formTarget || el.form.target)) || '')) {
      throw Error('下一步会离开当前标签页。请打开目标页面，再在那里叫小猫继续。');
    }
  }
  el.scrollIntoView({block:'nearest',behavior:'instant'});
  if (step.action==='click' && item.kind==='click') { el.click(); return true; }
  const value = step.value;
  if (typeof value!=='string' || value.length>2000) throw Error('输入内容过长或无效。');
  if (step.action==='fill' && item.kind==='fill') {
    if (!value || !goal.toLowerCase().includes(value.toLowerCase())) throw Error('请把要填入「'+item.name+'」的确切内容告诉小猫。');
    el.focus();
    if (el.isContentEditable) el.textContent=value;
    else {
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto,'value').set.call(el,value);
    }
  } else if (step.action==='select' && item.kind==='select') {
    const options=Array.from(el.options).filter(o=>!o.disabled && tidy(o.text)===value);
    if (options.length!==1) return false;
    el.selectedIndex=options[0].index;
  } else return false;
  el.dispatchEvent(new Event('input',{bubbles:true,composed:true}));
  el.dispatchEvent(new Event('change',{bubbles:true}));
  return true;
}
