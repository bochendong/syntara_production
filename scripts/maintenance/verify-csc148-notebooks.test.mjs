import assert from 'node:assert/strict';
import test from 'node:test';
import course from '../../data/csc148/course.json' with { type: 'json' };
import { buildSections, NOTEBOOK_PLANS } from './csc148-notebooks/index.mjs';

test('CSC148 notebooks 02–12 preserve the local course IDs, topics and rendered sections', () => {
  const expected = course.notebooks.slice(1);
  assert.equal(NOTEBOOK_PLANS.length, expected.length);
  for (const [i, plan] of NOTEBOOK_PLANS.entries()) {
    const notebook = expected[i];
    assert.equal(plan.id, notebook.id);
    assert.equal(plan.topicKey, notebook.topicKey);
    assert.equal(plan.name, notebook.name);
    const sections = buildSections(plan).map((section) => ({
      ...section,
      markdown: section.markdown.replaceAll(plan.publicImagePath, notebook.coverImagePath),
      sourceMeta: { ...section.sourceMeta, figurePaths: [] },
    }));
    assert.deepEqual(
      sections,
      notebook.sections.map(({ id: _id, ...section }) => section),
    );
  }
});
