import { wordFont, wordPoints, yaheiFont, notoFont } from '../data/word-defaults';
import WordRibbonTip from './WordRibbonTip';
import { ChevronDown } from 'lucide-react';

const fonts = [
  'Calibri',
  'Aptos',
  'Arial',
  'Times New Roman',
  'Cambria',
  'Georgia',
  'Courier New',
  '宋体',
  '黑体',
  ...(wordFont === yaheiFont ? [yaheiFont] : []),
  notoFont,
  '等线',
  '楷体',
  'PingFang SC',
];
const sizes = [
  '8',
  '9',
  '10',
  '10.5',
  '11',
  '12',
  '14',
  '16',
  '18',
  '20',
  '22',
  '24',
  '26',
  '28',
  '32',
  '36',
  '48',
  '72',
];

export const fontSizes = sizes.map(Number);

const mathFonts = ['Cambria Math', ...fonts];

export default function WordFontSelect({
  id,
  title,
  value,
  disabled,
  math,
  onChange,
}: {
  id: 'font-family' | 'font-size';
  title: string;
  value: string;
  disabled: boolean;
  math?: boolean;
  onChange: (value: string) => void;
}) {
  const selected = value === '微软雅黑' || value === yaheiFont ? wordFont : value;
  const values = id === 'font-size' ? sizes : math ? mathFonts : fonts;
  return (
    <div className={'wr-select wr-' + id}>
      <WordRibbonTip label={title}>
        <select
          aria-label={title}
          value={selected}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        >
          {!values.includes(selected) && (
            <option value={value} disabled>
              {value || title}
            </option>
          )}
          {values.map((v) => (
            <option key={v} value={v}>
              {v === yaheiFont ? '微软雅黑' : v === String(wordPoints) ? '小四' : v}
            </option>
          ))}
        </select>
      </WordRibbonTip>
      <ChevronDown size={13} />
    </div>
  );
}
