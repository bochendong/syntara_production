import { fileURLToPath } from 'node:url';

// The hosted App has its own Vite stylesheet. For staging, scan Next routes
// plus their shared UI sources in globals.css. Keep full discovery elsewhere.
const staging = process.env.SYNTARA_APP_ENV === 'staging';
const config = {
  plugins: {
    '@tailwindcss/postcss': staging
      ? { base: fileURLToPath(new URL('./app', import.meta.url)) }
      : {},
  },
};

export default config;
