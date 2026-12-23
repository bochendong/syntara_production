// The Word ribbon uses 16 and 32 point artwork. Keep grid strokes on whole
// pixel boundaries and reserve the accent colour for the affected row/column.
import {
  ChevronDown,
  Pencil,
  MousePointer2,
  Paintbrush,
  Eraser,
  PaintBucket,
  ArrowDownAZ,
  Sigma,
  FileText,
  BetweenHorizontalStart,
} from 'lucide-react';

type IconName =
  | 'table'
  | 'draw'
  | 'erase'
  | 'convert'
  | 'select'
  | 'grid'
  | 'properties'
  | 'delete'
  | 'above'
  | 'below'
  | 'left'
  | 'right'
  | 'merge'
  | 'split'
  | 'break'
  | 'fit'
  | 'height'
  | 'width'
  | 'rows'
  | 'columns'
  | 'margin'
  | 'direction'
  | 'sort'
  | 'repeat'
  | 'formula'
  | 'shade'
  | 'border'
  | 'styles'
  | 'brush'
  | 'pen'
  | 'text';
const blue = '#268bc3',
  light = '#82c3eb',
  grey = '#3a3a38';
export function Down() {
  return <ChevronDown className="wt-chevron" aria-hidden strokeWidth={3.4} />;
}
export function TableIcon({ name, color }: { name: IconName; color?: string }) {
  const add = ['above', 'below', 'left', 'right'].includes(name);
  const row = name === 'above' || name === 'below';
  const lines = name === 'grid' || name === 'border' || name === 'styles';
  const pen = name === 'draw' || name === 'styles' || name === 'pen';
  const axis =
    name === 'height' ||
    name === 'width' ||
    name === 'rows' ||
    name === 'columns' ||
    name === 'fit';
  const vertical = name === 'height' || name === 'rows';
  const Simple = {
    shade: PaintBucket,
    sort: ArrowDownAZ,
    formula: Sigma,
    text: FileText,
    brush: Paintbrush,
    erase: Eraser,
    break: BetweenHorizontalStart,
  };
  const Glyph = Simple[name as keyof typeof Simple];
  return (
    <svg
      className="wt-icon"
      viewBox="0 0 32 32"
      aria-hidden="true"
      fill="none"
      stroke={grey}
      strokeWidth="1.2"
    >
      {Glyph ? (
        <>
          <Glyph
            x={name === 'shade' ? 3 : 0}
            y="0"
            width={name === 'shade' ? 26 : 32}
            height={name === 'shade' ? 26 : 32}
            stroke={grey}
            strokeWidth={1.1}
          />
          {name === 'shade' && <path stroke="none" fill={color ?? '#eaeaea'} d="M2 26h28v5H2z" />}
          {name === 'sort' && <path d="M14 11l3-8h1l3 8m-6-3h5" stroke={blue} strokeWidth="1.6" />}
        </>
      ) : axis ? (
        <g transform={vertical ? 'rotate(90 16 16)' : undefined}>
          <path d="M3 4v24m26-24v24M3 7h26M3 25h26" />
          {(name === 'columns' || name === 'rows') && <path d="M12 7v18m8-18v18" stroke="#999" />}
          <path d="M5 16h22m-17-5-5 5 5 5m12-10 5 5-5 5" stroke={blue} strokeWidth="2" />
        </g>
      ) : name === 'direction' ? (
        <g>
          <path d="M2 5h28m-5-4 5 4-5 4M27 12v18m-4-4 4 4 4-4" stroke={blue} />
          <text x="4" y="27" fontSize="21" fontFamily="Georgia" fill={grey} stroke="none">
            A
          </text>
        </g>
      ) : name === 'pen' ? (
        <>
          <Pencil x="2" width="26" height="25" strokeWidth={1.4} />
          <path stroke={color} strokeWidth="5" d="M2 29h28" />
        </>
      ) : (
        <g>
          {add && (
            <g
              transform={
                row
                  ? 'translate(0 ' + (name === 'above' ? 5 : -5) + ')'
                  : 'translate(' + (name === 'left' ? 5 : -5) + ' 0)'
              }
            >
              <rect
                x={row ? 2.5 : 8.5}
                y={row ? 8.5 : 2.5}
                width={row ? 27 : 15}
                height={row ? 15 : 27}
                fill="#fafafa"
              />
              <path
                d={row ? 'M3 16h26M11.5 9v14m9-14v14' : 'M16 3v26M9 11.5h14m-14 9h14'}
                stroke="#818181"
                strokeWidth="1"
              />
            </g>
          )}
          {add && (
            <g
              transform={
                'rotate(' +
                { above: 0, below: 180, left: -90, right: 90 }[name as 'above'] +
                ' 16 16)'
              }
            >
              <path d="M2 8h9m10 0h9M16 2v10m-4-4 4 4 4-4" stroke={blue} strokeWidth="1.8" />
            </g>
          )}
          {!add && (
            <>
              {(name === 'table' ||
                name === 'repeat' ||
                name === 'properties' ||
                name === 'convert') && (
                <rect
                  x="2.5"
                  y="2.5"
                  width="27"
                  height="4"
                  fill={name === 'table' ? '#bebebe' : light}
                />
              )}
              <rect
                x="2.5"
                y="2.5"
                width="27"
                height="27"
                strokeDasharray={name === 'grid' ? '3 2' : undefined}
                strokeWidth="1"
                fill={name === 'table' ? '#8888880a' : 'none'}
              />
              {lines ? (
                <>
                  <path d="M2 16h28M16 2v28" strokeDasharray="2 2" />
                  {name === 'border' && <path d="M2 29.5h28" strokeWidth="2" />}
                </>
              ) : name === 'margin' ? (
                <rect x="7" y="7" width="18" height="18" strokeDasharray="3 2" stroke={blue} />
              ) : (
                <>
                  <path
                    d={
                      name === 'table'
                        ? 'M3 6.5H29M3 14.5H29M3 21.5H29M11.5 7V29M20.5 7V29'
                        : 'M3 11.5H29M3 20.5H29M11.5 3V29M20.5 3V29'
                    }
                    stroke="#757575"
                    strokeWidth="1"
                  />
                  {(name === 'merge' || name === 'split') && (
                    <>
                      <rect x="3" y="12" width="26" height="8" stroke="none" fill={light} />
                      {name === 'split' && <path d="M11.5 12v8m9-8v8" />}
                    </>
                  )}
                </>
              )}
              {pen && (
                <Pencil
                  width="21"
                  height="21"
                  x="11"
                  y="10"
                  fill="#fff3d4"
                  stroke={grey}
                  strokeWidth={1.5}
                />
              )}
              {name === 'select' && (
                <MousePointer2 width="20" height="20" x="12" y="12" fill={grey} stroke="white" />
              )}
              {name === 'delete' && (
                <path d="M14 14l16 16m0-16L14 30" stroke="#c84031" strokeWidth="3" />
              )}
              {name === 'properties' && (
                <rect
                  x="11"
                  y="15"
                  width="20"
                  height="15"
                  fill="#fff"
                  stroke={blue}
                  strokeWidth="2"
                />
              )}
              {name === 'convert' && (
                <path d="M4 23h24m-6-6 6 6-6 6" stroke={blue} strokeWidth="3" />
              )}
            </>
          )}
        </g>
      )}
    </svg>
  );
}
