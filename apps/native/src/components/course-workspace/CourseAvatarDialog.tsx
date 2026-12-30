import { ChevronLeft, ChevronRight, Dices, X } from 'lucide-react';
import { pickRandomCourseAvatarId, resolveNativeCourseAvatar } from '../../assets';
import type { useCourseSettingsDraft } from './useCourseSettingsDraft';

type Picker = NonNullable<ReturnType<typeof useCourseSettingsDraft>['picker']>;

export function CourseAvatarDialog({
  picker: {
    mode,
    courseId,
    courseCode,
    avatarPickerId,
    setAvatarPickerId,
    avatarPickerPage,
    setAvatarPickerPage,
    avatarPageCount,
    avatarPresetsOnPage,
    confirmAvatarPicker,
  },
  onClose,
}: {
  picker: Picker;
  onClose: () => void;
}) {
  return (
    <div className="native-dialog-layer">
      <button
        type="button"
        className="native-dialog-backdrop"
        onClick={onClose}
        aria-label="关闭头像选择"
      />
      <section
        className="native-action-dialog native-avatar-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="native-avatar-dialog-title"
      >
        <header>
          <div>
            <span>当前课程</span>
            <h2 id="native-avatar-dialog-title">更换课程头像</h2>
          </div>
          <button type="button" className="round-ghost-button" onClick={onClose} aria-label="关闭">
            <X size={17} />
          </button>
        </header>
        <p className="native-avatar-dialog-copy">
          {mode === 'workspace'
            ? '确认后仅更改这门课在本机的头像。'
            : '确认后请在课程设置中点击保存。'}
        </p>
        <div className="native-avatar-preview-row">
          <div className="native-avatar-preview">
            <img
              src={resolveNativeCourseAvatar(courseId, courseCode, avatarPickerId)}
              alt=""
              aria-hidden
            />
            <div>
              <strong>预览</strong>
              <small>
                {avatarPickerPage + 1} / {avatarPageCount}
              </small>
            </div>
          </div>
          <div className="native-avatar-preview-actions">
            <button
              type="button"
              className="round-outline-button"
              onClick={() => setAvatarPickerId(pickRandomCourseAvatarId())}
              aria-label="随机头像"
            >
              <Dices size={15} />
            </button>
            <button
              type="button"
              className="round-outline-button"
              disabled={avatarPickerPage <= 0}
              onClick={() => setAvatarPickerPage((page) => Math.max(0, page - 1))}
              aria-label="上一页头像"
            >
              <ChevronLeft size={15} />
            </button>
            <button
              type="button"
              className="round-outline-button"
              disabled={avatarPickerPage >= avatarPageCount - 1}
              onClick={() => setAvatarPickerPage((page) => Math.min(avatarPageCount - 1, page + 1))}
              aria-label="下一页头像"
            >
              <ChevronRight size={15} />
            </button>
          </div>
        </div>
        <div className="native-avatar-grid">
          {avatarPresetsOnPage.map((preset) => {
            const selected = avatarPickerId === preset.id;
            return (
              <button
                type="button"
                key={preset.id}
                className={
                  selected
                    ? 'native-avatar-option native-avatar-option-active'
                    : 'native-avatar-option'
                }
                onClick={() => setAvatarPickerId(preset.id)}
                aria-label="选择课程头像"
                aria-pressed={selected}
              >
                <img src={preset.url} alt="" aria-hidden />
              </button>
            );
          })}
        </div>
        <footer>
          <button type="button" className="secondary-button" onClick={onClose}>
            取消
          </button>
          <button type="button" className="primary-dialog-button" onClick={confirmAvatarPicker}>
            确认
          </button>
        </footer>
      </section>
    </div>
  );
}
