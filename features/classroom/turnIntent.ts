import type {View} from './lesson';
import {studyIntent} from './studyTools';

export type TurnIntent = 'chat' | 'board' | 'quiz';

// A discussion about a board or an exercise is not permission to create one.
// The caller handles full study sets separately; the quiz path here is for a
// single explicitly requested question (e.g. from a PDF annotation).
export function turnIntent(request:string, preferred:View|'auto', handoutAction?:string):TurnIntent {
  if (handoutAction==='quiz') return 'quiz';
  if (handoutAction==='ink') return 'board';
  if (studyIntent(request)?.task==='quiz') return 'quiz';
  // Exercise explanations may include a quoted question and answer on later lines.
  const text=request.normalize('NFKC').trim().split('\n',1)[0];
  if (/(?:不要|别|不用|不需要|无需|先不|不想)[^。,.!?]{0,10}(?:画|板书|白板|表格)|只(?:要|用|在)?(?:文字|聊天|对话)|\b(?:no|don't|do not)\s+(?:draw|use the board|whiteboard|diagrams?)\b/i.test(text)) return 'chat';
  if (preferred!=='auto') return 'board';
  const draw=/(?:给我|帮我|请|用|再|^)(?:画(?:一画|出来|一下|图|个|张|一张|一个|出|到)|绘制|画布|手写白板|板书)|(?:用|放进|放到|放上|画到|写到|写在|切到|换成)(?:手写|无限)?[白画]板|在(?:手写|无限)?[白画]板上?(?:画|做|列|写|整理|放|展示|讲|演示)|边讲边画/;
  const diagram=/(?:画|绘制|制作|做成|列|生成|整理成|汇总成|改成|展示)[^。,.!?]{0,16}(?:流程图|示意图|关系图|思维导图|概念图|对比图|柱状图|对照表|对比表|汇总表|表格)/;
  const english=/\b(?:draw (?!from|conclusions?|inferences?)|sketch|visualize|diagram this|use (?:the )?(?:whiteboard|board|canvas)|(?:put|show|write|add) .{0,60}(?:on|to) (?:the )?(?:whiteboard|board))\b/i;
  return draw.test(text)||diagram.test(text)||english.test(text)?'board':'chat';
}
