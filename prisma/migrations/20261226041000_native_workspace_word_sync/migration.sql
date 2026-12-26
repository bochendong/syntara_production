-- Both collaboration streams belong to the same user and course as the DOCX.
-- Enforce the replacement immediately and validate existing rows outside the
-- exclusive lock. The original file, folder, chat and handout scopes are unchanged.
ALTER TABLE "NativeWorkspaceFile"
  DROP CONSTRAINT "NativeWorkspaceFile_scope",
  ADD CONSTRAINT "NativeWorkspaceFile_scope" CHECK (
    ("courseId" IS NOT NULL AND "ownerId" IS NULL AND "bucket" = 'handout')
    OR ("ownerId" IS NOT NULL AND "bucket" = 'chat')
    OR ("courseId" IS NOT NULL AND "ownerId" IS NOT NULL
        AND "bucket" IN ('file', 'folder', 'wordBody', 'wordInk'))
  ) NOT VALID;

ALTER TABLE "NativeWorkspaceFile" VALIDATE CONSTRAINT "NativeWorkspaceFile_scope";
