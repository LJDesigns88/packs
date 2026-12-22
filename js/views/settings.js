// Sync, receipt reading, selling places, products and backups.

import { html, useMemo, useState } from '../../lib/preact.js';
import { live } from '../core/engine.js';
import { FORMAT } from '../core/merge.js';
import { longDate, money, plural, relativeTime, todayISO } from '../core/format.js';
import { filesOf, getBlob, putFile } from '../files.js';
import { MODELS } from '../read/models.js';
import { commit, eraseDevice, load, newId, restore, setSettings, snapshot, startDemo, useApp } from '../store.js';
import { REPO, connect, deviceCode, deviceLink, disconnect, readCode, syncNow, useSync } from '../sync.js';
import { go } from '../ui/nav.js';
import { Button, Group, Icon, Line, MoneyRow, NumberInput, Row, Segmented, SelectRow, TextRow, Tile, ToggleRow, download, useMedia, useWide } from '../ui/parts.js';
import { Sheet, confirmSheet, openSheet, toast } from '../ui/sheet.js';
import { PageHead } from './common.js';
import { openProduct } from './product-form.js';

const NEW_REPO = `https://github.com/new?name=${REPO}&visibility=private&description=Data+for+Packs`;
const NEW_KEY = `https://github.com/settings/personal-access-tokens/new?name=Packs&description=Lets+Packs+save+to+my+private+repository&contents=write&expires_in=366`;

const Out = ({ href, children, kind = 'gray' }) => html`<a class=${`btn btn-${kind}`} href=${href} target="_blank" rel="noopener">${children}<${Icon} name="external" size=${16} stroke=${2} /></a>`;

/* ---------- example data ---------- */

export async function tryExample() {
  const { makeExample } = await import('../demo.js');
  startDemo(makeExample(todayISO()));
  go('/');
}
export async function leaveExample() {
  await load();
  go('/');
  syncNow();
}

/* ---------- sync ---------- */

const step = (n, title, text, action) => html`<li><span class="step-n">${n}</span><div><strong>${title}</strong><p>${text}</p>${action}</div></li>`;

function ConnectForm() {
  const [repo, setRepo] = useState(REPO);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const go_ = async (e) => {
    e?.preventDefault();
    const code = readCode(key);
    if (code) {
      setKey('');
      askToConnect(code);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await connect({ token: key, repo });
      setKey('');
      toast('Sync is on');
    } catch (problem) {
      setError(problem.message);
    }
    setBusy(false);
  };
  return html`<form class="card setup" onSubmit=${go_}>
    <p><b>You can skip this.</b> Your data is then saved in this browser only, so save a backup file now and then. With sync, everything is backed up by itself, and your phone and computer always show the same thing. It\u2019s free and takes about 3 minutes.</p>
    <ol class="steps">
      ${step(1, 'Make a private place for your data', html`The button opens GitHub with everything filled in. Leave it on <b>Private</b> so only you can open it. Press <b>Create repository</b>, then come back here.`, html`<${Out} href=${NEW_REPO}>Create repository<//>`)}
      ${step(2, 'Make a key for it', html`The button opens GitHub again. Under <b>Repository access</b>, pick <b>Only select repositories</b> and choose <b>${repo || REPO}</b>. Leave the rest as it is. Press <b>Generate token</b> at the bottom, copy the key, then come back here.`, html`<${Out} href=${NEW_KEY}>Make a key<//>`)}
      ${step(3, 'Paste the key here', html`Then press <b>Connect</b>, and you\u2019re done. The key is kept on this device only. If you already set up another device, paste the code from there instead.`, html`<div class="field">
        <input type="password" aria-label="GitHub key" aria-invalid=${!!error} autocomplete="off" placeholder="github_pat_\u2026" value=${key} onInput=${(e) => setKey(e.target.value)} />
        <${Button} kind="blue" type="submit" busy=${busy} disabled=${!key.trim()}>${busy ? 'Connecting' : 'Connect'}<//>
      </div>
      ${error && html`<p class="note note-warn" role="alert">${error}</p>`}
      <details><summary>I used a different repository name</summary><div class="field"><input type="text" aria-label="Repository name" autocapitalize="none" autocorrect="off" spellcheck="false" value=${repo} onInput=${(e) => setRepo(e.target.value)} /></div></details>`)}
    </ol>
  </form>`;
}

/** Always shows whose repository it is first, so a stranger's link can't quietly take your data. */
export function askToConnect(code) {
  const { settings } = snapshot();
  const Ask = ({ close }) => {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const yes = async () => {
      setBusy(true);
      setError('');
      try {
        await connect(code);
        if (code.claude && !snapshot().settings.claude?.key) setSettings({ claude: code.claude });
        close();
        toast('This device is connected');
        go('/');
      } catch (problem) {
        setError(problem.message);
        setBusy(false);
      }
    };
    return html`<${Sheet} title="Connect this device?" size="s" onSubmit=${yes}
      footer=${html`<${Button} kind="blue" size="l" type="submit" busy=${busy}>${busy ? 'Connecting' : 'Connect'}<//>`}>
      <p class="sheet-text">Everything in Packs on this device will sync with</p>
      <p class="repo-name">${code.repo}</p>
      <p class="sheet-text">${settings.sync && settings.sync.repo !== code.repo ? `It syncs with ${settings.sync.repo} right now. ` : ''}Only go on if this is your own repository.</p>
      ${error && html`<p class="note note-warn" role="alert">${error}</p>`}
    <//>`;
  };
  openSheet((close) => html`<${Ask} close=${close} />`);
}

function openDeviceCode() {
  const Code = () => {
    const [qr, setQr] = useState(null);
    const link = useMemo(deviceLink, []);
    if (!qr) import('../../lib/qr.js').then(({ encode }) => setQr(encode(link, { ecc: 'L', border: 2 })));
    const copy = () => navigator.clipboard.writeText(deviceCode()).then(() => toast('Code copied'), () => toast('Couldn\u2019t copy the code'));
    const path = qr && qr.data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ''))).join('');
    return html`<${Sheet} title="Add another device" size="s" cancel="Done">
      <div class="qr">${qr && html`<svg viewBox=${`0 0 ${qr.size} ${qr.size}`} role="img" aria-label="Code to scan with your phone" shape-rendering="crispEdges"><rect width=${qr.size} height=${qr.size} fill="#fff" /><path d=${path} fill="#000" /></svg>`}</div>
      <p class="sheet-text">Point your phone\u2019s camera at the code and open the link.</p>
      <p class="sheet-text quiet">On iPhone, add Packs to your Home Screen first. Then open it there, go to Settings, and paste the code.</p>
      <div class="button-row center"><${Button} icon="copy" onClick=${copy}>Copy code<//></div>
      <p class="sheet-text quiet">This code opens your data, so treat it like a password.</p>
    <//>`;
  };
  openSheet(() => html`<${Code} />`);
}

export const syncText = (sync, on) =>
  !on ? 'Saved on this device only' : sync.state === 'busy' ? 'Syncing' : sync.state === 'offline' ? 'Offline. Will sync later' : sync.state === 'error' ? 'Sync needs a look' : sync.at ? `Synced ${relativeTime(sync.at)}` : 'Synced';

function SyncOn({ settings }) {
  const sync = useSync();
  return html`<${Group} footer=${html`Your data is in <a href=${`https://github.com/${settings.sync.repo}`} target="_blank" rel="noopener">${settings.sync.repo}</a>. GitHub keeps every older version too, so nothing is ever really lost.`}>
      <div class="row sync-row"><${Icon} name=${sync.state === 'error' ? 'trouble' : sync.state === 'offline' ? 'offline' : 'cloud'} size=${22} />
        <span><strong>${syncText(sync, true)}</strong>${sync.message && html`<small>${sync.message}</small>`}</span>
        <${Button} size="s" busy=${sync.state === 'busy'} onClick=${() => syncNow()}>Sync now<//></div>
      <button type="button" class="row row-link" onClick=${openDeviceCode}><${Icon} name="phone" size=${20} /><span>Add your phone or another computer</span><${Icon} name="right" size=${18} /></button>
      <button type="button" class="row row-link" onClick=${() => confirmSheet({ title: 'Turn off sync', text: 'Your data stays on this device and on GitHub. New changes here won\u2019t reach your other devices.', yes: 'Turn off', onYes: () => { disconnect(); toast('Sync is off'); } })}>
        <${Icon} name="offline" size=${20} /><span>Turn off sync on this device</span></button>
    <//>
    ${sync.kind === 'key' && html`<details class="card setup" open><summary>Use a new key</summary><${ConnectForm} /></details>`}`;
}

/* ---------- reading receipts ---------- */

function Reading({ settings }) {
  const { claude } = settings;
  const [key, setKey] = useState('');
  const [open, setOpen] = useState(!!claude?.key);
  const save = (e) => {
    e.preventDefault();
    if (!key.trim()) return;
    setSettings({ claude: { spent: 0, model: MODELS[0].id, ...claude, key: key.trim() } });
    setKey('');
    toast('Claude will read your receipts now');
  };
  return html`<section class="set">
    <h2>Reading receipts</h2>
    <p class="set-note">Packs reads PDFs, screenshots and photos right on your device. It\u2019s free and nothing leaves your phone or computer. If you get messy photos it can\u2019t read, Claude is much better at those.</p>
    <${Group} footer=${claude?.key
      ? `Receipts go straight from this device to Claude, and are billed to your own Anthropic account. Spent so far on this device: ${money(claude.spent || 0)}.`
      : open ? html`You need an account with a little credit at <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noopener">platform.claude.com</a>. Set a spending limit there too. Your key is kept on this device only.` : ''}>
      <${ToggleRow} label="Read with Claude" hint="Uses your own key" value=${open}
        onChange=${(on) => {
          setOpen(on);
          if (!on && claude?.key) {
            setSettings({ claude: null });
            toast('Key removed. Receipts are read on this device again.', { action: 'Undo', onAction: () => { setSettings({ claude }); setOpen(true); } });
          }
        }} />
      ${open && (claude?.key
        ? html`<${SelectRow} label="Quality" value=${claude.model || MODELS[0].id} onChange=${(model) => setSettings({ claude: { ...claude, model } })} options=${MODELS.map((m) => ({ id: m.id, label: `${m.name}. ${m.price}` }))} />`
        : html`<form class="row row-form" onSubmit=${save}><input type="password" aria-label="Claude API key" autocomplete="off" placeholder="Paste your key: sk-ant-\u2026" value=${key} onInput=${(e) => setKey(e.target.value)} /><${Button} kind="blue" type="submit" disabled=${!key.trim()}>Save<//></form>`)}
    <//>
  </section>`;
}

/* ---------- selling places ---------- */

function PlaceForm({ id, onClose }) {
  const { state, channels, sales } = snapshot();
  const [first] = useState(() => state.channels[id] || { id: newId('c'), name: '', kind: 'other', feePct: 0, feeFixed: 0, unit: 'item', holds: false, order: channels.length + 1 });
  const [draft, setDraft] = useState(first);
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const used = sales.some((s) => s.channelId === first.id) || live(state.moves).some((m) => m.to === first.id || m.from === first.id);
  const example = 100;
  const save = () => {
    if (!draft.name.trim()) return;
    const undo = commit([['channels', { ...draft, name: draft.name.trim(), feePct: draft.feePct || 0, feeFixed: draft.feeFixed || 0 }]]);
    onClose();
    toast('Place saved', { action: 'Undo', onAction: undo });
  };
  return html`<${Sheet} title=${id ? 'Edit place' : 'New place'} onSubmit=${save} dirty=${JSON.stringify(first) !== JSON.stringify(draft)}
    footer=${html`<div class="foot-sum"><span>Fees on a ${money(example)} sale</span><strong class="foot-small">${money(Math.round(example * (draft.feePct || 0) + (draft.feeFixed || 0) * 100) / 100)}</strong></div><${Button} kind="blue" size="l" type="submit" disabled=${!draft.name.trim()}>Save<//>`}>
    <${Group}><${TextRow} label="Name" placeholder="Whatnot, card show\u2026" value=${draft.name} onChange=${(name) => set({ name })} /><//>
    <${Group} title="Fees" footer=${draft.kind === 'ebay'
      ? html`eBay takes 13.25% of trading card sales plus 40 cents an order (30 cents if it\u2019s $10 or less). It also counts the buyer\u2019s shipping and sales tax, so the real fee is usually a little higher. <a href="https://www.ebay.com/help/selling/fees-credits-invoices/selling-fees?id=4822" target="_blank" rel="noopener">See eBay\u2019s fees</a>`
      : draft.kind === 'facebook' ? 'Local pickup is free. If you ship through Facebook it takes about 10%, so change the fee on those sales.' : 'Packs fills these in on new sales. You can change the fee on any sale.'}>
      <${Row} label="Percent of the sale">${(rid) => html`<span class="unit-input"><${NumberInput} id=${rid} value=${draft.feePct} onChange=${(feePct) => set({ feePct })} /><span>%</span></span>`}<//>
      <${MoneyRow} label="Plus, for each sale" value=${draft.feeFixed} onChange=${(feeFixed) => set({ feeFixed })} />
    <//>
    <${Group} footer=${draft.holds ? 'You can move packs into it and count what\u2019s left to log sales.' : ''}>
      <${Row} label="Usually sold as"><${Segmented} label="Usually sold as" value=${draft.unit} onChange=${(unit) => set({ unit })} options=${[{ id: 'item', label: 'Whole' }, { id: 'pack', label: 'Single packs' }]} /><//>
      <${ToggleRow} label="Holds its own stock" hint="Like a vending machine" value=${draft.holds} onChange=${(holds) => set({ holds })} />
    <//>
    ${id && (used
      ? html`<p class="group-foot">This place has sales, so it can\u2019t be deleted.</p>`
      : html`<div class="button-row center"><${Button} kind="red" onClick=${() => {
          const undo = commit([['channels', { id, deleted: true }]]);
          onClose();
          toast('Place deleted', { action: 'Undo', onAction: undo });
        }}>Delete place<//></div>`)}
  <//>`;
}
const openPlace = (id) => openSheet((close) => html`<${PlaceForm} id=${id} onClose=${close} />`);

const feeText = (c) => [c.feePct && `${c.feePct}%`, c.feeFixed && money(c.feeFixed)].filter(Boolean).join(' + ') || 'No fees';

/* ---------- backups ---------- */

const toDataURL = (blob) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result);
  r.onerror = () => reject(r.error);
  r.readAsDataURL(blob);
});

/** Receipts from another device are fetched from GitHub first, so the file really has everything. */
async function saveBackup() {
  const { state } = snapshot();
  const files = [];
  let missing = 0;
  for (const file of filesOf(state)) {
    const blob = await getBlob(file).catch(() => null);
    if (blob) files.push(JSON.stringify({ ...file, data: await toDataURL(blob) }));
    else missing++;
  }
  const head = JSON.stringify({ app: 'packs', format: FORMAT, savedOn: todayISO(), state });
  const parts = [head.slice(0, -1), ',"files":[', ...files.flatMap((f, i) => (i ? [',', f] : [f])), ']}'];
  download(`packs-backup-${todayISO()}.json`, new Blob(parts, { type: 'application/json' }));
  setSettings({ backedUp: Date.now() });
  toast(missing ? `Backup saved, but without ${plural(missing, 'receipt')} that ${missing > 1 ? 'aren\u2019t' : 'isn\u2019t'} on this device` : 'Backup saved');
}

async function restoreBackup(file) {
  let data;
  try {
    data = JSON.parse(await file.text());
    if (data.app !== 'packs' || !data.state) throw new Error('other file');
  } catch {
    toast('That isn\u2019t a Packs backup file');
    return;
  }
  if (data.format > FORMAT) {
    toast('This backup is from a newer version of Packs. Reload this page to update it, then try again.');
    return;
  }
  const count = `${plural(live(data.state.orders).length, 'order')} and ${plural(live(data.state.sales).length, 'sale')}`;
  confirmSheet({
    title: 'Restore backup',
    text: `This adds ${count} from ${data.savedOn ? longDate(data.savedOn) : 'your backup'} to what\u2019s here, and brings back anything you deleted since. Where both have the same one, the newest edit wins.`,
    yes: 'Restore',
    kind: 'blue',
    onYes: async () => {
      let lost = 0;
      for (const { data: url, ...f } of data.files || []) {
        try {
          const bytes = Uint8Array.from(atob(url.split(',')[1]), (c) => c.charCodeAt(0));
          await putFile({ ...f, blob: new Blob([bytes], { type: f.type }), synced: '' });
        } catch {
          lost++;
        }
      }
      restore(data.state);
      syncNow();
      toast(lost ? `Backup restored, but ${plural(lost, 'receipt')} couldn\u2019t be saved here` : 'Backup restored');
    },
  });
}

/* ---------- the page ---------- */

export function Settings() {
  const app = useApp();
  const wide = useWide();
  const mouse = useMedia('(hover: hover) and (pointer: fine)');
  const [allProducts, setAll] = useState(false);
  const { settings } = app;
  const pickFile = () => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'application/json,.json' });
    input.onchange = () => input.files[0] && restoreBackup(input.files[0]);
    input.click();
  };
  const shown = allProducts ? app.products : app.products.slice(0, 6);

  return html`<div class="page page-settings">
    <${PageHead} title="Settings" back=${wide ? null : { path: '/more', label: 'More' }} />

    <section class="set" id="sync">
      <h2>Sync and backup</h2>
      ${app.demo ? html`<p class="set-note">Sync is off while you look at example data.</p>` : settings.sync ? html`<${SyncOn} settings=${settings} />` : html`<${ConnectForm} />`}
      <${Group} footer="A backup is one file with everything in it, receipts included.">
        <button type="button" class="row row-link" disabled=${app.demo} onClick=${saveBackup}><${Icon} name="download" size=${20} /><span>Save a backup file</span>${settings.backedUp && html`<small>${relativeTime(settings.backedUp)}</small>`}</button>
        <button type="button" class="row row-link" disabled=${app.demo} onClick=${pickFile}><${Icon} name="upload" size=${20} /><span>Restore from a backup file</span></button>
      <//>
    </section>

    <${Reading} settings=${settings} />

    <section class="set">
      <h2>Places you sell</h2>
      <${Group}>
        ${app.channels.map((c) => html`<button type="button" class="row row-link" key=${c.id} onClick=${() => openPlace(c.id)}><span>${c.name}</span><small>${feeText(c)}</small><${Icon} name="right" size=${18} /></button>`)}
        <button type="button" class="row row-button" onClick=${() => openPlace()}><${Icon} name="plus" size=${18} stroke=${2} /> Add a place</button>
      <//>
    </section>

    <section class="set">
      <h2>Products</h2>
      <${Group} footer="New products are added by themselves when you log an order.">
        ${shown.map((p) => html`<button type="button" class="row row-link" key=${p.id} onClick=${() => openProduct(p.id)}><${Tile} product=${p} size="s" /><span>${p.name}</span><small>${p.packs > 1 ? `${p.packs} packs` : ''}</small><${Icon} name="right" size=${18} /></button>`)}
        ${app.products.length > shown.length && html`<button type="button" class="row row-button" onClick=${() => setAll(true)}>Show all ${app.products.length}</button>`}
        <button type="button" class="row row-button" onClick=${() => openProduct()}><${Icon} name="plus" size=${18} stroke=${2} /> Add a product</button>
      <//>
    </section>

    ${mouse &&
    html`<section class="set">
      <h2>Shortcuts</h2>
      <div class="group pad-lines">
        <${Line} label="New sale" value=${html`<kbd>S</kbd>`} />
        <${Line} label="New order" value=${html`<kbd>N</kbd>`} />
        <${Line} label="Search" value=${html`<kbd>/</kbd>`} />
        <${Line} label="Save what you\u2019re adding" value=${html`<kbd>${/Mac|iP/.test(navigator.platform) ? '\u2318' : 'Ctrl'}</kbd> <kbd>Enter</kbd>`} />
        <${Line} label="Add a receipt or screenshot" value="Paste or drop it anywhere" />
      </div>
    </section>`}

    <section class="set">
      <h2>This device</h2>
      <${Group}>
        ${app.demo
          ? html`<button type="button" class="row row-link" onClick=${leaveExample}><${Icon} name="eye" size=${20} /><span>Leave the example data</span></button>`
          : html`<button type="button" class="row row-link" onClick=${tryExample}><${Icon} name="eye" size=${20} /><span>Look around with example data</span><small>Your data stays safe</small></button>
              <button type="button" class="row row-link danger" onClick=${() => confirmSheet({ title: 'Erase this device', text: settings.sync ? 'Everything in Packs is removed from this device. Your data on GitHub stays, so you can connect again later.' : 'Every order, sale and receipt in Packs is deleted from this device. You have no sync on, so this can\u2019t be undone unless you saved a backup file.', yes: 'Erase everything', onYes: async () => { disconnect(); await eraseDevice(); toast('This device is empty now'); go('/'); } })}><${Icon} name="trash" size=${20} /><span>Erase everything on this device</span></button>`}
      <//>
      <p class="set-note small">Packs is a personal tool. It isn\u2019t made or approved by The Pok\u00e9mon Company, Nintendo, eBay or Meta.</p>
    </section>
  </div>`;
}
