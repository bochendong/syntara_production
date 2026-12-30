import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';

// app/page.tsx renders the 2D landing on staging. Only the 3D home embeds
// this demo. Clear Vite's generated output if a checkout switched environments.
if (process.env.SYNTARA_APP_ENV === 'staging' && !process.argv.includes('--force')) {
  rmSync(new URL('../../public/home-showcase/', import.meta.url), { recursive: true, force: true });
  console.log('Home showcase: skipped on staging.');
  process.exit(0);
}

const result = spawnSync(
  'pnpm',
  ['--filter', '@syntara/native', 'exec', 'vite', 'build', '--config', 'vite.showcase.config.ts'],
  {
    stdio: 'inherit',
    env: {
      ...process.env,
      VITE_SYNTARA_SHOWCASE: '1',
      VITE_SYNTARA_WEB_APP: '0',
      VITE_SYNTARA_CHANNEL: 'development',
      SYNTARA_QA_CHAT_CREDENTIAL_FILE: '',
    },
  },
);
process.exit(result.status ?? 1);
