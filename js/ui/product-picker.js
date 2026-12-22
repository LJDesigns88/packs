// A search box for products: your own first, then every known set and box type.

import { html, useId, useRef, useState } from '../../lib/preact.js';
import { makeProduct, matchProduct, normalize, suggest, typeOf } from '../core/catalog.js';
import { stockText } from '../core/catalog.js';
import { snapshot } from '../store.js';
import { Icon, Tile, cx } from './parts.js';

export function ProductPicker({ value, onChange, label = 'Product', invalid, autofocus }) {
  const [text, setText] = useState(null); // what is being typed, or null
  const [at, setAt] = useState(0);
  const input = useRef();
  const id = useId();
  const { products, derived } = snapshot();
  const open = text !== null;
  const same = text === (value?.name || ''); // opened, but nothing typed yet
  const list = open ? suggest(same ? '' : text, products, 7) : [];
  const typed = same ? '' : (text || '').trim();
  const exact = list.some((p) => normalize(p.name) === normalize(typed));
  const fresh = typed.length > 1 && !exact ? makeProduct(typed) : null;
  const options = fresh && !list.some((p) => p.id === fresh.id) ? [...list, { ...fresh, isFresh: true }] : list;

  const choose = (p) => {
    const { own: _own, isFresh: _fresh, ...product } = p;
    onChange(product);
    setText(null);
    setAt(0);
  };
  const show = () => {
    setText(value?.name || '');
    setAt(-1);
  };
  const leave = () => {
    if (!open) return;
    // Typed something and moved on: use the closest match, or make a new product from it.
    if (typed && normalize(typed) !== normalize(value?.name)) choose(matchProduct(typed, products) || options[0] || makeProduct(typed));
    setText(null);
  };

  return html`<div class=${cx('picker', invalid && 'invalid', open && 'open')}>
    <${Tile} product=${value || { name: '' }} size="s" />
    <input
      ref=${input}
      type="text"
      role="combobox"
      aria-label=${label}
      aria-expanded=${open && options.length > 0}
      aria-controls=${id}
      aria-autocomplete="list"
      aria-activedescendant=${open && options[at] ? `${id}-${at}` : undefined}
      aria-invalid=${invalid || undefined}
      autocomplete="off"
      autocorrect="off"
      spellcheck="false"
      enterkeyhint="done"
      autofocus=${autofocus}
      placeholder="Search for a product"
      value=${text ?? value?.name ?? ''}
      onClick=${(e) => {
        if (open) return;
        show();
        e.target.select();
      }}
      onInput=${(e) => {
        setText(e.target.value);
        setAt(0);
      }}
      onBlur=${leave}
      onKeyDown=${(e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const down = e.key === 'ArrowDown';
          if (!open) show();
          else if (options.length) setAt(at < 0 ? (down ? 0 : options.length - 1) : (at + (down ? 1 : -1) + options.length) % options.length);
        } else if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) {
          e.preventDefault();
          if (options[at]) choose(options[at]);
          input.current.blur();
        } else if (e.key === 'Escape' && open) {
          e.preventDefault();
          e.stopPropagation();
          setText(null);
          input.current.blur();
        }
      }}
    />
    ${open &&
    options.length > 0 &&
    html`<ul class="picker-list" id=${id} role="listbox">
      ${options.map((p, i) => {
        const stock = derived.products[p.id];
        const known = products.some((x) => x.id === p.id);
        return html`<li key=${p.id} id=${`${id}-${i}`} role="option" aria-selected=${i === at} class=${i === at ? 'on' : ''}
          onPointerDown=${(e) => e.preventDefault()}
          onPointerMove=${() => i !== at && setAt(i)}
          onClick=${() => {
            choose(p);
            input.current.blur();
          }}>
          <${Tile} product=${p} size="s" />
          <span>${p.name}<small>${p.isFresh ? 'Add as a new product' : known && stock?.onHand ? `${stockText(stock.onHand, p)} in stock` : p.packs > 1 ? `${p.packs} packs per ${typeOf(p).one}` : ''}</small></span>
          ${p.isFresh && html`<${Icon} name="plus" size=${16} stroke=${2} />`}
        </li>`;
      })}
    </ul>`}
  </div>`;
}
