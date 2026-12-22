// Knows Pokémon sets and product types, so a messy invoice line or eBay title
// ends up as one clean product name.

const set = (name, codes = '', aliases = []) => ({ name, codes: codes ? codes.split(' ') : [], aliases });

// Newest first. Add new sets to the top as they come out.
export const SETS = [
  set('Flowing Fists', 'me7 me07'),
  set('Delta Reign', 'me6 me06'),
  set('30th Celebration', '', ['30th anniversary']),
  set('Pitch Black', 'me5 me05'),
  set('Chaos Rising', 'me4 me04'),
  set('Perfect Order', 'me3 me03'),
  set('Ascended Heroes', 'me2.5 me02.5 me2pt5', ['ascended hero']),
  set('Phantasmal Flames', 'me2 me02'),
  set('White Flare', 'sv10.5w'),
  set('Black Bolt', 'sv10.5b'),
  set('Destined Rivals', 'sv10'),
  set('Journey Together', 'sv9 sv09'),
  set('Prismatic Evolutions', 'sv8.5 sv08.5 sv8pt5', ['prismatic evolution', 'prismatic evo', 'prismatic evos', 'prismatics', 'prismatic']),
  set('Surging Sparks', 'sv8 sv08'),
  set('Stellar Crown', 'sv7 sv07'),
  set('Shrouded Fable', 'sv6.5 sv06.5 sv6pt5'),
  set('Twilight Masquerade', 'sv6 sv06'),
  set('Temporal Forces', 'sv5 sv05'),
  set('Paldean Fates', 'sv4.5 sv04.5 sv4pt5'),
  set('Paradox Rift', 'sv4 sv04'),
  set('151', 'sv3.5 sv03.5 sv3pt5'),
  set('Obsidian Flames', 'sv3 sv03'),
  set('Paldea Evolved', 'sv2 sv02'),
  set('Crown Zenith', 'swsh12.5'),
  set('Silver Tempest', 'swsh12'),
  set('Lost Origin', 'swsh11'),
  set('Pokémon GO', 'swsh10.5'),
  set('Astral Radiance', 'swsh10'),
  set('Brilliant Stars', 'swsh9'),
  set('Celebrations', 'swsh7.5'),
  set('Fusion Strike', 'swsh8'),
  set('Evolving Skies', 'swsh7'),
  // Series names come last: they often sit in front of the real set name.
  set('Mega Evolution', 'me1 me01', ['mega evolutions']),
  set('Scarlet & Violet', 'sv1 sv01', ['scarlet and violet']),
];

export const TYPES = [
  { id: 'pokemon-center-etb', name: 'Pokémon Center Elite Trainer Box', packs: 11, one: 'box', many: 'boxes', test: /(pokemon cent(er|re)|\bpc\b).*(elite trainer|\betb\b)|(elite trainer|\betb\b).*pokemon cent(er|re)/ },
  { id: 'elite-trainer-box', name: 'Elite Trainer Box', packs: 9, one: 'box', many: 'boxes', test: /elite trainer( box)?|\betbs?\b/ },
  { id: 'booster-bundle', name: 'Booster Bundle', packs: 6, one: 'bundle', many: 'bundles', test: /booster bund[li]e|\bbundles?\b/ },
  { id: 'build-battle', name: 'Build & Battle Box', packs: 4, one: 'box', many: 'boxes', test: /build (and )?battle/ },
  { id: 'booster-box', name: 'Booster Box', packs: 36, one: 'box', many: 'boxes', test: /booster (display )?box|booster display|display box|\b36 (booster )?(packs?|ct)\b/ },
  { id: 'ultra-premium', name: 'Ultra-Premium Collection', packs: 1, one: 'box', many: 'boxes', test: /ultra premium|\bupc\b/ },
  { id: 'super-premium', name: 'Super-Premium Collection', packs: 1, one: 'box', many: 'boxes', test: /super premium|\bspc\b/ },
  { id: 'mini-tin', name: 'Mini Tin', packs: 2, one: 'tin', many: 'tins', test: /mini tins?/ },
  { id: 'tin', name: 'Tin', packs: 1, one: 'tin', many: 'tins', test: /\btins?\b/ },
  { id: 'blister-3', name: '3-Pack Blister', packs: 3, one: 'blister', many: 'blisters', test: /(3|three) ?(booster )?(pack|pk) (booster )?blister|blister.*\b(3|three) ?(pack|pk)/ },
  { id: 'blister', name: 'Blister', packs: 1, one: 'blister', many: 'blisters', test: /blister|checklane/ },
  { id: 'binder', name: 'Binder Collection', packs: 5, one: 'box', many: 'boxes', test: /binder/ },
  { id: 'poster', name: 'Poster Collection', packs: 3, one: 'box', many: 'boxes', test: /poster/ },
  { id: 'tech-sticker', name: 'Tech Sticker Collection', packs: 3, one: 'box', many: 'boxes', test: /tech sticker/ },
  { id: 'surprise-box', name: 'Surprise Box', packs: 4, one: 'box', many: 'boxes', test: /surprise box/ },
  { id: 'premium', name: 'Premium Collection', packs: 1, one: 'box', many: 'boxes', test: /premium (figure |poster )?collection/ },
  { id: 'collection', name: 'Collection Box', packs: 1, one: 'box', many: 'boxes', test: /collection/ },
  { id: 'booster-pack', name: 'Booster Pack', packs: 1, one: 'pack', many: 'packs', test: /booster packs?|sleeved booster|\bboosters?\b|\bpacks?\b/ },
];
const COMMON_TYPES = ['booster-bundle', 'elite-trainer-box', 'booster-box', 'booster-pack', 'pokemon-center-etb', 'blister-3', 'mini-tin'];
const typeById = Object.fromEntries(TYPES.map((t) => [t.id, t]));
const GENERIC = { one: 'item', many: 'items' };

export const typeOf = (product) => typeById[product?.type] || GENERIC;
export const unitNoun = (product, n) => (n === 1 ? typeOf(product).one : typeOf(product).many);

/** Lower case, no accents, no punctuation (keeps dots inside codes like sv3.5). */
export function normalize(text) {
  return String(text || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[\u2010-\u2015\u2212]/g, ' ')
    .replace(/\./g, (dot, i, all) => (/\d/.test(all[i - 1] || '') && /\d/.test(all[i + 1] || '') ? '.' : ' '))
    .replace(/[^a-z0-9.$# ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const slug = (text) => normalize(text).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function distance(a, b) {
  if (a === b) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length];
}
export const similarity = (a, b) => (a || b ? 1 - distance(a, b) / Math.max(a.length, b.length) : 1);

// Letters that text readers mix up: "rn" for "m", "l" for "i", and so on.
const blur = (s) => s.replace(/rn/g, 'm').replace(/[l1|]/g, 'i').replace(/0/g, 'o').replace(/5/g, 's');

function hasPhrase(words, phrase, fuzzy) {
  const target = phrase.split(' ');
  for (let i = 0; i + target.length <= words.length; i++) {
    const slice = words.slice(i, i + target.length).join(' ');
    if (slice === phrase) return 1;
    if (fuzzy && phrase.length >= 8 && similarity(blur(slice), blur(phrase)) >= 0.84) return 0.9;
  }
  return 0;
}

function findSet(clean, fuzzy) {
  const words = clean.split(' ');
  for (const s of SETS) {
    if (s.name === '151') {
      // "151" only counts as the set when it isn't a price or a reference number.
      if (/(^|[^$#.\d])\b151\b(?!\.\d)/.test(clean) && !/#\s?151\b/.test(clean)) return s;
      if (s.codes.some((c) => words.includes(c))) return s;
      continue;
    }
    const phrases = [normalize(s.name), ...s.aliases];
    if (phrases.some((p) => hasPhrase(words, p, fuzzy))) return s;
    if (s.codes.some((c) => words.includes(c))) return s;
  }
  return null;
}

function findType(clean) {
  const blurred = blur(clean);
  return (
    TYPES.find((t) => t.test.test(clean)) ||
    (/booster bundie/.test(blurred) ? typeById['booster-bundle'] : null) ||
    (/eiite trainer/.test(blurred) ? typeById['elite-trainer-box'] : null)
  );
}

const NOISE = /\b(pokemon|pokernon|pkm|pkmn|ptcg|tcg|ccg|trading card game|trading cards?|brand|new|factory|sealed|english|eng?|in hand|fast|free|shipping|ships?|authentic|official|genuine|sku|upc|nib|nwt|tracked)\b/g;
const SMALL = new Set(['and', 'of', 'the', 'a', 'in', 'for', 'with']);
const titleCase = (s) =>
  s
    .split(' ')
    .map((w, i) => (i && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');

/** Turns any text into { name, set, type, packs, sure }. */
export function describe(text) {
  const clean = normalize(text);
  const type = findType(clean);
  const found = findSet(clean, false) || findSet(clean, true);
  if (found && type) {
    return { name: `${found.name} ${type.name}`, set: found.name, type: type.id, packs: type.packs, sure: true };
  }
  const name = titleCase(
    clean
      .replace(/[$#]\s?\d[\d.,]*/g, ' ')
      .replace(NOISE, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 70)
      .trim(),
  );
  return { name: name || 'New product', set: found?.name || '', type: type?.id || '', packs: type?.packs || 1, sure: false };
}

export function makeProduct(text, extra = {}) {
  const { name, set: setName, type, packs } = describe(text);
  return { id: `p-${slug(name)}`, name, set: setName, type, packs, aliases: [], ...extra };
}

/** Finds which of your products a line of text is about, or null. */
export function matchProduct(text, products) {
  const clean = normalize(text);
  if (!clean) return null;
  for (const p of products) {
    if ((p.aliases || []).some((a) => a && clean.includes(normalize(a)))) return p;
  }
  const guess = describe(text);
  if (guess.sure) {
    const same = products.find(
      (p) => (p.set === guess.set && p.type === guess.type) || normalize(p.name) === normalize(guess.name),
    );
    if (same) return same;
  }
  const words = new Set(clean.replace(NOISE, ' ').split(/\s+/).filter(Boolean));
  let best = null;
  let bestScore = 0;
  for (const p of products) {
    if (guess.sure && p.set && p.type) continue; // both known, and they differ
    const target = normalize(p.name).replace(NOISE, ' ').split(/\s+/).filter(Boolean);
    if (!target.length) continue;
    const hits = target.filter((w) => words.has(w) || [...words].some((x) => x.length > 4 && similarity(blur(x), blur(w)) > 0.82));
    const score = hits.length / target.length;
    if (score > bestScore) [best, bestScore] = [p, score];
  }
  return bestScore >= 0.99 || (bestScore >= 0.75 && normalize(best.name).split(' ').length >= 3) ? best : null;
}

const initials = (text) =>
  normalize(text)
    .split(' ')
    .map((w) => w[0])
    .join('');

const SHORTCUTS = { etb: 'elite trainer box', bb: 'booster bundle', upc: 'ultra premium collection', pc: 'pokemon center' };

/** Suggestions while typing: your own products first, then known sets and types. */
export function suggest(query, products, limit = 7) {
  const q = normalize(query);
  const own = products.map((p) => ({ ...p, own: true }));
  if (!q) return own.slice(0, limit);
  const terms = q
    .split(' ')
    .flatMap((t) => (SHORTCUTS[t] ? SHORTCUTS[t].split(' ') : [t]));
  const fits = (name, setName) => {
    const words = normalize(name).split(' ');
    const short = setName ? initials(setName) : '';
    return terms.every((t) => words.some((w) => w.startsWith(t)) || (t.length > 1 && t === short));
  };
  const out = own.filter((p) => fits(p.name, p.set));
  const seen = new Set(out.map((p) => p.id));
  for (const s of SETS) {
    for (const id of COMMON_TYPES) {
      const type = typeById[id];
      const name = `${s.name} ${type.name}`;
      if (!fits(name, s.name)) continue;
      const product = { id: `p-${slug(name)}`, name, set: s.name, type: id, packs: type.packs, aliases: [] };
      if (seen.has(product.id)) continue;
      seen.add(product.id);
      out.push(product);
    }
  }
  return out.slice(0, limit);
}

/** The two or three letters shown on a product's tile. */
export function monogram(product) {
  const base = product?.set || product?.name || '?';
  const words = normalize(base).split(' ').filter((w) => !SMALL.has(w));
  if (/^\d+/.test(words[0] || '')) return words[0].match(/^\d+/)[0].slice(0, 3);
  return words
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}

/** 64 packs of a 6-pack bundle reads as "10 bundles, 4 packs". */
export function stockText(packs, product) {
  const size = Math.max(1, Number(product?.packs) || 1);
  const n = Math.round(packs * 100) / 100;
  if (!n) return 'None';
  if (size === 1) return `${n} ${unitNoun(product, n)}`;
  const full = Math.floor(n / size + 1e-9);
  const loose = Math.round((n - full * size) * 100) / 100;
  const parts = [];
  if (full) parts.push(`${full} ${unitNoun(product, full)}`);
  if (loose) parts.push(`${loose} ${loose === 1 ? 'pack' : 'packs'}`);
  return parts.join(', ');
}
