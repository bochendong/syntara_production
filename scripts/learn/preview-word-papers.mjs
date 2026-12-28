/**
 * node scripts/learn/preview-word-papers.mjs /path/to/private-review-directory
 * Serve only an explicitly exported, local question bank. Keep the directory
 * outside the checkout and never include the export in Vite assets or a build.
 */
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createRequire } from 'node:module';

const root = fileURLToPath(new URL('../../apps/native/', import.meta.url));
const repo = realpathSync(resolve(root, '../..'));
const dir = realpathSync(process.argv[2]);
function read(name) {
  const path = realpathSync(join(dir, name));
  if (path.startsWith(repo + sep))
    throw new Error('Keep private review data outside the workspace');
  return JSON.parse(readFileSync(path, 'utf8'));
}
let version;
let snapshot;
function currentSnapshot() {
  const stamp = statSync(join(dir, 'prepared-papers.json')).mtimeMs;
  if (snapshot && version === stamp) return snapshot;
  const papers = new Map();
  for (const { courseTitle, problem, number } of read('prepared-papers.json')) {
    if (!papers.has(courseTitle)) papers.set(courseTitle, []);
    papers.get(courseTitle).push({ problem, number });
  }
  const courses = Array.from(papers, ([name, list]) => ({ name, count: list.length }));
  version = stamp;
  snapshot = { papers, courses };
  return snapshot;
}
currentSnapshot();
const host = '127.0.0.1',
  port = Number(process.argv[3] || 1517),
  domain = host + ':' + port;
const key = randomBytes(24).toString('hex');
const { createServer, loadConfigFromFile } = await import(
  createRequire(join(root, 'package.json')).resolve('vite')
);
const loaded = await loadConfigFromFile(
  { command: 'serve', mode: 'development' },
  join(root, 'vite.config.ts'),
  root,
);
if (!loaded) throw new Error('Native Vite configuration not found');
// This is a snapshot, never connect the staging, chat or grading bridges.
const excluded = new Set([
  'syntara-preview-identity',
  'syntara-local-preview-chat',
  'handwriting-local-grading',
]);
const server = await createServer({
  ...loaded.config,
  root,
  configFile: false,
  envFile: false,
  cacheDir: join(root, 'node_modules/.vite-papers'),
  server: {
    host,
    port,
    strictPort: true,
    cors: false,
    open: false,
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/data/bank-audit/**'] },
  },
  plugins: [
    ...(loaded.config.plugins ?? [])
      .flat(Infinity)
      .filter((plugin) => plugin && !excluded.has(plugin.name)),
    {
      name: 'word-paper-review',
      enforce: 'pre',
      apply: 'serve',
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          const url = new URL(req.url, 'http://' + domain);
          if (!['/papers', '/local-paper', '/inspect', '/local-samples'].includes(url.pathname))
            return next();
          res.setHeader('Cache-Control', 'no-store');
          res.setHeader('Referrer-Policy', 'no-referrer');
          res.setHeader('X-Frame-Options', 'SAMEORIGIN');
          if (req.headers.host !== domain || req.method !== 'GET') {
            res.writeHead(403).end();
            return;
          }
          if (url.pathname === '/papers' || url.pathname === '/inspect') {
            res.setHeader(
              'Set-Cookie',
              'paper-review=' + key + '; Path=/; HttpOnly; SameSite=Strict',
            );
            if (url.pathname === '/inspect') {
              res.setHeader('Content-Type', 'text/html; charset=utf-8');
              res.end(readFileSync(new URL('./inspect-word-papers.html', import.meta.url)));
              return;
            }
            const html = await server.transformIndexHtml(
              '/papers',
              '<!doctype html><html lang="zh"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Word · 本地题库核对</title></head><body><div id="root"></div><script type="module" src="/src/qa/paper-review.tsx"></script></body></html>',
            );
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.end(html);
            return;
          }
          if (
            req.headers['x-local-review'] !== '1' ||
            !req.headers.cookie?.split('; ').includes('paper-review=' + key) ||
            req.headers['sec-fetch-site'] !== 'same-origin'
          ) {
            res.writeHead(403).end();
            return;
          }
          if (url.pathname === '/local-samples') {
            res.setHeader('Content-Type', 'application/json');
            try {
              res.end(JSON.stringify(read('sample.json')));
            } catch {
              res.writeHead(404).end('[]');
            }
            return;
          }
          const { papers, courses } = currentSnapshot();
          const course = url.searchParams.get('course');
          const name = papers.has(course) ? course : courses[0].name;
          res.setHeader('Content-Type', 'application/json');
          const selected = papers.get(name);
          const items = url.searchParams.has('single')
            ? [selected[Number(url.searchParams.get('single')) - 1]].filter(Boolean)
            : selected;
          if (!items.length) return res.writeHead(404).end();
          res.end(
            JSON.stringify({
              courses,
              name,
              problems: items.map((item) => item.problem),
              numbers: items.map((item) => item.number),
            }),
          );
        });
      },
    },
  ],
});
await server.listen();
console.log('http://' + domain + '/papers');
