// One door for every kind of receipt: a PDF, a photo, a screenshot or pasted text.

import { detectKind, readOrder, readSale } from '../core/parse.js';

export class ReadError extends Error {}

/** The readers are big, so each one is only downloaded when it is needed. That can go wrong. */
const notLoaded = (cause) => new ReadError('The reader couldn\u2019t load. It needs the internet the first time.', { cause });
export const loaded = (loading) => loading.catch((cause) => Promise.reject(notLoaded(cause)));

/** Gets a reader's big files into the browser first. The libraries don't always notice when a download fails. */
export const download = (...urls) =>
  Promise.all(
    urls.map(async (url) => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      await res.blob();
    }),
  );

export const ACCEPT = 'image/*,application/pdf,.pdf,.txt,.html,.htm';

const isPDF = (file) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '');
const isHEIC = (file) => /hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name || '');
const isImage = (file) => /^image\//.test(file.type) || /\.(png|jpe?g|webp|gif|bmp|avif|hei[cf])$/i.test(file.name || '');
const isText = (file) => /^text\//.test(file.type) || /\.(txt|html?|csv)$/i.test(file.name || '');
export const canRead = (file) => isPDF(file) || isImage(file) || isText(file);

function textLines(text, html) {
  if (!html) return text.split(/\r?\n/).map((l) => l.replace(/ {3,}/g, '\t')).filter((l) => l.trim());
  const doc = new DOMParser().parseFromString(text, 'text/html');
  doc.querySelectorAll('script, style, head').forEach((el) => el.remove());
  doc.querySelectorAll('td, th').forEach((el) => el.append('\t'));
  doc.querySelectorAll('br, p, div, tr, li, h1, h2, h3, h4').forEach((el) => el.append('\n'));
  return doc.body.textContent.split('\n').map((l) => l.replace(/ +/g, ' ').trim()).filter(Boolean);
}

export function understand(lines, kind, context) {
  const type = kind || detectKind(lines);
  const fields = type === 'sale' ? readSale(lines, context) : readOrder(lines, context);
  return { ...fields, lines };
}

export const readText = (text, kind, context) => understand(textLines(text, /<\w+[^>]*>/.test(text)), kind, context);

/**
 * Reads a file and returns form fields.
 * context: { products, suppliers, channels, today }, claude: { key, model } or null.
 */
export async function readFile(file, { kind, context = {}, claude = null, onProgress = () => {} } = {}) {
  if (!canRead(file)) throw new ReadError('Use a photo, a screenshot or a PDF.');
  if (claude?.key) {
    const { readWithClaude } = await loaded(import('./claude.js'));
    return readWithClaude(file, { kind, context, ...claude, onProgress });
  }
  let lines;
  try {
    if (isPDF(file)) {
      const [{ readPDF }, { readImage }] = await loaded(Promise.all([import('./pdf.js'), import('./ocr.js')]));
      lines = await readPDF(file, { onProgress, readImage });
    } else if (isImage(file)) {
      const { readImage } = await loaded(import('./ocr.js'));
      lines = await readImage(file, onProgress);
    } else {
      const text = await file.text();
      lines = textLines(text, /html?/.test(file.type) || /\.html?$/i.test(file.name));
    }
  } catch (cause) {
    if (cause instanceof ReadError) throw cause;
    if (cause?.name === 'PasswordException') throw new ReadError('This PDF is locked with a password. Save an unlocked copy and try again.');
    if (isHEIC(file)) throw new ReadError('This browser can\u2019t open HEIC photos. Take a screenshot of it, or save it as a JPEG.');
    if (!navigator.onLine) throw notLoaded(cause);
    throw new ReadError('This file couldn\u2019t be opened.', { cause });
  }
  return understand(lines, kind, context);
}
