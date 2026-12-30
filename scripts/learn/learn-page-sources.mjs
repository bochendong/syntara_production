import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

// Page-wide exclusions must also cover the hooks and panels reachable from the entry.
export function readLearnPageSources() {
  const sources = new Map();
  const workspace = 'components/learn/workspace/';

  function visit(file) {
    if (sources.has(file)) return;
    const source = readFileSync(file, 'utf8');
    sources.set(file, source);
    for (const { fileName } of ts.preProcessFile(source).importedFiles) {
      if (!fileName.startsWith('.') && !fileName.startsWith('@/')) continue;
      const target = fileName.startsWith('@/')
        ? fileName.slice(2)
        : path.posix.join(path.posix.dirname(file), fileName);
      if (!target.startsWith(workspace)) continue;
      const modulePath = [target + '.ts', target + '.tsx'].find(existsSync);
      if (modulePath) visit(modulePath);
    }
  }

  visit('components/learn/learn-page-client.tsx');
  return sources;
}
