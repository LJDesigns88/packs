// Dates are plain 'YYYY-MM-DD' strings so a day never shifts with the time zone.

const DAY = 864e5;
const pad = (n) => String(n).padStart(2, '0');

export const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayISO = () => toISO(new Date());

const utc = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};

export const isISO = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '') && !Number.isNaN(utc(v));
export const addDays = (iso, n) => new Date(utc(iso) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / DAY);
export const monthKey = (iso) => iso.slice(0, 7);
export const weekday = (iso) => new Date(utc(iso)).getUTCDay();

export function addMonths(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return `${first.getUTCFullYear()}-${pad(first.getUTCMonth() + 1)}-${pad(Math.min(d, last))}`;
}

const formats = new Map();
function format(iso, options) {
  const key = JSON.stringify(options);
  if (!formats.has(key)) {
    formats.set(key, new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' }));
  }
  return formats.get(key).format(new Date(utc(iso)));
}

/** "Dec 14", or "Dec 14, 2025" when it is not this year. */
export function shortDate(iso, today = todayISO()) {
  if (!isISO(iso)) return '';
  const sameYear = iso.slice(0, 4) === today.slice(0, 4);
  return format(iso, { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
}

/** "Today", "Yesterday", "Tomorrow", or a short date. */
export function friendlyDate(iso, today = todayISO()) {
  if (!isISO(iso)) return '';
  const diff = daysBetween(today, iso);
  if (diff === 0) return 'Today';
  if (diff === -1) return 'Yesterday';
  if (diff === 1) return 'Tomorrow';
  return shortDate(iso, today);
}

export const longDate = (iso) =>
  isISO(iso) ? format(iso, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : '';
export const monthName = (iso) => format(`${iso.slice(0, 7)}-01`, { month: 'long', year: 'numeric' });
export const monthShort = (iso) => format(`${iso.slice(0, 7)}-01`, { month: 'short' });

const MINUS = '\u2212';
const moneyFormat = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const wholeFormat = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

const cents = (n) => Math.round((Number(n) || 0) * 100) / 100;

/** $1,234.50 (a real minus sign for negatives). */
export function money(n) {
  const v = cents(n);
  return (v < 0 ? MINUS : '') + moneyFormat.format(Math.abs(v));
}

/** +$98.40 or −$12.00 */
export function signedMoney(n) {
  const v = cents(n);
  if (v === 0) return moneyFormat.format(0);
  return (v < 0 ? MINUS : '+') + moneyFormat.format(Math.abs(v));
}

/** For chart axes and tight spots: $0, $450, $1.2K */
export function compactMoney(n) {
  const v = Math.abs(n);
  const sign = n < 0 ? MINUS : '';
  if (v >= 1e6) return `${sign}$${trim(v / 1e6)}M`;
  if (v >= 1e4) return `${sign}$${trim(v / 1e3)}K`;
  return sign + wholeFormat.format(v);
}
const trim = (n) => (n >= 100 ? n.toFixed(0) : n.toFixed(1).replace(/\.0$/, ''));

export const percent = (n, digits = 0) =>
  Number.isFinite(n) ? `${n < 0 ? MINUS : ''}${Math.abs(n * 100).toFixed(digits)}%` : '\u2013';

export const number = (n, digits = 0) =>
  (Number(n) || 0).toLocaleString('en-US', { maximumFractionDigits: digits });

/** Reads what a person types: "1,234.5", "$48", "48.00 ". Returns null when it is not a number. */
export function parseMoney(text) {
  if (typeof text === 'number') return Number.isFinite(text) ? text : null;
  const clean = String(text ?? '')
    .replace(/[\u2212\u2013]/g, '-')
    .replace(/[^0-9.\-]/g, '');
  if (!clean || !/\d/.test(clean)) return null;
  const n = Number(clean);
  return Number.isFinite(n) ? n : null;
}

export const roundCents = cents;
export const sum = (list, pick = (x) => x) => list.reduce((t, x) => t + (Number(pick(x)) || 0), 0);
export const plural = (n, one, many = `${one}s`) => `${number(n, 2)} ${n === 1 ? one : many}`;

export function relativeTime(ms, now = Date.now()) {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  return plural(Math.round(h / 24), 'day') + ' ago';
}
