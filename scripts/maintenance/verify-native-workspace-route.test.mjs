import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';
import ts from 'typescript';

const root = new URL('../../', import.meta.url);
const jiti = createJiti(import.meta.url, { alias: { '@': fileURLToPath(root) } });
const workspace = await jiti.import('../../lib/server/native-workspace-files.ts');
const api = await jiti.import('../../lib/server/public-api.ts');
const next = createRequire(import.meta.url)('next/server');
const { NextRequest, NextResponse } = next;
const url = 'http://localhost/api/native/v1/workspace-files?accountId=alice&courseId=course';

// Load the real route and its local helpers. Only authentication, storage and external
// generators are replaced. Unexpected dynamic imports fail instead of calling a service.
function fixture({
  principal = { userId: 'alice' },
  mode = 'personal',
  db = {},
  domain = {},
  services = {},
} = {}) {
  const imports = [];
  const modules = {
    'next/server': next,
    '@/lib/server/public-api': { ...api, requireNativePlatformApi: async () => principal },
    '@/lib/server/native-platform-access': { nativePlatformApiAuthMode: () => mode },
    '@/lib/server/prisma-safe': { getOptionalPrisma: () => db },
    '@/lib/server/native-workspace-files': { ...workspace, maxWorkspaceBody: 512, ...domain },
    ...services,
  };
  function load(file) {
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    });
    const exports = {};
    new Function('require', 'exports', outputText)((id) => {
      if (id.startsWith('./')) return load(new URL(id + '.ts', file));
      imports.push(id);
      assert.ok(Object.hasOwn(modules, id), 'Unexpected module ' + id);
      return modules[id];
    }, exports);
    return exports;
  }
  const route = load(new URL('app/api/native/v1/workspace-files/route.ts', root));
  const post = (body, headers = {}) =>
    new NextRequest(url, {
      method: 'POST',
      body: typeof body === 'string' ? body : JSON.stringify(body),
      headers: { 'x-request-id': 'trace', ...headers },
    });
  return { route, post, imports };
}

async function failure(response, status, code) {
  assert.equal(response.status, status);
  const value = await response.json();
  assert.equal(value.success, false);
  assert.equal(value.error.code, code);
  assert.equal(value.request_id, 'trace');
}

test('workspace authentication, shared-test rejection and unavailable storage precede body reads', async () => {
  const deny = NextResponse.json({}, { status: 401 });
  for (const [options, status] of [
    [{ principal: deny }, 401],
    [{ mode: 'shared-test' }, 403],
    [{ db: null }, 503],
  ]) {
    const { route, post } = fixture(options);
    const req = post('x'.repeat(513));
    const res = await route.POST(req);
    assert.equal(req.bodyUsed, false);
    if (status === 401) assert.equal(res, deny);
    else await failure(res, status, status === 403 ? 'unauthorized' : 'upstream_error');
  }
});

test('size checks cover both declared and actual bytes and invalid JSON fails closed', async () => {
  const { route, post } = fixture();
  const large = post('{}', { 'Content-Length': '513' });
  await failure(await route.POST(large), 413, 'invalid_request');
  assert.equal(large.bodyUsed, false);
  await failure(await route.POST(post('一'.repeat(180))), 413, 'invalid_request');
  await failure(await route.POST(post('{')), 400, 'invalid_request');
  await failure(await route.POST(post({ action: 'unknown' })), 400, 'invalid_request');
});

test('GET preserves identity and scope, uses private responses and never masks outages', async () => {
  const req = new NextRequest(url, { headers: { 'x-request-id': 'trace' } });
  const db = {};
  const { route } = fixture({
    db,
    domain: {
      readWorkspaceFiles: async (database, user, query) => {
        assert.equal(database, db);
        assert.equal(user, 'alice');
        assert.deepEqual(query, { accountId: user, courseId: 'course' });
        return { items: [] };
      },
    },
  });
  const res = await route.GET(req);
  assert.deepEqual(
    new Set(res.headers.get('cache-control').split(', ')),
    new Set(['private', 'no-store']),
  );
  assert.equal(res.headers.get('x-request-id'), 'trace');
  assert.deepEqual(await res.json(), { success: true, request_id: 'trace', data: { items: [] } });
  await failure(await fixture().route.GET(req), 503, 'upstream_error');
  await failure(
    await fixture({ principal: { userId: 'bob' } }).route.GET(req),
    403,
    'unauthorized',
  );
});

test('missing files and stale writes keep their distinct error codes', async () => {
  for (const [status, code] of [
    [404, 'not_found'],
    [409, 'idempotency_conflict'],
  ]) {
    const { route, post } = fixture({
      domain: {
        writeWorkspaceFile: async () => {
          throw new workspace.WorkspaceApiError(status, 'rejected');
        },
      },
    });
    await failure(await route.POST(post({})), status, code);
  }
});

test('Word grading, ink previews and streaming preserve the authenticated user and request signal', async () => {
  const stream = new Response('event: ready\n\n', {
    headers: { 'content-type': 'text/event-stream' },
  });
  const { route, post } = fixture({
    domain: {
      submitWordChoice: async (_, user, body) => [user, body.action],
      previewWorkspaceInk: (user, body) => [user, body.action],
      watchWorkspaceInk: async (_, user, body, signal) => {
        assert.equal(user, 'alice');
        assert.equal(signal, req.signal);
        return stream;
      },
    },
  });
  for (const action of ['gradeWordChoice', 'gradeWordFill', 'previewLessonInk']) {
    const res = await route.POST(post({ action }));
    assert.deepEqual(
      new Set(res.headers.get('cache-control').split(', ')),
      new Set(['private', 'no-store']),
    );
    assert.deepEqual((await res.json()).data, ['alice', action]);
  }
  const req = post({ action: 'watchLessonInk' });
  assert.equal(await route.POST(req), stream);
});

test('live notebooks forward the authenticated account and disconnect signal to the relay', async () => {
  const db = {};
  const { route, post } = fixture({
    db,
    services: {
      '@/lib/server/ink-live': {
        inkLive: async (store, user, command, signal) => {
          assert.equal(store, db);
          assert.equal(user, 'alice');
          assert.deepEqual(command, body);
          assert.equal(signal, request.signal);
          return { events: [] };
        },
      },
    },
  });
  const body = { action: 'inkLive', op: 'poll', note: 'id' };
  const request = post(body);
  const response = await route.POST(request);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control'), /no-store/);
  assert.deepEqual((await response.json()).data, { events: [] });
});

test('failed authorization precedes loading any renderer or generation service', async () => {
  const deny = async () => {
    throw new workspace.WorkspaceApiError(403, 'denied');
  };
  const { route, post, imports } = fixture({
    domain: {
      authorizeSlides: deny,
      authorizeChatVideo: deny,
      authorizeHandoutBatch: deny,
      authorizePaperProposal: deny,
    },
  });
  for (const action of ['prepareSlides', 'chatVideo', 'organizeHandout', 'proposePaper'])
    await failure(await route.POST(post({ action })), 403, 'unauthorized');
  assert.ok(!imports.some((id) => /handout-renderer|chat-video|native-handout/.test(id)));
});

test('slide planning uses the original 20-page limit and forwards cancellation', async () => {
  let pageCount = 20;
  const { route, post } = fixture({
    domain: { authorizeSlides: async () => ({ courseId: 'course', bytes: Buffer.from('ppt') }) },
    services: {
      '@/lib/server/handout-renderer': {
        renderPresentation: async (bytes, signal) => {
          assert.equal(signal, req.signal);
          return { pdf: bytes, pageCount };
        },
      },
      '@/lib/server/native-handout': {
        organizeHandoutBatch: async (_, user, course, signal) => {
          assert.equal(signal, req.signal);
          return [user, course];
        },
      },
    },
  });
  let req = post({ action: 'prepareSlides' });
  assert.deepEqual((await (await route.POST(req)).json()).data.plan, ['alice', 'course']);
  pageCount++;
  req = post({ action: 'prepareSlides' });
  assert.deepEqual((await (await route.POST(req)).json()).data, {
    dataBase64: Buffer.from('ppt').toString('base64'),
  });
});

test('problem draft admission errors and duplicate publication keep their HTTP mappings', async () => {
  class CourseAdmissionError extends Error {
    status = 403;
  }
  const { route, post } = fixture({
    services: {
      '@/lib/server/course-admissions': { CourseAdmissionError },
      '@/lib/server/problem-pdf-drafts': {
        problemDraftCommand: async (_, user, body) => {
          if (body.action === 'listProblemDrafts') return [user];
          if (body.action === 'publishProblemDrafts') throw { code: 'P2002' };
          throw new CourseAdmissionError();
        },
      },
    },
  });
  assert.deepEqual((await (await route.POST(post({ action: 'listProblemDrafts' }))).json()).data, [
    'alice',
  ]);
  await failure(await route.POST(post({ action: 'importProblemPdf' })), 403, 'unauthorized');
  await failure(
    await route.POST(post({ action: 'publishProblemDrafts' })),
    409,
    'idempotency_conflict',
  );
});

test('video and lesson requests forward the authorized input, identity and cancellation', async () => {
  class MovieUnavailable extends Error {}
  class HandoutGenerationError extends Error {}
  let request;
  const generate = async (input, user, course, signal) => {
    assert.equal(signal, request.signal);
    if (input === 'unavailable') throw new MovieUnavailable('try later');
    if (input === 'invalid') throw new HandoutGenerationError('bad batch');
    return { input, user, course };
  };
  const { route, post } = fixture({
    domain: {
      authorizeChatVideo: async (_, user, body) => ({ courseId: null, input: body.input }),
      authorizeHandoutBatch: async (_, user, body) => ({
        courseId: 'course',
        action: body.action,
        batch: body.input,
      }),
      authorizePaperProposal: async () => ({
        courseId: 'course',
        action: 'proposePaper',
        request: 'paper',
      }),
    },
    services: {
      '@/lib/server/chat-video': { generateChatVideo: generate, MovieUnavailable },
      '@/lib/server/native-handout': { organizeHandoutBatch: generate, HandoutGenerationError },
    },
  });
  for (const [action, input, course] of [
    ['chatVideo', 'movie', null],
    ['organizeHandout', 'batch', 'course'],
    ['proposePaper', { proposal: 'paper' }, 'course'],
  ]) {
    request = post({ action, input: action === 'proposePaper' ? 'untrusted' : input });
    const response = await route.POST(request);
    assert.deepEqual((await response.json()).data, { input, user: 'alice', course });
  }
  for (const [action, input, message] of [
    ['chatVideo', 'unavailable', 'try later'],
    ['organizeHandout', 'invalid', 'bad batch'],
  ]) {
    request = post({ action, input });
    const response = await route.POST(request);
    assert.equal(response.status, 502);
    assert.deepEqual((await response.json()).error, { code: 'generation_failed', message });
  }
});
