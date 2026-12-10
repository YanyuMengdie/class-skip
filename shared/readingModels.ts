/** Fixed model IDs are also the attribution stored with a reading reply. */
export const readingModels = {
  'gemini-3.8-flash': 'Gemini 3.8 Flash',
  'openai/gpt-5-mini': 'GPT-5 mini',
  'anthropic/claude-sonnet-4.6': 'Claude Sonnet 4.6',
  'bytedance/seed-2.1-turbo': '豆包 · Seed 2.1 Turbo',
  'deepseek/deepseek-v3.1': 'DeepSeek V3.1',
  'alibaba/qwen3.5-plus': '通义千问 · Qwen3.5 Plus',
} as const;

export type ReadingProvider = keyof typeof readingProviders;
export type ReadingConnectionId = ReadingProvider | 'gateway';
export const isReadingProvider = (value: unknown): value is ReadingProvider =>
  typeof value === 'string' && Object.hasOwn(readingProviders, value);

// Keep the billing route in the saved selection even when two catalogs list the same model.
export function directReadingModel(id: string) {
  const match = /^([a-z]+)\/direct:([a-z0-9][a-z0-9._:-]{0,130})$/i.exec(id);
  return match && isReadingProvider(match[1]) ? { provider: match[1], model: match[2] } : null;
}
export const defaultReadingModel = 'gemini-3.8-flash';
export type GatewayModelId = `${string}/${string}`;
export type ReadingModel = typeof defaultReadingModel | GatewayModelId;
export const readingProviders = {
  openai: 'OpenAI', anthropic: 'Claude', google: 'Gemini',
  deepseek: 'DeepSeek', bytedance: '豆包 · Doubao', alibaba: '通义千问 · Qwen',
} as const;

export function isGatewayModel(value: unknown): value is GatewayModelId {
  return typeof value === 'string' && value.length <= 160 && /^[a-z0-9-]+\/[a-z0-9][a-z0-9._:-]*$/i.test(value)
    && Object.hasOwn(readingProviders, value.split('/')[0]);
}
export const isReadingModel = (value: unknown): value is ReadingModel => value === defaultReadingModel || isGatewayModel(value);
export const readingModelLabel = (model: ReadingModel) => readingModels[model as keyof typeof readingModels] ?? directReadingModel(model)?.model ?? model;

export type ReadingCatalogEntry = { id: GatewayModelId; name: string; released: number; vision: boolean; pdf: boolean };
export function parseReadingCatalog(data: unknown): ReadingCatalogEntry[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap(m => {
    if (!m || !isGatewayModel(m.id) || m.type !== 'language' || typeof m.name !== 'string') return [];
    const tags: string[] = Array.isArray(m.tags) ? m.tags : [];
    if (tags.includes('image-generation') || (Array.isArray(m.modalities?.output) && !m.modalities.output.includes('text'))) return [];
    return [{ id: m.id, name: m.name, released: Number(m.released || m.created) || 0,
      vision: tags.includes('vision') || !!m.modalities?.input?.includes('image'), pdf: tags.includes('file-input') }];
  }).sort((a,b) => b.released - a.released || a.name.localeCompare(b.name));
}
