import { readFileSync, createReadStream } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Plugin } from 'vite';

// The classic worker uses importScripts and selects a WASM build at runtime.
// Keep its filenames intact and only serve the two compact language models.
export function readerOcrAssets(): Plugin {
  const resolve = createRequire(import.meta.url).resolve;
  const files = [
    'tesseract.js/dist/worker.min.js',
    'tesseract.js/dist/worker.min.js.LICENSE.txt',
    'tesseract.js-core/LICENSE',
    ...['', 'simd-', 'relaxedsimd-'].map(cpu => `tesseract.js-core/tesseract-core-${cpu}lstm.wasm.js`),
    ...['eng', 'chi_sim'].map(lang => `@tesseract.js-data/${lang}/4.0.0_best_int/${lang}.traineddata.gz`),
  ];
  const assets = new Map(files.map(name => [`reader-ocr/v1/${path.basename(name)}`, resolve(name)]));
  return {
    name: 'reader-ocr-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const file = assets.get(req.url?.split('?')[0].slice(1) ?? '');
        if (!file) return next();
        res.setHeader('Content-Type', file.endsWith('.js') ? 'application/javascript' : 'application/octet-stream');
        createReadStream(file).on('error', next).pipe(res);
      });
    },
    generateBundle() {
      for (const [fileName, file] of assets) {
        this.emitFile({ type: 'asset', fileName, source: readFileSync(file) });
      }
    },
  };
}
