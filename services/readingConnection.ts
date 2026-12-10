import { defaultReadingModel, directReadingModel, isGatewayModel, type ReadingCatalogEntry, type ReadingConnectionId, type ReadingModel } from '@/shared/readingModels';

// Keep the credential out of browser storage, lecture snapshots and cloud sync.
const connections = new Map<ReadingConnectionId, { key: string; models: ReadingCatalogEntry[] }>();
const pending = new Map<ReadingConnectionId, symbol>();
let catalog: ReadingCatalogEntry[] = [];
const listeners = new Set<() => void>();
export const readingCatalog = () => catalog;
export const subscribeReadingConnection = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

function publish() {
  catalog = Array.from(connections.values()).flatMap(c => c.models);
  listeners.forEach(notify => notify());
}

export function disconnectReadingApi(provider?: ReadingConnectionId) {
  if (provider) {
    pending.delete(provider);
    connections.delete(provider);
  } else {
    pending.clear();
    connections.clear();
  }
  publish();
}

export const hasReadingConnection = (provider: ReadingConnectionId) => connections.has(provider);
function transport(provider: ReadingConnectionId) {
  return provider === 'gateway' ? { path: '/api/reading/models', header: 'X-Reading-Gateway-Key' }
    : { path: '/api/reading/direct', header: 'X-Reading-Provider-Key' };
}

export async function connectReadingApi(provider: ReadingConnectionId, key: string) {
  const attempt = Symbol();
  pending.set(provider, attempt);
  const { path, header } = transport(provider);
  const response = await fetch(path, {
    method: 'POST', credentials: 'same-origin', redirect: 'error', signal: AbortSignal.timeout(20000),
    headers: { 'Content-Type': 'application/json', [header]: key },
    body: JSON.stringify({ operation: 'connect', provider }),
  });
  if (!response.ok) throw new Error([401,403].includes(response.status) ? 'unauthorized' : response.status === 422 ? 'no_models' : 'unavailable');
  const { models } = await response.json();
  if (!Array.isArray(models) || !models.length || !models.every(m => isGatewayModel(m?.id) && typeof m.name === 'string'
    && (directReadingModel(m.id)?.provider ?? 'gateway') === provider)) {
    throw new Error('unavailable');
  }
  if (pending.get(provider) !== attempt) return;
  pending.delete(provider);
  connections.set(provider, { key, models });
  publish();
}

export function readingModelAccess(model: ReadingModel) {
  const provider = directReadingModel(model)?.provider ?? 'gateway';
  const connection = connections.get(provider);
  const entry = connection?.models.find(item => item.id === model);
  return connection && entry ? { entry, key: connection.key, ...transport(provider) } : null;
}

export function preferredReadingModel(): ReadingModel {
  try {
    const saved = localStorage.getItem('classskip-reading-model');
    if (isGatewayModel(saved) && readingModelAccess(saved)) return saved;
  } catch { /* Storage is optional. */ }
  return defaultReadingModel;
}
