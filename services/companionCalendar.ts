import { isLocalUser, type WorkspaceUser } from './workspaceUser';
import { addCalendarEvent } from './firebase';

export function listenForCompanionCalendar(user: WorkspaceUser) {
  const save = async (event: Event) => {
    const { id, dateStr, startTime, title, type } = (event as CustomEvent).detail ?? {};
    if (typeof id !== 'string' || !/^[a-z0-9-]{36}$/i.test(id)) return;
    event.preventDefault();
    const reply = (detail: object) => window.dispatchEvent(new CustomEvent('cat-calendar-result-' + id, { detail }));
    const date = new Date(dateStr + 'T12:00:00Z');
    if (typeof title !== 'string' || !title.trim() || title.length > 160 ||
        !/^\d{4}-\d\d-\d\d$/.test(dateStr) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== dateStr ||
        typeof startTime !== 'string' || (startTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime)) ||
        (type !== 'exam' && type !== 'study')) {
      reply({ ok: false, message: '请检查日程名称、日期和时间。' });
      return;
    }
    try {
      const saved = await addCalendarEvent(user, { title: title.trim(), dateStr, startTime, endTime: '', type });
      window.dispatchEvent(new CustomEvent('cat-calendar-saved', { detail: { ...saved, userId: user.uid } }));
      reply({ ok: true, workspace: isLocalUser(user) ? '本机' : '账号' });
    } catch {
      reply({ ok: false, message: '日程保存失败，请检查连接后再试。' });
    }
  };
  window.addEventListener('cat-calendar-save', save);
  return () => window.removeEventListener('cat-calendar-save', save);
}
