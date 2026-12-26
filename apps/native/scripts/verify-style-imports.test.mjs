import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { preprocessCSS, resolveConfig } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
const config = await resolveConfig({ root, configFile: false, envFile: false }, 'build');

async function checkEntry(name, cascade) {
  const directory = resolve(root, 'src', name);
  const entry = directory + '.css';
  const source = readFileSync(entry, 'utf8');
  const modules = readdirSync(directory)
    .filter((file) => file.endsWith('.css'))
    .map((file) => resolve(directory, file));
  const { code, deps } = await preprocessCSS(source, entry, config);

  assert.deepEqual(new Set([...deps].map((file) => resolve(file))), new Set(modules));
  assert.doesNotMatch(code, /@import\b/);
  // Vite deduplicates repeated imports, so also check the entry itself.
  assert.equal(source.match(/@import\b/g)?.length, modules.length);
  let previous = -1;
  for (const file of cascade) {
    const position = source.indexOf('/' + file + '.css');
    assert.ok(position > previous, file + ' missing or out of cascade order in ' + name);
    previous = position;
  }
}

test('global styles apply phone and split-view overrides after the workspace layout', () =>
  checkEntry('styles', [
    'workspace-sidebar',
    'web-parity',
    'phone-chat',
    'phone-drawer',
    'phone-interactions',
    'split-workspace',
    'learning-tabs',
  ]));

test('course styles apply the wide problem bank sidebar after the chapter layout', () =>
  checkEntry('components/course-pages', [
    'problem-bank-list',
    'problem-bank-layout',
    'problem-bank-sidebar',
  ]));
