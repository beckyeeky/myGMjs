# AI Chat Export

> 一键导出 **Google Gemini** / **Grok** 对话为 Markdown / HTML / JSON / Text / PNG 的油猴脚本

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Gemini](https://img.shields.io/badge/Gemini-v3.1.0-blue.svg)](https://github.com/beckyeeky/AI-Chat-Export)
[![Grok](https://img.shields.io/badge/Grok-v1.1.0-orange.svg)](https://github.com/beckyeeky/AI-Chat-Export)

本地处理、无后端、不上传对话数据。UI 与功能对齐：顶部工具栏、格式切换、复制/下载、截图、预览、设置面板、快捷键。

| 平台 | 脚本 | 匹配域名 |
|------|------|----------|
| **Gemini** | [`gemini-chat-copier.user.js`](./gemini-chat-copier.user.js) | `gemini.google.com` |
| **Grok** | [`grok-chat-copier.user.js`](./grok-chat-copier.user.js) | `grok.com` / `grok.x.ai` / `x.com/i/grok` |

---

## 安装

### 1. 安装脚本管理器

任选其一：

- **[Tampermonkey](https://www.tampermonkey.net/)**（推荐）
- [Violentmonkey](https://violentmonkey.github.io/)
- [Greasemonkey](https://www.greasespot.net/)

### 2. 安装脚本

**方式 A — 直接安装（推荐）**

- [安装 Gemini 脚本](https://raw.githubusercontent.com/beckyeeky/AI-Chat-Export/main/gemini-chat-copier.user.js)
- [安装 Grok 脚本](https://raw.githubusercontent.com/beckyeeky/AI-Chat-Export/main/grok-chat-copier.user.js)

**方式 B — 手动安装**

1. 打开对应 `.user.js` 文件
2. 全选复制
3. 在脚本管理器中新建脚本并粘贴保存

### 3. 使用

1. 打开 [Gemini](https://gemini.google.com/app) 或 [Grok](https://grok.com) 任意对话
2. 页面顶部中央会出现按钮栏：

   ```
   [Markdown ▼] [📋 Copy] [💾 Save] [📷] [👁] [⚙️]
   ```

3. 选择导出格式，点击 **Copy** 或 **Save** 即可

---

## 功能一览

### 导出格式

| 格式 | 说明 | 扩展名 |
|------|------|--------|
| **Markdown** | 干净的 Markdown，支持 YAML front matter | `.md` |
| **HTML** | 独立 HTML 文件，内联 CSS，明暗色自适应 | `.html` |
| **JSON** | 结构化数据，每条消息含 `index` / `role` / `content` | `.json` |
| **Text** | 纯文本，`User:` / `Gemini|Grok:` 分隔 | `.txt` |
| **PNG** | 截图保存完整对话（基于 html2canvas） | `.png` |

### 核心特性

- **自动滚动加载** — 导出前自动向上滚动，尽量加载完整历史
- **LaTeX 公式保留** — 从 KaTeX `annotation` 提取原始公式 → `$...$` / `$$...$$`
- **代码块语言标注** — 自动识别语言并写入围栏
- **引用标记清理** — 可选清理 cite / 脚注残留
- **YAML Front Matter** — Markdown 头部元数据
- **预览** — 导出前确认内容
- **设置持久化** — `GM_setValue` / `localStorage`
- **黑白主题适配** — 自动检测页面主题/背景亮度并实时跟随切换，支持手动指定浅色/深色
- **快捷键** — `Ctrl/Cmd + Shift + C` 复制，`Ctrl/Cmd + Shift + S` 下载

### 设置面板

| 设置项 | 说明 | 默认值 |
|--------|------|--------|
| 主题模式 | 自动（跟随页面）/ 浅色 / 深色 | 自动 |
| 导出格式 | Markdown / HTML / JSON / Text | Markdown |
| 文件名格式 | `{title}` `{date}` `{timestamp}` | `{date}_{title}` |
| Q / A 标签 | Markdown 分节标题 | `## 🧑 Q:` / `## 🤖 A:` |
| YAML Front Matter | Markdown 元数据 | 开 |
| 清理引用标记 | 移除引用残留 | 开 |
| 自动滚动加载 | 导出前滚动加载历史 | 开 |
| 包含元数据 | 时间 / URL / 消息数 | 开 |
| 导出前预览 | 先预览再复制/下载 | 关 |

---

## 平台说明

### Gemini

适配 2025–2026 Gemini 网页 DOM：

```
.conversation-container
  ├─ user-query → div.query-text
  └─ model-response → message-content → div.markdown.markdown-main-panel
```

已知限制：

- Canvas 独立组件暂不支持
- 图片保留 URL 引用，不内联 base64
- 音频/视频不处理

### Grok

匹配：

- `https://grok.com/*`
- `https://grok.x.ai/*`
- `https://x.com/i/grok*`
- `https://twitter.com/i/grok*`

DOM 识别优先顺序（与开源导出脚本实测一致）：

```
div[id^="response-"] | .message-bubble | .message-row
  └─ .response-content-markdown | .prose | .markdown | .whitespace-pre-wrap
```

角色判定：

- `items-end` / 用户气泡样式 → User
- `items-start` / `.response-content-markdown` / 代码块等 → Grok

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
git clone https://github.com/beckyeeky/AI-Chat-Export.git
```

修改对应 `.user.js` 后，在脚本管理器中重新加载即可，无需构建。

调试建议：打开浏览器控制台，过滤 `🧊 [GeminiCopier]` 或 `🚀 [GrokCopier]`。

---

## Roadmap

- [x] Grok 平台支持
- [ ] ChatGPT / Claude 等同风格脚本
- [ ] 选择性导出（勾选消息）
- [ ] 对话大纲面板（搜索 + 导航）
- [ ] 图片内联 base64
- [ ] YAML 自定义字段

---

## License

[MIT](https://opensource.org/licenses/MIT)

---

如果有帮助，欢迎 Star ⭐
