// Only substitute the printed fragments at these anchors in the built-in handouts.
// Other occurrences can be intentional distractors or statements to disprove.
export const logicSymbols: Record<string, Record<string, [string, string][]>> = {
  'MAT102-01': {
    '77D0D779': [['语文作业和英语作业', '语文作业和数学作业']],
    '3C42A502': [['A, B为C为什么值的时候', 'A, B, C 分别为什么值的时候']],
    '30A72DB4': [['A, B为C为什么值的时候', 'A, B, C 分别为什么值的时候']],
    '74C39E0B': [['Ø', '∅']],
    '4C259C78': [['Ø', '∅']],
    '59F0773E': [['Ø', '∅']],
    '791B6295': [['Ø', '∅']],
    '2AA1DEE6': [['Ø', '∅']],
    '1F95ADA2': [['Ø', '∅']],
    '4B8C0E07': [['Ø', '∅']],
    '5703060C': [['Ø', '∅']],
    '50FB298B': [['Ø', '∅']],
    '4E75986E': [['Ø', '∅']],
    '23C9D9F7': [['Ø', '∅']],
    '11BB9A12': [['Ø', '∅']],
    '4198FC9D': [
      ['Ø', '∅'],
      ['The intersection', 'The difference'],
    ],
    '08C2637F': [
      ['Ø', '∅'],
      ['$.. The Cartesian Product', '$. The Cartesian Product'],
    ],
    '246FC113': [['Ø', '∅']],
    '5F9E880A': [
      ['Ø', '∅'],
      ['$.. The Cartesian Product', '$. The Cartesian Product'],
    ],
    '5FD5D7CD': [['\\left(1,Ø\\space \\right),\\space (2,Ø)', '\\left(1,∅\\right),\\space (2,∅)']],
    '1A827E19': [['Ø', '∅']],
    '06202440': [['The intersection', 'The difference']],
    '78BE0D4B': [['$.. The Cartesian Product', '$. The Cartesian Product']],
    '361CA9F4': [['{R}^{N}', '{N}^{R}']],
    '2D9F858B': [['A∈Z\\mid', 'A⊆Z\\mid']],
  },
  'MAT102-02': {
    '5AE7D374': [['(Cx\\to E$))', '(Cx\\to Ex)$']],
    '7F954776': [['∀(', '∀x(']],
    '1CE363AB': [['∃(', '∃x(']],
    '6F337FE0': [['∀(', '∀x(']],
    '11D50E30': [['\\right)\\right)$', '\\right)\\right))$']],
    '20AA192E': [['对于某个特指specific的y，都有一个x', '同一个特定的 y 对所有 x 都适用']],
    '6DEA0F95': [['$A*B$', '$A×B$']],
    '24B2E504': [['(4,$\\frac{1}{2})$', '$(4,\\frac{1}{2})$']],
  },
  'MAT102-03': {
    // The teacher's solution and the repeated exercise both negate P.
    '0DBA9959': [['\\to P(x)$', '\\to \\sim P(x)$']],
    '4B1CDA0C': [
      ['存在一个整数$x$，对于任意的整数$y，x+y>0$', '存在一个整数$y$，对于任意的整数$x$，$x+y>0$'],
    ],
    '18F86C21': [
      [
        '$∃x>0,\\space (x≥y+ϵ)\\land (x≤1)\\to x<y$',
        '$∃x>0,\\space (((x≥y+ϵ)\\land (x≤1))\\to x<y)$',
      ],
    ],
    '6D94C054': [['如果我有考试的答案', '如果我没有考试的答案']],
    '18EC92F3': [
      [
        '如果我把没有考试答案发给大家，那么我一定有没有考试答案',
        '如果我没有把考试答案发给大家，那么我一定没有考试答案',
      ],
    ],
    '717D6E3D': [['Q(x))$', 'Q(x)$']],
    '39A9062F': [['(x≤1))\\to', '(x≤1)))\\to']],
  },
  'MAT102-04': {
    '699AA714': [['whether∼possesses', 'whether $∼$ possesses']],
    '1F435D15': [['Z/\\{0\\}', 'Z∖\\{0\\}']],
    '3B1075A7': [['if it is total', 'if it is a partial order and is total']],
    '66925F5D': [['if it is not total', 'if it is reflexive, anti-symmetric, and transitive']],
  },
  'MAT102-05': {
    '15EF1339': [['g is not an injection.', 'f is not an injection.']],
    '752A213E': [['g is not a surjection.', 'f is not a surjection.']],
    '0FDF1CC4': [['g\\space o\\space f', 'g\\circ f']],
    '752296B2': [['g\\space o\\space f', 'g\\circ f']],
    '1B2D86E3': [['g\\space o\\space f', 'g\\circ f']],
    '19E4A647': [['g\\space o\\space f', 'g\\circ f']],
    '366A24F8': [['g\\space o\\space f', 'g\\circ f']],
    '03CF5975': [['g\\space o\\space f', 'g\\circ f']],
    '7F08E7B4': [['g\\space o\\space f', 'g\\circ f']],
    '4180C12D': [['g\\space o\\space f', 'g\\circ f']],
    '7DEC29F4': [
      ['g\\space o\\space f', 'g\\circ f'],
      ['{f}^{-1}\\space o\\space {g}^{-1}', '{f}^{-1}\\circ {g}^{-1}'],
    ],
    '2120160D': [
      ['g\\space o\\space f', 'g\\circ f'],
      ['{f}^{-1}\\space \\space o\\space {g}^{-1}', '({f}^{-1}\\circ {g}^{-1})'],
    ],
    '6DFFB86D': [['g\\space o\\space f', 'g\\circ f']],
    '68E504DC': [['fo\\space g', 'f\\circ g']],
    '398F7DB1': [
      ['g\\space o\\space f\\left({x}_{1}', '(g\\circ f)\\left({x}_{1}'],
      ['g\\space o\\space f\\left({x}_{2}', '(g\\circ f)\\left({x}_{2}'],
    ],
    '5674A56B': [
      ['g\\space o\\space f\\left({x}_{1}', '(g\\circ f)\\left({x}_{1}'],
      ['g\\space o\\space f\\left({x}_{2}', '(g\\circ f)\\left({x}_{2}'],
      ['g\\space o\\space f\\space $', 'g\\circ f\\space $'],
    ],
    '685111F3': [['g\\space o\\space f\\left(x', '(g\\circ f)\\left(x']],
    '5B30280C': [['g\\space o\\space f\\left(x', '(g\\circ f)\\left(x']],
    '18ACEB6B': [['{f}^{-1}\\space o\\space {g}^{-1}', '{f}^{-1}\\circ {g}^{-1}']],
    '2DE79014': [['-\\space 1$', '-\\frac{1}{2}$']],
    '34CDC588': [
      ['g\\left', 'f\\left'],
      ['=g(', '=f('],
    ],
    '41850989': [['two natural numbers', 'two distinct natural numbers']],
    '7C85F185': [['\\right)))$', '\\right))$']],
    '2AFC581F': [['(s\\right)', '(x\\right)']],
    '7E2FE33B': [['(s\\right)', '(x\\right)']],
  },
  'MAT102-07': {
    '3A562B29': [
      [
        'Let $a,b∈Z$ with and assume $b\\space $that does not divide $a$ .',
        'Let $a,b\\in\\mathbb{Z}$ with $b\\ne 0$ and assume that $b$ does not divide $a$.',
      ],
    ],
    '25F56A6E': [['Algroithm', 'Algorithm']],
    '2F8A7103': [["+d{b}^{'}", "-d{b}^{'}"]],
    '0D02411E': [['k-m', 'm-k']],
    '5977241A': [
      ['a product of distinct primes, in a unique way', 'a product of primes, unique up to order'],
    ],
    '3DC8CE1C': [['t is an irrational number', 't is a rational number']],
    '317F73EB': [['t is an irrational number', 't is a rational number']],
    '691A2014': [['211', '221']],
    '25C15E9F': [
      [
        '$n∈Q,\\space {n}^{2}<2\\space and\\space n<0$',
        '$\\{n∈Q:\\space {n}^{2}<2\\space and\\space n<0\\}$',
      ],
    ],
    '0657B58F': [['$n∈R:0≤n≤1$', '$\\{n∈R:0≤n≤1\\}$']],
  },
  'MAT102-08': {
    '052F55DA': [['Given $p$ is a prime number, prove', 'Given $p$ is an odd prime number, prove']],
    '160E2553': [['ax-1=py', 'ax-1=-py']],
    '78BE7279': [['p≡{a}^{p}', 'a≡{a}^{p}']],
    '5B8C1EBC': [['Willison‘s', 'Wilson’s']],
    '412793D8': [
      ['{a}_{1}+{b}_{1}≡', '{a}_{1}+{a}_{2}≡'],
      ['{a}_{2}={b}_{1}', '{a}_{2}≡{b}_{1}'],
    ],
    '75B28A28': [
      [
        '',
        'Suppose that $a,b,n∈Z^{+}$ and that $a≡b\\pmod{n}$. Show that $\\gcd(a,n)=\\gcd(b,n)$.',
      ],
    ],
    '72460F97': [['_{p}^{-1}', '_{7}^{-1}']],
    '77C9BBDC': [['_{p}^{-1}', '_{7}^{-1}']],
    '5B5A4671': [['{\\left[{2}^{-1}\\right]}_{8}', '{\\left[2\\right]}_{8}^{-1}']],
    '4BC55113': [
      ['!=1*', '!≡1*'],
      ['\\right)=-1', '\\right)≡-1'],
    ],
  },
  'MAT102-09': {
    '201CEF9E': [['{r}_{m}', '{r}_{\\ell}']],
    '5878DD47': [['{r}_{m}', '{r}_{\\ell}']],
    '31FD314D': [['={R}_{k}+', '={R}_{m}+']],
  },
  'MAT102-10': {
    '2492D591': [['$(R,+)≅(Q,+).$', '$(\\mathbb R,+)\\not\\cong(\\mathbb Q,+).$']],
    '4F49110B': [['of order $n$', 'of order $2n$']],
    '6445264D': [
      [
        '${1}_{5}=1,{2}_{5}=4,{3}_{5}=4,{4}_{5}=2$',
        '$|{1}_{5}|=1,|{2}_{5}|=4,|{3}_{5}|=4,|{4}_{5}|=2$',
      ],
    ],
    '7B23C74A': [['$k∈G,$', '$k∈{Z}^{+},$']],
    '586056C1': [['$H\\space =\\space G$', '$H\\space ≠\\space G$']],
    '271B3A8B': [['order = size of n', 'order = size of the finite group']],
    '0752350E': [['⟨{a}^{k}⟩⊆⟨{a}^{d}⟩', '⟨{a}^{d}⟩⊆⟨{a}^{k}⟩']],
    '771E0EEB': [
      [
        '$ϕ({\\left[a\\right]}_{6})-ϕ(\\left[{b}_{6}\\right])$ $=\\space 2{\\left[a\\right]}_{6}-2{\\left[b\\right]}_{6}\\space =\\space 2({\\left[a\\right]}_{6}-{\\left[b\\right]}_{6})\\space =\\space 12k$',
        '$2a-2b=2(a-b)$ $=12k$',
      ],
    ],
    '39CC0111': [
      [
        '$ϕ({\\left[a\\right]}_{6})\\space ≡ϕ\\left({\\left[b\\right]}_{6}\\right)(mod\\space 12)$',
        '$ϕ([a]_{6})=[2a]_{12}=[2b]_{12}=ϕ([b]_{6})$',
      ],
    ],
    '140BD220': [['R\\space \\{0\\}', 'R∖\\{0\\}']],
    '56DD185A': [['(⇒)', '(⇐)']],
    '16CFCEE1': [['($⟸$)', '($⇒$)']],
    '2E272D2E': [['', '•']],
    '2FFCF8D5': [['', '•']],
  },
  'MAT102-extra-1': {
    '45BAB71C': [['语文作业和英语作业', '语文作业和数学作业']],
    '42291913': [['A, B为C为什么值的时候', 'A, B, C 分别为什么值的时候']],
    '2E5B4DB7': [['A, B为C为什么值的时候', 'A, B, C 分别为什么值的时候']],
  },
  'MAT102-extra-3': {
    '4443CFE4': [
      ['a injection form $A$', 'an injection from $A$'],
      ['a injection form$\\space B$ to $A$', 'an injection from $\\mathbb{N}$ to $A$'],
    ],
  },
  'PHL245-01': {
    '6A6D0077': [['the conclusion are true', 'the conclusion is true']],
    '4E100A34': [
      [
        'A deductive argument is valid if and only if:',
        'A deductive argument is invalid if and only if:',
      ],
    ],
    '58645CC2': [
      [
        'At least one TVA where all the premises are true, then the conclusion is also true.',
        'There is at least one TVA on which all the premises are true and the conclusion is false.',
      ],
    ],
    '73DD368E': [['is a tautology if and only if', 'is contingent if and only if']],
    '55F24DCC': [['把图中的十五个式子', '把下列十五个式子']],
    // The two dotted shapes stand for sentences. Word's ⨀ is a large
    // operator in display math, so use the ordinary circled dot next to ⊡.
    '31128ED2': [['⨀', '⊙']],
    '11DE8661': [['⨀', '⊙']],
    '20D5E9D1': [['⨀', '⊙']],
    '590C756F': [['语文作业和英语作业', '语文作业和数学作业']],
    '25F3B71D': [['\\land Z)$', '\\land Z$']],
    '0D2ACCDA': [
      ['P\\to ∼P', 'P\\land ∼P'],
      ['F$$T$$T$', 'F$$T$$F$'],
    ],
  },
  'PHL245-02': {
    '3C89BF13': [
      [
        '这些需要用P$⨁$Q来表达',
        '“not both” 是 $∼(P\\land Q)$。只有“Exactly/Only one”才用 $P\\oplus Q$ 来表达',
      ],
    ],
    '7B1B29CD': [['要想后半部分一定为True', '要想后半部分一定为False']],
  },
  'PHL245-04': {
    '36C022E5': [
      ['要么是找到P，使用MT，要么是找到～Q 使用MP', '找到 $P$ 时使用 MP，找到 $∼Q$ 时使用 MT。'],
    ],
    '4CB86A12': [['Modus Ponens (MT)', 'Modus Tollens (MT)']],
    '590C7ACE': [['Modus Ponens (MT)', 'Modus Tollens (MT)']],
    '04D2490F': [['Modus Ponens (MT)', 'Modus Tollens (MT)']],
  },
  'PHL245-07': {
    '6F1C435A': [['∀x\\space Fx\\to P∴', '(∀x\\space Fx)\\to P∴']],
    '5ACEB6AD': [['∀x\\space Fx\\to P=T', '((∀x\\space Fx)\\to P)=T']],
    '1D83FED1': [['因为一共就两个变量，因此', '因为论域中只有两个对象，所以']],
    '2C620867': [
      ['这句话的前提一定是错的', '要让这个全称命题成立，每个对象都必须使蕴含式的前件为假。'],
    ],
    '57BA8CE7': [
      ['$F和G要么一样，F和H要么一样，G和H要么一样$', '$F\\cap G=F\\cap H=G\\cap H=\\varnothing$'],
    ],
    '2ABC6178': [
      [
        '但是我们想要它不成立，因此，我们需要FGH都不一样',
        '三个集合必须两两不交，可以让它们各含一个不同的元素。',
      ],
    ],
    '4AD854BA': [['(Cx\\to E$))', '(Cx\\to Ex)$']],
    '7CCE99D4': [['∀(', '∀x(']],
    '4C328801': [['∃(', '∃x(']],
    '0A9678F7': [
      ['(Mx\\to', '\\left(Mx\\to'],
      ['\\right)\\right)\\right)$', '\\right)\\right)\\right)\\right)$'],
    ],
    '3EA9062F': [['Ax\\land Dx', 'Ax\\lor Dx']],
    '29C00F1C': [['Ax\\land Dx', 'Ax\\lor Dx']],
    '66CE96CC': [['$F0\\to P\\land F1\\to P=T$', '$(F0\\land F1)\\to P=T$']],
    '18AC3CE4': [['$F0\\to P=F\\land F1\\to P=F$', '$((F0\\to P)\\land (F1\\to P))=F$']],
    '5E92074A': [['$，那么一定是, 能满足J的集合为空', '$ 为假，那么满足 J 的集合必须为空']],
    '57054ECE': [
      [
        '$∀x\\left(Fx\\land Gx\\right)\\lor \\left(Fx\\land Hx\\right)\\lor \\left(Gx\\land Hx\\right)=False$',
        '$∀x\\,∼((Fx\\land Gx)\\lor (Fx\\land Hx)\\lor (Gx\\land Hx))=T$',
      ],
    ],
  },
  'PHL245-08': {
    '5BF543FA': [['$p(m)$1 EI', '$P(m)$ (1 EI)']],
    '05E85D63': [['$P(x)$: Day $x$ is', '$P(x)$: Day $x$ is snowy.']],
    '69F82DD4': [['$P(x)$: Day $x$ is', '$P(x)$: Day $x$ is snowy.']],
    '08E7808C': [['$W(p)$4 6 MP', '$W(p)$ (4, 5 MP)']],
    '1F88DCB7': [['$∼\\left(Hi\\land ∼Gi\\right)$            5, 10 ID', '$Li$ (5, 10 ID)']],
    '696201A6': [['$s$ is a day', '$m$ is a day']],
    '675472C6': [['$s$ is a day', '$m$ is a day']],
    '70837790': [['$s$ is a day', '$m$ is a day']],
    '1F4BBAB2': [['$s$ is a day', '$m$ is a day']],
    '1A83B761': [['$s$ is a day', '$m$ is a day']],
    '2D87E20E': [['p(x)$', 'P(x)$']],
    '6100300A': [['$∃x\\space Fx\\land Gx$', '$∃x\\space (Fx\\land Gx)$']],
    '79CFBE7E': [['$∃y\\space Fy\\land Gy$', '$∃y\\space (Fy\\land Gy)$']],
    '4AB8AA4D': [['$∃x\\space Fx\\land Ga$', '$∃x\\space (Fx\\land Ga)$']],
    '0EED8A31': [['$∃z\\space Fa\\land Gz$', '$∃z\\space (Fa\\land Gz)$']],
    '531E42B4': [['$∃x\\space Fa\\land Ga$', '$∃x\\space (Fa\\land Ga)$']],
    '1F825AEC': [
      ['$k∈P$', '$p∈P$'],
      ['$1 EI', '$ (1 EI)'],
    ],
    '1F3122AF': [['P2 UI/i', 'P3 UI/i']],
    '6846AA5E': [['P3 UI/i', 'P4 UI/i']],
    '6138E9D5': [
      [
        '$\\space \\space \\space Hi\\space \\land ∼Li\\space \\space \\space $            8, 9 ADJ',
        '$Hi\\land ∼Gi$    (9, 4 ADJ)',
      ],
    ],
    '052460B8': [['∴∀(', '∴∀x(']],
    '6AF7BEF6': [['$∃', '$∀']],
  },
  'PHL245-10': {
    '12CCFD95': [['∀x\\space Fx\\to P∴', '(∀x\\space Fx)\\to P∴']],
    '3F36A203': [['∀x\\space Fx\\to P=T', '((∀x\\space Fx)\\to P)=T']],
    '1F8EAAAE': [['因为一共就两个变量，因此', '因为论域中只有两个对象，所以']],
    '39027648': [
      ['这句话的前提一定是错的', '要让这个全称命题成立，每个对象都必须使蕴含式的前件为假。'],
    ],
    '7C3686FE': [
      ['$F和G要么一样，F和H要么一样，G和H要么一样$', '$F\\cap G=F\\cap H=G\\cap H=\\varnothing$'],
    ],
    '52E5AE37': [
      [
        '但是我们想要它不成立，因此，我们需要FGH都不一样',
        '三个集合必须两两不交，可以让它们各含一个不同的元素。',
      ],
    ],
    '679AE321': [['\\right)\\right)$', '\\right)\\right))$']],
    '38D7B898': [['对于某个特指specific的y，都有一个x', '同一个特定的 y 对所有 x 都适用']],
    '3ED79E1B': [['$F0\\to P\\land F1\\to P=T$', '$(F0\\land F1)\\to P=T$']],
    '6C0DF582': [['$F0\\to P=F\\land F1\\to P=F$', '$((F0\\to P)\\land (F1\\to P))=F$']],
    '455E1B87': [['$，那么一定是, 能满足J的集合为空', '$ 为假，那么满足 J 的集合必须为空']],
    '11027C97': [
      [
        '$∀x\\left(Fx\\land Gx\\right)\\lor \\left(Fx\\land Hx\\right)\\lor \\left(Gx\\land Hx\\right)=False$',
        '$∀x\\,∼((Fx\\land Gx)\\lor (Fx\\land Hx)\\lor (Gx\\land Hx))=T$',
      ],
    ],
    '6A82617A': [['∀y(Cx', '∀y(Cy']],
    '7E6057FF': [['∃y(Cx', '∃y(Cy']],
    '0DB131C4': [['∃y\\left(Dx', '∃y\\left(Dy']],
    '62433DDC': [
      [
        '$∃x\\space \\left(Dx\\land C\\left(fx\\right)\\right)\\land ∃y\\left(Dx\\land C\\left(cy\\right)\\land x≠y\\right)$',
        '$∃x∃y(Dx\\land Dy\\land C(fx)\\land C(cy)\\land x≠y)$',
      ],
    ],
    '195CC4CC': [['\\right)\\right)$', '\\right)\\right))$']],
    '0CEE72B7': [
      [
        '$∃x(Fx\\land A\\left(h\\space \\left(x\\right)h\\left(b\\left(a\\right)\\right)\\right)$',
        '$∼∃x(Fx\\land A(h(x)h(b(a))))$',
      ],
    ],
    '5681F7D6': [['Fxd', 'Fxb']],
    '51DF4205': [
      [
        '$∃x\\space \\left(Cx\\land A\\left(ax\\right)\\land ∃y\\left(Cy\\land \\space A\\left(ay\\right)\\land x≠y\\right)\\land ∃z\\left(Cz\\land A\\left(az\\right)\\land z≠x\\land z≠y\\right)\\right)\\space $',
        '$∃x∃y∃z(Cx\\land Cy\\land Cz\\land A(ax)\\land A(ay)\\land A(az)\\land x≠y\\land x≠z\\land y≠z)$',
      ],
    ],
    '03048608': [
      [
        '$∀x∀y(Bx\\land By\\land A(bx)\\land A(by)\\to x=y))$',
        '$∀x∀y((Bx\\land By\\land A(bx)\\land A(by))\\to x=y)$',
      ],
    ],
    '6A7D84F1': [
      [
        '$∀x∀y∀z(Bx\\land By\\land Bz\\land A(bx)\\land A(by)\\land A(bz)\\to x=y=z))$',
        '$∀x∀y∀z((Bx\\land By\\land Bz\\land A(bx)\\land A(by)\\land A(bz))\\to (x=y\\lor x=z\\lor y=z))$',
      ],
    ],
  },
  'PHL245-11': {
    '1578EBF2': [
      ['这句话的前提一定是错的', '要让这个全称命题成立，每个对象都必须使蕴含式的前件为假。'],
    ],
    '12D8FC51': [
      ['$F和G要么一样，F和H要么一样，G和H要么一样$', '$F\\cap G=F\\cap H=G\\cap H=\\varnothing$'],
    ],
    '29546F57': [
      [
        '但是我们想要它不成立，因此，我们需要FGH都不一样',
        '三个集合必须两两不交，可以让它们各含一个不同的元素。',
      ],
    ],
    '11AB66D9': [['$，那么一定是, 能满足J的集合为空', '$ 为假，那么满足 J 的集合必须为空']],
    '37F920C0': [
      [
        '$∀x\\left(Fx\\land Gx\\right)\\lor \\left(Fx\\land Hx\\right)\\lor \\left(Gx\\land Hx\\right)=False$',
        '$∀x\\,∼((Fx\\land Gx)\\lor (Fx\\land Hx)\\lor (Gx\\land Hx))=T$',
      ],
    ],
  },
};

export const logicAnswers: Record<
  string,
  { original: string; answerText: string; analysis: string; label?: string }
> = {
  '37227074': {
    original: '取 n=2，则 2n=4 是偶数。所以 ∃n∈ℕ P(n)。',
    answerText: '取 n=2，则 2²=4 是偶数。所以 ∃n∈ℕ P(n)。',
    analysis: '给出一个满足条件的自然数即可使用存在推广。',
  },
  '7448F302': {
    original: '若题意是从整数的子集中找出包含 2 的集合，可取 {2} 和 {1,2}。',
    answerText: '例如 {2} 和 {1, 2}。',
    analysis: '两者都是整数集的子集，且都含有元素 2。',
  },
  // MAT102-02. Option C is (4, 1/2). The original answer is D.
  '7B89BB79': {
    original: 'C、D',
    label: '选择题',
    answerText: 'D',
    analysis:
      '第二个坐标须满足 0 < y² < 100。C 中 (1/2)² = 1/4，满足条件。只有 D 的第二个坐标为 0，不满足条件。',
  },
  // The question explicitly forbids the not-equal sign.
  '26DD150F': {
    original: '∃x∈ℝ ∀y∈ℝ (y ≥ 0 ∧ ∣x−y∣ ≠ ∣x∣−∣y∣)',
    answerText:
      '$\\exists x\\in\\mathbb{R}\\;\\forall y\\in\\mathbb{R}\\;(y\\ge 0\\land (|x-y|<|x|-|y|\\lor |x-y|>|x|-|y|))$',
    analysis: '交换量词，保留蕴含的前件，把后件等式的否定写成小于或大于。',
  },
};
