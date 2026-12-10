// Copies runtime assets that must be served locally (offline-first, no CDN):
//  - Tesseract worker + WASM core + English language data  -> public/ocr
//  - pdf.js CMaps + standard fonts                          -> public/pdfjs
import { cpSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const nm = (p) => resolve(root, 'node_modules', p);
const out = (p) => resolve(root, 'public', p);

function copy(src, dest) {
  if (!existsSync(src)) {
    console.warn('[copy-assets] missing', src);
    return;
  }
  mkdirSync(dirname(dest), { recursive: true });
  cpSync(src, dest, { recursive: true });
}

copy(nm('tesseract.js/dist/worker.min.js'), out('ocr/worker.min.js'));
// Only the LSTM cores (simd / relaxed-simd / plain) tesseract.js may pick at runtime.
for (const f of readdirSync(nm('tesseract.js-core'))) {
  // tesseract.js loads the self-contained "*.wasm.js" builds (wasm embedded)
  if (/^tesseract-core.*-lstm\.wasm\.js$/.test(f)) {
    copy(nm(`tesseract.js-core/${f}`), out(`ocr/core/${f}`));
  }
}
copy(
  nm('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'),
  out('ocr/lang/eng.traineddata.gz'),
);
copy(nm('pdfjs-dist/cmaps'), out('pdfjs/cmaps'));
copy(nm('pdfjs-dist/standard_fonts'), out('pdfjs/standard_fonts'));
console.log('[copy-assets] done');
