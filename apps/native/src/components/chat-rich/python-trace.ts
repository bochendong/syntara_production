export type PythonStep = {
  line: number;
  scope: string;
  variables: [string, string][];
  printed: number;
};
export type PythonReplay = {
  steps: PythonStep[];
  output: string;
  truncated: boolean;
  error?: string;
};

// Executed solely inside the existing disposable Pyodide worker. Capture *after*
// each line, recording the previous line when Python announces the next one.
// The serialized trace must fit in the worker's 64 KiB stdout budget.
const TRACE = String.raw`
import sys, io, json, contextlib, traceback, itertools

def run_lesson(source):
    class Console(io.StringIO):
        def write(self, text):
            if self.tell() + len(text) > 4000:
                raise RuntimeError('单步模式输出过长，请减少打印内容')
            return super().write(text)
    stream = Console()
    steps, pending = [], {}
    size, truncated = 0, False

    def show(v, depth=0):
        t = type(v)
        if t in (str, bytes):
            return repr(v[:80]) + ('…' if len(v)>80 else '')
        if t in (int, float, bool, complex, type(None), range):
            return repr(v)[:80]
        if t not in (list, tuple, dict, set):
            return '<' + t.__name__ + '>'
        if depth >= 2:
            return '…'
        left,right = ('[',']') if t is list else ('(',')') if t is tuple else ('{','}')
        if t is dict:
            cells = [show(k,depth+1)+': '+show(val,depth+1) for k,val in itertools.islice(v.items(),8)]
        else:
            cells = [show(x,depth+1) for x in itertools.islice(v,8)]
        if len(v)>8:
            cells.append('…')
        if t is tuple and len(v)==1:
            cells.append('')
        if t is set and not v:
            return 'set()'
        return (left+', '.join(cells)+right)[:144]

    def record(frame, event, arg):
        nonlocal size, truncated
        if frame.f_code.co_filename != '<练习>':
            return None
        if len(steps) >= 240 or size >= 38000:
            truncated = True
            sys.settrace(None)
            return None
        if event not in ('line', 'return'):
            return record
        previous = pending.pop(frame,None)
        if previous is not None:
            variables, aliases = [], {}
            try:
                for name, value in frame.f_locals.items():
                    if name.startswith('__'):
                        continue
                    if type(value) in (list, set, dict):
                        key = id(value)
                        if key in aliases:
                            variables[aliases[key]][0] += ', '+name
                            continue
                        aliases[key] = len(variables)
                    variables.append([name,show(value)])
                    if len(variables) >= 16:
                        break
                if event == 'return' and arg is not None:
                    variables.append(['return',show(arg)])
            except Exception:
                variables.append(['…','…'])
            step = dict(line=previous,scope=frame.f_code.co_name,variables=variables,printed=stream.tell())
            size += len(json.dumps(step))
            if size <= 38000:
                steps.append(step)
            else:
                truncated = True
        if event == 'line':
            pending[frame]=frame.f_lineno
        return record

    error = ''
    with contextlib.redirect_stdout(stream), contextlib.redirect_stderr(stream):
        try:
            program = compile(source, '<练习>', 'exec')
            sys.settrace(record)
            exec(program, {'__name__':'__main__'})
        except BaseException as exc:
            sys.settrace(None)
            lines = [f.lineno for f in traceback.extract_tb(exc.__traceback__) if f.filename=='<练习>']
            line = getattr(exc,'lineno',None) or (lines[-1] if lines else None)
            error = (('第 '+str(line)+' 行 · ') if line else '') + type(exc).__name__+': '+str(exc)[:600]
        finally:
            sys.settrace(None)
    return json.dumps(dict(steps=steps,output=stream.getvalue(),truncated=truncated,error=error),ensure_ascii=False)
`;

export function traceProgram(source: string): string {
  return TRACE + '\nprint(run_lesson(' + JSON.stringify(source) + '))';
}

export function readReplay(text: string): PythonReplay {
  const replay = JSON.parse(text);
  if (
    !Array.isArray(replay?.steps) ||
    replay.steps.length > 240 ||
    typeof replay.output !== 'string' ||
    typeof replay.error !== 'string' ||
    !replay.steps.every(
      (step: PythonStep) =>
        step &&
        Number.isSafeInteger(step.line) &&
        Number.isSafeInteger(step.printed) &&
        typeof step.scope === 'string' &&
        Array.isArray(step.variables) &&
        step.variables.every(
          (pair) =>
            Array.isArray(pair) && pair.length === 2 && pair.every((x) => typeof x === 'string'),
        ),
    )
  )
    throw Error('无效的执行记录。');
  return replay;
}
