# 讲解视频验收

原生应用的“生成原创动画”和“快速绘制坐标图”分别对应 `motion` 与 `quick`。两者都使用 `chatVideo`，独立于课程里的旧版图片课堂。测试需要 Node.js 22、仓库依赖和带 libx264、AAC 的 FFmpeg。FFmpeg 未加入 PATH 时，设置 `SYNTARA_FFMPEG_PATH` 为可执行文件路径。

## 已有视频

下面的命令只在本地解码，接受生成接口返回的 JSON、其中的 `data` 或独立的 MP4。指定 `--frames` 时，输出目录必须尚未创建。使用系统临时目录可避免将视频、分镜或旁白带入提交。

```sh
umask 077
review_dir="$(mktemp -d)"
node scripts/course-ai-eval/lecture-audit.mjs response.json --frames "$review_dir/frames" > "$review_dir/audit.json"
node --test scripts/maintenance/verify-chat-video-audit.test.mjs
```

`technicalPass` 表示文件通过技术检查。程序完整解码两条流，检查格式、时长、亮度变化、字幕区域和音量。提供 `timeline` 时会再核对分镜起止、每段旁白和动态采样，并提取各句中点画面。独立 MP4 没有分镜记录，`shots` 返回 `null`，此时均匀取八帧。失败时命令返回非零退出码。

字幕区域根据亮度估计，时长差无法证明内容同步。保留 `requiresContentReview` 并对照题目、讲义及文字答复看完整视频，尤其检查以下几项。

- 关键步骤能否看懂，提示题是否提前泄露答案。
- 数值、单位、代码和边界结果是否与题意一致。留意滑块移动时旧结果是否仍然显示。
- 每句旁白是否读准，字幕和图中变化是否对应。看清动态标注是否遮住标题、公式或其他结论。

## 离线复现

评测的 `--live` 模式会调用付费服务。只有显式使用本地 `captureLecture` 包装器时，评测目录中才保存 `capture-题号/plan.json` 和各段 `.pcm`。该包装器要求未设置 `DATABASE_URL`。生成中断时，分镜或录音可能不齐全。将这些文件与原始题目一样仅保留在受控的私有目录中。

```sh
node scripts/course-ai-eval/lecture-replay.mjs "$run_dir/capture-$id" "$review_dir/replay.mp4"
node scripts/course-ai-eval/lecture-audit.mjs "$review_dir/replay.mp4"
```

重放使用同一套校验、绘制与编码逻辑，不会请求模型。渲染器版本、字体和编码器一致时，可用 SHA-256 比对结果。修改过分镜时，须另存副本并标注人工改动，勿将重放结果计为新的模型样本。

视频的 `usage` 分开统计分镜和配音尝试，包含失败后重试。`estimatedBaseUsd` 表示根据服务返回的计数估算的模型费用，无法确定时返回 `null`。计价不包含本地编码资源、平台加价和账户扣费。
