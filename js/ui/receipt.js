// Adding a receipt or screenshot, watching it being read, and looking at it again later.

import { html, useEffect, useRef, useState } from '../../lib/preact.js';
import { getBlob, keepFile, urlOf } from '../files.js';
import { ACCEPT, ReadError, canRead, readFile } from '../read/index.js';
import { setSettings, snapshot } from '../store.js';
import { Button, Icon, IconButton, cx, download, useMedia } from './parts.js';
import { Sheet, openSheet, toast, useHold } from './sheet.js';

export const readContext = () => {
  const { products, suppliers, channels, today } = snapshot();
  return { products, suppliers, channels, today };
};

/** Reads a file with whichever reader is switched on, and keeps count of what Claude costs. */
export async function readReceipt(file, options) {
  const { settings } = snapshot();
  const fields = await readFile(file, { ...options, context: readContext(), claude: settings.claude?.key ? settings.claude : null });
  if (fields.claude) setSettings({ claude: { ...snapshot().settings.claude, spent: (settings.claude.spent || 0) + fields.claude.cost } });
  return fields;
}

/** Stores a file with the data. Gives back nothing, and says so, when this device has no room for it. */
export const keep = (file) =>
  keepFile(file).catch(() => {
    toast('This device is out of space, so the file wasn\u2019t kept');
    return null;
  });

/* ---------- picking a file ---------- */

export function FilePick({ onFile, capture, children, kind = 'gray', icon, size }) {
  const input = useRef();
  return html`<${Button} kind=${kind} icon=${icon} size=${size} onClick=${() => input.current.click()}>${children}<//>
    <input ref=${input} class="hidden" type="file" tabindex="-1" aria-hidden="true" accept=${capture ? 'image/*' : ACCEPT} capture=${capture || undefined}
      onChange=${(e) => {
        const file = e.target.files[0];
        e.target.value = '';
        if (file) onFile(file);
      }} />`;
}

export const fileFrom = (transfer) =>
  [...(transfer?.files || [])].find(canRead) ||
  [...(transfer?.items || [])].filter((i) => i.kind === 'file').map((i) => i.getAsFile()).find((f) => f && canRead(f)) ||
  null;

/* ---------- showing a file ---------- */

function PDFPages({ file, width }) {
  const box = useRef();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let off = false;
    (async () => {
      const blob = await getBlob(file);
      const { openPDF, drawPage } = await import('../read/pdf.js');
      const { doc } = await openPDF(blob);
      const pages = [];
      for (let n = 1; n <= Math.min(doc.numPages, 5) && !off; n++) pages.push(await drawPage(doc, n, width * Math.min(2, devicePixelRatio || 1)));
      if (!off) box.current?.replaceChildren(...pages);
    })().catch(() => setFailed(true));
    return () => (off = true);
  }, [file.id, width]);
  return failed ? html`<p class="quiet">This PDF can\u2019t be shown here.</p>` : html`<div class="pdf-pages" ref=${box}></div>`;
}

export function FilePreview({ file, large }) {
  const [url, setUrl] = useState(undefined);
  useEffect(() => {
    let off = false;
    setUrl(undefined);
    urlOf(file).then((u) => !off && setUrl(u), () => !off && setUrl(null));
    return () => (off = true);
  }, [file.id]);
  if (url === undefined) return html`<div class="file-wait"><span class="spinner"></span></div>`;
  if (url === null) return html`<p class="quiet">This file is on another device. It will show up once that device has synced.</p>`;
  if (file.type === 'application/pdf') return html`<${PDFPages} file=${file} width=${large ? 900 : 440} />`;
  if (/^image\//.test(file.type)) return html`<img src=${url} alt=${`Receipt: ${file.name}`} />`;
  return html`<iframe src=${url} sandbox="" title=${file.name}></iframe>`;
}

export function viewFile(file) {
  openSheet(
    () => html`<${Sheet} title=${file.name} size="xl" cancel="Done"
      footer=${html`<${Button} icon="download" onClick=${async () => download(file.name, await getBlob(file))}>Save a copy<//>`}>
      <div class="viewer"><${FilePreview} file=${file} large /></div>
    <//>`,
  );
}

export const Receipts = ({ files, label = 'Receipt' }) =>
  !!files?.length &&
  html`<div class="receipts">
    ${files.map(
      (f) => html`<button type="button" key=${f.id} class="receipt" aria-label=${`Open ${label.toLowerCase()} ${f.name}`} onClick=${() => viewFile(f)}>
        <${FilePreview} file=${f} />
        <span class="receipt-open"><${Icon} name="eye" size=${15} stroke=${2} /></span>
      </button>`,
    )}
  </div>`;

/* ---------- the box inside the order and sale forms ---------- */

/**
 * files: what is attached now. onFiles(next), onRead(fields).
 * start: a file that should be read straight away.
 */
export function ReceiptBox({ kind, files, onFiles, onRead, start }) {
  const [work, setWork] = useState(null); // { progress } while reading
  const [error, setError] = useState('');
  const [over, setOver] = useState(false);
  const alive = useRef(true);
  const hold = useHold();
  const touch = useMedia('(pointer: coarse)');
  const what = kind === 'sale' ? 'screenshot' : 'receipt';

  const take = async (file) => {
    setError('');
    if (!canRead(file)) {
      setError('Use a photo, a screenshot or a PDF.');
      return;
    }
    if (file.size > 25e6) {
      setError('That file is over 25 MB. Try a smaller one.');
      return;
    }
    setWork({ progress: 0 });
    // It is attached while it is being read, so it's there even if you save before that is done.
    const attached = keep(file).then((record) => {
      if (record && alive.current) onFiles((now) => [...now, record]);
      return record;
    });
    hold(attached);
    let trouble = '';
    try {
      const fields = await readReceipt(file, { kind, onProgress: (p) => alive.current && setWork({ progress: p }) });
      if (!alive.current) return;
      const found = fields.items.length || fields.total;
      if (!found) trouble = `Couldn\u2019t find ${kind === 'sale' ? 'a sale' : 'an order'} in this ${what}.`;
      onRead(fields, !found);
    } catch (e) {
      trouble = e instanceof ReadError ? e.message : `Couldn\u2019t read this ${what}.`;
    }
    const record = await attached;
    if (!alive.current) return;
    if (trouble) setError(`${trouble} ${record ? 'It\u2019s attached, so just fill in the rest.' : 'You can still fill it in by hand.'}`);
    setWork(null);
  };

  useEffect(() => {
    if (start) take(start);
    const paste = (e) => {
      const file = fileFrom(e.clipboardData);
      if (!file) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      take(file);
    };
    window.addEventListener('paste', paste, true);
    return () => {
      alive.current = false;
      window.removeEventListener('paste', paste, true);
    };
  }, []);

  const drop = {
    onDragOver: (e) => {
      e.preventDefault();
      e.stopPropagation();
      setOver(true);
    },
    onDragLeave: () => setOver(false),
    onDrop: (e) => {
      e.preventDefault();
      e.stopPropagation();
      setOver(false);
      const file = fileFrom(e.dataTransfer);
      if (file) take(file);
      else setError('Use a photo, a screenshot or a PDF.');
    },
  };

  return html`<div class="receipt-box">
    ${files.map(
      (f) => html`<div key=${f.id} class="attached">
        <button type="button" class="receipt" aria-label=${`Open ${f.name}`} onClick=${() => viewFile(f)}><${FilePreview} file=${f} /></button>
        <div class="attached-name"><span>${f.name}</span>
          <${IconButton} icon="trash" size=${16} label="Remove this file" onClick=${() => onFiles((now) => now.filter((x) => x.id !== f.id))} />
        </div>
      </div>`,
    )}
    ${work
      ? html`<div class="reading" role="status">
          <span class="spinner"></span>
          <strong>Reading your ${what}</strong>
          <div class="meter"><i style=${`width:${Math.max(6, work.progress * 100)}%`}></i></div>
        </div>`
      : html`<div class=${cx('drop', over && 'over', files.length && 'drop-more', kind === 'sale' && 'drop-one')} ...${drop}>
          ${!files.length && html`<${Icon} name="scan" size=${30} stroke=${1.4} />
            <strong>${touch ? `Fill it in from a ${what}` : `Drop a ${what} here`}</strong>
            <p>${touch ? `Packs reads it and fills in the form.` : `Or paste it. PDF, photo or screenshot. Packs fills in the form for you.`}</p>`}
          <div class="drop-buttons">
            <${FilePick} onFile=${take} icon=${files.length ? 'plus' : 'upload'} size=${files.length ? 's' : ''}>${files.length ? 'Add another' : touch ? 'Choose' : 'Choose a file'}<//>
            ${touch && !files.length && kind !== 'sale' && html`<${FilePick} onFile=${take} icon="camera" capture="environment">Take photo<//>`}
          </div>
        </div>`}
    ${error && html`<p class="note note-warn" role="alert">${error}</p>`}
  </div>`;
}
