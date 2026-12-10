const spokenNumber = value => {
  const digits = '零一二三四五六七八九';
  value = value.replace(/两/g, '二').replace(/〇/g, '零');
  if (!value.includes('十')) return Array.from(value, c => digits.indexOf(c)).join('');
  const [tens, ones] = value.split('十');
  return String((tens ? digits.indexOf(tens) : 1) * 10 + (ones ? digits.indexOf(ones) : 0));
};

export function calendarDraft(query, now = new Date()) {
  if (/不要|不用|别.{0,4}(?:记|加|存)|删除|取消/.test(query)) return null;
  if (!/(?:添加|加入|记录|记下|记上|记到|记进|加到|加进|新建|安排|帮我记)/.test(query) ||
      !/日历|日程|考试|期中|期末/.test(query)) return null;
  const q = query.replace(/[零〇一二两三四五六七八九十]+(?=[年月日号点时分])/g, spokenNumber);
  const absolute = q.match(/(?:(\d{4})[年/-])?(\d{1,2})[月/-](\d{1,2})(?:日|号)?/);
  const relative = q.match(/今天|明天|后天/);
  let date;
  if (absolute) {
    const [, year, month, day] = absolute;
    let y = year ? Number(year) : now.getFullYear() + Number(q.includes('明年'));
    if (!year && !/今年|明年/.test(q) && Number(month) * 100 + Number(day) < (now.getMonth() + 1) * 100 + now.getDate()) y++;
    const candidate = new Date(y, +month - 1, +day, 12);
    if (candidate.getMonth() === +month - 1 && candidate.getDate() === +day) date = candidate;
  } else if (relative) {
    date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ['今天', '明天', '后天'].indexOf(relative[0]), 12);
  }
  const pad = n => String(n).padStart(2, '0');
  const dateStr = date ? [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-') : '';
  const time = q.match(/(凌晨|上午|中午|下午|晚上)?\s*(\d{1,2})(?:[:：](\d{2})|[点时](半|\d{1,2}分?)?)/);
  let startTime = '';
  if (time) {
    let hour = +time[2];
    const minute = time[3] ? +time[3] : time[4] === '半' ? 30 : parseInt(time[4] || '0', 10);
    if (/下午|晚上|中午/.test(time[1] || '') && hour < 12) hour += 12;
    if (hour === 12 && time[1] === '凌晨') hour = 0;
    if (hour < 24 && minute < 60) startTime = pad(hour) + ':' + pad(minute);
  }
  const exam = q.match(/期中考试|期末考试|考试|期中|期末/);
  const course = q.match(/[a-z]{2,5}\s*\d{3}(?:h[1-9])?/i);
  const quoted = q.match(/[“「《"]([^”」》"]+)[”」》"]/);
  const title = quoted?.[1] || (exam ? [course?.[0].toUpperCase(), exam[0]].filter(Boolean).join(' ') : '');
  return { title, dateStr, startTime, type: exam ? 'exam' : 'study' };
}

export function showCalendarDraft(log, draft, report) {
  log.querySelector('.calendar-draft')?.remove();
  const form = document.createElement('form');
  form.className = 'calendar-draft';
  form.innerHTML = '<label>日程名称<input name="title" required maxlength="160"></label><label>日期<input type="date" name="date" required></label><label>时间（选填）<input type="time" name="time"></label><button>保存到我的日历</button>';
  const { title, date, time } = Object.fromEntries(Array.from(form.querySelectorAll('input'), el => [el.name, el]));
  title.value = draft.title;
  date.value = draft.dateStr;
  time.value = draft.startTime;
  const save = form.querySelector('button');
  form.onsubmit = event => {
    event.preventDefault();
    if (save.disabled || !title.value.trim() || !date.value) return;
    const id = crypto.randomUUID();
    const data = { id, title: title.value.trim(), dateStr: date.value, startTime: time.value, type: draft.type };
    const result = 'cat-calendar-result-' + id;
    function receive(e) {
      if (e.detail.ok) { form.remove(); report('已保存到' + e.detail.workspace + '日历：' + [data.dateStr, data.startTime, data.title].filter(Boolean).join(' ')); }
      else { save.disabled = false; report(e.detail.message || '日程保存失败，请重试。'); }
    }
    save.disabled = true;
    window.addEventListener(result, receive, { once: true });
    if (window.dispatchEvent(new CustomEvent('cat-calendar-save', { cancelable: true, detail: data }))) {
      window.removeEventListener(result, receive);
      save.disabled = false;
      report('书房尚未就绪，请稍后再保存。');
    }
  };
  log.append(form);
  log.scrollTop = log.scrollHeight;
}
