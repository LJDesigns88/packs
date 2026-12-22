// Screens live after the # so the site works from any folder on GitHub Pages.

import { useEffect, useState } from '../../lib/preact.js';

function plain(part) {
  try {
    return decodeURIComponent(part);
  } catch {
    return part; // a mistyped address
  }
}

export function current() {
  const path = location.hash.replace(/^#/, '') || '/';
  const [, page = '', id = ''] = path.split('?')[0].split('/').map(plain);
  return { path, page: page || 'overview', id };
}

export const href = (path) => `#${path}`;
export const go = (path, { replace } = {}) => {
  if (replace) location.replace(href(path));
  else location.hash = path;
};

export function useRoute() {
  const [route, setRoute] = useState(current);
  useEffect(() => {
    const f = () => setRoute((now) => (now.path === current().path ? now : current()));
    window.addEventListener('hashchange', f);
    f(); // the address may have changed while the page was opening
    return () => window.removeEventListener('hashchange', f);
  }, []);
  return route;
}
