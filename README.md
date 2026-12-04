# myGMjs

个人维护的浏览器用户脚本（Userscript）集合，主要面向桌面端 **Firefox + Tampermonkey** 与移动端 **iOS Safari Userscripts**。

- **仓库地址**：https://github.com/beckyeeky/myGMjs
- **分发方式**：根目录所有脚本均为单文件分发，内置指向 `main` 分支的 `@updateURL` / `@downloadURL`，点击下方 Raw 安装链接即可直接安装并自动更新。

## 快速安装

1. **安装脚本管理器**：
   - 桌面端：推荐 [Tampermonkey](https://www.tampermonkey.net/)（Firefox / Chrome）或 [Violentmonkey](https://violentmonkey.github.io/)。
   - iOS Safari：在 App Store 安装 [Userscripts](https://apps.apple.com/us/app/userscripts/id1463298887)（适用于标注 `iOS Safari` 的脚本及 [`Open-In-Live-Container/`](./Open-In-Live-Container/README.md)）。
2. **安装脚本**：点击下方表格中的 **安装** 链接，在弹出的脚本管理器界面确认安装。
3. **自动更新**：安装完成后，`@updateURL` / `@downloadURL` 会自动跟随本仓库 `main` 分支更新。

## X (Twitter) 增强脚本

根目录下的 5 个 X 脚本已完成去重整合与职责隔离，可安全同时启用，互不抢占 Hook 或破坏样式。

| 脚本 | 版本 | 协议 | 匹配站点 | 功能概述 | 安装 |
|---|---|---|---|---|---|
| [`X Enhancement Suite.user.js`](./X%20Enhancement%20Suite.user.js)<br>X (Twitter) 综合增强套件 | `1.2.0` | `MIT` | `x.com`, `twitter.com`, `pro.twitter.com` | 时间线加宽 / 靠左对齐（极简阅读激活时自动退让）、隐藏侧边栏 / 顶栏 / 悬浮抽屉、媒体过滤按钮样式优化、右侧悬停大图预览、推文影棚级截图（无 iframe 高分 SVG 渲染、自动拉取原图/高清头像、2×/3× 倍率可选、智能收窄竖图/长窄媒体与纯文字宽卡片并等比放大、8 套视觉背景含多球径向流光 / 磨砂玻璃边框 / 推文智能取色 / 可选 `@作者` 角标、保留互动数据、默认 JPG 90% 导出）、镜屿 Telegram Bot 发送按钮，以及极简阅读模式切换/设置桥接入口；全部功能可在 `⚙️ X 综合增强套件设置` 中独立开关。 | [安装](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Enhancement%20Suite.user.js) |
| [`X Minimal Reading Mode.user.js`](./X%20Minimal%20Reading%20Mode.user.js)<br>X 极简阅读模式 (x–minimal) | `1.0.4-mygmjs.1` | `GPL-3.0-only` | `x.com`, `twitter.com`, `pro.x.com`, `pro.twitter.com` | [`os6/x-minimal`](https://github.com/os6/x-minimal) 的 Firefox + Tampermonkey 独立防冲突适配版（`@grant none` 主世界运行，源码补丁见 [`patches/x-minimal-firefox-userscript.patch`](./patches/x-minimal-firefox-userscript.patch)）：单栏安静阅读排版、文字替代图标、`Ctrl+K` 命令面板与 `Alt+Shift+R` 开关，自动跳过 `[data-rx-ignore]` 注入节点、让位 Grok 自动翻译并可通过 Suite 面板联动切换。 | [安装](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Minimal%20Reading%20Mode.user.js) |
| [`Twitter X Original Image Links.user.js`](./Twitter%20X%20Original%20Image%20Links.user.js)<br>Twitter/X - Clickable Original Images | `5.0.2` | `AGPL-3.0-or-later` | `x.com`, `twitter.com`, `pbs.twimg.com/media/*`（排除 `/settings*`） | 中键点击推文图片直达原图（`4096x4096` + `webp` 真实格式探测，避免 404 或缩水）并显示未裁剪缩略图，兼容新版 ScrollSnap 轮播布局。 | [安装](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Twitter%20X%20Original%20Image%20Links.user.js) |
| [`X Grok Visible Translator Patch.user.js`](./X%20Grok%20Visible%20Translator%20Patch.user.js)<br>X Grok 自动中文翻译（原生优先） | `1.1.1` | `MIT` | `x.com`, `twitter.com`, `grok.com` | 仅翻译视口内可见推文（优先使用 X 原生翻译控件），并统一改写 `/2/grok/translation.json` 请求的 `dst_lang` 目标语言（快捷键 `Alt+Shift+G` 打开设置）。 | [安装](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Grok%20Visible%20Translator%20Patch.user.js) |
| [`X Image Waterfall.user.js`](./X%20Image%20Waterfall.user.js)<br>X 图片瀑布流画廊（稳定布局 + 自动加载） | `0.10.0` | `MIT` | `x.com`, `twitter.com` | 聚合当前 X 时间线图片为稳定瀑布流画廊（同推文多图同行拼接、Shadow DOM 彻底隔绝极简阅读全局样式），支持自动滚动加载与图片上限设置，通过 [`dist/x-like-adapter.js`](./dist/x-like-adapter.js) 提供按需 GraphQL Like 快捷按钮且不拦截 X 启动请求。 | [安装](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Image%20Waterfall.user.js) |

### 职责边界与防冲突说明

- `X Grok Visible Translator Patch.user.js`：独占唯一的 `@run-at document-start` 网络 Hook（`/2/grok/translation.json`，`@grant none` 以保证 Firefox Xray 安全）。
- `X Minimal Reading Mode.user.js`：独占 `@run-at document-start` `@grant none` 页面主世界 `Element.prototype.setAttribute` 标记者，跳过 `[data-rx-ignore]` 节点并在检测到 `data-x-grok-translator-ready="1"` 时让位 Grok 自动翻译。
- `X Enhancement Suite.user.js`：独占统一共享样式表（`#x-suite-style`，极简阅读激活时布局规则自动退让）与推文操作栏 `MutationObserver`（提供 `x-minimal:toggle` / `x-minimal:open-settings` 桥接入口）。
- `Twitter X Original Image Links.user.js`：独占 `pbs.twimg.com/media/` 原图 URL 解析（`data-x-orig-image-url`）与缩略图去裁剪。
- `X Image Waterfall.user.js`：运行于 `document-idle`，UI 封装在 `#minis-x-waterfall-host` Shadow DOM（`data-rx-ignore="1"`）内并对外同步 `data-x-waterfall-open="1"`，防止被极简阅读样式误伤或快捷键冲突。

## 其他实用脚本

| 脚本 | 版本 | 匹配站点 | 功能概述 | 安装 |
|---|---|---|---|---|
| [`bilibili-comment-export-markdown-ios.user.js`](./bilibili-comment-export-markdown-ios.user.js)<br>B站评论导出 Markdown（iOS Safari） | `1.0.0` | `bilibili.com/video/*`, `bilibili.com/list/*` | 导出当前 B 站视频全部评论及楼中楼为 Markdown；针对 iPhone / iPad Safari 优化，优先调出系统分享 / 存储。 | [安装](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/bilibili-comment-export-markdown-ios.user.js) |
| [`FF14 Equipment Term Translator.user.js`](./FF14%20Equipment%20Term%20Translator.user.js)<br>FF14 Equipment Term Translator | `1.4` | `ff14-fc.com/*` | 基于 `localStorage` 与 `MutationObserver` 将 FF14 日文装备术语自动翻译为中文。 | [安装](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/FF14%20Equipment%20Term%20Translator.user.js) |
| [`Replace na.finalfantasyxiv.com with jp.finalfantasyxiv.com.user.js`](./Replace%20na.finalfantasyxiv.com%20with%20jp.finalfantasyxiv.com.user.js)<br>Replace na.finalfantasyxiv.com with jp.finalfantasyxiv.com | `1.0` | `ffxiv.eorzeacollection.com/*` | 将 Eorzea Collection 页面中的 `na.finalfantasyxiv.com` 链接自动替换为 `jp.finalfantasyxiv.com`。 | [安装](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Replace%20na.finalfantasyxiv.com%20with%20jp.finalfantasyxiv.com.user.js) |
| [`Google Sheets HTML View Class Remover.user.js`](./Google%20Sheets%20HTML%20View%20Class%20Remover.user.js)<br>Google Sheets HTML View Class Remover | `1.0` | `docs.google.com/spreadsheets/d/*/htmlview*` | 移除 Google Sheets HTML 视图中禁止选中的特定 class，恢复文本选择与复制。 | [安装](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Google%20Sheets%20HTML%20View%20Class%20Remover.user.js) |

## 合并子项目

以下两个独立仓库已保留完整 git 提交历史合并至本仓库子目录，详细说明与安装链接请查看各自 README：

- [`AI-Chat-Export/`](./AI-Chat-Export/README.md)：Gemini (`v3.1.0`) 与 Grok (`v1.1.0`) 对话一键导出脚本（`gemini-chat-copier.user.js`、`grok-chat-copier.user.js`），支持导出 Markdown / HTML / JSON / Text / PNG。
- [`Open-In-Live-Container/`](./Open-In-Live-Container/README.md)：iOS Safari 自动跳转 Live Container（Twitter/X、Apollo/Reddit、YouTube、Instagram、Spotify）及 PixEz（Pixiv）的增强版脚本集合，已补齐 SPA 路由支持。

## 目录结构

- 根目录 `*.user.js`：9 个主力单文件用户脚本（5 个 X 脚本 + 4 个其他常用脚本）。
- [`patches/`](./patches/)：第三方 GPL/AGPL 兼容改造对应的完整源码补丁（如 [`patches/x-minimal-firefox-userscript.patch`](./patches/x-minimal-firefox-userscript.patch)）。
- [`dist/`](./dist/)：通过 `@require` 复用的共享辅助模块（如 [`dist/x-like-adapter.js`](./dist/x-like-adapter.js)）。
- [`AI-Chat-Export/`](./AI-Chat-Export/README.md)：AI 对话导出子项目。
- [`Open-In-Live-Container/`](./Open-In-Live-Container/README.md)：iOS Safari App 跳转子项目。
- [`archive/`](./archive/)：已被整合或冻结的旧版脚本备份（保留 git 历史，本地开发服务器默认忽略此目录）。
- [`scripts/dev-server.mjs`](./scripts/dev-server.mjs)：零依赖本地 HTTP 热重载开发服务器（Node.js 内置模块实现）。
- [`tests/`](./tests/README.md)：离线 Node / jsdom 回归测试套件。

## 已归档 / 替代脚本

旧版功能重叠或已冻结的脚本已移至 [`archive/`](./archive/)（保留完整 git 历史）：

| 归档脚本 | 替代脚本 |
|---|---|
| `archive/Twitter Advanced Element Remover.user.js` | [`X Enhancement Suite.user.js`](./X%20Enhancement%20Suite.user.js) |
| `archive/X Force Left.user.js` | [`X Enhancement Suite.user.js`](./X%20Enhancement%20Suite.user.js) |
| `archive/Twitter Media Filter Button Style Patch.user.js` | [`X Enhancement Suite.user.js`](./X%20Enhancement%20Suite.user.js) |
| `archive/X Preview.user.js` | [`X Enhancement Suite.user.js`](./X%20Enhancement%20Suite.user.js) |
| `archive/Twitter Screenshot Button.user.js` | [`X Enhancement Suite.user.js`](./X%20Enhancement%20Suite.user.js) |
| `archive/X Jingyu Telegram Bot.user.js` | [`X Enhancement Suite.user.js`](./X%20Enhancement%20Suite.user.js) |
| `archive/grok-auto-translate-lang.user.js` | [`X Grok Visible Translator Patch.user.js`](./X%20Grok%20Visible%20Translator%20Patch.user.js) |
| `archive/Change Image Quality to Orig.user.js` | [`Twitter X Original Image Links.user.js`](./Twitter%20X%20Original%20Image%20Links.user.js)（`4096x4096` + `webp` 探测） |
| `archive/X Image Waterfall Classic.user.js` | [`X Image Waterfall.user.js`](./X%20Image%20Waterfall.user.js)（旧版已冻结） |

## 本地调试与测试

### Firefox + Tampermonkey 热重载调试

在仓库根目录启动零依赖开发服务器（默认监听 `http://127.0.0.1:8787/`，可通过 `HOST` / `PORT` 环境变量覆盖）：

```sh
node scripts/dev-server.mjs
```

1. 在 Firefox 中打开 `http://127.0.0.1:8787/`。
2. 在 Tampermonkey **设置**（配置模式切换为「高级 / Advanced」）→ **外部（Externals）** 中，将 **更新间隔（Update Interval）** 设为 **总是（Always）**。
3. 支持两种调试安装方式（均采用单次 `@require /bundle.js` 合并内联 `dist/` 依赖，并启用 `ETag + 304` 加速未改动脚本的刷新）：
   - **单脚本**：点击对应脚本的 **Install [DEV]**。
   - **多脚本合并（推荐）**：在页面顶部 **Bundle Builder** 勾选多个脚本（或使用预设如 **X 套件**），点击 **Install [DEV Bundle]** 一次安装，减少反复切换与请求次数。（注意：`X Grok Visible Translator Patch.user.js` 与 `X Minimal Reading Mode.user.js` 依赖 `@grant none` hook 页面主世界，建议单独安装为 `[DEV]`。）
4. 调试期间在 Tampermonkey 中停用对应脚本的正式版以免重复执行；修改本地文件后直接刷新目标网页即可生效。
5. 在目标网页 DevTools 控制台输入 `mygmjs()` 可查看当前页面已加载脚本、状态与实时 `@version`（支持 `mygmjs.all()`、`mygmjs.versions()`、`mygmjs.help()`）。

### 语法检查与离线回归测试

修改任意脚本后，可先执行语法检查：

```sh
node --check "<script>.user.js"
```

离线回归测试基于 Node.js 22.13+ 与 jsdom（测试范围与宿主限制详见 [`tests/README.md`](./tests/README.md)）：

```sh
cd tests
npm install --ignore-scripts
npm test
```

## 来源、致谢与协议

- 本仓库默认不包含第三方已公开发布且有稳定上游维护者的镜像脚本，仅维护个人自用脚本、整合套件及特定兼容性 Fork。
- `X Enhancement Suite.user.js`（MIT）：整合个人布局 / 操作栏增强工具，并包含 `@pueka_3` 的 `X Preview`（MIT）与 `jingyu` 的 `X Jingyu Telegram Bot`。
- `Twitter X Original Image Links.user.js`（AGPL-3.0-or-later）：基于 `marp` 的 [GreasyFork 脚本 376120](https://greasyfork.org/scripts/376120) 制作的兼容性更新版，用于适配新版 X ScrollSnap 轮播布局。
- `X Grok Visible Translator Patch.user.js`（MIT）：[`llpgf/x-grok-visible-translate`](https://github.com/llpgf/x-grok-visible-translate) 的活跃 Fork，保留原作者署名、上游仓库引用与 MIT 协议并继续维护兼容更新。
- `X Minimal Reading Mode.user.js`（GPL-3.0-only）：[`os6/x-minimal`](https://github.com/os6/x-minimal)（Cody Collier）的 Firefox / Tampermonkey 用户脚本适配版，保留原作者署名、上游仓库引用与 `GPL-3.0-only` 协议，并在 [`patches/x-minimal-firefox-userscript.patch`](./patches/x-minimal-firefox-userscript.patch) 中提供对应源码补丁。
- **License**：仓库整体采用 **MIT** 协议（见 [`LICENSE`](./LICENSE)），个别脚本的协议以其文件头部的 `@license` 声明为准。
