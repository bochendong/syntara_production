#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { NOTEBOOKS, buildSections } from './mat136-notebooks/index.mjs';

const ROOT = process.cwd();

function loadEnvFiles() {
  for (const envFile of ['.env', '.env.local']) {
    const envPath = path.join(ROOT, envFile);
    if (!fs.existsSync(envPath)) continue;
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const match = trimmed.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
      if (!match) continue;
      const [, key, rawValue] = match;
      if (process.env[key] != null) continue;
      process.env[key] = rawValue.trim().replace(/^['"]|['"]$/g, '');
    }
  }
}

loadEnvFiles();

const DEFAULT_COURSE_ID = 'cmpanemia001v8ouzmhttvkrn';
const COURSE_ID = process.env.MAT136_COURSE_ID || DEFAULT_COURSE_ID;

function parseArgs(argv) {
  const args = {
    write: false,
    only: new Set(),
  };

  for (const arg of argv) {
    if (arg === '--write') {
      args.write = true;
      continue;
    }
    if (arg.startsWith('--only=')) {
      arg
        .slice('--only='.length)
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean)
        .forEach((value) => args.only.add(value.padStart(2, '0')));
    }
  }

  return args;
}

async function writeNotebookSections(prisma, courseId, meta, sections) {
  const notebook = await prisma.notebook.findUnique({
    where: { id: meta.notebookId },
    select: {
      id: true,
      courseId: true,
      notebookKind: true,
      sceneCount: true,
      sectionCount: true,
      _count: { select: { scenes: true, markdownSections: true } },
    },
  });
  if (!notebook) {
    return { status: 'missing' };
  }

  await prisma.$transaction(async (tx) => {
    await tx.markdownNotebookSection.deleteMany({ where: { notebookId: meta.notebookId } });
    await tx.markdownNotebookSection.createMany({
      data: sections.map((sectionData) => ({
        ...sectionData,
        notebookId: meta.notebookId,
        courseId: notebook.courseId || courseId,
      })),
    });
    await tx.notebook.update({
      where: { id: meta.notebookId },
      data: {
        notebookKind: 'image',
        sectionCount: sections.length,
        contentVersion: { increment: 1 },
        updatedAt: new Date(),
      },
    });
  });

  return {
    status: 'written',
    previousSectionCount: notebook._count.markdownSections,
    sceneCount: notebook._count.scenes,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const selected = NOTEBOOKS.filter(
    (meta) => args.only.size === 0 || args.only.has(meta.lectureNo),
  );
  const built = selected.map((meta) => ({ meta, sections: buildSections(meta) }));

  console.log(
    args.write
      ? `[write] importing curated MAT136 Markdown sections into course=${COURSE_ID}`
      : `[dry-run] curated MAT136 Markdown section import plan for course=${COURSE_ID}`,
  );

  for (const item of built) {
    console.log(
      `- ${item.meta.notebookId}: ${item.sections.length} curated sections from ${item.meta.file}`,
    );
    for (const sectionData of item.sections) {
      console.log(`  ${sectionData.order + 1}. ${sectionData.title}`);
    }
  }

  if (!args.write) {
    console.log('\nRun with --write to replace Markdown sections while keeping slide scenes.');
    return;
  }

  if (!process.env.DATABASE_URL?.trim()) {
    throw new Error('DATABASE_URL is not configured. Add it to .env.local or the shell env.');
  }

  const prisma = new PrismaClient();
  try {
    const course = await prisma.course.findUnique({
      where: { id: COURSE_ID },
      select: { id: true, name: true },
    });
    if (!course) throw new Error(`Course not found: ${COURSE_ID}`);

    for (const item of built) {
      const result = await writeNotebookSections(prisma, course.id, item.meta, item.sections);
      if (result.status === 'missing') {
        console.warn(`- skipped missing notebook: ${item.meta.notebookId}`);
        continue;
      }
      console.log(
        `- wrote ${item.meta.notebookId}: markdown ${result.previousSectionCount} -> ${item.sections.length}; scenes kept=${result.sceneCount}`,
      );
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
