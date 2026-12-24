/** Ink uses deeper shades than the small glass swatches to stay readable on white paper. */
export const INK_PALETTE = [
  { id: 'navy', label: '深蓝', color: '#172b4d', marble: 'blue' },
  { id: 'blue', label: '蓝色', color: '#3b82d0', marble: 'blue' },
  { id: 'purple', label: '紫色', color: '#8965c2', marble: 'purple' },
  { id: 'pink', label: '粉色', color: '#c25f88', marble: 'pink' },
  { id: 'green', label: '绿色', color: '#348b6c', marble: 'green' },
  { id: 'amber', label: '琥珀色', color: '#b17a28', marble: 'amber' },
] as const;

export const PENCIL_PALETTE = [
  { id: 'graphite', label: '石墨灰', color: '#313338', marble: 'blue' },
  ...INK_PALETTE,
] as const;

/** Highlighters need light, saturated colors: they sit behind writing instead of replacing it. */
export const HIGHLIGHT_PALETTE = [
  { id: 'amber', label: '黄色', color: '#ffc933', marble: 'amber' },
  { id: 'green', label: '绿色', color: '#7fe07a', marble: 'green' },
  { id: 'blue', label: '蓝色', color: '#5fd4f5', marble: 'blue' },
  { id: 'pink', label: '粉色', color: '#ff9cc2', marble: 'pink' },
  { id: 'purple', label: '紫色', color: '#bda4ff', marble: 'purple' },
] as const;

export type InkColor = string;
export const DEFAULT_INK_COLOR: InkColor = INK_PALETTE[0].color;
