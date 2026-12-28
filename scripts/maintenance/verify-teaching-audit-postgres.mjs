// Optional database check. Uses a private, disposable Unix socket and a
// SELECT-only role, without reading a local or staging database URL.
import assert from 'node:assert/strict';
import test from 'node:test';
import { PrismaClient } from '@prisma/client';
import { samplePairs } from '../course-ai-eval/sample.mjs';
import { temporaryWorkspacePostgres } from './temporary-workspace-postgres.mjs';

test('the sampler only returns eligible adjacent pairs in the requested owner/course scope', async (t) => {
  let db;
  const { sql, datasourceUrl } = temporaryWorkspacePostgres(t, () => db?.$disconnect());
  sql(
    '-c',
    `
    CREATE TYPE "CourseConversationMessageRole" AS ENUM ('user','assistant');
    CREATE TABLE "User" (id text PRIMARY KEY, "isActive" boolean);
    CREATE TABLE "CourseConversation" (id text PRIMARY KEY, "ownerId" text, "courseId" text, "deletedAt" timestamp);
    CREATE TABLE "CourseConversationMessage" (
      id text PRIMARY KEY, "conversationId" text, "ownerId" text, "courseId" text,
      sequence bigint, role "CourseConversationMessageRole", "deletedAt" timestamp, "plainText" text
    );
    INSERT INTO "User" VALUES ('approved',true), ('other',true), ('inactive',false);
    INSERT INTO "CourseConversation" VALUES
      ('ok','approved','local',NULL), ('archived','approved','local',now()),
      ('foreign','other','local',NULL), ('another','approved','different',NULL),
      ('deactivated','inactive','local',NULL);
    INSERT INTO "CourseConversationMessage"
    SELECT c.id||n,c.id,c."ownerId",c."courseId",n,
      (CASE WHEN n%2=1 OR n=2 THEN 'user' ELSE 'assistant' END)::"CourseConversationMessageRole",
      CASE WHEN n=8 OR n=11 THEN now() END,
      CASE n
        WHEN 1 THEN 'no assistant yet'
        WHEN 2 THEN 'another question instead'
        WHEN 3 THEN 'how do I type check? '||c.id
        WHEN 4 THEN E'@typecheck\\ndef below(n: int) -> bool:\\n    return n < 0'
        WHEN 5 THEN 'email student@example.com'
        WHEN 7 THEN 'deleted reply'
        WHEN 9 THEN 'private reply'
        WHEN 10 THEN 'my phone 555 123 4567'
        WHEN 11 THEN 'deleted question'
        WHEN 13 THEN 'show the design recipe '||c.id
        WHEN 14 THEN E'(@htdf below)\\n(@signature Number -> Boolean)'
        ELSE 'other reply'
      END
    FROM "CourseConversation" c CROSS JOIN generate_series(1,14) n;
    CREATE ROLE audit_reader LOGIN;
    GRANT SELECT ON ALL TABLES IN SCHEMA public TO audit_reader;
  `,
  );
  const snapshot = () =>
    sql('-At', '-c', 'SELECT row_to_json(m) FROM "CourseConversationMessage" m ORDER BY id');
  const before = snapshot();
  const url = new URL(datasourceUrl);
  url.username = 'audit_reader';
  db = new PrismaClient({ datasourceUrl: url.href });
  const settings = {
    seed: 'course-test',
    limit: 20,
    targets: ['approved', 'inactive'].map((ownerId) => ({
      ownerId,
      courseId: 'local',
      courseCode: 'CPSC103',
    })),
  };
  const first = await samplePairs(db, settings);
  assert.deepEqual(first, await samplePairs(db, settings));
  assert.deepEqual(first.answers.map((r) => r.question).sort(), [
    'how do I type check? ok',
    'show the design recipe ok',
  ]);
  assert.ok(first.draft.cases.every((r) => r.rubric === ''));
  assert.doesNotMatch(
    JSON.stringify(first),
    /approved|inactive|foreign|archived|deactivated|another|555|student@/,
  );
  assert.equal(snapshot(), before);
});
