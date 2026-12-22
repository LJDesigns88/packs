// Naming a product and how many packs are inside.

import { html, useState } from '../../lib/preact.js';
import { SETS, TYPES, describe, slug } from '../core/catalog.js';
import { commit, snapshot } from '../store.js';
import { Button, Group, Row, SelectRow, Stepper, TextRow } from '../ui/parts.js';
import { Sheet, confirmSheet, openSheet, toast } from '../ui/sheet.js';

export const openProduct = (id) => openSheet((close) => html`<${ProductForm} id=${id} onClose=${close} />`);

function ProductForm({ id, onClose }) {
  const { state, derived } = snapshot();
  const [first] = useState(() => state.products[id] || { id: '', name: '', set: '', type: '', packs: 1, aliases: [] });
  const [draft, setDraft] = useState(first);
  const [typed, setTyped] = useState(!!id); // stop guessing the type once it was picked by hand
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const rename = (name) => {
    const { set: found, type, packs } = describe(name);
    set({ name, ...(typed ? {} : { set: found, type, packs }) });
  };
  const info = derived.products[id];
  const used = info && (info.boughtPacks > 0 || info.soldPacks > 0);
  const save = () => {
    const name = draft.name.trim();
    if (!name) return;
    let key = id || `p-${slug(name) || Date.now().toString(36)}`;
    if (!id && state.products[key] && !state.products[key].deleted) key += `-${Date.now().toString(36)}`;
    const undo = commit([['products', { ...draft, id: key, name, packs: Math.max(1, draft.packs || 1) }]]);
    onClose();
    toast('Product saved', { action: 'Undo', onAction: undo });
  };
  return html`<${Sheet} title=${id ? 'Edit product' : 'New product'} onSubmit=${save} dirty=${JSON.stringify(first) !== JSON.stringify(draft)}
    footer=${html`<span></span><${Button} kind="blue" size="l" type="submit" disabled=${!draft.name.trim()}>Save<//>`}>
    <${Group} footer="Packs inside is used to work out the cost of a single pack when you open one up or fill the vending machine.">
      <${TextRow} label="Name" placeholder="151 Booster Bundle" autocapitalize="words" value=${draft.name} onChange=${rename} />
      <${SelectRow} label="Set" value=${draft.set || ''} onChange=${(value) => {
        setTyped(true);
        set({ set: value });
      }}
        options=${[{ id: '', label: 'Other' }, ...SETS.map((s) => ({ id: s.name, label: s.name })), ...(draft.set && !SETS.some((s) => s.name === draft.set) ? [{ id: draft.set, label: draft.set }] : [])]} />
      <${SelectRow} label="Type" value=${draft.type || ''} onChange=${(type) => {
        setTyped(true);
        set({ type, packs: TYPES.find((t) => t.id === type)?.packs || draft.packs });
      }}
        options=${[{ id: '', label: 'Other' }, ...TYPES.map((t) => ({ id: t.id, label: t.name }))]} />
      <${Row} label="Packs inside">${(rid) => html`<${Stepper} id=${rid} label="Packs inside" min=${1} value=${draft.packs} onChange=${(packs) => {
        setTyped(true);
        set({ packs });
      }} />`}<//>
    <//>
    ${!id
      ? ''
      : used
      ? html`<p class="group-foot">This product has orders or sales, so it can\u2019t be deleted.</p>`
      : html`<div class="button-row center"><${Button} kind="red" onClick=${() => confirmSheet({
          title: 'Delete product', text: `Delete ${first.name}? It has no orders or sales.`, yes: 'Delete',
          onYes: () => {
            const undo = commit([['products', { id, deleted: true }]]);
            onClose();
            toast('Product deleted', { action: 'Undo', onAction: undo });
          },
        })}>Delete product<//></div>`}
  <//>`;
}
