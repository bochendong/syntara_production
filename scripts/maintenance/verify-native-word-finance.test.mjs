import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url, { jsx: { runtime: 'automatic' } });
const { repairProblemProseMath: repair } = load('../../lib/problem-bank/problem-prose-math.ts');
const { wordPromptInline } = load(
  '../../apps/native/src/components/chat-rich/word-prompt-blocks.ts',
);
const { WordBody } = load('../../apps/native/src/components/problem-bank/ut/word-xml.ts');
const { wordSolutionMath } = load(
  '../../apps/native/src/components/problem-bank/word-solution-math.ts',
);
const { extensions } = createRequire(import.meta.url);
const css = extensions['.css'];
extensions['.css'] = () => {};
const { renderProblemRichTextHtml: render } = load(
  '../../apps/native/src/components/problem-bank/problem-rich-text.tsx',
);
if (css) extensions['.css'] = css;
else delete extensions['.css'];

const solution = (source) => render(wordSolutionMath(source, render(source)));
const text = (html) => html.replace(/<[^>]*>/g, '').replaceAll('\u200b', '');

test('prices stay literal beside percentages in Word, choices, solutions and DOCX', () => {
  const source = 'Costs $12 per unit and rises by$ 6\\%$ each year. Then pay \\$15.';
  const expected = 'Costs $12 per unit and rises by 6% each year. Then pay $15.';
  for (const html of [render(source), solution(source)]) {
    assert.equal(text(html), expected);
    assert.equal(html.match(/data-syntara-math=/g)?.length, 1);
  }
  const parts = [...wordPromptInline(source)];
  assert.deepEqual(
    parts.filter((p) => p.type === 'math').map((p) => p.value),
    ['6\\%'],
  );
  const xml = new WordBody().inline(source);
  assert.match(xml, /Costs \$12 per unit/);
  assert.match(xml, /Then pay \$15/);
  assert.doesNotMatch(xml, /SYNPROTECTED|\\\$/);
  assert.equal(xml.match(/<m:oMath\b/g)?.length, 1);
  for (const label of ['\\$1.1 million', 'decline by \\$15 million', '每件$100，利率$5\\%$。']) {
    assert.equal(text(solution(label)), label.replaceAll('\\$', '$').replace('$5\\%$', '5%'));
  }
});

test('literal dollars, escaped prices inside equations and valid math are not conflated', () => {
  for (const source of ['$2$', '$x$$y$', '$PV=100{,}000=\\$432{,}947.67$', '$e^x-1>0$']) {
    assert.equal(repair(source), source);
    assert.equal(wordSolutionMath(source, render(source)), source);
  }
  assert.equal(text(solution('Pay $1,000, then $2,000.')), 'Pay $1,000, then $2,000.');
  assert.equal(text(render('\x60=D15-$H$7*F15\x60')), '=D15-$H$7*F15');
  assert.equal(
    repair('e^x ante real rate, e^x-dividend date'),
    'ex ante real rate, ex-dividend date',
  );
  assert.equal(repair('\x60e^x ante\x60'), '\x60e^x ante\x60');
  assert.equal(
    text(solution('The peg moves from $1/€$ to $2/€$.')),
    'The peg moves from 1/€ to 2/€.',
  );
  assert.equal(repair('$p=2/€$'), '$p=2/€$');
  assert.match(text(solution('The value is $V=2\\approx\\ $165.84$.')), /≈\$165\.84/);
  assert.match(text(solution('收益为$ P\\approx\\$ 1.53 $每磅。')), /≈\$1\.53/);
});

test('inverted delimiters keep English and Chinese explanation text outside formulas', () => {
  const source = '$At equilibrium,$ Q_S=Q_D $:$ $p^*=44,$ \\qquad $Q^*=12.$';
  assert.match(text(solution(source)), /^At equilibrium, QS=QD:/);
  const response = solution('$P_0=\\frac{60}{1.05}.\n$因此$ \\Delta i<0 $, so$ \\Delta NW/A>0$.');
  assert.doesNotMatch(text(response), /\\|\$|_/);
  assert.match(text(response), /因此.*Δi.*so.*ΔNW/);
  assert.match(
    text(solution('$\\Pi_{call}=N\\max(S_T-115,0).$ $for$ S_T>115 $.')),
    /Πcall.*for ST/,
  );
  assert.match(
    text(
      solution(
        '$$\nConsequently, the budget frontier is b(c)=\\begin{cases}1,&c>0\\end{cases}\n$$',
      ),
    ),
    /^Consequently, the budget frontier is/,
  );
});

test('only split merged payoff tables if every restored row matches the divider', () => {
  const header = '| Stock | Short put | Payoff |\n|---|---:|---:|\n';
  const merged =
    '$|$ $S_T<50$ | $-(60-S_T)$ | $-10$ | $|$ 50 \\leq S_T < 60 $|$ - $60-S_T$ | $S_T-60$ $|$ | $S_T \\geq 60$ | $0$ | $0$ |';
  const html = solution(header + merged);
  assert.equal(html.match(/<td>/g)?.length, 9);
  assert.doesNotMatch(text(html), /\\|\$|_/);
  for (const bad of [header + merged + ' |', header + '| $|x|$ | | $0$ |']) {
    assert.equal(wordSolutionMath(bad, ''), bad);
  }
});

test('repair only damaged list markers, closing braces and split logarithms', () => {
  assert.equal(
    repair('1. $f(x)$ is zero. $2.$ f(1)=0 $.$ 3. $g(x)=2$.'),
    '1. $f(x)$ is zero.\n2. $f(1)=0$.\n3. $g(x)=2$.',
  );
  assert.equal(repair('Use $-$ for subtraction.'), 'Use $-$ for subtraction.');
  assert.equal(wordSolutionMath('$$ $x=\\ln$ 、 $e^2+1$.$', ''), '$x=\\ln(e^2+1)$.');
  assert.equal(wordSolutionMath('Concave up for $x>0}.', ''), 'Concave up for $x>0$.');
  const multiline = '$x=\\frac{1}{2}\n=0.5.$';
  assert.equal(wordSolutionMath(multiline, render(multiline)), multiline);
});

test('keep identifiers, adjacent equations and literal code escapes intact', () => {
  assert.equal(
    repair('Read $\x60train.csv\x60$ $named \x60df\x60$.'),
    'Read \x60train.csv\x60 named \x60df\x60.',
  );
  for (const source of [
    '$x$ and \x60name\x60 and $y$',
    '\x60\\$15\x60',
    '~~~python\nprint("$15 per unit")\n~~~',
  ]) {
    assert.equal(repair(source), source);
  }
  assert.equal(
    wordSolutionMath('1. \x60"\\n"\x60\\n2. $\\nu=1$', ''),
    '1. \x60"\\n"\x60\n2. $\\nu=1$',
  );
  const listing = '1. One.\\n2. Example:\\n\x60\x60\x60python\\nx = 1\\n\x60\x60\x60\\nDone.';
  assert.equal(wordSolutionMath(listing, ''), listing.replaceAll('\\n', '\n'));
});
