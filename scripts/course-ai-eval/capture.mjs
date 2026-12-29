import { createHash } from 'node:crypto';
import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { digest, validateCapturePlan } from './assessment.mjs';

export const resultPath = (dir, id) => join(dir, 'case-' + id + '.json');
export const videoPath = (dir, id) => join(dir, 'clip-' + id + '.mp4');

function localFile(path, optional = false) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat && optional) return;
  if (!stat?.isFile() || stat.size > 16 * 1024 * 1024)
    throw Error('Invalid or oversized capture file.');
  return readFileSync(path);
}

export function readCapture(dir, inspectVideo) {
  const plan = JSON.parse(localFile(join(dir, 'plan.json')));
  validateCapturePlan(plan);
  const planHash = digest(plan);
  const results = new Map();
  for (const test of plan.cases) {
    const raw = localFile(resultPath(dir, test.id), true);
    if (!raw) continue;
    const result = JSON.parse(raw);
    if (result.planHash !== planHash || result.question !== test.question || result.id !== test.id)
      throw Error('Plan changed after collection.');
    if (test.video && result.video?.audit) {
      const clip = localFile(videoPath(dir, test.id), true);
      if (!clip || createHash('sha256').update(clip).digest('hex') !== result.video.audit.sha256)
        throw Error('Missing or changed video: ' + test.id);
      inspectVideo?.(test.id, result.video, clip);
    }
    results.set(test.id, result);
  }
  return { plan, results };
}
