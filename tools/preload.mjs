// Lists the files the app needs at the start inside index.html, so the browser gets them all at once.
// Run after adding or removing a file in js/: npm run preload
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Every file that js/app.js imports, directly or through another file. */
export async function startFiles(entry = join(root, 'js/app.js'), found = new Set()) {
  found.add(entry);
  const code = await readFile(entry, 'utf8');
  const next = [...code.matchAll(/^(?:import|export)\b[^;]*?from '(\.[^']+)';/gm), ...code.matchAll(/^import '(\.[^']+)';/gm)];
  for (const [, path] of next) {
    const file = join(dirname(entry), path);
    if (!found.has(file)) await startFiles(file, found);
  }
  return found;
}

export async function withPreloads(page) {
  const files = [...(await startFiles())].map((f) => relative(root, f)).filter((f) => f !== 'js/app.js').sort();
  const links = files.map((f) => `    <link rel="modulepreload" href="${f}" />\n`).join('');
  return page.replace(/( *<link rel="modulepreload"[^\n]*\n)*( *<script type="module" src="js\/app\.js">)/, `${links}$2`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const path = join(root, 'index.html');
  await writeFile(path, await withPreloads(await readFile(path, 'utf8')));
  console.log('index.html is up to date');
}
