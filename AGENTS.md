# AGENTS.md — myGMjs Repository Guide

## Repository Structure

- **Root `*.user.js`**: Standalone active single-file userscripts installed directly via GitHub raw URLs (4 consolidated X scripts + 4 non-X scripts).
- **`archive/`**: Superseded / frozen userscripts preserved for reference and git history (excluded from `scripts/dev-server.mjs`).
- **`dist/`**: Shared helper scripts loaded via `@require` (e.g. `dist/x-like-adapter.js`).
- **`AI-Chat-Export/`**: Merged subproject (`gemini-chat-copier.user.js`, `grok-chat-copier.user.js`) with preserved git history.
- **`Open-In-Live-Container/`**: Merged subproject for iOS Safari Live Container / PixEz redirect scripts with preserved git history.
- **`scripts/dev-server.mjs`**: Zero-dependency local HTTP dev server for Firefox + Tampermonkey hot-reloading.
- **`tests/`**: Offline Node/jsdom regression tests (`cd tests && npm test`).

> Note: Root `package.json` is listed in `.gitignore` — do not create a root `package.json`. Keep `scripts/dev-server.mjs` zero-dependency using Node.js built-ins only.

## Fork & Attribution Policy

- **`X Grok Visible Translator Patch.user.js`** is maintained as an **active fork** of [`llpgf/x-grok-visible-translate`](https://github.com/llpgf/x-grok-visible-translate) (`@namespace ben/x-grok-visible-translator`).
  - Continue feature and compatibility development in this repo freely.
  - **Always preserve** the original author's credit (`@author llpgf (original); beckyeeky (fork)`), upstream references (`@source`, `@homepageURL`), and `@license MIT`.
- **`Twitter X Original Image Links.user.js`** is an `AGPL-3.0-or-later` compatibility fork based on `marp`'s GreasyFork script 376120 — keep `@author`, `@source`, and `@license` intact.
- **Never commit** personal credentials, bot tokens, or Tampermonkey backup `.storage.json` / `.options.json` files.

## Userscript Conventions (Firefox + Tampermonkey)

- **Primary target**: Desktop Firefox + Tampermonkey (plus iOS Safari Userscripts for `*-ios.user.js` and `Open-In-Live-Container/`).
- **Single-file distribution**: Keep root scripts self-contained with valid `==UserScript==` headers and percent-encoded `@updateURL` / `@downloadURL` pointing to `https://raw.githubusercontent.com/beckyeeky/myGMjs/main/<filename>`.
- **Versioning**: Bump `@version` whenever runtime behavior changes.
- **CSP safety on `x.com` / `twitter.com`**: Do not inject inline `<script>` elements or inline `on*` event attributes. Inject CSS idempotently via `<style id="...">` or `GM_addStyle`.
- **Cross-origin requests**: Use `GM_xmlhttpRequest` (or `GM.xmlHttpRequest`) and declare `@connect` explicitly instead of relying on page `fetch`.
- **SPA DOM observation**: Prefer `MutationObserver` with idempotent `data-*` markers or element ID checks over brittle `setTimeout` polling.
- **Hook conflict awareness on X**: `X Grok Visible Translator Patch.user.js` owns the single `@run-at document-start` `fetch` / `XMLHttpRequest` hook for `/2/grok/translation.json` (intentionally keeping `@grant none` for Firefox Xray wrapper safety). `X Enhancement Suite.user.js` owns the single shared CSS stylesheet (`#x-suite-style`) and tweet action-bar `MutationObserver`, while `Twitter X Original Image Links.user.js` owns the `pbs.twimg.com/media/` uncrop + `data-x-orig-image-url` resolver. Check existing hooks before adding another `document-start` network hook or image `MutationObserver`.

## Local Debugging & Verification

- Start local dev server:
  ```sh
  node scripts/dev-server.mjs
  ```
  Open `http://127.0.0.1:8787/` in Firefox to install `[DEV]` wrapper scripts for Tampermonkey (`Externals -> Update Interval -> Always`).
- Syntax check any edited userscript:
  ```sh
  node --check "<script>.user.js"
  ```
- Run offline regression tests (requires `cd tests && npm install --ignore-scripts` once):
  ```sh
  cd tests && npm test
  ```
