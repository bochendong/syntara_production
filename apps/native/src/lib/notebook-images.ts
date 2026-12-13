import type { LocalAsset, LocalNotebookDocument, LocalNotebookPage } from '../domain/models';

export type AssetImageSource = string | LocalAsset;

export function dataUrl(asset: LocalAsset): string | null {
  return asset.dataBase64 ? `data:${asset.mimeType};base64,${asset.dataBase64}` : null;
}

function assetSource(asset: LocalAsset): AssetImageSource | null {
  return dataUrl(asset) ?? (asset.storagePath ? asset : null);
}

function normalizedPath(value: string): string {
  try {
    return /^https?:\/\//i.test(value) ? new URL(value).pathname : value.split(/[?#]/, 1)[0];
  } catch {
    return value;
  }
}

export function assetResolver(assets: LocalAsset[]): (source: string) => AssetImageSource | null {
  const byPath = new Map<string, LocalAsset>();
  for (const asset of assets) byPath.set(asset.path, asset);
  return (source) => {
    if (source.startsWith('data:')) return source;
    const asset = byPath.get(source) ?? byPath.get(normalizedPath(source));
    return asset ? assetSource(asset) : null;
  };
}

function collectImageSources(
  value: unknown,
  output: string[],
  key = '',
  visited = new Set<unknown>(),
): void {
  if (typeof value === 'string') {
    const normalizedKey = key.toLowerCase();
    if (
      normalizedKey === 'src' ||
      normalizedKey === 'image' ||
      normalizedKey === 'imageurl' ||
      normalizedKey === 'imagepath'
    ) {
      const trimmed = value.trim();
      if (trimmed && !output.includes(trimmed)) output.push(trimmed);
    }
    return;
  }
  if (!value || typeof value !== 'object' || visited.has(value)) return;
  visited.add(value);
  if (Array.isArray(value)) {
    for (const item of value) collectImageSources(item, output, key, visited);
    return;
  }
  for (const [childKey, child] of Object.entries(value)) {
    collectImageSources(child, output, childKey, visited);
  }
}

export function pageImageSource(
  document: LocalNotebookDocument,
  page: LocalNotebookPage,
  resolveAsset: ReturnType<typeof assetResolver>,
) {
  const assetById = new Map(document.assets.map((asset) => [asset.id, asset]));
  const linkedSources = document.pageAssets
    .filter((link) => link.pageId === page.id)
    .sort((left, right) => left.order - right.order)
    .flatMap((link) => {
      const asset = assetById.get(link.assetId);
      const source = asset ? assetSource(asset) : null;
      return source ? [source] : [];
    });
  const embeddedSources: string[] = [];
  collectImageSources(page.content, embeddedSources);
  const imageSources = [
    ...linkedSources,
    ...embeddedSources.flatMap((source) => {
      const resolved = resolveAsset(source);
      return resolved ? [resolved] : [];
    }),
  ];
  return imageSources[0];
}
