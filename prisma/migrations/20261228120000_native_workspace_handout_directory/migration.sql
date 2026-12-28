-- Only the course's shared, metadata-only directory is new. Keep all existing
-- handout, general/course chat and private file/Word stream scopes unchanged.
ALTER TABLE "NativeWorkspaceFile"
  DROP CONSTRAINT "NativeWorkspaceFile_scope",
  ADD CONSTRAINT "NativeWorkspaceFile_scope" CHECK (
    ("courseId" IS NOT NULL AND "ownerId" IS NULL AND "bucket" = 'handout')
    OR ("courseId" IS NOT NULL AND "ownerId" IS NULL AND "bucket" = 'handoutDirectory'
        AND "id" = 'handoutDirectory' AND "data" IS NULL AND "size" = 0
        AND "sha256" = '' AND NOT "deleted" AND jsonb_typeof("metadata") = 'array')
    OR ("ownerId" IS NOT NULL AND "bucket" = 'chat')
    OR ("courseId" IS NOT NULL AND "ownerId" IS NOT NULL
        AND "bucket" IN ('file', 'folder', 'wordBody', 'wordInk'))
  ) NOT VALID;

ALTER TABLE "NativeWorkspaceFile" VALIDATE CONSTRAINT "NativeWorkspaceFile_scope";
