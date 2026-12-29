import type { WordAnswerSize } from '../../../../lib/word-answer-size';
import type { LessonExercise } from './handout-exam';
import type { HandoutPrompt } from './handout-prompts';

export type PrintedParts = {
  stem: string;
  // In a text exercise Word can render the shared rows unchanged. A single
  // transcribed scan has no such paragraph boundary.
  firstPartRow?: number;
  parts: {
    label: string;
    row?: number;
    points?: number;
    type: 'proof' | 'short_answer' | 'fill_blank';
    answerSize: WordAnswerSize;
    stem: string;
    referenceAnswer: string;
    analysis?: string;
    dependsOn?: string[];
    classification?: { statements: string[]; options: string[]; answers: string[] };
  }[];
};

type Key = Omit<PrintedParts['parts'][number], 'stem' | 'points'>;

// These are the annotations from the exercise map or the corresponding
// solution scan. Do not treat lists of formulas within a question as parts.
function printedKeys(
  id: string,
  { answerText = '', analysis = '' }: LessonExercise,
): Key[] | undefined {
  switch (id) {
    case '03E46C1F': {
      const sections = /^\(a\) (.+?)\(b\) (.+?)\(c\) (.+?)\(d\) (.+)$/;
      const answers = sections.exec(answerText);
      const notes = sections.exec(analysis);
      if (!answers || !notes) return;
      // Even (b) and (c) require a written justification under the common instructions.
      return ['a', 'b', 'c', 'd'].map((label, i) => ({
        label,
        type: i === 0 ? 'proof' : 'short_answer',
        // Two three-variable tables, two sets of four tests, then a simplification.
        answerSize: i === 0 ? 'auto' : i === 3 ? 'medium' : 'large',
        referenceAnswer: answers[i + 1].trim(),
        analysis: notes[i + 1].trim(),
      }));
    }
    case '56F9CFA4': {
      const answers = /^(S = .+?。)(U = .+。)$/.exec(answerText);
      const notes = /^([^。]+S[^。]+。)([^。]+U.+)$/.exec(analysis);
      if (!answers || !notes) return;
      return [
        {
          label: 'a',
          type: 'short_answer',
          answerSize: 'large',
          referenceAnswer: answers[1],
          analysis: notes[1],
        },
        {
          label: 'b',
          type: 'short_answer',
          answerSize: 'large',
          referenceAnswer: answers[2],
          analysis: notes[2],
          dependsOn: ['a'],
        },
      ];
    }
    case '4B05818C': {
      const answers = /^① (.+?)② (.+)$/.exec(answerText);
      if (!answers) return;
      return [
        {
          label: 'i',
          type: 'short_answer',
          answerSize: 'medium',
          referenceAnswer: answers[1].trim(),
        },
        { label: 'ii', type: 'proof', answerSize: 'large', referenceAnswer: answers[2], analysis },
      ];
    }
    case '019B34D7': {
      const answers = /^([^。]+。)([^。]+。)\n(.+)$/.exec(answerText);
      if (!answers || analysis) return;
      return [
        { label: 'a', type: 'short_answer', answerSize: 'small', referenceAnswer: answers[1] },
        {
          label: 'b',
          type: 'short_answer',
          answerSize: 'small',
          referenceAnswer: answers[2],
          analysis: answers[3],
        },
      ];
    }
    // The caller checks the original solution images for these two exercises.
    case '13AE7B99':
      if (answerText || analysis) return;
      return [
        {
          label: 'a',
          type: 'proof',
          answerSize: 'large',
          referenceAnswer: String.raw`Reflexive. For any $(a,b)\in A$, $ab=ab$, so $(a,b)\sim(a,b)$.

Symmetric. If $(a,b)\sim(c,d)$, then $ad=bc$. Then $cb=da$, so $(c,d)\sim(a,b)$.

Transitive. If $(a,b)\sim(c,d)$ and $(c,d)\sim(e,f)$, then $ad=bc$ and $cf=de$. Thus $adf=bcf=bde$. Since $d\ne 0$, $af=be$, so $(a,b)\sim(e,f)$.`,
        },
        {
          label: 'b',
          type: 'short_answer',
          answerSize: 'small',
          referenceAnswer: String.raw`$[(a,b)]=[(-2,5)]$ if and only if $(a,b)\sim(-2,5)$ if and only if $5a=-2b$.`,
        },
      ];
    case '59AC80E2':
      if (answerText || analysis) return;
      return [
        {
          label: 'a',
          type: 'short_answer',
          answerSize: 'small',
          referenceAnswer:
            'Since the height of each rectangle is the value of the function at the left endpoint in each sub-interval, it is a left Riemann sum. The right Riemann sum would be smaller as the function is decreasing.',
        },
        {
          label: 'b',
          type: 'short_answer',
          answerSize: 'small',
          referenceAnswer: String.raw`In this case $a=0$, $b=2$, $n=6$ and $\Delta x=\frac{b-a}{n}=\frac{2}{6}=\frac{1}{3}$.`,
        },
      ];
  }
}

// Split only a verified transcription, retaining the introductory paragraphs,
// total marks and any shared @@figure@@ in their original order.
export function printedParts(
  id: string,
  prompt: HandoutPrompt,
  exercise: LessonExercise,
): PrintedParts | undefined {
  const keys = printedKeys(id, exercise);
  if (!keys) return;
  const starts = [...prompt.text.matchAll(/^\(?([a-d]|ii?)\) (?:\((\d+) (?:points|marks)\) )?/gm)];
  if (starts.length !== keys.length || starts.some((m, i) => m[1] !== keys[i].label)) return;
  const stem = prompt.text.slice(0, starts[0].index).trim();
  const parts = starts.map((match, i) => ({
    ...keys[i],
    ...(match[2] && { points: Number(match[2]) }),
    stem: prompt.text.slice(match.index + match[0].length, starts[i + 1]?.index).trim(),
  }));
  if (parts.every((part) => part.stem && part.referenceAnswer)) return { stem, parts };
}
