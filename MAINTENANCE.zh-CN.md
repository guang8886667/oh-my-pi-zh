# Oh My Pi 简体中文分支 · 维护手册

本项目从 `oh-my-pi` 的 `v19.4.9` 建立汉化分支，当前同步至 **v19.8.4**。
本地维护分支为 `zh-cn`，GitHub 的 `main` 只发布源码，不包含个人配置或二进制文件。

完整技术说明见 [`docs/i18n-zh-cn.md`](docs/i18n-zh-cn.md)；本页是日常维护速查。

## 1. 日常使用

```bash
# 单次启动中文
OMP_LANG=zh-CN omp

# 永久生效：写配置（默认 ~/.omp/agent/config.yml）
tui:
  language: zh-CN
```

也可以在设置界面切换：`/settings` → 外观 → 语言。

## 2. 构建

```bash
export PATH="$HOME/.bun/bin:$HOME/.cargo/bin:/opt/homebrew/bin:$PATH"
bun install --frozen-lockfile
bun run build:native

cd packages/coding-agent

bun run build                          # macOS：dist/omp
CROSS_TARGET=win32-x64   bun run build # Windows x64：dist/omp-win32-x64.exe
CROSS_TARGET=win32-arm64 bun run build # Windows arm64：dist/omp-win32-arm64.exe
```

Windows 交叉编译需要先把官方预编译原生插件放进
`packages/natives/native/`（见 `docs/i18n-zh-cn.md` 第 7 节）。
`.node` 与 `dist/` 不入库。

## 3. 新增/修改界面文案

1. 在源码里写英文原文（界面代码默认英文）；
2. 运行抽取脚本看缺口：

   ```bash
   cd packages/coding-agent
   bun scripts/i18n/extract-ui-strings.ts --check
   ```

3. 把 `src/i18n/untranslated.txt` 里的条目补进 `src/i18n/zh-CN.json`
   （UTF-8、tab 缩进、按 key 排序）；
4. 复跑 `--check`，覆盖率应为 100%；
5. 自定义 painter 里直接拼的字符串不会被节点层翻译，需要用 `t()` 包裹，
   或改用节点属性（详见 `docs/i18n-zh-cn.md` 第 5 节）。

## 4. 已覆盖的界面

- 命令面板、模型/提供方选择器、状态行、底部提示；
- 设置窗口：页签、分组、每一行的标签与说明、取值、页脚、预览标题；
- `/hotkeys`、`/mcp`、报告面板、链接浏览器、搜索框前缀；
- 安装向导：步骤、副标题、页脚；
- 欢迎页提示（`tips.txt`）、警告/错误行、状态通知。

## 5. 不翻译的内容

- 模型回答、用户草稿、代码块、文件内容、diff；
- 模型 id、提供方 id、路径、URL、环境变量、命令名与参数；
- 开发者日志与错误堆栈。

## 6. 回归检查

```bash
cd packages/coding-agent
bun scripts/i18n/extract-ui-strings.ts --check   # 期望 100%
bun test test/i18n/render.test.tsx test/modes/components/settings-layout.test.ts test/ui/tools/eval.test.ts
bun check --no-script -p tsconfig.json
cd ../tui && bun check --no-script -p tsconfig.json && bun test test/term-rows-array.test.tsx
```

## 7. 提交历史

```bash
git log --oneline v19.4.9..zh-cn
```

- `63dfa16` 界面骨架与词典机制
- `fff7d45` 全量覆盖与文档
- `87ac7fe` 设置窗口、快捷键、欢迎页、通知条

升级上游时按下节脚本备份并合并新 tag，冲突集中在
`settings.tsx`、`prefs.ts`、`hotkeys.ts`、`zh-CN.json` 与 `extract-ui-strings.ts`。

## 8. 自动跟进上游（定时任务）

`scripts/zh-update.sh` 把升级拆成三个阶段：

```bash
bash scripts/zh-update.sh check    # 当前版本 vs 上游最新 tag；无更新退出码 10
bash scripts/zh-update.sh merge    # 自动备份分支并合并最新 tag；冲突时退出码 2
bash scripts/zh-update.sh finish   # 安装、覆盖率门禁、类型检查、测试、重建二进制
```

`finish` 的覆盖率门禁为 100%；`untranslated.txt` 里还有条目时会退出码 3，
必须先把新文案补进 `zh-CN.json`（动态句子进 `i18n/index.ts` 的 `RULES`）。
需要 Windows 产物时加 `ZH_BUILD_WINDOWS=1`，脚本会下载同版本原生插件再交叉编译。

以上脚本用于将 `origin` 指向上游官方仓库的本地维护分支。直接克隆汉化仓库时，
`origin` 指向汉化仓库，不能用它查找官方发布标签。
