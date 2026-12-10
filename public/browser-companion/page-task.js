import {applyPageAction, observePage} from './page-controls.js';

const key = 'class-skip-cat-page-task-v1';
const hash = text => {
  let value = 2166136261;
  for (let n=0; n<text.length; n++) value = Math.imul(value ^ text.charCodeAt(n),16777619);
  return value >>> 0;
};
export function taskStorage(send) {
  return async (operation, task) => {
    if (send) {
      const result = await send({action:'page-task-state', operation, task});
      if (result?.error) throw Error(result.error);
      return result;
    }
    if (operation==='get') return JSON.parse(sessionStorage.getItem(key) || 'null');
    if (operation==='clear') sessionStorage.removeItem(key);
    else sessionStorage.setItem(key,JSON.stringify(task));
  };
}
export function newPageTask(goal) {
  const {page} = observePage(goal);
  return {goal, origin:location.origin, started:Date.now(), steps:[], turns:0, baseline:page.evidence.map(hash)};
}
export async function planPageStep(body, signal, send) {
  if (send) {
    const result = await send({action:'run',mode:'pagePlan',body});
    signal.throwIfAborted();
    if (result?.error) throw Error(result.error);
    return result;
  }
  const r = await fetch('/api/companion/chat',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(body),signal});
  const result = await r.json();
  if (!r.ok) throw Error(result?.error?.message || '网页操作服务暂时不可用。');
  return result;
}
const pause = ms => new Promise(resolve=>setTimeout(resolve,ms));
export async function runPageTask(task,{plan, persist, signal, progress}) {
  if (task.origin!==location.origin || Date.now()-task.started>15*60_000) throw Error('先前的任务已过期，请重新说一次目标。');
  while (task.turns<30) {
    signal.throwIfAborted();
    const observed=observePage(task.goal);
    const {page}=observed;
    const step=await plan({pageTask:{goal:task.goal,page,steps:task.steps.map(s=>s.description), lastIssue:task.issue || ''}},signal);
    signal.throwIfAborted();
    task.turns++;
    if (!step || !['click','fill','select','wait','ask','done','blocked'].includes(step.action)) throw Error('无法确定下一步，任务已停下。');
    if (step.action==='ask') {
      task.question=String(step.reason || '还需要什么信息？').slice(0,450);
      await persist('set',task);
      return {question:task.question};
    }
    if (step.action==='blocked') throw Error(step.reason || '当前页面无法继续，请检查页面提示。');
    if (step.action==='done') {
      const quote=String(step.evidence || '').trim();
      const fresh=observePage(task.goal).page;
      const proof=fresh.evidence.find(s=>quote.length>=2 && s.includes(quote) && !task.baseline.includes(hash(s)));
      const failed=/失败|错误|未成功|尚未|未完成|待提交|未提交|error|failed|unsuccessful|not (?:saved|submitted|registered)|could not/i;
      if (proof && !failed.test(proof) && task.steps.length && !(task.submitted && fresh.controls.some(c=>c.name+' · '+c.state===proof))) {
        return {message:'已完成。页面显示「'+proof+'」。'};
      }
      task.issue='缺少可核对的新结果。等待页面回执或说明无法验证；不要重新提交。';
      if (task.unverified) throw Error('还没有看到可以核对的完成结果。');
      task.unverified=true;
      await pause(650);
      continue;
    }
    if (step.action==='wait') { await pause(850); continue; }
    const target=observed.targets.get(String(step.target));
    const fingerprint=hash(JSON.stringify([location.pathname,page,step.action,target?.item,step.value]));
    if (task.steps.some(s=>s.fingerprint===fingerprint)) throw Error('页面没有显示新的结果，小猫已停下，避免重复操作。');
    if (!target) { task.issue='页面上没有这个控件，请重新观察。';continue; }
    const description=({click:'点击',fill:'填写',select:'选择'})[step.action]+'「'+target.item.name+'」';
    const submitting=step.action==='click' && (target.el.form && target.el.type==='submit' || /提交|保存|确认报名|完成报名|submit|save|confirm|register now/i.test(target.item.name));
    const formSignature=submitting && hash(JSON.stringify([location.pathname,page.controls.map(c=>[c.kind,c.name]),target.item.name]));
    if (submitting && task.submitted===formSignature) throw Error('已经尝试提交，仍缺少成功回执。');
    // Checkpoint before a click can replace this document. A new document only observes and replans.
    const previousSubmit=task.submitted;
    if (submitting) task.submitted=formSignature;
    task.steps.push({description,fingerprint});
    task.issue='';
    await persist('set',task);
    signal.throwIfAborted();
    if (!applyPageAction(step,observed,task.goal)) {
      task.steps.pop();task.submitted=previousSubmit;
      task.issue='该控件刚刚发生变化或不支持此动作，请重新观察。';
      await persist('set',task);
      continue;
    }
    progress(description);
    await pause(450);
  }
  throw Error('已停在当前步骤，仍未核实目标完成。');
}
