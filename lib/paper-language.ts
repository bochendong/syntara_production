import { parse, type AnyNode } from 'acorn';

export type Scalar = number | string | boolean;
export type Value = Scalar | Scalar[];
export type Builtins = Map<string, (...args: Scalar[]) => Value>;
function fail(what: string): never {
  throw Error('互动程序不支持 ' + what);
}
export function finite(n: unknown): number {
  if (typeof n !== 'number' || !Number.isFinite(n) || Math.abs(n) > 1e10) fail('无效或超范围数值');
  return n;
}
function scalar(x: Value): Scalar {
  if (Array.isArray(x)) fail('嵌套数组');
  if (typeof x === 'string' && x.length > 512) fail('长文本');
  if (typeof x === 'number') finite(x);
  return x;
}
const operations: Record<string, (l: Scalar, r: Scalar) => Scalar> = {
  '+': (l, r) =>
    typeof l === 'string' || typeof r === 'string' ? String(l) + r : finite(l) + finite(r),
  '-': (l, r) => finite(l) - finite(r),
  '*': (l, r) => finite(l) * finite(r),
  '/': (l, r) => finite(l) / finite(r),
  '%': (l, r) => finite(l) % finite(r),
  '**': (l, r) => finite(l) ** finite(r),
  '<': (l, r) => l < r,
  '>': (l, r) => l > r,
  '<=': (l, r) => l <= r,
  '>=': (l, r) => l >= r,
  '===': (l, r) => l === r,
  '!==': (l, r) => l !== r,
  '==': (l, r) => l === r,
  '!=': (l, r) => l !== r,
};
const allowed = new Set([
  'Program',
  'VariableDeclaration',
  'VariableDeclarator',
  'BlockStatement',
  'ExpressionStatement',
  'EmptyStatement',
  'ForStatement',
  'IfStatement',
  'CallExpression',
  'Identifier',
  'Literal',
  'ConditionalExpression',
  'ArrayExpression',
  'MemberExpression',
  'BinaryExpression',
  'LogicalExpression',
  'UnaryExpression',
  'AssignmentExpression',
  'UpdateExpression',
]);
// Check the entire tree, even branches not visited in the first frame. Only
// scalar values and bounded lists flow through the interpreter. No JS execution.
function inspect(node: AnyNode, api: Builtins, depth = 0) {
  if (depth > 48 || !allowed.has(node.type)) fail(node.type);
  if (
    node.type === 'CallExpression' &&
    (node.callee.type !== 'Identifier' || !api.has(node.callee.name) || node.arguments.length > 12)
  )
    fail('未知函数或参数过多');
  if (node.type === 'MemberExpression' && !node.computed) fail('属性访问');
  if (node.type === 'Literal' && !['string', 'boolean', 'number'].includes(typeof node.value))
    fail('字面量');
  if (node.type === 'ArrayExpression' && node.elements.length > 100) fail('数组过长');
  for (const child of Object.values(node)) {
    if (Array.isArray(child)) {
      for (const n of child) if (n?.type) inspect(n, api, depth + 1);
    } else if (child?.type) inspect(child, api, depth + 1);
  }
}
export function compileProgram(source: string, api: Builtins) {
  if (source.length > 14000) fail('程序太长');
  const root = parse(source, { ecmaVersion: 2020 });
  inspect(root, api);
  return (calls: Builtins) => {
    // Illustrations evaluate their own geometry and shading on each frame.
    let budget = api.has('phase') ? 90000 : 45000;
    const scopes = [new Map<string, Value>()];
    function scope(key: string) {
      for (let i = scopes.length - 1; i >= 0; i--) if (scopes[i].has(key)) return scopes[i];
      return fail('未定义的 ' + key);
    }
    const get = (n: AnyNode) => scalar(run(n));
    function run(n: AnyNode): Value {
      if (--budget < 0) fail('超出运算上限');
      switch (n.type) {
        case 'EmptyStatement':
          return false;
        case 'Program':
        case 'BlockStatement':
          scopes.push(new Map());
          for (const x of n.body) run(x);
          scopes.pop();
          return false;
        case 'VariableDeclaration':
          for (const x of n.declarations) {
            if (x.id.type !== 'Identifier') fail('解构');
            scopes[scopes.length - 1].set(x.id.name, x.init ? run(x.init) : 0);
          }
          return false;
        case 'ExpressionStatement':
          return run(n.expression);
        case 'ForStatement':
          if (!n.test || !n.update || !n.init) fail('循环缺少边界');
          scopes.push(new Map());
          for (run(n.init); get(n.test); run(n.update)) run(n.body);
          scopes.pop();
          return false;
        case 'IfStatement':
        case 'ConditionalExpression':
          return get(n.test) ? run(n.consequent) : n.alternate ? run(n.alternate) : false;
        case 'Identifier':
          return scope(n.name).get(n.name)!;
        case 'Literal':
          return scalar(n.value as Scalar);
        case 'ArrayExpression':
          return n.elements.map((x) => (x ? get(x) : fail('稀疏数组')));
        case 'MemberExpression': {
          const list = run(n.object),
            i = finite(get(n.property));
          if (!Array.isArray(list) || !Number.isInteger(i) || i < 0 || i >= list.length)
            fail('无效下标');
          return list[i];
        }
        case 'AssignmentExpression':
        case 'UpdateExpression': {
          const id = n.type === 'AssignmentExpression' ? n.left : n.argument;
          if (id.type !== 'Identifier') fail('只可修改局部变量');
          const target = scope(id.name),
            old = target.get(id.name)!;
          if (n.type === 'UpdateExpression') {
            const v = finite(old) + (n.operator === '++' ? 1 : -1);
            target.set(id.name, v);
            return n.prefix ? v : old;
          }
          if (!['=', '+=', '-=', '*=', '/='].includes(n.operator)) fail(n.operator);
          const next =
            n.operator === '='
              ? run(n.right)
              : scalar(operations[n.operator[0]](scalar(old), get(n.right)));
          target.set(id.name, next);
          return next;
        }
        case 'UnaryExpression': {
          const x = get(n.argument);
          if (n.operator === '!') return !x;
          if (n.operator === '-') return -finite(x);
          if (n.operator === '+') return finite(Number(x));
          return fail(n.operator);
        }
        case 'BinaryExpression':
          if (!Object.hasOwn(operations, n.operator)) fail(n.operator);
          return scalar(operations[n.operator](get(n.left), get(n.right)));
        case 'LogicalExpression':
          if (n.operator === '&&') return get(n.left) && run(n.right);
          if (n.operator === '||') return get(n.left) || run(n.right);
          return fail(n.operator);
        case 'CallExpression': {
          if (n.callee.type !== 'Identifier') fail('非原语调用');
          const f = calls.get(n.callee.name);
          if (!f) fail(n.callee.name);
          return f(...n.arguments.map(get));
        }
        default:
          return fail(n.type);
      }
    }
    run(root);
  };
}
