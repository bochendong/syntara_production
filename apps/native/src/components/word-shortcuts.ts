// Only commands missing from the editor engine. Leave typing, navigation,
// clipboard, undo, B/I/U, page breaks and IME composition with SuperDoc.
const documentKeys = {
  'Mod+L': ['text-align', 'left'],
  'Mod+E': ['text-align', 'center'],
  'Mod+R': ['text-align', 'right'],
  'Mod+J': ['text-align', 'justify'],
  'Mod+1': ['line-height', 1],
  'Mod+2': ['line-height', 2],
  'Mod+5': ['line-height', 1.5],
  'Mod+Shift+L': ['bullet-list'],
  'Mod+Shift+7': ['numbered-list'],
  'Mod+Shift+M': ['indent-decrease'],
  'Mod+Shift+Period': ['grow-font'],
  'Mod+Shift+Comma': ['shrink-font'],
  'Mod+BracketRight': ['point', 1],
  'Mod+BracketLeft': ['point', -1],
  'Mod+Shift+Equal': ['superscript'],
  'Mod+Shift+Minus': ['subscript'],
  'Mod+Shift+A': ['caps'],
  'Mod+Shift+K': ['smallCaps'],
  'Mod+Shift+D': ['double'],
  'Mod+Shift+N': ['style', 0],
  'Mod+Alt+1': ['style', 1],
  'Mod+Alt+2': ['style', 2],
  'Mod+Alt+3': ['style', 3],
  'Mod+Alt+C': ['copy-inline'],
  'Mod+Alt+V': ['paste-inline'],
  'Mod+K': ['link'],
  'Mod+F': ['find'],
  'Mod+G': ['next'],
  'Mod+Shift+G': ['previous'],
  'Mod+Minus': ['zoom', -10],
  'Mod+NumpadAdd': ['zoom', 10],
  'Mod+NumpadSubtract': ['zoom', -10],
  'Mod+0': ['zoom', 0],
} as const;
const macKeys = {
  'Ctrl+Shift+M': ['indent-increase'],
  'Ctrl+Equal': ['formula'],
  'Ctrl+H': ['replace'],
  'Mod+Alt+R': ['ribbon'],
  'Mod+Equal': ['superscript'],
} as const;
const windowsKeys = {
  'Mod+M': ['indent-increase'],
  'Alt+Equal': ['formula'],
  'Mod+H': ['replace'],
  'Mod+F1': ['ribbon'],
  'Mod+Space': ['clear-formatting'],
  'Mod+Equal': ['subscript'],
} as const;
const equationKeys = {
  'Mod+Equal': ['professional'],
  'Mod+Shift+Equal': ['linear'],
} as const;

type Binding<T> = T[keyof T];
type DocumentShortcut =
  | Binding<typeof documentKeys>
  | Binding<typeof macKeys>
  | Binding<typeof windowsKeys>;
type EquationShortcut = Binding<typeof equationKeys> | readonly ['formula'];
type Stroke = Pick<
  KeyboardEvent,
  | 'key'
  | 'code'
  | 'metaKey'
  | 'ctrlKey'
  | 'shiftKey'
  | 'altKey'
  | 'isComposing'
  | 'defaultPrevented'
  | 'keyCode'
  | 'getModifierState'
>;
const apple = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform);
const mac = { ...documentKeys, ...macKeys };
const windows = { ...documentKeys, ...windowsKeys };
const symbols: Record<string, string> = {
  '=': 'Equal',
  '+': 'Equal',
  '-': 'Minus',
  _: 'Minus',
  '[': 'BracketLeft',
  ']': 'BracketRight',
  ',': 'Comma',
  '<': 'Comma',
  '.': 'Period',
  '>': 'Period',
  ' ': 'Space',
};

export function wordShortcut(
  e: Stroke,
  scope?: 'document',
  isMac?: boolean,
): DocumentShortcut | undefined;
export function wordShortcut(
  e: Stroke,
  scope: 'equation',
  isMac?: boolean,
): EquationShortcut | undefined;
export function wordShortcut(
  e: Stroke,
  scope: 'document' | 'equation' = 'document',
  isMac = apple,
): DocumentShortcut | EquationShortcut | undefined {
  if (
    e.defaultPrevented ||
    e.isComposing ||
    e.keyCode === 229 ||
    e.key === 'Dead' ||
    e.key === 'Process' ||
    e.getModifierState?.('AltGraph') ||
    (e.metaKey && (!isMac || e.ctrlKey))
  )
    return;
  if (!e.metaKey && !e.ctrlKey && !e.altKey) return;
  const mod = isMac ? e.metaKey : e.ctrlKey;
  // Option and Shift can change key into a symbol. Keep the underlying key
  // for those combinations and use the layout's letter for normal typing.
  const key =
    !e.altKey && /^[a-z]$/i.test(e.key)
      ? e.key.toUpperCase()
      : e.code?.replace(/^(Key|Digit)/, '') || symbols[e.key] || e.key.toUpperCase();
  const chord =
    (mod ? 'Mod+' : e.ctrlKey ? 'Ctrl+' : '') +
    (e.altKey ? 'Alt+' : '') +
    (e.shiftKey ? 'Shift+' : '') +
    key;
  const map: Readonly<Record<string, DocumentShortcut>> = isMac ? mac : windows;
  const command = map[chord];
  if (scope === 'document' || command?.[0] === 'formula') return command;
  return equationKeys[chord as keyof typeof equationKeys];
}

export function wordDocumentTarget(target: EventTarget | null) {
  if (!(target instanceof Element)) return false;
  const wrapper = target.closest('.superdoc-wrapper');
  const control = target.closest(
    'input, select, dialog, [role="dialog"], textarea:not([data-v2-ime-host])',
  );
  return !!wrapper && !wrapper.contains(control);
}

const labels = new Map(
  Object.entries({
    bold: 'Mod+B',
    italic: 'Mod+I',
    underline: 'Mod+U',
    strikethrough: 'Mod+Shift+X',
    undo: 'Mod+Z',
    redo: apple ? 'Mod+Shift+Z' : 'Mod+Y',
    'formatting-marks': 'Mod+Shift+8',
  }),
);
for (const [keys, [action, value]] of Object.entries(apple ? mac : windows)) {
  const id = action + (value ?? '');
  if (!labels.has(id)) labels.set(id, keys);
}
export function wordKeyLabel(title: string, id: string, value = '') {
  const keys = labels.get(id + value);
  if (!keys) return title;
  const label = keys
    .replace('Mod', apple ? '⌘' : 'Ctrl')
    .replace('Alt', apple ? 'Option' : 'Alt')
    .replace('Period', '>')
    .replace('Comma', '<')
    .replace('Equal', '=')
    .replace('Minus', '-');
  return title + '（' + label + '）';
}
