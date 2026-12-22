// Sheets slide up from the bottom on a phone and open in the middle on a computer.
// They are real <dialog> elements, so focus, Escape and Android's back button work by themselves.

import { createContext, html, useContext, useEffect, useLayoutEffect, useRef, useState } from '../../lib/preact.js';
import { Button, IconButton, cx } from './parts.js';

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const narrow = () => matchMedia('(max-width: 899px)').matches;

/** A spring you can grab at any moment. damping 1 = no bounce. */
function spring({ from, to, velocity = 0, damping = 1, response = 0.34, onUpdate, onRest }) {
  const w = (2 * Math.PI) / response;
  let x = from - to;
  let v = velocity;
  let last = performance.now();
  let frame = requestAnimationFrame(function step(now) {
    let left = Math.min(0.064, (now - last) / 1000);
    last = now;
    while (left > 0) {
      const dt = Math.min(0.004, left);
      v += (-w * w * x - 2 * damping * w * v) * dt;
      x += v * dt;
      left -= dt;
    }
    if (Math.abs(x) < 0.4 && Math.abs(v) < 12) {
      onUpdate(to);
      onRest?.();
      return;
    }
    onUpdate(x + to);
    frame = requestAnimationFrame(step);
  });
  return () => cancelAnimationFrame(frame);
}

const coast = (velocity) => ((velocity / 1000) * 0.99) / (1 - 0.99);
const soften = (over, size) => (over * size * 0.55) / (size + 0.55 * Math.abs(over));

/** Links a sheet to its place in the list of open sheets. */
const Slot = createContext(null);

/** hold(promise): the main button of this sheet waits until that is done. */
export const useHold = () => {
  const slot = useContext(Slot);
  return (promise) => (slot.hold = promise);
};

/**
 * dirty: ask before throwing away what was typed.
 * footer: stays visible at the bottom, for the main button.
 */
export function Sheet({ title, dirty, footer, size, children, cancel = 'Cancel', onSubmit }) {
  const ref = useRef();
  const slot = useContext(Slot);
  const pos = useRef({ y: 0, stop: null });
  const [asking, setAsking] = useState(false);
  const state = useRef({});
  state.current = { dirty, onSubmit };

  const place = (y) => {
    pos.current.y = y;
    const el = ref.current;
    if (!el) return;
    el.style.transform = y ? `translate3d(0, ${y}px, 0)` : '';
    el.style.setProperty('--shown', String(1 - Math.min(1, Math.max(0, y / (el.offsetHeight || 1)))));
  };

  const leave = (velocity = 0) => {
    const el = ref.current;
    if (!el || pos.current.leaving) return;
    pos.current.leaving = true;
    pos.current.stop?.();
    el.inert = true;
    const done = () => {
      el.close();
      slot.remove();
    };
    if (calm() || !narrow()) {
      el.classList.add('leaving');
      setTimeout(done, calm() ? 0 : 130);
      return;
    }
    pos.current.stop = spring({ from: pos.current.y, to: el.offsetHeight + 40, velocity, onUpdate: place, onRest: done, response: 0.3 });
  };

  slot.leave = leave;
  const close = () => (state.current.dirty ? setAsking(true) : leave());
  const submit = async () => {
    await slot.hold;
    if (!pos.current.leaving) state.current.onSubmit?.();
  };

  useLayoutEffect(() => {
    const el = ref.current;
    el.showModal();
    if (narrow() && !calm()) {
      place(el.offsetHeight);
      pos.current.stop = spring({ from: el.offsetHeight, to: 0, onUpdate: place, response: 0.36 });
    }
    // Keep the bottom of the sheet above the on-screen keyboard.
    const view = window.visualViewport;
    const fit = () => {
      const hidden = view ? Math.max(0, window.innerHeight - view.height - view.offsetTop) : 0;
      el.style.setProperty('--keyboard', `${hidden > 60 ? hidden : 0}px`);
    };
    fit();
    view?.addEventListener('resize', fit);
    view?.addEventListener('scroll', fit);
    return () => {
      pos.current.stop?.();
      view?.removeEventListener('resize', fit);
      view?.removeEventListener('scroll', fit);
    };
  }, []);

  const grab = (e) => {
    if (!narrow() || e.target.closest('button, input, select, a')) return;
    const el = ref.current;
    pos.current.stop?.();
    const start = e.clientY - pos.current.y;
    const trail = [{ y: e.clientY, t: e.timeStamp }];
    e.currentTarget.setPointerCapture(e.pointerId);
    const move = (m) => {
      const y = m.clientY - start;
      trail.push({ y: m.clientY, t: m.timeStamp });
      if (trail.length > 6) trail.shift();
      place(y < 0 ? soften(y, el.offsetHeight) : y);
    };
    const target = e.currentTarget;
    const up = () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
      target.removeEventListener('pointercancel', up);
      const a = trail[0];
      const b = trail[trail.length - 1];
      const velocity = b.t > a.t ? ((b.y - a.y) / (b.t - a.t)) * 1000 : 0;
      const landing = pos.current.y + coast(velocity);
      if (landing > el.offsetHeight * 0.45 && velocity > -50 && !state.current.dirty) return leave(velocity);
      pos.current.stop = spring({ from: pos.current.y, to: 0, velocity, damping: velocity ? 0.86 : 1, response: 0.32, onUpdate: place });
      if (landing > el.offsetHeight * 0.45 && state.current.dirty) setAsking(true);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
    target.addEventListener('pointercancel', up);
  };

  return html`<dialog
    ref=${ref}
    class=${cx('sheet', size && `sheet-${size}`)}
    aria-labelledby="sheet-title"
    onCancel=${(e) => {
      if (e.target !== ref.current) return;
      e.preventDefault();
      close();
    }}
    onMouseDown=${(e) => {
      if (e.target === ref.current) pos.current.outside = true;
    }}
    onClick=${(e) => {
      if (e.target === ref.current && pos.current.outside) close();
      pos.current.outside = false;
    }}
    onKeyDown=${(e) => {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        submit();
      }
    }}
  >
    <form
      class="sheet-body"
      novalidate
      onSubmit=${(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <header class="sheet-head" onPointerDown=${grab}>
        <i class="grabber"></i>
        <${Button} kind="plain" onClick=${close}>${cancel}<//>
        <h2 id="sheet-title">${title}</h2>
        <span class="sheet-spacer"></span>
      </header>
      <div class="sheet-scroll">${children}</div>
      ${footer && html`<footer class="sheet-foot">${footer}</footer>`}
    </form>
    ${asking &&
    html`<div class="ask" role="alertdialog" aria-label="Discard changes?">
      <div>
        <h3>Discard what you typed?</h3>
        <${Button} kind="red" size="l" onClick=${() => leave()}>Discard<//>
        <${Button} size="l" autofocus onClick=${() => setAsking(false)}>Keep editing<//>
      </div>
    </div>`}
  </dialog>`;
}

/* ---------- one place that keeps track of open sheets ---------- */

let show = () => {};
let stack = [];
function setStack(next) {
  stack = next;
  document.documentElement.classList.toggle('has-sheet', stack.length > 0);
  show(stack);
}

/** make(close) returns a Sheet. close() slides it away. */
export const openSheet = (make) => {
  const slot = {
    id: Math.random(),
    make: () => make(slot.close),
    leave: null,
    close: () => (slot.leave ? slot.leave() : slot.remove()),
    remove: () => setStack(stack.filter((s) => s !== slot)),
  };
  setStack([...stack, slot]);
};
export const sheetIsOpen = () => stack.length > 0;

export function Sheets() {
  const [list, setList] = useState(stack);
  useEffect(() => {
    show = setList;
    setList(stack); // something may have opened while the page was starting
    return () => (show = () => {});
  }, []);
  return list.map((slot) => html`<${Slot.Provider} key=${slot.id} value=${slot}>${slot.make()}<//>`);
}

/** A yes/no question for things that can't be undone. */
export function confirmSheet({ title, text, yes, kind = 'red', onYes }) {
  openSheet(
    (close) => html`<${Sheet} title=${title} size="s" onSubmit=${() => { close(); onYes(); }}
      footer=${html`<${Button} kind=${kind} size="l" type="submit">${yes}<//>`}>
      <p class="sheet-text">${text}</p>
    <//>`,
  );
}

/* ---------- short messages ---------- */

let say = () => {};
/** toast('Sale saved', { action: 'Undo', onAction }) */
export const toast = (text, options = {}) => say({ text, id: Math.random(), ...options });

export function Toasts() {
  const [item, setItem] = useState(null);
  const box = useRef();
  useEffect(() => {
    say = setItem;
    return () => (say = () => {});
  }, []);
  useEffect(() => {
    const el = box.current;
    if (el.showPopover) {
      // Hiding and showing it again puts it above any sheet that opened since.
      if (el.matches(':popover-open')) el.hidePopover();
      if (item) el.showPopover();
    }
    if (!item) return undefined;
    const t = setTimeout(() => setItem(null), item.action ? 7000 : 3200);
    return () => clearTimeout(t);
  }, [item]);
  return html`<div ref=${box} popover="manual" class=${cx('toasts', item && 'has-toast')} role="status" aria-live="polite">
    ${item &&
    html`<div class="toast" key=${item.id}>
      <span>${item.text}</span>
      ${item.action &&
      html`<button type="button" onClick=${() => {
        item.onAction();
        setItem(null);
      }}>${item.action}</button>`}
      <${IconButton} icon="close" size=${15} label="Close message" onClick=${() => setItem(null)} />
    </div>`}
  </div>`;
}
