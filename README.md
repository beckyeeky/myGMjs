# myGMjs

Personal / hard-to-attribute userscript collection.

These scripts either have no clear upstream maintainer / repo, or are small personal patches
originally saved from Tampermonkey with placeholder metadata (`@author You`, generic namespace, no update URL).
They are archived here so they can be installed and updated from a single place.

**Repo:** https://github.com/beckyeeky/myGMjs

## Install

1. Install a userscript manager (Tampermonkey / Violentmonkey / Userscripts).
2. Open a script’s **Raw** install link below (or the `.user.js` file on GitHub and click Raw).
3. Confirm install in the userscript manager.

> Tip: after install, the `@updateURL` / `@downloadURL` headers point back to this repo’s `main` branch.

## Scripts

| Script | Version | Sites | Description | Install |
|---|---|---|---|---|
| B站评论导出 Markdown（iOS Safari） | 1.0.0 | `https://www.bilibili.com/video/*, https://www.bilibili.com/list/*` | 导出当前 B 站视频全部评论及楼中楼为 Markdown；针对 iPhone/iPad Safari 优化，优先调出系统分享/存储。 | [Install](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/bilibili-comment-export-markdown-ios.user.js) |
| Change Image Quality to Orig | 1.0.1 | `https://x.com/*` | Change image quality to orig on x.com | [Install](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Change%20Image%20Quality%20to%20Orig.user.js) |
| FF14 Equipment Term Translator | 1.4 | `https://ff14-fc.com/*` | Translate FF14 equipment terms from Japanese to Chinese using localStorage and MutationObserver | [Install](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/FF14%20Equipment%20Term%20Translator.user.js) |
| Google Sheets HTML View Class Remover | 1.0 | `https://docs.google.com/spreadsheets/d/*/htmlview*` | Removes specific classes from Google Sheets HTML view to enable selection | [Install](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Google%20Sheets%20HTML%20View%20Class%20Remover.user.js) |
| X / Twitter — Grok 自动翻译目标语言 | 1.0.1 | `https://x.com/*, https://twitter.com/*, https://grok.com/*` | 自定义 X/Twitter 上 Grok AI 自动翻译的目标语言。通过拦截翻译 API 请求修改 dst_lang 参数，让你选择翻译到任意语言。 | [Install](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/grok-auto-translate-lang.user.js) |
| Replace na.finalfantasyxiv.com with jp.finalfantasyxiv.com | 1.0 | `https://ffxiv.eorzeacollection.com/*` | Replace na.finalfantasyxiv.com with jp.finalfantasyxiv.com on ffxiv.eorzeacollection.com | [Install](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Replace%20na.finalfantasyxiv.com%20with%20jp.finalfantasyxiv.com.user.js) |
| Twitter Advanced Element Remover | 1.2 | `https://twitter.com/*, https://x.com/*, https://pro.twitter.com/*` | Widen the X/Twitter timeline and optionally hide layout chrome | [Install](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Twitter%20Advanced%20Element%20Remover.user.js) |
| Twitter/X - Clickable Original Images | 5.0.2 | `https://twitter.com/*, https://x.com/*, https://pbs.twimg.com/media/*` | Middle-click post images to open the original file and show uncropped thumbnails, including the new ScrollSnap carousel layout. | [Install](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Twitter%20X%20Original%20Image%20Links.user.js) |
| Twitter Media Filter Button Style Patch V4 | 0.4.1 | `https://*.twitter.com/*, https://*.x.com/*` | Modifies the style of the button created by the Twitter media-only filter toggle script (v0.17) | [Install](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Twitter%20Media%20Filter%20Button%20Style%20Patch.user.js) |
| Twitter Screenshot Button | 0.6.2 | `https://twitter.com/*, https://x.com/*` | Add a screenshot button next to the share button on Twitter/X | [Install](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Twitter%20Screenshot%20Button.user.js) |
| X (Twitter) Force Left (No Color Change) | 2.1 | `https://x.com/*, https://twitter.com/*` | 只负责将X界面移到左侧，不修改背景颜色 | [Install](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Force%20Left.user.js) |
| X Grok Visible Translator (Native First) [patch] | 1.0.5.1 | `https://x.com/*, https://twitter.com/*` | Translates visible posts into X's interface language, preferring X's native control. | [Install](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Grok%20Visible%20Translator%20Patch.user.js) |
| X 图片瀑布流画廊（Tampermonkey Advanced） | 0.7.11 | `https://x.com/*, https://twitter.com/*` | 汇总当前 X 时间线图片；稳定瀑布流、Like 快捷按钮，并可自动滚动加载。 | [Install](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Image%20Waterfall.user.js) |
| X 图片瀑布流 Classic（传统 Userscript 插件） | 0.6.6-classic | `https://x.com/*, https://twitter.com/*` | 冻结的传统插件兼容版：无高级 GM API，最多收集 500 张。 | [Install](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Image%20Waterfall%20Classic.user.js) |
| X (Twitter) 一键发送到镜屿 Telegram Bot | 1.1.0 | `https://x.com/*, https://twitter.com/*` | 在 X/Twitter 推文底部操作栏增加 Telegram 小飞机按钮，触发镜屿 Bot 解析并在 TG 发送预览与上传按钮。 | [Install](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Jingyu%20Telegram%20Bot.user.js) |
| X（旧Twitter）画像プレビュー (Right Side Edition) | 1.4.1 | `https://twitter.com/*, https://x.com/*` | 大屏专用：悬停图片时，在屏幕右侧显示固定容器预览。仅在悬停媒体时响应滚轮切换。 | [Install](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Preview.user.js) |

> The Advanced and Classic waterfall scripts are alternatives: install only one.
> Offline regression tests and their host-validation limits are documented in [tests/README.md](tests/README.md).

## File index

- [`bilibili-comment-export-markdown-ios.user.js`](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/bilibili-comment-export-markdown-ios.user.js) — B站评论导出 Markdown（iOS Safari） v1.0.0
- [`Change Image Quality to Orig.user.js`](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Change%20Image%20Quality%20to%20Orig.user.js) — Change Image Quality to Orig v1.0.1
- [`FF14 Equipment Term Translator.user.js`](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/FF14%20Equipment%20Term%20Translator.user.js) — FF14 Equipment Term Translator v1.4
- [`Google Sheets HTML View Class Remover.user.js`](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Google%20Sheets%20HTML%20View%20Class%20Remover.user.js) — Google Sheets HTML View Class Remover v1.0
- [`grok-auto-translate-lang.user.js`](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/grok-auto-translate-lang.user.js) — X / Twitter — Grok 自动翻译目标语言 v1.0.1
- [`Replace na.finalfantasyxiv.com with jp.finalfantasyxiv.com.user.js`](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Replace%20na.finalfantasyxiv.com%20with%20jp.finalfantasyxiv.com.user.js) — Replace na.finalfantasyxiv.com with jp.finalfantasyxiv.com v1.0
- [`Twitter Advanced Element Remover.user.js`](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Twitter%20Advanced%20Element%20Remover.user.js) — Twitter Advanced Element Remover v1.2
- [`Twitter X Original Image Links.user.js`](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Twitter%20X%20Original%20Image%20Links.user.js) — Twitter/X - Clickable Original Images v5.0.2
- [`Twitter Media Filter Button Style Patch.user.js`](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Twitter%20Media%20Filter%20Button%20Style%20Patch.user.js) — Twitter Media Filter Button Style Patch V4 v0.4.1
- [`Twitter Screenshot Button.user.js`](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Twitter%20Screenshot%20Button.user.js) — Twitter Screenshot Button v0.6.2
- [`X Force Left.user.js`](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Force%20Left.user.js) — X (Twitter) Force Left (No Color Change) v2.1
- [`X Grok Visible Translator Patch.user.js`](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Grok%20Visible%20Translator%20Patch.user.js) — X Grok Visible Translator (Native First) [patch] v1.0.5.1
- [`X Image Waterfall.user.js`](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Image%20Waterfall.user.js) — X 图片瀑布流画廊（Tampermonkey Advanced） v0.7.11
- [`X Jingyu Telegram Bot.user.js`](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Jingyu%20Telegram%20Bot.user.js) — X (Twitter) 一键发送到镜屿 Telegram Bot v1.1.0
- [`X Preview.user.js`](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Preview.user.js) — X（旧Twitter）画像プレビュー (Right Side Edition) v1.4.1

## Merged subprojects

Both standalone repositories below were merged into subdirectories with full git commit history preserved:

- [`AI-Chat-Export/`](./AI-Chat-Export/README.md) — Gemini / Grok conversation exporters (`gemini-chat-copier.user.js`, `grok-chat-copier.user.js`)
- [`Open-In-Live-Container/`](./Open-In-Live-Container/README.md) — iOS Safari Live Container / PixEz redirect scripts (`open-in-*-live-container.user.js`, `open-in-pixez.user.js`)

## Local debugging (Firefox + Tampermonkey)

Run the zero-dependency dev server from the repo root:

```sh
node scripts/dev-server.mjs
```

1. Open `http://127.0.0.1:8787/` in Firefox.
2. In Tampermonkey **Settings** (Config mode: Advanced) → **Externals**, set **Update Interval** to **Always**.
3. Click **Install [DEV]** on the script you want to debug (this installs an isolated `[DEV]` wrapper with `@require http://127.0.0.1:8787/raw/...` and `Cache-Control: no-store`).
4. Disable the production copy of that script in Tampermonkey while debugging, then edit local files and refresh the target page to pick up changes immediately.

## Notes on provenance

Scripts here are personal archives or patches without a clear public upstream.
Scripts that already have GreasyFork / GitHub maintainers are intentionally **not** mirrored.

`Twitter X Original Image Links.user.js` is an AGPL-licensed compatibility update
based on marp's [GreasyFork script 376120](https://greasyfork.org/scripts/376120),
kept here because X's newer ScrollSnap image layout is not handled by version 4.3.

`X Grok Visible Translator Patch.user.js` is maintained here as an active fork of
[llpgf/x-grok-visible-translate](https://github.com/llpgf/x-grok-visible-translate),
preserving the original author's credit and MIT license while continuing development in this repo.

## License

MIT (see [LICENSE](LICENSE)). Individual scripts may carry their own `@license` header.
