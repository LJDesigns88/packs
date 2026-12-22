// One place to throw any receipt or screenshot. Packs works out if it's an order or a sale.

import { html, useEffect, useRef, useState } from '../../lib/preact.js';
import { ReadError, canRead, understand } from '../read/index.js';
import { Button, Icon } from '../ui/parts.js';
import { FilePick, keep, readContext, readReceipt } from '../ui/receipt.js';
import { Sheet, openSheet } from '../ui/sheet.js';
import { openOrder } from './order-form.js';
import { openSale } from './sale-form.js';

export const openScan = (file) => openSheet((close) => html`<${Scan} start=${file} onClose=${close} />`);

const open = (kind, prefill) => (kind === 'sale' ? openSale({ prefill }) : openOrder({ prefill }));

/** Reads the same text again as the other kind, for when the first guess was wrong. */
export function openAs(kind, { fields, files }) {
  const again = fields.lines?.length ? understand(fields.lines, kind, readContext()) : { ...fields, kind };
  open(kind, { fields: again, files, scanned: true });
}

function Scan({ start, onClose }) {
  const [progress, setProgress] = useState(start ? 0 : null);
  const [problem, setProblem] = useState(null); // { message, files }
  const alive = useRef(true);

  const take = async (file) => {
    setProblem(null);
    if (!canRead(file)) {
      setProblem({ message: 'Use a photo, a screenshot or a PDF.' });
      return;
    }
    setProgress(0);
    const kept = keep(file).then((record) => (record ? [record] : []));
    try {
      const fields = await readReceipt(file, { onProgress: (p) => alive.current && setProgress(p) });
      const files = await kept;
      if (!alive.current) return;
      if (fields.items.length || fields.total) {
        onClose();
        open(fields.kind, { fields, files, scanned: true });
        return;
      }
      setProblem({ message: 'Couldn\u2019t find an order or a sale in this one. You can still attach it and fill in the rest.', files });
    } catch (e) {
      const files = await kept;
      if (!alive.current) return;
      setProblem({ message: e instanceof ReadError ? e.message : 'Couldn\u2019t read this one. You can still attach it and fill in the rest.', files });
    }
    setProgress(null);
  };

  useEffect(() => {
    if (start) take(start);
    return () => (alive.current = false);
  }, []);

  const attach = (kind) => {
    onClose();
    open(kind, { fields: { items: [], lines: [] }, files: problem.files });
  };

  return html`<${Sheet} title="Scan" size="s">
    ${progress !== null
      ? html`<div class="reading tall" role="status"><span class="spinner"></span><strong>Reading it</strong><div class="meter"><i style=${`width:${Math.max(6, progress * 100)}%`}></i></div></div>`
      : html`<div class="scan">
          <${Icon} name="scan" size=${40} stroke=${1.2} />
          <p class="sheet-text">${problem ? problem.message : 'Pick a receipt, invoice or sale screenshot. Packs works out what it is and fills in the form.'}</p>
          ${problem?.files
            ? html`<div class="stack"><${Button} size="l" onClick=${() => attach('order')}>It\u2019s an order<//><${Button} size="l" onClick=${() => attach('sale')}>It\u2019s a sale<//></div>`
            : html`<div class="stack"><${FilePick} kind="blue" size="l" icon="image" onFile=${take}>Choose a picture or PDF<//><${FilePick} size="l" icon="camera" capture="environment" onFile=${take}>Take a photo<//></div>`}
        </div>`}
  <//>`;
}
