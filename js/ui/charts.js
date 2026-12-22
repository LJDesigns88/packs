// Quiet charts drawn as SVG. Each one can be read by mouse, touch, keyboard, or as a table.

import { html, useEffect, useRef, useState } from '../../lib/preact.js';
import { compactMoney, money, percent } from '../core/format.js';
import { Button, cx } from './parts.js';

export function useSize() {
  const ref = useRef();
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const watch = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    watch.observe(el);
    setWidth(Math.round(el.clientWidth));
    return () => watch.disconnect();
  }, []);
  return [ref, width];
}

/** Clean axis steps: 0, 200, 400... */
function scale(min, max, count = 4) {
  const low = Math.min(0, min);
  const high = Math.max(max, low + 1);
  const rough = (high - low) / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough);
  const from = Math.floor(low / step) * step;
  const to = Math.ceil(high / step - 1e-9) * step;
  const ticks = [];
  for (let v = from; v <= to + step / 2; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return { from, to, ticks };
}

/** Moves the highlighted point with the mouse, a finger or the arrow keys. */
function useScrub(count, onPick) {
  const [at, setAt] = useState(null);
  const pick = (i) => {
    const next = i === null ? null : Math.max(0, Math.min(count - 1, i));
    setAt(next);
    onPick?.(next);
  };
  const fromX = (e, positions) => {
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left;
    let best = 0;
    positions.forEach((p, i) => {
      if (Math.abs(p - x) < Math.abs(positions[best] - x)) best = i;
    });
    return best;
  };
  const handlers = (positions) => ({
    onPointerMove: (e) => pick(fromX(e, positions)),
    onPointerDown: (e) => pick(fromX(e, positions)),
    onPointerLeave: () => pick(null),
    onPointerCancel: () => pick(null),
    onBlur: () => pick(null),
    onKeyDown: (e) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (step) {
        e.preventDefault();
        pick(at === null ? (step > 0 ? 0 : count - 1) : at + step);
      } else if (e.key === 'Home') pick(0);
      else if (e.key === 'End') pick(count - 1);
      else if (e.key === 'Escape' && at !== null) {
        e.stopPropagation();
        pick(null);
      }
    },
  });
  return [at !== null && at < count ? at : null, handlers];
}

const Tip = ({ x, width, title, rows }) => {
  const right = x > width / 2;
  return html`<div class=${cx('tip', right && 'tip-left')} style=${`left:${x}px`}>
    <strong>${title}</strong>
    ${rows.map(
      (r) => html`<div key=${r.name}>
        ${r.color && html`<i style=${`background:${r.color}`}></i>`}<b>${r.value}</b><span>${r.name}</span>
      </div>`,
    )}
  </div>`;
};

export const Legend = ({ items }) => html`<div class="legend">
  ${items.map((i) => html`<span key=${i.name}><i style=${`background:${i.color}`}></i>${i.name}</span>`)}
</div>`;

const labelEvery = (count, width, each = 46) => Math.max(1, Math.ceil(count / Math.max(1, Math.floor(width / each))));

/** points: [{ label, value }]. `bare` hides the axes, for the big line on Overview. */
export function LineChart({ points, height = 220, format = money, name = 'Amount', color = 'var(--c-blue)', bare, onPick, summary, extra }) {
  const [ref, width] = useSize();
  const left = bare ? 0 : 52;
  const bottom = bare ? 28 : 26;
  const top = 12;
  const values = points.flatMap((p) => [p.value, ...(extra ? [p[extra.key]] : [])]).filter((v) => v !== null && v !== undefined);
  let { from, to, ticks } = scale(Math.min(...values, 0), Math.max(...values, 0));
  if (bare) {
    const low = Math.min(...values);
    const high = Math.max(...values);
    const pad = (high - low || 1) * 0.08;
    [from, to] = [low - pad, high + pad];
    if (low === high) [from, to] = [low - 1, high + 1];
  }
  const w = Math.max(10, width - left - 6);
  const h = height - top - bottom;
  const x = (i) => left + (points.length === 1 ? w / 2 : (i / (points.length - 1)) * w);
  const y = (v) => top + h - ((v - from) / (to - from)) * h;
  const xs = points.map((_, i) => x(i));
  const [at, handlers] = useScrub(points.length, onPick);
  const path = (key) => {
    let d = '';
    points.forEach((p, i) => {
      if (p[key] === null || p[key] === undefined) return;
      d += `${d ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p[key]).toFixed(1)}`;
    });
    return d;
  };
  const line = path('value');
  const floor = y(Math.max(from, Math.min(0, to)));
  const last = points.length - 1;
  const spot = at ?? last;
  const every = labelEvery(points.length, w, 58);

  return html`<div class="chart" ref=${ref} style=${`height:${height}px`}>
    ${width > 0 &&
    points.length > 0 &&
    html`<svg width=${width} height=${height} role="img" tabindex="0" aria-label=${summary} ...${handlers(xs)}>
        ${!bare &&
        ticks.map(
          (t) => html`<g key=${t}><line class=${t === 0 ? 'axis' : 'grid'} x1=${left} x2=${width} y1=${y(t)} y2=${y(t)} /><text class="tick" x=${left - 10} y=${y(t) + 4} text-anchor="end">${format === money ? compactMoney(t) : format(t)}</text></g>`,
        )}
        ${!bare &&
        points.map((p, i) => (last - i) % every === 0 && html`<text key=${i} class="tick" x=${x(i)} y=${height - 6} text-anchor=${i === last && points.length > 1 ? 'end' : 'middle'}>${p.label}</text>`)}
        <path d=${`${line}L${xs[last].toFixed(1)} ${floor}L${xs[0].toFixed(1)} ${floor}Z`} fill=${color} opacity=".1" />
        ${extra && html`<path d=${path(extra.key)} fill="none" stroke=${extra.color} stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />`}
        <path d=${line} fill="none" stroke=${color} stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
        ${bare &&
        points.length > 1 &&
        html`<text class="tick" x="0" y=${height - 4}>${points[0].label}</text><text class="tick" x=${width} y=${height - 4} text-anchor="end">${points[last].label}</text>`}
        ${at !== null && html`<line class="cursor" x1=${xs[at]} x2=${xs[at]} y1=${top} y2=${top + h} />`}
        ${points[spot].value !== null && html`<circle cx=${xs[spot]} cy=${y(points[spot].value)} r="4.5" fill=${color} class="dot" />`}
      </svg>
      ${at !== null &&
      !bare &&
      html`<${Tip}
        x=${xs[at]}
        width=${width}
        title=${points[at].long || points[at].label}
        rows=${[
          { name, value: points[at].value === null ? 'None' : format(points[at].value), color },
          ...(extra ? [{ name: extra.name, value: points[at][extra.key] === null ? 'None' : format(points[at][extra.key]), color: extra.color }] : []),
        ]}
      />`}`}
  </div>`;
}

const cap = (x, y0, y1, w) => {
  // Rounded at the far end, square where it meets the baseline.
  const up = y1 < y0;
  const r = Math.min(4, w / 2, Math.abs(y1 - y0));
  const s = up ? 1 : -1;
  return `M${x} ${y0}V${y1 + r * s}Q${x} ${y1} ${x + r} ${y1}H${x + w - r}Q${x + w} ${y1} ${x + w} ${y1 + r * s}V${y0}Z`;
};

/** series: [{ key, name, color, negative }] on the same scale. */
export function ColumnChart({ data, series, height = 240, format = money, summary }) {
  const [ref, width] = useSize();
  const left = 52;
  const bottom = 26;
  const top = 12;
  const values = data.flatMap((d) => series.map((s) => d[s.key] || 0));
  const { from, to, ticks } = scale(Math.min(...values, 0), Math.max(...values, 0));
  const w = Math.max(10, width - left - 4);
  const h = height - top - bottom;
  const band = w / data.length;
  const bar = Math.max(2, Math.min(24, (band * 0.62 - (series.length - 1) * 2) / series.length));
  const group = bar * series.length + 2 * (series.length - 1);
  const y = (v) => top + h - ((v - from) / (to - from)) * h;
  const centers = data.map((_, i) => left + band * (i + 0.5));
  const [at, handlers] = useScrub(data.length);
  const every = labelEvery(data.length, w, data.length > 13 ? 54 : 34);

  return html`<div class="chart" ref=${ref} style=${`height:${height}px`}>
    ${width > 0 &&
    html`<svg width=${width} height=${height} role="img" tabindex="0" aria-label=${summary} ...${handlers(centers)}>
        ${ticks.map(
          (t) => html`<g key=${t}><line class="grid" x1=${left} x2=${width} y1=${y(t)} y2=${y(t)} /><text class="tick" x=${left - 10} y=${y(t) + 4} text-anchor="end">${format === money ? compactMoney(t) : format(t)}</text></g>`,
        )}
        ${at !== null && html`<rect class="band" x=${left + band * at} y=${top} width=${band} height=${h} rx="6" />`}
        ${data.map((d, i) =>
          series.map((s, j) => {
            const v = d[s.key] || 0;
            if (!v || Math.abs(y(v) - y(0)) < 0.5) return null;
            const x = centers[i] - group / 2 + j * (bar + 2);
            return html`<path key=${`${i}-${s.key}`} d=${cap(x, y(0), y(v), bar)} fill=${v < 0 && s.negative ? s.negative : s.color} opacity=${at === null || at === i ? 1 : 0.55} />`;
          }),
        )}
        <line class="axis" x1=${left} x2=${width} y1=${y(0)} y2=${y(0)} />
        ${data.map((d, i) => (data.length - 1 - i) % every === 0 && html`<text key=${i} class="tick" x=${centers[i]} y=${height - 6} text-anchor="middle">${d.label}</text>`)}
      </svg>
      ${at !== null &&
      html`<${Tip} x=${centers[at]} width=${width} title=${data[at].long || data[at].label}
        rows=${series.map((s) => ({ name: s.name, value: format(data[at][s.key] || 0), color: (data[at][s.key] || 0) < 0 && s.negative ? s.negative : s.color }))} />`}`}
  </div>`;
}

/** Horizontal bars with the name above and one number at the end. */
export function BarList({ rows, format = money, color = 'var(--c-blue)', empty = 'Nothing to show yet.' }) {
  if (!rows.length) return html`<p class="quiet">${empty}</p>`;
  const top = Math.max(...rows.map((r) => Math.abs(r.value)), 0.01);
  return html`<ul class="bars">
    ${rows.map(
      (r) => html`<li key=${r.key}>
        <div><span>${r.label}</span><b>${r.value === null ? '\u2013' : format(r.value)}</b></div>
        <div class="bar-track"><i style=${`width:${Math.max(r.value ? 0.6 : 0, (Math.abs(r.value) / top) * 100)}%;background:${r.value < 0 ? 'var(--c-red)' : color}`}></i></div>
        ${r.sub && html`<small>${r.sub}</small>`}
      </li>`,
    )}
  </ul>`;
}

/** Two bars per name on the same scale, blue and gray, each with its number at the end. */
export function PairBars({ rows, names, format = money }) {
  const top = Math.max(...rows.flatMap((r) => r.values.map(Math.abs)), 0.01);
  return html`<ul class="bars">
    ${rows.map(
      (r) => html`<li key=${r.key}>
        <div><span>${r.label}</span></div>
        ${r.values.map(
          (v, i) => html`<div class="pair" key=${i}>
            <div class="pair-track"><i style=${`width:${Math.max(0.6, (Math.abs(v) / top) * 100)}%;background:${v < 0 ? 'var(--c-red)' : i ? 'var(--c-gray)' : 'var(--c-blue)'}`}></i></div>
            <b><span class="hidden-text">${names[i]}: </span>${format(v)}</b>
          </div>`,
        )}
        ${r.sub && html`<small>${r.sub}</small>`}
      </li>`,
    )}
  </ul>`;
}

/** One whole split into parts: where every $100 of sales goes. */
export function SplitBar({ parts, total }) {
  const [ref, width] = useSize();
  const shown = parts.filter((p) => p.value > 0);
  return html`<div class="split" ref=${ref}>
    <div class="split-bar" role="img" aria-label=${shown.map((p) => `${p.name} ${percent(p.value / total)}`).join(', ')}>
      ${shown.map((p) => {
        const share = p.value / total;
        return html`<span key=${p.name} title=${`${p.name}: ${money(p.value)} (${percent(share)})`} style=${`flex:${share} 1 0;background:${p.color};color:${p.ink}`}>${share * width > 44 ? percent(share) : ''}</span>`;
      })}
    </div>
    <ul>
      ${parts.map((p) => html`<li key=${p.name}><i style=${`background:${p.color}`}></i><span>${p.name}</span><b>${money(p.value)}</b></li>`)}
    </ul>
  </div>`;
}

/** A card with a chart, and the same numbers as a table one tap away. */
export function ChartCard({ title, note, legend, table, children, wide }) {
  const [asTable, setAsTable] = useState(false);
  return html`<section class=${cx('card chart-card', wide && 'wide')}>
    <header>
      <div><h2>${title}</h2>${note && html`<p>${note}</p>`}</div>
      ${table && html`<${Button} kind="ghost" size="s" aria-pressed=${asTable} onClick=${() => setAsTable(!asTable)}>${asTable ? 'Chart' : 'Table'}<//>`}
    </header>
    ${legend && !asTable && html`<${Legend} items=${legend} />`}
    ${asTable
      ? html`<div class="table-scroll" tabindex="0" role="region" aria-label=${title}>
          <table class="table"><thead><tr>${table.head.map((c, i) => html`<th key=${i} class=${i ? 'num' : ''}>${c}</th>`)}</tr></thead>
          <tbody>${table.rows.map((r, i) => html`<tr key=${i}>${r.map((c, j) => html`<td key=${j} class=${j ? 'num' : ''}>${c}</td>`)}</tr>`)}</tbody></table>
        </div>`
      : children}
  </section>`;
}
