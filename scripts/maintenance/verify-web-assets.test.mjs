import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = fileURLToPath(new URL('../../', import.meta.url));

test('staging skips the 3D demo and drops only its generated directory on a reused build', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'syntara-web-build-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const script = 'scripts/deploy/build-home-showcase.mjs';
  const emptyPath = path.join(dir, 'empty-path');
  for (const folder of ['scripts/deploy', 'public/native-web', 'public/home-showcase/assets'])
    await mkdir(path.join(dir, folder), { recursive: true });
  await copyFile(path.join(root, script), path.join(dir, script));
  await writeFile(path.join(dir, 'public/home-showcase/assets/old.js'), 'stale');
  const app = path.join(dir, 'public/native-web/index.html');
  await writeFile(app, 'App');
  // Empty PATH prevents an accidental Vite invocation from starting a real build.
  await mkdir(emptyPath);
  for (let i = 0; i < 2; i++) {
    execFileSync(process.execPath, [script], {
      cwd: dir,
      env: { ...process.env, SYNTARA_APP_ENV: 'staging', PATH: emptyPath },
    });
    await assert.rejects(realpath(path.join(dir, 'public/home-showcase')), { code: 'ENOENT' });
    assert.equal(await readFile(app, 'utf8'), 'App');
  }
});

test('legacy background paths still resolve to the shared slides on disk', async () => {
  const photos = ['cinematic-stage', 'magazine-courtyard', 'product-launch-dark'];
  const aliases = [
    ...[
      'city-strategy-photo',
      'dark-tech-neural',
      'forest-path-photo',
      'lecture-hall-photo',
      'science-lab-photo',
      'workspace-desk-photo',
    ].map((name) => ['course_background/' + name, name]),
    ...photos.map((name) => ['course_background/' + name, name + '-photo']),
    ...[...photos, 'academic-blueprint'].map((name) => [
      'slide-backgrounds/' + name,
      name + '-photo',
    ]),
  ];
  for (const [legacy, shared] of aliases) {
    const target = path.join(root, 'public/slide-backgrounds', shared + '.png');
    assert.equal(
      await realpath(path.join(root, 'public', legacy + '.png')),
      await realpath(target),
    );
    assert.equal((await sharp(target).metadata()).format, 'png');
  }
});

test('the course texture and login use small WebP assets', async () => {
  const native = path.join(root, 'apps/native/src');
  for (const [name, width, height, limit, transparent, component] of [
    ['course-hover-glass-v1', 1200, 400, 200_000, true, 'chat-visual-hierarchy.css'],
    ['login', 1586, 992, 250_000, false, 'NativeAccountControl.tsx'],
  ]) {
    const file = name + '.webp';
    const bytes = await readFile(path.join(native, 'assets', file));
    assert.ok(bytes.length <= limit, file);
    const meta = await sharp(bytes).metadata();
    assert.deepEqual(
      [meta.format, meta.width, meta.height, meta.hasAlpha],
      ['webp', width, height, transparent],
    );
    const source = await readFile(path.join(native, 'components', component), 'utf8');
    assert.ok(source.includes('../assets/' + file), component);
  }
});

test('the compact default avatar keeps its original texture', async () => {
  const icon = await readFile(path.join(root, 'apps/native/src/assets/icons/default-avatar.webp'));
  const original = await sharp(
    path.join(root, 'public/avatars/marble-collection-v1/R01.webp'),
  ).metadata();
  const scaled = await sharp(icon).metadata();
  assert.ok(icon.length < 12_000 && original.width >= 512);
  assert.deepEqual([scaled.width, scaled.height, scaled.hasAlpha], [128, 128, original.hasAlpha]);
});
