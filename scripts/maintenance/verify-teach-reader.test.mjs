import assert from 'node:assert/strict';
import test from 'node:test';
import { createTeachReader } from '../../apps/native/src/lib/teach-reader.ts';

function fixture() {
  const requests = [];
  const results = [];
  const errors = [];
  const reader = createTeachReader(
    () => {
      const request = Promise.withResolvers();
      requests.push(request);
      return request.promise;
    },
    (value) => results.push(value),
    (error) => errors.push(error),
  );
  return { reader, requests, results, errors };
}

test('locking a classroom during a slow poll drops stale data without starting a second read', async () => {
  const { reader, requests, results } = fixture();
  const first = reader.reload();
  reader.poll();
  reader.invalidate();
  reader.poll();
  assert.equal(requests.length, 1);
  requests[0].resolve({ locked: false });
  await first;
  assert.deepEqual(results, []);
  const next = reader.reload();
  requests[1].resolve({ locked: true });
  await next;
  assert.deepEqual(results, [{ locked: true }]);
});

test('manual refreshes wait for the old request, coalesce and ignore a stale error', async () => {
  const { reader, requests, results, errors } = fixture();
  const first = reader.reload();
  const second = reader.reload();
  const last = reader.reload();
  assert.equal(requests.length, 1);
  requests[0].reject(new Error('stale'));
  await Promise.all([first, second]);
  assert.equal(requests.length, 2);
  requests[1].resolve('latest');
  await last;
  assert.deepEqual(results, ['latest']);
  assert.deepEqual(errors, []);
});

test('a failed read releases the next automatic poll and leaving the classroom drops its response', async () => {
  const { reader, requests, results, errors } = fixture();
  const first = reader.reload();
  const failure = new Error('network');
  requests[0].reject(failure);
  await first;
  assert.deepEqual(errors, [failure]);
  reader.poll();
  assert.equal(requests.length, 2);
  reader.invalidate();
  requests[1].resolve('old session');
  await requests[1].promise;
  assert.deepEqual(results, []);
});
