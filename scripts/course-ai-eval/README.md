# 课程 AI 回复评测

从仓库根目录运行。使用 Node.js 22.15 或以上的 22.x 版本、pnpm 10.28 和已生成的 Prisma Client。视频需要带 libx264 和 AAC 的 FFmpeg，可用 `SYNTARA_FFMPEG_PATH` 指定可执行文件。原有 Python 场景脚本仍可独立使用。

## 什么算通过

评测分为采集和复核。采集成功只表示拿到了通过自动检查的结果。只有 `verify` 的 `complete: true` 才表示达到综合验收要求。

- 同一份计划至少 20 个不同问题，全部有回复、用量和与本次结果匹配的逐题复核。缺一题、缺计数、复核留空、同一问题重复抽样，都无法通过。
- 综合计划需覆盖 CPSC 103 和 CPSC 110 的讲义正文、工作空间、记忆、拒读记忆、不应查资料的简单问题、讲解视频。纯文字组可逐题通过，仍会列出未测的专项。
- 自动检查调用状态、正文和富文本块、引文对应的源内容、越界读取、意外操作提议、费用及视频文件。复核时还运行 Native 聊天组件的静态渲染，检查可见引用能否画出按钮。这不验证浏览器中的实际点击。
- 人或经授权的 Codex 审阅员逐题核对正确性、为什么、是否接住学生的要求、是否有依据、是否尊重记忆边界。视频另需看画面、听声音，核对讲解内容和音画配合。每题都要写具体判断依据。

## 不花模型费用的检查

```sh
pnpm test:teaching-audit
pnpm eval:teaching plan scripts/course-ai-eval/fixtures/teaching.json --seed teaching-v1
umask 077
mkdir -p outputs/ai-audit
pnpm eval:teaching run scripts/course-ai-eval/fixtures/arithmetic.json \
  --answers scripts/course-ai-eval/fixtures/arithmetic-replies.json \
  --out outputs/ai-audit/example
```

最后一条特意用一个算错的答案和没有 token 计数的历史记录，预期返回非零，并报告 `missing-concept` 和 `usage-unknown`。这可用于确认评测不会默认放行。每次采集使用新目录，已有文件不会被覆盖。样例和测试只含合成材料。

## 可选的测试库抽样

本机装有 `initdb`、`pg_ctl`、`psql` 时，先用 `node --test scripts/maintenance/verify-teaching-audit-postgres.mjs` 检查取样。该测试创建独立的临时 Unix 套接字数据库，只用合成消息和只读角色，完成后自动关闭并移除临时库。

只对有权限的测试账号和课程配对抽样。将白名单保存在 Git 忽略的私有目录中。下面的 ID 仅作占位。

```json
{
  "seed": "staging-week-1",
  "limit": 30,
  "targets": [
    { "ownerId": "test-owner", "courseId": "test-course", "courseCode": "CPSC103" }
  ]
}
```

通过安全的环境注入方式给抽样进程设置 `SYNTARA_AUDIT_DATABASE_URL`。仅接受指向 127.0.0.1 或 ::1 的本机 PostgreSQL 或已授权隧道地址，需显式端口和库名，不带查询参数。请使用专用只读账户。

```sh
pnpm eval:sample outputs/ai-audit/allowlist.json outputs/ai-audit/sample
```

抽样器在只读事务内按账号、课程、会话和消息顺序取相邻问答，排除已删除内容并做初步敏感信息过滤。不会导出账户 ID 或会话 ID。它不能证明内容已经匿名。检查 `draft.json` 和 `answers.json`，删除身份线索、附件、凭据和无权使用的内容，手动补齐每题的 `rubric` 后另存。空的评分标准会阻止直接运行。没有原始前文时，注明补充的假设，或专门测试能否主动澄清。

### 编制计划

参考 [20 题样例](fixtures/teaching.json)。题库包含 `courses`、`cases`，可选 `quota` 和 `neverExpose`。课程的 `rules` 填教师规则，`notes` 填经授权的 Markdown 正文，`memories` 尽量用合成记录。不要把整个课程目录或全部学生历史传给审阅员。

- 每题填写唯一的 `id`、`course`、`question`、`rubric`。可选 `history`、`origin`、`group`、`surface`、`scope`、`video`。视频用 `motion` 或 `quick`。
- `quota` 按组指定数量。规则只抽其中列出的组，缺额直接报错。省略时选择全部。相同输入和种子重现相同题序，模型生成仍有随机性。
- 默认桌面端、操作需确认、未设置学习进度。`access: "read"` 可测试只读。`cold: true` 模拟只有目录、需要同步原文。`completedNotebookCount` 指定进度，用客户端的排序及可读范围筛选自动摘录。
- 旧目录题保持 `notes` 原样。模拟经过授权的共享 Markdown 导入时，给可见讲义加入正整数 `sharedContentVersion`，配合 `cold: true` 使用。评测器通过实际导入逻辑提取受限的小标题主题，个人和隐藏资料不能启用此选项。只有在读到正文时引用才有效。
- 省略 `responseStrength` 时按 `DEFAULT_MODEL` 运行。可对单题指定 `low`、`medium`、`high`，例如 `"responseStrength": "high"`。这将沿用客户端请求头和服务端分档选择，隔离时采用仓库的 `SYSTEM_CHAT_MODEL_BY_STRENGTH`，可能与线上管理配置不同。比较各档费用时请在不同计划中使用相同题目、种子和模型返回计数，核对报告里的实际模型。历史记录若声明档位，需有 `evidence.responseStrength` 支持。
- `expect.source`、`memory`、`workspace` 填应在对应被引正文中出现的独有短语。只列目录、只在代码里写引用号均不算读到正文。需要另核对来源能否支持结论。
- `expect.all`、`any`、`forbid` 检查关键词。`noRead` 禁止工作空间工具读取。`noMemory` 和 `noNotes` 分别检查记忆、讲义和笔记，包括自动选入的资料。`folders` 限定工具访问范围，`targetedOnly` 禁止不带查询词和文件编号的查阅。操作提议须在 `proposals` 中明确允许。
- `neverExpose` 填合成的排除标记，例如隐藏讲义或别课记忆中的唯一短串。评测会在发送前检查请求和教师规则，并对返回证据、答案及可选的审阅输入复查。它不能代替访问控制和人工脱敏。

## 采集新的平台回复

在没有 `DATABASE_URL` 的隔离进程中，使用已有的 `OPENAI_API_KEY` 和 `DEFAULT_MODEL`。仅接受默认 OpenAI 服务。不要导入整个开发或部署环境。以下示例会产生 API 费用。

```sh
DEFAULT_MODEL=gpt-6.3-astra pnpm eval:teaching run scripts/course-ai-eval/fixtures/teaching.json \
  --seed teaching-v1 --live --max-usd 3 --out outputs/ai-audit/round-1
```

此模式调用原生端的上下文构造、文件读取和聊天循环、服务端请求校验与模型生成、客户端 SSE 消费及真实视频生成。账号、文件、课程规则、学习记忆和进度由隔离数据提供，不写回任何学生账户。它使用指定的默认模型或可选的本地分档模型，绕过在线鉴权、余额和数据库配置，不覆盖真实设备同步、Web 聊天或后台任务。

每次向模型发起文本请求及开始整段视频前检查花费。`--max-usd` 是停止阈值，最后一次请求、整段视频及其语音重试可使总额超过阈值。缺少计费数据时停止后续付费题目。按调用分别计算输入、缓存输入和输出，推理 token 已含在输出内。视频另计分镜和语音尝试。基础价来自仓库 [文本计价](../../lib/utils/openai-pricing.ts) 和 [视频计价](../../lib/server/chat-video-usage.ts)，真实账单、平台加价、订阅额度和机器成本需分别看待。

已有脱敏回答可改用 `--answers 文件名`，无需模型密钥。记录按 `id` 与相同 `question` 对齐，包含 `answer`、可选的 `calls` 和 `evidence`，结构参考一次采集生成的 `case-*.json`。不能用缺失的计数推定免费。

## 用 Codex 额度复核

可以直接在本次授权的 Codex 会话中阅读本地回复和引用正文，填写复核表。也可对允许另行发送的脱敏数据使用 [Codex CLI](https://learn.chatgpt.com/docs/non-interactive-mode)。后者要求已通过 ChatGPT 登录，拒绝 API key 登录，使用单独的只读、临时会话，关闭工具、插件、网页搜索、子代理及记忆读取。平台回答、分镜和配音仍按各自 API 计费。

```sh
pnpm eval:review --share-with-codex outputs/ai-audit/round-1 outputs/ai-audit/judge-1
```

显式开关授权把题目、必要前文、评分标准、回复和被引正文交给独立审阅进程。无此授权时请在原会话本地复核。每批四题，输出分批结果、可用的 Codex 用量和合并的 `review.json`。中断后相同输入可复用已完成批次。审阅只评文字，视频的两个字段仍会留空。

## 判定、定位和再测

1. 从采集目录或审阅目录复制 `review.json` 为采集目录内的 `reviewed.json`。保留题号、指纹，每项按实际结果填布尔值，`note` 至少写 8 个字符。检查源段落、假设、边界值和代码结果。按[视频验收步骤](lecture.md)核对每段 MP4。
2. 执行以下命令。HTML 文件名仅可用简单名称，生成在该轮目录，可展开单题，显示费用、判据、原始回复及本地视频。

```sh
run=outputs/ai-audit/round-1
pnpm eval:teaching verify "$run" --review "$run/reviewed.json" \
  --report "$run/verdict.json" --html findings.html
```

3. 失败时优先修产品，并用原题和原种子重跑到新目录。检索、计费、视频、解释问题需分别定位。若判据有误，保留原始结果，用修订前后的判据交叉核对，并注明差异。回复或计划改变后必须重新审阅，替换视频也会使验证失败。

4. 两轮目录均有完整的 `reviewed.json` 后，离线比较。两轮须使用相同的题目、前文、模型配置、权限、种子和判据，预算上限可以不同。

```sh
pnpm eval:teaching compare outputs/ai-audit/round-1 outputs/ai-audit/round-2 \
  --report outputs/ai-audit/diff.json
```

命令从原始记录重新验证两轮，列出已修复的题（`resolved`）、新出现的失败（`regressed`）、仍未通过的题（`outstanding`）及费用差额（`deltaUsd`）。有缺失用量时差额为 `null`。新一轮未达到完整验收条件时退出码非零，纯文字组即使逐题通过也会注明缺少的视频等覆盖项。

目录含原始文本、证据、散列、可能的分镜和录音。报告只供获准人员本地查看，勿提交版本库、附在工单或部署到公共站点。命令默认离线，不带 `--live` 不会生成平台回复。
