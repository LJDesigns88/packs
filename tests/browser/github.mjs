// A stand-in for the parts of GitHub that sync uses. Follows docs.github.com/en/rest/repos/contents.
import { createHash } from 'node:crypto';

const BIG = 1024 * 1024;
const shaOf = (bytes) => createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
// The only headers a web page may send to api.github.com without the browser blocking it.
const ALLOWED = ['authorization', 'content-type', 'if-match', 'if-modified-since', 'if-none-match', 'if-unmodified-since', 'x-requested-with'];
const NORMAL = /^(accept|accept-language|user-agent|referer|origin|sec-.*|host|connection|content-length|cache-control|pragma|accept-encoding|dnt|priority|:.*)$/;

export class FakeGitHub {
  constructor() {
    this.repos = {};
    this.keys = {};
    this.log = [];
    this.odd = [];
    this.trouble = null; // (method, path) => null | 'offline' | { status, message, headers }
    this.beforeSave = null; // runs once, just before the next save is handled
    this.hold = null; // (method, path) => a promise to wait for before the answer arrives
  }

  repo(name, { open = false } = {}) {
    this.repos[name] = { open, files: {} };
    return this;
  }
  key(key, repos, { write = true } = {}) {
    this.keys[key] = { login: repos[0].split('/')[0], repos, write };
    return this;
  }
  put(repo, path, content) {
    const bytes = Buffer.isBuffer(content) ? content : Buffer.from(content);
    const sha = shaOf(bytes);
    this.repos[repo].files[path] = { bytes, sha };
    return sha;
  }
  data(repo) {
    const file = this.repos[repo].files['data.json'];
    return file && JSON.parse(file.bytes.toString('utf8'));
  }
  count(method, part = '') {
    return this.log.filter((l) => l.startsWith(`${method} `) && l.includes(part)).length;
  }

  async attach(context) {
    await context.route('https://api.github.com/**', (route) => this.handle(route));
  }

  async handle(route) {
    const request = route.request();
    const method = request.method();
    const path = decodeURIComponent(new URL(request.url()).pathname);
    const headers = request.headers();
    const answer = (status, body, extra = {}) =>
      route.fulfill({
        status,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-expose-headers': 'ETag, Link, Retry-After, X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset',
          'content-type': Buffer.isBuffer(body) ? 'application/vnd.github.raw+json; charset=utf-8' : 'application/json; charset=utf-8',
          ...extra,
        },
        body: Buffer.isBuffer(body) ? body : body === undefined ? '' : JSON.stringify(body),
      });
    if (method === 'OPTIONS') {
      return answer(204, undefined, { 'access-control-allow-headers': ALLOWED.join(', '), 'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE' });
    }
    this.log.push(`${method} ${path}`);
    for (const name of Object.keys(headers)) if (!ALLOWED.includes(name) && !NORMAL.test(name)) this.odd.push(name);

    await this.hold?.(method, path);
    const trouble = this.trouble?.(method, path);
    if (trouble === 'offline') return route.abort('internetdisconnected');
    if (trouble) return answer(trouble.status, { message: trouble.message || 'Trouble' }, trouble.headers);

    const key = this.keys[(headers.authorization || '').replace('Bearer ', '')];
    if (!key) return answer(401, { message: 'Bad credentials' });
    if (path === '/user') return answer(200, { login: key.login });
    const [, , owner, name, area, ...rest] = path.split('/');
    const full = `${owner}/${name}`;
    const repo = key.repos.includes(full) && this.repos[full];
    if (!repo) return answer(404, { message: 'Not Found' });
    if (!area) return answer(200, { full_name: full, private: !repo.open });

    const raw = headers.accept.includes('raw');
    if (area === 'git') {
      const file = Object.values(repo.files).find((f) => f.sha === rest[1]);
      return file ? answer(200, raw ? file.bytes : { content: file.bytes.toString('base64') }) : answer(404, { message: 'Not Found' });
    }

    const at = rest.join('/');
    if (method === 'GET') {
      const file = repo.files[at];
      if (!file) return answer(404, { message: Object.keys(repo.files).length ? 'Not Found' : 'This repository is empty.' });
      const etag = `W/"${createHash('sha256').update(file.sha + headers.accept).digest('hex')}"`;
      if (headers['if-none-match'] === etag) return answer(304, undefined, { etag });
      if (raw) return answer(200, file.bytes, { etag });
      const small = file.bytes.length <= BIG;
      const content = small ? file.bytes.toString('base64').replace(/.{60}/g, '$&\n') : '';
      return answer(200, { type: 'file', name: at.split('/').pop(), path: at, sha: file.sha, size: file.bytes.length, encoding: small ? 'base64' : 'none', content }, { etag });
    }
    if (method === 'PUT') {
      if (!key.write) return answer(403, { message: 'Resource not accessible by personal access token' });
      const first = this.beforeSave;
      this.beforeSave = null;
      await first?.();
      const { message, content, sha } = JSON.parse(request.postData());
      const old = repo.files[at];
      if (!message) return answer(422, { message: 'Invalid request.\n\n"message" wasn\'t supplied.' });
      if (old && !sha) return answer(422, { message: 'Invalid request.\n\n"sha" wasn\'t supplied.' });
      if (old && sha !== old.sha) return answer(409, { message: `${at} does not match ${sha}` });
      const next = this.put(full, at, Buffer.from(content, 'base64'));
      return answer(old ? 200 : 201, { content: { path: at, sha: next }, commit: { sha: shaOf(Buffer.from(String(Math.random()))) } });
    }
    return answer(404, { message: 'Not Found' });
  }
}
