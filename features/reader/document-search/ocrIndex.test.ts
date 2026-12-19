import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { indexPages, type OcrProgress } from './ocrIndex';
import { createRecognizer } from './recognize';

vi.mock('./recognize', () => ({ createRecognizer: vi.fn() }));

const slides = [1, 2, 3].map(pageNumber => ({ pageNumber, imageUrl: 'slide-' + pageNumber }));
const read = vi.fn(async (url: string) => url + ' text');
const close = vi.fn();
function job() {
  const states: OcrProgress[] = [];
  const controller = new AbortController();
  const options = {
    slides, documentKey: 'one', signal: controller.signal,
    currentPage: () => 2, onProgress: (progress: OcrProgress) => { states.push(progress); },
  };
  return { states, controller, options };
}

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.clearAllMocks();
  vi.mocked(createRecognizer).mockResolvedValue({ read, close });
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('Local slide OCR', () => {
  it('prioritizes the visible page, follows jumps, and returns immutable partial results', async () => {
    const { states, options } = job();
    let page = 2;
    options.currentPage = () => page;
    read.mockImplementationOnce(async url => {
      page = 3;
      return url + ' text';
    });
    await indexPages(options);
    expect(read.mock.calls.flat()).toEqual(['slide-2', 'slide-3', 'slide-1']);
    expect(states.map(state => state.pages.size)).toEqual([0, 1, 2, 3]);
    expect(states[1].pages.get(2)).toBe('slide-2 text');
    expect(states.at(-1)).toMatchObject({ done: true, failed: 0 });
    expect(close).toHaveBeenCalledOnce();
  });

  it('stores successful pages including blanks, retries only errors, and isolates documents', async () => {
    const { states, options } = job();
    read.mockResolvedValueOnce('').mockRejectedValueOnce(new Error('bad page'));
    await indexPages(options);
    expect(states.at(-1)).toMatchObject({ failed: 1, done: true });
    read.mockClear();
    await indexPages(options);
    expect(read.mock.calls.flat()).toEqual(['slide-1']);
    expect(states.at(-1)?.pages.get(2)).toBe('');
    expect(states.at(-1)?.failed).toBe(0);
    await indexPages(options);
    expect(createRecognizer).toHaveBeenCalledTimes(2);
    await indexPages({ ...options, documentKey: 'two' });
    expect(createRecognizer).toHaveBeenCalledTimes(3);
    expect(read).toHaveBeenCalledTimes(4);
  });

  it('runs in memory when storage is unavailable and reports startup failures', async () => {
    vi.stubGlobal('indexedDB', undefined);
    const { states, options } = job();
    vi.mocked(createRecognizer).mockRejectedValueOnce(new Error('missing model'));
    await indexPages(options);
    expect(states.at(-1)).toMatchObject({ failed: 3, done: true });
    await indexPages(options);
    expect(states.at(-1)?.pages.size).toBe(3);
  });

  it('renders missing images lazily and never starts recognition after cancellation', async () => {
    const { options, controller } = job();
    const mobile = { ...options, slides: [{ pageNumber: 2, imageUrl: '' }] };
    const loadPageImage = vi.fn(async (n: number) => 'rendered-' + n);
    await indexPages({ ...mobile, loadPageImage });
    await indexPages({ ...mobile, loadPageImage });
    expect(loadPageImage).toHaveBeenCalledOnce();
    expect(read).toHaveBeenCalledWith('rendered-2');
    await indexPages({ ...mobile, documentKey: 'another', loadPageImage: async () => {
      controller.abort();
      return 'too late';
    } });
    expect(read).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledTimes(2);
  });

  it('releases a hanging worker on abort without new results and resumes from the saved page', async () => {
    const { states, controller, options } = job();
    read.mockResolvedValueOnce('saved').mockImplementationOnce(() => {
      controller.abort();
      return new Promise<string>(() => {});
    });
    await indexPages(options);
    expect(close).toHaveBeenCalledOnce();
    expect(states.map(state => state.pages.size)).toEqual([0, 1]);
    read.mockClear();
    await indexPages(job().options);
    expect(read.mock.calls.flat()).toEqual(['slide-1', 'slide-3']);
  });

  it('reports stalled recognition as retryable instead of waiting forever', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('indexedDB', undefined);
    read.mockImplementationOnce(() => new Promise<string>(() => {}));
    const { options, states } = job();
    const indexing = indexPages(options);
    await vi.advanceTimersByTimeAsync(91000);
    await indexing;
    expect(states.at(-1)).toMatchObject({ done: true, failed: 3 });
    expect(close).toHaveBeenCalledOnce();
  });
});
