import {afterEach, beforeEach, expect, test, vi} from 'vitest';
import {readingAstraFormat} from '../server/readingAstra';
import {pagePlanSchema} from '../server/companionPagePlan';
import {newPageTask, runPageTask} from '../public/browser-companion/page-task.js';
import {applyPageAction, observePage} from '../public/browser-companion/page-controls.js';

vi.mock('../public/browser-companion/page-controls.js',()=>({observePage:vi.fn(), applyPageAction:vi.fn()}));
const page = (evidence:string[]) => ({
  page:{title:'讲座报名',controls:[{id:'1',name:'提交报名',kind:'click',role:'button'}],evidence},
  targets:new Map([['1',{item:{name:'提交报名'},el:{}}]]),
});
const submit={action:'click',target:'1'};
const done=(evidence:string)=>({action:'done',evidence});
beforeEach(()=>{
  vi.useFakeTimers();
  vi.stubGlobal('location',{origin:'https://example.org',pathname:'/register'});
  vi.mocked(observePage).mockReturnValue(page(['去年的报名已成功']));
  vi.mocked(applyPageAction).mockReturnValue(true);
});
afterEach(()=>{vi.unstubAllGlobals();vi.clearAllMocks();vi.useRealTimers();});

test('the production planner schema can be converted to the model response format',()=>{
  expect(readingAstraFormat(pagePlanSchema).schema).toMatchObject({type:'object',additionalProperties:false});
});
test('requires fresh evidence and persists the click before submitting',async()=>{
  const task=newPageTask('报名');
  const persist=vi.fn();
  const plan=vi.fn().mockResolvedValueOnce(submit).mockImplementation(async()=>{
    vi.mocked(observePage).mockReturnValue(page(['周五场报名成功']));
    return done('周五场报名成功');
  });
  const result=runPageTask(task,{plan,persist,signal:new AbortController().signal,progress:vi.fn()});
  await vi.runAllTimersAsync();
  expect(await result).toEqual({message:'已完成。页面显示「周五场报名成功」。'});
  expect(persist.mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(applyPageAction).mock.invocationCallOrder[0]);
});
test.each(['去年的报名已成功','提交失败','网页上没有这条回执'])('rejects unsupported completion evidence %s',async quote=>{
  const task=newPageTask('报名');
  const plan=vi.fn().mockResolvedValueOnce(submit).mockImplementation(async()=>{
    vi.mocked(observePage).mockReturnValue(page(['去年的报名已成功','提交失败']));
    return done(quote);
  });
  const checked=expect(runPageTask(task,{plan,persist:vi.fn(),signal:new AbortController().signal,progress:vi.fn()})).rejects.toThrow('核对');
  await vi.runAllTimersAsync();await checked;
  expect(applyPageAction).toHaveBeenCalledTimes(1);
});
test('stopping an in-flight plan prevents its click',async()=>{
  const controller=new AbortController();
  const plan=async()=>{controller.abort();return submit;};
  await expect(runPageTask(newPageTask('报名'),{plan,persist:vi.fn(),signal:controller.signal,progress:vi.fn()})).rejects.toThrow();
  expect(applyPageAction).not.toHaveBeenCalled();
});
