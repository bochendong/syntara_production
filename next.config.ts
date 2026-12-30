import type { NextConfig } from 'next';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const immutable = 'public, max-age=31536000, immutable';
const range = [{ type: 'header' as const, key: 'range' }];
function nativeWeb() {
  return (
    process.env.SYNTARA_APP_ENV === 'staging' &&
    process.env.SYNTARA_NATIVE_ACCESS_POLICY === 'google-test'
  );
}

// Only negotiate files produced together by this build. Missing or stale
// fingerprints must not get a Content-Encoding header on an HTML error.
function compressedAssets() {
  const dir = join(process.cwd(), 'public/native-web/assets');
  if (!nativeWeb() || !existsSync(dir)) return [];
  const names = readdirSync(dir).filter(
    (name) =>
      /^\w[\w.-]*-[\w-]{8}\.(?:m?js|css)$/.test(name) && existsSync(join(dir, name + '.br')),
  );
  return names.map((name) => ({
    source: '/native-web/assets/' + name,
    // Prefer Brotli only when explicitly accepted at full weight. Leave
    // lower qualities, range requests and other encodings to Next.
    has: [
      {
        type: 'header' as const,
        key: 'accept-encoding',
        value: String.raw`(?:.*,)?\s*[bB][rR]\s*(?:;\s*[qQ]=1(?:\.0{0,3})?\s*)?(?:,.*)?`,
      },
    ],
    missing: range,
  }));
}

const nextConfig: NextConfig = {
  // App Router Strict Mode replays mount effects in development. That doubles
  // every authenticated /learn request against the remote Railway database and
  // makes localhost substantially slower than production.
  reactStrictMode: false,
  async headers() {
    // Match the build gate in scripts/deploy/build-native-web.mjs. The HTML entry
    // must revalidate so it can point clients to a new set of Vite assets.
    if (!nativeWeb()) return [];
    return [
      {
        source: String.raw`/native-web/assets/:file(\w[\w.-]*-[\w-]{8}\.(?:m?js|css|woff2?|ttf|otf|png|webp)$)`,
        headers: [{ key: 'Cache-Control', value: immutable }],
      },
      ...compressedAssets().flatMap((rule) => [
        { source: rule.source, headers: [{ key: 'Vary', value: 'Accept-Encoding' }] },
        {
          source: rule.source,
          has: range,
          headers: [{ key: 'Cache-Control', value: immutable + ', no-transform' }],
        },
        {
          ...rule,
          headers: [
            { key: 'Content-Encoding', value: 'br' },
            {
              key: 'Content-Type',
              value: rule.source.endsWith('.css')
                ? 'text/css; charset=utf-8'
                : 'application/javascript; charset=utf-8',
            },
          ],
        },
      ]),
    ];
  },
  async rewrites() {
    return {
      beforeFiles: compressedAssets().map((rule) => ({
        ...rule,
        destination: rule.source + '.br',
      })),
      afterFiles: [],
      fallback: [],
    };
  },
  transpilePackages: ['mathml2omml', 'pptxgenjs'],
  serverExternalPackages: ['@napi-rs/canvas', 'pyodide', 'quickjs-emscripten', '@mathjax/src'],
  webpack(config, { isServer, webpack }) {
    // Tailwind discovers a different source tree on staging. A cached build
    // must not carry those selectors across environments (or config edits).
    if (config.cache?.type === 'filesystem') {
      const scope = process.env.SYNTARA_APP_ENV === 'staging' ? 'staging' : 'full';
      config.cache.version = `${config.cache.version ?? ''}|tailwind-${scope}`;
      config.cache.buildDependencies = {
        ...config.cache.buildDependencies,
        postcss: [join(process.cwd(), 'postcss.config.mjs')],
      };
    }
    if (!isServer) {
      config.plugins.push(
        new webpack.NormalModuleReplacementPlugin(/^node:/, (resource: { request: string }) => {
          resource.request = resource.request.replace(/^node:/, '');
        }),
      );
      config.resolve.alias = {
        ...(config.resolve.alias || {}),
        'node:assert': false,
        'node:crypto': false,
        'node:fs': false,
        'node:path': false,
        'node:stream': false,
        'node:zlib': false,
      };
      config.resolve.fallback = {
        ...(config.resolve.fallback || {}),
        assert: false,
        crypto: false,
        fs: false,
        path: false,
        stream: false,
        zlib: false,
      };
    }
    return config;
  },
  outputFileTracingExcludes: {
    '/*': ['./assets/**/*', './OpenMAIC-org/**/*', './public/generated-notebooks/**/*'],
  },
  outputFileTracingIncludes: {
    '/api/native/v1/import-docs/*': [
      './docs/api/ai-course-problem-upload.md',
      './docs/api/course-problem-import-transport.md',
      './docs/api/problem-import-agent-blind-test.md',
      './docs/api/problem-import-cross-subject-blind-test.md',
      './docs/api/problem-import-frozen-holdout.md',
    ],
    // The Python fallback loads its WASM and standard library inside a worker;
    // those files are not visible to Next's static dependency tracing.
    '/api/courses/*/problems': ['./node_modules/pyodide/*'],
    '/api/courses/*/problems/**': ['./node_modules/pyodide/*'],
    '/api/notebooks/*/problems': ['./node_modules/pyodide/*'],
    '/api/notebooks/*/problems/**': ['./node_modules/pyodide/*'],
    '/api/teacher/courses/*/sources/*/process': ['./node_modules/pyodide/*'],
    '/api/quiz-code-run': ['./node_modules/pyodide/*'],
    '/api/native/v1/course-code-preflight': ['./node_modules/pyodide/*'],
    '/*': [
      './node_modules/.pnpm/@prisma+client*/node_modules/.prisma/client/**/*',
      './node_modules/@fontsource/noto-sans-sc/files/noto-sans-sc-chinese-simplified-400-normal.woff2',
      './lib/generation/prompts/**/*.md',
    ],
  },
  experimental: {
    proxyClientMaxBodySize: '200mb',
  },
};

export default nextConfig;
