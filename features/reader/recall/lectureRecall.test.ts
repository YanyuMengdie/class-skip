import { beforeEach, describe, expect, it, vi } from 'vitest';
import { generateReadingContent } from '@/services/readingAstraClient';
import { assessRecall, planQuestions, validateFeedback, type RecallFeedback } from './lectureRecall';
vi.mock('@/services/readingAstraClient',()=>({generateReadingContent:vi.fn()}));
const generate=vi.mocked(generateReadingContent);
const pages=[{page:12,text:'With conflicting cues, correct responses took longer.'},{page:15,text:'A separate topic.'}];
const question={prompt:'What changed?',hint:'Think about timing.',lecture:'Attention',pages:[pages[0]]};
const answer='They were slower even when correct.';
const feedback: RecallFeedback={findings:[{kind:'correct',learnerQuote:'were slower',explanation:'You remembered the direction.',sourceQuote:'correct responses took longer',page:12}],followUp:''};
const options={model:'deepseek/deepseek-v3.1',language:'en',signal:new AbortController().signal} as const;
beforeEach(()=>generate.mockReset());
describe('source-grounded lecture recall',()=>{
  it('keeps original page numbers and the actual page text when planning',async()=>{
    generate.mockResolvedValue({text:JSON.stringify({questions:[{...question,evidence:[{page:12,sourceQuote:'correct responses took longer'}]}]})});
    expect(await planQuestions('Attention',pages,'the selected section',options)).toEqual([question]);
    expect(generate.mock.calls[0][1].readingModel).toBe(options.model);
  });
  it('rejects a planner quote copied from a different page',async()=>{
    generate.mockResolvedValue({text:JSON.stringify({questions:[{...question,evidence:[{page:15,sourceQuote:'correct responses took longer'}]}]})});
    await expect(planQuestions('Attention',pages,'',options)).rejects.toThrow(/verified/);
  });
  it('keeps up to three distinct questions for one guided excerpt',async()=>{
    const evidence = [{page:12,sourceQuote:'correct responses took longer'}];
    const prompts = ['What changed?', 'What changed？', 'Under what conditions?', 'Which responses?', 'Extra?'];
    generate.mockResolvedValue({text:JSON.stringify({questions:prompts.map(prompt=>({prompt,hint:'',evidence}))})});
    const batch = await planQuestions('Attention',pages,'a guided excerpt',options);
    expect(batch.map(q=>q.prompt)).toEqual([prompts[0],prompts[2],prompts[3]]);
  });
  it('continues a saved single-question round without repeating the previous prompt',async()=>{
    const evidence = [{page:12,sourceQuote:'correct responses took longer'}];
    const repeated = {...question,evidence};
    const fresh = {...repeated,prompt:'Which responses were timed?'};
    generate.mockResolvedValueOnce({text:JSON.stringify({questions:[repeated,fresh]})});
    const batch = await planQuestions('Attention',pages,'excerpt',options,[question.prompt]);
    expect(JSON.parse(String(generate.mock.calls[0][0].contents)).previousPrompts).toEqual([question.prompt]);
    expect(batch.map(q=>q.prompt)).toEqual([fresh.prompt]);
    generate.mockResolvedValueOnce({text:JSON.stringify({questions:[repeated]})});
    await expect(planQuestions('Attention',pages,'excerpt',options,[question.prompt])).rejects.toThrow(/No new question/);
  });
  it('grades freely written text against the actual lecture with the selected model',async()=>{
    generate.mockResolvedValue({text:JSON.stringify(feedback)});
    expect(await assessRecall(question,answer,options)).toEqual(feedback);
    const [request,route]=generate.mock.calls[0];
    expect(JSON.parse(String(request.contents))).toEqual({question:question.prompt,lecture:question.lecture,pages:question.pages,answer});
    expect(route).toMatchObject({readingModel:options.model,outputLanguage:'en'});
  });
  it('never attributes a fabricated statement or source quote to the student or lecturer',()=>{
    for(const fields of [{learnerQuote:'scores fell'},{sourceQuote:'slower accuracy'},{page:15},{kind:'missing'}]){
      expect(()=>validateFeedback({...feedback,findings:[{...feedback.findings[0],...fields} as typeof feedback.findings[number]]},question,answer,true)).toThrow();
    }
  });
  it('allows a missing idea without inventing a learner quotation',()=>{
    const missing={...feedback,findings:[{...feedback.findings[0],kind:'missing' as const,learnerQuote:''}]};
    expect(validateFeedback(missing,question,'',true)).toBe(missing);
  });
  it('requires a focused retry question for new feedback on each missed point',async()=>{
    const gap = {...feedback.findings[0],kind:'missing',learnerQuote:''};
    generate.mockResolvedValueOnce({text:JSON.stringify({findings:[gap],followUp:'Try again?'})});
    await expect(assessRecall(question,'',options)).rejects.toThrow(/verified/);
    const practicePrompt='How did conflicting cues affect response time?';
    generate.mockResolvedValueOnce({text:JSON.stringify({findings:[{...gap,practicePrompt}],followUp:''})});
    expect((await assessRecall(question,'',options)).findings[0].practicePrompt).toBe(practicePrompt);
  });
});
