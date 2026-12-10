import { getVercelOidcToken } from '@vercel/functions/oidc';
import { defaultReadingModel, isReadingModel } from '../shared/readingModels.js';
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

export async function requestReadingModel(gatewayKey: string, raw: unknown,
  options: { signal?: AbortSignal; fetch?: typeof fetch } = {}) {
  if (!raw || typeof raw !== 'object' || !('model' in raw)) throw new ExamAstraError('invalid_request', 400, 'Missing model.');
  const { model, ...body } = raw;
  if (!isReadingModel(model) || model === defaultReadingModel) throw new ExamAstraError('invalid_request', 400, 'Unknown model.');
  const request = parseReadingAstraRequest(body);
  const format = request.schema === undefined ? undefined : readingAstraFormat(request.schema);
  const token = gatewayKey || (process.env.VERCEL ? await getVercelOidcToken().catch(() => '') : '');
  if (!token) throw new ExamAstraError('not_configured', 503, 'Reading model credentials missing.');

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
    const response = await (options.fetch ?? fetch)('https://ai-gateway.vercel.sh/v1/chat/completions', {
      method: 'POST', signal, redirect: 'error', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: [{ role: 'system', content: instructions }, ...messages],
        ...(format && model !== 'anthropic/claude-sonnet-4.6' ? { response_format: { type: 'json_object' } } : {}),
        max_tokens: request.maxOutputTokens,
      }),
    });
    if (!response.ok) {
      if (response.status === 403) {
        const detail = await response.json().catch(() => null);
        if (/free tier/i.test(detail?.error?.message ?? '')) throw new ExamAstraError('gateway_tier', 403, 'This model requires paid gateway credits.');
      }
      const codes: Record<number, string> = { 400: 'invalid_request', 401: 'unauthorized', 402: 'billing_required', 403: 'unauthorized', 404: 'model_unavailable', 413: 'invalid_request', 429: 'rate_limit' };
      throw new ExamAstraError(codes[response.status] ?? 'unavailable', response.status, 'Reading provider rejected the request.');
    }
    const result = await response.json();
    const choice = result.choices?.[0];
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
