// Word keys sometimes show only the lines that replace the ellipses in a
// test. Keep the imports, signature, docstring and setup from the question.
function completeTests(starter: string, key: string) {
  const sections = key.split(/^[ \t]*# Body of (\w+)[ \t]*$/m);
  if (sections.length > 1) {
    const bodies = new Map<string, string>();
    for (let i = 1; i < sections.length; i += 2)
      bodies.set(sections[i], sections[i + 1].replace(/^\n/, '').trimEnd());
    let name = '';
    const result = starter.split('\n').map((line) => {
      const header = /^def (\w+)\(/.exec(line);
      if (header) name = header[1];
      const body = bodies.get(name);
      if (!body || line.trim() !== '...') return line;
      bodies.delete(name);
      return body;
    });
    if (!sections[0].trim() && !bodies.size && !result.some((line) => line.trim() === '...'))
      return result.join('\n');
    return key;
  }

  // Match only the given prefixes. An unchanged call between two blanks
  // may appear again in the answer. Use the question's indentation even if
  // the corresponding paragraph in Word lost its leading spaces.
  const lines = key
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  let index = 0;
  const result = starter.split('\n').map((line) => {
    if (line.trim() && line.trim() === lines[index]) {
      index++;
      return line;
    }
    if (!line.endsWith('...') || !lines[index]?.startsWith(line.trimStart().slice(0, -3)))
      return line;
    return line.replace(/\S.*$/, () => lines[index++]);
  });
  return index === lines.length && !result.some((line) => line.endsWith('...'))
    ? result.join('\n')
    : key;
}

function fenced(code: string) {
  return ['~~~python', code, '~~~'].join('\n');
}

export function handoutCodeKey(
  starter: string,
  source: string,
): { code: string; explanation?: string } {
  const sections = source
    .replace(/\r\n/g, '\n')
    .split(/^Answer(?:[ \t]+\d+)?[ \t]*[:：]?[ \t]*$/im);
  // Already complete solutions, including classes and scripts, are untouched.
  if (sections.length < 2 || sections[0].trim()) return { code: source };
  const [, primary, ...other] = sections;
  const lines = primary.replace(/^\n/, '').trimEnd().split('\n');
  const prose = lines.findIndex((line) => /^(?:\w+[ \t]+)?\p{Script=Han}/u.test(line));
  const notes = prose < 0 ? [] : [lines.splice(prose).join('\n')];
  let code = lines.join('\n').trimEnd();
  const pattern = /^(\w+)\s*=\s*r(?:""|'')$/m.exec(starter);
  if (pattern) {
    // The key demonstrates the expression on sample data. Only the actual
    // pattern assignment belongs in the editor. Keep the demo below it.
    const assignment = lines.find((line) => /^(\w+)\s*=(?!=)/.exec(line)?.[1] === pattern[1]);
    if (assignment) {
      code = starter.replace(pattern[0], () => assignment);
      const fixed = new Set(starter.split('\n'));
      const demo = lines.filter((line) => line !== assignment && !fixed.has(line)).join('\n');
      if (demo) notes.unshift(fenced(demo));
    }
  } else if (starter.includes('...') && !/^(?:def |class |import |from )/m.test(code)) {
    code = completeTests(starter, code);
  }
  for (const example of other) if (example.trim()) notes.push(fenced(example.trim()));
  return notes.length ? { code, explanation: notes.join('\n\n') } : { code };
}
