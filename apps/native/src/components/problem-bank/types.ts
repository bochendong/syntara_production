import type { NotebookCodeFile } from '../../../../../lib/problem-bank/schema';

export type NotebookProblemImageAsset = {
  id: string;
  role?: 'question' | 'context' | 'option' | 'explanation';
  src: string;
  alt?: string;
  caption?: string;
  width?: number;
  height?: number;
  mimeType?: string;
};

export type CodeStatementKind =
  | 'overview'
  | 'requirements'
  | 'interface'
  | 'invariants'
  | 'examples'
  | 'constraints'
  | 'notes';

export type CodeStatementSection = {
  id: string;
  kind?: CodeStatementKind;
  title: string;
  body?: string;
  items?: string[];
  code?: string;
  codeLanguage?: string;
  language?: string;
};

export type CodeSampleIO = {
  stdin?: string;
  input: string;
  output: string;
  explanation?: string;
};

export type CodePublicTest = {
  id: string;
  expression: string;
  expected: string;
  description?: string;
};

export type NotebookProblemPublicContent =
  | {
      type: 'short_answer' | 'proof' | 'calculation' | 'choice';
      stem?: string;
      explanation?: string;
      assets?: { images?: NotebookProblemImageAsset[] };
      options?: Array<{ id: string; label: string }>;
      selectionMode?: 'single' | 'multiple';
    }
  | {
      type: 'code';
      stem: string;
      language?: 'python' | string;
      starterCode?: string;
      files?: NotebookCodeFile[];
      stdin?: string;
      functionSignature?: string;
      constraints: string[];
      publicTests: CodePublicTest[];
      assessExamples?: true;
      sampleIO: CodeSampleIO[];
      statementSections?: CodeStatementSection[];
      starterCodeDescription?: string;
      explanation?: string;
      assets?: { images?: NotebookProblemImageAsset[] };
    };
