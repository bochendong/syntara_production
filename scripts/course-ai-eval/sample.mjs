#!/usr/bin/env node
// Read-only export of adjacent question/answer pairs for explicitly named test accounts.
// No LLM client here. Check redaction and supply each rubric before evaluation.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';
import { PrismaClient } from '@prisma/client';

const id = z.string().min(1).max(160);
const options = z
  .object({
    seed: id,
    limit: z.number().int().min(1).max(100),
    targets: z
      .array(
        z
          .object({
            ownerId: id,
            courseId: id,
            courseCode: z.string().regex(/^[a-zA-Z0-9_ -]{2,40}$/),
          })
          .strict(),
      )
      .min(1)
      .max(20),
  })
  .strict();

export function sampleUrl(raw) {
  const url = new URL(raw);
  if (
    !['postgresql:', 'postgres:'].includes(url.protocol) ||
    !['127.0.0.1', '[::1]'].includes(url.hostname) ||
    !url.port ||
    !/^\/[A-Za-z0-9_-]+$/.test(url.pathname) ||
    url.search ||
    url.hash
  )
    throw Error('Use a loopback PostgreSQL test instance or tunnel.');
  url.searchParams.set('connection_limit', '1');
  url.searchParams.set('connect_timeout', '8');
  return url.href;
}

// Reject the entire pair on likely contact, identity, credential or attachment
// data. This preliminary filter cannot certify anonymization.
export function candidateText(value, max) {
  if (typeof value !== 'string') return null;
  const text = value.trim().normalize('NFC');
  if (text.length < 4 || text.length > max) return null;
  // Match only syntactic markers in course code. An unconditional @ ban
  // would exclude complete HtDF examples from both course samples. Keep all
  // following text (including comments and any private identifiers) in scope.
  const normalized = text
    .normalize('NFKC')
    .replace(/^[ \t]*@typecheck[ \t]*(?=\r?\n[ \t]*def[ \t]+[a-zA-Z_]\w*\s*\()/gm, '')
    .replace(
      /^[ \t]*\(@(htdf|htdd|htdw|signature|template-origin|template)\b(?=[ \t]+[^()\s])/gm,
      '($1',
    );
  if (
    /@|https?:|www\.|[.](?:ca|com|net|org|cn|edu)\b|(?:[a-z]+\.){2}[a-z]+|\b(?:data|file):|[/\\](?:Users|home|var)[/\\]|[a-z]:\\|[0-9]{6}|(?:\d[ ()+.\-]*){7}|[\w-]{32}|[\u0000-\u0008\u000b\u000c\u000e-\u001f\u202a-\u202e\u2066-\u2069]|账号|密码|班级|邮箱|微信|手机|地址|学号|学生号|电话|姓名|我叫|我是|附件|截图|联系|照片|\p{Script=Han}{1,3}(?:同学|老师)|\b(?:name is|my id|password|contact|account|token|bearer|sk-|api[_ ]?key)\b/iu.test(
      normalized,
    ) ||
    /\b[A-Z][a-z]+ [A-Z][a-z]+\b/.test(normalized)
  )
    return null;
  return text;
}

export async function samplePairs(db, config) {
  const { targets, seed, limit } = options.parse(config);
  const pool = [];
  const courses = {};
  const seenCourses = new Map();
  await db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SET TRANSACTION READ ONLY`;
      await tx.$executeRaw`SET LOCAL statement_timeout = '8s'`;
      const [state] = await tx.$queryRaw`SHOW transaction_read_only`;
      if (state?.transaction_read_only !== 'on') throw Error('Not read-only.');
      for (const { ownerId, courseId, courseCode } of targets) {
        if (!seenCourses.has(courseId))
          seenCourses.set(courseId, 'course-' + (seenCourses.size + 1));
        const course = seenCourses.get(courseId);
        if (courses[course] && courses[course].code !== courseCode)
          throw Error('Conflicting course labels.');
        courses[course] = { name: courseCode, code: courseCode };
        const rows = await tx.$queryRaw`
       SELECT q."plainText" AS question, a."plainText" AS answer
       FROM "CourseConversationMessage" q
       JOIN "CourseConversation" c ON c.id=q."conversationId"
          AND c."ownerId"=q."ownerId" AND c."courseId"=q."courseId"
       JOIN "User" u ON u.id=q."ownerId" AND u."isActive"
       JOIN LATERAL (
         SELECT m.role, m."deletedAt", m."plainText"
         FROM "CourseConversationMessage" m
         WHERE m."conversationId"=c.id AND m."ownerId"=c."ownerId"
           AND m."courseId"=c."courseId" AND m.sequence>q.sequence
         ORDER BY m.sequence LIMIT 1
       ) a ON a.role='assistant' AND a."deletedAt" IS NULL
       WHERE q."ownerId"=${ownerId} AND q."courseId"=${courseId} AND q.role='user'
         AND q."deletedAt" IS NULL AND c."deletedAt" IS NULL
         AND char_length(q."plainText") BETWEEN 4 AND 500
         AND char_length(a."plainText") BETWEEN 4 AND 6000
       ORDER BY md5(${seed} || q.id) LIMIT ${Math.min(200, limit * 4)}`;
        for (const record of rows) {
          const question = candidateText(record.question, 500),
            answer = candidateText(record.answer, 6000);
          if (!question || !answer) continue;
          const order = createHash('sha256')
            .update(JSON.stringify([seed, question]))
            .digest('hex');
          pool.push({ course, question, answer, order });
        }
      }
    },
    { timeout: 30000 },
  );
  const unique = new Map();
  for (const entry of pool.sort((a, b) => a.order.localeCompare(b.order))) {
    const key = entry.question.normalize('NFKC').replace(/\s+/gu, ' ').toLowerCase();
    if (!unique.has(key)) unique.set(key, entry);
    if (unique.size === limit) break;
  }
  const cases = [],
    answers = [];
  for (const { course, question, answer } of unique.values()) {
    const id = 'sample-' + String(cases.length + 1).padStart(3, '0');
    cases.push({ id, question, course, group: 'server', origin: 'allowlisted-pair', rubric: '' });
    answers.push({ id, question, answer });
  }
  return { draft: { courses, cases }, answers };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  let db;
  try {
    const [path, out, ...extra] = process.argv.slice(2);
    if (!path || !out || extra.length || !process.env.SYNTARA_AUDIT_DATABASE_URL)
      throw Error('Missing settings.');
    const datasourceUrl = sampleUrl(process.env.SYNTARA_AUDIT_DATABASE_URL);
    const config = options.parse(JSON.parse(readFileSync(path, 'utf8')));
    mkdirSync(out, { mode: 0o700 });
    db = new PrismaClient({ datasourceUrl, errorFormat: 'minimal', log: [] });
    const result = await samplePairs(db, config);
    for (const [key, value] of Object.entries(result))
      writeFileSync(join(out, key + '.json'), JSON.stringify(value, null, 2) + '\n', {
        mode: 0o600,
        flag: 'wx',
      });
    console.log(
      JSON.stringify({ pairs: result.answers.length, reviewRequired: true, apiCalls: 0 }),
    );
    if (!result.answers.length) process.exitCode = 1;
  } catch {
    console.error(
      'Sampling failed. Check the private allowlist, loopback test URL, schema and new output directory.',
    );
    process.exitCode = 1;
  } finally {
    await db?.$disconnect();
  }
}
