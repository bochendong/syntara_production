import { useRef, useState, useEffect, Fragment } from 'react';
import { DropdownMenu } from 'radix-ui';
import { Check } from 'lucide-react';
import { Down } from './WordTableIcon';
import { borderGroups, type BorderChoice, type BorderCommand, type BorderPen } from './word-table';
import './word-borders.css';

export function BorderGlyph({ name }: { name: BorderCommand | 'brush' | 'pen' | 'bucket' }) {
  const frame = 'M1 1H29V29H1Z';
  const outside = name === 'outside' || name === 'all';
  const cross = name === 'inside' || name === 'all';
  const diagonal = name === 'diagonalDown' || name === 'diagonalUp';
  const paths: Partial<Record<BorderCommand, string>> = {
    bottom: 'M0 29H30',
    top: 'M0 1H30',
    left: 'M1 0V30',
    right: 'M29 0V30',
    insideH: 'M4 15H26',
    insideV: 'M15 4V26',
    diagonalDown: 'M4 4L26 26',
    diagonalUp: 'M4 26L26 4',
    settings: 'M0 1H30M0 29H30',
  };
  const pen = (
    <>
      <path d="M5 24l1.6-5.4L23 2.2Q25 .2 27.5 2.6t0 4.3L10.6 23Z" stroke="#138fde" fill="white" />
      <path fill="#7cbbe4" stroke="#138fde" d="M5 24l1.6-5.4q3.4.2 4 4.4Z M21 4l4.5 4.5" />
    </>
  );
  return (
    <svg
      aria-hidden="true"
      className="wb-glyph"
      viewBox="0 0 30 30"
      stroke="currentColor"
      strokeWidth="2"
      fill="none"
    >
      {name === 'rule' ? (
        <>
          <path d="M14 1H30M14 9H30M14 23H30" />
          <path stroke="#268ecb" d="M0 17H30" />
          <path strokeWidth="1" d="M1 12L5 1 9 12M2 9H8M1 30L5 20 9 30M2 27H8" />
        </>
      ) : name === 'grid' ? (
        <>
          <path d={frame} />
          <path d="M1 9H29M1 19H29M11 1V29M21 1V29" stroke="#168fd5" strokeWidth="1.5" />
        </>
      ) : name === 'draw' ? (
        <>
          <path d="M22 1H1V29H29V12M1 10H12M1 20H8M11 1V11M11 23V30M20 19V30" stroke="#555" />
          {pen}
        </>
      ) : name === 'bucket' ? (
        <g strokeWidth="1">
          <path d="M2 13L11 4V2C11-1 15-1 15 2V8L20 13 11 22Z" fill="#fafafa" />
          <path d="M17 9Q20 6 23 10L22 19Q21 12 17 9" stroke="#0074be" fill="#6cb7f1" />
          <path stroke="#eee" strokeWidth="7" d="M0 27H30" />
        </g>
      ) : name === 'brush' ? (
        <g strokeWidth="1">
          <path d="M0 1H27V27H0ZM0 14H27M14 1V27" strokeDasharray="2 2" />
          <path d="M0 1V27H27" stroke="#0067be" />
          <path d="M10 22Q22 11 27 10Q29 12 16 25Z" fill="white" />
          <path d="M5 28Q9 27 10 22Q14 19 16 25Q15 31 5 28" fill="#7cbbe4" stroke="#0067be" />
        </g>
      ) : name === 'pen' ? (
        <g strokeWidth="1">
          <path d="M1 20V2H22M1 20H7" />
          <g transform="translate(5 1) scale(.82)">{pen}</g>
          <rect x="0" y="23" width="30" height="7" fill="var(--wb-ink,black)" stroke="none" />
        </g>
      ) : (
        <>
          <path
            d={frame}
            strokeDasharray={outside ? undefined : '2 2'}
            opacity={outside ? 1 : 0.76}
          />
          {!diagonal && name !== 'settings' && (
            <path
              d={cross ? 'M1 15H29M15 1V29' : 'M4 15H26M15 4V26'}
              strokeDasharray={cross ? undefined : '2 2'}
              opacity={cross ? 1 : 0.72}
            />
          )}
          {paths[name] && <path d={paths[name]} />}
        </>
      )}
    </svg>
  );
}

type Props = {
  resume: () => void;
  checked: ReadonlySet<BorderChoice>;
  refresh: () => void;
  grid: boolean;
  draw: boolean;
  run: (item: BorderCommand) => void;
  pen: BorderPen;
  configure: (choice: BorderChoice, pen: BorderPen, fill?: string) => void;
};
export default function WordBorders({
  resume,
  checked,
  refresh,
  grid,
  draw,
  run,
  pen,
  configure,
}: Props) {
  const [last, setLast] = useState<BorderChoice>('bottom');
  const [open, setOpen] = useState(false);
  const [settings, setSettings] = useState(false);
  const label = borderGroups.flat().find(([key]) => key === last)?.[1];
  return (
    <>
      <DropdownMenu.Root
        modal={false}
        open={open}
        onOpenChange={(v) => {
          if (v) refresh();
          setOpen(v);
        }}
      >
        <div className="wb-split" data-open={open || undefined}>
          <button type="button" title={label} aria-label={'应用' + label} onClick={() => run(last)}>
            <BorderGlyph name={last} />
          </button>
          <DropdownMenu.Trigger aria-label="边框" title="边框">
            <Down />
          </DropdownMenu.Trigger>
          <span>边框</span>
        </div>

        <DropdownMenu.Portal>
          <DropdownMenu.Content
            className="wb-menu"
            aria-label="边框"
            align="start"
            alignOffset={-36}
            sideOffset={6}
            collisionPadding={6}
            onEscapeKeyDown={resume}
            onCloseAutoFocus={(e) => {
              e.preventDefault();
            }}
          >
            {borderGroups.map((group, i) => (
              <Fragment key={i}>
                {i > 0 && <DropdownMenu.Separator className="wb-divider" />}
                {group.map(([key, text]) => {
                  const unavailable = key === 'diagonalUp' || key === 'diagonalDown';
                  const command =
                    key === 'settings' || key === 'rule' || key === 'draw' || key === 'grid';
                  const active =
                    key === 'grid' ? grid : key === 'draw' ? draw : !command && checked.has(key);
                  return (
                    <DropdownMenu.Item
                      key={key}
                      disabled={unavailable}
                      title={unavailable ? '当前编辑器暂不支持写入斜框线' : undefined}
                      className="wb-item"
                      aria-label={text}
                      onSelect={() => {
                        if (key === 'settings') {
                          setSettings(true);
                          return;
                        }
                        if (!command) setLast(key);
                        run(key);
                      }}
                    >
                      <span className="wb-tick">{active && <Check aria-hidden />}</span>
                      <BorderGlyph name={key} />
                      <span>{text}</span>
                    </DropdownMenu.Item>
                  );
                })}
              </Fragment>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      {settings && <BorderDialog pen={pen} close={() => setSettings(false)} apply={configure} />}
    </>
  );
}

export function BorderDialog({
  pen,
  close,
  apply,
}: {
  pen: BorderPen;
  close: () => void;
  apply: Props['configure'];
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [choice, setChoice] = useState<BorderChoice>('outside');
  const [draft, setDraft] = useState(pen);
  const [shade, setShade] = useState<string>();
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="wb-dialog"
      aria-label="边框和底纹"
      onCancel={close}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          close();
          apply(choice, draft, shade);
        }}
      >
        <h3>边框和底纹</h3>
        <div className="wb-settings">
          <div>
            <label>
              边框
              <select value={choice} onChange={(e) => setChoice(e.target.value as BorderChoice)}>
                {borderGroups
                  .slice(0, 3)
                  .flat()
                  .map(([key, title]) => (
                    <option
                      key={key}
                      value={key}
                      disabled={key === 'diagonalUp' || key === 'diagonalDown'}
                    >
                      {title}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              样式
              <select
                value={draft.lineStyle}
                onChange={(e) => setDraft({ ...draft, lineStyle: e.target.value })}
              >
                {['single', 'dotted', 'dashed', 'double'].map((s, i) => (
                  <option key={s} value={s}>
                    {['实线', '点线', '虚线', '双线'][i]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              颜色
              <input
                type="color"
                value={'#' + draft.color}
                onChange={(e) =>
                  setDraft({ ...draft, color: e.target.value.slice(1).toUpperCase() })
                }
              />
            </label>
            <label>
              宽度
              <select
                value={draft.lineWeightPt}
                onChange={(e) => setDraft({ ...draft, lineWeightPt: Number(e.target.value) })}
              >
                {[0.25, 0.5, 0.75, 1, 1.5, 2.25, 3, 4.5, 6].map((n) => (
                  <option key={n} value={n}>
                    {n} 磅
                  </option>
                ))}
              </select>
            </label>
            <label>
              底纹
              <input
                type="color"
                value={'#' + (shade || 'FFFFFF')}
                onChange={(e) => setShade(e.target.value.slice(1).toUpperCase())}
              />
            </label>
          </div>
          <div>
            预览
            <div
              className="wb-preview"
              style={{ color: '#' + draft.color, background: shade ? '#' + shade : 'white' }}
            >
              <BorderGlyph name={choice} />
            </div>
            应用于所选单元格
          </div>
        </div>
        <footer>
          <button type="button" onClick={close}>
            取消
          </button>
          <button type="submit">确定</button>
        </footer>
      </form>
    </dialog>
  );
}
