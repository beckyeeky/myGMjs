# AI Chat Export

> 一键导出 **Google Gemini** / **Grok** 对话为 Markdown / HTML / JSON / Text / PNG 的油猴脚本

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Gemini](https://img.shields.io/badge/Gemini-v3.5.0-blue.svg)](https://github.com/beckyeeky/myGMjs/tree/main/AI-Chat-Export)
[![Grok](https://img.shields.io/badge/Grok-v1.5.0-orange.svg)](https://github.com/beckyeeky/myGMjs/tree/main/AI-Chat-Export)

本地处理、无后端、不上传对话数据。UI 与功能对齐：顶部工具栏、格式切换、复制/下载、对话大纲与选择性导出、截图、预览、设置面板、快捷键。

| 平台 | 脚本 | 匹配域名 |
|------|------|----------|
| **Gemini** | [`gemini-chat-copier.user.js`](./gemini-chat-copier.user.js) | `gemini.google.com` |
| **Grok** | [`grok-chat-copier.user.js`](./grok-chat-copier.user.js) | `grok.com` / `grok.x.ai` / `x.com/i/grok` / `twitter.com/i/grok` |

---

## 安装

### 1. 安装脚本管理器

任选其一：

- **[Tampermonkey](https://www.tampermonkey.net/)**（推荐）
- [Violentmonkey](https://violentmonkey.github.io/)
- [Greasemonkey](https://www.greasespot.net/)

### 2. 安装脚本

**方式 A — 直接安装（推荐）**

- [安装 Gemini 脚本](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/AI-Chat-Export/gemini-chat-copier.user.js)
- [安装 Grok 脚本](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/AI-Chat-Export/grok-chat-copier.user.js)

**方式 B — 手动安装**

1. 打开对应 `.user.js` 文件
2. 全选复制
3. 在脚本管理器中新建脚本并粘贴保存

### 3. 使用

1. 打开 [Gemini](https://gemini.google.com/app) 或 [Grok](https://grok.com) 任意对话
2. 页面顶部中央默认显示贴顶小把手（悬停自动展开，移开自动隐藏）：

   ```
   [Markdown ▼] [📋 Copy] [💾 Save] [☰] [📷] [👁] [⚙️] [📌/▲]
   ```

3. 选择导出格式，点击 **Copy** 或 **Save** 导出完整对话，点击大纲图标 **☰** 按关键字搜索、跳转并勾选部分轮次选择性导出；导出进行中可在顶部进度条点击「取消」或按 `Esc` 中断并恢复滚动位置；点击右侧按钮可在自动隐藏 → 固定展开 → 手动折叠 → 恢复自动隐藏之间可逆切换

---

## 功能一览

### 导出格式

| 格式 | 说明 | 扩展名 |
|------|------|--------|
| **Markdown** | 干净的 Markdown，支持 YAML front matter | `.md` |
| **HTML** | 独立 HTML 文件，内联 CSS，明暗色自适应 | `.html` |
| **JSON** | 结构化数据，每条消息含 `index` / `role` / `content`（开启思考过程导出且存在推理内容时含 `thinking`） | `.json` |
| **Text** | 纯文本，`User:` / `Gemini|Grok:` 分隔 | `.txt` |
| **PNG** | 截图保存完整对话（基于 html2canvas，长对话按轮次自动分段导出并替换 CORS 受限图片） | `.png` |

### 核心特性

- **统一导出任务控制与取消** — 复制、下载、大纲加载、截图与预览互斥保护；进度条内置「取消」按钮并支持按 `Esc` 中断任务与恢复滚动位置，SPA 路由切换时自动静默取消，所有弹窗支持 `Esc` 关闭并清理监听
- **自动滚动加载** — 导出前自动向上滚动，尽量加载完整历史
- **对话大纲与选择性导出** — 搜索过滤对话轮次、一键跳转定位原消息，勾选子集后复制/下载/预览（支持 MD / HTML / JSON / Text）
- **LaTeX 公式保留** — 从 KaTeX `annotation` 提取原始公式 → `$...$` / `$$...$$`
- **代码块语言标注** — 自动识别语言并写入围栏
- **引用标记清理** — 可选清理 cite / 脚注残留
- **思考过程导出** — 可选保留 Gemini Thinking / Grok Think Mode 推理过程（Markdown / HTML 折叠块、JSON `thinking` 字段、纯文本 `[Thinking]` 区块）
- **YAML Front Matter 与平台元数据对齐** — Markdown / JSON / Text 统一包含 `platform` 字段（如 `platform: Gemini`）与明暗主题基线对齐
- **预览** — 导出前确认内容
- **设置持久化** — `GM_setValue` / `localStorage`
- **黑白主题适配** — 自动检测页面主题/背景亮度并实时跟随切换，支持手动指定浅色/深色
- **工具栏自动隐藏、可逆固定与无障碍** — 默认贴顶显示 28px 高可读 `Export` 把手（支持悬停、点击及键盘焦点展开），支持自动隐藏 → 固定展开 → 手动折叠 → 恢复自动隐藏的完整循环；窄屏自动换行，全部控件配备 `aria-label` 与 `:focus-visible` 焦点样式
- **快捷键** — `Ctrl/Cmd + Shift + C` 复制，`Ctrl/Cmd + Shift + S` 下载，`Esc` 关闭弹窗或取消运行中的导出任务

### 设置面板

| 设置项 | 说明 | 默认值 |
|--------|------|--------|
| 主题模式 | 自动（跟随页面）/ 浅色 / 深色 | 自动 |
| 工具栏显示模式 | 自动隐藏（顶部悬停展开）/ 手动折叠 / 常驻展开 | 自动隐藏 |
| 导出格式 | Markdown / HTML / JSON / Text | Markdown |
| 文件名格式 | `{title}` `{date}` `{timestamp}` | `{date}_{title}` |
| Q / A 标签 | Markdown 分节标题 | `## 🧑 Q:` / `## 🤖 A:` |
| YAML Front Matter | Markdown 元数据 | 开 |
| 清理引用标记 | 移除引用残留 | 开 |
| 自动滚动加载 | 导出前滚动加载历史 | 开 |
| 包含元数据 | 时间 / URL / 消息数 | 开 |
| 包含思考过程 | 导出 Gemini Thinking / Grok Think Mode 推理过程 | 开 |
| 导出前预览 | 先预览再复制/下载 | 关 |

---

## 平台说明

### Gemini

适配 2025–2026 Gemini 网页 DOM（支持 `/app`、多账号 `/u/*/app`、`/gem/*` 及 `/share/*`）：

```
.conversation-container
  ├─ user-query → div.query-text / p.query-text-line
  └─ model-response → message-content → div.markdown.markdown-main-panel
```

已知限制：

- `https://gemini.google.com/agent`（及 `/u/*/agent`）子页面暂不启用（已通过 `@exclude` 与运行时路由守卫排除）
- Canvas 独立组件暂不支持
- 图片保留 URL 引用，不内联 base64
- 音频/视频不处理

### Grok

匹配：

- `https://grok.com/*`
- `https://grok.x.ai/*`
- `https://x.com/i/grok*`
- `https://twitter.com/i/grok*`

DOM 识别优先顺序（兼容 2026 Grok StyleX DOM 与历史 Tailwind 结构）：

```
div[id^="response-"] | [data-message-bubble] | .message-bubble | .message-row
  └─ .response-content-markdown | [data-message-bubble] | .prose | .markdown | .whitespace-pre-wrap
```

角色判定：

- `[data-user-message-row]` / `[data-testid="user-message"]` / `items-end` → User
- `[data-testid="assistant-message"]` / `items-start` / `.response-content-markdown` → Grok
- 自动过滤 `[data-no-copy]` / `[data-copy-skip]`（如隐藏的 `You`/`Grok` 标题与内联引用芯片）及 `hidden` 占位行；在 `x.com` / `twitter.com` SPA 离开 `/i/grok` 时自动卸载工具栏

参考实现（选择器与平台兼容思路）：

- [OmniChat Exporter](https://greasyfork.org/en/scripts/567743-omnichat-exporter-export-any-ai-chat-instantly)
- [Enhanced Grok Export](https://github.com/iikoshteruu/enhanced-grok-export)
- [RevivalStack AI Chat Exporter](https://github.com/revivalstack/ai-chat-exporter)

已知限制：

- Grok 前端频繁改版，极端主题 / DeepSearch 复杂引用可能需再适配
- 虚拟长列表依赖自动滚动，极长对话请确认顶部历史已加载
- 生成图片多为外链 URL

---

## 依赖

| 库 | 用途 |
|----|------|
| [Turndown](https://github.com/mixmark-io/turndown) 7.2.0 | HTML → Markdown |
| [turndown-plugin-gfm](https://github.com/mixmark-io/turndown-plugin-gfm) 1.0.2 | GFM 表格等 |
| [html2canvas](https://github.com/niklasvh/html2canvas) 1.4.1 | PNG 截图 |

通过 `@require` CDN 加载，不上传聊天内容。

---

## 开发

```bash
git clone https://github.com/beckyeeky/myGMjs.git
```

修改对应 `.user.js` 后，在脚本管理器中重新加载即可，无需构建。

调试建议：打开浏览器控制台，过滤 `🧊 [GeminiCopier]` 或 `🚀 [GrokCopier]`。

---

## Roadmap

- [x] Grok 平台支持
- [ ] ChatGPT / Claude 等同风格脚本
- [x] 选择性导出（勾选消息）
- [x] 对话大纲面板（搜索 + 导航）
- [ ] 图片内联 base64
- [ ] YAML 自定义字段

---

## License

[MIT](https://opensource.org/licenses/MIT)

---

如果有帮助，欢迎 Star ⭐
