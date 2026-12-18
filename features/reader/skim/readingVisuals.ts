import { READING_MEDIA_INSTRUCTION } from './readingAids';

export type ReadingVisualMode = 'off' | 'optional' | 'requested';

// Inspect this turn's wording only. Quoted terms, passages and the tutor's
// private context can mention diagrams without the student asking for one.
function requestText(text: string) {
  return text.split(/\n(?:以下内容引用自领读回复|Use the following quoted reading excerpts|【(?:主材料|节奏要求|当前分段|普通 Lecture|辅助材料))/i, 1)[0]
    .normalize('NFKC')
    .replace(/^\s*>.*$|\x60{3}[\s\S]*?(?:\x60{3}|$)|\x60[^\x60\n]*\x60/gm, ' ')
    .replace(/「[^」]*」|『[^』]*』|“[^”]*”|‘[^’]*’|"[^"]*"|《[^》]*》|(?<!\w)'[^'\n]*'(?!\w)/g, ' ')
    .replace(/’/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
}

const textOnly = [
  /不(?:画|配图|加图)|(?:不要|不想|不用|不必|不需要|无需|别|禁止|省略|去掉|避免|没让|不希望)[^,。!?;]{0,8}(?:画|图|表格|对照表|对比表|可视化)/,
  /(?:只(?:用|要|需|想看)|纯)(?:用)?文字|文字(?:就好|就行|即可)/,
  /\b(?:text[- ]only|only (?:use )?text|just (?:use )?(?:plain )?text|words only)\b/,
  /\b(?:no|not|don't|without|skip|avoid|never)\b(?: \w+){0,5} (?:draw(?:ing)?|sketch(?:ing)?|visuals?|visuali[sz]\w*|diagrams?|charts?|graphs?|images?|pictures?|tables?|illustrations?)\b/,
];

const diagram = [
  // Verbs matter. “解释这张图” refers to a source, while “用图解释” asks for a visual.
  /画(?:给我|一下|一画|出来|出|个|张|幅|一[个张幅]|图|成|下|吧|吗)|(?:帮我|给我|请你?|能不能|可以|麻烦你?)画/,
  /(?:配|附|加|插入|提供|给|来|做|生成|展示|列|想看|要|需要|用|借助|通过|结合)(?:我|看|上|个|一[个张幅份些种下]|张|幅|简单的?|直观的?|清楚的?){0,4}(?:示意图|流程图|关系图|结构图|思维导图|对比图|对照表|对比表|表格|原图|图(?!书|论|像素|解法|所示|[中里上]))/,
  /(?:^|请|帮我|给我|能|可以|[,。!?;])(?:图解|图示|可视化)(?!法|是什么|是什么意思|的意思|里|中)|图文并茂/,
  /^(?:示意图|流程图|结构图|关系图|对照表|对比表|思维导图)(?:吧|呢|[.!?。])*$/,
  /\b(?:draw|sketch)\b(?! (?:a |any |the )?(?:conclusions?|inferences?|parallels?|distinctions?|comparisons?|from|on)\b)|\bvisuali[sz]e\b|(?:show|explain|represent|depict|illustrate)\b.{0,36}\bvisually\b/,
  /(?:^|\b(?:please|you|can we) )plot\b/,
  /\b(?:give|show|add|use|make|create|include|provide|want|need|like|see|with|using|as|in (?:a|an))\b(?: (?!this |that |these |those |in |of )\w+){0,5} (?:diagrams?|flow ?charts?|charts?|graphs?|drawings?|visuals?|visuali[sz]ations?|pictures?|illustrations?|mind maps?|tables?|schematics?)\b/,
  /^(?:a |an )?(?:diagram|flow ?chart|illustration|visual|mind map|graph|chart|schematic)(?: please|[.!?,])*$/,
];

const detailed = [
  /(?:仔细|详细|深入|细致|透彻)(?:地|给我|帮我|再|点|一点){0,3}(?:讲|解释|说|拆|分析|教|说明|解读)|(?:讲解?|解释|说|教)(?:得|的)?(?:再|更)?(?:仔细|详细|细致|透彻|细一?点|透)/,
  /(?:^|再|更)(?:详细|仔细)一?点/,
  /\b(?:in (?:more |greater |full )?detail|in[- ]depth|more details?|(?:detailed|thorough|careful) (?:explanation|walkthrough|breakdown)|(?:explain|teach|walk me through)\b.{0,36}\b(?:carefully|thoroughly))\b/,
];

export function readingVisualMode(text: string): ReadingVisualMode {
  const request = requestText(text);
  if (!request || textOnly.some(pattern => pattern.test(request))) return 'off';
  if (diagram.some(pattern => pattern.test(request))) {
    return /(?:必要时|有必要|有需要|按需|if (?:necessary|helpful|needed|useful)|if it helps)/.test(request)
      ? 'optional' : 'requested';
  }
  if (/(?:不要|不用|不必|无需|别|不需要)(?:那么|太|这么)?(?:详细|仔细|讲太细)|\b(?:no need|don't|without)\b.{0,32}\bdetails?\b/.test(request)) return 'off';
  return detailed.some(pattern => pattern.test(request)) ? 'optional' : 'off';
}

export function readingVisualInstruction(mode: ReadingVisualMode): string {
  const prose = '\n【本轮领读】messageMarkdown 保持完整独立可读，保留重要信息和必要的英文原词，用 Markdown 加粗关键术语，不附词解表。\n';
  if (mode === 'off') {
    return prose + '本轮只用文字讲解，不提供 aids，不写“如下图”等引导语，不附图片链接、ASCII 图、Mermaid、图表或示意图。可以用文字解释讲义已有的图，正常保留公式和必要的符号。\n';
  }
  const guidance = mode === 'requested'
    ? '学生明确要图解。aids 必须至少包含 1 项有效图解，通常 1 项就够。将 afterText 对准正在解释的那一段。需要原图却无法确认时，用有依据的关系或步骤示意代替，注明是教学示意，绝不编造原图。'
    : '本轮可以按需辅助表达。aids 可以为空。只有图能明显帮助理解关键差异、复杂关系或重要证据时才提供，通常 0–1 项。不要重复已讲清的图。';
  return prose + guidance + READING_MEDIA_INSTRUCTION;
}
