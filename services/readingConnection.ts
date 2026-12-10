import { defaultReadingModel, directReadingModel, isGatewayModel, readingProviders, type ReadingCatalogEntry, type ReadingConnectionId, type ReadingModel } from '@/shared/readingModels';
import { forgetReadingKey, loadReadingKey, saveReadingKey, type ReadingCredential } from './rememberedReadingKeys';

const connections = new Map<ReadingConnectionId, ReadingCredential & { remembered: boolean }>();
const pending = new Map<ReadingConnectionId, symbol>();
let owner: string | null = null;
let restoring: Promise<void> = Promise.resolve();
let changes: BroadcastChannel | undefined;
const providers: ReadingConnectionId[] = [...Object.keys(readingProviders) as (keyof typeof readingProviders)[], 'gateway'];
let writes: Promise<void> = Promise.resolve();
function writeInOrder(work: () => Promise<void>) {
  const next = writes.then(work);
  writes = next.catch(() => {});
  return next;
}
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
export const isReadingApiRemembered = (provider: ReadingConnectionId) => connections.get(provider)?.remembered === true;
function validModels(provider: ReadingConnectionId, models: unknown): models is ReadingCatalogEntry[] {
  return Array.isArray(models) && models.length > 0 && models.every(m => isGatewayModel(m?.id) && typeof m.name === 'string'
    && (directReadingModel(m.id)?.provider ?? 'gateway') === provider);
}
async function restoreProvider(account: string, provider: ReadingConnectionId) {
  const token = Symbol();
  pending.set(provider, token);
  try {
    await writes;
    const saved = await loadReadingKey(account, provider);
    if (account !== owner || pending.get(provider) !== token) return;
    if (saved?.key && validModels(provider, saved.models)) connections.set(provider, { ...saved, remembered: true });
    else if (isReadingApiRemembered(provider)) connections.delete(provider);
    publish();
  } catch { /* Session-only access still works when browser storage is unavailable. */ }
  finally { if (pending.get(provider) === token) pending.delete(provider); }
}

export function restoreReadingConnections(account: string) {
  if (account === owner) return restoring;
  owner = account;
  disconnectReadingApi();
  if (!changes && typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
    changes = new BroadcastChannel('classskip-reading-connections');
    changes.onmessage = ({ data }) => {
      if (owner && data?.owner === owner && providers.includes(data.provider)) void restoreProvider(owner, data.provider);
    };
  }
  restoring = Promise.all(providers.map(p => restoreProvider(account, p))).then(() => {});
  return restoring;
}

export async function forgetReadingConnection(provider: ReadingConnectionId) {
  const account = owner;
  await writes;
  if (account !== owner) return;
  if (account === null || !isReadingApiRemembered(provider)) { disconnectReadingApi(provider); return; }
  const token = Symbol();
  pending.set(provider, token);
  await writeInOrder(() => forgetReadingKey(account, provider));
  if (owner === account && pending.get(provider) === token) disconnectReadingApi(provider);
  changes?.postMessage({ owner: account, provider });
}

export async function rememberReadingConnection(provider: ReadingConnectionId) {
  const account = owner;
  const connection = connections.get(provider);
  if (!connection || account === null) throw new Error('storage');
  try { await writeInOrder(() => saveReadingKey(account, provider, connection)); }
  catch { throw new Error('storage'); }
  if (owner === account && connections.get(provider) === connection) {
    connection.remembered = true;
    publish();
  }
  changes?.postMessage({ owner: account, provider });
}
function transport(provider: ReadingConnectionId) {
  return provider === 'gateway' ? { path: '/api/reading/models', header: 'X-Reading-Gateway-Key' }
    : { path: '/api/reading/direct', header: 'X-Reading-Provider-Key' };
}

export async function connectReadingApi(provider: ReadingConnectionId, key: string, remember = false) {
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
  if (!validModels(provider, models)) {
    throw new Error('unavailable');
  }
  if (pending.get(provider) !== attempt) return;
  pending.delete(provider);
  connections.set(provider, { key, models, remembered: false });
  publish();
  if (remember) await rememberReadingConnection(provider);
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
