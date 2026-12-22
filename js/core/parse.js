// Turns the text of a receipt, invoice or sale screenshot into fields for a form.
// Input: lines of text, with a tab between columns that sit far apart.
// Anything it can't find comes back as null, so the form never shows a made-up number.

import { describe, makeProduct, matchProduct, normalize } from './catalog.js';
import { addDays, daysBetween, isISO, roundCents, sum, todayISO } from './format.js';

const near = (a, b, slack = 0.03) => Math.abs(a - b) <= slack;
const pad = (n) => String(n).padStart(2, '0');

/* ---------- text clean-up ---------- */

// Photo readers confuse 0 with O and $ with S. Only touch things that look like numbers.
function fixNumber(token) {
  if (!/\d/.test(token) || !/^[-(+]?[$S]?[\dOoIl|,.]+\)?[.,]?$/.test(token)) return token;
  let t = token.replace(/^([-(+]?)S(?=[\dOo])/, '$1$$');
  t = t.replace(/[Oo]/g, '0');
  if (/[$]|\.\d{2}\b/.test(t)) t = t.replace(/[Il|]/g, '1');
  return t;
}

function tidy(line) {
  return String(line)
    .replace(/[\u00a0\u2007\u202f]/g, ' ')
    .replace(/[\u2212\u2013\u2014](?=\s?[$\d])/g, '-')
    .replace(/\$\s+(?=\d)/g, '$')
    .split(/(\s+)/)
    .map((part) => (/\s/.test(part) ? part : fixNumber(part)))
    .join('')
    .trim();
}

/** Every dollar amount in a line, in order. */
function amountsIn(line) {
  const out = [];
  const pattern = /([-(]\s?)?(?:USD?\s?)?\$(-)?(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?\)?|([-(]\s?)?(\d{1,3}(?:,\d{3})+|\d+)(\.\d{2})\)?/g;
  for (let m; (m = pattern.exec(line)); ) {
    const before = line[m.index - 1] || ' ';
    const after = line[m.index + m[0].length] || ' ';
    const dollar = m[3] !== undefined;
    if (!dollar && (/[A-Za-z\d.#]/.test(before) || /[%\d]/.test(after))) continue;
    if (after === '%') continue;
    const value = Number(((m[3] || m[6]) + (m[4] || m[7] || '')).replace(/,/g, ''));
    out.push({
      value,
      negative: !!(m[1] || m[2] || m[5]),
      start: m.index,
      end: m.index + m[0].length,
    });
  }
  return out;
}

const withoutAmounts = (line, amounts) => {
  let text = '';
  let at = 0;
  for (const a of amounts) {
    text += line.slice(at, a.start) + ' \u00a4 ';
    at = a.end;
  }
  return text + line.slice(at);
};

/* ---------- dates and numbers ---------- */

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const MONTH_WORD = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';

function makeDate(y, m, d) {
  if (y < 100) y += 2000;
  const iso = `${y}-${pad(m)}-${pad(d)}`;
  return isISO(iso) && m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate() ? iso : null;
}

function datesIn(line, today) {
  const out = [];
  const add = (iso) => iso && out.push(iso);
  let m;
  const isoPattern = /\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/g;
  while ((m = isoPattern.exec(line))) add(makeDate(+m[1], +m[2], +m[3]));
  const numeric = /(^|[^\d-])(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?![\d-])/g;
  while ((m = numeric.exec(line))) {
    const [a, b] = [+m[2], +m[3]];
    add(a > 12 ? makeDate(+m[4], b, a) : makeDate(+m[4], a, b));
  }
  const words = new RegExp(`\\b${MONTH_WORD}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(20\\d{2}))?\\b`, 'gi');
  while ((m = words.exec(line))) add(withYear(m[1], +m[2], m[3], today));
  const dayFirst = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTH_WORD}\\.?,?\\s+(20\\d{2})\\b`, 'gi');
  while ((m = dayFirst.exec(line))) add(withYear(m[2], +m[1], m[3], today));
  return out;
}

function withYear(word, day, year, today) {
  const month = MONTHS[word.slice(0, 3).toLowerCase()];
  if (year) return makeDate(+year, month, day);
  const thisYear = +today.slice(0, 4);
  const guess = makeDate(thisYear, month, day);
  return guess && guess > addDays(today, 1) ? makeDate(thisYear - 1, month, day) : guess;
}

function findDate(lines, today) {
  let best = null;
  lines.forEach((line, i) => {
    const context = `${lines[i - 1]?.length < 24 ? lines[i - 1] : ''} ${line}`;
    for (const iso of datesIn(line, today)) {
      if (iso > addDays(today, 1) || daysBetween(iso, today) > 365 * 4) continue;
      let score = 2 - i * 0.001;
      if (/invoice date|order date|ordered|placed|purchase|paid|date sold|sold|\bdate\b/i.test(context)) score += 3;
      if (/\bdue\b|deliver|arriv|ship by|expire|estimated|payout on|funds|member since/i.test(line)) score -= 5;
      if (!best || score > best.score) best = { iso, score };
    }
  });
  return best && best.score > 0 ? best.iso : null;
}

function findNumber(lines) {
  const pattern = /\b(?:order|[il1]nvoice|receipt|confirmation|reference|transaction|po)\b\s*(?:no\.?|number|num\.?|id|code)?\s*[:#.]*\s*#?\s*([A-Z]{0,6}-?\d[A-Z0-9-]{1,28})/i;
  for (const line of lines) {
    const m = pattern.exec(line);
    if (!m) continue;
    const at = m.index + m[0].length - m[1].length;
    if (!datesIn(line.slice(at, at + 12), '2099-01-01').length) return m[1].replace(/-+$/, '');
  }
  for (const line of lines.slice(0, 6)) {
    const m = /^#\s?([A-Z]{0,6}-?\d[A-Z0-9-]{2,20})\b/i.exec(line);
    if (m) return m[1];
  }
  return '';
}

/* ---------- labelled amounts: subtotal, shipping, tax... ---------- */

const LABELS = [
  ['skip', /total before tax|before tax|\bdue date\b|gift card|store credit|price per|unit price/i],
  ['earnings', /order earnings|(your|net|total) (earnings|payout|proceeds)|\bpayout\b|you (earned|made)\b(?! the)|you'?(?:ll| will) (get|receive)|net (amount|total)/i],
  ['label', /shipping label|label cost|postage paid|you paid (for )?shipping|shipping cost to you/i],
  ['adfee', /\b(ad|ads|promoted|promotion) fees?\b|promoted listing/i],
  ['allfees', /transaction fees\b|total fees|selling costs|fees total|^fees\b/i],
  ['fee', /\bfees?\b|commission|processing|surcharge|insurance/i],
  ['subtotal', /sub\s?-?\s?total|\bitems? total\b|merchandise|product total/i],
  ['tax', /\btax(es)?\b|\bvat\b|\bgst\b|\bhst\b/i],
  ['shipping', /shipping|\bdelivery\b|freight|postage|\bs ?& ?h\b|handling/i],
  ['discount', /discount|coupon|promo|savings|\byou saved\b|% off/i],
  ['price', /sold for|sold price|sale price|item price|winning bid|^sold\b|^price\b|accepted offer/i],
  ['total', /total|amount (paid|charged|due)|balance due|you paid|\bpaid\b.*\u00a4/i],
];

const TOTAL_RANK = [
  [5, /grand total/i],
  [4, /(order|invoice) total|total (paid|charged|amount|cost|due)/i],
  [3, /\btotal\b/i],
  [2, /amount (paid|charged)|you paid|paid/i],
  [1, /due/i],
];
const totalRank = (text) => (TOTAL_RANK.find(([, re]) => re.test(text)) || [0])[0];

/** The cell of a table row that names the product, without codes and counts. */
function nameCell(text) {
  const cells = text
    .split('\t')
    .map((c) => c.replace(/\u00a4/g, ' ').replace(/\s+/g, ' ').trim())
    .filter((c) => /[a-z]{2}/i.test(c));
  if (cells.length < 2) return cells[0] || '';
  const score = (c) => {
    const { sure, set, type } = describe(c);
    return (sure ? 300 : 0) + (set ? 100 : 0) + (type ? 100 : 0) + (c.match(/[a-z]/gi) || []).length - (/^[A-Z]*-?\d+$/i.test(c) ? 50 : 0);
  };
  return cells.reduce((best, c) => (score(c) > score(best) ? c : best));
}

/** Reads each line once into a small object the rest of the code can use. */
function study(rawLines, products) {
  const lines = rawLines.map(tidy).filter(Boolean);
  return lines.map((line, i) => {
    const amounts = amountsIn(line);
    const text = withoutAmounts(line, amounts);
    const words = text.replace(/\u00a4/g, ' ').replace(/\s+/g, ' ').trim();
    const match = words ? matchProduct(words, products) : null;
    const guess = words ? describe(words) : { sure: false, type: '', set: '' };
    const isProduct =
      !!match || guess.sure || (!!guess.type && guess.type !== 'booster-pack' && /pok[e\u00e9]mon|\btcg\b/i.test(words));
    const label = isProduct ? null : (LABELS.find(([, re]) => re.test(text)) || [null])[0];
    return { i, line, amounts, text, words, name: nameCell(text), match, guess, isProduct, label };
  });
}

/** The amount that belongs to a labelled line; it may sit on the next line in a phone screenshot. */
function amountFor(row, rows) {
  if (row.amounts.length) return row.amounts[row.amounts.length - 1];
  if (/\bfree\b/i.test(row.line)) return { value: 0, negative: false };
  const next = rows[row.i + 1];
  const alone = next && next.amounts.length === 1 && !next.words && row.words.split(' ').length <= 5;
  return alone ? next.amounts[0] : null;
}

function labelled(rows) {
  const out = [];
  for (const row of rows) {
    if (!row.label || row.label === 'skip') continue;
    const amount = amountFor(row, rows);
    if (amount) out.push({ label: row.label, text: row.words, i: row.i, ...amount });
  }
  return out;
}
const firstOf = (list, label, test = () => true) => list.find((x) => x.label === label && test(x));

/* ---------- quantities ---------- */

function quantitiesIn(row) {
  let t = row.text;
  const setName = row.match?.set || row.guess?.set;
  if (setName === '151' || /\b151\b/.test(t)) t = t.replace(/\b151\b/, ' ');
  t = t
    .replace(/\b(sv|me|swsh)\s?\d+(\.\d+|pt\d)?[a-z]?\b/gi, ' ')
    .replace(/\b\d+\s?-?\s?(packs?|pks?|ct|count|cards?|boosters?)\b/gi, ' ')
    .replace(/\b\d+(st|nd|rd|th)\b/gi, ' ')
    .replace(/\b20[12]\d\b/g, ' ')
    .replace(/\d+(\.\d+)?\s?%/g, ' ');
  const found = [];
  const add = (n) => {
    const v = Number(n);
    if (v > 0 && v < 10000 && !found.includes(v)) found.push(v);
  };
  let m;
  const labelledQty = /(?:\bqty|\bquantity|\bqnty|\bunits?|\bitems sold)(?:\s+sold)?\s*[:.#x]?\s*(\d{1,4})\b/gi;
  while ((m = labelledQty.exec(t))) add(m[1]);
  const before = /(?:^|[\s(])(\d{1,4})\s*[x\u00d7\u2715\u2716@](?=[\s\u00a4a-z]|$)/gi;
  while ((m = before.exec(t))) add(m[1]);
  const after = /(?:^|[\s(\u00a4])[x\u00d7\u2715\u2716]\s*(\d{1,4})\b/gi;
  while ((m = after.exec(t))) add(m[1]);
  for (const cell of t.split('\t')) if (/^\s*\d{1,4}\s*$/.test(cell)) add(cell);
  if ((m = /(?:^|\s)(\d{1,4})\s*\u00a4/.exec(t))) add(m[1]);
  if ((m = /^\s*(\d{1,4})\s+[a-z(]/i.exec(t))) add(m[1]);
  return found;
}

const unitHint = (row, amount) => {
  const before = row.line.slice(Math.max(0, amount.start - 14), amount.start);
  const after = row.line.slice(amount.end, amount.end + 10);
  return (
    /(@|unit price:?|price each:?|\bea\.?|each:?|\d\s*[x\u00d7])\s*$/i.test(before) ||
    /^\s*(\/\s?(ea|each|unit)|each|ea\b|per\b|[x\u00d7]\s*\d)/i.test(after)
  );
};

/* ---------- item rows ---------- */

const HEADER_WORDS = /\b(description|item|product|service|qty|quantity|unit price|rate|price|amount|total)\b/gi;
const isHeader = (row) => !row.amounts.length && (row.line.match(HEADER_WORDS) || []).length >= 3;

function collectItems(rows) {
  const items = [];
  let open = null; // the item that following lines may still belong to
  let idle = 0;
  const absorb = (row) => {
    for (const q of quantitiesIn(row)) if (!open.qtys.includes(q)) open.qtys.push(q);
    for (const a of row.amounts) if (!a.negative) open.amounts.push({ value: a.value, unit: unitHint(row, a) });
    open.last = row.i;
    idle = 0;
  };
  const start = (row, words, guess = row.guess, match = row.match) => {
    open = { words, match, guess, qtys: [], amounts: [], rejoin: false };
    items.push(open);
    absorb(row);
  };

  rows.forEach((row, i) => {
    if (isHeader(row)) {
      open = null;
      return;
    }
    const prev = rows[i - 1];
    const plain = !row.label && !row.amounts.length;

    // A name that wrapped: "Prismatic Evolutions Booster   12   $39.99" / "Bundle Box"
    if (open && open.last === i - 1 && !row.label && (row.guess.type || row.guess.set)) {
      const joined = `${open.words} ${row.name}`;
      const guess = describe(joined);
      const half = !open.guess.sure || (!row.guess.set && guess.type !== open.guess.type);
      const free = plain || !open.amounts.length;
      const fresh = row.isProduct && row.amounts.length && (open.amounts.length || open.guess.sure);
      if (half && free && !fresh && guess.sure && guess.name !== open.guess.name) {
        open.words = joined;
        open.guess = guess;
        open.match = null;
        open.rejoin = true;
        absorb(row);
        return;
      }
    }
    if (row.isProduct) {
      start(row, row.name || row.words);
      return;
    }
    // The set name on one line and the rest on the next: "Prismatic Evolutions Elite" / "Trainer Box".
    if (row.name && !row.guess.set && !row.label && prev?.guess.set && !prev.isProduct && !prev.amounts.length) {
      const words = `${prev.name} ${row.name}`;
      const guess = describe(words);
      if (guess.sure) {
        start(row, words, guess, null);
        open.rejoin = true;
        return;
      }
    }
    if (row.label) {
      if (row.label !== 'skip' && row.amounts.length) open = null;
      else if (open && /unit price|price per/i.test(row.line)) absorb(row);
      return;
    }
    if (open) {
      const qtys = quantitiesIn(row);
      const onlyNumbers = row.words.replace(/[\d\s.,x\u00d7@#:]/gi, '').length <= 24;
      if ((row.amounts.length || qtys.length) && onlyNumbers) {
        absorb(row);
        return;
      }
      if (++idle > 4) open = null;
    }
    // Something else you bought, laid out as a proper table row.
    if (row.amounts.length >= 2 && row.words.length > 3) {
      const qtys = quantitiesIn(row);
      const [a, b] = row.amounts.slice(-2).map((x) => x.value);
      if (qtys.some((q) => near(q * a, b))) start(row, row.name || row.words);
    }
  });
  return items;
}

/** Possible ways to read one item's numbers, best first. */
function readings(item) {
  const { qtys, amounts } = item;
  const out = [];
  const add = (qty, total, score) => {
    if (!out.some((o) => o.qty === qty && (o.total === total || (o.total !== null && total !== null && near(o.total, total))))) {
      out.push({ qty, total: total === null ? null : roundCents(total), score });
    }
  };
  for (const q of qtys) {
    for (const u of amounts) {
      for (const t of amounts) if (u !== t && near(q * u.value, t.value, 0.02 * q + 0.01)) add(q, t.value, 6);
    }
  }
  if (!out.length && amounts.length >= 2) {
    for (const u of amounts) {
      for (const t of amounts) {
        const q = t.value / u.value;
        if (u !== t && q >= 2 && q <= 500 && near(q, Math.round(q), 0.002)) add(Math.round(q), t.value, qtys.length ? 2 : 4);
      }
    }
  }
  if (amounts.length) {
    const options = qtys.length ? qtys : [1];
    const last = amounts[amounts.length - 1];
    options.forEach((q, i) => {
      const drop = i * 0.5;
      if (q === 1) add(1, last.value, 3 - drop);
      else if (last.unit) {
        add(q, q * last.value, 4 - drop);
        add(q, last.value, 1 - drop);
      } else {
        add(q, last.value, 3 - drop);
        add(q, q * last.value, 2 - drop);
      }
    });
  } else {
    add(qtys[0] || 1, null, 1);
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 5);
}

/** Picks one reading per item so that together they match the subtotal, when there is one. */
function settle(items, target) {
  const choices = items.map(readings);
  let best = choices.map((c) => c[0]);
  if (target !== null && items.length && items.length <= 8) {
    let bestScore = -Infinity;
    const walk = (i, picked, score, total) => {
      if (i === choices.length) {
        if (picked.some((p) => p.total === null)) return;
        if (near(total, target, 0.02 * items.length + 0.03) && score > bestScore) {
          bestScore = score;
          best = [...picked];
        }
        return;
      }
      for (const c of choices[i]) walk(i + 1, [...picked, c], score + c.score, total + (c.total || 0));
    };
    walk(0, [], 0, 0);
    const missing = best.filter((b) => b.total === null);
    if (missing.length === 1) {
      const rest = target - sum(best, (b) => b.total);
      if (rest > 0) best = best.map((b) => (b.total === null ? { ...b, total: roundCents(rest) } : b));
    }
  }
  return best;
}

function finish(items, picked, products) {
  const out = [];
  items.forEach((item, i) => {
    const match = item.rejoin ? matchProduct(item.words, products) : item.match || matchProduct(item.words, products);
    const product = match || makeProduct(item.words);
    out.push({ product, isNew: !match, qty: picked[i].qty, total: picked[i].total, text: item.words });
  });
  return out;
}

/* ---------- who you bought from ---------- */

const COMPANY = /\b(llc|inc|co|corp|ltd|company|cards?|games?|gaming|collectibles?|wholesale|distribut\w+|supply|supplies|shop|store|hobby|hobbies|toys?|tcg|trading|enterprises?|group)\b\.?/i;
const NOT_A_NAME = /invoice|receipt|order|total|summary|thank|bill to|ship to|page|date|qty|quantity|description|gmail|inbox|http|@|\d{3,}|[$%]/i;

function findSupplier(rows, suppliers) {
  const all = normalize(rows.map((r) => r.line).join(' '));
  const known = suppliers.filter((s) => s && all.includes(normalize(s))).sort((a, b) => b.length - a.length)[0];
  if (known) return known;
  for (const { line } of rows) {
    const m = /\b(?:sold by|seller|vendor|supplier|merchant|bill from|purchased from|from)\s*:\s*([^\t]{2,48})/i.exec(line);
    if (m && !/@/.test(m[1])) return m[1].trim();
  }
  for (const row of rows.slice(0, 10)) {
    const first = row.line.split('\t')[0].trim();
    if (first.length < 3 || first.length > 44 || row.isProduct || row.amounts.length || NOT_A_NAME.test(first)) continue;
    if (COMPANY.test(first)) return first;
  }
  return '';
}

/* ---------- public ---------- */

export function readOrder(lines, { products = [], suppliers = [], today = todayISO() } = {}) {
  const rows = study(lines, products);
  const list = labelled(rows);
  const value = (label) => firstOf(list, label)?.value ?? null;

  const subtotal = value('subtotal');
  const shipping = value('shipping');
  const tax = value('tax');
  const discount = value('discount');
  const feeLines = list.filter((x) => (x.label === 'fee' || x.label === 'adfee' || x.label === 'allfees') && !x.negative);
  const other = feeLines.length ? roundCents(sum(feeLines, (x) => x.value)) : null;
  const totals = list.filter((x) => x.label === 'total').sort((a, b) => totalRank(b.text) - totalRank(a.text));
  const total = (totals.find((t) => t.value > 0) || totals[0])?.value ?? null;

  const found = collectItems(rows);
  const target =
    subtotal ?? (total !== null ? total - (shipping || 0) - (tax || 0) - (other || 0) + (discount || 0) : null);
  const items = finish(found, settle(found, target), products);

  return {
    kind: 'order',
    items,
    subtotal,
    shipping,
    tax,
    discount,
    other,
    total,
    date: findDate(rows.map((r) => r.line), today),
    number: findNumber(rows.map((r) => r.line)),
    supplier: findSupplier(rows, suppliers),
  };
}

const PLACES = [
  ['tcgplayer', 'TCGplayer', /tcg\s?player/i],
  ['mercari', 'Mercari', /mercari/i],
  ['whatnot', 'Whatnot', /whatnot/i],
  ['stockx', 'StockX', /stockx/i],
  ['offerup', 'OfferUp', /offer\s?up/i],
  ['ebay', 'eBay', /\be\s?bay\b|order earnings|what your buyer paid|you made the sale|final value fee/i],
  ['facebook', 'Facebook', /facebook|marketplace|meta pay|messenger/i],
  ['vending', 'Vending machine', /nayax|vending|cantaloupe/i],
  ['site', 'My site', /online store|unfulfilled|shopify|woocommerce|squarespace/i],
];

function findPlace(text, channels) {
  const hit = PLACES.find(([, , re]) => re.test(text));
  if (!hit) return { channelId: null, channelName: '' };
  const [id, name] = hit;
  const channel = channels.find((c) => c.id === id || c.kind === id || normalize(c.name) === normalize(name));
  return channel ? { channelId: channel.id, channelName: channel.name } : { channelId: null, channelName: name };
}

export function readSale(lines, { products = [], channels = [], today = todayISO() } = {}) {
  const rows = study(lines, products);
  const text = rows.map((r) => r.line).join('\n');
  const list = labelled(rows);
  const value = (label, test) => firstOf(list, label, test)?.value ?? null;

  // Marketplace pages repeat the title, so keep one row per product.
  const found = [];
  for (const item of collectItems(rows)) {
    const id = item.match?.id || item.guess.name;
    const twin = found.find((f) => (f.match?.id || f.guess.name) === id);
    if (!twin) found.push(item);
    else if (!twin.amounts.length) Object.assign(twin, { amounts: item.amounts, qtys: twin.qtys.length ? twin.qtys : item.qtys });
  }
  if (found.length === 1 && !found[0].qtys.length) {
    for (const row of rows) {
      const m = /\b(?:qty|quantity)(?:\s+sold)?\s*[:.]?\s*(\d{1,4})\b/i.exec(row.line);
      if (m) found[0].qtys.push(Number(m[1]));
    }
  }

  const shipCharged = value('shipping', (x) => !x.negative);
  const label = value('label') ?? value('shipping', (x) => x.negative);
  const earnings = value('earnings');
  const taxes = value('tax', (x) => !x.negative);
  const totals = list.filter((x) => x.label === 'total' && !x.negative).sort((a, b) => totalRank(b.text) - totalRank(a.text));
  const orderTotal = totals[0]?.value ?? null;
  let price = value('subtotal') ?? value('price');
  if (price === null) {
    const tag = rows.find((r) => !r.label && !r.isProduct && r.amounts.length === 1 && !r.amounts[0].negative);
    const own = found.length === 1 && found[0].amounts.length ? readings(found[0])[0].total : null;
    price = own ?? tag?.amounts[0].value ?? null;
    if (price === null && orderTotal !== null) price = roundCents(orderTotal - (shipCharged || 0) - (taxes || 0));
  }

  const picked = settle(found, price);
  const items = finish(found, picked, products);
  if (items.length === 1 && price !== null) items[0].total = price;

  // Fees: trust the payout when it is shown, because fee lines are often listed twice.
  const parts = list.filter((x) => x.label === 'fee');
  const ads = sum(list.filter((x) => x.label === 'adfee'), (x) => x.value);
  const whole = value('allfees');
  const options = [];
  if (whole !== null) options.push(whole + ads, whole);
  if (parts.length) options.push(sum(parts, (x) => x.value) + ads);
  if (!options.length && ads) options.push(ads);
  let fees = options.length ? roundCents(options[0]) : null;
  if (earnings !== null && price !== null) {
    const implied = roundCents(price + (shipCharged || 0) - (label || 0) - earnings);
    if (implied >= 0 && implied <= price * 0.6) {
      const agrees = options.find((o) => near(o, implied, 0.05));
      fees = agrees !== undefined ? roundCents(agrees) : implied;
    }
  }

  return {
    kind: 'sale',
    items,
    shipCharged,
    shipping: label,
    fees,
    earnings,
    date: findDate(rows.map((r) => r.line), today),
    number: findNumber(rows.map((r) => r.line)),
    ...findPlace(text, channels),
  };
}

const SALE_SIGNS = [
  /what your buyer paid/i, /order earnings/i, /you made the sale/i, /\bbuyer\b/i, /you sold/i, /sold (for|price|on)\b/i,
  /\bsold:/i, /date sold/i, /payout/i, /net (earnings|proceeds)/i, /you (earned|made) \$/i, /(transaction|final value|selling) fees?/i,
  /\b(fee|net) amount\b/i, /seller (portal|hub|center|central)/i, /commission/i, /unfulfilled/i, /marked as sold/i, /\bsold\b(?! by)/i, /your listings?/i,
];
const ORDER_SIGNS = [
  /[il1]nvoice/i, /bill to/i, /receipt/i, /thank you for your (order|purchase)/i, /order confirm/i, /order(ed)? placed/i,
  /you paid/i, /payment method/i, /ship to|shipping address/i, /arriving|estimated delivery/i, /sold by/i,
  /unit price/i, /purchase order/i, /amount (due|paid)/i, /\brate\b/i, /your order/i,
];

/** 'sale' when the picture shows something you sold, otherwise 'order'. */
export function detectKind(lines) {
  const text = lines.join('\n');
  const count = (signs) => signs.filter((re) => re.test(text)).length;
  return count(SALE_SIGNS) > count(ORDER_SIGNS) ? 'sale' : 'order';
}
