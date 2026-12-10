import { loadPdfDocumentFromFile, renderPdfPageToCanvas } from '@/lib/pdf/pdfUtils';
import { ReadingAstraClientError } from './readingAstraClient';
import type { buildReadingAstraRequest } from './readingAstraClient';

type Parts = ReturnType<typeof buildReadingAstraRequest>['messages'][number]['parts'];

/** Seed accepts page images. Keep page order, figures and scanned text together. */
export async function prepareSeedReadingPages(parts: Parts, signal: AbortSignal): Promise<Parts> {
  const output: Parts = [];
  let encodedSize = 0;
  for (const part of parts) {
    if (!('inlineData' in part) || part.inlineData.mimeType !== 'application/pdf') {
      output.push(part);
      continue;
    }
    signal.throwIfAborted();
    const bytes = Uint8Array.from(atob(part.inlineData.data), char => char.charCodeAt(0));
    const pdf = await loadPdfDocumentFromFile(new File([bytes], 'reading.pdf', { type: 'application/pdf' }));
    const canvas = document.createElement('canvas');
    try {
      for (let page = 1; page <= pdf.numPages; page++) {
        signal.throwIfAborted();
        const viewport = (await pdf.getPage(page)).getViewport({ scale: 1 });
        await renderPdfPageToCanvas(pdf, page, canvas, 1500 / Math.max(viewport.width, viewport.height));
        const data = canvas.toDataURL('image/jpeg', 0.8).split(',')[1];
        encodedSize += data.length;
        if (encodedSize > 42_000_000) throw new ReadingAstraClientError('豆包的页面图片过大，请缩小领读页码范围。', 'payload_too_large');
        output.push({ text: 'PDF page ' + page }, { inlineData: { mimeType: 'image/jpeg', data } });
      }
    } finally {
      canvas.width = canvas.height = 0;
      await pdf.destroy();
    }
  }
  return output;
}
