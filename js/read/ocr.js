// Reads the text in photos and screenshots on this device with Tesseract. Nothing is uploaded.

import { toLines } from '../core/rows.js';
import { decode, draw, prepare, sizeOf } from './image.js';
import { download, loaded } from './index.js';

const lib = (path) => new URL(`../../lib/tesseract/${path}`, import.meta.url).href;
const MAX_PIXELS = 12e6;
const IDLE_MS = 90_000;

let starting;
let report = () => {};
let idle;
let busy = 0;

function reader() {
  clearTimeout(idle);
  starting ||= loaded(start());
  starting.catch(() => (starting = null));
  return starting;
}

async function start() {
  const files = { workerPath: lib('worker.js'), corePath: lib('core-simd-lstm.wasm.js') };
  const language = lib('eng.traineddata.gz');
  const [{ default: tesseract }] = await Promise.all([import('../../lib/tesseract/tesseract.js'), download(...Object.values(files), language)]);
  const worker = await new Promise((resolve, reject) => {
    const options = {
      ...files,
      langPath: language.slice(0, language.lastIndexOf('/')),
      workerBlobURL: false,
      cacheMethod: 'none',
      logger: (m) => {
        if (m.status === 'recognizing text') report(m.progress);
      },
      errorHandler: reject, // without this it waits forever when something in it breaks
    };
    tesseract.createWorker('eng', 1, options).then(resolve, reject);
  });
  await worker.setParameters({ tessedit_pageseg_mode: '11', user_defined_dpi: '220' });
  return worker;
}

/** Loads the reader early, so it is ready by the time a picture is picked. */
export const warmUp = () => reader().then(rest, () => {});

/** Frees the memory once nothing has been read for a while. */
function rest() {
  clearTimeout(idle);
  if (busy) return;
  idle = setTimeout(async () => {
    const done = starting;
    starting = null;
    (await done?.catch(() => null))?.terminate();
  }, IDLE_MS);
}

const median = (list) => (list.length ? [...list].sort((a, b) => a - b)[list.length >> 1] : 0);

async function recognise(worker, canvas) {
  const { data } = await worker.recognize(canvas, {}, { blocks: true, text: false });
  const words = [];
  const slopes = [];
  for (const block of data.blocks || []) {
    for (const paragraph of block.paragraphs) {
      for (const line of paragraph.lines) {
        const { x0, y0, x1, y1 } = line.baseline || {};
        if (x1 - x0 > canvas.width * 0.15) slopes.push((y1 - y0) / (x1 - x0));
        for (const w of line.words) {
          if (w.confidence < 25 || !/[A-Za-z0-9$]/.test(w.text)) continue;
          words.push({ text: w.text, confidence: w.confidence, ...w.bbox });
        }
      }
    }
  }
  return { words, slope: median(slopes) };
}

/** Returns lines of text from a picture (Blob or canvas). */
export async function readImage(source, onProgress = () => {}) {
  busy++;
  try {
    const worker = await reader();
    const picture = source instanceof Blob ? await decode(source) : source;
    const { width, height } = sizeOf(picture);
    const limit = Math.sqrt(MAX_PIXELS / (width * height));
    let scale = Math.min(limit, Math.max(0.5, Math.min(3, 1800 / width)));

    report = (p) => onProgress(p * 0.7);
    let result = await recognise(worker, prepare(draw(picture, scale)));

    // Small text reads much better enlarged, so have a second look when letters are tiny.
    const size = median(result.words.map((w) => w.y1 - w.y0));
    const wanted = Math.min(limit, scale * (size ? Math.min(2.5, 34 / size) : 1.6));
    if ((size < 22 || !result.words.length) && wanted > scale * 1.2) {
      report = (p) => onProgress(0.7 + p * 0.3);
      const second = await recognise(worker, prepare(draw(picture, wanted)));
      const quality = (r) => r.words.reduce((t, w) => t + (w.confidence - 40) * w.text.length, 0);
      if (quality(second) > quality(result)) result = second;
      scale = wanted;
    }
    onProgress(1);
    return toLines(result.words, { slope: result.slope });
  } finally {
    busy--;
    report = () => {};
    rest();
  }
}
