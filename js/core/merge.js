// Combines the data on this device with the data on GitHub.
// Every record carries the time it was last edited; the newest edit wins.

export const COLLECTIONS = ['products', 'channels', 'orders', 'sales', 'moves', 'visits', 'restocks'];
export const FORMAT = 1;

export const emptyState = () => ({ format: FORMAT, ...Object.fromEntries(COLLECTIONS.map((c) => [c, {}])) });

const valid = (r) => r && typeof r === 'object' && typeof r.id === 'string';

/** Keys in a fixed order, so the same data always looks the same. */
export function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .filter((k) => value[k] !== undefined)
        .map((k) => [k, stable(value[k])]),
    );
  }
  return value;
}
const text = (r) => JSON.stringify(stable(r));

function newer(a, b) {
  if (!valid(a)) return b;
  if (!valid(b)) return a;
  const [ta, tb] = [a.updatedAt || 0, b.updatedAt || 0];
  if (ta !== tb) return ta > tb ? a : b;
  return text(a) >= text(b) ? a : b;
}

export function mergeStates(local, remote) {
  const state = emptyState();
  let localChanged = false;
  let remoteChanged = false;
  for (const c of COLLECTIONS) {
    const mine = local?.[c] && typeof local[c] === 'object' ? local[c] : {};
    const theirs = remote?.[c] && typeof remote[c] === 'object' ? remote[c] : {};
    for (const id of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
      const winner = newer(mine[id], theirs[id]);
      if (!valid(winner)) continue;
      state[c][id] = winner;
      const fingerprint = text(winner);
      if (!valid(mine[id]) || text(mine[id]) !== fingerprint) localChanged = true;
      if (!valid(theirs[id]) || text(theirs[id]) !== fingerprint) remoteChanged = true;
    }
  }
  return { state, localChanged, remoteChanged };
}
