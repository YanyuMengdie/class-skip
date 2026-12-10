import type { IncomingMessage } from 'node:http';
import { isReadingProvider, type ReadingProvider, type ReadingCatalogEntry } from '../shared/readingModels.js';
import { ExamAstraError } from './examAstra.js';
import type { ReadingAstraRequest } from './readingAstra.js';

const apiBases: Record<ReadingProvider, string> = {
  deepseek: 'https://api.deepseek.com',
  openai: 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com/v1',
  google: 'https://generativelanguage.googleapis.com/v1beta/openai',
  alibaba: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  bytedance: 'https://ark.cn-beijing.volces.com/api/v3',
};
export function personalProviderKey(req: Pick<IncomingMessage, 'headers'>) {
  const key = req.headers['x-reading-provider-key'];
  if (typeof key !== 'string' || !/^[!-~]{1,512}$/.test(key)) throw new ExamAstraError('not_configured', 401, 'Provider key required.');
  return key;
}
const bearer = (key: string) => ({ Authorization: 'Bearer ' + key });
const claudeHeaders = (key: string) => ({ 'x-api-key': key, 'anthropic-version': '2023-06-01' });

type CatalogModel = {
  id?: string; name?: string; display_name?: string; displayName?: string; created?: number; created_at?: string;
  input_modalities?: string[]; output_modalities?: string[]; supportedGenerationMethods?: string[];
  modalities?: { input_modalities?: string[]; output_modalities?: string[] };
};
function catalogEntry(provider: ReadingProvider, m: CatalogModel): ReadingCatalogEntry[] {
  const id = provider === 'google' ? m.name?.replace(/^models\//, '') : m.id;
  if (!id || !/^[a-z0-9][a-z0-9._:-]{0,130}$/i.test(id)) return [];
  if (provider === 'google' && !m.supportedGenerationMethods?.includes('generateContent')) return [];
  const outputs = m.output_modalities ?? m.modalities?.output_modalities;
  if (outputs && !outputs.includes('text')) return [];
  if (/(embed|rerank|moderation|transcri|preview-tts|realtime|audio|omni|image-gen|image-preview|nano-banana|deep-research|codex|computer-use|whisper|tts|search-preview)/i.test(id)) return [];
  if (provider === 'openai' && !/^(gpt-|o[1-9])/.test(id)) return [];
  if (provider === 'alibaba' && !/^qw(en|q)/i.test(id)) return [];
  const inputs = m.input_modalities ?? m.modalities?.input_modalities;
  const vision = inputs ? inputs.includes('image') : provider === 'anthropic' || provider === 'google'
    || /gpt-(4o|4\.1|[5-9])|vision|[-.]vl[-.]|^o[34]/i.test(id);
  return [{ id: `${provider}/direct:${id}`, name: m.display_name || m.displayName || (provider !== 'google' && m.name) || id,
    released: m.created || Date.parse(m.created_at || '') / 1000 || 0, vision, pdf: provider === 'anthropic' }];
}

export async function listDirectModels(provider: unknown, key: string, options: { fetch?: typeof fetch; signal: AbortSignal }) {
  if (!isReadingProvider(provider)) throw new ExamAstraError('invalid_request', 400, 'Unknown provider.');
  const google = provider === 'google';
  const claude = provider === 'anthropic';
  const url = new URL(google ? 'https://generativelanguage.googleapis.com/v1beta/models' : apiBases[provider] + '/models');
  if (google) url.searchParams.set('pageSize', '100');
  if (claude) url.searchParams.set('limit', '100');
  const headers = google ? { 'x-goog-api-key': key } : claude ? claudeHeaders(key) : bearer(key);
  const models: ReadingCatalogEntry[] = [];
  const seen = new Set<string>();
  const signal = AbortSignal.any([options.signal, AbortSignal.timeout(15000)]);
  do {
    const response = await (options.fetch ?? fetch)(url.toString(), { headers, signal, redirect: 'error' });
    if (!response.ok) throw new ExamAstraError([400,401,403].includes(response.status) ? 'unauthorized' : 'unavailable',
      [400,401,403].includes(response.status) ? 401 : 502, 'Could not load provider models.');
    const body = await response.json();
    const items = google ? body.models : body.data;
    if (!Array.isArray(items)) break;
    for (const m of items) if (m && typeof m === 'object') models.push(...catalogEntry(provider, m));
    const cursor = google ? body.nextPageToken : claude && body.has_more ? body.last_id : null;
    if (typeof cursor !== 'string' || !cursor || seen.has(cursor)) break;
    seen.add(cursor);
    url.searchParams.set(google ? 'pageToken' : 'after_id', cursor);
  } while (true);
  if (!models.length) throw new ExamAstraError('no_models', 422, 'No compatible reading models in this account.');
  return { models: models.sort((a,b) => b.released - a.released) };
}

export function directCompletion(provider: ReadingProvider, key: string, model: string,
  request: ReadingAstraRequest, instructions: string, chatMessages: unknown[]) {
  if (provider === 'anthropic') {
    const messages = request.messages.map(m => ({
      role: m.role,
      content: m.parts.map(part => 'text' in part ? { type: 'text', text: part.text } : {
        type: part.inlineData.mimeType === 'application/pdf' ? 'document' : 'image',
        source: { type: 'base64', media_type: part.inlineData.mimeType, data: part.inlineData.data },
      }),
    }));
    return { url: apiBases.anthropic + '/messages', headers: claudeHeaders(key),
      body: { model, system: instructions, messages, max_tokens: request.maxOutputTokens } };
  }
  return { url: apiBases[provider] + '/chat/completions', headers: bearer(key),
    body: { model, messages: chatMessages,
      ...(provider === 'openai' ? { max_completion_tokens: request.maxOutputTokens } : { max_tokens: request.maxOutputTokens }) } };
}
