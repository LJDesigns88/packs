// Rebuilds lines of text from words scattered on a page.
// Words that sit far apart on the same line are separated by a tab, like table columns.

const middle = (w) => (w.y0 + w.y1) / 2;

/**
 * words: [{ text, x0, y0, x1, y1 }] with y growing downwards.
 * slope: how much a line drops per pixel to the right (a tilted photo).
 * tight: pieces of one word may arrive separately, so only add a space where there is a gap.
 */
export function toLines(words, { slope = 0, tight = false } = {}) {
  const list = words
    .filter((w) => w.text && w.text.trim())
    .map((w) => {
      const drop = slope * ((w.x0 + w.x1) / 2);
      return { ...w, mid: middle(w) - drop, height: Math.max(1, w.y1 - w.y0) };
    })
    .sort((a, b) => a.mid - b.mid);

  const rows = [];
  for (const w of list) {
    let best = null;
    for (let i = rows.length - 1; i >= Math.max(0, rows.length - 6); i--) {
      const row = rows[i];
      const apart = Math.abs(row.mid - w.mid);
      const similar = Math.min(row.height, w.height) / Math.max(row.height, w.height);
      const reach = Math.min(row.height, w.height) * (similar > 0.45 ? 0.5 : 0.3);
      if (apart <= reach && (!best || apart < best.apart)) best = { row, apart };
    }
    if (!best) {
      rows.push({ mid: w.mid, height: w.height, words: [w] });
      continue;
    }
    const { row } = best;
    const n = row.words.length;
    row.mid = (row.mid * n + w.mid) / (n + 1);
    row.height = (row.height * n + w.height) / (n + 1);
    row.words.push(w);
  }

  return rows
    .sort((a, b) => a.mid - b.mid)
    .map((row) => {
      const sorted = row.words.sort((a, b) => a.x0 - b.x0);
      let line = '';
      sorted.forEach((w, i) => {
        if (i) {
          const gap = w.x0 - sorted[i - 1].x1;
          if (gap > row.height * 1.5) line += '\t';
          else if (!tight || gap > row.height * 0.16 || /\s$/.test(sorted[i - 1].text) || /^\s/.test(w.text)) line += ' ';
        }
        line += w.text.trim();
      });
      return line;
    });
}
