import type { IncomingMessage } from 'node:http';
import { defaultReadingModel, directReadingModel, isReadingModel, parseReadingCatalog } from '../shared/readingModels.js';
import { directCompletion, listDirectModels } from './directReadingProviders.js';
import { ASTRA_TIMEOUT_MS, ExamAstraError } from './examAstra.js';
import { parseReadingAstraRequest, readingAstraFormat } from './readingAstra.js';
import type { ReadingAstraPart } from './readingAstra.js';

function contentPart(part: ReadingAstraPart) {
  if ('text' in part) return { type: 'text', text: part.text };
  const { mimeType, data } = part.inlineData;
  const url = `data:${mimeType};base64,${data}`;
  return mimeType === 'application/pdf'
    ? { type: 'file', file: { filename: 'reading.pdf', file_data: url } }
    : { type: 'image_url', image_url: { url } };
}

export function personalReadingKey(req: Pick<IncomingMessage, 'headers'>): string {
  const key = req.headers['x-reading-gateway-key'];
  if (typeof key !== 'string' || !/^[!-~]{1,512}$/.test(key)) {
    throw new ExamAstraError('not_configured', 401, 'Connect a personal AI Gateway key in settings.');
  }
  return key;
}

export async function readingGatewayRequest(key: string, raw: unknown, options: { signal: AbortSignal; fetch?: typeof fetch }) {
  if (raw && typeof raw === 'object' && 'operation' in raw && raw.operation === 'connect') {
    const get = options.fetch ?? fetch;
    const signal = AbortSignal.any([options.signal, AbortSignal.timeout(15000)]);
    const credits = await get('https://ai-gateway.vercel.sh/v1/credits', {
      headers: { Authorization: 'Bearer ' + key }, redirect: 'error', signal,
    });
    if (!credits.ok) throw new ExamAstraError(credits.status === 401 || credits.status === 403 ? 'unauthorized' : 'unavailable',
      credits.status, 'Could not verify gateway access.');
    const response = await get('https://ai-gateway.vercel.sh/v1/models', { redirect: 'error', signal });
    if (!response.ok) throw new ExamAstraError('unavailable', 502, 'Could not load the model catalog.');
    const models = parseReadingCatalog((await response.json()).data);
    if (!models.length) throw new ExamAstraError('unavailable', 502, 'No reading models in the catalog.');
    return { models };
  }
  return requestReadingModel(key, raw, options);
}

export async function directReadingRequest(key: string, raw: unknown, options: { signal: AbortSignal; fetch?: typeof fetch }) {
  if (raw && typeof raw === 'object' && 'operation' in raw && raw.operation === 'connect') {
    return listDirectModels('provider' in raw ? raw.provider : undefined, key, options);
  }
  return requestReadingModel(key, raw, options, 'direct');
}

export async function requestReadingModel(key: string, raw: unknown,
  options: { signal?: AbortSignal; fetch?: typeof fetch } = {}, route: 'gateway' | 'direct' = 'gateway') {
  if (!raw || typeof raw !== 'object' || !('model' in raw)) throw new ExamAstraError('invalid_request', 400, 'Missing model.');
  const { model, ...body } = raw;
  if (!isReadingModel(model) || model === defaultReadingModel) throw new ExamAstraError('invalid_request', 400, 'Unknown model.');
  const direct = directReadingModel(model);
  if (Boolean(direct) !== (route === 'direct')) throw new ExamAstraError('invalid_request', 400, 'Model and credential route must match.');
  const request = parseReadingAstraRequest(body);
  const format = request.schema === undefined ? undefined : readingAstraFormat(request.schema);
  if (!key) throw new ExamAstraError('not_configured', 401, 'Reading model credentials missing.');

  // Some providers support JSON via instructions only. Preserve the same schema and app validation for all.
  const instructions = format ? request.instructions + '\nReturn only one JSON object matching this schema:\n' + JSON.stringify(format.schema) : request.instructions;
  const messages = request.messages.map(message => ({
    role: message.role,
    content: message.parts.every(p => 'text' in p)
      ? message.parts.map(p => 'text' in p ? p.text : '').join('\n\n')
      : message.parts.map(contentPart),
  }));
  const timeout = AbortSignal.timeout(ASTRA_TIMEOUT_MS);
  const signal = options.signal ? AbortSignal.any([timeout, options.signal]) : timeout;
  try {
    const chat = [{ role: 'system', content: instructions }, ...messages];
    const upstream = direct ? directCompletion(direct.provider, key, direct.model, request, instructions, chat) : {
      url: 'https://ai-gateway.vercel.sh/v1/chat/completions', headers: { Authorization: 'Bearer ' + key },
      body: {
        model,
        messages: chat,
        ...(format && !model.startsWith('anthropic/') ? { response_format: { type: 'json_object' } } : {}),
        max_tokens: request.maxOutputTokens,
      },
    };
    const response = await (options.fetch ?? fetch)(upstream.url, {
      method: 'POST', signal, redirect: 'error', headers: { ...upstream.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(upstream.body),
    });
    if (!response.ok) {
      if (!direct && response.status === 403) {
        const detail = await response.json().catch(() => null);
        if (/free tier/i.test(detail?.error?.message ?? '')) throw new ExamAstraError('gateway_tier', 403, 'This model requires paid gateway credits.');
      }
      const codes: Record<number, string> = { 400: 'invalid_request', 401: 'unauthorized', 402: 'billing_required', 403: 'unauthorized', 404: 'model_unavailable', 413: 'invalid_request', 429: 'rate_limit' };
      throw new ExamAstraError(codes[response.status] ?? 'unavailable', response.status, 'Reading provider rejected the request.');
    }
    const result = await response.json();
    const choice = direct?.provider === 'anthropic' ? {
      finish_reason: result.stop_reason === 'end_turn' || result.stop_reason === 'stop_sequence' ? 'stop' : result.stop_reason,
      message: { content: result.content?.filter((p: { type: string }) => p.type === 'text').map((p: { text: string }) => p.text).join('\n') },
    } : result.choices?.[0];
    if (choice?.finish_reason !== 'stop' || typeof choice.message?.content !== 'string' || !choice.message.content.trim()) {
      throw new ExamAstraError('incomplete', 502, 'Incomplete reading reply.');
    }
    let text = choice.message.content.trim();
    if (format) {
      text = text.replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1');
      let parsed;
      try { parsed = JSON.parse(text); } catch { throw new ExamAstraError('incomplete', 502, 'Invalid JSON reply.'); }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || (format.array && !Array.isArray(parsed.result))) {
        throw new ExamAstraError('incomplete', 502, 'Invalid reply shape.');
      }
      if (format.array) text = JSON.stringify(parsed.result);
    }
    return { text };
  } catch (error) {
    if (error instanceof ExamAstraError) throw error;
    if (options.signal?.aborted) throw new ExamAstraError('cancelled', 499, 'Request cancelled.');
    if (timeout.aborted) throw new ExamAstraError('timeout', 504, 'Model timed out.');
    throw new ExamAstraError('unavailable', 502, 'Could not read the model response.');
  }
}
