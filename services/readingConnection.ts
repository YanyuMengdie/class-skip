import { defaultReadingModel, isGatewayModel, type ReadingCatalogEntry, type ReadingModel } from '@/shared/readingModels';

// Keep the credential out of browser storage, lecture snapshots and cloud sync.
let gatewayKey = '';
let catalog: ReadingCatalogEntry[] = [];
let revision = 0;
const listeners = new Set<() => void>();
export const readingCatalog = () => catalog;
export const subscribeReadingConnection = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export function disconnectReadingGateway() {
  revision++;
  gatewayKey = '';
  catalog = [];
  listeners.forEach(notify => notify());
}

export async function connectReadingGateway(key: string) {
  const attempt = ++revision;
  const response = await fetch('/api/reading/models', {
    method: 'POST', credentials: 'same-origin', redirect: 'error', signal: AbortSignal.timeout(20000),
    headers: { 'Content-Type': 'application/json', 'X-Reading-Gateway-Key': key },
    body: JSON.stringify({ operation: 'connect' }),
  });
  if (!response.ok) throw new Error([401,403].includes(response.status) ? 'unauthorized' : 'unavailable');
  const { models } = await response.json();
  if (!Array.isArray(models) || !models.length || !models.every(m => isGatewayModel(m?.id) && typeof m.name === 'string')) {
    throw new Error('unavailable');
  }
  if (attempt !== revision) return;
  gatewayKey = key;
  catalog = models;
  listeners.forEach(notify => notify());
}

export function readingGatewayAccess(model: ReadingModel) {
  const entry = catalog.find(item => item.id === model);
  return entry && gatewayKey ? { entry, key: gatewayKey } : null;
}

export function preferredReadingModel(): ReadingModel {
  try {
    const saved = localStorage.getItem('classskip-reading-model');
    if (isGatewayModel(saved) && readingGatewayAccess(saved)) return saved;
  } catch { /* Storage is optional. */ }
  return defaultReadingModel;
}
