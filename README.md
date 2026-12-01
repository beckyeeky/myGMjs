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
| FF14 Equipment Term Translator | 1.4 | `https://ff14-fc.com/*` | Translate FF14 equipment terms from Japanese to Chinese using localStorage and MutationObserver | [Install](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/FF14%20Equipment%20Term%20Translator.user.js) |
| Google Sheets HTML View Class Remover | 1.0 | `https://docs.google.com/spreadsheets/d/*/htmlview*` | Removes specific classes from Google Sheets HTML view to enable selection | [Install](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Google%20Sheets%20HTML%20View%20Class%20Remover.user.js) |
| Replace na.finalfantasyxiv.com with jp.finalfantasyxiv.com | 1.0 | `https://ffxiv.eorzeacollection.com/*` | Replace na.finalfantasyxiv.com with jp.finalfantasyxiv.com on ffxiv.eorzeacollection.com | [Install](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Replace%20na.finalfantasyxiv.com%20with%20jp.finalfantasyxiv.com.user.js) |
| Twitter/X - Clickable Original Images | 5.0.2 | `https://twitter.com/*, https://x.com/*, https://pbs.twimg.com/media/*` | Middle-click post images to open the original file and show uncropped thumbnails, including the new ScrollSnap carousel layout. | [Install](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Twitter%20X%20Original%20Image%20Links.user.js) |
| X Enhancement Suite (X 综合增强套件) | 1.0.4 | `https://x.com/*, https://twitter.com/*, https://pro.twitter.com/*` | 整合版日常增强：时间线加宽/靠左/元素隐藏、媒体过滤按钮美化、右侧悬停大图预览、推文截图按钮、镜屿 TG Bot 发送按钮（支持独立开关）。 | [Install](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Enhancement%20Suite.user.js) |
| X Grok Visible Translator (Native First) [patch] | 1.1.0 | `https://x.com/*, https://twitter.com/*, https://grok.com/*` | 可视推文自动翻译（原生优先）+ 统一 `dst_lang` 目标语言拦截设置（`Alt+Shift+G` 打开设置）。 | [Install](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Grok%20Visible%20Translator%20Patch.user.js) |
| X 图片瀑布流画廊（Tampermonkey Advanced） | 0.7.11 | `https://x.com/*, https://twitter.com/*` | 汇总当前 X 时间线图片；稳定瀑布流、Like 快捷按钮，并可自动滚动加载。 | [Install](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Image%20Waterfall.user.js) |

> Offline regression tests and their host-validation limits are documented in [tests/README.md](tests/README.md).

## File index

- [`bilibili-comment-export-markdown-ios.user.js`](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/bilibili-comment-export-markdown-ios.user.js) — B站评论导出 Markdown（iOS Safari） v1.0.0
- [`FF14 Equipment Term Translator.user.js`](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/FF14%20Equipment%20Term%20Translator.user.js) — FF14 Equipment Term Translator v1.4
- [`Google Sheets HTML View Class Remover.user.js`](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Google%20Sheets%20HTML%20View%20Class%20Remover.user.js) — Google Sheets HTML View Class Remover v1.0
- [`Replace na.finalfantasyxiv.com with jp.finalfantasyxiv.com.user.js`](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Replace%20na.finalfantasyxiv.com%20with%20jp.finalfantasyxiv.com.user.js) — Replace na.finalfantasyxiv.com with jp.finalfantasyxiv.com v1.0
- [`Twitter X Original Image Links.user.js`](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Twitter%20X%20Original%20Image%20Links.user.js) — Twitter/X - Clickable Original Images v5.0.2
- [`X Enhancement Suite.user.js`](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Enhancement%20Suite.user.js) — X Enhancement Suite (X 综合增强套件) v1.0.4
- [`X Grok Visible Translator Patch.user.js`](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Grok%20Visible%20Translator%20Patch.user.js) — X Grok Visible Translator (Native First) [patch] v1.1.0
- [`X Image Waterfall.user.js`](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Image%20Waterfall.user.js) — X 图片瀑布流画廊（Tampermonkey Advanced） v0.7.11

## Archived / Superseded Scripts

Old overlapping or frozen scripts have been moved to [`archive/`](./archive/) with full git history preserved:

| Archived script | Replaced by |
|---|---|
| `archive/Twitter Advanced Element Remover.user.js` | [`X Enhancement Suite.user.js`](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Enhancement%20Suite.user.js) |
| `archive/X Force Left.user.js` | [`X Enhancement Suite.user.js`](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Enhancement%20Suite.user.js) |
| `archive/Twitter Media Filter Button Style Patch.user.js` | [`X Enhancement Suite.user.js`](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Enhancement%20Suite.user.js) |
| `archive/X Preview.user.js` | [`X Enhancement Suite.user.js`](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Enhancement%20Suite.user.js) |
| `archive/Twitter Screenshot Button.user.js` | [`X Enhancement Suite.user.js`](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Enhancement%20Suite.user.js) |
| `archive/X Jingyu Telegram Bot.user.js` | [`X Enhancement Suite.user.js`](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Enhancement%20Suite.user.js) |
| `archive/grok-auto-translate-lang.user.js` | [`X Grok Visible Translator Patch.user.js`](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Grok%20Visible%20Translator%20Patch.user.js) |
| `archive/Change Image Quality to Orig.user.js` | [`Twitter X Original Image Links.user.js`](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Twitter%20X%20Original%20Image%20Links.user.js) (`4096x4096` + webp probing) |
| `archive/X Image Waterfall Classic.user.js` | [`X Image Waterfall.user.js`](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Image%20Waterfall.user.js) (frozen legacy build) |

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

`X Enhancement Suite.user.js` consolidates personal layout/action-bar utilities together with `X Preview` (originally by `@pueka_3`, MIT) and `X Jingyu Telegram Bot` (by `jingyu`).

`Twitter X Original Image Links.user.js` is an AGPL-licensed compatibility update
based on marp's [GreasyFork script 376120](https://greasyfork.org/scripts/376120),
kept here because X's newer ScrollSnap image layout is not handled by version 4.3.

`X Grok Visible Translator Patch.user.js` is maintained here as an active fork of
[llpgf/x-grok-visible-translate](https://github.com/llpgf/x-grok-visible-translate),
preserving the original author's credit and MIT license while continuing development in this repo.

## License

MIT (see [LICENSE](LICENSE)). Individual scripts may carry their own `@license` header.
