/** Local, opt-in CSC108 prompt playground. No database, app accounts or remote writes. */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parseEnv, parseArgs } from 'node:util';
import { createJiti } from 'jiti';
import { build } from 'vite';

const native = fileURLToPath(new URL('../', import.meta.url));
const root = fileURLToPath(new URL('../../../', import.meta.url));
const { values } = parseArgs({
  options: {
    env: { type: 'string', default: root + '.env.local' },
    port: { type: 'string', default: '1478' },
    sample: { type: 'string' },
    quiz: { type: 'string' },
    activities: { type: 'string' },
  },
});
const port = Number(values.port);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('Invalid local port.');
const host = '127.0.0.1:' + port;
const origin = 'http://' + host;
if (process.env.DATABASE_URL || process.env.NODE_ENV === 'production')
  throw Error('Run in a local shell without a database or production environment.');

// Only serve the built QA assets. Never expose source files, environment files or provider headers.
// Vite defaults NODE_ENV to production during bundling. Keep the server in its original mode.
const nodeEnv = process.env.NODE_ENV;
const jiti = createJiti(import.meta.url, { alias: { '@': root } });
const { pythonRuntimePlugin } = await jiti.import(native + 'python-runtime-plugin.ts');
const bundle = await build({
  root: native,
  plugins: [pythonRuntimePlugin()],
  configFile: false,
  envFile: false,
  publicDir: false,
  logLevel: 'error',
  esbuild: { jsx: 'automatic' },
  define: { 'import.meta.env.VITE_SYNTARA_WEB_APP': '"1"', 'process.env.NODE_ENV': '"production"' },
  build: {
    write: false,
    lib: { entry: native + 'qa/live-chat.tsx', name: 'LiveChat', formats: ['iife'] },
  },
});
if (nodeEnv === undefined) delete process.env.NODE_ENV;
else process.env.NODE_ENV = nodeEnv;
const files = new Map();
for (const item of [bundle].flat().flatMap((entry) => entry.output)) {
  if (item.type === 'chunk') files.set('/app.js', ['text/javascript', item.code]);
  else if (item.fileName.endsWith('.css')) files.set('/app.css', ['text/css', item.source]);
  else if (
    item.type === 'asset' &&
    (item.fileName.startsWith('python-runtime/') ||
      item.fileName.startsWith('assets/python-debug.worker-'))
  ) {
    const type = item.fileName.endsWith('.wasm')
      ? 'application/wasm'
      : item.fileName.endsWith('.json')
        ? 'application/json'
        : item.fileName.endsWith('.zip')
          ? 'application/zip'
          : 'text/javascript';
    files.set('/' + item.fileName, [type, item.source]);
  }
}
if (!files.has('/app.js') || !files.has('/app.css')) throw Error('Missing live chat assets');
files.set('/', [
  'text/html',
  '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CSC 108 · 实时对话</title><link rel="stylesheet" href="/app.css"><div id="root"></div><script src="/app.js"></script></html>',
]);

const env = process.env.OPENAI_API_KEY ? process.env : parseEnv(await readFile(values.env, 'utf8'));
for (const key of ['OPENAI_API_KEY', 'OPENAI_BASE_URL', 'DEFAULT_MODEL', 'OPENAI_MODELS'])
  if (env[key]) process.env[key] = env[key];
if (!process.env.OPENAI_API_KEY) throw Error('Missing local OpenAI configuration.');
const { nativeChatRequestSchema } = await jiti.import(root + 'features/native-ai/server/schema.ts');
const { runNativeChat } = await jiti.import(root + 'features/native-ai/server/run-chat.ts');
async function loadRecording(path) {
  const sample = path ? JSON.parse(await readFile(path, 'utf8')) : null;
  if (
    sample &&
    (!sample.answer?.text || !sample.answer?.metadata?.model || !sample.input?.messages)
  )
    throw Error('Expected a recorded chat response.');
  return ['application/json', JSON.stringify(sample)];
}
files.set('/sample.json', await loadRecording(values.sample));
if (values.quiz) {
  files.set('/quiz', files.get('/'));
  files.set('/quiz.json', await loadRecording(values.quiz));
}

if (values.activities) {
  files.set('/activities', files.get('/'));
  files.set('/activities.json', await loadRecording(values.activities));
}
let busy = false;
const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; font-src data:; img-src data:; frame-ancestors 'none'; base-uri 'none'",
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  const fail = (status, message) => {
    if (res.headersSent) {
      res.destroy();
      return;
    }
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { message } }));
  };
  if (
    req.headers.host !== host ||
    (req.url !== '/' &&
      req.url !== '/quiz' &&
      req.url !== '/activities' &&
      !['same-origin', 'none', undefined].includes(req.headers['sec-fetch-site']))
  )
    return fail(403, '仅限本机预览。');
  const file = files.get(req.url);
  if (file && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': file[0].startsWith('text/') ? file[0] + '; charset=utf-8' : file[0],
    });
    return res.end(file[1]);
  }
  if (
    !['/api/native/v2/chat', '/api/native/v1/transcriptions'].includes(req.url) ||
    req.method !== 'POST'
  )
    return fail(404, '没有此接口。');
  if (req.headers.origin !== origin || !req.headers['content-type']?.startsWith('application/json'))
    return fail(403, '仅允许本页发送。');
  if (busy) return fail(429, '上一条请求仍在运行。');
  busy = true;
  const abort = new AbortController();
  res.once('close', () => abort.abort());
  try {
    const chunks = [];
    let bytes = 0;
    for await (const chunk of req) {
      bytes += chunk.length;
      if (bytes > 4 * 1024 * 1024) return fail(413, '对话过长，请新建对话。');
      chunks.push(chunk);
    }
    const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (req.url === '/api/native/v1/transcriptions') {
      if (
        typeof payload.dataBase64 !== 'string' ||
        !payload.dataBase64 ||
        !/^audio\//.test(payload.mimeType)
      )
        return fail(400, '请检查录音格式。');
      const { transcribeAudio } = await jiti.import(root + 'lib/audio/asr-providers.ts');
      const result = await transcribeAudio(
        {
          providerId: 'openai-whisper',
          language: 'auto',
          apiKey: process.env.OPENAI_API_KEY,
          baseUrl: process.env.OPENAI_BASE_URL,
        },
        Buffer.from(payload.dataBase64, 'base64'),
      );
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ text: result.text }));
    }
    const parsed = nativeChatRequestSchema.safeParse({
      interaction: payload.interaction,
      images: payload.images,
      supportsActivities: true,
      requestId: payload.requestId,
      messages: payload.messages,
      surface: 'desktop',
      scope: 'course',
      course: { name: 'UTSG CSC 108', code: 'CSC108', language: 'zh-CN' },
      supportsSelectionSort: true,
      supportsInlineQuiz: true,
      context: {
        workspace: payload.context?.workspace?.results?.length
          ? { access: 'read', results: payload.context.workspace.results }
          : undefined,
      },
    });
    if (
      !parsed.success ||
      parsed.data.messages.at(-1).role !== 'user' ||
      !parsed.data.messages.at(-1).text.trim()
    )
      return fail(400, '请检查问题和对话长度。');
    const request = new Request(origin + req.url, {
      method: 'POST',
      headers: { 'x-response-strength': 'medium' },
      signal: AbortSignal.any([abort.signal, AbortSignal.timeout(150000)]),
    });
    const stream = await runNativeChat(request, parsed.data);
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'X-Request-Id': parsed.data.requestId,
    });
    res.flushHeaders();
    // runNativeChat emits one complete SSE event per chunk. Provider errors may contain private details.
    for await (const chunk of stream) {
      if (abort.signal.aborted) break;
      if (new TextDecoder().decode(chunk).startsWith('event: error')) {
        res.write(
          'event: error\ndata: {"error":{"message":"模型请求失败，请检查本机配置和网络。"}}\n\n',
        );
        break;
      }
      res.write(chunk);
    }
    res.end();
  } catch (error) {
    if (!res.destroyed)
      fail(error instanceof SyntaxError ? 400 : 502, '无法完成请求，请检查本机模型配置。');
  } finally {
    busy = false;
  }
});
server.listen(port, '127.0.0.1', () => console.log('Syntara · CSC 108 · ' + origin + '/'));
