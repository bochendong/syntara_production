import type {
  SourcePacket,
  SourceUsageProfile,
  SourceUploadKind,
} from '@/features/memory/server/source-packet';
import type { ImageProviderId } from '@/lib/media/types';

export type SourceUploadNotebookCoverResult = {
  status: 'generated' | 'skipped' | 'failed';
  imagePath: string | null;
  providerId: ImageProviderId | null;
  model: string | null;
  prompt: string | null;
  reason: string | null;
};

export type SourceProblemReuseOnlyContract = {
  mode: 'maintenance_pilot_reuse_only';
  provenanceKey: 'detachedSourceDigest';
  sourceHash: string;
  expectedProblemCount: number;
  matchedProblemCount: number;
  matchedProblemIds: string[];
  reusedProblemCount: number;
  duplicateSkipCount: number;
  insertedProblemCount: 0;
  satisfied: boolean;
};

export type SourceProblemReuseOnlyPlan = {
  contract: SourceProblemReuseOnlyContract;
  matchedProblems: Array<{ id: string; title: string }>;
};

export type SourceUploadIngestionResult = {
  source: {
    title: string;
    kind: SourceUploadKind;
    hash: string;
    rawFileHash: string | null;
    openaiFileId: string | null;
    parser: string;
    textChars: number;
    processedChars: number;
    truncated: boolean;
    courseCode: string | null;
    aiSynthesisInput: 'openai_file_id' | 'extracted_text' | 'not_used';
  };
  classification: {
    documentType: SourcePacket['classification']['documentType'];
    usageProfile: SourceUsageProfile;
    usageProfileConfidence: number;
    usageProfileReasons: string[];
    allQuestionUpload: boolean;
    problemSignalCount: number;
    templateSignalCount: number;
    topic: string;
    confidence: number;
    reasons: string[];
  };
  knowledgeGraph: {
    factId: string | null;
    nodeCount: number;
    edgeCount: number;
  };
  problems: {
    extractedCount: number;
    insertedCount: number;
    associatedCount: number;
    duplicateCount: number;
    insertedProblemIds: string[];
    reusedProblemIds: string[];
    associatedProblemIds: string[];
    skippedAsDuplicate: ProblemDuplicateMatch[];
    importBatchId: string | null;
    reuseOnlyContract: SourceProblemReuseOnlyContract | null;
    usage: {
      inputTokens: number;
      outputTokens: number;
      cachedInputTokens: number;
      estimatedCostCredits: number | null;
    } | null;
  };
  memory: {
    writtenCount: number;
    templateCount: number;
    publicPlatformMemoryCount: number;
    publicCourseMemoryCount: number;
    publicNotebookMemoryCount: number;
    privateMemoryCount: number;
    skippedPublicNotebookMemory: boolean;
    layers: Array<{
      layer: string;
      status: 'written' | 'skipped' | 'available';
      summary: string;
    }>;
  };
  notebook: {
    id: string;
    name: string;
    created: boolean;
    coverImagePath: string | null;
    coverStatus: SourceUploadNotebookCoverResult['status'];
    sectionId: string | null;
    sectionTitle: string | null;
    sections: Array<{ id: string; title: string; summary: string | null }>;
  } | null;
  notebookCover: SourceUploadNotebookCoverResult | null;
  tokenPolicy: string[];
};

export type ProblemDuplicateMatch = {
  title: string;
  reason: 'same_upload' | 'existing_course';
  existingProblemId: string | null;
  matchedBy: 'title_and_content' | 'content_only' | 'detached_source_digest';
};

export type SourceCoverPromptPreview = {
  source: {
    title: string;
    hash: string;
    openaiFileId: string | null;
    aiSynthesisInput: SourceUploadIngestionResult['source']['aiSynthesisInput'];
  };
  classification: {
    documentType: SourcePacket['classification']['documentType'];
    usageProfile: SourceUsageProfile;
    topic: string;
  };
  prompt: string;
  summary: string;
  sections: Array<{ title: string; summary: string }>;
  usage: {
    inputTokens: number;
    outputTokens: number;
    cachedInputTokens: number;
    totalTokens: number;
  };
};
