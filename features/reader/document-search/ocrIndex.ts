import type { Slide } from '@/types';
import { createRecognizer } from './recognize';

export interface OcrProgress {
  pages: ReadonlyMap<number, string>;
  failed: number;
  done: boolean;
}

interface IndexOptions {
  documentKey: string;
  slides: Pick<Slide, 'imageUrl' | 'pageNumber'>[];
  loadPageImage?: (page: number) => Promise<string>;
  currentPage: () => number;
  signal: AbortSignal;
  onProgress: (state: OcrProgress) => void;
}

interface CachedPage { key: string; page: number; text: string }

// This cache is disposable, independent of the user's notes and reading history.
function openCache(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('ClassSkipReaderOCR', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('pages', { keyPath: ['key', 'page'] });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      request.onsuccess = () => request.result.close();
      reject(new Error('OCR cache unavailable'));
    };
  });
}

function loadPages(db: IDBDatabase, key: string): Promise<CachedPage[]> {
  return new Promise((resolve, reject) => {
    const range = IDBKeyRange.bound([key, 1], [key, Infinity]);
    const request = db.transaction('pages').objectStore('pages').getAll(range);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function cachePage(db: IDBDatabase, row: CachedPage): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('pages', 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    tx.objectStore('pages').put(row);
  });
}

export async function indexPages({ documentKey, slides, loadPageImage, currentPage, signal, onProgress }: IndexOptions): Promise<void> {
  if (signal.aborted) return;
  const key = 'v1:' + documentKey;
  const pages = new Map<number, string>();
  const pending = new Map(slides.map(slide => [slide.pageNumber, slide]));
  let failed = 0;
  const report = (done: boolean) => {
    if (!signal.aborted) onProgress({ pages: new Map(pages), failed, done });
  };

  const db = await openCache().catch(() => null);
  let worker: Awaited<ReturnType<typeof createRecognizer>> | undefined;
  try {
    if (signal.aborted) return;
    const saved = db ? await loadPages(db, key).catch(() => []) : [];
    for (const { page, text } of saved) {
      if (typeof text === 'string' && pending.delete(page)) pages.set(page, text);
    }
    report(!pending.size);
    if (!pending.size || signal.aborted) return;
    try {
      worker = await createRecognizer(signal);
    } catch {
      failed = pending.size;
      report(true);
      return;
    }

    while (pending.size && !signal.aborted) {
      const slide = pending.get(currentPage()) ?? pending.values().next().value!;
      const page = slide.pageNumber;
      pending.delete(page);
      // Terminating a worker can leave read() pending. Scope the race to one
      // page so the abort listener never retains earlier mobile page images.
      let cancel!: () => void;
      let timer: ReturnType<typeof setTimeout>;
      const cancelled = new Promise<null>(resolve => {
        cancel = () => resolve(null);
        timer = setTimeout(cancel, 90000);
      });
      signal.addEventListener('abort', cancel, { once: true });
      try {
        const recognizePage = async () => {
          const url = slide.imageUrl || await loadPageImage?.(page);
          signal.throwIfAborted();
          if (!url) throw new Error('Missing page image');
          return worker!.read(url);
        };
        const text = await Promise.race([recognizePage(), cancelled]);
        if (signal.aborted) return;
        if (text === null) {
          // A stalled worker cannot process the remaining pages. Offer retry.
          failed += 1 + pending.size;
          report(true);
          return;
        }
        // Empty pages are valid results. Failed pages are retried next time.
        pages.set(page, text);
        if (db) await cachePage(db, { key, page, text }).catch(() => {});
      } catch {
        failed++;
      } finally {
        clearTimeout(timer!);
        signal.removeEventListener('abort', cancel);
      }
      report(!pending.size);
      if (pending.size && !signal.aborted) await new Promise(resolve => setTimeout(resolve, 35));
    }
  } finally {
    worker?.close();
    db?.close();
  }
}
