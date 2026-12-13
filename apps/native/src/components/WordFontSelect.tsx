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
  '微软雅黑',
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
  const values = id === 'font-size' ? sizes : math ? mathFonts : fonts;
  return (
    <div className={'wr-select wr-' + id}>
      <select
        title={title}
        aria-label={title}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      >
        {!values.includes(value) && (
          <option value={value} disabled>
            {value || title}
          </option>
        )}
        {values.map((v) => (
          <option key={v} value={v}>
            {v}
          </option>
        ))}
      </select>
      <ChevronDown size={13} />
    </div>
  );
}
