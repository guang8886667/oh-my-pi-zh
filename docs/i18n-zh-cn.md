# 简体中文汉化分支维护说明

本仓库基于官方 `oh-my-pi` v19.4.9（tag `v19.4.9`）建立 `zh-cn` 分支，目标是把
TUI 界面文本、设置项、命令面板、提示与状态行等**界面文案**翻译为简体中文，同时
保持与原版一致的构建方式（macOS 与 Windows 均可编译）。

## 1. 目录与分支

| 项目 | 值 |
| --- | --- |
| 上游 | `https://github.com/can1357/oh-my-pi` |
| 初始基线 / 已同步版本 | `v19.4.9` / `v19.8.4` |
| 分支 | `zh-cn` |
| 词典 | `packages/coding-agent/src/i18n/zh-CN.json` |
| 抽取脚本 | `packages/coding-agent/scripts/i18n/extract-ui-strings.ts` |
| 渲染钩子 | `packages/tui/src/i18n.ts`、`packages/tui/src/node.ts` |

## 2. 工作原理（三层）

1. **渲染层钩子** `packages/tui/src/i18n.ts`
   - `setTranslator(fn)` 安装翻译函数，并用 reactive signal 递增版本号，使已解析
     的文本属性失效重绘。
   - `translateText(text)` 是唯一入口；TUI 包本身不持有词典。

2. **节点属性本地化** `packages/tui/src/node.ts`
   - `text` / `rule` 节点的 `text`、`spans` 走翻译。
   - 任意节点的 `label`、`detail`、`title`、`hint`、`caption`、`tooltip`、
     `placeholder`、`empty` 走翻译。
   - `item` 节点的 `value`（行尾状态文本）与 `picker` 的 `items`/`itemsAdd`
     （`label`/`detail`/`value`/`description`）走翻译，`id` 保持不变。
   - `term` 描述符里的 `label`/`detail`/`title`/`hint`/`head`/`notes`/`rows`/
     `labels` 走翻译（原生 Tern 覆盖层的行文案）。
   - **绝不翻译**：`editor`、`input`、`md`、`code`、`ansi`、`math`、`doc` 的
     `text`/`spans` —— 草稿、回答、代码与文件内容原样输出。

3. **主机词典** `packages/coding-agent/src/i18n/index.ts`
   - `t()`：精确匹配 → 去首尾空白匹配（保留空白）→ `hint - label` 两段 →
     `Label: state` 两段 → 数字/状态规则（如 `5 skills`、`context 2% used`）。
   - 语言解析优先级：`OMP_LANG` → `~/.omp/agent/config.yml` 的 `tui.language`
     （也接受顶层 `language`）→ 进程 locale 以 `zh` 开头 → 英文。
   - 启动时在 `packages/coding-agent/src/cli.ts` 中调用 `installI18n()`。

## 3. 语言设置

```bash
# 单次启动
OMP_LANG=zh-CN omp

# 持久化（设置界面：外观 → 显示 → 语言；或直接写配置）
omp config set tui.language zh-CN
```

配置文件位置：`~/.omp/agent/config.yml`。设置项 id 为 `tui.language`，取值
`zh-CN` 或 `en`，环境变量别名为 `OMP_LANG`。

## 4. 词典维护流程

```bash
cd packages/coding-agent

# 1) 重新抽取界面英文串（写入 src/i18n/ui-strings.json，已被 .gitignore 忽略）
bun scripts/i18n/extract-ui-strings.ts

# 2) 查看覆盖率与缺失清单（写入 src/i18n/untranslated.txt）
bun scripts/i18n/extract-ui-strings.ts --check
```

v19.8.4：**5196 / 5196，覆盖率 100%**。统计范围为界面、模式、命令行、配置、
命令、调试菜单及各域的 `settings.ts` 与 `*-settings.ts`。设置说明即使超过 220 个字符
或包含网址也计入统计。运行时拼接的文案和自定义绘制界面仍需单独验证。

新增英文文案后：

1. 运行 `--check`，从 `untranslated.txt` 取缺失项；
2. 在 `src/i18n/zh-CN.json` 中补充 `"英文": "中文"`（文件按 key 排序，UTF-8，无 BOM）；
3. 用 `python3 -c "import json;json.load(open('src/i18n/zh-CN.json'))"` 校验 JSON；
4. 再跑一次 `--check`，确认 100%。

动态文案（计数、百分比）不要逐条塞进词典，改在 `src/i18n/index.ts` 的 `RULES`
中加一条正则规则。

## 5. 自定义绘制界面的文案

少数界面不用节点属性绘制，而是自定义 painter 直接拼字符串（例如模型选择器
`src/ui/styles/pickers/model-hub.ts`）。这类文案要在 painter 里显式调用 `t()`，
新增界面时请注意：

- 纯节点属性渲染 → 无需改动，词典命中即可生效；
- `defineRolePainter` / `definePickerLook` 自定义绘制 → 用 `t("...")` 包裹字面量，
  或把文案交给节点属性。

已按此方式处理的界面（改动位置，便于后续跟随上游更新）：

- **设置窗口**：`ui/overlays/settings/settings.tsx` 对标签、描述、分组、页签、
  lead、`On/Off`、`default/none`、`Unlimited` 包 `t()`；分组名用独立命名空间
  `section:<英文名>`（`sectionLabel()`），避免与状态文案同词冲突
  （如 `Thinking` 状态是「思考中」，分组是「思考」）。新增分组时：
  在 `config/settings-defs.ts` 的 `TAB_GROUPS` 加词，再补 `section:<词>` 词条，
  `extract-ui-strings.ts` 会把它计入覆盖率。
- **设置行取值与菜单**：`packages/tui/src/term/painters/prefs-model.ts` 的
  `rowValue()` / `menuOptions()` 统一走 `translateText`，布尔值、`default`、
  枚举显示名（主题、输入框样式等）随词典本地化。
- **设置窗口页脚与预览标题**：`packages/tui/src/term/painters/prefs.ts`。
- **快捷键面板**：`ui/keys/hotkeys.ts`（Markdown 版）与
  `ui/overlays/panels/hotkeys-sheet.tsx`（原生表格版）。
- **搜索框前缀**：表单、MCP、OAuth、扩展、插件、选择卡等 `Search:` 均改为
  `t("Search:")`；`ui/styles/forms/field.ts` 的前缀识别正则同时接受
  `Search:` 与 `搜索：`。
- **欢迎页**：`ui/styles/welcome/welcome.ts` 的 `Tip:` 前缀；`ui/welcome/tips.txt`
  为中文提示文案（保留 `{key:...}`、`{tap:...}` 占位符与 `[NO-TERN]` 标记）。
- **通知条**：`ui/transcript/messages/notices.tsx` 的 `Warning/Error` 标签；
  `interactive-mode.ts` 的 `showStatus/showWarning/showError` 入口统一 `t()`
  后再展示。
- **自定义报告面板/链接浏览器/MCP 帮助**：`ui/styles/panels/report-panel.ts`、
  `ui/styles/pickers/link-browser.ts`、`modes/controllers/mcp-command-controller.ts`。
- **终端无关的提示**：`tui/src/node.ts` 的 `term` 描述符额外翻译
  `subtitle/step/footer`（安装向导的「设置第 N / M 步」与页脚按键说明）。

## 6. 不翻译的内容

- 用户草稿、命令输入、模型回答、代码块、文件内容、diff；
- 模型 id、提供方 id、路径、URL、环境变量名、命令名与参数；
- 日志与错误堆栈（面向开发者的诊断信息）。

## 7. 构建

### macOS / Linux

```bash
export PATH="$HOME/.bun/bin:$HOME/.cargo/bin:/opt/homebrew/bin:$PATH"
bun install --frozen-lockfile
bun run build:native            # 生成 packages/natives/native/pi_natives.<platform>.node
cd packages/coding-agent
bun run build                   # scripts/build-binary.ts
```

### Windows

原生插件必须与目标平台一致。二选一：

- 在 Windows 机器上执行 `bun install && bun run build:native && cd packages/coding-agent && bun run build`；
- 或在 macOS/Linux 上交叉编译二进制（需要对应平台的 `pi_natives.win32-*.node` 已放入
  `packages/natives/native/`）：

```bash
# 1) 在仓库根目录取两个架构的同版本官方原生插件
version="$(bun -p 'require("./packages/natives/package.json").version')"
tmp="$(mktemp -d)"
for arch in x64 arm64; do
  pkg="pi-natives-win32-$arch"
  curl -fsSL -o "$tmp/$arch.tgz" \
    "https://registry.npmjs.org/@oh-my-pi/$pkg/-/$pkg-$version.tgz" || exit 1
  tar -xzf "$tmp/$arch.tgz" -C "$tmp" "package/pi_natives.win32-$arch.node" || exit 1
  cp "$tmp/package/pi_natives.win32-$arch.node" packages/natives/native/
done

# 2) 交叉编译
cd packages/coding-agent
CROSS_TARGET=win32-x64   bun run build   # x64
CROSS_TARGET=win32-arm64 bun run build   # arm64
```

已实测产出：`dist/omp-win32-x64.exe`（PE32+ x86-64）与 `dist/omp-win32-arm64.exe`
（PE32+ AArch64）。`.node` 与 `dist/` 都在 `.gitignore` 中，请勿提交这些大文件。

`scripts/build-binary.ts` 已内置 Windows 目标映射（`bun-windows-x64-baseline`、
`bun-windows-arm64`），`scripts/windows-branding.ts` 负责 exe 品牌信息，请勿删除。

## 8. 排障

- **无 GUI 的 SSH / pty 会话卡在 `discoverAuthStorage`**：首次运行会访问系统钥匙串，
  没有图形会话时可能一直等待。用 `OMP_AUTH_ENCRYPT=off` 跳过加密存储，或先在桌面
  终端完成一次启动。
- **中文没生效**：确认 `OMP_LANG=zh-CN` 或 `tui.language`；`omp --version` 不渲染
  TUI，无法用于验证。
- **个别界面仍是英文**：多为自定义 painter 直接拼接的字符串，按第 5 节处理。

## 9. 回归检查

```bash
cd packages/coding-agent
bun test test/i18n/render.test.tsx test/modes/components/settings-layout.test.ts test/ui/tools/eval.test.ts
bun check --no-script -p tsconfig.json
```
