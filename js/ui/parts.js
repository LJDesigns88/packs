// The small pieces every screen is built from.

import { html, useEffect, useId, useRef, useState } from '../../lib/preact.js';
import { monogram } from '../core/catalog.js';
import { money, number, parseMoney, signedMoney } from '../core/format.js';
import { PATHS } from './icon-paths.js';

export const cx = (...names) => names.filter(Boolean).join(' ');

export const Icon = ({ name, size = 20, stroke = 1.75 }) => html`<svg
  class="icon"
  width=${size}
  height=${size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width=${stroke}
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
  dangerouslySetInnerHTML=${{ __html: PATHS[name] || '' }}
/>`;

/** The logo: a sealed booster pack. */
export const Mark = ({ size = 28 }) => html`<svg class="mark" width=${size} height=${size} viewBox="0 0 28 28" aria-hidden="true">
  <path fill="currentColor" d="M6.5 3.75L7.75 2.5L9 3.75L10.25 2.5L11.5 3.75L12.75 2.5L14 3.75L15.25 2.5L16.5 3.75L17.75 2.5L19 3.75L20.25 2.5L21.5 3.75V24.25L20.25 25.5L19 24.25L17.75 25.5L16.5 24.25L15.25 25.5L14 24.25L12.75 25.5L11.5 24.25L10.25 25.5L9 24.25L7.75 25.5L6.5 24.25Z" />
  <path fill="none" stroke="#000" stroke-width="1" d="M8.1 6.6h11.8M8.1 21.4h11.8" />
  <path fill="#000" d="M14 9l1.5 3.5L19 14l-3.5 1.5L14 19l-1.5-3.5L9 14l3.5-1.5z" />
</svg>`;

export function Button({ kind = 'gray', icon, children, class: extra, busy, size, ...rest }) {
  return html`<button type="button" class=${cx('btn', `btn-${kind}`, size && `btn-${size}`, extra)} aria-busy=${busy || undefined} disabled=${busy || rest.disabled} ...${rest}>
    ${icon && html`<${Icon} name=${icon} size=${18} stroke=${2} />`}${children}
  </button>`;
}

export const IconButton = ({ icon, label, size = 20, class: extra, ...rest }) => html`<button type="button" class=${cx('icon-btn', extra)} aria-label=${label} title=${label} ...${rest}>
  <${Icon} name=${icon} size=${size} stroke=${2} />
</button>`;

/** A short set of choices where one is always on. */
export function Segmented({ options, value, onChange, label, class: extra }) {
  const name = useId();
  return html`<div class=${cx('segmented', extra)} role="radiogroup" aria-label=${label}>
    ${options.map(
      (o) => html`<label key=${o.id} class=${o.id === value ? 'on' : ''}>
        <input type="radio" name=${name} checked=${o.id === value} onChange=${() => onChange(o.id)} />
        <span>${o.label}</span>
      </label>`,
    )}
  </div>`;
}

/** Larger choices that wrap onto more lines. */
export function Chips({ options, value, onChange, label }) {
  const name = useId();
  return html`<div class="chips" role="radiogroup" aria-label=${label}>
    ${options.map(
      (o) => html`<label key=${o.id} class=${o.id === value ? 'chip on' : 'chip'}>
        <input type="radio" name=${name} checked=${o.id === value} onChange=${() => onChange(o.id)} />
        ${o.product && html`<${Tile} product=${o.product} size="s" />`}
        <span>${o.label}${o.sub && html`<small>${o.sub}</small>`}</span>
      </label>`,
    )}
  </div>`;
}

export const Group = ({ title, action, footer, children, class: extra }) => html`<section class=${cx('group-wrap', extra)}>
  ${(title || action) && html`<div class="group-head"><h3>${title}</h3>${action}</div>`}
  <div class="group">${children}</div>
  ${footer && html`<p class="group-foot">${footer}</p>`}
</section>`;

/** One line of a form: the name on the left, the control on the right. */
export function Row({ label, hint, error, children, stack }) {
  const id = useId();
  const control = typeof children === 'function' ? children(id) : children;
  return html`<div class=${cx('row', stack && 'row-stack', error && 'row-error')}>
    <label for=${id}>${label}${hint && html`${' '}<small>${hint}</small>`}</label>
    <div class="row-control">${control}</div>
    ${error && html`<p class="row-message" role="alert">${error}</p>`}
  </div>`;
}

export const TextRow = ({ label, hint, value, onChange, ...rest }) => html`<${Row} label=${label} hint=${hint}>
  ${(id) => html`<input id=${id} type="text" value=${value ?? ''} onInput=${(e) => onChange(e.target.value)} autocomplete="off" ...${rest} />`}
<//>`;

export const DateRow = ({ label, hint, error, value, onChange, ...rest }) => html`<${Row} label=${label} hint=${hint} error=${error}>
  ${(id) => html`<input id=${id} type="date" value=${value || ''} onInput=${(e) => onChange(e.target.value)} ...${rest} />`}
<//>`;

export const SelectRow = ({ label, hint, value, onChange, options }) => html`<${Row} label=${label} hint=${hint}>
  ${(id) => html`<span class="select"><select id=${id} value=${value} onChange=${(e) => onChange(e.target.value)}>
      ${options.map((o) => html`<option key=${o.id} value=${o.id} selected=${o.id === value}>${o.label}</option>`)}
    </select><${Icon} name="updown" size=${15} stroke=${2} /></span>`}
<//>`;

export const ToggleRow = ({ label, hint, value, onChange }) => html`<${Row} label=${label} hint=${hint}>
  ${(id) => html`<input id=${id} class="switch" type="checkbox" role="switch" checked=${!!value} onChange=${(e) => onChange(e.target.checked)} />`}
<//>`;

/** Selects what is in a number field, so typing replaces it. Not when you are in the next field already: that would take you back. */
const selectAll = ({ target }) => setTimeout(() => document.activeElement === target && target.select());

/** Accepts "48", "$48" or "1,048.50". Shows two decimals once you leave the field. */
export function MoneyInput({ value, onChange, class: extra, ...rest }) {
  const [typing, setTyping] = useState(null);
  const shown = typing ?? (value === null || value === undefined ? '' : number(value) === '0' && !value ? '0.00' : value.toFixed(2));
  return html`<span class=${cx('money-input', extra)}>
    <span aria-hidden="true" class=${shown ? '' : 'faint'}>$</span>
    <input
      type="text"
      inputmode="decimal"
      autocomplete="off"
      placeholder="0.00"
      value=${shown}
      onFocus=${selectAll}
      onInput=${(e) => {
        setTyping(e.target.value);
        onChange(parseMoney(e.target.value));
      }}
      onBlur=${() => setTyping(null)}
      ...${rest}
    />
  </span>`;
}

export const MoneyRow = ({ label, hint, error, value, onChange, ...rest }) => html`<${Row} label=${label} hint=${hint} error=${error}>
  ${(id) => html`<${MoneyInput} id=${id} value=${value} onChange=${onChange} ...${rest} />`}
<//>`;

export function NumberInput({ value, onChange, ...rest }) {
  const [typing, setTyping] = useState(null);
  return html`<input
    type="text"
    inputmode="decimal"
    autocomplete="off"
    value=${typing ?? value ?? ''}
    onFocus=${selectAll}
    onInput=${(e) => {
      const clean = e.target.value.replace(/[^\d.]/g, '');
      setTyping(clean);
      onChange(clean === '' ? null : Number(clean));
    }}
    onBlur=${() => setTyping(null)}
    ...${rest}
  />`;
}

export const Stepper = ({ value, onChange, min = 0, max = 99999, label = 'Quantity', id }) => html`<span class="stepper">
  <button type="button" aria-label=${`Less: ${label}`} disabled=${(value || 0) <= min} onClick=${() => onChange(Math.max(min, (value || 0) - 1))}>
    <${Icon} name="minus" size=${16} stroke=${2.25} />
  </button>
  <${NumberInput} id=${id} aria-label=${label} value=${value} onChange=${(n) => onChange(n === null ? null : Math.min(max, Math.round(n)))} />
  <button type="button" aria-label=${`More: ${label}`} disabled=${(value || 0) >= max} onClick=${() => onChange(Math.min(max, (value || 0) + 1))}>
    <${Icon} name="plus" size=${16} stroke=${2.25} />
  </button>
</span>`;

export const Tile = ({ product, size }) => html`<span class=${cx('tile', size && `tile-${size}`)} aria-hidden="true">${monogram(product)}</span>`;

export const Profit = ({ value, plain }) =>
  value === null || value === undefined
    ? html`<span class="faint">No cost yet</span>`
    : html`<span class=${value < -0.004 ? 'loss' : value > 0.004 ? 'gain' : ''}>${plain ? money(value) : signedMoney(value)}</span>`;

export const Stat = ({ label, value, tone, sub, onClick }) => {
  const inside = html`<span class="stat-label">${label}</span><span class=${cx('stat-value', tone)} style=${`--letters:${value.length}`}>${value}</span>${sub && html`<span class="stat-sub">${sub}</span>`}`;
  return onClick
    ? html`<button type="button" class="stat stat-link" onClick=${onClick}>${inside}</button>`
    : html`<div class="stat">${inside}</div>`;
};

export const Empty = ({ icon, title, children, action }) => html`<div class="empty">
  ${icon && html`<${Icon} name=${icon} size=${34} stroke=${1.4} />`}
  <h2>${title}</h2>
  ${children && html`<p>${children}</p>`}
  ${action}
</div>`;

export const Status = ({ tone, children }) => html`<span class=${cx('status', tone && `status-${tone}`)}>${children}</span>`;

export const Meter = ({ value, label }) => html`<div class="meter" role="img" aria-label=${label}><i style=${`width:${Math.max(0, Math.min(1, value || 0)) * 100}%`}></i></div>`;

/** A line of a breakdown, like the bottom of a receipt. */
export const Line = ({ label, value, strong, sub, tone }) => html`<div class=${cx('line', strong && 'line-strong')}>
  <span>${label}${sub && html`<small>${sub}</small>`}</span><span class=${tone || ''}>${value}</span>
</div>`;

export function SearchField({ value, onChange, placeholder }) {
  const ref = useRef();
  return html`<div class="search">
    <${Icon} name="search" size=${16} stroke=${2} />
    <input ref=${ref} type="search" data-search enterkeyhint="search" autocomplete="off" aria-label=${placeholder} placeholder=${placeholder} value=${value} onInput=${(e) => onChange(e.target.value)} />
    ${value &&
    html`<button type="button" aria-label="Clear search" onClick=${() => {
      onChange('');
      ref.current?.focus();
    }}><${Icon} name="close" size=${14} stroke=${2.5} /></button>`}
  </div>`;
}

export function useMedia(query) {
  const [on, setOn] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const f = () => setOn(m.matches);
    f();
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, [query]);
  return on;
}
export const useWide = () => useMedia('(min-width: 900px)');

/** Downloads something the site made. */
export function download(name, content, type = 'text/plain') {
  const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
