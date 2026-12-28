import type { LessonExercise, LessonRow } from '../../data/handout-exam';
import { matchesScan } from '../../data/handout-prompt-map';
import { diagram, typeset } from './printed-content';

// In UTSG 09 two scans were filed after the next proof. Only move the
// derived answer assets. The Word ranges also hide the originals in print.
const boards: Record<
  string,
  {
    hash: string;
    proof: string;
    caption: string;
    target: string;
    tail: string;
  }
> = {
  '625983BE': {
    hash: '3fd920588477014f09d0e83d',
    proof: '3D5D38AE',
    caption: '31EB19DF',
    target: '9747B83D',
    tail: '6C54DA95',
  },
  '26F8AE28': {
    hash: '0f9b1cb8efaf4e81e61dab47',
    proof: '484449F7',
    caption: '3995066F',
    target: '7383626C',
    tail: '32BA2941',
  },
};

// These solved slides repeat the printed prompt and answer choices. Keep
// just the annotated solution or sketch for the lower answer panel.
type Rect = [number, number, number, number];
type AnswerSlide = { hash: string; exercise: string; rect: Rect; note?: string };
export const mat135SolutionSlides: Record<string, AnswerSlide> = {
  '167B5B0C': { hash: '08ff619b1059e8ec97e35810', exercise: '5E49CF63', rect: [19, 255, 795, 221] },
  '267C8365': { hash: 'f00cc16769d17f077d69aaec', exercise: '4F04A10D', rect: [18, 396, 687, 234] },
  '6FCEDC0A': {
    hash: 'd4c20d85e0e0116fef81ff71',
    exercise: '54EB3350',
    rect: [260, 326, 355, 290],
  },
  '0F828643': {
    hash: '12782779dd383f3e73865db8',
    exercise: '7F236756',
    rect: [242, 126, 622, 312],
    note: 'Based on the picture, points A and B have approximately the following coordinates: $A=(0,3.4)$, $B=(20,6)$. Thus, the line $l$ is given by $y=0.13x+3.4$, $y(25)=6.65$.',
  },
  '3A8A889B': {
    hash: '8003d7b714890d197015e74d',
    exercise: '13E5D02F',
    rect: [577, 193, 270, 428],
    note: 'Follow-up: Could we have used a calculator instead? What advantages or disadvantages are there?',
  },
  '01E25D8F': {
    hash: '6a364c93020a9f6d5a758cb4',
    exercise: 'A598D346',
    rect: [557, 159, 306, 302],
  },
  '6B9816E4': {
    hash: '52a71d46c9ab8afd30427822',
    exercise: '7905785C',
    rect: [402, 160, 403, 410],
  },
};

type Slide = { hash: string; previous: string; crops?: Rect[]; text: string };
export const mat135ReviewSlides: Record<string, Slide> = {
  '6B0916BD': {
    hash: 'e34049462fcc0861faa22e10',
    previous: '7DE43E5E',
    crops: [
      [32, 211, 312, 191],
      [470, 202, 344, 330],
    ],
    text: String.raw`**Trigonometric Functions**
Right-angle triangle: $0<\theta<\pi/2$. Point on a circle: $\theta\in\mathbb R$.
@@figure@@@@figure@@
$$\sin\theta=\frac{\text{opposite}}{\text{hypotenuse}}=\frac yr,\qquad
\cos\theta=\frac{\text{adjacent}}{\text{hypotenuse}}=\frac xr$$
$$\tan\theta=\frac{\text{opposite}}{\text{adjacent}}=\frac yx=\frac{\sin\theta}{\cos\theta}$$
**Note:** You must be able to use both interpretations, and to switch between them.`,
  },
  '47666137': {
    hash: '06106f3f07810c5c05dce5d2',
    previous: '439C5DA1',
    crops: [
      [82, 288, 300, 115],
      [82, 435, 300, 114],
    ],
    text: String.raw`**Which property belongs to which function(s)?**
1. This function is odd.
2. Its graph is symmetric across the $y$-axis.
3. At $x=0$ this function is $1$.
4–5. This is its graph:
@@figure@@@@figure@@
6. Its graph crosses the $x$-axis at $x=\pi$ (and maybe other places too).
Properties of $f(x)=\sin x$: 1, 4, 6
Properties of $g(x)=\cos x$: 2, 3, 5`,
  },
  '39136175': {
    hash: 'dfad9114cc3ecbf6fecf68af',
    previous: '52D70A8B',
    crops: [[36, 156, 290, 277]],
    text: String.raw`**Example B:** Find the exact value of $\arccos\left(-\frac{\sqrt3}{2}\right)$.
**Recall** $f(x)=\arccos x$. Domain: $[-1,1]$. Range: $[0,\pi]$.
@@figure@@
$\cos\alpha=-\frac{\sqrt3}{2}<0$, $\alpha$ is in the second quadrant.
$$\frac\pi2<\alpha<\pi,\qquad\alpha=\pi-\beta$$
From the special triangle, $\beta=\frac\pi6$.
Hence, $\alpha=\pi-\frac\pi6=\frac{5\pi}6$.`,
  },
  '17472AB6': {
    hash: '3ed8038a82c13ae81a4eec18',
    previous: '13A4D661',
    crops: [[35, 303, 690, 295]],
    text: String.raw`**Facts about inverse functions**
1. A function $f$ has an inverse if and only if it is **one-to-one** (meaning it never takes on the same value twice).
$$\text{If }x_1\ne x_2,\quad\text{then }f(x_1)\ne f(x_2).$$
2. A function $f$ has an inverse iff (meaning “if and only if”) no horizontal line intersects the graph of $f$ more than once. (**Horizontal Line Test.**)`,
  },
  // The warm-up is already exercise 13. The one-sided limits are stated in
  // the preceding lecture text and tested in exercises 15 and 20.
  '7CBA075C': {
    hash: '07276ee70a95b460d625fb83',
    previous: '59E4C120',
    crops: [[414, 64, 268, 259]],
    text: String.raw`$$f(x)=\frac5{x-4}$$
@@figure@@
**Key observation**
$$\lim_{x\to 0}\left|\frac1x\right|=+\infty$$
**Recall Theorem 2.3**
$$\begin{array}{ll}
n>0\text{ even integer} & \displaystyle\lim_{x\to a}\frac1{(x-a)^n}=+\infty\\
n>0\text{ odd integer} & \displaystyle\lim_{x\to a^+}\frac1{(x-a)^n}=+\infty\\
n>0\text{ odd integer} & \displaystyle\lim_{x\to a^-}\frac1{(x-a)^n}=-\infty
\end{array}$$`,
  },
  // The lecture has already printed the definitions above each graph.
  '19B0BAA9': {
    hash: '4da93e2e6af234d1d892f96d',
    previous: '49A23B71',
    crops: [[42, 0, 648, 541]],
    text: '',
  },
  '7B2EF5E1': {
    hash: 'b9cd9768df6eea67a83dc767',
    previous: '3CDAB805',
    crops: [[263, 186, 598, 484]],
    text: String.raw`Discontinuous implies non-differentiable, (But not vice versa!)
$$f(x)=\begin{cases}x,&x<0\\x+1,&x\ge 0\end{cases}$$`,
  },
  '5A039382': {
    hash: 'adb4b859109b213889eaa7da',
    previous: '53015B54',
    crops: [[201, 154, 488, 395]],
    text: '',
  },
  '48ACC4AD': {
    hash: 'e11cda7656be5b40349241cc',
    previous: '382BB0CB',
    text: String.raw`**Algebra and Limits**
Suppose $\lim_{x\to a} f(x)=L$ and $\lim_{x\to a}g(x)=M$. Then
$$\lim_{x\to a}cf(x)=cL$$
“Limit of the scalar mul. is the scalar mul. of the limit.”
$$\lim_{x\to a}(f(x)\pm g(x))=L\pm M\quad\text{(if the limit exists)}$$
$$\lim_{x\to a}f(x)g(x)=LM$$
$$\lim_{x\to a}\frac{f(x)}{g(x)}=\frac LM\quad\text{provided that }M\ne0$$
If in addition $\lim_{x\to a} h(x)=N$, then
$$\lim_{x\to a}f(x)g(x)h(x)=LMN.$$`,
  },
};

export async function prepareMat135Review(
  exercises: LessonExercise[],
  source: LessonRow[],
  rows: HTMLElement[],
) {
  if (!exercises.some((ex) => ex.mapped)) return;
  for (const [i, item] of source.entries()) {
    if (item.pictures.length !== 1 || item.text.trim() || item.table) continue;
    const id = item.id;
    const board = boards[id],
      solution = mat135SolutionSlides[id],
      slide = mat135ReviewSlides[id];
    const recipe = board ?? solution ?? slide;
    if (!recipe || rows[i]?.querySelector('img[data-cropped]')) continue;
    const src = item.pictures[0];
    try {
      if (!(await matchesScan(src, recipe.hash))) continue;
      if (slide) {
        if (
          source[i - 1]?.id !== slide.previous ||
          exercises.some((ex) => ex.start <= i && i < (ex.answer?.[1] ?? ex.end))
        )
          continue;
        const figures: HTMLImageElement[] = [];
        const crops = slide.crops ?? [];
        for (const rect of crops) {
          const figure = await diagram(src, rect, 300);
          if (!figure) break;
          if (crops.length === 2)
            Object.assign(figure.style, {
              display: 'inline-block',
              width: '49%',
              verticalAlign: 'middle',
            });
          figures.push(figure);
        }
        if (figures.length !== crops.length) continue;
        rows[i].replaceChildren(typeset(slide.text, figures));
        rows[i].removeAttribute('style');
        rows[i].className = 'hl-printed-question';
        item.text = slide.text.replaceAll('@@figure@@', '').trim();
        item.picture = figures.length > 0;
        item.pictures = figures.map((fig) => fig.src);
        continue;
      }
      const at = exercises.findIndex((ex) => ex.mapped && ex.answer?.[1] === i + 1);
      const ex = exercises[at];
      if (!ex?.answerText) continue;
      if (board) {
        const prior = exercises[at - 1];
        const tail = prior?.answer && source[prior.answer[1] - 1];
        const caption = source[i - 1];
        if (
          !prior?.mapped ||
          !prior.answerText ||
          source[prior.start].id !== board.target ||
          source[ex.start].id !== board.proof ||
          tail?.id !== board.tail ||
          tail.pictures.length ||
          caption.id !== board.caption ||
          !caption.text ||
          !ex.answerText.endsWith('\n' + caption.text)
        )
          continue;
        ex.answerText = ex.answerText.slice(0, -caption.text.length - 1);
        prior.answerText += '\n' + caption.text;
        tail.picture = true;
        tail.pictures = [src];
        item.picture = false;
        item.pictures = [];
        continue;
      }
      if (source[ex.start].id !== solution.exercise) continue;
      const figure = await diagram(src, solution.rect, 330);
      if (!figure) continue;
      if (solution.note) ex.analysis = [ex.analysis, solution.note].filter(Boolean).join('\n\n');
      item.pictures = [figure.src];
      if (
        id === '01E25D8F' &&
        ex.inlineChoices?.answers.join('') === 'B' &&
        ex.inlineChoices.labels.join('') === '是否'
      ) {
        ex.inlineChoices.labels = [
          'Yes, because it is $x=y^2$',
          'No, because it does not pass the Vertical Line Test',
          'Yes, because it passes the Horizontal Line Test',
          'No, but I’m not sure why',
          'I’m not sure at all',
        ];
        ex.label = '单选题';
      }
      if (
        id === '6B9816E4' &&
        ex.answerText === '垂直渐近线为 x = 4。' &&
        source[ex.end - 1].text.includes('垂直渐近线') &&
        !ex.grid &&
        !ex.options &&
        !ex.inlineChoices
      ) {
        ex.inlineChoices = {
          stem: '',
          labels: ['$5$', '$\\frac54$', '$4$', '$0$', 'Not sure'],
          answers: ['C'],
        };
        ex.label = '单选题';
        ex.converted = true;
        ex.analysis ??= ex.answerText;
      }
    } catch {
      // Keep the original scan on WebViews without crypto or image decoding.
    }
  }
}
