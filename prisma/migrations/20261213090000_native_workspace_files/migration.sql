-- Only new storage. Existing courses, chats, and published materials are unaffected.
CREATE TABLE "NativeWorkspaceFile" (
    "key" TEXT NOT NULL,
    "ownerId" TEXT,
    "courseId" TEXT,
    "bucket" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "metadata" JSONB NOT NULL,
    "data" BYTEA,
    "sha256" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "deleted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NativeWorkspaceFile_pkey" PRIMARY KEY ("key"),
    CONSTRAINT "NativeWorkspaceFile_scope" CHECK (
      ("courseId" IS NOT NULL AND "ownerId" IS NULL AND "bucket" = 'handout')
      OR ("ownerId" IS NOT NULL AND "bucket" = 'chat')
      OR ("courseId" IS NOT NULL AND "ownerId" IS NOT NULL AND "bucket" IN ('file', 'folder'))
    ),
    CONSTRAINT "NativeWorkspaceFile_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "NativeWorkspaceFile_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "NativeWorkspaceFile_courseId_ownerId_bucket_idx" ON "NativeWorkspaceFile"("courseId", "ownerId", "bucket");
