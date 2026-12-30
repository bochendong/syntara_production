import type { LocalProblem, LocalProblemAttempt } from '../domain/models';
import type { LocalProblemAnswer } from '../data/local-problem-grading';
import type { ProblemContentLanguage } from '../lib/problem-language';

type Defaults = Omit<LocalProblem, 'id' | 'title' | 'type' | 'publicContent' | 'grading'>;

// The prompt and solved figure use the same axes. Only the unmarked PNG
// becomes a drawing background, including when the answer is exported.
function marketGraph(solved: boolean, zh: boolean) {
  const canvas = document.createElement('canvas');
  canvas.width = 1000;
  canvas.height = 580;
  const ctx = canvas.getContext('2d')!;
  const x = (q: number) => 110 + 76 * q;
  const y = (p: number) => 500 - 42 * p;
  const ink = '#253449';
  const supply = '#126c60';
  const demand = '#2357ac';
  const red = '#b32c21';
  function segment(q: number, p: number, endQ: number, endP: number, color: string, width: number) {
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.moveTo(x(q), y(p));
    ctx.lineTo(x(endQ), y(endP));
    ctx.stroke();
  }
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = ink;
  ctx.font = '26px sans-serif';
  ctx.fillText(zh ? '价格 P（元）' : 'Price, P ($)', 24, 42);
  ctx.fillText(zh ? '数量 Q（份）' : 'Quantity, Q', 800, 566);
  ctx.textAlign = 'center';
  ctx.fillText('0', 80, 535);
  for (let i = 2; i <= 10; i += 2) {
    segment(i, 0, i, 10, '#d7dfe9', 2);
    segment(0, i, 10, i, '#d7dfe9', 2);
    ctx.fillText(String(i), x(i), 535);
    ctx.fillText(String(i), 76, y(i) + 9);
  }
  segment(0, 0, 10.4, 0, ink, 3);
  segment(0, 0, 0, 10.4, ink, 3);
  segment(0, 2, 8, 10, supply, 5);
  segment(0, 10, 10, 0, demand, 5);
  ctx.font = 'bold 30px sans-serif';
  ctx.fillStyle = supply;
  ctx.fillText(zh ? '供给 S' : 'Supply, S', x(9.35), y(10) + 9);
  ctx.fillStyle = demand;
  ctx.fillText(zh ? '需求 D' : 'Demand, D', x(9.35), y(3));
  if (solved) {
    ctx.setLineDash([12, 8]);
    segment(0, 6, 4, 6, red, 4);
    segment(4, 0, 4, 6, red, 4);
    ctx.fillStyle = red;
    ctx.beginPath();
    ctx.arc(x(4), y(6), 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillText('E', x(4), y(6) - 28);
  }
  return {
    id: solved ? 'market-solution' : 'market',
    src: canvas.toDataURL('image/png'),
    width: canvas.width,
    height: canvas.height,
    alt: solved
      ? zh
        ? '均衡点 E 对应数量 4、价格 6'
        : 'Point E marks a quantity of 4 lunches and a price of $6 per lunch.'
      : zh
        ? '供给曲线经过 (0, 2) 和 (8, 10)，需求曲线经过 (0, 10) 和 (10, 0)。'
        : 'Supply runs from (0, 2) to (8, 10). Demand runs from (0, 10) to (10, 0).',
    role: solved ? 'explanation' : 'question',
  };
}

function previewPaper(common: Defaults, language: ProblemContentLanguage) {
  const zh = language === 'zh-CN';
  const chapterName = zh ? 'ECO101 · 微观经济学' : 'ECO101 · Microeconomics';
  const problems: LocalProblem[] = [];
  const history = new Map<string, LocalProblemAttempt[]>();
  type Example = [LocalProblemAnswer, number, string];
  function add(
    problem: Pick<LocalProblem, 'id' | 'type' | 'title' | 'publicContent' | 'grading'>,
    correct: Example,
    earlier: Example,
  ) {
    problems.push({ ...common, ...problem, chapterName });
    history.set(
      problem.id,
      [correct, earlier].map(([answer, score, feedback], index) => {
        const at = common.createdAt - (problems.length * 20 + index * 8) * 60_000;
        return {
          id: 'example-' + problem.id + '-' + (2 - index),
          problemId: problem.id,
          kind: 'submit',
          answer,
          result: { feedback },
          score,
          status: score === 1 ? 'passed' : score ? 'partial' : 'failed',
          createdAt: at,
          updatedAt: at,
        };
      }),
    );
  }

  const solved = marketGraph(true, zh);
  const equilibrium = zh
    ? '均衡数量为 4 份，均衡价格为 6 元。'
    : 'The equilibrium quantity is 4 lunches and the equilibrium price is $6 per lunch.';
  add(
    {
      id: 'eco101-preview-market',
      title: zh ? '供需图与市场均衡' : 'Market Equilibrium',
      type: 'short_answer',
      publicContent: {
        type: 'short_answer',
        stem: zh
          ? '下图是校园午餐市场的供给与需求曲线。请在该图上标出均衡点 $E$，从该点向两轴作虚线，并写出均衡数量和价格。本题要求提交实际图形。'
          : 'The graph below shows the supply and demand curves for lunches on campus. Mark the equilibrium point $E$ on the given graph. Draw dashed lines from $E$ to both axes and state the equilibrium quantity and price. Submit the completed graph.',
        assets: { images: [marketGraph(false, zh), solved] },
      },
      grading: {
        type: 'short_answer',
        referenceAnswer: equilibrium,
        analysis: zh
          ? '供给量与需求量相等时，市场达到均衡。从两条曲线的交点向下读出数量，向左读出价格。'
          : 'At equilibrium, quantity supplied equals quantity demanded. From the intersection of the curves, read down to the quantity axis and across to the price axis.',
      },
    },
    [
      {
        kind: 'text',
        text: equilibrium,
        images: [
          {
            id: solved.id,
            name: zh ? '均衡点标注' : 'Equilibrium on the supply and demand graph',
            mimeType: 'image/png',
            dataUrl: solved.src,
            size: atob(solved.src.split(',')[1]).length,
          },
        ],
      },
      1,
      zh
        ? '均衡点和两条辅助线都标对了。'
        : 'You marked the equilibrium and drew both dashed lines correctly.',
    ],
    [
      { kind: 'text', text: zh ? '均衡价格为 6 元。' : 'The equilibrium price is $6.' },
      0.5,
      zh
        ? '价格正确，还要写出均衡数量并提交标注后的图形。'
        : 'The price is correct. State the equilibrium quantity and include your labelled graph.',
    ],
  );

  // The matrix headings double as draft keys in writtenGridCells. Keep
  // the same notation in both languages, including the example attempts.
  const payoff = (a: string, b: string, c: string, d: string) =>
    [
      '| A / B | B = 4 | B = 5 |',
      '| --- | --- | --- |',
      '| A = 4 | ' + a + ' | ' + b + ' |',
      '| A = 5 | ' + c + ' | ' + d + ' |',
    ].join('\n');
  const blank = zh ? '待填写' : 'Fill in';
  const strategy =
    payoff('12', '24', '0', '18') +
    '\n\n' +
    (zh
      ? '无论 B 怎样定价，A 定价 4 元的利润都更高。'
      : 'A should charge $4. It earns more at this price regardless of the price B charges.');
  add(
    {
      id: 'eco101-preview-payoff',
      title: zh ? '定价策略与利润矩阵' : 'Pricing Strategies and Payoffs',
      type: 'short_answer',
      publicContent: {
        type: 'short_answer',
        stem:
          (zh
            ? 'A、B 两家柠檬水摊每杯成本均为 2 元，没有固定成本。每家可定价 4 元或 5 元。12 位顾客各买一杯，全部选择价格较低的一家。同价时两家平分顾客。\n\n表中各行是 A 的定价，各列是 B 的定价。请填写 A 在每种情况下的利润（元），并说明 A 应选择哪个价格。'
            : 'Two lemonade stands, A and B, each charge either $4 or $5 per cup. Each has a cost of $2 per cup and no fixed costs. Twelve customers each buy one cup from the stand with the lower price. If the prices are equal, the stands split the customers evenly.\n\nThe rows show A’s price and the columns show B’s price. Fill in A’s profit in dollars for each price combination. Which price should A charge? Explain.') +
          '\n\n' +
          payoff(blank, blank, blank, blank),
      },
      grading: {
        type: 'short_answer',
        referenceAnswer: strategy,
        analysis: zh
          ? '每杯利润等于售价减去 2 元。同价时 A 卖出 6 杯，低价时卖出 12 杯，高价时没有销量。逐列比较，12 大于 0，24 大于 18。'
          : 'Multiply the price minus $2 by the number of cups sold. A sells 6 cups at equal prices, 12 at the lower price and none at the higher price. Compare the two rows in each column. A earns $12 instead of $0 in the first column and $24 instead of $18 in the second.',
      },
    },
    [
      { kind: 'text', text: strategy },
      1,
      zh ? '利润和定价策略都正确。' : 'Your profit calculations and pricing decision are correct.',
    ],
    [
      { kind: 'text', text: payoff('24', '48', '0', '30') },
      0.25,
      zh
        ? '只有左下格的 0 正确。其他三格填的是销售收入。每卖一杯还需扣除 2 元成本，再逐列比较利润。'
        : 'Only the zero in the lower left is correct. The other three cells show revenue. Deduct $2 per cup sold, then compare profits in each column.',
    ],
  );

  add(
    {
      id: 'eco101-preview-equilibrium',
      title: zh ? '联立供需方程' : 'Solving for Equilibrium',
      type: 'fill_blank',
      publicContent: {
        type: 'fill_blank',
        blankLayout: 'inline',
        stemTemplate: zh
          ? '某商品的需求量为 $Q_d=36-2P$，供给量为 $Q_s=3P-4$。求市场均衡。\n\n均衡价格为 {{price}} 元，均衡数量为 {{quantity}} 件。'
          : 'Market demand and supply are given by $Q_d=36-2P$ and $Q_s=3P-4$, respectively. Find the market equilibrium.\n\nThe equilibrium price is {{price}} dollars and the equilibrium quantity is {{quantity}} units.',
        blanks: [
          { id: 'price', placeholder: zh ? '价格' : 'Price', answerKind: 'number' },
          { id: 'quantity', placeholder: zh ? '数量' : 'Quantity', answerKind: 'number' },
        ],
      },
      grading: {
        type: 'fill_blank',
        blanks: [
          { id: 'price', acceptedAnswers: ['8'], caseSensitive: false },
          { id: 'quantity', acceptedAnswers: ['20'], caseSensitive: false },
        ],
        analysis: zh
          ? '令 $36-2P=3P-4$，可得 $5P=40$，即 $P=8$。代回需求函数，得到 $Q=36-16=20$。'
          : 'Set $36-2P=3P-4$. Then $5P=40$, so $P=8$. Substituting into the demand equation gives $Q=36-16=20$.',
      },
    },
    [
      { kind: 'blanks', blanks: { price: '8', quantity: '20' } },
      1,
      zh
        ? '代入两个方程都得到 20 件。'
        : 'Both equations give a quantity of 20 units at this price.',
    ],
    [
      { kind: 'blanks', blanks: { price: '8', quantity: '24' } },
      0.5,
      zh
        ? '价格正确。代入供给函数时还要减去 4。'
        : 'Your price is correct. Remember to subtract 4 in the supply equation.',
    ],
  );

  add(
    {
      id: 'eco101-preview-surplus',
      title: zh ? '消费者剩余' : 'Consumer Surplus',
      type: 'choice',
      publicContent: {
        type: 'choice',
        selectionMode: 'single',
        stem: zh
          ? '小林愿意为一张电影票最多支付 $15.00，实际支付了 $9.50。此次购买给小林带来多少消费者剩余？'
          : 'Lin is willing to pay up to $15.00 for a movie ticket and buys one for $9.50. How much consumer surplus does Lin receive?',
        options: [
          { id: 'A', label: '$5.50' },
          { id: 'B', label: '$9.50' },
          { id: 'C', label: '$15.00' },
          { id: 'D', label: '$24.50' },
        ],
      },
      grading: {
        type: 'choice',
        correctOptionIds: ['A'],
        analysis: zh
          ? '消费者剩余等于最高支付意愿减去实际支付金额。用 $15.00 减去 $9.50，得到 $5.50。'
          : 'Consumer surplus is willingness to pay minus the price paid. Subtract $9.50 from $15.00 to get $5.50.',
      },
    },
    [
      { kind: 'choice', selectedOptionIds: ['A'] },
      1,
      zh ? '正确，消费者剩余为 5.50 美元。' : 'Correct. Lin receives $5.50 in consumer surplus.',
    ],
    [
      { kind: 'choice', selectedOptionIds: ['B'] },
      0,
      zh
        ? '9.50 美元是实际票价。请计算小林愿付金额与票价的差。'
        : 'The ticket costs $9.50. Subtract this from Lin’s willingness to pay.',
    ],
  );
  return { problems, history };
}

export function buildEco101Preview(common: Defaults, lang?: string | null) {
  const language: ProblemContentLanguage = lang === 'zh' || lang === 'zh-CN' ? 'zh-CN' : 'en-US';
  const locales = {
    'en-US': previewPaper(common, 'en-US'),
    'zh-CN': previewPaper(common, 'zh-CN'),
  };
  // Keep the launch snapshot stable across language changes. The ribbon reads
  // public translations, while the matching preview supplies localized images,
  // private reference material and simulated feedback separately.
  const other = language === 'en-US' ? 'zh-CN' : 'en-US';
  const problems = locales[language].problems.map((problem, index) => {
    const translated = locales[other].problems[index];
    const { stem, stemTemplate } = translated.publicContent;
    return {
      ...problem,
      publicContent: {
        ...problem.publicContent,
        translations: {
          [other]: {
            title: translated.title,
            chapterName: translated.chapterName,
            stem,
            stemTemplate,
          },
        },
      },
    };
  });
  return { language, locales, problems, history: locales[language].history };
}
