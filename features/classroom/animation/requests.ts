import type {AnimationRoute} from './types';
import type {PageItem} from '../notebook';

// Only explicit requests should open the animation workspace. The user still
// gets to check the source and page range before anything goes to the model.
export function asksForAnimation(raw:string) {
  const text=raw.normalize('NFKC').trim().split('\n')[0];
  if (/(?:不要|不用|不想|无需|不需要|别|先不|不必|不做|不画|不生成|do not|don't|without|no animation)/i.test(text))return false;
  if (/^(?:关于「|刚才的动画|这段动画|这个动画)|动画(?:讲解|演示)?(?:里|中|的|是什么意思|是什么)/.test(text))return false;
  return /(?:做|制作|画|来|播放|生成|变成|改成|用|打开|想看)(?:个|一个|段|一段|一下|成|出|动态|教学|演示|示意|交互|小|慢|的|\s){0,6}动画|^(?:请|帮我|请帮我)?动画(?:讲解|演示|解释|示意图)|\b(?:animate (?:the|this|that|it|how)|(?:show|make|create|use) (?:me )?an animation)\b/i.test(text);
}

export function animateAnswer(item?:PageItem):Extract<AnimationRoute,{kind:'create'}> {
  if(item?.type!=='dialogue')return {kind:'create'};
  return {kind:'create',turn:{title:item.title,text:item.text,source:item.source}};
}
