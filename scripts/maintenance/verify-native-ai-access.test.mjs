import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

// Load the browser client with a counting transport, without credentials or a platform connection.
const moduleUrl = (source) =>
  'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
const source = (file) =>
  ts.transpileModule(
    readFileSync(new URL('../../apps/native/src/' + file, import.meta.url), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } },
  ).outputText;
const api = moduleUrl(`
  export let calls = 0;
  export async function getNativePlatformCapabilities() {
    calls++;
    if (calls === 1) throw new Error('offline');
    return { available: calls > 2, capabilities: {chat: true} };
  }
  export function parseNativeSyllabus() { throw new Error('Unexpected AI invocation'); }
`);
const runtime = moduleUrl(
  'export const browserApp = true, previewChat = false, platformAvailable = () => true;',
);
const client = source('data/ai-client.ts')
  .replaceAll("'./platform-api-client'", JSON.stringify(api))
  .replaceAll("'./browser-runtime'", JSON.stringify(runtime))
  .replaceAll("'../lib/error-message'", JSON.stringify(moduleUrl(source('lib/error-message.ts'))));
const { loadPlatformAiAccess } = await import(moduleUrl(client));
const transport = await import(api);

test('a browser check shares one capability request, retries after failure and never caches a session', async () => {
  const offline = await loadPlatformAiAccess();
  assert.equal(transport.calls, 1);
  assert.equal(offline.capabilities, null);
  const disabled = await loadPlatformAiAccess();
  assert.equal(transport.calls, 2);
  assert.equal(disabled.status, 'unconfigured');
  const ready = await loadPlatformAiAccess();
  assert.equal(transport.calls, 3);
  assert.equal(ready.status, 'ready');
  assert.equal(ready.capabilities.capabilities.chat, true);
});
