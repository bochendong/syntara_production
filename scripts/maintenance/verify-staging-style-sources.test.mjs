import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import tailwind from '@tailwindcss/postcss';
import ts from 'typescript';

const root = fileURLToPath(new URL('../../', import.meta.url));
const postcss = createRequire(import.meta.resolve('@tailwindcss/postcss'))('postcss');

async function optionsFor(env) {
  const prior = process.env.SYNTARA_APP_ENV;
  try {
    if (env) process.env.SYNTARA_APP_ENV = env;
    else delete process.env.SYNTARA_APP_ENV;
    const { default: config } = await import(`../../postcss.config.mjs?${env}`);
    return config.plugins['@tailwindcss/postcss'];
  } finally {
    if (prior === undefined) delete process.env.SYNTARA_APP_ENV;
    else process.env.SYNTARA_APP_ENV = prior;
  }
}

test('non-staging builds retain Tailwind automatic discovery', async () => {
  for (const env of ['production', 'development', ''])
    assert.equal((await optionsFor(env)).base, undefined);
});

test('Tailwind scans the staging routes and their shared components', async () => {
  const options = await optionsFor('staging');
  assert.equal(options.base, path.join(root, 'app'));
  // Use the actual scanner's dependency list so brace expansion and ignore rules match the build.
  const from = path.join(root, 'app/globals.css');
  const result = await postcss([tailwind(options)]).process(readFileSync(from, 'utf8'), { from });
  const scanned = new Set(
    result.messages.filter((m) => m.type === 'dependency').map((m) => m.file),
  );

  // Next routes exposed by middleware.ts. /test/app has its own Vite stylesheet.
  const routes = [
    'layout',
    'page',
    'native-test/page',
    'native-login/page',
    'download/page',
    'store/courses/layout',
    'store/courses/page',
    'store/courses/[id]/page',
    'admin/page',
    'admin/courses/[id]/page',
  ];
  const files = new Set(routes.map((name) => path.join(root, 'app', name + '.tsx')));
  const config = ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile);
  const { options: compiler } = ts.convertCompilerOptionsFromJson(
    config.config.compilerOptions,
    root,
  );
  const missing = [];
  for (const file of files) {
    const name = path.relative(root, file).split(path.sep).join('/');
    if (name === 'app/web-layout-providers.tsx') continue;
    if (/^(app|components)\//.test(name) && !scanned.has(file)) missing.push(name);
    // Includes re-exports and literal dynamic imports without executing page code.
    for (const { fileName } of ts.preProcessFile(readFileSync(file, 'utf8'), true, true)
      .importedFiles) {
      if (!fileName.startsWith('.') && !fileName.startsWith('@/')) continue;
      const dep = ts.resolveModuleName(fileName, file, compiler, ts.sys).resolvedModule;
      if (dep && !dep.isExternalLibraryImport && /\.[jt]sx?$/.test(dep.resolvedFileName))
        files.add(path.normalize(dep.resolvedFileName));
    }
  }
  assert.ok(
    [...files].some((file) => file.startsWith(path.join(root, 'components') + path.sep)),
    'Expected shared UI imports',
  );
  assert.deepEqual(missing, [], 'Add missing shared sources to app/globals.css');
});
