import {describe,expect,it} from 'vitest';
import {studyIntent,fromQuestions} from './studyTools';
import {quizTypes,type QuizQuestion} from './quizStudioModel';

describe('复习教室对话命令',()=>{
  it.each([
    ['关于lecture6，给我五道选择题，两道应用题',['single','single','single','single','single','case','case']],
    ['一道应用选择题',['single']],
    ['根据这两份讲义出一道单选题，一道应用题。请分别考察三角形和正方形的边数。',['single','case']],
    ['L06，给我 2 道案例分析题，1 道实验设计题',['case','case','design']],
    ['给我一道情景多选题、两道判断、一道排序题',['multiple','tf','tf','order']],
    ['来一套 Quiz',Array(5).fill('single')],
    ['请用选择性注意考考我',['single']],
    ['请生成 3 道关于 TMS 的选择题',['single','single','single']],
  ])('preserves requested question formats and counts in %s',(raw,kinds)=>{
    expect(studyIntent(raw)).toMatchObject({task:'quiz',kinds,mode:'practice'});
  });
  it.each([
    '请分析这道题','选择性注意是什么','如何做这道题','给我分析这个研究','连接主义是什么',
    '为什么这题我错了','给我讲解这个判断题','这道选择题该怎么做','请不要出题','这个研究提出了哪些问题','给我一个案例',
    '请解释这张闪卡的要点，并举例说明。\n这个实验的分组如何？','请用手写白板讲解这道题。\n请分析分组。',
  ])('keeps explanations in dialogue for %s',raw=>expect(studyIntent(raw)).toBeUndefined());
  it.each([
    '把L06所有涉及 TMS 的实验单独拿出来放在右边，用线连接对应的脑区',
    '把刚才的Quiz放在左边','把这些闪卡放在一起','按知识点分组','只显示这一组',
  ])('recognizes workspace changes in %s',raw=>expect(studyIntent(raw)).toEqual({task:'organize'}));
  it('generates one similar question in the original format, regardless of the quoted question text',()=>{
    for(const [kind,label] of Object.entries(quizTypes)){
      expect(studyIntent('请再出一道同类型的'+label+'，换一个情境。\n这个实验如何分组？'))
        .toMatchObject({task:'quiz',kinds:[kind]});
    }
  });
  it('keeps merge, card creation, graded exam and size limits distinct',()=>{
    expect(studyIntent('把这几张表拼成一张大表')).toEqual({task:'merge'});
    expect(studyIntent('把这两张表做成十二张Flashcards')).toEqual({task:'flashcard',count:12,weak:false});
    expect(studyIntent('把错题做成闪卡')).toEqual({task:'flashcard',count:6,weak:true});
    expect(studyIntent('模拟考试，出两道填空题')).toMatchObject({task:'quiz',kinds:['fill','fill'],mode:'exam'});
    expect(studyIntent('出41道单选题')).toEqual({task:'quiz',count:41});
  });
  it('keeps long choice lists and turns only matching cues into the flashcard front',()=>{
    const q:QuizQuestion={id:'q1',kind:'single',question:'选哪个',options:'甲乙丙丁戊己庚辛'.split(''),
      concept:'概念',answer:'',explanation:'解析',hint:'',correct:[7],rubric:[]};
    expect(fromQuestions([q])[0].front).toContain('H · 辛');
    const [match]=fromQuestions([{...q,kind:'match',options:[],correct:[],pairs:[['A','甲'],['B','乙']]}]);
    expect(match.front).toContain('A');
    expect(match.front).not.toContain('甲');
    expect(match.back).toContain('A → 甲');
  });
});
