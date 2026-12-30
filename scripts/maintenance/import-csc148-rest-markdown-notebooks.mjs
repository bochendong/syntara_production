#!/usr/bin/env node

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { Prisma, PrismaClient } from '@prisma/client';
import { buildSections, IMPORT_VERSION, NOTEBOOK_PLANS } from './csc148-notebooks/index.mjs';

const ROOT = process.cwd();
const DEFAULT_COURSE_ID = 'cmqjfarz800158oi68s595q9n';

const IMAGE_MIME_BY_EXTENSION = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
};

function loadEnvFiles() {
  for (const filename of ['.env', '.env.local']) {
    const envPath = path.join(ROOT, filename);
    if (!fs.existsSync(envPath)) continue;
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)=(.*)\s*$/);
      if (!match || match[1].startsWith('#')) continue;
      let value = match[2].trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      process.env[match[1]] ??= value;
    }
  }
}

function parseArgs(argv) {
  const args = {
    write: false,
    courseId: process.env.CSC148_COURSE_ID || DEFAULT_COURSE_ID,
    only: null,
    help: false,
  };
  for (const arg of argv) {
    if (arg === '--write') args.write = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg.startsWith('--course-id=')) args.courseId = arg.slice('--course-id='.length);
    else if (arg.startsWith('--only=')) {
      args.only = new Set(
        arg
          .slice('--only='.length)
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean),
      );
    } else throw new Error(`Unknown argument: ${arg}`);
  }
  return args;
}

function usage() {
  return `
Usage:
  node scripts/maintenance/import-csc148-rest-markdown-notebooks.mjs [--write] [--course-id=${DEFAULT_COURSE_ID}] [--only=02,03]

Creates or updates CSC148 Chinese Markdown notebooks 02-12 and their imagegen illustrations.
Without --write, the script renders local PNG assets and prints the planned DB writes.
  `.trim();
}

function collectImageReferences(markdown) {
  const matches = markdown.matchAll(/!\[[^\]]*]\((\/generated-notebooks\/[^)\s]+)\)/g);
  return [...matches].map((match) => match[1]);
}

function auditNotebook(plan, sections) {
  const errors = [];
  if (sections.length < 7) errors.push(`${plan.id}: expected at least 7 sections`);
  if (!sections.some((section) => section.markdown.includes(plan.publicImagePath))) {
    errors.push(`${plan.id}: image not referenced`);
  }
  for (const section of sections) {
    if (/^\s*[*-]\s*$/m.test(section.markdown)) {
      errors.push(`${plan.id}/${section.title}: orphan list marker`);
    }
    if (/Disclaimer|Speed Up Education|not for sale/i.test(section.markdown)) {
      errors.push(`${plan.id}/${section.title}: leaked source boilerplate`);
    }
  }
  const referenced = new Set(
    sections.flatMap((section) => collectImageReferences(section.markdown)),
  );
  if (!referenced.has(plan.publicImagePath)) errors.push(`${plan.id}: public image missing`);
  if (errors.length) throw new Error(`Notebook audit failed:\n${errors.join('\n')}`);
}

function mimeTypeForPath(filePath) {
  return (
    IMAGE_MIME_BY_EXTENSION[path.extname(filePath).toLowerCase()] || 'application/octet-stream'
  );
}

async function ensureNotebookImageAssetTable(prisma) {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "NotebookImageAsset" (
      "id" TEXT PRIMARY KEY,
      "path" TEXT NOT NULL UNIQUE,
      "mimeType" TEXT NOT NULL,
      "data" BYTEA NOT NULL,
      "sizeBytes" INTEGER NOT NULL,
      "sha256" TEXT NOT NULL,
      "source" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await prisma.$executeRawUnsafe(
    'CREATE INDEX IF NOT EXISTS "NotebookImageAsset_sha256_idx" ON "NotebookImageAsset"("sha256")',
  );
}

async function upsertImageAsset(prisma, plan) {
  const bytes = fs.readFileSync(plan.imageFilePath);
  const fileStat = fs.statSync(plan.imageFilePath);
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
  const mimeType = mimeTypeForPath(plan.imageFilePath);
  await prisma.$executeRaw`
    INSERT INTO "NotebookImageAsset" (
      "id",
      "path",
      "mimeType",
      "data",
      "sizeBytes",
      "sha256",
      "source",
      "createdAt",
      "updatedAt"
    )
    VALUES (
      ${crypto.randomUUID()},
      ${plan.publicImagePath},
      ${mimeType},
      ${bytes},
      ${fileStat.size},
      ${sha256},
      ${'scripts/maintenance/import-csc148-rest-markdown-notebooks.mjs'},
      CURRENT_TIMESTAMP,
      CURRENT_TIMESTAMP
    )
    ON CONFLICT ("path") DO UPDATE SET
      "mimeType" = EXCLUDED."mimeType",
      "data" = EXCLUDED."data",
      "sizeBytes" = EXCLUDED."sizeBytes",
      "sha256" = EXCLUDED."sha256",
      "source" = EXCLUDED."source",
      "updatedAt" = CURRENT_TIMESTAMP
  `;
}

async function renderPlanImage(plan) {
  if (!fs.existsSync(plan.imageSourcePath)) {
    throw new Error(`Missing imagegen source for ${plan.id}: ${plan.imageSourcePath}`);
  }
  fs.mkdirSync(plan.publicDir, { recursive: true });
  await sharp(plan.imageSourcePath).png().toFile(plan.imageFilePath);
}

async function resolveCourse(prisma, preferredCourseId) {
  const course = await prisma.course.findUnique({
    where: { id: preferredCourseId },
    select: { id: true, name: true, courseCode: true, ownerId: true },
  });
  if (!course) throw new Error(`Course not found: ${preferredCourseId}`);
  return course;
}

async function upsertNotebook(prisma, course, plan, sections) {
  await prisma.$transaction(async (tx) => {
    await tx.notebook.upsert({
      where: { id: plan.id },
      create: {
        id: plan.id,
        ownerId: course.ownerId,
        courseId: course.id,
        name: plan.name,
        description: plan.description,
        tags: plan.tags,
        avatarUrl: plan.publicImagePath,
        language: 'zh-CN',
        style: 'source-markdown-with-imagegen-figures',
        notebookKind: 'markdown',
        listedInNotebookStore: false,
        notebookPriceCents: 0,
        sceneCount: sections.length,
        sectionCount: sections.length,
        speechReadyCount: 0,
        speechTotalCount: 0,
        speechStatus: 'no_speech',
        coverSlideJson: Prisma.DbNull,
        coverImagePath: plan.publicImagePath,
      },
      update: {
        ownerId: course.ownerId,
        courseId: course.id,
        name: plan.name,
        description: plan.description,
        tags: plan.tags,
        avatarUrl: plan.publicImagePath,
        language: 'zh-CN',
        style: 'source-markdown-with-imagegen-figures',
        notebookKind: 'markdown',
        listedInNotebookStore: false,
        notebookPriceCents: 0,
        sceneCount: sections.length,
        sectionCount: sections.length,
        speechReadyCount: 0,
        speechTotalCount: 0,
        speechStatus: 'no_speech',
        coverSlideJson: Prisma.DbNull,
        coverImagePath: plan.publicImagePath,
        contentVersion: { increment: 1 },
        updatedAt: new Date(),
      },
    });
    await tx.scene.deleteMany({ where: { notebookId: plan.id } });
    await tx.markdownNotebookSection.deleteMany({ where: { notebookId: plan.id } });
    await tx.markdownNotebookSection.createMany({
      data: sections.map((section) => ({
        ...section,
        notebookId: plan.id,
        courseId: course.id,
      })),
    });
  });
}

async function refreshCourseSummaryFields(prisma, courseId) {
  const notebookAggregate = await prisma.notebook.aggregate({
    where: { courseId },
    _count: { _all: true },
    _sum: {
      sceneCount: true,
      speechReadyCount: true,
      speechTotalCount: true,
    },
  });
  const [problemCount, publishedProblemCount] = await Promise.all([
    prisma.notebookProblem.count({
      where: { OR: [{ courseId }, { notebook: { courseId } }] },
    }),
    prisma.notebookProblem.count({
      where: {
        status: 'published',
        OR: [{ courseId }, { notebook: { courseId } }],
      },
    }),
  ]);

  await prisma.course.update({
    where: { id: courseId },
    data: {
      notebookCount: notebookAggregate._count._all,
      sceneCount: notebookAggregate._sum.sceneCount ?? 0,
      problemCount,
      publishedProblemCount,
      speechReadyCount: notebookAggregate._sum.speechReadyCount ?? 0,
      speechTotalCount: notebookAggregate._sum.speechTotalCount ?? 0,
    },
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(usage());
    return;
  }
  loadEnvFiles();

  const selectedPlans = NOTEBOOK_PLANS.filter(
    (plan) => !args.only || args.only.has(plan.order) || args.only.has(plan.id),
  );
  if (!selectedPlans.length) throw new Error('No notebooks selected.');

  const prisma = new PrismaClient();
  try {
    const course = await resolveCourse(prisma, args.courseId);
    const rendered = [];
    for (const plan of selectedPlans) {
      await renderPlanImage(plan);
      const sections = buildSections(plan);
      auditNotebook(plan, sections);
      rendered.push({ plan, sections });
    }

    console.log(`Mode: ${args.write ? 'write' : 'dry-run'}`);
    console.log(`Course: ${course.name} (${course.id}) code=${course.courseCode ?? 'n/a'}`);
    console.log(`Import version: ${IMPORT_VERSION}`);
    for (const { plan, sections } of rendered) {
      const sizeBytes = fs.statSync(plan.imageFilePath).size;
      console.log(
        `- ${plan.id}: ${sections.length} sections, image=${plan.publicImagePath} (${sizeBytes} bytes)`,
      );
      for (const section of sections) {
        console.log(`  ${section.order + 1}. ${section.title}`);
      }
    }

    if (!args.write) {
      console.log('Dry-run complete. Re-run with --write to mutate the target DB.');
      return;
    }

    await ensureNotebookImageAssetTable(prisma);
    for (const { plan, sections } of rendered) {
      await upsertNotebook(prisma, course, plan, sections);
      await upsertImageAsset(prisma, plan);
    }
    await refreshCourseSummaryFields(prisma, course.id);

    const notebooks = await prisma.notebook.findMany({
      where: { courseId: course.id, id: { in: selectedPlans.map((plan) => plan.id) } },
      orderBy: { id: 'asc' },
      select: {
        id: true,
        name: true,
        notebookKind: true,
        sceneCount: true,
        sectionCount: true,
        contentVersion: true,
        _count: { select: { scenes: true, markdownSections: true } },
      },
    });
    console.log('Write complete.');
    console.log(JSON.stringify({ notebooks, persistedImageAssets: selectedPlans.length }, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
