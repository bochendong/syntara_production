export function addScriptlevel(target, ancestors) {
  // Only a size around a whole script is an Office Math argument size.
  // Map the common KaTeX sizes to the four non-default steps in Word.
  const wrapper = ancestors[0]
  if (
    ['m:sub', 'm:sup'].includes(target.name) &&
    !target.children.length &&
    wrapper?.name === 'mstyle'
  ) {
    const level = { '0.8em': -2, '0.9em': -1, '1.2em': 1, '1.44em': 2 }[wrapper.attribs?.mathsize]
    if (typeof level === 'number') {
      target.children.push({
        type: 'tag',
        name: 'm:argPr',
        attribs: {},
        children: [
          { type: 'tag', name: 'm:argSz', attribs: { 'm:val': String(level) }, children: [] }
        ]
      })
      return
    }
  }
  const scriptlevel = ancestors.find((ancestor) => ancestor.attribs?.scriptlevel)?.attribs
    ?.scriptlevel
  if (['0', '1', '2'].includes(scriptlevel)) {
    target.children.unshift({
      type: 'tag',
      name: 'm:argPr',
      attribs: {},
      children: [
        {
          type: 'tag',
          name: 'm:scrLvl',
          attribs: { 'm:val': scriptlevel },
          children: []
        }
      ]
    })
  }
}
