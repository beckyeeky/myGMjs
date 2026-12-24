# Regression tests

Use Node.js 22.13+ (or a newer supported release):

```sh
cd tests
npm install --ignore-scripts
npm test
```

Shared DOM/script bootstrap helpers live in `helpers/userscript-harness.cjs`. In addition to `npm test`, standalone Twitter URL assertions are available via `node Open-In-Live-Container/tests/twitter.cjs`.

`npm test` runs 13 offline test suites in isolated Node/jsdom environments:

- `metadata-lint.cjs` — userscript metadata headers, upstream attributions, and README link hygiene
- `ff14-grok.cjs` — FF14 term replacement (incl. 7.x / custom dict) and Grok visible translator (request rewriting, live language switch, retry causes, listener cleanup)
- `waterfall.cjs` — `X Image Waterfall.user.js` ownership, ScrollSnap stitching, lightbox zoom/swipe, downloads, TG Bot bridge, and `dist/x-like-adapter.js`
- `screenshot.cjs` — screenshot theme detection inputs
- `x-suite.cjs` — `X Enhancement Suite.user.js` settings modal, validation, backup/import, reset confirm, preview modal, embedded Bot setup, and actionable toasts
- `x-orig-images.cjs` — `Twitter X Original Image Links.user.js` uncrop & `data-x-orig-image-url` resolution
- `x-minimal.cjs` — `X Minimal Reading Mode.user.js` command palette, column width, media lightbox, overlay coexistence, and hook safety
- `ai-chat-export.cjs` — Gemini & Grok exporters (Trusted Types, themes, segmented screenshots, thinking blocks, outline modal, cancelable job controller, a11y & parity)
- `dev-server.cjs` — local dev server wrapper generation and `archive/` exclusion
- `bilibili-comment-export.cjs` — toolbar injection, remote sub-reply loading, preview modal, progress/cancel, and Markdown export
- `threads-tg-bot.cjs` — Threads TG Bot button injection, progressive settings, validation, retry toasts, and adaptive theme
- `google-sheets-htmlview.cjs` — `docsshared` selection/copy class removal
- `open-in-live-container.cjs` — URL rewriting & route guards for Twitter/X, Apollo/Reddit, YouTube, Instagram, Spotify, and PixEz

These offline tests do not prove compatibility with live X/Bilibili APIs, Safari Userscripts, Tampermonkey execution worlds, or final `html2canvas` pixel output.

`X Image Waterfall.user.js` is the active waterfall script.
