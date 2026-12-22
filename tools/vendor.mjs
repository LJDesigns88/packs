// Copies the third-party libraries this site needs into /lib and /assets/fonts.
// Only needed when updating a library: npm install, then npm run vendor.
import { build } from 'esbuild';
import { copyFile, cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const mod = (...p) => join(root, 'node_modules', ...p);
const lib = (...p) => join(root, 'lib', ...p);

await mkdir(lib('tesseract'), { recursive: true });
await mkdir(lib('pdfjs'), { recursive: true });
await mkdir(join(root, 'assets/fonts'), { recursive: true });
await mkdir(join(root, 'js/ui'), { recursive: true });

const used = new Set(); // every package that ends up inside the site
const bundle = async (contents, outfile) => {
  const { metafile } = await build({
    stdin: { contents, resolveDir: root },
    bundle: true,
    format: 'esm',
    minify: true,
    platform: 'browser',
    target: 'es2020',
    legalComments: 'none',
    metafile: true,
    outfile,
  });
  for (const path of Object.keys(metafile.inputs)) used.add(path.match(/node_modules\/((?:@[^/]+\/)?[^/]+)/)?.[1]);
  used.delete(undefined);
};

// UI runtime: Preact + htm (templates without a build step).
await bundle(
  `import { h, render, Fragment, createContext } from 'preact';
   import htm from 'htm';
   export * from 'preact/hooks';
   export const html = htm.bind(h);
   export { h, render, Fragment, createContext };`,
  lib('preact.js'),
);

// QR code for connecting a phone.
await bundle(`export { encode } from 'uqr';`, lib('qr.js'));

// Official Anthropic SDK, loaded only when Claude reads a receipt.
await bundle(`export { default as Anthropic } from '@anthropic-ai/sdk';`, lib('anthropic.js'));

// Text reader for photos and screenshots (runs on the device).
await copyFile(mod('tesseract.js/dist/tesseract.esm.min.js'), lib('tesseract/tesseract.js'));
await copyFile(mod('tesseract.js/dist/worker.min.js'), lib('tesseract/worker.js'));
await copyFile(
  mod('tesseract.js-core/tesseract-core-simd-lstm.wasm.js'),
  lib('tesseract/core-simd-lstm.wasm.js'),
);
await copyFile(
  mod('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'),
  lib('tesseract/eng.traineddata.gz'),
);

// PDF reader. The legacy build supports older phones too.
await copyFile(mod('pdfjs-dist/legacy/build/pdf.min.mjs'), lib('pdfjs/pdf.min.mjs'));
await copyFile(mod('pdfjs-dist/legacy/build/pdf.worker.min.mjs'), lib('pdfjs/pdf.worker.min.mjs'));
await cp(mod('pdfjs-dist/standard_fonts'), lib('pdfjs/fonts'), { recursive: true });
await cp(mod('pdfjs-dist/wasm'), lib('pdfjs/wasm'), {
  recursive: true,
  filter: (path) => !/quickjs|nowasm/i.test(path),
});

// Inter is only downloaded on devices that don't have Apple's San Francisco.
await copyFile(
  mod('@fontsource-variable/inter/files/inter-latin-opsz-normal.woff2'),
  join(root, 'assets/fonts/inter.woff2'),
);

// Only the icons the site uses, as plain path data.
const icons = {
  overview: 'gauge', orders: 'package', sales: 'tag', stock: 'layers', restock: 'calendar-clock', data: 'chart-no-axes-column',
  settings: 'settings', more: 'ellipsis', plus: 'plus', minus: 'minus', search: 'search', close: 'x', right: 'chevron-right',
  left: 'chevron-left', down: 'chevron-down', updown: 'chevrons-up-down', upload: 'upload', camera: 'camera', image: 'image',
  file: 'file-text', scan: 'scan-text', check: 'check', done: 'circle-check', trash: 'trash-2', edit: 'pencil', move: 'arrow-right-left',
  truck: 'truck', cloud: 'cloud-check', offline: 'cloud-off', trouble: 'cloud-alert', download: 'download', copy: 'copy', qr: 'qr-code',
  warning: 'triangle-alert', undo: 'undo-2', external: 'external-link', store: 'store', key: 'key-round', count: 'clipboard-check',
  table: 'table-2', sync: 'refresh-cw', history: 'history', phone: 'smartphone', remind: 'calendar-plus', repeat: 'repeat', eye: 'maximize-2',
};
const inner = async (name) =>
  (await readFile(mod('lucide-static/icons', `${name}.svg`), 'utf8'))
    .replace(/<!--[\s\S]*?-->/, '')
    .replace(/^[\s\S]*?<svg[\s\S]*?>/, '')
    .replace('</svg>', '')
    .replace(/\s*\n\s*/g, '')
    .replace(/ \/>/g, '/>');
const paths = await Promise.all(Object.entries(icons).map(async ([key, name]) => `  ${key}: '${await inner(name)}',`));
await writeFile(
  join(root, 'js/ui/icon-paths.js'),
  `// Made by tools/vendor.mjs from Lucide icons (ISC license, lucide.dev).\nexport const PATHS = {\n${paths.join('\n')}\n};\n`,
);

// The licenses ask that their text stays with the code, so all of them go into one file.
const readJSON = async (path) => JSON.parse(await readFile(path, 'utf8'));
const insideTesseract = ['bmp-js', 'idb-keyval', 'is-url', 'regenerator-runtime', 'wasm-feature-detect', 'zlibjs'];
for (const name of ['tesseract.js', 'tesseract.js-core', '@tesseract.js-data/eng', ...insideTesseract, 'pdfjs-dist', '@fontsource-variable/inter', 'lucide-static']) used.add(name);

const list = [];
const texts = new Map(); // license text: the packages that use exactly that text
for (const name of [...used].sort()) {
  const pkg = await readJSON(mod(name, 'package.json'));
  const file = (await readdir(mod(name))).find((f) => /^licen[cs]e(-mit)?(\.\w+)?$/i.test(f));
  const text = file ? (await readFile(mod(name, file), 'utf8')).trim() : `${pkg.license} license. See https://www.npmjs.com/package/${name}`;
  list.push(`${name} ${pkg.version} (${pkg.license})`);
  texts.set(text, [...(texts.get(text) || []), name]);
}
texts.set((await readFile(mod('tesseract.js/dist/worker.min.js.LICENSE.txt'), 'utf8')).trim(), ['Also inside lib/tesseract/worker.js']);
const line = '='.repeat(72);
await writeFile(
  lib('LICENSES.txt'),
  `Free libraries inside this site, copied here by tools/vendor.mjs.\nThe fonts and image readers for PDFs have theirs in lib/pdfjs.\n\n${list.join('\n')}\n${[...texts].map(([text, names]) => `\n${line}\n${names.join(', ')}\n${line}\n\n${text}\n`).join('')}`,
);
console.log(list.join('\n'));
