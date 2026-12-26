// Public API for native workspace clients. Keep internal storage helpers private to workspace-files.
export { maxWorkspaceBody } from './workspace-files/schema';
export { WorkspaceApiError } from './workspace-files/errors';
export {
  authorizeChatVideo,
  authorizeSlides,
  authorizeHandoutBatch,
  authorizePaperProposal,
} from './workspace-files/generation';
export { readWorkspaceFiles } from './workspace-files/read';
export { submitWordChoice } from './workspace-files/grading';
export { watchWorkspaceInk, previewWorkspaceInk } from './workspace-files/ink';
export { writeWorkspaceFile } from './workspace-files/write';
