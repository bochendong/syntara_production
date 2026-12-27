import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canShareInk,
  planChange,
  signature,
  syncLabel,
} from '../../apps/native/src/data/workspace-reconcile.ts';

const ref = { bucket: 'file', id: 'paper' };
const local = { savedAt: 1, name: 'original' };
const stamp = { ...ref, scope: '["student","course"]', revision: 1, local: signature(local) };
const remote = { ...ref, revision: 1, deleted: false };
test('only previously synced personal notebooks can stream live ink', () => {
  const note = { ...local, kind: 'ink', byteLength: 64 };
  assert.equal(canShareInk(note, stamp), true);
  assert.equal(canShareInk({ ...note, savedAt: 2 }, stamp), true);
  assert.equal(canShareInk(note), false);
  assert.equal(canShareInk(note, { ...stamp, local: null }), false);
  assert.equal(canShareInk(note, { ...stamp, bucket: 'handout' }), false);
  assert.equal(canShareInk({ ...note, accessRevoked: true }, stamp), false);
  assert.equal(canShareInk({ ...note, byteLength: 25 * 1024 * 1024 + 1 }, stamp), false);
  assert.equal(canShareInk({ ...note, kind: 'doc' }, stamp), false);
});

test('fresh device or missing listing cannot cause remote deletion', () => {
  assert.equal(planChange({ ...ref, remote }, false), 'pull');
  assert.equal(planChange({ ...ref, stamp }, false), 'retry');
  assert.equal(planChange({ ...ref, stamp, local }, false), 'retry');
  assert.equal(planChange({ ...ref, local }, false), 'create');
  assert.equal(planChange({ ...ref, local, stamp, remote }, false), 'skip');
  assert.equal(planChange({ ...ref, stamp, remote }, false), 'delete');
});
test('offline edit, remote conflict and out-of-order tombstones retain pending work', () => {
  const edited = { ...local, savedAt: 2 };
  const changed = { ...remote, revision: 2 };
  const removed = { ...changed, deleted: true };
  assert.equal(planChange({ ...ref, local: edited, stamp, remote }, false), 'push');
  assert.equal(planChange({ ...ref, local: edited, stamp, remote: changed }, false), 'conflict');
  assert.equal(planChange({ ...ref, local: edited, stamp, remote: removed }, false), 'conflict');
  assert.equal(planChange({ ...ref, local, stamp, remote: removed }, false), 'remove');
  assert.equal(planChange({ ...ref, stamp, remote: changed }, false), 'pull');
  assert.equal(
    planChange({ ...ref, stamp: { ...stamp, revision: 3 }, remote: removed }, false),
    'retry',
  );
});
test('a shared handout never gets a write plan on a student device', () => {
  const edited = { ...local, savedAt: 2 };
  const root = { bucket: 'handout', id: 'handout:1' };
  for (const item of [{ local }, { local: edited, remote, stamp }, { stamp, remote }, { remote }]) {
    assert.ok(!['create', 'delete', 'push'].includes(planChange({ ...root, ...item }, false)));
  }
  assert.equal(planChange({ ...root, local }, true), 'create');
  assert.equal(planChange({ ...root, stamp, remote }, true), 'delete');
  assert.equal(planChange({ ...root, local: edited, stamp, remote }, true), 'push');
  assert.equal(
    signature({ savedAt: 1, name: 'original' }),
    signature({ name: 'original', savedAt: 1 }),
  );
});

test('an editor saving after a synced deletion cannot resurrect the original ID', () => {
  const removed = { ...remote, revision: 2, deleted: true };
  const synced = { ...stamp, revision: 2, local: null };
  assert.equal(planChange({ ...ref, local, remote: removed, stamp: synced }, false), 'conflict');
  assert.equal(planChange({ ...ref, remote: removed, stamp: synced }, false), 'skip');
});

test('revoked teacher rights demote an unsent handout and restore a previously shared one', () => {
  const shared = { bucket: 'handout', id: 'handout:revoked' };
  assert.equal(planChange({ ...shared, local }, false), 'keep-private');
  assert.equal(planChange({ ...shared, remote, stamp }, false), 'pull');
  assert.equal(
    planChange({ ...shared, remote, stamp, local: { ...local, savedAt: 2 } }, false),
    'conflict',
  );
});

test('only a matching acknowledged version shows as synced', () => {
  assert.equal(syncLabel(local, stamp), '已同步');
  assert.match(syncLabel(local), /待同步/);
  assert.match(syncLabel({ ...local, savedAt: 2 }, stamp), /待同步/);
  assert.match(syncLabel(local, { ...stamp, local: null }), /待同步/);
  assert.match(syncLabel({ ...local, byteLength: 26 * 1024 * 1024 }, stamp), /仅存本机/);
});
