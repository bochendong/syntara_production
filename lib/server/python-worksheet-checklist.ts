// Runs inside PYTHON_RECIPE_DRIVER and only inspects syntax trees and comments.
export const PYTHON_WORKSHEET_CHECKLIST = String.raw`
def worksheet_test_calls(tree):
    blocks, current = [], None
    for node in tree.body:
        call = getattr(node, "value", None) if isinstance(node, ast.Expr) else None
        if not isinstance(call, ast.Call):
            continue
        name = getattr(call.func, "id", None)
        if name == "start_testing":
            current = []
        elif name == "summary" and current is not None:
            blocks.extend(current)
            current = None
        elif name == "expect" and current is not None and len(call.args) == 2:
            target = call.args[0]
            if isinstance(target, ast.Call) and isinstance(target.func, ast.Name):
                current.append(target)
    return blocks


def worksheet_coverage(name, rule, calls, constants):
    examples = [call for call in calls if call.func.id == name]
    inputs = [[constants.get(arg.id, arg) if isinstance(arg, ast.Name) else arg
               for arg in call.args] for call in examples]
    minimum = rule.get("minimum", 1)
    distinct = {tuple(ast.dump(a) for a in args) for args in inputs}
    item("test_coverage", name, len(distinct) >= minimum,
         "Include at least %d distinct expect(...) calls inside a start_testing()/summary() block."
         % minimum)
    if len(distinct) >= minimum:
        items[-1]["detail"] = "%d distinct inputs in an expect(...) block." % len(distinct)
    for sizes in rule.get("listShapes", []):
        found = any(len(args) >= len(sizes) and
                    all(isinstance(a, ast.List) and bool(a.elts) == bool(n)
                        for a, n in zip(args, sizes)) for args in inputs)
        description = " and ".join("a nonempty list" if n else "an empty list" for n in sizes)
        item("test_coverage", name, found, "Include a case with %s." % description)
        if found:
            items[-1]["detail"] = "Includes a case with %s." % description
    for filename in rule.get("files", []):
        found = any(args and isinstance(args[0], ast.Constant) and args[0].value == filename
                    for args in inputs)
        item("test_coverage", name, found, "Include an expect(...) call using %s." % filename)
        if found:
            items[-1]["detail"] = "Includes an expect(...) call using %s." % filename


def worksheet_composes(fn, helpers):
    # Check that a helper receives another helper's result, whether via a
    # named intermediate or a nested call.
    intermediate = {}
    for statement in fn.body:
        for call in ast.walk(statement):
            if not isinstance(call, ast.Call) or not isinstance(call.func, ast.Name) or call.func.id not in helpers:
                continue
            for arg in [*call.args, *(kw.value for kw in call.keywords)]:
                if any(
                    (isinstance(node, ast.Name) and node.id in intermediate and
                     intermediate[node.id] != call.func.id) or
                    (isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and
                     node.func.id in helpers and node.func.id != call.func.id)
                    for node in ast.walk(arg)
                ):
                    return True
        if isinstance(statement, (ast.Assign, ast.AnnAssign)):
            value = statement.value
            if isinstance(value, ast.Call) and isinstance(value.func, ast.Name) and value.func.id in helpers:
                targets = statement.targets if isinstance(statement, ast.Assign) else [statement.target]
                intermediate.update({t.id: value.func.id for t in targets if isinstance(t, ast.Name)})
    return False


def worksheet_uses_same_helper_for_both_inputs(fn, helpers):
    params = {arg.arg for arg in fn.args.args}
    calls = {}
    for node in ast.walk(fn):
        if (isinstance(node, ast.Call) and isinstance(node.func, ast.Name)
                and node.func.id in helpers and len(node.args) == 1
                and isinstance(node.args[0], ast.Name)):
            calls.setdefault(node.func.id, set()).add(node.args[0].id)
    return len(params) == 2 and any(params <= inputs for inputs in calls.values())


def worksheet_compares_two_series(fn, helpers):
    # Follow named intermediates into the return value or the decision selecting it.
    series = {arg.arg for arg in fn.args.args[:2]}
    if len(series) != 2:
        return False
    bindings = {}
    def dependencies(expr):
        nodes = set(ast.walk(expr))
        for node in tuple(nodes):
            if isinstance(node, ast.Name):
                nodes.update(bindings.get(node.id, ()))
        return nodes

    relevant = set()
    for statement in fn.body:
        if isinstance(statement, (ast.Assign, ast.AnnAssign)) and statement.value is not None:
            value = dependencies(statement.value)
            targets = statement.targets if isinstance(statement, ast.Assign) else [statement.target]
            for target in targets:
                if isinstance(target, ast.Name):
                    bindings[target.id] = value
        if isinstance(statement, (ast.Return, ast.If)):
            relevant.update(dependencies(statement))

    calls = {node for node in relevant if isinstance(node, ast.Call) and
             isinstance(node.func, ast.Name) and node.func.id in helpers}
    scored = {}
    for call in calls:
        inputs = set()
        for arg in [*call.args, *(kw.value for kw in call.keywords)]:
            sources = dependencies(arg)
            if any(other in sources and other.func.id != call.func.id for other in calls):
                return True
            inputs.update(n.id for n in sources if isinstance(n, ast.Name) and n.id in series)
        if len(inputs) == 1:
            scored.setdefault(call.func.id, set()).update(inputs)
    return any(used == series for used in scored.values())


def worksheet_call_names(fn):
    return [node.func.id for node in ast.walk(fn)
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Name)] if fn else []


def worksheet_test_group(fn, rule):
    calls = [node for node in ast.walk(fn) if isinstance(node, ast.Call)] if fn else []
    expects = [node for node in calls if isinstance(node.func, ast.Name)
               and node.func.id == "expect" and len(node.args) == 2
               and not any(isinstance(arg, ast.Constant) and arg.value is Ellipsis for arg in node.args)]
    target = rule["target"]
    minimum = rule.get("minimum", 2)
    if rule.get("plot"):
        inputs = {ast.dump(node) for node in calls if isinstance(node.func, ast.Name)
                  and node.func.id == target}
    else:
        inputs = {ast.dump(call.args[0]) for call in expects
                  if isinstance(call.args[0], ast.Call) and isinstance(call.args[0].func, ast.Name)
                  and call.args[0].func.id == target}
    return len(inputs) >= minimum and len(expects) >= minimum


def worksheet_reference_data(student, reference, starter):
    supplied = data_definitions(starter)
    submitted = data_definitions(student)
    for name, expected in data_definitions(reference).items():
        if supplied.get(name, ())[:2] == expected[:2]:
            continue
        own = submitted.get(name)
        item("data_definition", name, own is not None and own[:2] == expected[:2],
             "Define the required data representation and annotate its fields.")
        expected_text = section_text(reference_text, reference, expected[2])
        own_text = section_text(student_text, student, own[2]) if own else ""
        if re.search(r"#\s*interp\.?\s", expected_text, re.I):
            item("interpretation", name, re.search(r"#\s*interp\.?\s+\S", own_text, re.I),
                 "Describe what this data represents in an interpretation comment.")
        if re.search(r"#.*\brange\b", "\n".join(source_lines(reference_text, expected[2])), re.I):
            item("range_comment", name, re.search(r"#.*\brange\b", own_text, re.I),
                 "Document the range in a type comment.")

    given, own = functions(starter), functions(student)
    for name, expected in functions(reference).items():
        if not name.startswith("fn_for_") or (name in given and same_body(given[name], expected)):
            continue
        fn = next((f for n, f in own.items() if n.lower() == name.lower()), None)
        reference_origins = template_origins(comments(reference_text, expected))
        origins = template_origins(comments(student_text, fn)) if fn else []
        if reference_origins:
            item("template_origin", name, covers_origin(origins, reference_origins),
                 "State which data definition rule the template follows.")
        item("template", name, fn is not None and template_shape(fn) == template_shape(expected),
             "Follow the data definition's structure and apply the reference rule where needed.")


def worksheet_reference_functions(student, reference, starter, rules):
    given, expected, submitted = functions(starter), functions(reference), functions(student)
    supplied_tests = {ast.dump(call) for call in worksheet_test_calls(starter)}
    target_tests = {call.func.id for call in worksheet_test_calls(reference)
                    if ast.dump(call) not in supplied_tests}
    written_tests = {call.func.id for call in worksheet_test_calls(student)
                     if ast.dump(call) not in supplied_tests}
    for name, fn in expected.items():
        original = given.get(name)
        if name.startswith("fn_for_") or not original:
            continue
        if name in target_tests and not rules.get("testHelpers"):
            item("test_coverage", name, name in written_tests,
                 "Include an expect(...) example in a start_testing()/summary() block.")
        if same_body(original, fn):
            continue
        mine = submitted.get(name)
        item("signature", name, mine and signature_text(mine) == signature_text(fn),
             "Keep the given name and required parameter and return types.")
        if not mine:
            continue
        if has_typecheck(fn):
            item("typecheck", name, has_typecheck(mine), "Place @typecheck above the function.")
        if ast.get_docstring(fn):
            item("purpose", name, bool((ast.get_docstring(mine) or "").strip()),
                 "Keep a purpose docstring explaining what the function returns.")
        reference_comments = comments(reference_text, fn)
        student_comments = comments(student_text, mine)
        if any(is_stub_comment(line) for line in reference_comments):
            item("stub", name, any(is_stub_comment(line) for line in student_comments),
                 "Keep the original stub as a comment.")
        origin = template_origins(reference_comments)
        if origin:
            item("template_origin", name, covers_origin(template_origins(student_comments), origin),
                 "Name the template that guided the function's design.")


def public_worksheet_checklist(student, reference, starter, rules):
    if rules.get("syntaxOnly"):
        item("read", "Python syntax", True)
        return
    if rules.get("dataDesignFromReference"):
        worksheet_reference_data(student, reference, starter)
    if rules.get("functionDesignFromReference"):
        item("read", "Python syntax", True)
        worksheet_reference_functions(student, reference, starter, rules)
        return
    expected_fns, submitted, given = functions(reference), functions(student), functions(starter)
    checks = rules.get("functions", {})
    templates = rules.get("templates", [])
    examples = worksheet_test_calls(student)
    bindings = {target.id: node.value for node in student.body if isinstance(node, ast.Assign)
                for target in node.targets if isinstance(target, ast.Name)}

    expected_dds, own_dds = data_definitions(reference), data_definitions(student)
    for name, requirements in rules.get("data", {}).items():
        expected = expected_dds[name]
        own = own_dds.get(name)
        item("data_definition", name, own is not None and own[:2] == expected[:2],
             "Define %s with the required data type and fields." % name)
        text = section_text(student_text, student, own[2]) if own else ""
        item("interpretation", name, re.search(r"#\s*interp\.\s*\S", text, re.I),
             "Describe what the data represents in an # interp. comment.")
        bindings_for_type = [
            bindings[example] for example in requirements["examples"] if example in bindings
        ]
        kind = expected[0]
        valid = [
            expr for expr in bindings_for_type
            if ((isinstance(expr, ast.Call) and getattr(expr.func, "id", None) == name)
                if kind == "namedtuple" else isinstance(expr, ast.List))
        ]
        item("data_examples", name, len(valid) == len(requirements["examples"]),
             "Write the required data examples: %s." % ", ".join(requirements["examples"]))
        if requirements.get("empty"):
            item("empty_list_example", name, any(isinstance(v, ast.List) and not v.elts for v in valid),
                 "Include an empty-list example.")
        if re.search(r"#.*\brange\b", "\n".join(source_lines(reference_text, expected[2])), re.I):
            item("range_comment", name, re.search(r"#.*\brange\b", text, re.I),
                 "Document the range in a type comment.")

    helpers = {name for name in submitted if name not in given and name not in checks and name not in templates
               and not (rules.get("dataDesignFromReference") and name.lower().startswith("fn_for_"))}
    if rules.get("noNewHelpers"):
        item("helper_usage", next(iter(checks), ""), not helpers,
             "Complete the task using only the supplied helpers.")
    if required := rules.get("suppliedHelpers"):
        used = {call for name in checks for call in worksheet_call_names(submitted.get(name))}
        missing = sorted(set(required) - used)
        item("helper_usage", next(iter(checks), ""), not missing,
             "Use the required supplied helpers: %s." % ", ".join(missing))
    for name, rule in rules.get("testGroups", {}).items():
        item("test_coverage", name, worksheet_test_group(submitted.get(name), rule),
             "Write expect(...) checks for at least %d distinct inputs to %s."
             % (rule.get("minimum", 2), rule["target"]))
    for name, rule in [*checks.items(), *((helper, {}) for helper in sorted(helpers))]:
        fn = submitted.get(name)
        expected = expected_fns.get(name) if name in checks else None
        if not fn:
            item("signature", name, False, "Define %s with the required signature." % name)
        else:
            args = fn.args.posonlyargs + fn.args.args + fn.args.kwonlyargs
            expected_args = expected.args.posonlyargs + expected.args.args + expected.args.kwonlyargs if expected else []
            typed = all(arg.annotation is not None for arg in args)
            if expected:
                typed = typed and [norm_type(a.annotation) for a in args] == [norm_type(a.annotation) for a in expected_args]
            if rule.get("parameterNames"):
                typed = typed and [a.arg for a in args] == rule["parameterNames"]
            item("parameter_type", name, typed, "Check the required parameter types and any fixed parameter names.")
            returns = norm_type(fn.returns)
            item("return_type", name, returns is not None and (not expected or returns == norm_type(expected.returns)),
                 "Annotate the return type required by the problem.")
            item("typecheck", name, has_typecheck(fn), "Place @typecheck above the function.")
            purpose = (ast.get_docstring(fn) or "").strip()
            item("purpose", name, len(purpose) >= 3 and purpose != "..." and "to do" not in purpose.lower(),
                 "Add a purpose docstring explaining the function's result.")
            lines = comments(student_text, fn)
            item("stub", name, any(is_stub_comment(line) for line in lines),
                 "Keep the original stub as a # return ...  # stub comment.")
            origins = template_origins(lines)
            expected_origins = template_origins(comments(reference_text, expected)) if expected else []
            if expected or not rules.get("helperTemplateOptional"):
                item("template_origin", name, bool(origins) and (not expected_origins or covers_origin(origins, expected_origins)),
                     "Name the input data template or the design template in a comment.")
            if rule.get("accumulator"):
                typed_acc = re.search(r"(?:^\s*\w+\s*:\s*[^=]+=|#\s*type:)", "\n".join(source_lines(student_text, fn)), re.M)
                described = any(re.search(r"\b(seen|so far|accumulator|processed)\b", line, re.I) for line in lines)
                item("accumulator", name, typed_acc and described,
                     "Give the accumulator a type and describe what it represents so far.")
            if rule.get("composition") == "same_helper_for_both_inputs":
                item("composition", name, worksheet_uses_same_helper_for_both_inputs(fn, helpers),
                     "Use the same helper to compute the total for each input list.")
            elif rule.get("composition") == "compare_two_series":
                item("composition", name, worksheet_compares_two_series(fn, helpers),
                     "Compose helper results, or apply a shared scoring helper to both series.")
            elif rule.get("composition"):
                item("composition", name, worksheet_composes(fn, helpers),
                     "Pass the result of one helper into a different helper.")
        if rule.get("tests") is not None:
            worksheet_coverage(name, rule["tests"], examples, bindings)
        elif name in helpers and rules.get("testHelpers"):
            worksheet_coverage(name, {"minimum": 2}, examples, bindings)

    for name in templates:
        fn, expected = submitted.get(name), expected_fns[name]
        origins = template_origins(comments(student_text, fn)) if fn else []
        expected_origins = template_origins(comments(reference_text, expected))
        item("template_origin", name, bool(origins) and (not expected_origins or covers_origin(origins, expected_origins)),
             "State which HtDD rule the template follows.")
        item("template", name, fn and template_shape(fn) == template_shape(expected),
             "Follow the data definition's shape and apply the reference rule where needed.")
`.trim();
