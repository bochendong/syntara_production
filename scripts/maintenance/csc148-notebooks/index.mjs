import path from 'node:path';
import { functionsAndTesting } from './functions-testing.mjs';
import { objectsAndInheritance } from './objects-inheritance.mjs';
import { adtsStacksQueues } from './adts-stacks-queues.mjs';
import { basePlans } from './base-plans-07-12.mjs';
import { listsAndRecursion } from './lists-recursion.mjs';
import { trees } from './trees.mjs';
import { exceptionsAndRunningTime } from './exceptions-running-time.mjs';

export { buildSections, IMPORT_VERSION } from './markdown.mjs';

const ROOT = process.cwd();
const PUBLIC_ROOT = path.join(ROOT, 'public', 'generated-notebooks');
const IMAGEGEN_DIR = path.join(ROOT, 'output', 'imagegen', 'csc148-rest');

// The revised topics for 07–12 retain the original notebook IDs used in stored course data.
const revisedTopics = { ...listsAndRecursion, ...trees, ...exceptionsAndRunningTime };
export const NOTEBOOK_PLANS = [
  ...functionsAndTesting,
  ...objectsAndInheritance,
  ...adtsStacksQueues,
  ...basePlans,
].map((base) => {
  const plan = { ...base, ...revisedTopics[base.order] };
  plan.publicDir = path.join(PUBLIC_ROOT, plan.id);
  plan.publicImagePath = `/generated-notebooks/${plan.id}/${plan.imageSource}`;
  plan.imageFilePath = path.join(plan.publicDir, plan.imageSource);
  plan.imageSourcePath = path.join(IMAGEGEN_DIR, plan.imageSource);
  return plan;
});
