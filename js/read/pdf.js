// Reads PDF invoices on this device. Nothing is uploaded.

import { toLines } from '../core/rows.js';
import { download, loaded } from './index.js';

const lib = (path) => new URL(`../../lib/pdfjs/${path}`, import.meta.url).href;
let engine;

function load() {
  const worker = lib('pdf.worker.min.mjs');
  engine ||= loaded(Promise.all([import('../../lib/pdfjs/pdf.min.mjs'), download(worker)])).then(([pdfjs]) => {
    pdfjs.GlobalWorkerOptions.workerSrc = worker;
    return pdfjs;
  });
  engine.catch(() => (engine = null));
  return engine;
}

export async function openPDF(blob) {
  const pdfjs = await load();
  const data = new Uint8Array(await blob.arrayBuffer());
  const doc = await pdfjs.getDocument({
    data,
    verbosity: 0,
    enableXfa: false,
    standardFontDataUrl: lib('fonts/'),
    wasmUrl: lib('wasm/'),
  }).promise;
  return { pdfjs, doc };
}

/** Draws one page to a canvas that is about `width` pixels wide. */
export async function drawPage(doc, number, width) {
  const page = await doc.getPage(number);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.min(4, width / base.width) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  await page.render({ canvas, viewport, background: '#ffffff' }).promise;
  page.cleanup();
  return canvas;
}

async function pageWords(pdfjs, page) {
  const viewport = page.getViewport({ scale: 1 });
  const { items } = await page.getTextContent();
  const words = [];
  for (const item of items) {
    if (!item.str || !item.str.trim()) continue;
    const m = pdfjs.Util.transform(viewport.transform, item.transform);
    const height = Math.hypot(m[2], m[3]) || item.height || 10;
    if (Math.abs(m[1]) > Math.abs(m[0]) * 0.2) continue; // a rotated stamp or watermark
    const perLetter = item.width / Math.max(1, item.str.length);
    // Some invoices fake their columns with runs of spaces inside one piece of text.
    const pattern = /\S+(?:\s{1,2}\S+)*/g;
    for (let part; (part = pattern.exec(item.str)); ) {
      const x0 = m[4] + part.index * perLetter;
      words.push({
        text: part[0],
        x0,
        x1: x0 + part[0].length * perLetter,
        y0: m[5] - height * 0.8,
        y1: m[5] + height * 0.2,
      });
    }
  }
  return words;
}

const MAX_PAGES = 6;

// Some fonts hide dashes, colons and brackets behind private letters no reader can name.
const plainText = (line) =>
  line
    .replace(/([A-Za-z0-9])[\ue000-\uf8ff](?=[A-Za-z0-9])/g, '$1-')
    .replace(/[\ue000-\uf8ff\u0000-\u0008]/g, ' ')
    .replace(/ {2,}/g, ' ');

/** Returns lines of text; `readImage` is used for pages that are only a scan. */
export async function readPDF(blob, { onProgress = () => {}, readImage } = {}) {
  const { pdfjs, doc } = await openPDF(blob);
  try {
    const pages = Math.min(doc.numPages, MAX_PAGES);
    const lines = [];
    for (let n = 1; n <= pages; n++) {
      const page = await doc.getPage(n);
      const words = await pageWords(pdfjs, page);
      const letters = words.reduce((t, w) => t + w.text.length, 0);
      if (letters >= 25 || !readImage) {
        lines.push(...toLines(words, { tight: true }).map(plainText));
      } else {
        const canvas = await drawPage(doc, n, 2200);
        lines.push(...(await readImage(canvas, (p) => onProgress((n - 1 + p) / pages))));
      }
      onProgress(n / pages);
    }
    return lines;
  } finally {
    doc.loadingTask?.destroy?.();
  }
}
