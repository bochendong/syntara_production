import type { LessonExercise, LessonRow } from './handout-exam';
import type { PrintedParts } from './handout-printed-parts';
import { matchesScan } from './handout-prompt-map';

type RowPart = Omit<PrintedParts['parts'][number], 'stem'> & { anchor: string };
type RowParts = PrintedParts & { firstPartRow: number };

function text(rows: LessonRow[]) {
  return rows
    .map((row) => row.text.trim())
    .filter(Boolean)
    .join('\n');
}

// Match the printed part markers only on their original Word paragraphs.
// Lists within a part (including the three LDE instructions) stay together.
function splitRows(start: number, source: LessonRow[], keys: RowPart[]): RowParts | undefined {
  const starts = keys.map(({ anchor }) => source.findIndex((row) => row.id === anchor));
  if (starts.some((start, i) => start <= (starts[i - 1] ?? -1))) return;
  const intro = source.slice(0, starts[0]);
  if (/^(Example|Exercise|考试真题)\s*[:：]?$/i.test(intro[0]?.text.trim())) intro.shift();
  const stem = intro
    .flatMap((row) => [row.text.trim(), ...row.pictures.map(() => '@@figure@@')])
    .filter(Boolean)
    .join('\n');
  const parts: PrintedParts['parts'] = [];
  for (const [i, key] of keys.entries()) {
    const rows = source.slice(starts[i], starts[i + 1]);
    if (rows.some((r) => r.pictures.length)) return;
    const question = text(rows);
    const marker = /^(?:Part\s*)?\(?([a-cA-C])(?:\)\s*:?|:)\s*/.exec(question);
    if (!marker || marker[1].toLowerCase() !== key.label.toLowerCase()) return;
    const partStem = question.slice(marker[0].length);
    if (!partStem || !key.referenceAnswer.trim()) return;
    const { anchor: _anchor, ...part } = key;
    parts.push({ ...part, stem: partStem, row: start + starts[i] });
  }
  return { stem, parts, firstPartRow: start + starts[0] };
}

async function verifiedAnswer(row: LessonRow, id: string, digest: string) {
  if (row?.id !== id || row.text.trim() || row.pictures.length !== 1) return false;
  try {
    return await matchesScan(row.pictures[0], digest);
  } catch {
    // Keep the original question and solution if the WebView cannot verify the scan.
    return false;
  }
}

export async function rowParts(
  exercise: LessonExercise,
  rows: LessonRow[],
): Promise<PrintedParts | undefined> {
  const { start, end, answer, answerText = '', analysis = '' } = exercise;
  if (
    exercise.q ||
    exercise.options ||
    exercise.inlineChoices ||
    exercise.grid ||
    exercise.code !== undefined
  )
    return;
  const source = rows.slice(start, end);
  const solution = answer ? rows.slice(...answer) : [];
  const split = (keys: RowPart[]) => splitRows(start, source, keys);
  switch (source[0]?.id) {
    case '013DAC76': {
      // Two separate instructions. Only the first asks for an explanation.
      const first = source.findIndex((r) => r.id === '28204336');
      const second = source.findIndex((r) => r.id === '32D7769B');
      const statements = source.slice(second + 2);
      const keys = /^(.+?) \(i\) (.+?)\. \(ii\) (.+?)\. \(iii\) (.+?)\. \(iv\) (.+?)\.$/.exec(
        answerText,
      );
      const options = ['Separated only', 'Divorced only', 'Both', 'Neither'];
      if (
        first < 1 ||
        second <= first ||
        !source[first].text.startsWith('Explain, in one plain English sentence') ||
        !source[second].text.startsWith('For each of the following pairs of sets') ||
        statements.map((r) => r.id).join(' ') !== '56DA4B38 0F8497DC 6CC297B4 0042CADB' ||
        !keys ||
        !keys.slice(2).every((answer) => options.includes(answer))
      )
        return;
      return {
        firstPartRow: start + first,
        stem: text(source.slice(1, first)),
        parts: [
          {
            label: 'a',
            type: 'short_answer',
            answerSize: 'small',
            stem: text(source.slice(first, second)),
            row: start + first,
            referenceAnswer: keys[1],
          },
          {
            label: 'b',
            type: 'fill_blank',
            answerSize: 'medium',
            row: start + second,
            stem: text(source.slice(second, second + 2)).replace('\n', ' '),
            referenceAnswer: answerText.slice(keys[1].length).trim(),
            analysis,
            classification: {
              statements: statements.map((row) => row.text),
              options,
              answers: keys.slice(2),
            },
          },
        ],
      };
    }
    case '0C971F39': {
      const values = /^\(a\) (.+?)\(b\) (.+)$/.exec(answerText);
      if (!values || !analysis) return;
      return split([
        {
          anchor: '3A94B6BF',
          label: 'a',
          type: 'proof',
          answerSize: 'medium',
          referenceAnswer: values[1],
        },
        {
          anchor: '32964B88',
          label: 'b',
          type: 'proof',
          answerSize: 'large',
          referenceAnswer: values[2],
          analysis,
        },
      ]);
    }
    case '2DB182F6':
    case '1A237986': {
      const g = source[0].id === '2DB182F6';
      const second = solution.findIndex((r) => r.id === (g ? '785B4F8E' : '6395EB30'));
      if (
        answerText ||
        analysis ||
        second < 1 ||
        solution[0].id !== (g ? '61DD2421' : '55758278') ||
        solution.at(-1)?.id !== (g ? '5A6CBAD1' : '501671A7') ||
        solution.some((r) => r.pictures.length)
      )
        return;
      const a = /^\(?a\) ([\s\S]+)$/.exec(text(solution.slice(0, second)));
      const b = /^\(b\) ([\s\S]+)$/.exec(text(solution.slice(second, g ? undefined : -1)));
      // The solution for h adds a bijectivity conclusion, not a third question.
      const note = g ? undefined : /^\(c\) (.+)$/.exec(solution.at(-1)!.text.trim())?.[1];
      if (!a || !b || (!g && !note)) return;
      return split([
        {
          anchor: g ? '61E9BD15' : '4F3FFB59',
          label: 'A',
          type: 'proof',
          answerSize: 'medium',
          referenceAnswer: a[1],
        },
        {
          anchor: g ? '5F973C4B' : '12B1DC1B',
          label: 'B',
          type: 'proof',
          answerSize: 'medium',
          referenceAnswer: b[1],
          analysis: note,
        },
      ]);
    }
    case '5A494865': {
      const values = /^\(a\) (.+?)\(b\) (.+?)两问 (.+?)\(c\) (.+)$/.exec(answerText);
      const notes = /^前两问(.+?)分别用 gcd 为 (\d+) 和 (\d+) 得通解。\(c\) (.+)$/.exec(analysis);
      if (!values || !notes) return;
      return split([
        ...['66D708FC', '62808948'].map((anchor, i) => ({
          anchor,
          label: 'ab'[i],
          type: 'short_answer' as const,
          answerSize: 'large' as const,
          referenceAnswer: values[i + 1] + values[3].replace('均无', '无'),
          analysis: notes[1] + '用 gcd 为 ' + notes[i + 2] + ' 得通解。',
        })),
        // Keep the printed 1700 (without x) and the accompanying caveat.
        {
          anchor: '781F71E9',
          label: 'c',
          type: 'short_answer',
          answerSize: 'medium',
          referenceAnswer: values[4],
          analysis: notes[4],
        },
      ]);
    }
    case '4209BB3D': {
      if (
        answerText ||
        analysis ||
        solution.length !== 1 ||
        !source.some((r) => r.id === '7EB95E19' && r.text.trim()) ||
        !(await verifiedAnswer(solution[0], '234CEA9E', '7de2ce6f951972791ad26732'))
      )
        return;
      return split([
        {
          anchor: '5C29E375',
          label: 'a',
          type: 'proof',
          answerSize: 'large',
          referenceAnswer: String.raw`First, expand the right-hand side:
$$
(x+1)^2+1=x^2+2x+2.
$$
Subtracting gives
$$
3x^2+3-(x^2+2x+2)=2x^2-2x+1.
$$
The discriminant of $2x^2-2x+1$ is $\Delta=(-2)^2-4\cdot2\cdot1=-4$. Since the discriminant is negative and the coefficient of $x^2$ is positive, the quadratic is always positive. Thus $3x^2+3\ge (x+1)^2+1$ for all real $x$.`,
        },
        {
          anchor: '4E07ED20',
          label: 'b',
          type: 'proof',
          answerSize: 'large',
          dependsOn: ['a'],
          referenceAnswer: String.raw`Base case. $a_1=2=1^2+1$.

Induction hypothesis. Assume $a_k\ge k^2+1$ for some $k\in\mathbb{N}$.

Induction step. By the recursive definition and the induction hypothesis,
$$
a_{k+1}=3a_k\ge 3(k^2+1)=3k^2+3.
$$
By part (a), $3k^2+3\ge(k+1)^2+1$. Thus $a_n\ge n^2+1$ for all $n\in\mathbb{N}$.`,
        },
      ]);
    }
    case '1052743F': {
      const values = /^\(a\) (.+?)\(b\) (.+?)\(c\) (.+)$/.exec(answerText);
      if (
        !values ||
        analysis ||
        source[1]?.id !== '5B00004F' ||
        !source[1].text.trim() ||
        source[1].pictures.length !== 1
      )
        return;
      return split(
        ['5B000050', '5B000051', '5B000052'].map((anchor, i) => ({
          anchor,
          label: 'abc'[i],
          type: 'short_answer',
          answerSize: i === 0 ? 'small' : 'medium',
          referenceAnswer: values[i + 1],
        })),
      );
    }
    case '1ACBBE96': {
      // Both counterexamples occupy one paragraph, with a separate model
      // in each of the two answer images.
      const [original] = solution;
      if (
        source.length !== 1 ||
        answerText ||
        analysis ||
        solution.length !== 1 ||
        original.id !== '471EC203' ||
        original.pictures.length !== 2
      )
        return;
      const [stem, a, b, ...extra] = source[0].text.trim().split('\n');
      if (
        extra.length ||
        !stem ||
        !a?.startsWith('1. ∀x∃y F(xy)') ||
        !b?.startsWith('2. ∀x∃y∀z(R(zy)')
      )
        return;
      try {
        if (
          !(await matchesScan(original.pictures[0], '42143e870f9f011d412ae6cb')) ||
          !(await matchesScan(original.pictures[1], 'c14984d8fd4e9c5e200da41a'))
        )
          return;
      } catch {
        return;
      }
      return {
        stem,
        parts: [
          {
            label: '1',
            type: 'short_answer',
            answerSize: 'medium',
            stem: a.slice(3),
            referenceAnswer: String.raw`$D=\{0,1,2\},\quad F=\{(0,1),(1,2),(2,0)\}.$`,
          },
          {
            label: '2',
            type: 'short_answer',
            answerSize: 'medium',
            stem: b.slice(3),
            referenceAnswer: String.raw`$D=G=\{0,1,2\},\quad R=\{(0,0),(1,1),(2,2)\}.$`,
          },
        ],
      };
    }
    case '4F5D329A': {
      if (
        answerText ||
        analysis ||
        !source[0].text.trim() ||
        solution.length !== 3 ||
        !(await verifiedAnswer(solution[0], '5B000049', '0063a81e9c5caff51ee1cdca')) ||
        !(await verifiedAnswer(solution[1], '5B00004A', '7bd257174148393c9b5b0c02')) ||
        !(await verifiedAnswer(solution[2], '5B00004B', '89ac491179db6a61ae7f0774'))
      )
        return;
      return split([
        {
          anchor: '5B000045',
          label: 'a',
          type: 'short_answer',
          answerSize: 'medium',
          referenceAnswer: String.raw`Use $u=3x-1$, with $du=3\,dx$. The bounds become $2$ and $5$.
$$
\frac13\int_2^5 f''(u)\,du=\frac13(f'(5)-f'(2))=\frac13(6.5-0.5)=2.
$$`,
        },
        {
          anchor: '5B000046',
          label: 'b',
          type: 'short_answer',
          answerSize: 'large',
          referenceAnswer: String.raw`Use integration by parts with $u=x-1$ and $v'=f''(x)$. Then $u'=1$ and $v=f'(x)$.
$$
\begin{aligned}
\int_1^2 (x-1)f''(x)\,dx
&=\left[(x-1)f'(x)\right]_1^2-\int_1^2 f'(x)\,dx\\
&=f'(2)-(f(2)-f(1))\\
&=0.5-0.6+0.25=0.15.
\end{aligned}
$$`,
        },
        {
          anchor: '5B000047',
          label: 'c',
          type: 'short_answer',
          answerSize: 'medium',
          referenceAnswer: String.raw`Use $u=f(2x+1)$, with $du=2f'(2x+1)\,dx$.
$$
\frac12\int_{f(1)}^{f(3)}\frac1{u^2}\,du
=\frac12\left[-\frac1u\right]_{0.25}^{1}
=\frac12(-1+4)=\frac32.
$$`,
        },
      ]);
    }
  }
}
