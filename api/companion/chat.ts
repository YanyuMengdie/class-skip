import { modelHandler } from '../../server/productionApi.js';
import { ExamAstraError } from '../../server/examAstra.js';
import { requestReadingAstra } from '../../server/readingAstra.js';
import { companionPrompt, courseRoutingPrompt } from '../../server/companionChat.js';
import { pagePlanPrompt, pagePlanSchema } from '../../server/companionPagePlan.js';

export default modelHandler({
  key: 'GEMINI_API_KEY',
  maxBytes: 100_000,
  async request(key, raw, options) {
    if (raw && typeof raw === 'object' && 'pageTask' in raw && raw.pageTask && typeof raw.pageTask === 'object') {
      const result = await requestReadingAstra(key, {
        instructions: pagePlanPrompt, messages: [{ role: 'user', parts: [{ text: JSON.stringify(raw.pageTask) }] }],
        maxOutputTokens: 1024, schema: pagePlanSchema,
      }, options);
      return JSON.parse(result.text);
    }
    if (!raw || typeof raw !== 'object' || !('messages' in raw) || !Array.isArray(raw.messages)
      || !raw.messages.length || raw.messages.some(m => !m || !['user','assistant'].includes(m.role) || typeof m.content !== 'string')) {
      throw new ExamAstraError('invalid_request', 400, '请提供对话内容。');
    }
    const route = 'route' in raw && raw.route === true;
    const result = await requestReadingAstra(key, {
      instructions: route ? courseRoutingPrompt : companionPrompt,
      messages: raw.messages.slice(-12).map(m => ({ role: m.role, parts: [{ text: m.content.slice(0,1600) }] })),
      maxOutputTokens: route ? 512 : 1024,
      ...(route && { schema: { type: 'OBJECT', required: ['mode','query'], properties: {
        mode: { type: 'STRING', enum: ['chat','operate','examScope','materials','overview'] }, query: { type: 'STRING' }
      } } })
    }, options);
    return route ? JSON.parse(result.text) : { message: result.text };
  }
});
