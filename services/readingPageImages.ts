import { loadPdfDocumentFromFile, renderPdfPageToCanvas } from '@/lib/pdf/pdfUtils';
import { ReadingAstraClientError } from './readingAstraClient';
import type { buildReadingAstraRequest } from './readingAstraClient';

type Parts = ReturnType<typeof buildReadingAstraRequest>['messages'][number]['parts'];

/** Adapt PDFs locally to the input modalities accepted by the selected model. */
export async function prepareReadingPages(parts: Parts, textOnly: boolean, signal: AbortSignal, english: boolean): Promise<Parts> {
  const output: Parts = [];
  let encodedSize = 0;
  for (const part of parts) {
    if (!('inlineData' in part) || part.inlineData.mimeType !== 'application/pdf') {
      if (textOnly && 'inlineData' in part) throw new ReadingAstraClientError(english ? 'This conversation includes an image. DeepSeek V3.1 accepts text only.' : '这段对话含有图片。DeepSeek V3.1 只支持文字，请选择能看图的模型。', 'unsupported_image');
      output.push(part);
      continue;
    }
    signal.throwIfAborted();
    const bytes = Uint8Array.from(atob(part.inlineData.data), char => char.charCodeAt(0));
    const pdf = await loadPdfDocumentFromFile(new File([bytes], 'reading.pdf', { type: 'application/pdf' }));
    const canvas = document.createElement('canvas');
    try {
      let readablePages = 0;
      for (let page = 1; page <= pdf.numPages; page++) {
        signal.throwIfAborted();
        const pdfPage = await pdf.getPage(page);
        if (textOnly) {
          const text = (await pdfPage.getTextContent()).items.map(item => 'str' in item ? item.str : '').join(' ').trim();
          if (text) readablePages++;
          output.push({ text: 'PDF page ' + page + ' (text layer only): ' + (text || '[No readable text on this page]') });
          continue;
        }
        const viewport = pdfPage.getViewport({ scale: 1 });
        await renderPdfPageToCanvas(pdf, page, canvas, 1500 / Math.max(viewport.width, viewport.height));
        const data = canvas.toDataURL('image/jpeg', 0.8).split(',')[1];
        encodedSize += data.length;
        if (encodedSize > 42_000_000) throw new ReadingAstraClientError(english ? 'Page images are too large. Select a smaller reading range.' : '页面图片过大，请缩小领读页码范围。', 'payload_too_large');
        output.push({ text: 'PDF page ' + page }, { inlineData: { mimeType: 'image/jpeg', data } });
      }
      if (textOnly && !readablePages) throw new ReadingAstraClientError(english ? 'This PDF has no text layer. Choose a model that reads images.' : '这份 PDF 没有可提取的文字，请选择能看图的模型。', 'unsupported_image');
    } finally {
      canvas.width = canvas.height = 0;
      await pdf.destroy();
    }
  }
  return output;
}
