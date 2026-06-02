# AGENTS.md

## 项目概述

`codercare` 是一个基于 Node.js 和 Ink 的本地 TUI 健康助手，用于提醒程序员减少久坐，并引导完成短时核心练习。

- **语言**: TypeScript (ES Modules)
- **TUI 框架**: Ink + React
- **构建输出**: `dist/` 目录
- **包名**: `codercare`
- **CLI 命令**: `codercare`
- **运行要求**: Node.js `>=22.19.0`

## 常用命令

```bash
npm run dev        # 使用 tsx 启动源码
npm run build      # 编译 TypeScript -> dist/
npm run start      # 运行 dist/cli.js
npm run typecheck  # TypeScript 类型检查
npm test           # 运行测试
```

提交行为变更前，通常需要执行：

```bash
npm run typecheck
npm test
npm run build
```

## 项目结构

```text
.
├── src/
│   ├── cli.tsx            # CLI 入口，解析命令并渲染 Ink 应用
│   ├── ui/
│   │   └── App.tsx        # TUI 状态、布局和交互
│   ├── storage/           # 配置、状态、历史记录和路径管理
│   ├── defaults.ts        # 默认配置
│   ├── i18n.ts            # 中英文 UI 文案
│   ├── notify.ts          # 系统通知
│   ├── scheduler.ts       # 提醒调度和状态转移
│   ├── time.ts            # 时间工具
│   └── types.ts           # 共享类型契约
├── test/                  # 单元测试和 Ink 渲染测试
├── docs/
│   └── requirements.md    # 第一版需求文档
└── .github/
    └── workflows/         # CI 和发布流程
```

## 本地数据

默认数据目录遵循系统约定：

- macOS: `~/Library/Application Support/codercare/`
- Linux: `~/.local/share/codercare/`
- Windows: `%APPDATA%\codercare\`

本地文件：

- `config.toml`: 用户配置
- `state.json`: 当日运行状态
- `history.jsonl`: 历史事件记录

测试或隔离运行时可以设置 `CODERCARE_HOME` 指定数据目录。

## 开发约定

- UI 层、调度层和存储层保持分离：Ink 组件只负责展示和交互，提醒规则放在 `scheduler.ts`，文件读写放在 `src/storage/*`。
- 用户可见文案必须通过 `src/i18n.ts` 管理，不要在 Ink 组件里硬编码中文或英文文案。
- 新增或修改行为时补充对应测试；影响主流程时优先增加 `test/app.test.tsx` 的渲染/交互测试。
- 修改 CLI 参数、用户可见操作、数据路径、发布流程或开发命令后，检查 `README.md`、`CHANGELOG.md` 和 `AGENTS.md` 是否需要同步更新。
- 默认隐私友好：UI 和系统通知中使用“核心练习 / Core exercise”，不要出现私密练习的敏感名称。

### Git 规范

- 一个提交只包含一个清晰主题，避免把无关重构、格式化和功能修复混在一起。
- 提交前先查看 `git status --short` 和 `git diff`，确认没有误提交生成物、调试代码、临时文件或无关改动。
- 不要回滚或覆盖他人的未提交改动；如果工作区已有无关变更，只提交本次任务相关文件。
- 提交信息使用 Conventional Commits 格式，例如 `feat: add command palette`、`fix: animate core action loading`、`docs: update release guide`。

### 代码规范

- 优先沿用项目已有模式，避免为小改动引入新的抽象、依赖或跨层调用。
- 新增逻辑应有明确测试覆盖；窄改动写聚焦测试，影响共享行为时补充更高层测试。
- 代码完成后主动检查并移除临时分支、重复判断、一次性命名、硬编码调试值、无用注释和与现有风格不一致的实现。

### 提交前检查

```bash
npm run typecheck
npm test
npm run build
```

- 检查 `git diff`，确认变更范围、命名、注释和测试都符合项目结构。
- 如果修改了目录结构、模块职责、重要入口、数据路径、发布流程或开发命令，需要同步更新 `AGENTS.md`。
- 如果修改了用户使用方式、CLI 参数、安装方式或功能说明，需要同步检查 `README.md` 和 `CHANGELOG.md`。

## 发布流程

### 前置准备（仅需一次）

1. 在 [npmjs.com](https://www.npmjs.com/) 生成 Access Token，类型选择 **Automation**
2. 在 GitHub 仓库 **Settings -> Secrets and variables -> Actions** 中添加 secret：
   - Name: `NPM_TOKEN`
   - Value: 上一步生成的 token

### 发布新版本

发布前必须更新 `CHANGELOG.md`。Agent 需要检查即将发布版本和上一个版本 tag 之间的提交差异，并结合代码变更整理变更记录。

```bash
# 1. 确认上一个版本 tag
PREV_TAG=$(git describe --tags --abbrev=0)

# 2. 只更新 package.json 版本号，暂不创建 commit/tag
npm version patch --no-git-tag-version
npm version minor --no-git-tag-version
npm version major --no-git-tag-version

# 3. 生成本次版本信息
VERSION=$(node -p "require('./package.json').version")
NEW_TAG="v${VERSION}"

# 4. 检查上个版本到当前待发布版本的提交和代码差异
git log --oneline "${PREV_TAG}..HEAD"
git diff --stat "${PREV_TAG}..HEAD"
git diff "${PREV_TAG}..HEAD"

# 5. 根据 git 信息和代码变更更新 CHANGELOG.md
#    将 Unreleased 内容整理到 ## [${VERSION}] - YYYY-MM-DD

# 6. 验证
npm run typecheck
npm test
npm run build

# 7. 创建发布提交和 tag
git add package.json package-lock.json CHANGELOG.md
git commit -m "chore: release ${NEW_TAG}"
git tag "${NEW_TAG}"

# 8. 推送代码和 tag
git push && git push --tags
```

首次发布如果还没有任何 tag，可以跳过 `PREV_TAG` 相关 diff 步骤，直接基于当前代码整理 `CHANGELOG.md` 并创建 `v${VERSION}` tag。

推送 `v*` tag 后，GitHub Actions 会自动构建并发布到 npm 仓库。

### CHANGELOG.md 格式

```markdown
# CHANGELOG.md

## [Unreleased]

## [x.y.z] - YYYY-MM-DD

### Added

- 新增能力。

### Changed

- 行为或体验变化。

### Fixed

- 修复问题。

### Docs

- 文档变化。

### Internal

- 内部重构、测试、构建或发布流程变化。
```

- `Unreleased` 必须位于文件顶部。
- 发布时只保留非空分类。
- 版本标题使用 `## [x.y.z] - YYYY-MM-DD`。
- 内容必须来自 `git log <上个tag>..HEAD`、`git diff <上个tag>..HEAD` 和实际代码变更，不要只复制提交标题。

### CI/CD 说明

- `ci.yml` 在 push 和 pull request 时执行类型检查、测试和构建。
- `publish.yml` 在推送 `v*` tag 时自动发布，也支持 `workflow_dispatch` 手动触发。
