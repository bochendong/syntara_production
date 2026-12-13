# `/learn` 首页 Design QA

- source visual truth path: `/Users/dongpochen/Desktop/截屏2026-07-21 上午10.25.34.png`（任务开始时已打开；规范化后的参考图保存在下方对照图左侧）
- scoped Dock source state: `/Users/dongpochen/.codex/visualizations/2026/07/21/019f8265-e79f-7162-ba7c-e066465f1b26/learn-home-qa-final-1440x790.png`（本轮文字要求是在该状态上恢复 Dock，并将系统应用放入 Dock）
- scoped Haru source state: `/Users/dongpochen/.codex/visualizations/2026/07/21/019f8265-e79f-7162-ba7c-e066465f1b26/learn-home-dock-pass-1-1440x790.jpg`（本轮要求在该状态上将人物略微上移并隐藏名字）
- scoped second Haru position source state: `/Users/dongpochen/.codex/visualizations/2026/07/21/019f8265-e79f-7162-ba7c-e066465f1b26/learn-home-haru-up-no-name-1440x790.jpg`（在已上移 16px 的状态上继续向上微调）
- scoped labeled Dock source state: `/Users/dongpochen/.codex/visualizations/2026/07/21/019f8265-e79f-7162-ba7c-e066465f1b26/learn-home-haru-up-28-no-name-1440x790.jpg`（在该状态上增大 Dock、显示应用名并移除左上时间日期）
- implementation screenshot path: `/Users/dongpochen/.codex/visualizations/2026/07/21/019f8265-e79f-7162-ba7c-e066465f1b26/learn-home-dock-labels-large-no-clock-1440x790.jpg`
- viewport: `1440 × 790` CSS px；源图为 `2880 × 1580` Retina 2x
- state: 本地开发环境，`/learn?previewLearnHome=1` 用于稳定的同内容视觉对照；真实 `/learn` 另行完成当前账户空课程状态 smoke test
- full-view Dock comparison evidence: `/Users/dongpochen/.codex/visualizations/2026/07/21/019f8265-e79f-7162-ba7c-e066465f1b26/learn-home-dock-comparison-final.jpg`
- focused Dock comparison evidence: `/Users/dongpochen/.codex/visualizations/2026/07/21/019f8265-e79f-7162-ba7c-e066465f1b26/learn-home-dock-focused-comparison-final.jpg`
- full-view Haru comparison evidence: `/Users/dongpochen/.codex/visualizations/2026/07/21/019f8265-e79f-7162-ba7c-e066465f1b26/learn-home-haru-comparison-final.jpg`
- focused Haru comparison evidence: `/Users/dongpochen/.codex/visualizations/2026/07/21/019f8265-e79f-7162-ba7c-e066465f1b26/learn-home-haru-focused-comparison-final.jpg`
- full-view second Haru position comparison evidence: `/Users/dongpochen/.codex/visualizations/2026/07/21/019f8265-e79f-7162-ba7c-e066465f1b26/learn-home-haru-up-28-comparison-final.jpg`
- focused second Haru position comparison evidence: `/Users/dongpochen/.codex/visualizations/2026/07/21/019f8265-e79f-7162-ba7c-e066465f1b26/learn-home-haru-up-28-focused-comparison-final.jpg`
- full-view labeled Dock comparison evidence: `/Users/dongpochen/.codex/visualizations/2026/07/21/019f8265-e79f-7162-ba7c-e066465f1b26/learn-home-dock-labels-no-clock-comparison-final.jpg`
- focused labeled Dock and header-space comparison evidence: `/Users/dongpochen/.codex/visualizations/2026/07/21/019f8265-e79f-7162-ba7c-e066465f1b26/learn-home-dock-labels-no-clock-focused-comparison-final.jpg`
- responsive evidence: `/Users/dongpochen/.codex/visualizations/2026/07/21/019f8265-e79f-7162-ba7c-e066465f1b26/learn-home-dock-tablet-768x900.jpg`、`/Users/dongpochen/.codex/visualizations/2026/07/21/019f8265-e79f-7162-ba7c-e066465f1b26/learn-home-dock-mobile-390x844.jpg`

## Findings

- No actionable P0/P1/P2 differences remain after applying the requested intentional deviations.
- Live2D 展示层整体上移量从 16px 增至 28px，人物脸部与上半身位置进一步靠上；卡片仍完整裁切人物，没有溢出圆角边界。
- 卡片左上角的可见 “Haru” 名字已移除；仅保留右上角 `LIVE2D` 状态标识。
- Dock 的五个系统应用现均显示 12px 应用名；图标从桌面 66px 增至 74px、窄屏 52px 增至 56px。
- 左上时间日期 header 已整体移除，桌面网格起点从 `y=68` 上移至 `y=28`，增加 40px 上方可用空间。
- 日历、个人中心、通知中心、课程商城、设置已按顺序进入底部玻璃 Dock；课程网格只保留课程入口与“新建课程”。
- 桌面 Dock 实测为 `428 × 114` px，位于 `y=664…778`；最后一排课程底部为 `y=610`，两者仍有 54px 安全间距。五个 Dock 图标使用仓库内同一组系统应用 SVG，没有用文字、Emoji 或 CSS 图形代替。
- “今日学习”已移除，“本周课程”占据左上原位置，左下为真实 Haru Live2D canvas；右上角 Wi-Fi、电量和 `100%` 已移除。
- 课程与系统应用外壳实测均为 `91 × 91` px，保持正方形；课程头像使用与系统应用图标相同的玻璃外壳、圆角、边框和阴影。
- 课程入口只显示课程名；`入门`、`科研向` 等目的/标签副标题不再渲染。

## Required fidelity surfaces

- Fonts and typography: 沿用页面既有 Inter、PingFang SC 和 Microsoft YaHei 字体栈；课程名保持 15px/20px、统一字重与文本阴影。Dock 系统应用名使用 12px/16px，与小尺寸系统启动器层级一致，并继续保留无障碍标签和悬停标题。
- Spacing and layout rhythm: 维持 6 列桌面网格、26px 小组件圆角和 18px/24px 网格间距；左侧两个 2×2 区域与参考图比例一致。移除 32px header 并把内容上边距收至 12px；分页圆点为加高后的 Dock 预留 108px。`390 × 844` 时 Dock 为 `338 × 96` px，并向右微调 8px 避开左下悬浮按钮；没有横向溢出。
- Colors and visual tokens: 沿用原蓝紫壁纸、玻璃透明度、白色边框、阴影和状态色，没有新增不属于当前系统的配色。
- Image quality and asset fidelity: 系统应用继续使用仓库内 SVG；课程继续使用真实课程头像；Haru 使用 `/live2d/Haru/Haru.model3.json` 的真实 Live2D 运行时，加载期间使用仓库内透明 Haru 预览图，不使用占位图或 CSS 绘制角色。
- Copy and content: 左上时间日期不再渲染；保留本周课程、课程名、`LIVE2D` 状态标识和 Dock 应用名。人物名字不再作为可见文本渲染；每个 Dock 按钮同时保留准确的 `aria-label` 和鼠标悬停标题。

## Interaction and runtime evidence

- Dock 的“日历”按钮已实点验证从 `/learn` 导航到 `/calendar`，返回预览后 Dock 和 Live2D 正常恢复。
- 桌面预览最终状态检测到 1 个 Haru canvas、15 个课程图标、1 个网格内“新建课程”和 5 个 Dock 系统应用；DOM 中不存在“今日学习”或伪 `100%` 状态。
- 真实 `/learn` smoke test 检测到 1 个 Haru canvas、5 个 Dock 系统应用和 1 个网格内“新建课程”；当前本地账户没有课程数据，空状态布局正常。
- 最终控制台只有 React DevTools、HMR 和 Fast Refresh 信息，无 error 或 warning。
- Haru 卡片在 `1440 × 790` 与 `390 × 844` 两档视口均检测到 1 个真实 canvas、0 个可见 “Haru” 文本，并且没有横向溢出。
- 桌面实测 5 个 Dock 图标均为 `74 × 74` px，应用名依次为“日历 / 个人中心 / 通知中心 / 课程商城 / 设置”；页面 header 数量为 0，时间日期文本检测为 false。
- `390 × 844` 实测 Dock 完整位于 `x=34…372`、`y=736…832`，五个应用名均可见且未被左下悬浮按钮遮住。

## Comparison history

1. Pass 1 — P2: Haru 使用全舞台取景时在 395×282px 卡片内过小，角色辨识度不足。修复：切换到已有 `half` 取景模式。
2. Pass 2 — P2: Haru 虽可辨识，但角色仍未充分利用卡片面积。修复：向卡片下方延伸 Live2D 画布，使半身取景更突出且保持玻璃卡片裁切。
3. Pass 3 / final — 角色脸部和上半身清晰；课程与系统图标尺寸完全一致；无横向溢出；用户要求删除的文案和网页伪状态栏均不存在。无剩余 P0/P1/P2。
4. Dock pass / final — 将 5 个系统应用从网格收拢到底部 Dock，“新建课程”继续留在课程网格；上移分页圆点并预留底部空间。桌面、平板、窄屏均完整可见，桌面与课程最后一排无重叠。无剩余 P0/P1/P2。
5. Haru position pass / final — Live2D 层上移 16px，移除左上角人物名字。桌面与窄屏均保持完整圆角裁切，人物脸部未被截断，可见文案仅剩 `LIVE2D`。无剩余 P0/P1/P2。
6. Haru second position pass / final — 在上一版基础上继续上移 12px，总上移量为 28px。桌面与窄屏对照均显示人物脸部更靠上，卡片裁切、圆角与 `LIVE2D` 标识保持不变。无剩余 P0/P1/P2。
7. Labeled Dock / final — Dock 图标放大并补充应用名；移除左上时间日期 header，将网格整体上移。首次窄屏检查发现左下悬浮按钮轻微遮挡“日历”标签，随后将窄屏 Dock 向右微调 8px；最终五个标签完整可见，无横向溢出。无剩余 P0/P1/P2。

## Open Questions

- None.

## Implementation Checklist

- [x] 移除“今日学习”与网页伪 Wi-Fi/电量状态。
- [x] “本周课程”移动至左上。
- [x] 左下接入 Haru Live2D 动态展示。
- [x] 课程图标改为系统应用同款正方形外壳。
- [x] 移除课程目的/方向副标签。
- [x] 恢复底部玻璃 Dock，并放入 5 个系统应用。
- [x] 系统应用移出课程网格，只保留“新建课程”。
- [x] Live2D 人物整体上移并移除可见名字。
- [x] Dock 图标放大并显示五个系统应用名称。
- [x] 移除左上时间日期，释放页面纵向空间。
- [x] 验证桌面、平板、窄屏、Dock 日历导航、真实 `/learn` 与控制台状态。

## Follow-up Polish

- No blocking or P3 follow-up is required for this scope.

## Course App icon background removal — 2026-07-21

- source visual truth path: `/Users/dongpochen/Desktop/截屏2026-07-21 下午6.11.46.png`
- implementation screenshot path: `/Users/dongpochen/.codex/visualizations/2026/07/21/019f82c8-c4b0-7c32-ae65-00146d47e73b/openmaic-course-icons-no-frame.png`
- viewport: implementation `1280 × 720` CSS px; source image `1650 × 646` px
- state: `/learn?previewLearnHome=1`, first desktop course page with stable preview courses
- full-view comparison evidence: `/Users/dongpochen/.codex/visualizations/2026/07/21/019f82c8-c4b0-7c32-ae65-00146d47e73b/course-icons-before-after-comparison.png`
- focused comparison evidence: the full comparison is already centered on the complete course-icon grid, so a separate crop was not required.

### Findings

- The source annotation identified the translucent gray-white tile behind every course avatar as the element to remove. The implementation removes that background, border, inset padding, and outer frame shadow.
- Course avatar images now fill the complete `74–96px` responsive App-icon area with the existing 22px radius. The red notebook-count badge remains anchored at the upper-right.
- No actionable P0/P1/P2 differences remain for this scoped request.

### Required fidelity surfaces

- Fonts and typography: course-label font, weight, line height, truncation, and text shadow are unchanged.
- Spacing and layout rhythm: grid tracks, label spacing, drag target size, hover movement, and responsive icon footprint are unchanged; only the inset frame is removed.
- Colors and visual tokens: no new colors were introduced; the course artwork is now the sole icon background.
- Image quality and asset fidelity: real course-avatar assets remain in use with `object-cover`; image resolution hint was raised from 76px to 96px to match the enlarged rendered area.
- Copy and content: course names, badge counts, “新建课程”, and accessibility labels are unchanged.

### Interaction and runtime evidence

- The CSC148 course App remains an enabled button and the preview page exposes all course launchers through their existing accessible names.
- Browser console check returned zero errors.
- Targeted ESLint, TypeScript typecheck, and `git diff --check` all pass.

### Comparison history

1. Initial source state — P2: course artwork sat inside a 78% inset tile, leaving a visible translucent gray-white frame behind it.
2. Final — removed the outer background, border, inset padding, and frame shadow; avatar fills the App-icon footprint while badge and interactions remain intact. No remaining P0/P1/P2.

final result: passed

---

# Compact shared code block Design QA — 2026-09-03

- Source visual truth: `/Users/dongpochen/Desktop/截屏2026-09-02 下午10.46.37.png` (`2184 × 1002` px), showing the previous oversized single-line Racket code blocks.
- Browser-rendered implementation: `/private/tmp/compact-code-block-implementation.png` at `1280 × 720` CSS px.
- Side-by-side comparison: `/private/tmp/compact-code-block-comparison.png`.
- State: local course-forum Markdown preview with one single-line Racket block and one four-line Python block; this exercises the shared `MessageResponse` renderer used across chat, forum, teacher, QA, and problem-bank surfaces.

## Findings

- No actionable P0/P1/P2 differences remain for the requested compacting scope.
- The single-line block now measures 78 px total: 32 px language/action bar plus a 44 px code body. It no longer reserves a large empty editor-like canvas.
- A four-line block measures 150 px and grows with its content, preserving readability instead of imposing a fixed short height.
- Language, download, and copy controls share one slim header row. The nested double-card appearance and excessive body padding are removed.
- Long code remains horizontally scrollable; syntax highlighting, line numbers, copy, and download behavior remain connected to Streamdown.

## Required fidelity surfaces

- Fonts and typography: existing monospace syntax-highlighted code and application typography are preserved; code uses a compact 13 px / 20 px rhythm.
- Spacing and layout rhythm: code blocks use 12 px outer vertical rhythm, an 8 px header, and 10 px body padding without empty minimum height.
- Colors and visual tokens: existing border, muted surface, foreground, and dark-mode tokens are reused.
- Copy and content: source code and language labels are unchanged; no code normalization or semantic transformation was introduced.

## Interaction and runtime evidence

- Single-line and multi-line fenced Markdown rendered in the real forum editor preview.
- Copy and download actions remained visible and aligned in the compact header.
- Browser DOM measurement confirmed 78 px for the single-line block and 150 px for the four-line block.
- Focused ESLint, TypeScript typecheck, Prettier, and `git diff --check` passed.

## Comparison history

1. Source — single-line blocks rendered as large nested cards with substantial unused vertical space.
2. Final — shared compact renderer removes nested padding, reduces the off-screen intrinsic estimate from 200 px to 80 px, and lets each block grow naturally with its line count. No remaining actionable P0/P1/P2 findings.

final result: passed

## 2026-08-31 Problem-bank empty state and course header QA

**Source visual truth**

- `/Users/dongpochen/Desktop/截屏2026-08-31 上午10.04.19.png`
- Source pixels: 2824 × 1492 at Retina 2x; normalized to 1412 × 746 for comparison.
- State: teacher course problem bank with zero visible results. The requested intentional changes are a taller placeholder, an always-visible problem-bank nav item, no Student Management item, and an Upload Problems action from the teacher source library.

**Implementation evidence**

- Implementation screenshot: `/Users/dongpochen/Github/syntara_production/artifacts/course-problem-bank-empty-after.png`
- Side-by-side comparison: `/Users/dongpochen/Github/syntara_production/artifacts/course-problem-bank-empty-comparison.png`
- CSS viewport and implementation pixels: 1412 × 746 at screenshot density 1; browser devicePixelRatio reported 2.
- State: local teacher preview, CSC148, no matching filtered problems, light theme.

**Full-view comparison evidence**

- The previous 100 px-tall dashed strip is replaced by a 432.7 px-tall centered empty workspace at this viewport, so the page no longer collapses when no problems are visible.
- The header now reads `资料库 / 课程聊天 / 题库 / 课程论坛`; `学生管理` is absent.
- The problem-bank entry remains visible even when the count is zero or unavailable.

**Focused region comparison evidence**

- A separate crop was unnecessary because the 1412 × 746 full-view pair keeps the header text, filters, empty-state icon, title, and help copy legible.
- The teacher source-library interaction was tested directly: selecting the 题库 source category exposes `上传题目`; clicking it navigates to `?upload=1` and opens the PDF import dialog after teacher access resolves.
- The same `upload=1` parameter was tested in student preview and opened zero dialogs.

**Required fidelity surfaces**

- Fonts and typography: existing Syntara type scale, weights, truncation, and Chinese fallbacks are unchanged; the new empty-state heading and helper copy use existing interface sizes.
- Spacing and layout rhythm: header remains 48 px tall; page insets and card radii remain unchanged; only the empty workspace gains the requested stable vertical presence.
- Colors and visual tokens: existing slate, sky, border, shadow, and dark-mode tokens are reused.
- Image quality and asset fidelity: the existing course avatar remains unchanged; the empty state uses the existing Lucide icon set and introduces no raster placeholder.
- Copy and content: the header always includes 题库, teacher Student Management is removed, the source-library action is now 上传题目, and empty/filter states have distinct guidance.

**Interaction and runtime evidence**

- Teacher source category → 上传题目 → problem-bank PDF import dialog: passed.
- Student `upload=1` permission guard: passed, zero dialogs.
- Browser console errors: zero.
- TypeScript, focused ESLint, contract test, Prettier, and `git diff --check`: passed; only pre-existing warnings remain in the large problem-bank components.

**Comparison history**

1. Initial source — P1: empty problem bank collapsed into a narrow strip; P1: problem-bank navigation disappeared at zero count; P2: teacher header exposed Student Management; P1: source-library action only entered management instead of opening upload.
2. Interaction pass — P1: the `upload=1` route reached the problem bank, but the first permission-loading render closed the dialog. Fixed by deferring the one-time open until teacher access resolves; students remain blocked.
3. Final — stable full-height empty state, correct shared navigation, direct upload dialog, zero browser console errors, and no remaining actionable P0/P1/P2 findings.

**Implementation checklist**

- [x] Keep the problem bank visible in shared course navigation regardless of count.
- [x] Remove Student Management from the teacher course header.
- [x] Give the problem-bank empty state a stable full workspace placeholder.
- [x] Rename and wire the source-library action to Upload Problems.
- [x] Open upload only after teacher permission resolves.
- [x] Verify teacher/student behavior and console state.

final result: passed

---

# Teacher Course Libraries Design QA (2026-08-24)

- Source visual truth: the annotated source-file workspace at `https://dev.notebookagent.space/teacher/courses/cmsq4yi7k0001kv04zxlzy7ct` and its existing notebook-library two-pane pattern.
- Implementation screenshots: `/private/tmp/syntara-source-files-after.png` and `/private/tmp/syntara-notebook-list-after.png`.
- Source viewport: `1470 × 837`; implementation viewport: `1280 × 720`, device scale factor 1.
- Normalization: compared the course-workspace content region and responsive proportions rather than pixel equality across the two desktop viewport sizes.
- State: light theme, teacher local-demo course, source-file and notebook-library tabs.

## Findings

- No actionable P0/P1/P2 differences remain.
- Fonts and typography: existing application font, weights, line heights, truncation, and small-label hierarchy are preserved; long fixture titles truncate without moving row actions.
- Spacing and layout rhythm: both tabs use the same 288px desktop sidebar, border rhythm, list density, radii, and responsive stacked fallback.
- Colors and visual tokens: existing slate, sky, emerald, amber, and destructive states are reused.
- Image quality and assets: these management views contain no raster imagery; existing interface icons remain sharp and consistently sized.
- Copy and content: category names, counts, descriptions, upload behavior, notebook persistence status, ordering controls, rename, preview, and remove actions remain visible.

## Interaction and runtime evidence

- Switched between source-file and notebook-library tabs.
- Source categories render as a left navigation column and files render as a right-side list.
- Notebooks render as list rows with view, rename, and remove actions; simulated notebook covers and empty grid slots are absent.
- Focused region comparison was unnecessary because labels, badges, truncation, and controls were legible in the full-view captures.
- Browser console check returned zero errors.
- Focused ESLint, TypeScript typecheck, Prettier, and `git diff --check` pass.

## Comparison history

1. Initial implementation pass — no P0/P1/P2 visual findings, so no corrective iteration was required.

final result: passed

# 课程论坛作者信息与紧凑阅读区 Design QA — 2026-08-13

## Evidence

- Source visual truth: `/Users/dongpochen/Desktop/截屏2026-08-13 下午9.31.45.png` (`1500 × 612` px).
- Browser-rendered implementation: in-app Browser capture of the production `CourseForumPageClient` at `1280 × 720` CSS px using the same resolved-post state and representative author records.
- State: one resolved post, one accepted answer, mathematical Markdown body, real repository avatar assets for both authors.
- Focused comparison: the complete forum split view was readable in the full-view capture, so no extra crop was needed.

## Findings

- The list preview now replaces inline/display/bare LaTeX structures with `[公式]`; no `\\mathbb`, `\\frac`, or delimiter source remains visible in the left pane.
- List and detail author time both use `createdAt`, eliminating the previous 10-minute/22-minute mismatch.
- Detail title, author, body, answers, and comments use tighter vertical spacing; title-to-author and author-to-body gaps are reduced without crowding the formulas.
- Question and answer author rows show a real avatar, display name, role, and time. Numeric Speedup account names are no longer exposed; the product profile nickname/avatar can sync to the server-backed user record.
- At `1280px` the page had `scrollWidth === innerWidth`, with no horizontal overflow.

## Required fidelity surfaces

- Fonts and typography: existing Syntara type scale and weights are preserved; author labels move inline to reduce height while retaining hierarchy.
- Spacing and layout rhythm: detail top padding is reduced from 32px to 24px at desktop; major section gaps are reduced from 40/32px to 28/24px.
- Colors and visual tokens: existing violet identity and emerald resolved/accepted tokens remain unchanged.
- Image quality and asset fidelity: QA used the repository's AVIF profile avatars; no placeholder graphics or CSS-drawn assets were introduced.
- Copy and content: raw formula source and raw numeric login names are removed from public-facing copy; author roles remain explicit.

## Interaction and runtime evidence

- The production split-view component rendered one selected post and one accepted answer with both author images present.
- Formula body remained KaTeX-rendered while the list preview stayed plain and compact.
- Targeted ESLint, TypeScript, Prettier, and `git diff --check` pass.

## Comparison history

1. Initial — P1: raw LaTeX and numeric login account leaked into the list; list/detail timestamps disagreed. P2: right pane used excessive vertical whitespace.
2. Final — formula preview sanitized, author identity fallback/sync corrected, timestamps unified, and right pane tightened. No remaining P0/P1/P2 findings.

final result: passed

# 课程论坛数学编辑器 Design QA — 2026-08-13

## Evidence

- Source visual truth: `/Users/dongpochen/Desktop/截屏2026-08-13 下午5.51.57.png` (`2850 × 1550` px).
- Production-component harness screenshots: `/private/tmp/forum-editor-symbols-1600x900.png`, `/private/tmp/forum-editor-formulas-1600x900.png`, `/private/tmp/forum-editor-advanced-fixed-1600x900.png`.
- Combined comparison: `/private/tmp/forum-editor-reference-vs-implementation.png`.
- Viewport: `1600 × 900` CSS px; state: local page mounting the exact production `ForumMarkdownEditor` inside the production dialog dimensions.

## Findings

- Dialog measures `1540 × 864px` at this viewport (`96dvh`), leaving 18px above and below; the editor tool panel is `430px` wide and `618px` high.
- `\\notin` renders as the correct KaTeX `∉` glyph and inserts the LaTeX source `$\\notin$`.
- All six common-formula cards show a rendered preview alongside their source.
- Markdown table, 2×2 matrix, 3×3 matrix, piecewise function, equation system, determinant, and aligned derivation are present. An initial P1 row-break escaping issue was found in matrix cards and fixed; the final cards contain six rendered KaTeX structures and no visible raw `\\begin` source.
- The inserted piecewise template renders correctly in the editor Preview mode.
- Browser console returned zero warnings or errors.

## Interaction evidence

- Clicked the `\\notin` symbol, Common Formulas tab, Advanced Structures tab, piecewise template, and Preview tab.
- Confirmed the right panel remains independently scrollable while the main writing area retains full height.

## Comparison history

1. Initial reference — popup and editor were too short; the right panel was narrow and lacked rendered advanced structures.
2. Pass 1 — height, panel width, symbols, and formula previews were correct, but matrix row separators were normalized incorrectly.
3. Final — matrix/cases templates use protected multiline row breaks; cards and inserted-preview output render correctly. No remaining P0/P1/P2 issues.

final result: passed

# Settings Background Adaptive Height — 2026-08-10

## Evidence

- Source visual truth: `browser-comment://Comment-4` at `1470 × 837` CSS pixels.
- Implementation screenshots: `/private/tmp/settings-background-adaptive-top-final-1470x837.png` and `/private/tmp/settings-background-adaptive-height-final-1470x1186.png`.
- State: `/settings?section=background`, light theme.

## Findings

- The original three-column background cards and their original image dimensions are preserved.
- The Settings shell and content card now grow with the complete gallery instead of constraining the gallery to the viewport height.
- Scrolling belongs to the outer page shell; the background component and settings card do not create independent scroll regions.
- Coral Flow remains the configured default, and invalid or missing background IDs now resolve to that same default rather than the first gallery item.

## Interaction and runtime evidence

- All nine background selection buttons remain interactive and preserve selected-state feedback.
- The adaptive card measured `1128px` client height and `1128px` scroll height; its panel measured `1031px` for both values.
- The outer application page is the sole scroll owner for the complete settings surface.
- Browser console check returned zero errors.
- Focused ESLint, TypeScript typecheck, Prettier, and `git diff --check` pass.

final result: passed

# 教师 AI 队列紧凑列表 Design QA — 2026-08-02

## Evidence

- Source visual truth: `browser-comment://Comment-1`（用户在当前任务中标注的 `1470 × 685` 页面截图）。
- Browser-rendered implementation: `/private/tmp/syntara-ai-queue-compact-1470x685.png`。
- Responsive implementation: `/private/tmp/syntara-ai-queue-compact-673x837.png`。
- Implementation URL: `http://localhost:3000/teacher/courses/local-csc108-2026-summer`，AI 队列页签。
- Source and desktop implementation are both evaluated at `1470 × 685` CSS px and `devicePixelRatio = 1`；无需密度归一化。
- Combined comparison input: 当前任务中的用户标注截图与浏览器渲染截图在同一视觉验收轮次中对照；重点区域即完整的四行 AI 队列列表，无需额外裁切。

## Findings

- No actionable P0/P1/P2 differences remain for the requested density change.
- 完成态队列项从源图约 `110px` 降至实测 `52–53px`，达到“约一半高度”的目标。
- 文件标题、三个类型标签、当前阶段、百分比、进度条、完成状态、持久化状态和更新时间仍完整可见；删除的只是重复阶段文案与多余层级。
- `1470px` 桌面宽度和 `673px` 窄屏均无横向溢出。窄屏采用两行布局，队列项为 `86–87px`，避免三段内容纵向堆叠回原高度。

## Required fidelity surfaces

- Fonts and typography: 沿用教师工作台现有字体、字重和状态色；主标题收为 14px，标签与时间使用 10–11px，长课程名继续截断。
- Spacing and layout rhythm: 桌面改为单行三段网格，图标缩为 32px，纵向 padding 为 10px；四行节奏一致，边框和圆角保持不变。
- Colors and visual tokens: 继续使用既有 emerald、indigo、rose、sky 语义状态色，没有引入新色板。
- Image quality and asset fidelity: 本区域没有位图资产；继续使用项目现有图标组件，没有用文本或 CSS 图形替代。
- Copy and content: 保留所有任务、处理阶段、进度、持久化和更新时间信息；移除左侧重复的“思维导图 · 思维导图已完成”等冗余描述。

## Interaction and runtime evidence

- `1470 × 685` 实测四项高度为 `53 / 53 / 53 / 52px`；页面与队列区域均无横向溢出。
- `673 × 837` 实测四项高度为 `87 / 87 / 87 / 86px`；页面无横向溢出。
- 最终浏览器日志为 0 error；focused ESLint、TypeScript typecheck、Prettier 和 `git diff --check` 均通过。

## Comparison history

1. Initial — P2: 每项约 110px，阶段和完成信息重复，右侧状态与时间分层，纵向空间浪费明显。
2. Pass 1 — 桌面项降至约 71px，但仍没有完全达到用户要求的“一半高度”。
3. Final — 标签与标题合并为同一行，状态和时间合并，桌面项稳定在 52–53px；增加窄屏两行布局，无剩余 P0/P1/P2。

## Open Questions

- None.

final result: passed

# 教师课程工作台窄屏 Design QA — 2026-08-02

## Evidence

- Source visual truth: `/var/folders/fy/p355vwwd683668y784t68b2c0000gn/T/codex-clipboard-683bddf6-549a-4c59-9d71-1d0b34ffb2af.png`
- Implementation URL: `http://localhost:3000/teacher/courses/local-csc108-2026-summer`
- Source pixels: `1345 × 1674`（Retina 2x）；implementation viewport: `673 × 837` CSS px。
- State: 笔记本库，2 本笔记本、2 条课程顺序、2 名学生、3 个已移除项目。

## Findings

- 修复了窄屏仍提前进入桌面双栏的问题：课程顺序与笔记本区现在到 `lg` 才横向并排。
- 修复了 2×4 强制等分网格把笔记本卡片压扁、裁切正文与按钮的问题：窄屏卡片采用固定 220px 高度的一列/两列自适应网格，空槽仅在 `xl` 桌面布局显示。
- 标题、操作按钮、页签间距在窄屏下已收紧；页签保留横向滚动能力，不会压缩或截断页面宽度。
- `673px` 宽度实测页面 `scrollWidth` 与 `innerWidth` 均为 `673px`，无横向溢出；两张笔记本卡片均完整为 `220 × 220px`。
- No actionable P0/P1/P2 differences remain for this scoped responsive fix.

## Interaction and runtime evidence

- 在 `673 × 837` 视口实点切换“学生名单 · 2”并返回“笔记本库”，两个页签均正常工作。
- 学生页切换后仍无横向溢出。
- 最终浏览器日志检查为 0 error、0 warning。
- Prettier、focused ESLint 与 TypeScript typecheck 均通过。

## Comparison history

1. Initial — P1: 固定 2×4 网格在窄屏可用高度内压缩卡片，卡片正文和操作按钮被裁切；桌面双栏断点也过早触发。
2. Pass 1 — 改为窄屏一列/两列、220px 自适应行高，并隐藏无意义的空槽；卡片内容恢复完整。
3. Final — 收紧窄屏标题、按钮和页签尺度，实测 673px 无横向溢出、两卡完整、页签交互正常。

## Open Questions

- None.

final result: passed

# 用量统计设计验收

## Evidence

- Source visual truth: `/Users/dongpochen/Desktop/截屏2026-08-01 下午7.35.26.png`
- Browser-rendered implementation, overview: `/private/tmp/syntara-usage-top.png`
- Browser-rendered implementation, chart and recent-usage table: `/private/tmp/syntara-usage-table.png`
- Combined comparison input: `/private/tmp/syntara-usage-comparison.png`
- Implementation URL: `http://localhost:3000/teacher/usage`
- Browser viewport: 1230 x 685 CSS px in the Codex in-app browser.
- Source pixels: 2274 x 1588. Implementation pixels: 1230 x 685 per capture. The comparison normalizes both columns to 900 px wide: source 900 x 628; each implementation capture 900 x 501. This removes density and frame-width differences while preserving component proportions.
- State: authenticated teacher; two real local usage events; chart grouped by course; recent-event list populated.

## Full-view comparison evidence

The combined input shows the source and implementation together. The implementation preserves the source hierarchy and visual language: a large bordered white usage surface, title and period copy, upper-right grouping control, cumulative green area chart, horizontal grid lines, rotated dates, legend, dashed current-day marker, export action, and a bordered usage table. The existing teacher shell and four summary cards are intentional product-context additions.

## Focused-region comparison evidence

The second implementation capture focuses on the lower chart boundary, legend, export control, table header, and rows. It confirms aligned numeric columns, readable secondary metadata, restrained dividers, consistent rounded surfaces, and no clipping inside the horizontal table viewport. The first implementation capture separately verifies the app header, summary grid, chart title, selector, axis treatment, and current-day marker.

## Primary interactions tested

- Loaded `/teacher/usage` with persisted teacher authentication.
- Switched chart grouping from model to course and verified the selected state and chart redraw.
- Verified the recent-usage table renders indexed records and that the export button is enabled only when records exist.
- Verified the chart tooltip, legend, axes, and current-day marker render from the daily aggregate data.

## Console errors checked

After the chart-container fix, switching from model to course produced no new browser console errors. TypeScript, focused ESLint, Prettier, and `git diff --check` also pass.

## Findings

- No actionable P0, P1, or P2 fidelity, usability, responsiveness, accessibility, icon, asset, or content findings remain.
- Residual test gap: the local teacher currently has two usage events, so the ten-row visual density was verified structurally and through the indexed query limit rather than with ten populated rows.

## Open Questions

- None. Localization, the teacher shell, and the summary cards are intentional differences from the reference rather than fidelity defects.

## Implementation Checklist

- [x] Match the reference chart/table hierarchy within the existing teacher design system.
- [x] Keep the recent-event query limited to ten indexed rows.
- [x] Read totals and chart data from incremental aggregates instead of summing all raw events in the UI.
- [x] Verify model/course grouping and chart redraw in the in-app browser.

## Comparison history

- Initial P1 behavior finding: changing the chart grouping conditionally removed the ECharts host node while the library was disposing its canvas, causing a React `removeChild` exception and a full-page crash.
- Fix made: keep the chart host node mounted across loading and empty states, update its opacity, and render loading/empty overlays above the stable host.
- Post-fix evidence: `/private/tmp/syntara-usage-top.png` and `/private/tmp/syntara-usage-table.png`; the grouping control was switched to course and browser logs since the interaction timestamp contained no errors.

## Follow-up Polish

- None required for this scope.

final result: passed

# 课程聊天多附件输入框 Design QA — 2026-08-04

## Evidence

- Source visual truth: `/Users/dongpochen/Desktop/截屏2026-08-03 下午10.16.05.png`。
- Production URL: `https://www.chatai.ca/learn?courseId=cmsd1ytyh0001l504dlqghfwo&from=teacher`。
- Production DOM evidence: authenticated MAT 102 teacher-chat page exposes a multi-select transient attachment input for image, PDF, text, Markdown, CSV, JSON, and XML, plus a separate multi-select course-source input.
- Static verification: focused ESLint, TypeScript typecheck, Prettier, `git diff --check`, and a full production build passed.

## Implemented fidelity surfaces

- Composer keeps the existing Syntara visual tokens while matching the source hierarchy: horizontally scrollable attachment cards above the text row, compact file icon/name/type presentation, left-side add control, model selector, and circular send action.
- Two PDF cards fit side by side on desktop; additional files continue in the horizontal rail instead of increasing the composer height.
- File removal is available per card, and long names truncate without changing card height.
- Teacher upload actions are separated into “添加到本次聊天” and “上传为课程资料”, so ephemeral files cannot be confused with persisted course content.

## Data and interaction contract

- The browser stores transient attachment bytes in IndexedDB. Remote conversation persistence keeps attachment metadata only.
- PDF files are staged through OpenAI Files only for the active request, deleted after completion, and protected by a one-hour API-side expiration fallback.
- Text-like files are decoded in the browser and bounded before prompt injection; images continue through the existing vision path.
- Up to six attachments can be composed in one turn. Current per-file limits are PDF 4 MB, text-like 1 MB, and image 8 MB.

## Remaining visual verification

- The Chrome control extension repeatedly timed out and reset while opening the native file chooser. Because of that external blocker, the production DOM and deployment were verified, but a final production screenshot containing two selected PDF cards and an actual model reply could not be captured in this run.
- No visual-pass claim is made for that unexecuted browser state. It should be rechecked manually or after browser control recovers.

final result: implementation and deployment passed; production file-selection screenshot pending

# Web Personal Center Redesign Design QA — 2026-08-10

## Evidence

- Source visual truth: `/Users/dongpochen/Downloads/ChatGPT Image 2026年8月10日 01_09_03.png`.
- Implementation screenshot: `/private/tmp/profile-implementation-final-1600.png`.
- Full-view comparison evidence: `/private/tmp/profile-comparison-final.png`.
- Viewport: `1600 × 1000` CSS pixels, device scale factor 1.
- State: web student home preview → Personal Center → light theme.

## Findings

- The 270px sidebar, lavender canvas, 805px desktop content card, 642px identity panel, two-column form, five-plus-six avatar composition, and bottom save action align with the supplied visual hierarchy.
- Teacher and student home dashboards share the same profile component; the account label adapts to the authenticated role.
- Remaining visible content differences are local account data (name, email, usage counts, and role), not layout defects.
- No actionable P0/P1/P2 differences remain.

## Interaction and runtime evidence

- Biography edits update the character count and enable Save.
- School participates in dirty-state detection and persistence.
- Avatar selection updates the selected state; More switches to the next avatar page.
- Unsaved QA edits were cleared by reload.
- Final browser console check returned zero errors.
- Focused ESLint, TypeScript typecheck, Prettier, and `git diff --check` pass.

## Comparison history

1. Pass 1 — P2: sidebar was too narrow, the main card was too short, the identity panel stretched too far, and avatar rows did not match the source rhythm.
2. Final — aligned desktop proportions, constrained the identity panel, matched the reference form inset and avatar rows, removed redundant pager controls, and anchored Save to the card bottom.

final result: passed

# Personal Center and Settings Information Architecture — 2026-08-10

## Evidence

- Source visual truth: `/Users/dongpochen/Downloads/ChatGPT Image 2026年8月10日 01_09_03.png`.
- Personal Center screenshot: `/private/tmp/profile-unified-final-1600.png`.
- Settings screenshot: `/private/tmp/settings-unified-final-1600.png`.
- Full-view comparison evidence: `/private/tmp/profile-settings-unified-comparison.png`.
- Viewport: `1600 × 1000` CSS pixels, device scale factor 1.
- State: student web home preview → Settings and Personal Center → light theme.
- Focused comparison was not required because sidebar labels, headers, cards, and primary controls remain legible in the native-size full-view evidence.

## Findings

- Personal Center now contains only identity and profile data: avatar, display name, biography, school, role, and learning totals.
- Model, image, background, Live2D, and speech controls now live under Settings.
- Settings and Personal Center share the same 270px navigation shell, lavender canvas, white content card, spacing, radius, icon treatment, and selected-state styling.
- The Settings App is present in both student and teacher home system-app collections; the icon-order storage version was advanced so existing users receive the new App in the visible default order.
- No actionable P0/P1/P2 differences remain.

## Interaction and runtime evidence

- Student home exposes an enabled `设置；可拖动排序` App.
- Opening Settings renders the real language-model controls rather than the previous summary placeholder.
- Learning Background and Live2D sections were opened successfully, then Return Home restored the home screen.
- Personal Center exposes a single profile navigation item plus explicit Open Settings, Return Home, and Sign Out actions.
- Browser console check returned zero errors.
- Focused ESLint, TypeScript typecheck, Prettier, and `git diff --check` pass.

## Comparison history

1. Initial — P1: preference destinations were mixed into Personal Center, while the student home omitted the Settings App and the Settings surface used a separate visual language.
2. Final — separated profile identity from application preferences, added Settings to both home variants, rendered the real settings panels, and reused the Personal Center shell and tokens.

final result: passed

# Settings Navigation and Static Companion Posters — 2026-08-10

## Evidence

- Source visual truth: `browser-comment://Comment-1`, `browser-comment://Comment-2`, and `browser-comment://Comment-3` at `1470 × 837` CSS pixels.
- Implementation screenshot: `/private/tmp/settings-companion-posters-compact-final-1470x837.png`.
- Viewport: `1470 × 837` CSS pixels, device scale factor 1.
- State: `/settings?section=live2d`, light theme, Haru selected.
- Full-view comparison evidence: the two labeled browser-comment screenshots in the current task and the final native-size implementation screenshot.
- Focused comparison was not required because the complete header region, navigation, role cards, and poster assets are legible in the full-view evidence.

## Findings

- The top Settings header selected in both browser comments is removed; the active settings card now begins directly below the page inset.
- System Settings, File Parsing, and Web Search are absent from the settings navigation and cannot be selected through the section query allowlist.
- The section is named Companion Role in Chinese, matching its learning-companion purpose rather than a classroom-presenter label.
- Five local `1254 × 1254` poster assets are arranged in one compact desktop row with smaller card spacing and two-line descriptions.
- The settings content no longer creates an internal scrolling region; the page owns vertical overflow when it is needed.
- The character selector creates zero Live2D canvases; Live2D is only instantiated later in the actual companion or classroom surface.
- No actionable P0/P1/P2 differences remain.

## Interaction and runtime evidence

- Navigation counts for System Settings, File Parsing, and Web Search are all zero.
- Header selector `header.learn-dock-profile-toolbar` count is zero.
- Five poster images loaded successfully in a five-column desktop grid and the selected-state card remains functional.
- The panel computed without its former `ipados-settings-content` overflow behavior.
- Browser console check returned zero errors.
- Focused ESLint, TypeScript typecheck, Prettier, and `git diff --check` pass.

## Comparison history

1. Initial — P1: three unwanted settings remained visible; the top header duplicated the active-card heading; several poster URLs were broken; hover/selection instantiated Live2D previews.
2. Final — removed the three sections and top header, renamed the section to Companion Role in Chinese, switched all five models to existing local poster assets, removed the preview runtime path and internal scroll container, and compacted the desktop selector into one row.

final result: passed

## 2026-08-27 Course-space header and mock parity QA


**Source visual truth**

- Browser Comment 1 and Browser Comment 2 attached to the course chat at `https://dev.notebookagent.space/learn?courseId=cmt3xh3cy000ljm04bm6b2qhz` (task attachment; no local filesystem path).
- Source capture: 1470 × 837 px desktop viewport. The annotations require removing the in-content chat/forum switcher and placing one shared course header above the full page shell.

**Implementation evidence**

- Student course chat: `/private/tmp/syntara-student-course-header-final.png`
- Teacher course workspace: `/private/tmp/syntara-teacher-course-header-final.png`
- Implementation captures: 1280 × 720 px, CSS viewport 1280 × 720, device density 1.
- State: local no-login mock, CSC148, light theme. Student and teacher roles were checked independently.
- Primary interactions checked: course navigation presence, active item, role-specific item visibility, problem-bank visibility, forum count, and absence of the old in-content course switcher.
- Console errors checked: none on the student chat, teacher course workspace, student problem bank, or student course forum.

**Full-view comparison evidence**

- The shared course header is now above the entire course workspace rather than inside the chat column.
- The student chat, teacher workspace, problem bank, and course forum use the same header component and 48 px desktop height.
- The student header contains chat, problem bank, and forum only. The teacher header additionally contains resources and student management.
- The source and implementation captures use different desktop viewport widths, so exact horizontal pixel offsets were not compared. The responsive composition and region order were compared instead.

**Focused region comparison evidence**

- Header region: course identity remains on the left, navigation remains on the right, and the old second navigation row is absent.
- Role region: student mock no longer inherits teacher-only navigation; teacher-only controls remain available in the teacher course workspace.
- Typography, spacing, colors, icons, image quality, and copy were checked against the existing Syntara course-space language. Existing course avatars and Lucide icons are reused; no placeholder or synthetic assets were introduced.

**Findings**

- No actionable P0, P1, or P2 mismatch remains.
- P3: course metadata is intentionally hidden at narrower desktop widths before the navigation wraps; the course title remains visible and the behavior avoids increasing header height.

**Comparison history**

- Pass 1 found a P1 role mismatch: the student mock was treated as a teacher and exposed Resources and Student Management. The preview-role rule was corrected so UI preview defaults to student unless `from=teacher` is explicit.
- Pass 1 also found a P2 density issue: the shared header occupied about 60–70 px. Header padding, avatar, navigation controls, radius, and typography were tightened.
- Pass 2 evidence shows a 48 px header on all four course surfaces, correct role-specific navigation, and no browser console errors.

**Implementation checklist**

- [x] Shared header above the complete course shell.
- [x] Old in-chat course navigation removed.
- [x] Teacher and student pages use the same component.
- [x] Teacher-only controls remain permission-gated.
- [x] Superseded on 2026-08-31: the problem-bank button is now always visible, including empty courses.
- [x] Desktop overflow and console errors checked.

final result: passed

Latest QA result: the 2026-08-31 problem-bank empty-state and header pass above supersedes the older zero-question visibility rule.

final result: passed

## Forum header action density — 2026-09-02

- source visual truth path: `/Users/dongpochen/Desktop/截屏2026-09-02 下午7.52.30.png`
- implementation screenshot path: `/tmp/forum-header-buttons-after.png`
- focused comparison evidence: `/tmp/forum-header-buttons-comparison.png`
- viewport: `1280 × 720` CSS px at device scale factor 1; source `2762 × 202` px normalized from Retina 2x to `1381 × 101`
- state: teacher course forum mock, light theme, header actions visible

### Findings

- No actionable P0/P1/P2 mismatch remains for the requested button-size change.
- Typography: action labels now match the navigation's 11px semibold UI scale.
- Spacing and layout rhythm: Refresh is 58 × 28px, Publish is 80 × 28px, and the active forum navigation item is 98 × 28px. All use 8px radii and 8px horizontal padding.
- Colors and visual tokens: outline Refresh and emerald Publish treatments are preserved.
- Image quality and asset fidelity: no raster assets changed; existing Lucide UI icons remain sharp at 14px.
- Copy and content: `刷新` and `发布问题` are unchanged.

### Interaction and runtime evidence

- Refresh completed and remained available.
- Publish opened the `发布问题` dialog.
- No visible Next.js runtime error overlay was present; the local route returned HTTP 200.
- Existing local Turbopack Prisma CommonJS warnings are unrelated to this UI change.

### Comparison history

1. P2: Refresh and Publish were 32px high with larger button typography, visibly larger than the 28px course navigation items.
2. Fix: set both controls to 28px height, 11px semibold text, 8px radius/padding, and 14px icons.
3. Final: both controls measure 28px high and align with the active navigation item's 28px height.

### Implementation Checklist

- [x] Match action height to course navigation.
- [x] Match action typography and icon scale.
- [x] Preserve Refresh and Publish interactions.
- [x] Verify the rendered header visually.

### Follow-up Polish

- None required for this scoped change.

final result: passed


## 2026-10-30 — Question bank compact filters

Scope: the approved desktop one-line toolbar and phone single-column layout; retain platform navigation, gem assets, fonts and grading/practice semantics.

- Desktop source: `/Users/dongbochen/.codex/generated_images/01a18b7a-e996-7491-9eed-ebe9388350a4/exec-431702b5-b0fd-455b-b0e5-4b93d64a8031.png` (1584 × 993).
- Phone source: `/Users/dongbochen/.codex/generated_images/01a18b7a-e996-7491-9eed-ebe9388350a4/exec-0629c40c-e559-4eee-bb6b-9bae190742e7.png` (853 × 1844, normalized to 390 × 844).
- Local implementation: `http://127.0.0.1:1463/filter-practice-preview.html?layout=1`, development-only isolated fixtures: nine chapters, 13 questions, nine series. Counts and chapter order intentionally reflect fixtures, not the mock's illustrative data.
- Evidence: `artifacts/qa/question-bank-toolbar/desktop.png`, `desktop-menu.png`, `mobile-390.png`, `mobile-sheet.png`.
- Combined comparisons inspected: `artifacts/qa/question-bank-toolbar/desktop-comparison.png` and `mobile-comparison.png`. Desktop compares equally sized 1216 × 720 content regions (mock x=336 and local x=20); phone compares normalized 390 × 844 frames. Standalone fixture header differs from the unchanged production navigation shell; excluded from scoped fidelity claims.

### Findings and accepted implementation choices

- No remaining actionable P0/P1/P2 issue in the scoped filter and responsive layout.
- Fonts: retain the existing platform font stack and chapter typography; toolbar text 14px, phone search 16px to avoid iOS input zoom. Smaller existing chapter typography than the generated mock is retained intentionally.
- Layout: toolbar measures exactly 44px high at 320, 390 and 1440px browser widths; 320px document width equals viewport width. Three desktop chapter columns, two intermediate columns, one phone column. Desktop filter controls become a combined button when the actual bank container is under 800px. Existing application compact navigation remains authoritative at window widths up to 1099px.
- Colors/tokens: reuse marble color tokens, original raster jewels, and existing glass menu portal. Blue selection, count column and check mark have dedicated spacing; the other platform menus retain their existing styling.
- Assets: original platform marble assets and Lucide controls, no rasterized UI or replacement gem artwork. Copy: series, difficulty and type labels come from existing data helpers; no invented course/question data in production.
- Menu QA found and fixed: cap dropdown height at 380px, reserve check-mark width, focus the selected item, maintain 44px option hit areas despite shared stylesheet order.
- Phone QA found and fixed: restore focus to the trigger after dismiss/apply; keep chapter practice buttons at least 44px high. Native modal handles focus trapping and Escape, back-dismiss integrates with the platform stack.
- Tested interactions: desktop series + difficulty intersection, result counts and cross-chapter next-question order; mobile draft edits, cancel without applying, reset, zero-result apply and clear; nine-series search and selection; keyboard End and Escape; viewport switch from desktop to phone with filters retained.
- Native production build and full Next build passed, including all six Python judging bundle checks. `pnpm verify:local` passed format/lint and root/native/Vite type checks after `next typegen` initialized Next image declarations. Three practice-scope regression tests passed.
- An additional unrelated legacy `verify-problem-bank-presentation.mjs` invocation cannot load its CSS import under Node 22. Its script and imported root problem-bank components/CSS are unchanged by this task; this is not counted as a passed check.
- Limits: browser checks use disposable local IndexedDB data and do not submit student answers. Physical iPhone keyboard/safe-area behavior and packaged native releases are not verified by these browser screenshots.

final result: passed


### Live-phone integration follow-up

Real staging verification at 390 × 844 revealed that the separate phone bank entry in `App.tsx` supplied no upload callback. The toolbar now accepts the existing upload navigation action as a fallback to file selection; the phone entry opens that course's materials upload flow. Desktop file picking is unchanged. The local `upload=route` fixture verifies the fallback trigger, and full format/lint/root/native/Vite type checks plus six relevant regressions pass after the fix. Live follow-up screenshots and deployment details are recorded in the release receipt.

## Empty course chat layout — local iteration, 2026-10-31

Scope: emulate the supplied new-chat reference in the right-hand empty course chat only. Preserve Syntara navigation, course scope, suggestions, and populated-chat behavior. Follow-up user instruction moves the content group slightly lower than the initial layout.

Reference: `/Users/dongbochen/Desktop/截屏2026-10-31 下午11.26.47.png` (3024 × 1656, normalized to 1512 × 828).
Rendered evidence: `/tmp/syntara-empty-chat-lowered.png` (1456 × 853, desktop empty CSC108 chat).
Comparison: `/tmp/syntara-empty-chat-comparison.png` combines normalized main-content regions in one image. Compare composition rather than unrelated sidebar widths or product copy.

Initial finding: title, composer, and suggestions sat too high. Fixed the vertical spacer proportions twice, including the user's request to lower the final group. Post-fix comparison shows centered heading above a rounded single-row composer, suggestions below aligned with the input, ample whitespace, no clipped controls. Existing four Syntara suggestions and marble icons intentionally remain. No new image assets required.

Interaction: clicking a suggestion fills the composer; clearing the draft restores the empty state. Existing conversation rendering is outside the new empty-state selector. Browser error log was empty. Format/lint and native TypeScript passed. Desktop-only media rules preserve the compact layout. Platform AI is unavailable in this local preview, so a real AI send/response was not exercised.

No actionable P0/P1/P2 findings within the requested layout scope. Local only; no deployment.

final result: passed

# Syntara 课程聊天 · 右侧资料预览

## 对照范围

- 参考图来自用户提供的 `/Users/dongbochen/Desktop/截屏2026-12-12 上午3.35.04.png`、`/Users/dongbochen/Desktop/截屏2026-12-12 上午3.35.32.png` 和 `/Users/dongbochen/Desktop/截屏2026-12-12 上午3.35.42.png`。分别对照右上角资料卡、Markdown 分栏和两个文件标签下的 PDF 阅读。
- 实现截图位置为本次会话内置浏览器的「对照三张截图复查浮卡、文件标签和表格层次」及「确认 PDF 白纸边距和 1100 像素下的分屏按钮」结果。浏览器返回会话内图像，未另存含聊天信息的本地截图。可在 [只读预览](http://127.0.0.1:1422/test/app) 的课程聊天中点击右上角资料预览复查。
- 源图尺寸依次为 3024 × 1936、3024 × 1914、3024 × 1920 物理像素。按 2 倍屏折算，扣除顶部黑边后，对齐到 1512 × 949 CSS 像素的浅色应用区。浏览器复查使用 1512 × 949、像素比 1，整图为 1512 × 949 像素。另对照 332 × 480 卡片区域和 632 × 948 文件区域。窄屏覆盖 1100 × 765、390 × 844 和默认 1222 × 854 窗口。
- 只对照右侧。左边的应用导航、课程聊天和测试服只读提示沿用 Syntara。文件内容取自真实课程笔记与本地制作的教学样例，未使用截图中的私人文档。

## 检查结果

| 检查项 | 参考与复测 |
| --- | --- |
| 布局 | 参考图右栏约 631 像素，复测约 629 像素。上方 46 像素标签栏、50 像素操作栏，灰底选中项和圆形收起按钮均在同一行。窄窗口单栏阅读。 |
| 文字 | 系统字体配合中文系统字体回退，工具栏 13 像素、正文 14.5 像素，标题加粗。长名称截断，完整名称可从标题或资料列表读取。 |
| 色彩与层次 | 卡片宽约 300 像素，白色底、细灰线和柔和投影。工具按钮浅色描边。PDF 纸张白色，页面间距 16 像素，浅灰阅读区。 |
| 图标与图像 | 使用应用现有线性图标与红色 PDF 文件图标。PDF.js 直接渲染本地文件，正文有可选文字层。核对两页内容、公式与代码。 |
| 文案与行为 | 保留课程专属功能。文件操作使用查看源代码、缩放、下载、复制和打开笔记阅读器。未加入截图中的代码变更、外部编辑器和修改请求。 |

## 迭代与回归

- P1 · 面板意外消失。内嵌窗口临时缩到 1 像素触发了手机布局，首次打开 PDF 还会触发开发服务器优化依赖后重载。过滤临时极小窗口并预先优化 PDF.js 后，重新打开、切换标签和展开再恢复都能保留文档。
- P1 · PDF 纸张空白。可见性判断改用文档自己的滚动容器，在页面进入时立即测宽。复查两页均有画布和文本，默认宽约 540 像素，125% 时约 675 像素。
- P2 · 1100 像素下学习标签相互挤压。收紧窄分屏顶栏后，聊天、笔记、进度、记忆和两个右侧按钮均完整显示。
- P2 · Markdown 表格有多层深色描边。移除外框，复测只保留行间细线。
- 搜索课程笔记、切到第二节、查看源码与预览、关闭一个标签、收起再打开、移动端返回都已检查。最后复测未发现新的控制台错误。预览网关按设计拒绝同步写入。
- 未覆盖实际发送附件、复制到系统剪贴板、下载到磁盘、跨设备同步和原生客户端。旧消息没有保存原件时不能从历史文件名还原内容。

## 复查清单

- [x] 聊天与文档并排，工具栏不遮挡正文
- [x] PDF 多页、缩放与标签来回切换
- [x] 课程笔记章节、Markdown 源码和窄屏布局

final result: passed

## Syntara Word 功能区 · 2026-12-12

- 用户提供的 12.36.43、12.36.50 截图展示原有工具栏，分别约 1213 和 628 CSS 像素宽。12.39.29、12.39.35、12.39.40 和 12.40.03 的 Word 截图用来参考浅灰标签区、蓝色下划线、白色分组工具条和带说明的插入按钮。按用户要求只保留必要功能。
- 本轮目标是让开始、插入、布局、视图在分屏和展开时都可达。半屏保留字号、字形和列表，段落对齐可在布局中使用。检查重点还包括选中状态、弹窗焦点、文字和图标可读性及窄屏换行。
- 浏览器保存的站点权限拒绝访问本地预览。未获取新版界面截图，不能对上述项目做视觉判定，也未验证真实鼠标选区、连续插入或键盘交互。
- 独立文件验证中，离线 SDK 在示例 DOCX 插入四个 Office Math 公式、三张图表和一张表格，保存后重新打开。另用 LibreOffice 离线渲染含对数公式和折线图的示例。给临时渲染进程指定本机中文字体后，中文、公式和图表都能显示。图表为 PNG，数据只在插入前可编辑。
- 12.58.56、12.59.29、12.59.35 的 Word 参考图用于精简字体颜色和高亮色板。组件静态渲染检查确认两个按钮各有独立的应用和选色入口。离线 SDK 写入、重开再保存后，14 种字体颜色、10 种高亮和两个重置值均能在 DOCX 中找到。浏览器权限未变，色板位置、选区保持和实际点按仍待视觉复查。
- 13.14.51 至 13.16.07 的 11 张参考图用于公式选项卡、符号区和结构模板。离线检查覆盖 11 类结构和 48 个符号，123 个条目均可生成公式、写入 DOCX、重开并再次保存。用 LibreOffice 渲染后发现并修正了交集与并集的上下限、行列式的竖线，再次渲染确认这几项正确显示。尚未在浏览器中验证光标定位、模板填空、分屏排版和 LaTeX 模式切换。
- 13.59.17 的反馈截图显示默认分组框、符号单行、矩阵换行以及可视化输入不可用。现由 Word 主样式引入公式样式，按文档宽度调整快捷符号栏。离线检查了构建产物中 375 至 1500 像素的 12 个宽度对应的列数，在模拟 DOM 中验证公式分类、分式填空、输入模式切换与可视化加载失败时的根式模板。尚未对实际页面做像素或选区定位复查。
- 1512 × 854 的反馈图中仍有旧版 fieldset。公式栏现与开始、插入等选项卡共用 wr-strip 样式，模板与颜色面板共用外框。已检查构建产物中 13 种宽度的网格规则及离线组件交互。为保留原页面的未保存内容，新开了独立的本地只读预览。尚未在浏览器中检查新版。
- 针对 1222 × 854 的公式反馈，离线模拟了单击所在行和公式子元素，在同段相邻公式中分别编辑、取消、保存并重开。示例文档原有分式和 123 个模板及符号均可重新读取。已检查 75% 和 110% 缩放时的输入字号计算，实际页面的点击位置及字形大小仍待浏览器复查。
- 公式工具栏现沿用进入编辑前的功能区高度。离线组件检查确认原选项卡保留，退出编辑后恢复操作。构建样式检查覆盖 320 至 1500 像素的 38 组宽高组合，检查了行数、按钮高度和分类文字所需宽度。未在浏览器实测切换前后的正文坐标。
- 公式悬停时只显示半透明浅灰底。点击进入编辑后显示蓝框、左侧手柄和右侧菜单。离线组件测试已检查这两种状态、滚动清除悬停、F2、全选、LaTeX、取消、保存后重开及正文光标的隐藏和恢复。
- 针对 `A ∧ B` 末尾的 B 被截断，编辑框保留悬停框的左上角和最小宽度，按编辑器内容向右扩展。离线 Flex 模型结合 MathLive 的间距和 KaTeX 字宽，在 75%、100%、110%、150%、200% 缩放下均为末尾字形和光标保留了至少 4 像素的余量。仍需实际页面点验。
- 针对「时间复杂度」下分式进入编辑后只剩灰块的问题，移除了内层对画布高度计算的继承。离线 Flex 布局复现了距顶 320 像素、外框 27 × 40 像素时内容高度归零的问题，修复后模型中的内容高度为 24 像素，15 组位置和尺寸通过。用示例 DOCX 和模拟 DOM 检查了 MathLive 生成的分子、分母和指数。实际页面尚未复查。
- 对比 16.19.51 和 16.19.55 两张截图，分数线宽度相近，进入编辑后分子与分母间距变小。针对单个分式，按正文数学字符的位置调整编辑间距。离线测试覆盖 75%、100%、110% 缩放，确认示例分式的编辑样式匹配、LaTeX 切换和 DOCX 修改后重开。模拟的正文位置不能代替真实页面的像素对比。
- 公式输入光标改为与正文相同的 1 像素直线和闪烁周期。离线组件测试模拟点击位置与字符的映射，检查首次定位、继续移动、选中后重入，以及正文光标的隐藏与恢复。浏览器站点权限阻止了实机点验，仍需确认实际命中位置和视觉效果。
- 点击已有公式后，编辑框保持透明，直到首次修改才显示 MathLive 字形。离线组件测试对照了 `A ∧ B` 和分式的原始节点、内容和编辑层样式，检查了光标定位、撤销后恢复原式、退出不写入及保存后重新打开。测试使用模拟尺寸，尚未在浏览器对比点击前后的实际像素。
- 对照 17.29.23 截图，正文光标在公式前后按 MathML 显示区域垂直居中。离线测试覆盖 75%、100%、110%、200% 缩放和普通正文位置，模拟 DOM 验证移出公式、光标替换与卸载后偏移清除。未能在本地浏览器确认实际字形与光标的像素位置。
- 资料预览全屏时隐藏全局导航和课程列表，预览跨越工作台两列。离线测试使用实际聊天外壳与预览组件、模拟文档输入框，核对展开、恢复分屏、Esc、收起预览、侧栏原有折叠状态及未保存文本。已检查构建样式。浏览器权限受限，尚未在实际窗口确认全屏边界和 Word 编辑器缩放。
- 对照 17.42.28 的截图，段落标记默认显示为浅蓝色回车箭头，表格内和行末使用带折角的箭头。离线验证了两种图形和三档尺寸、模拟 3 行 8 列表格的选择器、视图开关及偏好恢复。SDK 离线保存的示例 DOCX 正文不含标记字符。浏览器权限受限，尚未在真实文档中核对箭头位置和导出效果。
- 公式工具栏新增整条公式的字体和字号。离线组件测试覆盖新建、修改、取消、相邻公式隔离、切换 LaTeX 和再编辑，使用示例 DOCX 验证了分式、上下标、根式、积分、求和和矩阵的格式保存与重开。浏览器权限受限，仍需在真实页面核对系统字体回退、半屏工具栏及大字号行距。
- 按 17.51.56、17.56.58、17.57.05 截图加入「开始」快速样式和可常驻的样式窗格。宽屏提供四个预览，半屏由「样式」展开。离线测试用模拟选区、真实 UI 控制器和 DOCX 示例验证样式切换、清除格式、导入同名样式优先、保存和重开。七项样式均写入对应的段落引用和快速样式标记。浏览器站点权限受限，未目测实际尺寸和排版。
- 后续需在允许访问的本地预览中复查上述两种宽度、手机宽度以及公式和图表的插入流程。

final result: blocked

## 课程工作空间 · Finder 布局

参考用户提供的 2026-12-12 下午 7.03.21 截图。目标是让课程目录和已打开的文件共用右侧栏，鼠标单击选中、双击打开，触屏轻点打开，切换时保留未保存文档。图标采用蓝色文件夹和按类别区分的文件图标。缩略图没有读取文档正文。顶部保留后退、前进、图标与列表切换、更多和搜索，底部显示课程与当前位置。

离线模拟检查了鼠标单击和双击、触屏轻点、键盘激活产生的点击、课堂记录展开和收起、四个目录、路径返回和前进历史、搜索、视图切换、更多菜单关闭、课堂记录和带未保存草稿的文档标签。测试使用模拟数据和文档编辑器，未访问用户课程或线上数据。

站点权限阻止了本地应用截图，无法与参考图并排核对。仍需在全屏和右侧分屏里确认标签截断、工具栏间距、窄屏搜索换行及底部路径的实际呈现。

final result: blocked
