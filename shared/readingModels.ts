/** Fixed model IDs are also the attribution stored with a reading reply. */
export const readingModels = {
  'gemini-3.8-flash': 'Gemini 3.8 Flash',
  'openai/gpt-5-mini': 'GPT-5 mini',
  'anthropic/claude-sonnet-4.6': 'Claude Sonnet 4.6',
  'bytedance/seed-2.1-turbo': '豆包 · Seed 2.1 Turbo',
  'deepseek/deepseek-v3.1': 'DeepSeek V3.1',
  'alibaba/qwen3.5-plus': '通义千问 · Qwen3.5 Plus',
} as const;

export type ReadingModel = keyof typeof readingModels;
export const defaultReadingModel: ReadingModel = 'gemini-3.8-flash';
export const isReadingModel = (value: unknown): value is ReadingModel =>
  typeof value === 'string' && Object.hasOwn(readingModels, value);
