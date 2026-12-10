import { localDelete, localGet, localPut } from './localWorkspace';
import type { ReadingCatalogEntry, ReadingConnectionId } from '@/shared/readingModels';

export type ReadingCredential = { key: string; models: ReadingCatalogEntry[] };
type EncryptedConnection = { wrappingKey: CryptoKey; ciphertext: ArrayBuffer; iv: Uint8Array<ArrayBuffer>; models: ReadingCatalogEntry[] };
const bucket = (owner: string) => 'reading-api/' + encodeURIComponent(owner);

export async function saveReadingKey(owner: string, provider: ReadingConnectionId, connection: ReadingCredential) {
  const wrappingKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, wrappingKey, new TextEncoder().encode(connection.key));
  // One committed record keeps the non-exportable CryptoKey, ciphertext and catalog in sync.
  await localPut(bucket(owner), provider, { wrappingKey, ciphertext, iv, models: connection.models });
}

export async function loadReadingKey(owner: string, provider: ReadingConnectionId): Promise<ReadingCredential | null> {
  const record = await localGet<EncryptedConnection>(bucket(owner), provider);
  if (!record) return null;
  const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: record.iv }, record.wrappingKey, record.ciphertext);
  return { key: new TextDecoder().decode(bytes), models: record.models };
}

export const forgetReadingKey = (owner: string, provider: ReadingConnectionId) => localDelete(bucket(owner), provider);
