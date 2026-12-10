export const canvas = 'https://q.utoronto.ca';
export const productionStudy = 'https://class-skip-flash.vercel.app';
export const studyOrigins = [productionStudy,'http://127.0.0.1:3001','http://localhost:3001'];
const sites = new Map(Object.entries({
  quercus:canvas, youtube:'https://www.youtube.com/', b站:'https://www.bilibili.com/',
  哔哩哔哩:'https://www.bilibili.com/', bilibili:'https://www.bilibili.com/',
  google:'https://www.google.com/', 百度:'https://www.baidu.com/', github:'https://github.com/'
}));
export function browserCommand(text){
  const q=text.trim().replace(/^(?:请|麻烦|帮我|帮忙|小猫[，, ]*)+/,'').trim().replace(/[。？！!?]+$/,'');
  const tab=q.match(/^(?:切换?到|跳到|回到|打开标签页)\s*(.+)$/);
  if(tab)return {kind:'switch',key:tab[1].replace(/\s*(?:的?那个|的?这个|的)?标签页?$/,'').trim()};
  const nav=q.match(/^(?:打开|前往|去|访问|进入)\s*(.+)$/);
  if(nav){
    const dest=nav[1].trim();
    const url=sites.get(dest.toLowerCase()) || safeLink(dest) ||
      (/^[\w.-]+\.[a-z]{2,}(?:\/\S*)?$/i.test(dest)?safeLink('https://'+dest):'');
    if(url)return {kind:'open',url};
  }
  const search=q.match(/^(?:在(网上|谷歌|Google|B站|哔哩哔哩|YouTube)(?:上)?\s*)?(?:搜索|搜一下|搜一搜|搜|查找网页)\s*(.+)$/i);
  if(search && !/课程里|讲义里/.test(q)){
    const base=/b站|哔哩哔哩/i.test(search[1])?'https://search.bilibili.com/all?keyword=':
      /youtube/i.test(search[1])?'https://www.youtube.com/results?search_query=':'https://www.google.com/search?q=';
    return {kind:'open',url:base+encodeURIComponent(search[2].trim())};
  }
  if(/^(?:列出|看看|显示|查看)(?:我|我的|当前|已打开|打开的|所有|全部|现在|有哪些|的|\s)*标签页$/.test(q))return {kind:'list'};
  if(/^(下一页|向下滚动|往下翻|往上翻|向上滚动|上一页)$/.test(q))return {kind:'scroll',direction:/上/.test(q)?-1:1};
  const follow=q.match(/^(?:点开|点击|打开这页的)\s*(.+?)(?:这个链接|的链接)?$/);
  if(follow)return {kind:'follow',key:follow[1].trim()};
  return null;
}
export function intent(text, selection = '') {
  if (/领读|陪我读/.test(text)) return 'reader';
  if (selection && /解释|意思|解读|什么意思|explain/i.test(text)) return 'explain';
  if (/标签|tab\b/i.test(text)) return 'tabs';
  if (/网上|公开|全网|百科|web\b/i.test(text)) return 'web';
  const examContext=/[a-z]{2,5}\s*\d{3}|quercus|这门课|本课|期中|期末|final|midterm|exam/i.test(text);
  if (examContext && /考(?:试)?(?:什么|啥|哪些)|考.{0,8}内容|考点|范围|覆盖|复习|coverage|topics|covered|syllabus/i.test(text)) return 'examScope';
  if (/找|查找|搜|search|find/i.test(text) && !/最近|要忙|截止|要交|作业情况/.test(text)) return 'materials';
  if (/quercus|最近.*(?:交|忙|学|课)|作业|要忙|要学|没学|公告|deadline|assignment|查.*课/i.test(text)) return 'overview';
  return 'clarify';
}
export function terms(text) {
  const query = text.replace(/帮我|请问|请|搜索|搜一下|搜一搜|查一下|查找|找一找|找找|找一下|找回|找|打开的|标签页|我刚才|那篇|老师提过的|网上|公开网页|课程资料|的资料|有关的|关于|论文|帮忙/g,' ').trim();
  return query.split(/[\s，。？！、,:：？]+/).filter(Boolean);
}
export function rank(rows, words) {
  const scores = rows.map(row => ({row, score: words.reduce((n,w) => n + (row.title+' '+row.detail).toLowerCase().includes(w.toLowerCase()),0)}));
  return scores.filter(x => x.score > 0).sort((a,b) => b.score-a.score).map(x=>x.row);
}
export function safeLink(link) {
  try { const url = new URL(link); return /^https?:$/.test(url.protocol) ? url.href : ''; } catch { return ''; }
}
export function plain(html) {
  return String(html || '').replace(/<[^>]*>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
}
