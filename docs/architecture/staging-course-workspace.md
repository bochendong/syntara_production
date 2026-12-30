# 测试服课程工作区维护指南

## 找到运行中的代码

先按[分支与测试服状态](../branch-state.md)核实部署提交。测试服的 `middleware.ts` 将
`/test/app` 重写到 `/native-web/index.html`。构建脚本 `scripts/deploy/build-native-web.mjs`
使用 Vite 从 `apps/native` 生成该入口。修改课程界面时，从 `apps/native/src/App.tsx`
进入 `ChatDesk` 与 `CourseWorkspace`。网站首页、商店和管理页仍有各自的 Next.js 路由。

本次以 `4bd8e22b` 为起点。该版本最近 100 个非合并提交中，20 个修改了
`CourseWorkspace.tsx`，19 个修改了 `WordEditor.tsx`，15 个修改了 `CourseFiles.tsx`。
先拆课程工作区可以减少普通聊天、课程工具、日历和资料导入同时修改一个文件的情况。

## 修改位置

下表路径相对 `apps/native/src`。表中的 `course-workspace/` 位于 `components/` 下。

| 修改内容 | 主要文件 | 应保持的行为 |
| --- | --- | --- |
| 课程选择、分栏、文档标签 | `App.tsx`、`components/ChatDesk.tsx`、`components/CourseWorkspace.tsx` | 切课后，旧请求不能清空新聊天。提问时保留右侧练习。 |
| 普通聊天和课程聊天的侧栏 | `components/PhoneChatDrawer.tsx`、`components/ConversationList.tsx` | 两个入口直接使用共享抽屉。列表先显示本地会话，再请求下一页。 |
| 手机导航、抽屉和手势 | `course-workspace/useCourseNavigation.ts` | 保留返回聊天的路径和要定位的记忆条目。 |
| 文档标签与同步 | `course-workspace/useCourseDocuments.ts` | 按账号和课程区分权限和同步状态。 |
| 消息流、题目卡和资料引用 | `course-workspace/CourseMessageStream.tsx`、`CourseChatMessage.tsx`、`open-course-evidence.ts` | 引用序号和发送给模型的证据顺序一致。 |
| 课程工具、学习进度、浮动卡片 | `course-workspace/CourseToolsPanel.tsx`、`CourseLearningProgressPanel.tsx`、`LearningFloatCard.tsx` | 桌面和移动面板共用参数，分别处理折叠和关闭。 |
| 日历类别、日期、旧数据、去重 | `lib/course-schedule.ts`、`domain/learning-experiences.ts` | 普通课程与研究课程共用六个存储值。全天事件保留本地日期。 |
| 日程编辑和复习计划 | `course-workspace/CourseCalendarDialogs.tsx`、`useCourseCalendar.ts`、`data/calendar-sync.ts` | 编辑、删除和导入通过现有同步队列写入。日历提案按课程区分 ID。 |
| 资料导入 | `course-workspace/useCourseImports.ts` | 工具面板直接导入本机。资料页按课程来源决定是否写入账号。纯文本课纲可离线解析。 |
| 学习进度 | `course-workspace/useCourseProgress.ts`、`lib/notebook-translations.ts`、`data/progress-sync.ts` | 同一讲义的双语版本共用进度，过期保存回调不能覆盖最新操作。 |
| AI 能力与偏好 | `course-workspace/usePlatformAiAccess.ts`、`data/ai-client.ts`、`lib/use-response-strength.ts` | 网页每轮检查只发一次能力请求。登录状态变化后重新获取，桌面端另查设备配置。 |
| AI 提议的写入 | `ai/learning-proposals.ts`、`course-workspace/useCourseLearningActions.ts` | 先校验访问模式、确认状态和当前工作区。提案函数只计算改动。学习记忆仅在当前会话内合并。 |

`course-workspace/useCoursePractice.ts` 处理题库、搜索和复习计划的入口。

## 聊天与 Word 的边界

课程聊天和普通聊天共用侧栏、附件准备和互动组件。普通聊天走 `GeneralChatClient`，
课程聊天还需读取课程资料、检查权限、生成学习提案。两者各自维护保存与重试规则。

| 处理步骤 | 组件目录下的文件 | 维护要点 |
| --- | --- | --- |
| 课程会话选择和消息读取 | `course-workspace/useCourseConversation.ts` | 同步更新会话引用，每次选择都有独立标识。先显示本地消息，再合并远端刷新。异步删除检查返回后重新核实选中项。 |
| 可见时同步课程与会话列表 | `course-workspace/useCourseRefresh.ts` | 题目、会话、笔记分别刷新。翻页和搜索完成时检查课程与可见状态。 |
| 更早的消息与滚动 | `course-workspace/useMessageWindow.ts`、`conversation-messages.ts` | 先扩大本地窗口，再按游标请求。按 ID 去重，保留流式消息和滚动位置。 |
| 课程发送与持久化 | `course-workspace/useCourseChatSend.ts` | 防止重复提交。用户消息写入失败才恢复草稿和附件。回复写回原会话，切换后不向新会话插入文字。 |
| 构建上下文与流式调用 | `course-workspace/request-course-reply.ts` | 读取工作区前后校验作用域。练习模式继续限制访问，修改建议仍需确认。 |
| 普通聊天 | `useGeneralChat.ts` | 维护会话、流式回复、终止和重试。已生成的回复写入失败时只重试保存。 |

`CoursePreview.tsx` 继续按需加载 `WordEditor.tsx`。该入口保留默认导出和答题页依赖的
`DocumentEditor` 具名导出。入口负责释放与恢复后台标签。下面的文件在 `components/word-editor/`。

| 处理步骤 | 文件 | 维护要点 |
| --- | --- | --- |
| 编辑界面与讲义 | `DocumentEditor.tsx`、`HandoutEditor.tsx` | 共享文档编辑面板。讲义负责草稿、教师和学生视图、判题及阅读切换。 |
| 准备文档与视图 | `useWordDocument.ts`、`useWordView.ts` | 处理字体、空白模板、缓存、页边距、段落标志、光标与缩放。带手写图层的文档不能丢失原始标记。 |
| 答题与粘贴 | `useAnswerSelection.ts`、`useWordPaste.ts` | 保护题干段落。异步粘贴落地前检查实例、选区和修改版本。 |
| 手写与协作 | `useWordCollaboration.ts` | 固定原始编辑实例。正文协作与笔迹共用版本校验，协作连接失败可切回本地。 |
| 标签休眠 | `useWordSession.ts`、上层的 `word-session.ts` | 输入法组字、保存、粘贴、绘图和弹窗期间推迟休眠。重开时恢复位置和最近一次完整保存的文件。 |
| 导出与保存 | `word-export.ts`、`useWordSave.ts` | 导出时校验分页、手写锚点、讲义权限与互动题。正文或笔迹并发变更时阻止过期写入，写入期间的新修改保留未保存标记。 |

## 文件管理

`components/CourseFiles.tsx` 保留对外组件、类型和打开文件的函数。账号或课程切换时，
以 `wordScope` 为键重新挂载目录，避免沿用上一工作区的列表和弹窗。
以下模块位于 `apps/native/src/components/course-files/`。

| 操作 | 修改位置 | 应保持的行为 |
| --- | --- | --- |
| 目录订阅和权限变化 | `useCourseDirectory.ts`、`../../lib/course-files.ts` | 先按当前权限过滤本机快照，再交给搜索、计数和菜单。失去访问权后，子目录回到「讲义」。只读预览的可见性开关仅在本机生效。 |
| 搜索、分类和分页 | `useFileListing.ts` | 课程资料与聊天附件共用搜索。文档选择器只展示支持的类别，已归档的附件不重复显示。 |
| 打开、下载、添加到聊天 | `useFileOpening.ts` | 复用现有标签，保留临时文件、练习和课堂讲解的不同打开方式。添加到聊天前检查未保存修改。 |
| 导入和转换 | `useFileTransfers.ts`、`prepare-handout.ts` | 导入保留目录、去重和格式检查。转换生成副本，AI 处理前后核对原稿版本，取消后不提交生成结果。 |
| 文件和关联记录 | `DocumentResults.tsx`、`RelatedFiles.tsx` | 目录、笔记、讲义和关联记录使用原来的文件菜单与拖放处理。写操作仍由上层的 `useCourseFileActions` 和 `useHandoutActions` 管理。 |

## 工作区 API

`app/api/native/v1/workspace-files/route.ts` 是 GET 和 POST 共用的入口。
先验证个人身份并拒绝共享测试账号，再获取数据库客户端。`http.ts` 限制声明长度和实际读取字节数，
`commands.ts` 按操作分发，`generation.ts` 在授权后加载生成服务。题库草稿由
`lib/server/problem-pdf-drafts.ts` 独立校验。存储不可用返回 503，避免客户端把故障当成空目录同步。

`lib/server/native-workspace-files.ts` 保留对外导出。以下文件位于 `lib/server/workspace-files/`。

| 边界 | 模块 | 核对事项 |
| --- | --- | --- |
| 身份与授权 | `access.ts`、`generation.ts` | `requireWorkspaceAccess` 在无权访问时抛错，返回值只表示能否管理讲义。普通聊天仅允许个人附件。生成视频与管理讲义需要的课程权限不同。 |
| 校验与存储标识 | `schema.ts`、`records.ts`、`errors.ts` | 严格校验请求及文件内容。个人文件按课程、账号和类型隔离。调用方共享同一个 `WorkspaceApiError` 类。 |
| 列表、下载与判分 | `read.ts`、`grading.ts` | 列表和下载使用同一可见性规则，学生端移除私有答案。隐藏文件下载返回 404。判分复核权限和保存时间。 |
| 保存、删除和发布 | `write.ts`、`handout-directory.ts` | 写入核对版本，过期请求返回 409。删除标记保留供离线同步使用。普通保存不能改变发布范围。 |
| 批注与 Word 正文 | `ink-access.ts`、`ink.ts`、`word-body.ts` | 新订阅和写入复核文档版本、归属和受众。实时预览使用已建立的个人会话。正文检查点与笔迹分开保存。 |

### 个人手写笔记

同一账号在两台设备上打开同一门课里已同步的手写笔记后，开始书写即可让对端只读观看。
`InkEditor.tsx` 和 `InkWatch.tsx` 分开维护本机草稿与实时画面。切回本机可继续编辑。
工作区版本更新时，未修改的笔记自动重载。有本机修改时，保存会提示另存副本。
仅存本机的文件、只读测试服预览、作答纸和 Word 讲义都不会加入此会话。

`inkLive` 通过工作区 API 验证个人身份和课程权限。设备可通过 WebRTC 直连，
连接期间也能用 `lib/server/ink-live.ts` 中转。中转消息仅保存在进程内，重启后需重新连接。
多实例部署时，同一账号、课程和笔记的连接需路由到同一实例。持久化仍走原有工作区保存和同步流程。

## 样式入口和覆盖顺序

下表路径相对 `apps/native/src`。两个入口只组织 `@import`。新增规则时先找到对应模块，
保留媒体查询和容器查询的位置。相同优先级的规则按源文件顺序覆盖，避免按文件名字母排序。

| 入口 | 子目录 | 修改位置 |
| --- | --- | --- |
| `styles.css` | `styles/` | 基础布局与侧栏在 `base`、`workspace-sidebar`。聊天、工具和弹窗在 `chat-*`、`course-*`。手机在 `phone-*`，分栏和学习标签在 `split-workspace`、`learning-tabs`。 |
| `components/course-pages.css` | `components/course-pages/` | 题库在 `problem-bank-*`，笔记在 `notebook-*`，课堂在 `classroom-*`，上传在 `material-upload`，答题和分题输入在 `practice-*`。 |

`main.tsx` 在 `marble-tokens.css` 之后、`compact-layout.css`、`avatar-theme.css`
和 `chat-visual-hierarchy.css` 之前加载 `styles.css`。桌面分栏复用手机抽屉，
`split-workspace.css` 需要在 `phone-*` 之后加载。课程组件继续引用同一份
`course-pages.css`，其中 `problem-bank-sidebar.css` 放在最后，覆盖宽屏章节布局。
图片路径从所在子文件计算，例如 `practice-overlay.css` 使用 `../../assets/`。

## 网页加载和缓存

`scripts/deploy/build-native-web.mjs` 为测试服设置 `VITE_SYNTARA_WEB_APP=1`。
`apps/native/vite.config.ts` 只在这个网页构建中启用 `apps/native/web-chunks.ts`。
聊天、课程、题库和课堂按静态依赖拆包，首屏仍会加载这些模块。首屏样式沿静态依赖收集，
以保留原来的覆盖顺序。编辑器样式、引擎、字体和预览工具跟随各自的动态入口。

| 场景 | 维护位置 | 检查重点 |
| --- | --- | --- |
| 网页启动 | `data/repository.ts`、`data/browser-repository.ts` | 账号网页版打开按用户隔离的 IndexedDB。SQLite 和离线样例不进入网页构建。 |
| 本地示例与客户端 | `data/browser-preview-seed.ts`、`data/sqlite-repository.ts` | 在事务前加载样例，保留版本标记和更新顺序。原生构建复制微课媒体，网页构建保留游戏、许可文件和 Python 运行时。 |
| Word 首次打开 | `components/WordOpening.tsx`、`data/word-fonts.ts`、`data/word-screen-fonts.ts` | 加载编辑器时同时注册常规和粗体。网页优先使用 WOFF2，失败回退 TTF。原生和 DOCX 嵌入继续使用原始 TTF。 |
| 协同与保存 | `data/word-room.ts`、`data/word-body.worker.ts`、`data/word-font-export.ts` | 协作线程仍由已有账号、课程、文件版本及文档类型判断。区分协作线程与保存需要的 ZIP 线程。 |
| Office 导入 | `data/course-material-text.ts`、`data/office.ts` | 纯文本不加载解析器。Office 文件校验大小后才加载 JSZip，保留原有目录与 XML 校验。 |
| 资料预览和笔迹附件 | `components/NotebookMarkdown.tsx`、`data/workspace-ink.ts` | 需要排版时加载 Markdown 和高亮插件。按需加载手写附件处理，保留图片数量和大小限制。 |

协作线程由模块入口 `word-body.worker` 和独立的 `word-collaboration` 组成。后者包含
SuperDoc 和 Yjs 的线程依赖。HTML 中的 meta 标签只记录文件名。打开满足 `wordRoom`
条件的可见文档时，`useWordCollaboration` 在排版期间低优先级下载运行时。同一页面共用一次
下载。成功后在 `sessionStorage` 只记下运行时文件名，同一标签页刷新时跳过重复预热。
关闭存储或清除缓存不会阻断加载。预热不会创建会话、发送文件 ID 或启动备用线程。
下载失败时，实际线程仍可以请求该资源。
每个编辑器继续独立创建线程和消息通道。不要在首页预加载，也不要复用其他标签页的文档状态。

`next.config.ts` 仅在 `staging` 和 `google-test` 同时成立时，给
`/native-web/assets/` 下带八位 Vite 指纹的脚本、样式、字体和图片设置一年不可变缓存。
入口 HTML、登录、业务 API 和未带指纹的资源保留原来的缓存行为。不要手动覆盖同名指纹文件。

先构建网页，再构建 Next.js。网页构建对至少 500 kB 的指纹脚本生成 Brotli 副本。
Next.js 只为构建时成对存在的文件生成规则。发布时一起保留原件与 `.br`，不要单独删除副本。
支持 Brotli 且明确接受完整权重的客户端收到 `Content-Encoding: br`，否则沿用普通静态服务。
范围请求读取原文件。用 `Vary: Accept-Encoding` 区分缓存。

`apps/native/web-bundle-budget.ts` 对每个新脚本和应用分块执行 500 kB 上限，
协作入口上限为 8 kB。完整引擎、协作运行时、PDF、MathLive 和部分语法文件有独立上限。
Vite 的通用警告线设为 1,300 kB，超出各文件上限时构建直接失败。升级依赖时检查实际传输量、
入口引用和浏览器加载路径，避免让依赖提前进入首屏。

开发时只预打包 SDK 的导入名 `superdoc`，避免把别名目标 `superdoc/url` 再列一遍。
仅网页开发服务为 `vue` 使用带编译器的入口，以支持 SDK 的 `compilerOptions`。
生产网页和原生端保留原有 Vue 运行时。
保留 `@superdoc/docx-engine` 的资源相对路径。升级 SDK 后，用空的 Vite 缓存验证首次打开、
字体、ZIP 线程、协作线程和第二次打开。开发预览的 `?example=word` 只在开发模式生效。

## 回归检查

在仓库根目录用 Node 22 和 pnpm 10.28.0 运行。新工作树安装锁定依赖后，先用
`pnpm db:generate` 和 `pnpm exec next typegen` 生成客户端与 Next.js 声明。
缺少 `next-env.d.ts` 时，根项目可能把 Web 图片导入识别为字符串。

```sh
pnpm verify:local
pnpm native:ui-parity
node --test apps/native/scripts/verify-style-imports.test.mjs \
  scripts/maintenance/verify-native-browser-seed.test.mjs \
  scripts/maintenance/verify-native-asset-cache.test.mjs
node scripts/maintenance/verify-native-staging-source.mjs
node --experimental-strip-types --test \
  scripts/maintenance/verify-native-chat-word-lifecycle.test.mjs \
  scripts/maintenance/verify-native-course-workspace.test.mjs \
  scripts/maintenance/verify-native-ai-access.test.mjs \
  scripts/maintenance/verify-course-tools-parity.test.mjs \
  scripts/maintenance/verify-native-chat-desk.test.mjs \
  scripts/maintenance/verify-cross-device-sync.test.mjs
node --experimental-strip-types --test scripts/maintenance/verify-handwriting.test.mjs scripts/maintenance/verify-ink-*.test.mjs
node --experimental-strip-types --test scripts/maintenance/verify-native-word-*.test.mjs \
  scripts/maintenance/verify-word-ink-colors.test.mjs scripts/maintenance/verify-word-python.test.mjs
node --experimental-strip-types --test \
  scripts/maintenance/verify-native-course-files.test.mjs \
  scripts/maintenance/verify-native-student-workspace.test.mjs \
  scripts/maintenance/verify-native-workspace-files.test.mjs \
  scripts/maintenance/verify-native-workspace-route.test.mjs \
  scripts/maintenance/verify-workspace-cloud.test.mjs
SYNTARA_APP_ENV=staging SYNTARA_NATIVE_ACCESS_POLICY=google-test node scripts/deploy/build-native-web.mjs
node scripts/maintenance/verify-native-web-bundle.mjs
```

离线路由测试替换身份提供方、存储和生成服务。本机安装 PostgreSQL 命令行工具和 pgvector 后，
可用下列命令验证迁移约束与真实 Next.js 路由。两项测试各自创建临时数据库，只监听独立的 Unix
套接字，结束后清理。路由测试使用随机生成的本地 Bearer 凭据，覆盖跨账号访问、讲义隐藏和课程撤权。

```sh
SYNTARA_TEST_WORD_POSTGRES=1 node --experimental-strip-types --test \
  scripts/maintenance/verify-native-workspace-files.test.mjs
node scripts/maintenance/verify-native-workspace-postgres.mjs
```

新增或移动 TSX 组件时，同步更新 `scripts/maintenance/web-native-ui-parity.manifest.mjs`。
`native:ui-parity` 只核对文件清单。标记为 `needs-review` 的组件仍需人工核对。

用[只读预览](../local-staging-preview.md)复查以下路径。

1. 桌面从侧栏选课，打开资料预览。进入总日历，选日期和课程，确认编辑器保留日期、切换类型后可取消。
2. 手机宽度展开侧栏，切换课程，核对聊天归属，再从课程菜单打开学习进度。确认显示新课程的笔记。
3. 在「笔记」导入临时文本，两次导入同一份内容只保留一份。核对根目录和子目录搜索、视图切换、向只读目录拖放时的提示、切课后搜索隔离。教师可在本机预览「老师讲义」的可见性切换。

在单独的临时浏览器配置里打开 `/test/app?as=teacher&example=word`。编辑自带的二分查找示例，
在「绘图」中写一笔，保存为本地笔记，关闭标签后从笔记重新打开，核对正文和笔迹。
在网络面板检查 `docx-zip-worker-*.js` 能否加载。该脚本相对引擎模块定位，
本地 Vite 预打包时需保留 `@superdoc/docx-engine` 与它的 `assets` 目录之间的路径。
构建后检查 `public/native-web/assets` 同时包含引擎和对应脚本。

只读预览会阻止远端写入和真实 AI 请求。另用全新的临时浏览器配置打开
`/qa/general-chat.html?empty=1`，测试普通聊天发送、手机追问、新会话隔离。该页面使用模拟回复。

`verify-native-chat-word-lifecycle.test.mjs` 用临时数据和可控的异步调用验证切换会话、
发送失败时的草稿恢复、保存冲突及标签恢复。它只渲染一次 Hook，订阅、焦点和实际编辑需要浏览器复查。

样式测试用 Vite 展开两个入口，检查子文件是否漏引、重复引入或打乱关键覆盖顺序。
复查题库和做题弹窗时，另开一个本地 Vite 服务和临时浏览器配置，隔离样例与测试服数据。

```sh
VITE_SYNTARA_WEB_APP= SYNTARA_STAGING_PREVIEW= SYNTARA_QA_CHAT_CREDENTIAL_FILE= \
  pnpm --dir apps/native exec vite --host 127.0.0.1 --port 1427 --strictPort
```

在本机 1427 端口打开 `/filter-practice-preview.html?layout=1`，切换章节、答题卡和列表，
选中答案后调整宽度，检查选择是否保留，再返回题库。用 `/submission-feedback-preview.html`
复查多小题和填空。对照手机、平板和桌面时，检查 600/601、1099/1100 像素的视口切换，
以及练习区 980/981、题库 999/1000 像素的容器切换。比较截图时固定数据和动画状态。

## 复测构建体积与打开速度

`verify-native-web-bundle.mjs` 检查独立资源、入口依赖和离线数据边界，按文件估算 gzip 大小。
它不会模拟浏览器缓存和服务器压缩。浏览器复测使用相同课程、空的临时配置和本地模拟接口，
在「笔记」里打开 `apps/native/src/assets/word-example.docx`。分别记录进入课程、打开 Word、
保存、关闭重开、刷新页面再打开的请求。另测新建空白文档和 PDF。只读预览不启用正文协作，
需要另用本地模拟服务验证协作线程的加载。

以下为前一轮 Word 引擎优化的记录，按十进制 MB 计。浏览器使用 Chrome、1470 × 930 视口，
模拟 40 Mbps 下载与 35 ms 延迟。脚本、样式按 gzip 传输，字体与图片按原始字节传输。
表中请求量只计静态资源，Word 增量包含本次文档实际请求的字体与协作线程。

| 指标 | 优化前 | 优化后 |
| --- | ---: | ---: |
| 网页构建全部文件 | 155.80 MB | 151.36 MB |
| 课程首屏 JavaScript 原始大小 | 6.02 MB | 3.25 MB |
| 课程首屏 JavaScript 传输量 | 1.62 MB | 1.05 MB |
| Word 引擎单文件 gzip 大小 | 8.86 MB | 5.05 MB |
| 首次打开示例 Word 的额外传输量 | 18.93 MB | 14.08 MB |

用同一份本地模拟数据，按新旧版本交替顺序各测 10 轮。每轮使用独立浏览器配置，
再在同一配置中刷新并打开同一个文件。首屏从开始导航计到课程的「笔记」目录可见。
Word 从选择文件计到第一页出现、等待提示消失并完成两帧绘制。下表记录中位数。

| 操作 | 优化前 | 优化后 | 新版较快的轮数 |
| --- | ---: | ---: | ---: |
| 打开课程 | 1.41 秒 | 0.85 秒 | 8/10 |
| 首次打开示例 Word | 6.78 秒 | 6.05 秒 | 8/10 |
| 刷新后再次打开示例 Word | 2.17 秒 | 2.06 秒 | 6/10 |

单轮网络记录中，Word 首次打开的静态资源请求从 37 个增加到 51 个，刷新后再次打开从
37 个校验请求降到 0 个。重复打开仍需初始化引擎并排版，耗时变化较小。以上结果来自
本地构建和模拟网络，线上还受设备、服务器压缩、缓存和协作服务影响。

### 协作线程及首屏拆包复测

这轮以上表的优化后版本为基线。两端都启用指纹缓存，旧版脚本使用 gzip，新版大脚本使用
Brotli，其他脚本使用 gzip。构建校验逐个解压副本并与原件对照。

| 指标 | 本轮开始前 | 本轮完成后 |
| --- | ---: | ---: |
| HTML 引入的脚本与浏览器仓库，原始大小 | 3.25 MB | 2.61 MB |
| 同一组脚本的 gzip 大小 | 1.05 MB | 0.86 MB |
| 协作线程入口及全部静态依赖，原始大小 | 12.72 MB | 12.72 MB |
| 协作线程首次传输 | 4.04 MB | 3.40 MB |
| Word 引擎首次传输 | 5.05 MB | 4.17 MB |
| 打开示例 Word 的静态资源增量 | 14.08 MB | 12.50 MB |
| 网页构建目录，含所有编码副本 | 151.36 MB | 161.02 MB |

同步入口为 3,179 字节，其余 12,713,055 字节按 SDK 运行时指纹缓存。保留全部协作能力，
原始脚本总量基本持平。gzip 客户端仍需传输约 4.04 MB。新增 11 个 Brotli 副本占用约
9.65 MB 部署空间。首次打开示例的静态资源请求从 51 个增加至 55 个，刷新后重开没有
重新下载协作脚本。首次查看 Markdown 时会补载排版和高亮依赖。

沿用上面的 Chrome 视口、网速和计时方法，在本轮新旧包之间交替做 5 组对照。
机器负载会影响绝对时间，只比较本轮同组结果。五次新版刷新均未再次发起预热请求，
协作入口和运行时均从缓存读取。重开耗时差别很小。

| 中位数 | 本轮开始前 | 本轮完成后 | 新版较快的组数 |
| --- | ---: | ---: | ---: |
| 进入课程 | 1,736 ms | 1,621 ms | 3/5 |
| 首次打开示例 Word | 8,365 ms | 7,518 ms | 4/5 |
| 刷新后重开 Word | 2,893 ms | 2,871 ms | 3/5 |

协作回归使用两个独立浏览器配置，同一账号、课程、文件和版本，连接本地工作区处理函数。
两端分别输入，断开一端的事件流和正文请求，离线端与在线端各自继续编辑。恢复后确认
提示消失、两端全文相同、每段新增内容恰好一次。再清空一端浏览器状态，验证从快照和增量
恢复后仍可反向编辑。另模拟运行时预热返回 503，确认实际线程随后成功启动。用独立账号
和撤权测试复核服务器拒绝越权同步。未保存的空白文档、PDF 和 Markdown 不应启动协作线程。
