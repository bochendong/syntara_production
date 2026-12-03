// Shared by the native Python worker and server grading. stdin holds the three cell values.
export const CSC108_TEST_DESIGN_RUNNER = String.raw`"""Evaluate two beginner-written equality tests in an isolated Python worker."""
import ast
import json
import sys


class InvalidCase(Exception):
    pass


def require(condition, reason):
    if not condition:
        raise InvalidCase(reason)


def int_list(value):
    return type(value) is list and all(type(item) is int for item in value)


def given_correct(source):
    try:
        value = ast.literal_eval(source.strip()) if len(source) <= 1000 else None
        return int_list(value) and value == [2]
    except (SyntaxError, ValueError, RecursionError):
        return False


def test_body(source):
    require(source.strip(), "empty")
    require(len(source) <= 6000, "size")
    body = ast.parse(source).body
    if len(body) == 1 and isinstance(body[0], ast.FunctionDef):
        definition = body[0]
        require(definition.name.startswith("test_") and not definition.args.args
                and not definition.args.posonlyargs and not definition.args.kwonlyargs
                and not definition.args.vararg and not definition.args.kwarg
                and not definition.decorator_list, "shape")
        body = definition.body
    if body and isinstance(body[0], ast.Expr) and isinstance(body[0].value, ast.Constant) and isinstance(body[0].value.value, str):
        body = body[1:]
    require(body and isinstance(body[-1], ast.Assert), "assert")
    for statement in body[:-1]:
        require(isinstance(statement, ast.Assign) and all(isinstance(target, ast.Name) for target in statement.targets), "shape")
    check = body[-1].test
    require(isinstance(check, ast.Compare) and len(check.ops) == 1 and isinstance(check.ops[0], ast.Eq), "assert")
    # Only assignments, literals, and the supplied function can execute. No imports
    # or Python builtins are exposed in the fresh student's namespace.
    roots = [s.value for s in body[:-1]] + [check.left, check.comparators[0]]
    nodes = [node for root in roots for node in ast.walk(root)]
    require(len(nodes) <= 700, "size")
    allowed = (ast.Name, ast.Load, ast.List, ast.Tuple, ast.Constant, ast.UnaryOp,
               ast.USub, ast.UAdd, ast.Call, ast.keyword)
    require(all(isinstance(node, allowed) for node in nodes), "shape")
    calls = [node for node in nodes if isinstance(node, ast.Call)]
    require(len(calls) == 1 and isinstance(calls[0].func, ast.Name)
            and calls[0].func.id == "get_in_betweens", "call")
    require(all(not node.id.startswith("_") for node in nodes if isinstance(node, ast.Name)), "shape")
    require(all(not target.id.startswith("_") and target.id != "get_in_betweens"
                for s in body[:-1] for target in s.targets), "shape")
    body[-1] = ast.copy_location(ast.Expr(ast.Call(
        func=ast.Name(id="_observe", ctx=ast.Load()),
        args=[check.left, check.comparators[0]], keywords=[])), body[-1])
    return compile(ast.fix_missing_locations(ast.Module(body=body, type_ignores=[])), "<student test>", "exec")


def run_case(program, buggy):
    called = []
    observations = []

    def get_in_betweens(nums, low, high):
        require(int_list(nums) and nums and type(low) is int and type(high) is int and low < high, "inputs")
        case = (tuple(nums), low, high)
        require(case != ((2,), 1, 3), "given")
        result = [num for num in nums if num > low or num < high] if buggy else [num for num in nums if low < num < high]
        called.append((case, result))
        return result

    def observe(left, right):
        require(len(called) == 1, "call")
        actual = called[0][1]
        require((left is actual) != (right is actual), "compare")
        expected = right if left is actual else left
        require(int_list(expected), "expected")
        observations.append(actual == expected)

    scope = {"__builtins__": {}, "get_in_betweens": get_in_betweens, "_observe": observe}
    exec(program, scope)
    require(len(observations) == 1, "assert")
    return called[0][0], observations[0]


def legacy_tuple(tree, should_pass):
    answer = ast.literal_eval(tree)
    require(type(answer) is tuple and len(answer) == 5, "legacy")
    nums, low, high, expected, actual = answer
    require(int_list(nums) and nums and type(low) is int and type(high) is int and low < high, "inputs")
    case = (tuple(nums), low, high)
    require(case != ((2,), 1, 3), "given")
    require(int_list(expected) and int_list(actual), "legacy")
    require(expected == [n for n in nums if low < n < high] and actual == nums, "legacy")
    require((expected == actual) == should_pass, "should_pass" if should_pass else "should_fail")
    return case, "ok"


def evaluate(source, should_pass):
    try:
        require(len(source) <= 8000, "size")
        trimmed = source.strip()
        if trimmed.startswith(("(", "[")):
            tree = ast.parse(trimmed, mode="eval").body
            if isinstance(tree, ast.Tuple):
                return legacy_tuple(tree, should_pass)
        program = test_body(source)
        case, good = run_case(program, False)
        require(good, "contract")
        _, bad = run_case(program, True)
        require(bad == should_pass, "should_pass" if should_pass else "should_fail")
        return case, "ok"
    except InvalidCase as error:
        return None, str(error)
    except SyntaxError:
        return None, "syntax"
    except (ValueError, TypeError, NameError, RecursionError, OverflowError):
        return None, "shape"


values = json.load(sys.stdin)
passing, p_status = evaluate(values[1], True)
failing, f_status = evaluate(values[2], False)
if passing is not None and passing == failing:
    f_status = "distinct"
print(json.dumps(["ok" if given_correct(values[0]) else "given_output", p_status, f_status]))
`;
