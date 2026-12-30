// Vite emits the entry script, module preloads and stylesheets in index.html.
// A metadata hint (e.g. the Word worker) isn't a request on first paint.
export function nativeEntryAssets(html) {
  const paths = html.matchAll(
    /<(?:script|link)\b[^>]*?\s(?:src|href)=["']\/native-web\/assets\/([\w.-]+\.(?:m?js|css))["']/g,
  );
  return new Set(Array.from(paths, (match) => match[1]));
}

// Follow static links from each boot phase. Lazy editors, activities and
// individual language grammars must not become startup assets.
export function nativeStartupAssets(manifest) {
  const roots = ['index.html', 'src/data/browser-repository.ts'];
  const workspace = manifest['index.html'].dynamicImports?.find((key) =>
    manifest[key].file.startsWith('assets/workspace-entry-'),
  );
  if (!workspace) throw new Error('Missing deferred web workspace');
  return staticAssets(manifest, [...roots, workspace]);
}

// These panels used to be in the initial download. Keep their compressed
// representations (and shared dependencies) without preloading the panels.
export function nativeTransferAssets(manifest) {
  const assets = nativeStartupAssets(manifest);
  // Shared dynamic entries can have generated manifest keys.
  const panels = Object.keys(manifest).filter((id) =>
    /^assets\/(?:CourseWorkspace|CourseFiles|AdminPage|StorePage|ChatRichText|problem-rich-text)-[\w-]{8}\.js$/.test(
      manifest[id].file,
    ),
  );
  for (const name of staticAssets(manifest, panels)) assets.add(name);
  return assets;
}

function staticAssets(manifest, roots) {
  const visited = new Set(roots);
  const assets = new Set();
  for (const id of visited) {
    const chunk = manifest[id];
    if (!chunk) throw new Error('Missing web startup entry ' + id);
    for (const dependency of chunk.imports ?? []) visited.add(dependency);
    for (const file of [chunk.file, ...(chunk.css ?? [])]) {
      if (file.startsWith('assets/')) assets.add(file.slice('assets/'.length));
    }
  }
  return assets;
}

export function shouldCompressNativeAsset(name, size, entry) {
  if (!/^\w[\w.-]*-[\w-]{8}\.(?:m?js|css)$/.test(name)) return false;
  if (/\.m?js$/.test(name) && size >= 500_000) return true;
  return size >= 1_024 && entry.has(name);
}
