import { describe, expect, it, vi } from 'vitest';
import { readingModels, defaultReadingModel } from '../shared/readingModels';
import { requestReadingModel } from './readingModels';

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
