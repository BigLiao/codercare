# CoderCare

[![npm version](https://img.shields.io/npm/v/codercare.svg)](https://www.npmjs.com/package/codercare)
[![npm downloads](https://img.shields.io/npm/dm/codercare.svg)](https://www.npmjs.com/package/codercare)

`codercare` 是一个面向程序员的本地 TUI 健康助手。它长期运行在终端里，用低打扰的方式提醒你减少久坐，并引导完成短时核心练习。

## 功能

- 久坐提醒和活动记录
- 主动休息倒计时
- 核心练习提醒和主动开始
- 核心练习总体进度条、当前动作提示和 loading 动画
- `/` 命令面板操作入口
- 中文和英文界面切换
- 短终端标题状态，核心练习中显示 `CoderCare [⠹]保持` / `CoderCare [⠹]放松`
- 本地保存配置、当日状态和历史事件
- 系统通知支持，默认隐私友好

## 快速开始

需要 Node.js `>=22.19.0`。

```bash
npm install -g codercare
```

启动：

```bash
codercare
```

首次启动会进入设置向导，完成语言、提醒间隔、核心练习节奏和通知等配置后进入主界面。

## CLI 命令

```bash
codercare            # 启动 TUI
codercare config     # 打开交互式配置
codercare --help     # 查看帮助
codercare --version  # 查看版本
```

## 常用操作

### 主界面

```text
/       打开命令面板
Q       退出
Ctrl+C  退出
```

主界面只展示当前状态、下一项提醒和今日进度。主动休息、主动核心练习、暂停提醒、设置、帮助和退出都从 `/` 命令面板选择。

### 命令面板

```text
↑/↓     选择命令
Enter   执行命令
Esc     返回
```

常用命令：

| 命令 | 说明 |
|------|------|
| 主动休息 | 立即进入一段休息倒计时 |
| 开始核心练习 | 立即开始一组核心练习 |
| 暂停提醒 / 恢复提醒 | 暂停或恢复久坐和核心练习提醒 |
| 打开设置 | 修改语言、提醒和隐私配置 |
| 查看帮助 | 查看快捷键和命令 |
| 退出程序 | 退出 TUI |

### 久坐提醒

```text
Enter   记录完成
S       稍后提醒
P       进入暂停选择
Esc     收起提醒
Q       退出
```

### 核心练习

```text
Space   开始、暂停或继续
Enter   记录本组完成
S       稍后提醒
Esc     收起
Q       退出
```

核心练习进行中会显示当前动作：

```text
核心练习进行中
[⠹] 保持...

第 3 / 10 轮

本次训练
███████░░░░░░░░░░░░░░░░░  28%
```

## 本地数据

CoderCare 默认按系统约定保存本地数据：

- macOS: `~/Library/Application Support/codercare/`
- Linux: `~/.local/share/codercare/`
- Windows: `%APPDATA%\codercare\`

文件：

```text
config.toml       用户配置
state.json        当日运行状态
history.jsonl     历史事件记录，每行一个事件
```

可以通过环境变量 `CODERCARE_HOME` 指定数据目录，便于测试或隔离运行：

```bash
CODERCARE_HOME=/tmp/codercare codercare
```

## 开发说明

安装依赖：

```bash
npm install
```

常用命令：

```bash
npm run dev        # 使用 tsx 启动源码
npm run typecheck  # 类型检查
npm test           # 运行测试
npm run build      # 编译到 dist/
npm start          # 运行 dist/cli.js
```

发布和协作规范见 [AGENTS.md](./AGENTS.md)，用户可见变更记录见 [CHANGELOG.md](./CHANGELOG.md)。

## License

MIT
