// Only replace a known instruction if the teacher has kept its exact wording.
// Later lines may contain deliberately malformed formulas for students to assess.
const instructions = new Map<string, [string, string]>();

function add(ids: string, original: string, english: string) {
  for (const id of ids.split(' ')) instructions.set(id, [original, english]);
}

add(
  '6E89B7B2',
  '按本讲的正式记法逐一判断下列式子是否合规，并说明不合规的原因。',
  'For each expression, decide whether it follows the rules of official notation used in this lecture. If it does not, explain why.',
);
add(
  '7A5CF2E5',
  '分别指出下列两个式子的主连接词。',
  'Identify the main connector in each of the following two formulas.',
);
add(
  '2D1CF800',
  '改写为非正式记法，保留消除歧义所必需的括号。',
  'Rewrite each formula in informal notation, keeping only the parentheses needed to avoid ambiguity.',
);
add(
  '55F24DCC',
  '把下列十五个式子依次归为正式记法、非正式记法或不合式。',
  'Classify the following fifteen expressions in order as Official, Informal, or Not Well-Formed.',
);
add(
  '49C0A38E',
  '根据前面的承诺，逐行填写最后一列的真值。',
  'Use the promise above to fill in the truth value in the last column of each row.',
);
add(
  '5A61ABF5',
  '按表中顺序填写真值，并指出主连接词所在列。',
  'Fill in the truth values in the order shown and identify the column for the main connector.',
);
add(
  '4431A39D',
  '判断下面的论证是否有效，并解释原因。',
  'Is the following argument valid? Explain your answer.',
);
add(
  '40C4D074',
  '判断下面的论证是否有效。若无效，给出反例。',
  'Is the following argument valid? If it is invalid, give a counterexample.',
);
add(
  '5E8D16BD',
  '补全真值表，判断论证是否有效。',
  'Complete the truth table and determine whether the argument is valid.',
);
add(
  '4B5D40EA',
  '将句子符号化，再判断四种情况中哪些符合这句话。',
  'Symbolize the sentence, then determine which of the four cases make it true.',
);
add(
  '55458C5D',
  '找出三句话各自的前件与后件，并写成条件命题。',
  'Identify the antecedent and consequent of each of the three sentences and rewrite each as a conditional.',
);
add(
  '3CC5B394',
  '将下列三个句子分别写成符号表达式。',
  'Symbolize each of the following three sentences.',
);
add(
  '4EEBB36E',
  'R 表示 Ruchi 到场，S 表示会议有趣。',
  'Let $R$ mean “Ruchi shows up to the meeting” and $S$ mean “The meeting is fun.”',
);
add(
  '27071A50',
  '判断下面的论证是否有效，尝试用推导规则证明。',
  'Is the following argument valid? Try to prove its validity using the rules of inference.',
);
add(
  '6A308501 0D927958 1176D567 71817D97',
  '用直接推导证明下列结论。',
  'Prove the following conclusion by direct derivation.',
);
add(
  '62EAB025',
  '使用条件推导，从 ~Q 推出 (P→Q)→~P。',
  'Use conditional derivation to derive $(P→Q)→∼P$ from $∼Q$.',
);
add(
  '4D0A1D76 5097686F 13A9E5FA',
  '用条件推导证明下列结论。',
  'Prove the following conclusion by conditional derivation.',
);
add(
  '2B4021E3 39B70DCA 6CB3F811 0A83CF43 656C3A37',
  '使用间接推导，写出假设和导致矛盾的两行。',
  'Use indirect derivation. State the assumption and identify the two lines that yield a contradiction.',
);
add(
  '39DAB3A2',
  '用嵌套推导证明 ~(P→Q)→Q ∴ P→Q。',
  'Use nested derivations to prove $∼(P→Q)→Q ∴ P→Q$.',
);
add(
  '722E3A8B 45A8E1BB 050FBDC2 790C616B 57E30EB5 1C844273',
  '用嵌套推导证明下列结论。',
  'Use nested derivations to prove the following conclusion.',
);
add(
  '15C20A1C',
  '自行设置中间证明目标，证明 (Q→~~S)→(~R→~S) ∴ S→R。',
  'Choose your own intermediate goals and prove $(Q→∼∼S)→(∼R→∼S) ∴ S→R$.',
);
add(
  '24A6A365 5204FDE2 012BC9A9 61458CF1 0204366A 0E0A0B7F',
  '写出完整推导，给出每行使用的规则和依据。',
  'Give a complete derivation. For each line, cite the rule and any lines you used.',
);
add(
  '5A6AF701',
  '沿用 Cx 表示 x 是猫、Ex 表示 x 邪恶，选择正确译式。',
  'Choose the correct translation. As before, $Cx$ means “$x$ is a cat” and $Ex$ means “$x$ is evil.”',
);
add(
  '7BC427DF',
  '将英语句子符号化。Hx 表示甜食，Fx 表示好。',
  'Symbolize the sentence using $Hx$ for “$x$ is a sweet” and $Fx$ for “$x$ is good.”',
);
add(
  '52ACE0F8',
  '将英语句子符号化。Ix 表示巧克力，Lx 表示使我的朋友中毒。',
  'Symbolize the sentence using $Ix$ for “$x$ is a chocolate” and $Lx$ for “$x$ poisoned my friend.”',
);
add(
  '04B549C8',
  '将英语句子符号化。Ix 表示巧克力，Fx 表示好。',
  'Symbolize the sentence using $Ix$ for “$x$ is a chocolate” and $Fx$ for “$x$ is good.”',
);
add(
  '10DC005D',
  '将英语句子符号化。Ix 表示巧克力，Fx 表示好，Kx 表示应当享用。',
  'Symbolize the sentence using $Ix$ for “$x$ is a chocolate,” $Fx$ for “$x$ is good,” and $Kx$ for “$x$ should be enjoyed.”',
);
add(
  '1FCE98B2',
  '逐式指出哪些变量出现是自由的。',
  'Identify every free occurrence of a variable in each formula.',
);
add(
  '7FE7199B',
  'Fx 表示 x 是餐馆，Gx 表示 x 好。',
  'Let $Fx$ mean “$x$ is a restaurant” and $Gx$ mean “$x$ is good.”',
);
add(
  '0DB6B8EC',
  '核对下面各项。若没有正确选项，请自行写出原式的否定。',
  'Check each option. If none is correct, write the negation of the original formula yourself.',
);
add(
  '315F1AE4',
  '用 Hx 表示甜食、Fx 表示好，将两个句子分别符号化。',
  'Symbolize each sentence using $Hx$ for “$x$ is a sweet” and $Fx$ for “$x$ is good.”',
);
add(
  '081E3332',
  '将下列句子符号化。Fx 表示圆，Gx 表示方。',
  'Symbolize the sentence using $Fx$ for “$x$ is round” and $Gx$ for “$x$ is square.”',
);
add(
  '5030CF99',
  '将下列句子符号化。Fx 表示精神的，Gx 表示物质的。',
  'Symbolize the sentence using $Fx$ for “$x$ is mental” and $Gx$ for “$x$ is physical.”',
);
add(
  '410D3444',
  '将下列句子符号化。Fx 表示士兵，Gx 表示喜欢战争。',
  'Symbolize the sentence using $Fx$ for “$x$ is a soldier” and $Gx$ for “$x$ loves war.”',
);
add(
  '1196F2DC',
  '将下式中的 x 分别实例化为 y、a、x，写出三条结果。',
  'Instantiate the following formula by substituting $y$, $a$, and $x$ in turn for $x$. Write out all three results.',
);
add(
  '3148AA69',
  '根据给定前提，使用 EI 实例化。',
  'Apply existential instantiation (EI) to the given premise.',
);
add(
  '204D26AF',
  '针对这个合取式写出三种存在推广结果。',
  'Write three different existential generalizations of this conjunction.',
);
add(
  '1332217C',
  '使用全称推导证明下列结论，末式中的全称量词约束 x。',
  'Prove the following conclusion by universal derivation. The universal quantifier in the final formula binds $x$.',
);
add(
  '3409E1C9 542AA247 00C95361 04DE53C5 14AD0D5A 3201E3A2',
  '完成下列推导，注明每一步的依据。',
  'Complete the following derivation and justify each step.',
);
add(
  '51645D5F',
  '令 a 指代 PHL245，L(xy) 表示 x 喜欢 y。将下句符号化。',
  'Let $a$ denote PHL245 and $L(xy)$ mean “$x$ likes $y$.” Symbolize the following sentence.',
);
add(
  '4E970351',
  '沿用 a 代表 PHL245、L(xy) 代表 x 喜欢 y。符号化下句。',
  'Symbolize the following sentence. As before, $a$ denotes PHL245 and $L(xy)$ means “$x$ likes $y$.”',
);
add(
  '50FD2EFB',
  '将句子符号化。Gx 表示 x 是人，F(xy) 表示 x 是 y 的父亲。',
  'Symbolize the sentence using $Gx$ for “$x$ is a person” and $F(xy)$ for “$x$ is the father of $y$.”',
);
add(
  '26435961 0B86B0EB 79B90D46 049849F8',
  '将句子符号化。Fx 表示学生，Gx 表示老师，Hx 表示科目，S(xyz) 表示 x 跟 z 学习 y。',
  'Symbolize the sentence using $Fx$ for “$x$ is a student,” $Gx$ for “$x$ is a teacher,” $Hx$ for “$x$ is a subject,” and $S(xyz)$ for “$x$ studies $y$ with $z$.”',
);
add(
  '2813CE9D',
  '分别表示 Tom 是加拿大人、Tom 的表亲、Tom 的表亲是加拿大人。',
  'Write “Tom is Canadian,” “Tom’s cousin,” and “Tom’s cousin is Canadian” in symbolic notation.',
);
add(
  '012F6966',
  '将下句符号化。Fx 表示 x 是偶数，a(x) 表示 x 的立方，b(x) 表示 x 的平方，c 代表 2。',
  'Symbolize the sentence. Let $Fx$ mean “$x$ is even,” $a(x)$ denote the cube of $x$, $b(x)$ denote the square of $x$, and $c$ denote $2$.',
);
add(
  '08F929D7',
  'Fx 表示人，L(xy) 表示 x 爱 y。将下列泛指句符号化。',
  'Symbolize the following generic statement using $Fx$ for “$x$ is a person” and $L(xy)$ for “$x$ loves $y$.”',
);
add(
  '1CD1E501',
  '无向边为 AB、AC、AD、AE、BC、BE、BF、DE、EF。其余顶点对均不相连，没有自环。',
  'The undirected edges are $AB$, $AC$, $AD$, $AE$, $BC$, $BE$, $BF$, $DE$, and $EF$. No other pairs of vertices are adjacent, and there are no loops.',
);
add(
  '366428B1',
  '将句子符号化。Fx 表示人，G(xy) 表示 x 爱 y。',
  'Symbolize the sentence using $Fx$ for “$x$ is a person” and $G(xy)$ for “$x$ loves $y$.”',
);
add(
  '57AD0741',
  '沿用前面的符号表，将下句写成符号语言。',
  'Translate the following sentence into symbols using the preceding key.',
);
add(
  '074333E1 40FC6EA9',
  'Cx 表示胡萝卜，A(xy) 表示 x 吃了 y，a 是 Avery。将下句符号化。',
  'Symbolize the following sentence. Let $Cx$ mean “$x$ is a carrot,” $A(xy)$ mean “$x$ ate $y$,” and $a$ denote Avery.',
);
add(
  '5C68DA40',
  'Bx 表示桌游，A(xy) 表示 x 玩了 y，b 是 Beth。将下句符号化。',
  'Symbolize the following sentence. Let $Bx$ mean “$x$ is a board game,” $A(xy)$ mean “$x$ played $y$,” and $b$ denote Beth.',
);
add(
  '1ACBBE96',
  '在三元素论域上分别给出反例，令各论证的前提真而结论假。',
  'For each argument, give a countermodel with exactly three elements in which all the premises are true and the conclusion is false.',
);
add(
  '72B14195 67FF1BA7 32340E09',
  '构造有限反模型，令前提为真而结论为假。',
  'Construct a finite countermodel in which all the premises are true and the conclusion is false.',
);
add(
  '01D42B62',
  '使用 EI 和 EG 推导，说明两次推广分别替换了哪个位置。',
  'Give a derivation using EI and EG. Specify which occurrence you replaced in each of the two generalizations.',
);
add(
  '36A58CF3',
  'Gx的x，它到底是属于里面的universal 还是外面的existential',
  'Does the inner universal quantifier or the outer existential quantifier bind the $x$ in $Gx$?',
);
add(
  '74E92A81',
  '检查下面用 AV 写出的中间式，能否得到图中的最终目标？',
  'Check the intermediate formula obtained using AV below. Can you derive the final goal shown in the figure?',
);
add(
  '5A3264D4',
  '用存在推广证明 Fb(a) ∴ ∃x Fb(x)。',
  'Use existential generalization to prove $Fb(a) ∴ ∃x Fb(x)$.',
);
add(
  '491B05F7',
  '检查下图推导的错误，并用 Fa 与 Gb(a) 正确推出 ∃x(Fx∧Gb(x))。',
  'Find the error in the derivation below. Then give a correct derivation of $∃x(Fx∧Gb(x))$ from $Fa$ and $Gb(a)$.',
);
add('4651354C', '002 错误版', '002 Incorrect derivation');
add(
  '1525C7C3 56004D7E 265613FF 100B074F 19D3029E 2E2FC23B',
  '写出完整推导，并注明量词规则。',
  'Give a complete derivation and identify the quantifier rules you use.',
);
add(
  '62871517',
  '使用同一性的对称规则，从 a=b 推出 b=a。',
  'Use symmetry of identity to derive $b=a$ from $a=b$.',
);
add(
  '0F0D3370',
  '使用同一性替换，从 a=b 和 Fa 推出 Fb。',
  'Use substitution of identicals to derive $Fb$ from $a=b$ and $Fa$.',
);
add(
  '296A13DE',
  '证明下列双条件命题，分别推导两个方向。',
  'Prove the following biconditional by deriving each direction separately.',
);
add(
  '04CA135E',
  '根据三个前提推导结论，注明同一性替换和量词规则。',
  'Derive the conclusion from the three premises. Identify each use of substitution of identicals and the quantifier rules.',
);

export function phlInstruction(id: string, text: string): string {
  const entry = instructions.get(id);
  if (!entry || text.split(/[\r\n]/, 1)[0] !== entry[0]) return text;
  return entry[1] + text.slice(entry[0].length);
}
