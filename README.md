# myGMjs

面向 **Firefox + Tampermonkey** 和 **iOS Safari + Userscripts** 的用户脚本集合，包含 X 阅读与媒体工具、Threads 推送、B 站评论导出、AI 对话导出、iOS Safari 跳转和 FF14 辅助工具。

## 安装

1. 桌面端安装 Tampermonkey（Firefox 或 Chrome），也可使用 Violentmonkey。iPhone 和 iPad 安装 Userscripts。 [Tampermonkey](https://www.tampermonkey.net/) · [Violentmonkey](https://violentmonkey.github.io/) · [iOS Userscripts](https://apps.apple.com/us/app/userscripts/id1463298887)
2. 在下方找到所需脚本，点击 **安装**，然后在脚本管理器中确认。iOS Safari 可从标注 iOS 的脚本和 Safari 跳转子项目开始。
3. 根目录脚本通过 GitHub Raw 单文件分发。脚本管理器按脚本头部的更新地址从 `main` 分支获取更新。

## X（Twitter）

以下脚本均支持 `x.com`、`twitter.com`、`pro.x.com` 和 `pro.twitter.com`。简表后的说明列出了快捷键和额外匹配站点。

| 脚本 | 用途 | 安装 |
| --- | --- | --- |
| [综合增强套件](./X%20Enhancement%20Suite.user.js) | 调整布局、预览大图、导出推文截图 | [安装](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Enhancement%20Suite.user.js) |
| [极简阅读模式](./X%20Minimal%20Reading%20Mode.user.js) | 单栏阅读、文字按钮和命令面板 | [安装](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Minimal%20Reading%20Mode.user.js) |
| [原图直链](./Twitter%20X%20Original%20Image%20Links.user.js) | 中键打开原图，显示未裁剪缩略图 | [安装](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Twitter%20X%20Original%20Image%20Links.user.js) |
| [Grok 自动翻译](./X%20Grok%20Visible%20Translator%20Patch.user.js) | 优先用 X 原生控件翻译可见推文 | [安装](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Grok%20Visible%20Translator%20Patch.user.js) |
| [图片瀑布流](./X%20Image%20Waterfall.user.js) | 浏览当前时间线图片，自动滚动加载 | [安装](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Image%20Waterfall.user.js) |

- **综合增强套件**支持时间线加宽与靠左、隐藏界面组件、媒体筛选按钮样式调整、悬停预览和镜屿 Telegram Bot 发送（设置内嵌凭据卡片，无阻塞 `alert`/`prompt`）。截图支持预览弹窗、复制到剪贴板、2× 与 3× 导出、`@handle-tweetId.ext` 文件名、高清媒体、互动数据、背景和作者角标。设置支持明暗自适应、JSON 备份/导入和两步内联重置确认，并附带可交互状态提示。功能可在套件设置中单独开关。
- **极简阅读模式**用 `Ctrl+K` 打开命令面板，用 `Alt+Shift+R` 切换，也可从综合增强套件的设置进入。命令面板提供「切换账号」与栏宽预设，支持 `Esc` 和遮罩关闭；媒体灯箱保留可用，并在套件或瀑布流弹窗打开时自动让出快捷键。关闭后恢复页面样式与浏览器滚动条风格；经典版 X 的原始明暗模式会保留到关闭时恢复。
- **原图直链**兼容 ScrollSnap 图片轮播，会探测 `4096x4096` 尺寸和 WebP 格式。另匹配 `pbs.twimg.com/media/*`，在 X 和 Twitter 上排除 `/settings*`。
- **Grok 自动翻译**可用 `Alt+Shift+G` 打开设置，支持实时切换翻译目标语言并重新翻译可见推文、自动翻译开关，以及带本地化原因提示（限流 / 鉴权 / 5xx / 网络错误）的手动重试。也匹配 `grok.com`。
- **图片瀑布流**把同一条推文的多张图片排在同一行，支持设置图片上限、原图灯箱（触控滑动、`Z`/Space 缩放、平移、单/多图下载）、画廊内快速点赞，以及一键推送至镜屿 Telegram Bot（优先经套件桥接，缺失时独立回退发送）。

<details>
<summary>X 脚本如何配合运行</summary>

- 极简阅读模式启用后，综合增强套件会让出重叠的布局样式。套件负责维护 `#x-suite-style`、监听推文操作栏，并通过 `x-minimal:toggle` 和 `x-minimal:open-settings` 与阅读模式联动。当套件弹窗（`#x-suite-overlay` / `#x-suite-preview-overlay`）或瀑布流（`#minis-x-waterfall-host`）处于打开状态时，阅读模式会主动让出 `Alt+Shift+R` 等冲突快捷键。
- Grok 自动翻译在 `document-start` 拦截 `/2/grok/translation.json`，设置 `dst_lang`。极简阅读模式在同一阶段通过 `Element.prototype.setAttribute` 标记节点，跳过 `[data-rx-ignore]` 子树，并在发现 `data-x-grok-translator-ready="1"` 时把自动翻译交给 Grok 脚本。两者均使用 `@grant none`。
- 原图脚本负责解析媒体原图地址并通过 `data-x-orig-image-url` 提供给其他功能。图片瀑布流在 `document-idle` 启动，界面封装在独立的 Shadow DOM 中，并同步 `data-x-waterfall-open="1"`；推送至镜屿 Telegram Bot 时优先通过事件桥接复用套件配置。点赞功能由共享适配器提供。 [点赞适配器](./dist/x-like-adapter.js)

</details>

## 其他脚本

| 脚本 | 用途 | 安装 |
| --- | --- | --- |
| [Threads 镜屿 TG Bot](./Threads%20Jingyu%20Telegram%20Bot.user.js) | 在 Threads 串文底部添加发送到镜屿 Telegram Bot 的按钮，支持渐进式设置面板（连接测试、URL 校验与保存后续发）、触控长按打开设置、自适应明暗主题、交互式重试/设置错误提示及自动/手动 Cookie 配置 | [安装](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Threads%20Jingyu%20Telegram%20Bot.user.js) |
| [B 站评论导出（iOS）](./bilibili-comment-export-markdown-ios.user.js) | 导出视频页或播放列表页评论与楼中楼为 Markdown（桌面端原生注入工具栏，移动端悬浮回退），支持进度条与取消、远程完整楼中楼拉取、内联预览弹窗（预览/复制/重分享/下载）及系统分享或存储 | [安装](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/bilibili-comment-export-markdown-ios.user.js) |
| [FF14 装备术语翻译](./FF14%20Equipment%20Term%20Translator.user.js) | 在 `ff14-fc.com` 将日文装备术语翻译为中文，含 7.x（黄金的遗产）术语与自定义词典支持 | [安装](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/FF14%20Equipment%20Term%20Translator.user.js) |
| [Google Sheets 文本选择](./Google%20Sheets%20HTML%20View%20Class%20Remover.user.js) | 在表格的 `htmlview` 页面恢复文本选择与复制 | [安装](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Google%20Sheets%20HTML%20View%20Class%20Remover.user.js) |

### 子项目

- **AI Chat Export** 从 Gemini 和 Grok 导出对话，支持 Markdown、HTML、JSON、纯文本和 PNG。 [项目说明与安装](./AI-Chat-Export/README.md)
- **Open In Live Container** 在 iOS Safari 中将 X、Reddit、YouTube、Instagram、Spotify 链接跳转到 Live Container，并可用 PixEz 打开 Pixiv。 [项目说明与安装](./Open-In-Live-Container/README.md)

## 本地开发

在仓库根目录启动零依赖开发服务器。默认地址为 `http://127.0.0.1:8787/`，可通过 `HOST` 和 `PORT` 覆盖。 [开发服务器源码](./scripts/dev-server.mjs)

```sh
node scripts/dev-server.mjs
```

1. 在 Firefox 中打开 `http://127.0.0.1:8787/`。
2. 将 Tampermonkey 配置模式切换为 **Advanced**，在 **Externals → Update Interval** 中选择 **Always**。
3. 暂停要调试的脚本的正式版，避免重复执行。
4. 点击 **Install [DEV]** 安装单个脚本。需要同时调试多个脚本时，可用 **Bundle Builder** 勾选脚本，再点击 **Install [DEV Bundle]**。极简阅读模式和 Grok 自动翻译建议分别通过 **Install [DEV]** 安装，以保留 Firefox 下的页面主世界钩子。
5. 编辑脚本后刷新目标网页。在开发者工具控制台运行 `mygmjs()`，查看已加载脚本及其版本。还可调用 `mygmjs.all()`、`mygmjs.versions()` 和 `mygmjs.help()`。

修改脚本后，在仓库根目录检查语法。

```sh
node --check "<script>.user.js"
```

离线回归测试使用 Node.js 22.13+ 和 jsdom。首次运行时先安装测试依赖。 [测试范围与限制](./tests/README.md)

```sh
cd tests
npm install --ignore-scripts
npm test
```

<details>
<summary>归档脚本及替代版本</summary>

旧版脚本保留在 [archive/](./archive/) 中，本地开发服务器默认跳过该目录。

| 归档脚本 | 替代脚本 |
|---|---|
| `Twitter Advanced Element Remover.user.js` | [`X Enhancement Suite.user.js`](./X%20Enhancement%20Suite.user.js) |
| `X Force Left.user.js` | [`X Enhancement Suite.user.js`](./X%20Enhancement%20Suite.user.js) |
| `Twitter Media Filter Button Style Patch.user.js` | [`X Enhancement Suite.user.js`](./X%20Enhancement%20Suite.user.js) |
| `X Preview.user.js` | [`X Enhancement Suite.user.js`](./X%20Enhancement%20Suite.user.js) |
| `Twitter Screenshot Button.user.js` | [`X Enhancement Suite.user.js`](./X%20Enhancement%20Suite.user.js) |
| `X Jingyu Telegram Bot.user.js` | [`X Enhancement Suite.user.js`](./X%20Enhancement%20Suite.user.js) |
| `grok-auto-translate-lang.user.js` | [`X Grok Visible Translator Patch.user.js`](./X%20Grok%20Visible%20Translator%20Patch.user.js) |
| `Change Image Quality to Orig.user.js` | [`Twitter X Original Image Links.user.js`](./Twitter%20X%20Original%20Image%20Links.user.js)（`4096x4096` + `webp` 探测） |
| `X Image Waterfall Classic.user.js` | [`X Image Waterfall.user.js`](./X%20Image%20Waterfall.user.js)（旧版已冻结） |

</details>

## 来源和许可证

仓库采用 MIT 许可证。各脚本的许可条款以文件头部的 `@license` 为准。 [仓库许可证](./LICENSE)

- **综合增强套件**（MIT）包含 `@pueka_3` 的 X Preview（MIT）与 `jingyu` 的 X Jingyu Telegram Bot。
- **原图直链**（AGPL-3.0-or-later）基于 `marp` 的脚本更新，以兼容 X 的 ScrollSnap 轮播。 [Greasy Fork 376120](https://greasyfork.org/scripts/376120)
- **Grok 自动翻译**（MIT）是保留原作者署名并持续维护的兼容性分支。 [llpgf/x-grok-visible-translate](https://github.com/llpgf/x-grok-visible-translate)
- **极简阅读模式**（GPL-3.0-only）是 Cody Collier 的 x-minimal 在 Firefox + Tampermonkey 上的适配版。 [os6/x-minimal](https://github.com/os6/x-minimal) · [完整源码补丁](./patches/x-minimal-firefox-userscript.patch)
