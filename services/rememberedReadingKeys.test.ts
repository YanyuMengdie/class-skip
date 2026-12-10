import { afterEach, expect, it, vi } from 'vitest';

// Model IndexedDB's structured-clone boundary, including opaque CryptoKey handles.
const disk = vi.hoisted(() => new Map<string, unknown>());
vi.mock('./localWorkspace', () => ({
  localPut: async (bucket: string, id: string, value: unknown) => disk.set(bucket + '/' + id, structuredClone(value)),
  localGet: async (bucket: string, id: string) => structuredClone(disk.get(bucket + '/' + id)),
  localDelete: async (bucket: string, id: string) => disk.delete(bucket + '/' + id),
}));
afterEach(() => { disk.clear(); vi.unstubAllGlobals(); vi.resetModules(); });

it('restores a verified key and model selection after reopening, only for the saving account, until forgotten', async () => {
  const id = 'deepseek/direct:deepseek-flash';
  const models = [{ id, name: 'DeepSeek', released: 1, vision: false, pdf: false }];
  const fetcher = vi.fn().mockResolvedValue(Response.json({ models }));
  vi.stubGlobal('fetch', fetcher);
  vi.stubGlobal('localStorage', { getItem: () => id });
  let service = await import('./readingConnection');
  await service.restoreReadingConnections('user:first');
  await service.connectReadingApi('deepseek', 'test-credential', true);
  const record = [...disk.values()][0] as { wrappingKey: CryptoKey; ciphertext: ArrayBuffer };
  expect(record.wrappingKey.extractable).toBe(false);
  expect(new TextDecoder().decode(record.ciphertext)).not.toContain('test-credential');
  expect(record).not.toHaveProperty('key');
  vi.resetModules();
  service = await import('./readingConnection');
  await service.restoreReadingConnections('guest');
  expect(service.readingModelAccess(id)).toBeNull();
  await service.restoreReadingConnections('user:first');
  expect(service.preferredReadingModel()).toBe(id);
  expect(service.readingModelAccess(id)?.key).toBe('test-credential');
  expect(fetcher).toHaveBeenCalledTimes(1);
  await service.forgetReadingConnection('deepseek');
  expect(disk.size).toBe(0);
  expect(service.readingModelAccess(id)).toBeNull();
});

it('keeps session-only keys out of storage until the user asks to remember them', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ models: [{ id: 'deepseek/direct:test', name: 'Test' }] })));
  const service = await import('./readingConnection');
  await service.restoreReadingConnections('guest');
  await service.connectReadingApi('deepseek', 'test-credential', false);
  expect(disk.size).toBe(0);
  await service.rememberReadingConnection('deepseek');
  expect(disk.size).toBe(1);
  expect(service.isReadingApiRemembered('deepseek')).toBe(true);
});
