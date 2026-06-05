# CHANGELOG.md

本文件记录 `codercare` 的用户可见变更和重要内部变更。

格式约定：

- 顶部保留 `## [Unreleased]`，记录尚未发布的变更。
- 发布时将 `Unreleased` 内容移动到 `## [x.y.z] - YYYY-MM-DD`。
- 每个版本按需使用 `Added`、`Changed`、`Fixed`、`Docs`、`Internal` 分类。
- 每条变更使用简短中文描述，必要时补充对应提交或模块名。
- 空分类不保留。

## [Unreleased]

### Changed

- TUI 2.0 界面克制化重设计：去除每屏重复的 `CoderCare` 标题、底部 `while (focus) { breathe(); }` 诗句和顶部 `local` 后缀；下一项／今日／设置等列表改用 dim 引导点（`·`）做两端对齐；进度条由 `█/░` 改为 `█/空格`；Footer 分隔符改为 `  ·  `；命令面板、久坐提醒、核心训练标题去除强色，仅保留 bold；核心训练运行和暂停态在顶部 rule 中嵌入轻量状态段（如 `· 保持`、`· 已暂停`）。
- 终端 tab/window 标题改为短状态策略，默认使用 `CoderCare` 文本作为前缀。

## [0.1.0] - 2026-06-02

### Added

- 初始实现 CoderCare 本地 TUI 健康助手。
- 支持久坐提醒、主动休息、核心练习提醒和主动核心练习。
- 支持 `/` 命令面板、全屏 Ink TUI、左下角主体布局和核心练习 loading 动作行。
- 支持中文和英文界面切换。
- 支持本地保存配置、当日状态和历史事件。
- 支持系统通知和隐私友好的核心练习文案。

### Docs

- 新增第一版需求文档。

### Internal

- 使用 TypeScript、Ink、Commander、Vitest 和本地 TOML/JSON/JSONL 存储实现第一版工程。
