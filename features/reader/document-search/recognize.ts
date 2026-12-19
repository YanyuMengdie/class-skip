import type { Worker as OcrWorker } from 'tesseract.js';

// Reuse the viewer's full-resolution page images, including pages with a
// perfectly good text layer and additional labels embedded in figures.
export async function createRecognizer(signal: AbortSignal) {
  const { createWorker, OEM, PSM } = await import('tesseract.js');
  signal.throwIfAborted();
  const base = new URL('/reader-ocr/v1', window.location.href).href;
  let worker: OcrWorker | undefined;
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    void worker?.terminate();
  }

  // Some language download errors only reach Tesseract's errorHandler.
  // Don't leave the search bar waiting forever for those pages.
  let fail: (reason: unknown) => void;
  const failure = new Promise<never>((_, reject) => { fail = reject; });
  const abort = () => fail(signal.reason);
  signal.addEventListener('abort', abort, { once: true });
  const timeout = setTimeout(() => fail(new Error('OCR initialization timed out')), 90000);
  try {
    const ready = createWorker(['eng', 'chi_sim'], OEM.LSTM_ONLY, {
      workerPath: base + '/worker.min.js', workerBlobURL: false,
      corePath: base, langPath: base, cachePath: 'reader-ocr-v1',
      errorHandler: error => fail(error),
    }).then(async instance => {
      if (closed) return instance.terminate();
      worker = instance;
      await instance.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
    });
    await Promise.race([ready, failure]);
  } catch (error) {
    close();
    throw error;
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', abort);
  }

  return {
    close,
    async read(url: string) {
      signal.throwIfAborted();
      if (!worker || closed || !url.startsWith('data:image/')) throw new Error('Missing local page');
      // Pass binary data, avoiding a large array of individual base64 characters.
      const image = await (await fetch(url, { signal })).blob();
      signal.throwIfAborted();
      const result = await worker.recognize(image);
      return result.data.text.trim();
    },
  };
}
