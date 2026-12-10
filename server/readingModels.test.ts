import { describe, expect, it, vi } from 'vitest';
import { readingModels, defaultReadingModel } from '../shared/readingModels';
import { directReadingRequest, personalReadingKey, readingGatewayRequest, requestReadingModel } from './readingModels';

const turn = {
  instructions: 'Continue the same reading.',
  messages: [
    { role: 'user', parts: [{ text: 'Source page 3' }] },
    { role: 'assistant', parts: [{ text: 'Earlier Gemini explanation' }] },
    { role: 'user', parts: [{ text: 'Explain it again' }] },
  ],
  maxOutputTokens: 512,
};

describe('reading model selection', () => {
  it.each([
    ['deepseek','https://api.deepseek.com','deepseek-flash'],
    ['openai','https://api.openai.com/v1','gpt-6.2-sol'],
    ['alibaba','https://dashscope.aliyuncs.com/compatible-mode/v1','qwen4-max'],
    ['bytedance','https://ark.cn-beijing.volces.com/api/v3','doubao-seed'],
    ['anthropic','https://api.anthropic.com/v1','claude-sonnet-5'],
    ['google','https://generativelanguage.googleapis.com/v1beta','gemini-4-neon'],
  ])('lists and calls %s on the first-party endpoint', async (provider,base,id) => {
    const google = provider === 'google';
    const claude = provider === 'anthropic';
    const upstream = vi.fn()
      .mockResolvedValueOnce(Response.json(google ? {models:[{name:'models/'+id,supportedGenerationMethods:['generateContent']}]} : {data:[{id}]}))
      .mockResolvedValueOnce(Response.json(claude ? {stop_reason:'end_turn',content:[{type:'text',text:'answer'}]}
        : {choices:[{finish_reason:'stop',message:{content:'answer'}}]}));
    const options = { signal: new AbortController().signal, fetch: upstream };
    const model = provider + '/direct:' + id;
    expect(await directReadingRequest('own-key',{operation:'connect',provider},options)).toMatchObject({models:[{id:model}]});
    expect(upstream.mock.calls[0][0].split('?')[0]).toBe(base+'/models');
    expect(await directReadingRequest('own-key',{...turn,model},options)).toEqual({text:'answer'});
    const [url, init] = upstream.mock.calls[1];
    expect(url).toBe(base+(claude ? '/messages' : google ? '/openai/chat/completions' : '/chat/completions'));
    expect(init.headers[claude ? 'x-api-key' : 'Authorization']).toBe(claude ? 'own-key' : 'Bearer own-key');
    expect(JSON.parse(init.body).model).toBe(id);
    await expect(readingGatewayRequest('own-key',{...turn,model},options)).rejects.toMatchObject({code:'invalid_request'});
    await expect(directReadingRequest('own-key',{...turn,model:provider+'/'+id},options)).rejects.toMatchObject({code:'invalid_request'});
    expect(upstream).toHaveBeenCalledTimes(2);
  });
  it('validates personal access before listing current reading models, newest first', async () => {
    expect(() => personalReadingKey({ headers: {} })).toThrow();
    const verify = { operation: 'connect' };
    const signal = new AbortController().signal;
    const upstream = vi.fn().mockResolvedValueOnce(new Response(null, {status:401}));
    await expect(readingGatewayRequest('invalid', verify, { signal, fetch: upstream })).rejects.toMatchObject({code:'unauthorized'});
    expect(upstream).toHaveBeenCalledTimes(1);
    const language = { type: 'language', name: 'test', released: 10 };
    upstream.mockResolvedValueOnce(Response.json({balance:'0'})).mockResolvedValueOnce(Response.json({data:[
      {...language, id:'openai/test-a'}, {...language, id:'deepseek/test-b', released:20},
      {...language, id:'google/image', tags:['image-generation']}, {...language, id:'alibaba/video', type:'video'},
    ]}));
    const result = await readingGatewayRequest('valid', verify, { signal, fetch: upstream });
    expect(result).toMatchObject({models:[{id:'deepseek/test-b'},{id:'openai/test-a'}]});
  });
  it.each(Object.keys(readingModels).filter(id => id !== defaultReadingModel))('routes %s with the current source and transcript', async model => {
    const upstream = vi.fn(async (_url: string, _options: RequestInit) => Response.json({
      choices: [{ finish_reason: 'stop', message: { content: '{"messageMarkdown":"answer"}' } }],
    }));
    const reply = await requestReadingModel('gateway-test', {
      ...turn, model, schema: { type: 'OBJECT', properties: { messageMarkdown: { type: 'STRING' } } },
    }, { fetch: upstream as typeof fetch });
    const sent = JSON.parse(String(upstream.mock.calls[0][1].body));
    expect(sent.model).toBe(model);
    expect(sent.messages.slice(1).map((m: { content: string }) => m.content)).toEqual(['Source page 3', 'Earlier Gemini explanation', 'Explain it again']);
    expect(sent.messages[0].content).toContain('messageMarkdown');
    if (!model.startsWith('anthropic/')) expect(sent.response_format).toEqual({ type: 'json_object' });
    expect(JSON.parse(reply.text).messageMarkdown).toBe('answer');
  });

  it('rejects arbitrary model names before contacting a provider', async () => {
    const upstream = vi.fn();
    await expect(requestReadingModel('key', { ...turn, model: 'unknown' }, { fetch: upstream })).rejects.toMatchObject({ code: 'invalid_request' });
    expect(upstream).not.toHaveBeenCalled();
  });

  it('reports insufficient credits without sending the turn to another model', async () => {
    const upstream = vi.fn(async () => new Response(null, { status: 402 }));
    await expect(requestReadingModel('test', { ...turn, model: 'anthropic/claude-sonnet-4.6' }, { fetch: upstream })).rejects.toMatchObject({ code: 'billing_required' });
    expect(upstream).toHaveBeenCalledTimes(1);
  });
});
