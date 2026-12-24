// ==UserScript==
// @name         X Minimal Reading Mode (x–minimal)
// @name:zh-CN   X 极简阅读模式 (x–minimal)
// @namespace    https://github.com/beckyeeky/myGMjs
// @version      1.0.4-mygmjs.8
// @description  Restyles X (Twitter) as one quiet column in dark or light with words in place of icons; conflict-safe Firefox/Tampermonkey fork of os6/x-minimal.
// @description:zh-CN 将 X (Twitter) 重排为安静的单栏极简阅读视图（文字替代图标）；面向 Firefox + Tampermonkey 的 os6/x-minimal 防冲突适配版。
// @author       Cody Collier (original); beckyeeky (userscript fork)
// @source       https://github.com/os6/x-minimal
// @homepageURL  https://github.com/beckyeeky/myGMjs
// @supportURL   https://github.com/beckyeeky/myGMjs/issues
// @license      GPL-3.0-only
// @updateURL    https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Minimal%20Reading%20Mode.user.js
// @downloadURL  https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Minimal%20Reading%20Mode.user.js
// @match        https://x.com/*
// @match        https://twitter.com/*
// @match        https://pro.x.com/*
// @match        https://pro.twitter.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==
(() => {
'use strict';
let __rxBrowser;
const __rxDefineContentScript = (config) => config;
const __rxSetBrowser = (shim) => { __rxBrowser = shim; };
"use strict";
(() => {
  // lib/settings.ts
  var DEFAULTS = {
    v: 10,
    enabled: true,
    ground: "ink",
    face: "sans",
    readSize: "14",
    columnWidth: "640",
    system: "sans",
    counts: "on",
    avatars: "color",
    banner: "off",
    density: "airy",
    badges: "ink",
    case: "lower",
    grok: "show",
    links: "card",
    boosted: "hide",
    chat: "stacked",
    railLists: false,
    highlights: false,
    home: "for you",
    homeTabs: "hide",
    keep: false,
    views: "post",
    signal: true,
    translate: true,
    asideGrok: true,
    asideEmoji: true,
    marker: true
  };
  var KEY = "rx:settings";
  function sanitize(raw) {
    const s = { ...DEFAULTS, v: 0 };
    if (raw && typeof raw === "object") {
      for (const k of Object.keys(DEFAULTS)) {
        const v = raw[k];
        if (typeof v === typeof DEFAULTS[k]) s[k] = v;
      }
    }
    const stored = !!raw && typeof raw.v === "number";
    if (stored) {
      if (s.v < 2) s.counts = "on";
      if (s.v < 4) s.system = "sans";
      if (s.v < 6) s.banner = "off";
      if (s.v < 7) {
        s.home = "for you";
        s.homeTabs = "hide";
      }
      if (s.v < 9 || !["ink", "blue", "hide"].includes(s.badges)) s.badges = s.badges === "hide" ? "hide" : "ink";
    }
    if (s.chat !== "bubbles") s.chat = "stacked";
    if (s.links !== "line") s.links = "card";
    if (!["color", "mono", "off"].includes(s.avatars)) s.avatars = "color";
    if (stored && s.v < 10 && s.readSize === "15") s.readSize = "14";
    for (const [k, list] of Object.entries(CHOICES)) {
      if (!list.includes(s[k])) s[k] = DEFAULTS[k];
    }
    if (!["sans", "mono", "x"].includes(s.face)) s.face = "sans";
    s.v = 10;
    return s;
  }
  var CHOICES = {
    face: ["sans", "mono", "x"],
    readSize: ["12", "13", "14", "15", "16", "17"],
    columnWidth: ["600", "640", "700", "760", "840"],
    system: ["sans", "mono"],
    counts: ["off", "hover", "on"],
    avatars: ["color", "mono", "off"],
    banner: ["full", "slim", "off"],
    views: ["post", "off"],
    home: ["for you", "following", "free"],
    homeTabs: ["show", "hide"],
    density: ["airy", "compact"],
    ground: ["ink", "paper", "auto"],
    badges: ["ink", "blue", "hide"],
    case: ["lower", "x"],
    grok: ["show", "hide"],
    links: ["card", "line"],
    boosted: ["hide", "show"],
    chat: ["stacked", "bubbles"]
  };

  // userscript/shim.ts
  var STORAGE_PREFIX = "rx:us:";
  var REPO_HOME = "https://github.com/os6/x-minimal";
  function parseStored(raw) {
    if (raw === null) return void 0;
    try {
      return JSON.parse(raw);
    } catch {
      return void 0;
    }
  }
  function createBrowserShim() {
    const listeners = /* @__PURE__ */ new Set();
    const notify = (changes) => {
      if (!Object.keys(changes).length) return;
      for (const fn of listeners) {
        try {
          fn(changes, "local");
        } catch {
        }
      }
    };
    window.addEventListener("storage", (e) => {
      if (e.storageArea !== localStorage || !e.key || !e.key.startsWith(STORAGE_PREFIX)) return;
      const key = e.key.slice(STORAGE_PREFIX.length);
      notify({
        [key]: {
          oldValue: parseStored(e.oldValue),
          newValue: parseStored(e.newValue)
        }
      });
    });
    return {
      storage: {
        local: {
          async get(keys) {
            const out = {};
            const readKey = (k, fallback) => {
              try {
                const v = parseStored(localStorage.getItem(STORAGE_PREFIX + k));
                if (v !== void 0) out[k] = v;
                else if (fallback !== void 0) out[k] = fallback;
              } catch {
                if (fallback !== void 0) out[k] = fallback;
              }
            };
            if (typeof keys === "string") {
              readKey(keys);
            } else if (Array.isArray(keys)) {
              for (const k of keys) readKey(k);
            } else if (keys && typeof keys === "object") {
              for (const [k, fallback] of Object.entries(keys)) readKey(k, fallback);
            } else {
              try {
                for (let i = 0; i < localStorage.length; i++) {
                  const full = localStorage.key(i);
                  if (full?.startsWith(STORAGE_PREFIX)) readKey(full.slice(STORAGE_PREFIX.length));
                }
              } catch {
              }
            }
            return out;
          },
          async set(items) {
            const changes = {};
            for (const [k, newValue] of Object.entries(items)) {
              let oldValue;
              try {
                oldValue = parseStored(localStorage.getItem(STORAGE_PREFIX + k));
                localStorage.setItem(STORAGE_PREFIX + k, JSON.stringify(newValue));
              } catch {
                continue;
              }
              changes[k] = { oldValue, newValue };
            }
            notify(changes);
          }
        },
        onChanged: {
          addListener(fn) {
            listeners.add(fn);
          },
          removeListener(fn) {
            listeners.delete(fn);
          }
        }
      },
      runtime: {
        getManifest() {
          return {
            version: true ? "1.0.4" : "0.0.0",
            homepage_url: REPO_HOME
          };
        },
        async sendMessage(msg) {
          const m = msg;
          if (m?.type === "rx:issue" && typeof m.url === "string" && m.url.startsWith(`${REPO_HOME}/issues/new?`)) {
            window.open(m.url, "_blank", "noopener");
            return true;
          }
          return void 0;
        }
      }
    };
  }
  function isEditableTarget(e) {
    const path = typeof e?.composedPath === "function" ? e.composedPath() : [];
    const t = path[0] ?? e?.target;
    if (!t) return false;
    if (t.isContentEditable) return true;
    if (/^(input|textarea|select)$/i.test(t.tagName ?? "")) return true;
    if (typeof t.closest === "function") {
      const ce = t.closest("[contenteditable]");
      if (ce && ce.getAttribute("contenteditable")?.toLowerCase() !== "false") return true;
    }
    return false;
  }
  function hasCompanionOverlayOpen() {
    return (
      document.documentElement?.dataset.xWaterfallOpen === "1" ||
      !!document.getElementById("x-suite-settings-overlay") ||
      !!document.getElementById("x-suite-preview-overlay") ||
      !!document.getElementById("grok-tl-picker-overlay")
    );
  }
  function installToggleShortcut(shim) {
    if (document.documentElement) {
      document.documentElement.dataset.xMinimalReady = "1";
    }
    const setEnabled = (next) => {
      void shim.storage.local.get(KEY).then((got) => {
        const s = sanitize(got[KEY]);
        s.enabled = typeof next === "boolean" ? next : !s.enabled;
        return shim.storage.local.set({ [KEY]: s });
      });
    };
    window.addEventListener("x-minimal:toggle", () => {
      setEnabled();
    });
    window.addEventListener("x-minimal:set-enabled", (ev) => {
      const enabled = ev.detail?.enabled;
      if (typeof enabled === "boolean") setEnabled(enabled);
    });
    window.addEventListener(
      "keydown",
      (e) => {
        if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey || e.code !== "KeyR") return;
        if (hasCompanionOverlayOpen() || isEditableTarget(e)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        setEnabled();
      },
      true
    );
  }

  // entrypoints/stamp.content.ts
  var stamp_content_default = __rxDefineContentScript({
    matches: ["https://x.com/*", "https://twitter.com/*", "https://pro.x.com/*"],
    runAt: "document_start",
    world: "MAIN",
    main() {
      let exact = null;
      let pats = [];
      let seen2 = "";
      const load = () => {
        const raw = document.documentElement.getAttribute("data-rx-alias") ?? "";
        if (raw === seen2) return;
        seen2 = raw;
        try {
          const j = JSON.parse(raw);
          exact = j.exact;
          pats = j.pats;
        } catch {
          exact = null;
          pats = [];
        }
      };
      const aliases = (name, val) => {
        const out = [];
        const e = exact[`${name}=${val}`];
        if (e) out.push(e);
        for (const p of pats) if (p.name === name && (p.op === "^" ? val.startsWith(p.v) : p.op === "$" ? val.endsWith(p.v) : val.includes(p.v))) out.push(p.attr);
        return out;
      };
      const set = Element.prototype.setAttribute;
      document.addEventListener(
        "rx:long",
        (e) => {
          try {
            const el = e.target;
            const key = Object.keys(el).find((k) => k.startsWith("__reactFiber"));
            let f = key ? el[key] : void 0;
            for (let i = 0; i < 45 && f; i++, f = f.return) {
              const t = f.memoizedProps?.tweet;
              if (!t || typeof t !== "object") continue;
              if (t.note_tweet?.is_expandable) set.call(el, "data-rx-longq", "");
              break;
            }
          } catch {
          }
        },
        true
      );
      const remove = Element.prototype.removeAttribute;
      const get = Element.prototype.getAttribute;
      Element.prototype.setAttribute = function(name, value) {
        if (typeof name === "string" && name.length > 2 && (name.charCodeAt(0) | 32) === 111 && (name.charCodeAt(1) | 32) === 110) {
          queueMicrotask(set.bind(this, name, value));
          return;
        }
        if (name === "data-testid" || name === "role" || name === "aria-label" || name === "aria-modal") {
          if (get.call(this, "data-rx-ignore") !== null || this.closest?.("[data-rx-ignore], .tm-screenshot-capture, #minis-x-waterfall-host, #x-suite-settings-overlay, #grok-tl-picker-overlay")) {
            return set.call(this, name, value);
          }
          load();
          if (exact) {
            try {
              const old = get.call(this, name);
              const next = String(value);
              if (old !== next) {
                if (old) for (const a of aliases(name, old)) remove.call(this, a);
                for (const a of aliases(name, next)) set.call(this, a, "");
              }
            } catch {
            }
          }
        }
        return set.call(this, name, value);
      };
    }
  });

  // inline-css:entrypoints/x.content/base.css
  var base_default = "html:not(#rx)[data-theme='light'],\nhtml:not(#rx) [data-theme='light'],\nhtml:not(#rx) .light-theme {\n--rx-bg: #ffffff;\n--rx-surface: #ffffff;\n--rx-surface-2: #f2f2ef;\n--rx-ink: #151514;\n--rx-ink-2: #62615c;\n--rx-ink-3: #8a8983;\n--rx-line: #e9e8e4;\n--rx-line-2: #d9d8d3;\n--rx-hover: rgba(21, 21, 20, 0.045);\n--rx-hover-faint: transparent;\n--rx-accent: #f2541b;\n--rx-mark: #ffe94a;\n--rx-select: #ffe94a;\n--rx-mark-ink: var(--rx-ink);\n--rx-shadow: 0 18px 50px rgba(17, 17, 17, 0.12), 0 2px 8px rgba(17, 17, 17, 0.05);\ncolor-scheme: light;\n}\nhtml:not(#rx)[data-theme='dark'],\nhtml:not(#rx) [data-theme='dark'],\nhtml:not(#rx) .dark-theme {\n--rx-bg: #0d0d0d;\n--rx-surface: #151515;\n--rx-surface-2: #1c1c1c;\n--rx-ink: #ecebe8;\n--rx-ink-2: #9a9a96;\n--rx-ink-3: #74746f;\n--rx-line: #222222;\n--rx-line-2: #333333;\n--rx-hover: rgba(255, 255, 255, 0.04);\n--rx-hover-faint: rgba(255, 255, 255, 0.022);\n--rx-accent: #ff6b3d;\n--rx-mark: transparent;\n--rx-select: rgba(242, 217, 92, 0.34);\n--rx-mark-ink: #f2d95c;\n--rx-shadow: 0 18px 50px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(255, 255, 255, 0.04);\ncolor-scheme: dark;\n}\nhtml[data-rx]:not(#rx),\nhtml[data-rx]:not(#rx) [data-theme],\nhtml[data-rx]:not(#rx) .light-theme,\nhtml[data-rx]:not(#rx) .dark-theme {\n--rx-map-start: 1;\n--x-font-sans: var(--rx-sans);\n--x-timeline-max-width: var(--rx-column-width, 640px);\n--x-bg-primary: var(--rx-bg);\n--x-bg-secondary: var(--rx-surface);\n--x-bg-tertiary: var(--rx-surface-2);\n--x-bg-modal: var(--rx-surface);\n--x-bg-sheets: var(--rx-surface);\n--x-bg-inputs: var(--rx-hover);\n--x-bg-subscribe: var(--rx-surface-2);\n--x-fg-primary: var(--rx-ink);\n--x-fg-secondary: var(--rx-ink-2);\n--x-fg-tertiary: var(--rx-ink-3);\n--x-fg-inverted: var(--rx-bg);\n--x-fg-brand: var(--rx-ink);\n--x-fg-on-brand: var(--rx-bg);\n--x-fg-subscribe: var(--rx-ink);\n--x-brand-subtle: var(--rx-hover);\n--x-brand-wash: color-mix(in srgb, var(--rx-ink) 30%, transparent);\n--x-border-normal: var(--rx-line);\n--x-border-divider: var(--rx-line);\n--x-border-hover: var(--rx-line-2);\n--x-border-active: var(--rx-ink-3);\n--x-border-media: var(--rx-line);\n--x-btn-primary: var(--rx-ink);\n--x-btn-primary-hover: color-mix(in srgb, var(--rx-ink) 86%, var(--rx-bg));\n--x-btn-primary-pressed: color-mix(in srgb, var(--rx-ink) 74%, var(--rx-bg));\n--x-btn-brand: var(--rx-ink);\n--x-btn-brand-hover: color-mix(in srgb, var(--rx-ink) 86%, var(--rx-bg));\n--x-btn-brand-pressed: color-mix(in srgb, var(--rx-ink) 74%, var(--rx-bg));\n--x-btn-secondary: var(--rx-surface-2);\n--x-btn-tertiary: var(--rx-hover);\n--x-btn-ghost-hover: var(--rx-hover);\n--x-btn-inverted: var(--rx-bg);\n--x-hover-subtle: var(--rx-hover);\n--x-hover-faint: var(--rx-hover-faint);\n--x-ring: var(--rx-ink-2);\n--x-tooltip-bg: var(--rx-ink);\n--x-tooltip-fg: var(--rx-bg);\n--x-shadow-popup: var(--rx-shadow);\n--x-segmented-control-thumb: var(--rx-surface);\n--x-blue-500: var(--rx-ink-2);\n--x-green-500: var(--rx-ink);\n--x-magenta-500: var(--rx-accent);\n--rx-map-end: 1;\n}\nhtml {\n--rx-sans: system-ui, sans-serif;\n--rx-mono: ui-monospace, monospace;\n--rx-read: var(--rx-sans);\n--rx-read-size: 14px;\n--rx-column-width: 640px;\n--rx-read-lh: 21px;\n--rx-read-track: -0.004em;\n--rx-row-py: 22px;\n--rx-row-px: 22px;\n--rx-gutter: 16px;\n--rx-sys: var(--rx-sans);\n--rx-meta: 13px;\n--rx-rail: 13.5px;\n--rx-ease: cubic-bezier(0.2, 0.8, 0.2, 1);\n--rx-fast: 120ms;\n--rx-slow: 240ms;\n--rx-glass: color-mix(in srgb, var(--rx-bg) 74%, transparent);\n--rx-glass-filter: blur(20px) saturate(1.4);\n--rx-glass-edge: inset 0 0 0 1px color-mix(in srgb, var(--rx-ink) 9%, transparent), inset 0 1px 0 color-mix(in srgb, var(--rx-ink) 6%, transparent);\n}\nhtml[data-rx-system='mono'] {\n--rx-sys: var(--rx-mono);\n--rx-meta: 11.5px;\n--rx-rail: 12px;\n}\nhtml[data-rx] {\nscrollbar-width: thin;\nscrollbar-color: var(--rx-line-2) transparent;\n}\nhtml[data-rx][data-rx-face='x'] {\n--rx-read: TwitterChirp, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;\n--rx-read-track: 0;\n}\nhtml[data-rx][data-rx-face='mono'] {\n--rx-read: var(--rx-mono);\n--rx-read-size: 13.5px;\n--rx-read-lh: 22px;\n--rx-read-track: -0.01em;\n}\nhtml[data-rx][data-rx-density='compact'] {\n--rx-row-py: 13px;\n--rx-row-px: 18px;\n}\nhtml[data-rx]:not(#rx) {\nbackground: var(--rx-bg) !important;\n}\nhtml[data-rx] body {\nfont-family: var(--rx-sans);\nbackground: var(--rx-bg);\n-webkit-font-smoothing: antialiased;\n-moz-osx-font-smoothing: grayscale;\ntext-rendering: optimizeLegibility;\nfont-synthesis-weight: none;\n}\nrx-gate {\ntop: 0;\n}\nhtml[data-rx]::selection {\nbackground: var(--rx-select, color-mix(in srgb, var(--rx-accent) 26%, transparent));\n}\nhtml[data-rx] :is(\narticle .x-middot-group .text-secondary,\narticle .x-middot-group a[href*='/status/'],\n[data-rx-focal] a[href^='/'] > span.text-secondary,\n[data-rx-focal] .text-secondary:has(a[href*='/status/']),\nmain .sticky .text-subtext2,\nmain div:has(> span > h1.text-headline1) > span .text-secondary,\nmain div:has(> div > svg[data-icon='icon-calendar']),\nmain a:is([href$='/following'], [href$='/followers'], [href$='/verified_followers'])\n) {\nfont-family: var(--rx-sys) !important;\nfont-size: var(--rx-meta) !important;\nline-height: 16px;\nletter-spacing: 0 !important;\n}\nhtml[data-rx] main a:is([href$='/following'], [href$='/followers'], [href$='/verified_followers']) > span,\nhtml[data-rx] main a:is([href$='/following'], [href$='/followers'], [href$='/verified_followers']) > span > span {\nfont-size: inherit !important;\nfont-weight: 400 !important;\n}\nhtml[data-rx] main a:is([href$='/following'], [href$='/followers'], [href$='/verified_followers']) .text-primary {\nfont-weight: 500 !important;\n}\n@media (min-width: 1000px) {\nhtml:not([data-rx-route='chat']) [data-rx-navcol] {\ndisplay: none !important;\n}\n}\nhtml[data-rx-grok='hide'] button[aria-label*='Grok' i] {\ndisplay: none !important;\n}\n:is(\na[aria-label*='Grok' i],\na[href='/i/grok'],\na[href^='https://grok.com'],\n[data-grok-composer],\n[data-subscription-welcome],\n[data-claim-plan-card],\n[data-spaces-dock],\n[data-engagement-action='generic'],\n[aria-label='Send money'],\nbody > button.shadow-popup,\n[data-rx-hide]\n) {\ndisplay: none !important;\n}\nhtml[data-rx-badges='hide'] [aria-label^='Verified'] {\ndisplay: none !important;\n}\n[data-rx-aside] {\ndisplay: none !important;\n}\nhtml[data-rx-reveal] [data-rx-aside] {\ndisplay: block !important;\nopacity: 0.5;\n}\n[data-navigation-stop] {\npadding: var(--rx-row-py) var(--rx-row-px) !important;\n}\n[data-rx-focal-row] {\npadding-top: calc(var(--rx-row-py) + 10px) !important;\npadding-bottom: calc(var(--rx-row-py) + 4px) !important;\n}\nhtml[data-rx-banner='slim'] main a[aria-label='Opens header photo'] > div {\naspect-ratio: 4 / 1 !important;\n}\nhtml[data-rx-banner='off'] main a[aria-label='Opens header photo'] {\npointer-events: none;\n}\nhtml[data-rx-banner='off'] main a[aria-label='Opens header photo'] > div {\naspect-ratio: 7 / 1 !important;\nbackground: transparent !important;\n}\nhtml[data-rx-banner='off'] main a[aria-label='Opens header photo'] img {\nvisibility: hidden;\n}\nhtml:not(#rx) [data-rx-meta] {\nfont-family: var(--rx-sys) !important;\nfont-size: var(--rx-meta) !important;\ncolor: var(--rx-ink-3) !important;\n}\nhtml:not(#rx) [data-rx-meta] * {\nfont-size: inherit !important;\n}\nhtml:not(#rx) [data-rx-meta] :is(a, span, button, div) {\ncolor: inherit !important;\nfont-family: inherit !important;\nfont-weight: 400 !important;\n}\nhtml:not(#rx) [data-rx-meta] a,\nhtml:not(#rx) [data-rx-meta] [role='button'],\nhtml:not(#rx) button[data-rx-meta] {\ntext-decoration: underline;\ntext-underline-offset: 3px;\ntext-decoration-color: var(--rx-line-2);\n}\nhtml:not(#rx) [data-rx-meta] svg {\ndisplay: none !important;\n}\nhtml:not(#rx) [data-rx-meta] {\nmargin-inline-start: 0 !important;\npadding-inline-start: 0 !important;\ncolumn-gap: 8px;\n}\nli[data-rx-mark]::before {\ncontent: attr(data-rx-mark);\ndisplay: block;\npadding: 16px var(--rx-row-px) 16px calc(var(--rx-row-px) + 16px);\nfont: 400 var(--rx-meta) / 16px var(--rx-sys);\ncolor: var(--rx-ink);\nbackground:\nradial-gradient(circle, var(--rx-accent) 3px, transparent 3.6px) var(--rx-row-px) 50% / 8px 8px no-repeat,\nlinear-gradient(var(--rx-ink), var(--rx-ink)) right var(--rx-row-px) top 50% / calc(100% - var(--rx-row-px) * 2 - 196px) 1px no-repeat;\nborder-bottom: 1px solid var(--rx-line);\n}\n:is(button, [role='button'], a):is([aria-label='Previous'], [aria-label='Next'], [aria-label^='Previous slide'], [aria-label^='Next slide']) {\nwidth: 32px !important;\nheight: 32px !important;\nmin-width: 32px !important;\nmin-height: 32px !important;\nborder-radius: 4px !important;\nborder: 0 !important;\nbackground-color: var(--rx-glass) !important;\nbackdrop-filter: var(--rx-glass-filter);\n-webkit-backdrop-filter: var(--rx-glass-filter);\nbox-shadow: var(--rx-glass-edge) !important;\nborder-radius: 999px !important;\ncolor: var(--rx-ink) !important;\ntransition: background-color var(--rx-fast) var(--rx-ease), opacity var(--rx-fast) var(--rx-ease);\n}\n:is(button, [role='button'], a):is([aria-label='Previous'], [aria-label='Next'], [aria-label^='Previous slide'], [aria-label^='Next slide']):hover {\nbackground-color: color-mix(in srgb, var(--rx-bg) 88%, transparent) !important;\n}\n:is(button, [role='button'], a):is([aria-label='Previous'], [aria-label='Next'], [aria-label^='Previous slide'], [aria-label^='Next slide']) > div,\n:is(button, [role='button'], a):is([aria-label='Previous'], [aria-label='Next'], [aria-label^='Previous slide'], [aria-label^='Next slide']) > div > div,\n:is(button, [role='button'], a):is([aria-label='Previous'], [aria-label='Next'], [aria-label^='Previous slide'], [aria-label^='Next slide']) > div > span {\nbackground-color: transparent !important;\nmin-width: 0 !important;\nmin-height: 0 !important;\n}\n:is(button, [role='button'], a):is([aria-label='Previous'], [aria-label='Next'], [aria-label^='Previous slide'], [aria-label^='Next slide']) svg {\nwidth: 14px !important;\nheight: 14px !important;\ncolor: var(--rx-ink) !important;\nfill: currentColor;\n}\nhtml:not(#rx) [data-testid='HoverCard'] {\nborder-radius: 6px !important;\noverflow: hidden;\n}\nhtml:not(#rx) [data-testid='HoverCard'] > div {\nborder-radius: 6px !important;\nborder: 1px solid var(--rx-line-2) !important;\nbox-shadow: var(--rx-shadow) !important;\n}\nhtml:not(#rx) [data-testid='HoverCard'] [data-rx-name] {\nfont-family: var(--rx-sans) !important;\nfont-weight: 620 !important;\nfont-size: 18px !important;\nline-height: 24px !important;\nletter-spacing: -0.02em;\n}\nhtml:not(#rx) [data-testid='HoverCard'] [data-rx-handle],\nhtml:not(#rx) [data-testid='HoverCard'] a:is([href$='/following'], [href$='/followers'], [href$='/verified_followers']) span {\nfont-family: var(--rx-sys) !important;\nfont-size: var(--rx-meta) !important;\nfont-weight: 400 !important;\n}\nhtml:not(#rx) [data-testid='HoverCard'] a:is([href$='/following'], [href$='/followers'], [href$='/verified_followers']) > span:first-child span {\ncolor: var(--rx-ink) !important;\nfont-weight: 500 !important;\n}\nhtml:not(#rx) [data-testid='HoverCard'] :is([data-testid$='-follow'], [data-testid$='-unfollow'], button[role='button']:not([aria-label])) {\nborder-radius: 4px !important;\nmin-height: 32px !important;\n}\nhtml:not(#rx) [data-testid='HoverCard'] :is([data-testid$='-follow'], [data-testid$='-unfollow']) span {\nfont-size: 13px !important;\n}\nhtml[data-rx-avatars='mono']:not(#rx) [data-testid='HoverCard'] img {\nfilter: grayscale(1) contrast(1.04);\n}\n[role='tooltip'] {\nbackground-color: var(--rx-ink) !important;\nborder-radius: 3px !important;\npadding: 4px 7px !important;\nbox-shadow: var(--rx-shadow) !important;\nborder: 0 !important;\n}\n[role='tooltip'] [dir] {\nbackground-color: transparent !important;\npadding: 0 !important;\nborder-radius: 0 !important;\nfont-family: var(--rx-sys) !important;\nfont-size: calc(var(--rx-meta) - 1px) !important;\nline-height: 15px !important;\nfont-weight: 400 !important;\nletter-spacing: 0 !important;\ncolor: var(--rx-bg) !important;\n}\n[data-rx-header] {\ntransition: transform var(--rx-slow) var(--rx-ease), opacity var(--rx-slow) var(--rx-ease) !important;\nwill-change: transform;\n}\nhtml[data-rx-scroll='down']:not([data-rx-route='chat']) [data-rx-header] {\ntransform: translateY(-110%);\nopacity: 0;\npointer-events: none;\n}\n:is(.x-engagement-button, [data-slot='xds-button'], [role='group'] :is(button, a)[data-testid], [data-testid$='-follow'], [data-testid$='-unfollow'], [data-testid='tweetButtonInline'], [data-testid='tweetButton']) {\ntransition: transform var(--rx-fast) var(--rx-ease), color var(--rx-fast) var(--rx-ease), background-color var(--rx-fast) var(--rx-ease), opacity var(--rx-fast) var(--rx-ease);\n}\n:is(.x-engagement-button, [data-slot='xds-button'], [role='group'] :is(button, a)[data-testid], [data-testid$='-follow'], [data-testid$='-unfollow'], [data-testid='tweetButtonInline'], [data-testid='tweetButton']):active {\ntransform: scale(0.96);\n}\n@keyframes rx-pop {\n0% { scale: 0; }\n60% { scale: 1.35; }\n100% { scale: 1; }\n}\n[data-rx-popnow] :is([data-testid='unlike'], [data-testid='removeBookmark']) > div:first-child::before,\n[data-rx-popnow] :is([data-testid='unlike'], [data-testid='removeBookmark']) > div:first-child::after {\nanimation: rx-pop 0.34s var(--rx-ease);\n}\n:is(article [dir='auto'].whitespace-pre-wrap, [data-testid='tweetText']) {\ntext-wrap: pretty;\n}\n:is(main h1, main h2, [data-testid='primaryColumn'] h2) {\ntext-wrap: balance;\n}\n@keyframes rx-fade {\nfrom { opacity: 0; transform: scale(0.985); }\n}\nhtml:not(#rx) :is([role='menu'], [data-testid='HoverCard'] > div) {\nbackground-color: var(--rx-glass) !important;\nbackdrop-filter: var(--rx-glass-filter) !important;\n-webkit-backdrop-filter: var(--rx-glass-filter) !important;\nbox-shadow: var(--rx-glass-edge), var(--rx-shadow) !important;\nborder: 0 !important;\nborder-radius: 12px !important;\n}\nhtml:not(#rx) [data-testid='HoverCard'] {\nborder-radius: 12px !important;\n}\n[role='menu'] [role^='menuitem'] {\nbackground-color: transparent !important;\ntransition: background-color var(--rx-fast) var(--rx-ease);\n}\n[role='menu'] [role^='menuitem']:hover {\nbackground-color: var(--rx-hover) !important;\n}\n@media (prefers-reduced-motion: reduce) {\n* { animation: none !important; transition: none !important; }\n}\n[role='menu'] {\nbackground-color: var(--rx-elev) !important;\nbackdrop-filter: none !important;\n-webkit-backdrop-filter: none !important;\npadding-block: 6px !important;\nmin-width: 240px;\n}\n[role='menu'] [role^='menuitem'] {\nmin-height: 0 !important;\npadding-block: 9px !important;\nborder-radius: 0 !important;\n}\n[role='menu'] [role^='menuitem'] [dir] {\nfont-family: var(--rx-sans) !important;\nfont-size: 14px !important;\nline-height: 20px !important;\nfont-weight: 450 !important;\nletter-spacing: -0.006em;\n}\n[role='menu'] [role^='menuitem'] svg {\nwidth: 17px !important;\nheight: 17px !important;\ncolor: var(--rx-ink-2) !important;\n}\n[role='menu'] [role^='menuitem']:hover svg {\ncolor: var(--rx-ink) !important;\n}\n[data-rx-popover] {\nbackground-color: var(--rx-elev) !important;\nbackdrop-filter: none !important;\n-webkit-backdrop-filter: none !important;\nbox-shadow: var(--rx-glass-edge), var(--rx-shadow) !important;\nborder: 0 !important;\nborder-radius: 12px !important;\n}\n[data-rx-popover] :is(span, div) {\nfont-family: var(--rx-sans) !important;\nfont-size: 13.5px !important;\nline-height: 19px !important;\nfont-weight: 400 !important;\ncolor: var(--rx-ink-2) !important;\ntext-transform: var(--rx-case, lowercase);\n}\n[data-rx-popover] [data-rx-pop-title] {\nfont-family: var(--rx-sys) !important;\nfont-size: 12px !important;\nfont-weight: 400 !important;\nletter-spacing: 0;\ncolor: var(--rx-ink-3) !important;\n}\n[data-rx-popover] svg {\nwidth: 15px !important;\nheight: 15px !important;\ncolor: var(--rx-ink-3) !important;\n}\n@keyframes rx-dots {\n0%, 100% { background: var(--rx-line-2); box-shadow: -11px 0 var(--rx-ink-2), 11px 0 var(--rx-line-2); }\n33% { background: var(--rx-ink-2); box-shadow: -11px 0 var(--rx-line-2), 11px 0 var(--rx-line-2); }\n66% { background: var(--rx-line-2); box-shadow: -11px 0 var(--rx-line-2), 11px 0 var(--rx-ink-2); }\n}\n[role='progressbar']:not([aria-valuenow]):has(svg circle) {\ndisplay: flex !important;\nalign-items: center !important;\njustify-content: center !important;\nmin-height: 26px;\n}\n[role='progressbar']:not([aria-valuenow]):has(svg circle) > * {\ndisplay: none !important;\n}\n[role='progressbar']:not([aria-valuenow]):has(svg circle)::after {\ncontent: '';\nwidth: 5px;\nheight: 5px;\nborder-radius: 50%;\nanimation: rx-dots 1.05s infinite var(--rx-ease);\n}\n[role='menu'] [role^='menuitem'][aria-checked='true'] svg,\n[role='menu'] [role^='menuitem'] [aria-checked='true'] svg {\ncolor: var(--rx-ink) !important;\n}\nhtml:not(#rx) {\n--rx-elev: color-mix(in srgb, var(--rx-ink) 5.5%, var(--rx-bg));\n}\nhtml:not(#rx)[data-theme='light'] {\n--rx-elev: var(--rx-surface);\n}\nhtml:not(#rx) :is([role='menu'], [data-rx-popover], [data-testid='HoverCard'] > div) {\nbackground-color: var(--rx-elev) !important;\nbackdrop-filter: none !important;\n-webkit-backdrop-filter: none !important;\nbox-shadow: inset 0 0 0 1px color-mix(in srgb, var(--rx-ink) 10%, transparent), var(--rx-shadow) !important;\n}\n[role='menu'] [role='separator'],\n[role='menu'] hr {\nbackground-color: var(--rx-line) !important;\nborder-color: var(--rx-line) !important;\n}\nhtml:not(#rx) :is([data-testid='tweetText'], article [dir='auto'].whitespace-pre-wrap) a[href^='https://t.co'] {\ncolor: var(--rx-ink) !important;\ntext-decoration: underline !important;\ntext-decoration-thickness: 1px !important;\ntext-underline-offset: 3px;\ntext-decoration-color: var(--rx-ink-3) !important;\ntransition: text-decoration-color var(--rx-fast) var(--rx-ease);\n}\n:is([data-testid='tweetText'], article [dir='auto'].whitespace-pre-wrap) a[href^='https://t.co']:hover {\ntext-decoration-color: var(--rx-ink) !important;\n}\n:is([data-testid='tweetText'], article [dir='auto'].whitespace-pre-wrap) a[href^='https://t.co']::after {\ncontent: '↗';\ndisplay: inline-block;\nmargin-inline-start: 3px;\nfont-size: 0.9em;\nline-height: 1;\ncolor: var(--rx-ink-3);\ntext-decoration: none;\ntransition: color var(--rx-fast) var(--rx-ease), transform var(--rx-slow) var(--rx-ease);\n}\n:is([data-testid='tweetText'], article [dir='auto'].whitespace-pre-wrap) a[href^='https://t.co']:hover {\ncolor: var(--rx-ink) !important;\n}\n:is([data-testid='tweetText'], article [dir='auto'].whitespace-pre-wrap) a[href^='https://t.co']:hover::after {\ncolor: var(--rx-ink);\ntransform: translate(1px, -1px);\n}\n:is([data-testid='tweetText'], article [dir='auto'].whitespace-pre-wrap) a[href^='/']:not([href^='/hashtag']):not([href^='/search']) {\ncolor: var(--rx-ink) !important;\nfont-weight: 500 !important;\ntext-decoration: none !important;\n}\n:is([data-testid='tweetText'], article [dir='auto'].whitespace-pre-wrap) a[href^='/']:not([href^='/hashtag']):not([href^='/search']):hover {\ntext-decoration: underline !important;\ntext-decoration-thickness: 1px !important;\ntext-underline-offset: 3px;\ntext-decoration-color: var(--rx-line-2) !important;\n}\n:is([data-testid='tweetText'], article [dir='auto'].whitespace-pre-wrap) a:is([href^='/hashtag'], [href^='/search']) {\ncolor: var(--rx-ink-2) !important;\ntext-decoration: none !important;\nfont-weight: inherit !important;\n}\n:is([data-testid='tweetText'], article [dir='auto'].whitespace-pre-wrap) a:is([href^='/hashtag'], [href^='/search']):hover {\ncolor: var(--rx-ink) !important;\n}\narticle:not([data-rx-focal]) [data-rx-un3] {\nposition: relative;\n}\narticle:not([data-rx-focal]) [data-rx-caret] {\nposition: absolute !important;\nright: -8px;\ntop: 50%;\ntransform: translateY(-50%);\nmargin: 0 !important;\n}\narticle[data-rx-signal] [data-rx-time]::before {\ncontent: '✦' !important;\ndisplay: inline-block;\nline-height: 1;\nmargin-inline-end: 6px;\nfont-size: 0.85em;\ncolor: var(--rx-accent);\ntransform: translateY(0.1em);\ntransition: none;\n}\narticle[data-rx-signal]:hover [data-rx-time][data-rx-why]::before {\ncontent: attr(data-rx-why) '  ✦' !important;\nwhite-space: pre;\ncolor: var(--rx-ink-3);\nfont-family: var(--rx-sys);\n}\n[data-rx-menu-head],\n[data-rx-menu-head] * {\nbackground-color: transparent !important;\nfont-family: var(--rx-sys) !important;\nfont-size: 12px !important;\nfont-weight: 400 !important;\ncolor: var(--rx-ink-3) !important;\n}\n[data-rx-menu-head] {\nborder-bottom: 1px solid var(--rx-line) !important;\npadding-block: 6px 8px !important;\nmin-height: 0 !important;\n}\nhtml:not(#rx) [data-rx-sort] {\ndisplay: inline-flex !important;\nalign-items: center !important;\ngap: 7px;\ntext-decoration: none !important;\nbackground: transparent !important;\n}\nhtml:not(#rx) [data-rx-sort]::before {\ncontent: '排序 ·';\nwhite-space: pre;\nfont-family: var(--rx-sys);\nfont-size: var(--rx-meta);\ncolor: var(--rx-ink-3);\n}\nhtml:not(#rx) [data-rx-sort] span {\nfont-family: var(--rx-sys) !important;\nfont-size: var(--rx-meta) !important;\nfont-weight: 400 !important;\ncolor: var(--rx-ink-2) !important;\ntext-transform: var(--rx-case, lowercase);\ntext-decoration: none !important;\n}\nhtml:not(#rx) [data-rx-sort] svg {\ndisplay: inline-block !important;\nwidth: 12px !important;\nheight: 12px !important;\ncolor: var(--rx-ink-3) !important;\n}\nhtml:not(#rx) [data-rx-sort]:hover span,\nhtml:not(#rx) [data-rx-sort]:hover svg {\ncolor: var(--rx-ink) !important;\n}\nhtml:not(#rx) article[data-rx-hasmore] :is([data-testid='tweetText'], [dir='auto'].whitespace-pre-wrap):not([role='link'] *)::after {\ncontent: '\\2009…\\00a0展开';\nwhite-space: nowrap;\ncolor: var(--rx-ink-2);\ncursor: pointer;\ntransition: color var(--rx-fast) var(--rx-ease);\n}\nhtml:not(#rx) article[data-rx-hasmore] :is([data-testid='tweetText'], [dir='auto'].whitespace-pre-wrap):not([role='link'] *):hover::after {\ncolor: var(--rx-ink);\n}\n:is([data-rx-more], [data-testid='tweet-text-show-more-link']) {\ndisplay: none !important;\n}\nhtml:not(#rx) [data-rx-date],\nhtml:not(#rx) [data-rx-date] * {\nfont-size: 0 !important;\n}\nhtml:not(#rx) [data-rx-date]::after {\ncontent: attr(data-rx-date);\nfont-family: var(--rx-sys);\nfont-size: var(--rx-meta);\ncolor: var(--rx-ink-3);\n}\nhtml[data-rx-app='classic'] article[data-rx-pinned] > div > div > div:first-child {\ndisplay: none !important;\n}\nhtml:not(#rx) article[data-rx-pinned] [data-rx-time]::before {\ncontent: '已置顶' !important;\ndisplay: inline-block;\nline-height: inherit;\nmargin-inline-start: 6px;\npadding-inline-start: 11px;\nmargin-inline-end: 10px;\nbackground: radial-gradient(circle at 3px 55%, var(--rx-accent) 2.5px, transparent 3px) no-repeat;\ncolor: var(--rx-ink-3);\nfont-family: var(--rx-sys);\nfont-size: 1em;\ntransform: none;\n}\nhtml:not([data-rx-ready]) :is(main, [data-testid='primaryColumn']) {\nopacity: 0 !important;\n}\nhtml[data-rx-in] :is(main, [data-testid='primaryColumn']) {\nanimation: rx-in 0.18s var(--rx-ease);\n}\n@keyframes rx-in {\nfrom { opacity: 0; }\n}\nhtml:not(#rx) {\n--rx-glass: var(--rx-elev);\n--rx-glass-filter: none;\n}\nhtml:not(#rx) article[data-rx-pinned] [data-rx-time]::before {\nvertical-align: baseline !important;\nline-height: 1 !important;\nfont-weight: 400 !important;\ncolor: var(--rx-ink-3) !important;\n}\nhtml:not(#rx) article[data-rx-signal] [data-rx-time]::before {\ncontent: '' !important;\ndisplay: inline-block;\nwidth: 8px;\nheight: 8px;\nmargin-inline-end: 7px;\nalign-self: center;\nvertical-align: middle;\nbackground: var(--rx-accent);\nclip-path: polygon(50% 0, 61% 39%, 100% 50%, 61% 61%, 50% 100%, 39% 61%, 0 50%, 39% 39%);\ntransform: none;\n}\nhtml:not(#rx) article[data-rx-signal]:hover [data-rx-time][data-rx-why]::before {\ncontent: attr(data-rx-why) !important;\nwidth: auto;\nheight: auto;\nbackground: none;\nclip-path: none;\ncolor: var(--rx-ink-3);\nfont-family: var(--rx-sys);\nfont-size: var(--rx-meta);\nmargin-inline-end: 10px;\n}\narticle[data-rx-unveil] :is([data-testid='tweetText'], [dir='auto'].whitespace-pre-wrap) {\n-webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 3em), transparent) !important;\nmask-image: linear-gradient(to bottom, #000 calc(100% - 3em), transparent) !important;\n-webkit-mask-repeat: no-repeat;\nmask-repeat: no-repeat;\nanimation: rx-unveil 0.7s var(--rx-ease) both;\n}\n@keyframes rx-unveil {\nfrom { -webkit-mask-size: 100% calc(var(--rx-h0, 0px) + 2.6em); mask-size: 100% calc(var(--rx-h0, 0px) + 2.6em); }\nto { -webkit-mask-size: 100% calc(100% + 3em); mask-size: 100% calc(100% + 3em); }\n}\n[role='menu'] {\nmin-width: 0 !important;\nwidth: auto !important;\nmax-width: 280px !important;\npadding: 5px !important;\nborder-radius: 12px !important;\n}\n[role='menu'] [role^='menuitem'] {\npadding: 7px 12px !important;\nborder-radius: 7px !important;\ngap: 0 !important;\n}\n[role='menu'] [role^='menuitem'] [dir] {\nfont-family: var(--rx-sys) !important;\nfont-size: 13.5px !important;\nline-height: 20px !important;\nfont-weight: 400 !important;\ncolor: var(--rx-ink) !important;\ntext-transform: var(--rx-case, lowercase);\n}\n[role='menu'] [role='menuitem'] > div:first-child:has(> svg) {\ndisplay: none !important;\n}\n[role='menu'] [role='menuitem']:has(> div:first-child > svg) > div:not(:first-child) {\nmargin-inline-start: 0 !important;\npadding-inline-start: 0 !important;\n}\n[role='menu'] [data-rx-danger-list] {\ndisplay: flex !important;\nflex-direction: column !important;\n}\n[role='menu'] [data-rx-danger] {\norder: 99;\nmargin-top: 6px !important;\nposition: relative;\n}\n[role='menu'] [data-rx-danger]::before {\ncontent: '';\nposition: absolute;\ninset: -4px 6px auto;\nheight: 1px;\nbackground: var(--rx-line);\n}\n[role='menu'] [data-rx-danger] [dir] {\ncolor: #e5484d !important;\n}\n[role='menu'] [data-rx-danger] ~ [data-rx-danger] {\nmargin-top: 0 !important;\n}\n[role='menu'] [data-rx-danger] ~ [data-rx-danger]::before {\ncontent: none;\n}\nhtml:not(#rx) :is(nav, [role='tablist']) [role='progressbar'] {\ndisplay: none !important;\n}\nhtml:not(#rx) article[data-rx-pinned][data-rx-signal] [data-rx-time]::before,\nhtml:not(#rx) article[data-rx-pinned][data-rx-signal]:hover [data-rx-time][data-rx-why]::before {\ncontent: '已置顶' !important;\nwidth: auto;\nheight: auto;\nclip-path: none;\nalign-self: auto;\nvertical-align: baseline;\nmargin-inline: 6px 10px;\npadding-inline-start: 11px;\nbackground: radial-gradient(circle at 3px 55%, var(--rx-accent) 2.5px, transparent 3px) no-repeat;\ncolor: var(--rx-ink-3);\nfont-family: var(--rx-sys);\nfont-size: 1em;\n}\n[data-rx-popover] svg[data-testid='icon-verified'],\n[data-rx-popover] svg {\ncolor: var(--rx-ink-3) !important;\nfill: currentColor;\n}\n[data-rx-popover] a,\n[data-rx-popover] a span {\ncolor: var(--rx-ink) !important;\n}\n[data-rx-popover] a[href*='premium_sign_up'] {\ndisplay: none !important;\n}";

  // inline-css:entrypoints/x.content/classic.css
  var classic_default = `#react-root,
#layers {
font-family: var(--rx-sans) !important;
}
.r-37j5jr,
[dir],
input,
textarea,
button {
font-family: inherit !important;
}
body {
-webkit-font-smoothing: antialiased;
}
@media (min-width: 1000px) {
header[role='banner'] {
display: none !important;
}
}
main[role='main'] {
align-items: center !important;
}
main[role='main'] > div {
width: min(var(--rx-column-width, 640px), 100%) !important;
max-width: 100% !important;
}
[data-rx-colwrap] {
justify-content: center !important;
}
[data-testid='primaryColumn'] {
width: 100% !important;
max-width: min(var(--rx-column-width, 640px), 100%) !important;
border-inline: 0 !important;
}
[data-testid='sidebarColumn'] {
display: none !important;
}
[data-testid='primaryColumn'] .r-1ye8kvj {
max-width: none !important;
}
html[data-rx-route='chat']:not(#rx) main[role='main'] > div {
--rx-chat-w: min(1000px, calc(50vw + 296px));
width: var(--rx-chat-w) !important;
max-width: none !important;
margin-left: max(0px, calc(var(--rx-chat-w) - var(--rx-column-width, 640px))) !important;
}
html[data-rx-route='chat']:not(#rx) [data-rx-colwrap],
html[data-rx-route='chat']:not(#rx) [data-testid='primaryColumn'] {
width: 100% !important;
max-width: none !important;
}
@media (max-width: 999px) {
html[data-rx-route='chat']:not(#rx) main[role='main'] > div {
width: 100% !important;
margin-left: 0 !important;
}
}
:is(
[data-testid='DMDrawer'],
[data-testid='GrokDrawer'],
[data-testid='chat-drawer-root'],
a[href='/i/grok']
) {
display: none !important;
}
html[data-rx-grok='hide'] :is([aria-label='Grok actions'], button[aria-label*='Grok' i]) {
display: none !important;
}
html[data-rx-grok='show']:not(#rx) [data-testid='GrokDrawer'] {
display: flex !important;
}
html[data-rx-grok='show']:not(#rx) [data-testid='GrokDrawer'][style*='height: 55px'] {
visibility: hidden !important;
pointer-events: none !important;
}
html[data-rx-grok='show']:not(#rx) [data-testid='GrokDrawer'] > div {
background-color: var(--rx-bg) !important;
border: 1px solid var(--rx-line-2) !important;
border-radius: 10px !important;
box-shadow: var(--rx-shadow) !important;
}
html[data-rx-badges='hide'] :is([data-testid='icon-verified'], svg[aria-label='Verified account']) {
display: none !important;
}
[data-testid='primaryColumn'] [role='tablist'] {
justify-content: flex-start !important;
gap: 24px;
padding-inline: var(--rx-row-px);
}
[data-testid='primaryColumn'] [role='tablist'] > [role='presentation'] {
flex: none !important;
}
[data-testid='primaryColumn'] [role='tab'] {
padding-inline: 0 !important;
}
[data-testid='primaryColumn'] [role='tab'] [dir],
[data-testid='primaryColumn'] [role='tab'] span {
font-family: var(--rx-sys) !important;
font-size: var(--rx-meta) !important;
font-weight: 400 !important;
text-transform: var(--rx-case, lowercase);
color: var(--rx-ink-3) !important;
}
[data-testid='primaryColumn'] [role='tab'][aria-selected='true'] [dir],
[data-testid='primaryColumn'] [role='tab'][aria-selected='true'] span,
[data-testid='primaryColumn'] [role='tab']:hover span {
color: var(--rx-ink) !important;
}
[data-testid='primaryColumn'] [role='tab'][aria-selected='true'] [dir],
[data-testid='primaryColumn'] [role='tab'][aria-selected='true'] span {
font-weight: 400 !important;
-webkit-text-stroke: 0.35px currentColor;
}
[data-testid='primaryColumn'] [role='tab']:not([aria-selected='true']) [dir],
[data-testid='primaryColumn'] [role='tab']:not([aria-selected='true']) span {
-webkit-text-stroke: 0.35px var(--rx-bg);
}
[data-testid='primaryColumn'] [role='tab'] [dir],
[data-testid='primaryColumn'] [role='tab'] span {
paint-order: stroke fill;
}
html:not(#rx) [data-testid='primaryColumn'] nav [data-testid='ScrollSnap-prevButtonWrapper']:not(article *),
html:not(#rx) [data-testid='primaryColumn'] nav [data-testid='ScrollSnap-nextButtonWrapper']:not(article *) {
display: none !important;
}
[data-testid='primaryColumn'] [role='tablist'] [role='presentation'], [data-testid='primaryColumn'] [role='tab'], [data-testid='primaryColumn'] [role='tab'] [dir] {
background-color: transparent !important;
transition: color var(--rx-fast) var(--rx-ease);
}
[data-testid='primaryColumn'] [role='tab'][aria-selected='true'] [dir] > div:last-child {
height: 1px !important;
min-width: 100% !important;
border-radius: 0 !important;
background-color: var(--rx-ink) !important;
}
[data-testid='primaryColumn'] [role='tab'] [dir] > svg {
width: 12px !important;
height: 12px !important;
color: var(--rx-ink-3) !important;
margin-inline-start: 4px;
}
[data-testid='primaryColumn'] [aria-label='Manage timelines'] svg {
width: 14px !important;
height: 14px !important;
color: var(--rx-ink-3) !important;
}
[data-testid='primaryColumn'] h2[role='heading'] span {
font-family: var(--rx-sans) !important;
font-weight: 600 !important;
font-size: 18px !important;
letter-spacing: -0.018em;
}
article[data-testid='tweet'] [data-testid='User-Name'] a:first-child span {
font-weight: 470 !important;
}
article[data-testid='tweet'] [data-testid='User-Name'] > div[data-rx-unh] [dir], article[data-testid='tweet'] [data-testid='User-Name'] > div[data-rx-unh] a {
font-family: var(--rx-sys) !important;
font-size: var(--rx-meta) !important;
color: var(--rx-ink-3) !important;
}
article[data-rx-op] [data-testid='User-Name'] > div:first-child::after {
content: '楼主';
align-self: center;
margin-inline-start: 7px;
padding: 2px 5px 1px;
border-radius: 3px;
background: var(--rx-ink);
color: var(--rx-bg);
font: 600 9.5px/12px var(--rx-sys);
letter-spacing: 0.08em;
text-transform: uppercase;
}
article [data-testid='socialContext'],
article [data-testid='socialContext'], article [data-testid='socialContext'] a {
font-family: var(--rx-sys) !important;
font-size: var(--rx-meta) !important;
font-weight: 400 !important;
color: var(--rx-ink-3) !important;
}
article [data-testid='tweetText'] {
font-family: var(--rx-read) !important;
font-size: var(--rx-read-size) !important;
line-height: var(--rx-read-lh) !important;
letter-spacing: var(--rx-read-track);
color: var(--rx-ink) !important;
}
article [data-testid='tweetText'] a {
font-family: inherit !important;
}
article :is([data-testid='tweetPhoto'], [data-testid='card.wrapper'], .r-1867qdf) {
border-radius: 10px !important;
}
html[data-rx-avatars='mono'] article [data-testid='Tweet-User-Avatar'] img {
filter: grayscale(1) contrast(1.04);
transition: filter var(--rx-slow) var(--rx-ease);
}
html[data-rx-avatars='mono'] article:hover [data-testid='Tweet-User-Avatar'] img {
filter: none;
}
html[data-rx-avatars='off'] article [data-testid='Tweet-User-Avatar'] {
display: none !important;
}
article [data-testid='caret'] {
opacity: 0;
transition: opacity var(--rx-fast) var(--rx-ease);
}
article:hover [data-testid='caret'],
article [data-testid='caret'][aria-expanded='true'] {
opacity: 1;
}
:is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) {
justify-content: flex-start !important;
gap: 22px;
max-width: none !important;
margin-top: 10px !important;
}
:is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) > div {
flex: none !important;
justify-content: flex-start !important;
gap: 22px;
}
:is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) :is(button, a)[data-testid] > div > div:first-child,
:is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) button[aria-label='Share post'] > div > div:first-child {
width: 0 !important;
min-width: 0 !important;
margin: 0 !important;
padding: 0 !important;
overflow: hidden !important;
opacity: 0 !important;
}
:is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) [data-testid='reply'] { --rx-label: '回复'; }
:is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) [data-testid='retweet'] { --rx-label: '转帖'; }
:is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) [data-testid='unretweet'] { --rx-label: '转帖'; }
:is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) [data-testid='like'] { --rx-label: '喜欢'; }
:is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) [data-testid='unlike'] { --rx-label: '喜欢'; }
:is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) [data-testid='bookmark'] { --rx-label: '书签'; }
:is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) [data-testid='removeBookmark'] { --rx-label: '书签'; }
:is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) button[aria-label='Share post'] { --rx-label: '分享'; }
html[data-rx-keep] :is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) [data-testid='bookmark'] { --rx-label: '收藏'; }
html[data-rx-keep] :is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) [data-testid='removeBookmark'] { --rx-label: '收藏'; }
:is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) :is(button, a) > div {
align-items: baseline !important;
font-family: var(--rx-sys) !important;
font-size: var(--rx-meta) !important;
color: var(--rx-ink-3) !important;
min-height: 0 !important;
transition: color var(--rx-fast) var(--rx-ease);
}
article:hover [role='group'] :is(button, a) > div {
color: var(--rx-ink-2) !important;
}
:is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) :is(button, a):hover > div,
:is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) :is([data-testid='unlike'], [data-testid='unretweet'], [data-testid='removeBookmark']) > div {
color: var(--rx-ink) !important;
}
:is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) :is(button, a) > div:first-child::before {
content: var(--rx-label, '');
}
html:not(#rx) :is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) :is(:is(button, a)[data-testid], button[aria-label='Share post']) > div > div:first-child {
align-self: flex-start;
}
html:not(#rx) :is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) :is(:is(button, a)[data-testid], button[aria-label='Share post']) > div {
padding-top: 7px !important;
margin-bottom: -2px !important;
}:is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) :is([data-testid='unlike'], [data-testid='unretweet'], [data-testid='removeBookmark']) > div:first-child {
position: relative !important;
overflow: visible !important;
}
:is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) [data-testid='unlike'] > div:first-child::before,
:is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) [data-testid='unretweet'] > div:first-child::after {
content: '';
position: absolute !important;
inset-inline-start: -10px;
top: 17px;
transform: translateY(-50%) !important;
width: 5px;
height: 5px;
margin: 0 !important;
border-radius: 50%;
background: var(--rx-accent);
pointer-events: none;
}
:is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) [data-testid='unlike'] > div:first-child::after {
content: '喜欢';
order: -1;
}
:is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) [data-testid='app-text-transition-container'],
:is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) [data-testid='app-text-transition-container'] > span, [data-testid='app-text-transition-container'] > span > span {
font-family: var(--rx-sys) !important;
font-size: var(--rx-meta) !important;
color: inherit !important;
}
:is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) :is(button, a) > div > div:last-child {
padding-inline-start: 5px;
transition: max-width var(--rx-slow) var(--rx-ease), opacity var(--rx-slow) var(--rx-ease);
max-width: 8ch;
}
html[data-rx-counts='off'] article:not([data-rx-focal]) [role='group'] :is(button, a) > div > div:last-child {
display: none !important;
}
html[data-rx-counts='hover'] article:not([data-rx-focal]) [role='group'] :is(button, a) > div > div:last-child {
max-width: 0;
opacity: 0;
overflow: hidden;
}
html[data-rx-counts='hover'] article:not([data-rx-focal]):hover [role='group'] :is(button, a) > div > div:last-child {
max-width: 8ch;
opacity: 1;
}
article[data-rx-focal] [data-testid='tweetText'] {
font-family: var(--rx-read) !important;
font-size: calc(var(--rx-read-size) + 2px) !important;
line-height: calc(var(--rx-read-lh) + 3px) !important;
letter-spacing: -0.008em;
}
[data-testid='postCta'] a {
background-color: transparent !important;
border: 1px solid var(--rx-line-2) !important;
border-radius: 4px !important;
min-height: 0 !important;
padding: 9px 12px !important;
}
[data-testid='postCta'] a span {
font-size: 13.5px !important;
}
[data-testid='postCta'] a svg {
width: 14px !important;
height: 14px !important;
color: var(--rx-ink-3) !important;
}
[data-testid='postCta'] a img {
border-radius: 50% !important;
}
html[data-rx-face='mono'] article[data-rx-focal] [data-testid='tweetText'] {
font-family: var(--rx-mono) !important;
}
article[data-rx-focal] a[href*='/status/'] time,
article[data-rx-focal] a[href*='/status/']:has(time) ~ * {
font-family: var(--rx-sys) !important;
font-size: var(--rx-meta) !important;
color: var(--rx-ink-3) !important;
}
[data-testid='UserProfileHeader_Items'],
[data-testid='UserProfileHeader_Items'] [dir], [data-testid='UserProfileHeader_Items'] a, [data-testid='UserProfileHeader_Items'] > span,
[data-testid='primaryColumn'] :is(a, button):is([href$='/following'], [href$='/followers'], [href$='/verified_followers'], [href$='/affiliates'], [data-rx-affil], [data-rx-fcount]) span {
font-family: var(--rx-sys) !important;
font-size: var(--rx-meta) !important;
}
[data-testid='UserProfileHeader_Items'] svg {
display: none !important;
}
[data-testid='UserProfileHeader_Items'] {
column-gap: 14px !important;
row-gap: 2px !important;
align-items: baseline !important;
}
[data-testid='UserProfileHeader_Items'] > *:not(:last-child) {
margin-inline-end: 16px !important;
}
[data-testid='UserProfileHeader_Items'] a {
text-decoration: none !important;
}
[data-testid='UserProfileHeader_Items'] a[data-testid='UserUrl'] span {
color: var(--rx-ink) !important;
text-decoration: underline !important;
text-underline-offset: 3px;
text-decoration-color: var(--rx-line-2) !important;
}
[data-testid='primaryColumn'] :is([data-testid$='-follow'], [data-testid$='-unfollow'], [data-testid='editProfileButton'], [data-testid='userActions'], [data-testid='sendDMFromProfile']) {
border-radius: 4px !important;
min-height: 32px !important;
min-width: 32px !important;
}
[data-testid='cellInnerDiv'][data-rx-mark]::before {
content: attr(data-rx-mark);
display: block;
padding: 16px var(--rx-row-px) 16px calc(var(--rx-row-px) + 16px);
font: 400 var(--rx-meta) / 16px var(--rx-sys);
color: var(--rx-ink);
background:
radial-gradient(circle, var(--rx-accent) 3px, transparent 3.6px) var(--rx-row-px) 50% / 8px 8px no-repeat,
linear-gradient(var(--rx-ink), var(--rx-ink)) right var(--rx-row-px) top 50% / calc(100% - var(--rx-row-px) * 2 - 196px) 1px no-repeat;
}
#layers [role='dialog'][aria-labelledby='modal-header'],
#layers [aria-modal='true'] [aria-labelledby='modal-header'] {
border-radius: 8px !important;
border: 1px solid var(--rx-line-2) !important;
box-shadow: var(--rx-shadow) !important;
}
html:not(#rx) [data-rx-dpanel] {
border-radius: 0 !important;
}
[data-testid='unsentButton'],
[data-testid='unsentButton'] [dir], [data-testid='unsentButton'] > div {
font-family: var(--rx-sys) !important;
font-size: 12px !important;
font-weight: 400 !important;
color: var(--rx-ink-2) !important;
text-transform: var(--rx-case, lowercase);
background-color: transparent !important;
}
[data-testid='unsentButton']:hover [dir] {
color: var(--rx-ink) !important;
}
:is([data-testid^='tweetTextarea_'], .public-DraftEditorPlaceholder-inner) {
font-size: 16.5px !important;
line-height: 24px !important;
letter-spacing: -0.006em;
}
.public-DraftEditorPlaceholder-inner {
color: var(--rx-ink-3) !important;
}
[data-testid='toolBar'] :is(button, [role='button']) svg {
color: var(--rx-ink-3) !important;
}
[data-testid='toolBar'] :is(button, [role='button']):hover svg {
color: var(--rx-ink) !important;
}
[data-testid='toolBar'] :is(button, [role='button']) svg {
width: 18px !important;
height: 18px !important;
}
:is([data-testid='tweetButton'], [data-testid='tweetButtonInline']) {
border-radius: 4px !important;
min-height: 32px !important;
padding-inline: 16px !important;
background-color: var(--rx-ink) !important;
border: 0 !important;
}
:is([data-testid='tweetButton'], [data-testid='tweetButtonInline']) [dir], :is([data-testid='tweetButton'], [data-testid='tweetButtonInline']) > div {
font-size: 13px !important;
font-weight: 500 !important;
color: var(--rx-bg) !important;
background-color: transparent !important;
}
:is([data-testid='tweetButton'], [data-testid='tweetButtonInline'])[aria-disabled='true'] {
opacity: 0.32 !important;
}
button[aria-label='Everyone can reply'] [dir],
button[aria-label^='Accounts you follow'] [dir],
button[aria-label^='Only accounts you mention'] [dir] {
font-family: var(--rx-sys) !important;
font-size: var(--rx-meta) !important;
font-weight: 400 !important;
color: var(--rx-ink-2) !important;
}
button[aria-label='Everyone can reply'] svg {
display: none !important;
}
article[data-testid='notification'] > div > div:first-child svg {
width: 15px !important;
height: 15px !important;
color: var(--rx-ink-3) !important;
}
article[data-testid='notification'][data-rx-kind='like'] > div > div:first-child svg {
color: var(--rx-accent) !important;
}
article[data-testid='notification'] ul[role='list'] {
zoom: 0.75;
}
html[data-rx-avatars='mono'] article[data-testid='notification'] ul[role='list'] img {
filter: grayscale(1) contrast(1.04);
}
article[data-testid='notification'] [dir] {
font-size: 14.5px !important;
line-height: 21px !important;
}
article[data-testid='notification'] > div > div:first-child {
padding-top: 5px !important;
}
article[data-testid='notification'] ul[role='list'] {
margin-bottom: 0 !important;
}
html:not(#rx) article[data-testid='notification'] [data-rx-faces] {
margin-bottom: 6px !important;
}
article[data-testid='notification'] [data-testid='tweetText'] {
color: var(--rx-ink-2) !important;
font-size: 14px !important;
line-height: 20px !important;
margin-top: 2px;
}
article[data-testid='notification'] [data-testid='tweetText'] a {
font-size: inherit !important;
color: inherit !important;
}
article[data-testid='notification'] time {
color: var(--rx-ink-3) !important;
}
article[data-testid='notification'] > div > div:last-child img {
border-radius: 6px !important;
}
article[data-testid='notification'] b,
article[data-testid='notification'] strong,
article[data-testid='notification'] a[href^='/'] span {
font-weight: 560 !important;
}
article[data-testid='notification'] img:not([alt]) ,
article[data-testid='notification'] .r-1867qdf {
border-radius: 4px !important;
}
[data-testid='primaryColumn'] [role='tablist'] > [role='presentation'],
[data-testid='primaryColumn'] [role='tab'],
[data-testid='primaryColumn'] [role='tab'] > div {
min-width: 0 !important;
padding-inline: 0 !important;
margin-inline: 0 !important;
flex-grow: 0 !important;
}
:is([data-testid$='-follow'], [data-testid$='-unfollow']) {
min-height: 30px !important;
height: 30px !important;
min-width: 0 !important;
padding-inline: 14px !important;
border-radius: 4px !important;
box-shadow: none !important;
}
[data-testid$='-follow'] {
background-color: var(--rx-ink) !important;
border-color: var(--rx-ink) !important;
}
[data-testid$='-unfollow'] {
background-color: transparent !important;
border: 1px solid var(--rx-line-2) !important;
}
:is([data-testid$='-follow'], [data-testid$='-unfollow']) [dir], :is([data-testid$='-follow'], [data-testid$='-unfollow']) > div {
font-size: 13px !important;
font-weight: 500 !important;
letter-spacing: -0.003em;
background-color: transparent !important;
}
[data-testid$='-follow'] [dir] {
color: var(--rx-bg) !important;
}
[data-testid$='-unfollow'] [dir] {
color: var(--rx-ink) !important;
}
html:not(#rx) :is([data-testid='HoverCard'], [data-testid='UserDescription']) [dir] a {
color: var(--rx-ink) !important;
text-decoration: underline !important;
text-decoration-thickness: 1px !important;
text-underline-offset: 3px;
text-decoration-color: var(--rx-line-2) !important;
}
[data-testid='toolBar'] [role='tablist'] {
padding-inline: 0 !important;
gap: 14px !important;
}
:is(button, [role='button']):is([aria-label^='Add photos'], [aria-label^='Add a GIF'], [aria-label*='emoji' i], [aria-label*='location' i], [aria-label^='Schedule'], [aria-label*='poll' i], [aria-label*='sensitive' i], [aria-label^='Mark'], [aria-label^='Add a flag'], [aria-label^='Content warning']) :is(svg, div) {
color: var(--rx-ink-3) !important;
background-color: transparent !important;
}
:is(button, [role='button']):is([aria-label^='Add photos'], [aria-label^='Add a GIF'], [aria-label*='emoji' i], [aria-label*='location' i], [aria-label^='Schedule'], [aria-label*='poll' i], [aria-label*='sensitive' i], [aria-label^='Mark'], [aria-label^='Add a flag'], [aria-label^='Content warning']):hover :is(svg, div) {
color: var(--rx-ink) !important;
}
:is(button, [role='button']):is([aria-label^='Add photos'], [aria-label^='Add a GIF'], [aria-label*='emoji' i], [aria-label*='location' i], [aria-label^='Schedule'], [aria-label*='poll' i], [aria-label*='sensitive' i], [aria-label^='Mark'], [aria-label^='Add a flag'], [aria-label^='Content warning']) svg {
width: 17px !important;
height: 17px !important;
}
[data-testid='toolBar'] svg {
color: var(--rx-ink-3) !important;
}
:is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) [data-testid='removeBookmark'] > div:first-child::after {
content: '';
position: absolute !important;
inset-inline-start: -10px;
top: 17px;
transform: translateY(-50%) !important;
width: 5px;
height: 5px;
margin: 0 !important;
border-radius: 50%;
background: var(--rx-accent);
pointer-events: none;
}
[aria-modal='true'] [role='group'] {
justify-content: center !important;
}
[data-testid='primaryColumn'] [data-testid='cellInnerDiv'] > div:is(.r-1igl3o0, .r-j5o65s).r-qklmqi {
border-bottom-color: transparent !important;
position: relative;
}
[data-testid='primaryColumn'] [data-testid='cellInnerDiv'] > div:is(.r-1igl3o0, .r-j5o65s).r-qklmqi::after {
content: '';
position: absolute;
left: 60px;
right: 16px;
bottom: 0;
height: 1px;
background: var(--rx-line);
pointer-events: none;
}
html[data-rx-avatars='off'] [data-testid='primaryColumn'] [data-testid='cellInnerDiv'] > div:is(.r-1igl3o0, .r-j5o65s).r-qklmqi::after {
left: 16px;
}
[data-rx-header] > div:first-child {
background-color: var(--rx-glass) !important;
backdrop-filter: var(--rx-glass-filter) !important;
-webkit-backdrop-filter: var(--rx-glass-filter) !important;
}
[data-testid='primaryColumn'] [data-testid='cellInnerDiv'] > div > div button[role='button']:not([data-testid]):not(article *):not([data-testid='UserCell'] *) :is(span, div) {
font-family: var(--rx-sans) !important;
font-size: 14px !important;
line-height: 20px !important;
font-weight: 400 !important;
color: var(--rx-ink-2) !important;
}
[data-testid='primaryColumn'] [data-testid='cellInnerDiv'] > div > div button[role='button']:not([data-testid]):not(article *):not([data-testid='UserCell'] *):hover :is(span, div) {
color: var(--rx-ink) !important;
}
[data-testid='primaryColumn'] [data-testid='cellInnerDiv'] > div > div button[role='button']:not([data-testid]):not(article *):not([data-testid='UserCell'] *) {
background-color: transparent !important;
}
[data-testid='UserCell'] a[role='link']:not([tabindex='-1']) span {
font-weight: 470 !important;
}
[data-testid='UserCell'] a[tabindex='-1'] span {
font-family: var(--rx-sys) !important;
color: var(--rx-ink-3) !important;
}
[data-testid='UserCell'] div[dir='auto']:not([id]) {
color: var(--rx-ink-2) !important;
}
[data-testid='UserCell'] div[dir='auto']:not([id]) a {
color: var(--rx-ink) !important;
text-decoration: underline !important;
text-decoration-thickness: 1px !important;
text-underline-offset: 3px;
text-decoration-color: var(--rx-line-2) !important;
}
[data-testid='UserCell'] {
background-color: transparent !important;
transition: background-color var(--rx-fast) var(--rx-ease);
}
[data-testid='UserCell']:hover {
background-color: var(--rx-hover-faint) !important;
}
[data-rx-composer] :is(button, [role='button']):not([data-testid^='tweetButton']) :is(svg, div) {
color: var(--rx-ink-3) !important;
background-color: transparent !important;
}
[data-rx-composer] :is(button, [role='button']):not([data-testid^='tweetButton']):hover :is(svg, div) {
color: var(--rx-ink) !important;
}
[data-rx-composer] :is(button, [role='button']):not([data-testid^='tweetButton']) svg {
width: 17px !important;
height: 17px !important;
}
[data-rx-composer] [role='tablist'] {
padding-inline: 0 !important;
gap: 14px !important;
}
[data-rx-composer] [role='tablist'] > [role='presentation'] {
flex: none !important;
min-width: 0 !important;
padding-inline: 0 !important;
}
[data-testid='caret'] svg, [data-testid='caret'] > div {
color: var(--rx-ink-3) !important;
background-color: transparent !important;
box-shadow: none !important;
}
[data-testid='caret']:hover svg,
[data-testid='caret'][aria-expanded='true'] svg {
color: var(--rx-ink) !important;
}
[data-testid='caret'] svg {
width: 17px !important;
height: 17px !important;
}
article :is(button, [role='button'])[aria-haspopup='menu']:not([data-testid='retweet']):not([data-testid='unretweet']):not([aria-label='Share post']) div {
background-color: transparent !important;
}
[data-rx-searchbox] {
border-radius: 10px !important;
background-color: var(--rx-hover) !important;
border: 1px solid transparent !important;
transition: border-color var(--rx-fast) var(--rx-ease), background-color var(--rx-fast) var(--rx-ease);
}
[data-rx-searchbox]:focus-within {
background-color: transparent !important;
border-color: var(--rx-line-2) !important;
}
[data-rx-searchbox] * {
background-color: transparent !important;
border-color: transparent !important;
}
[data-rx-searchbox] svg {
color: var(--rx-ink-3) !important;
width: 16px !important;
height: 16px !important;
}
input[data-testid='SearchBox_Search_Input'] {
font-family: var(--rx-sans) !important;
color: var(--rx-ink) !important;
}
input[data-testid='SearchBox_Search_Input']::placeholder {
color: var(--rx-ink-3) !important;
}
[data-testid='trend'] span {
font-family: var(--rx-sys) !important;
font-weight: 400 !important;
color: var(--rx-ink-3) !important;
}
[data-testid='trend'] .r-b88u0q,
[data-testid='trend'] .r-b88u0q span {
font-family: var(--rx-sans) !important;
font-weight: 500 !important;
color: var(--rx-ink) !important;
letter-spacing: -0.006em;
}
[data-testid='trend'] {
background-color: transparent !important;
transition: background-color var(--rx-fast) var(--rx-ease);
}
[data-testid='trend']:hover {
background-color: var(--rx-hover-faint) !important;
}
[data-testid='primaryColumn'] a[role='link']:not([data-testid]):is([href^='/i/connect_people'], [href^='/explore'], [href^='/i/trends'], [href^='/i/lists']) span {
color: var(--rx-ink-2) !important;
text-decoration: underline;
text-underline-offset: 3px;
text-decoration-color: var(--rx-line-2);
}
html[data-rx-route='explore'] [data-testid='tweetText'] .r-b88u0q {
font-weight: inherit !important;
background: linear-gradient(to top, transparent 14%, var(--rx-mark) 14% 56%, transparent 56%) !important;
padding: 0 2px;
margin: 0 -2px;
border-radius: 1px;
-webkit-box-decoration-break: clone;
box-decoration-break: clone;
color: var(--rx-mark-ink) !important;
}
article[data-rx-pinned] [data-testid='socialContext'],
article[data-rx-pinned] [data-testid='socialContext'] * {
color: var(--rx-ink-2) !important;
text-transform: var(--rx-case, lowercase);
text-decoration: none !important;
}
article[data-rx-pinned] [data-testid='socialContext']::before {
content: '';
display: inline-block;
width: 5px;
height: 5px;
border-radius: 50%;
background: var(--rx-accent);
margin-inline-end: 7px;
vertical-align: 2px;
}
article[data-rx-pinned] > div > div > div:first-child svg {
display: none !important;
}
html[data-rx-banner='off'] [data-testid='primaryColumn'] a[href$='/header_photo'] {
display: none !important;
}
html[data-rx-banner='slim'] [data-testid='primaryColumn'] a[href$='/header_photo'] [style*='padding-bottom'] {
padding-bottom: 25% !important;
}
[data-rx-profile-head] {
padding: 22px 16px 6px !important;
margin-bottom: 4px !important;
}
[data-rx-profile-top] {
align-items: flex-start !important;
margin-bottom: 14px !important;
}
[data-rx-profile-top] > [data-testid^='UserAvatar-Container'] {
width: 76px !important;
min-width: 76px !important;
margin: 0 !important;
}
html[data-rx-banner='full'] [data-rx-profile-top] > [data-testid^='UserAvatar-Container'],
html[data-rx-banner='slim'] [data-rx-profile-top] > [data-testid^='UserAvatar-Container'] {
margin-top: -38px !important;
}
[data-rx-profile-top] > [data-testid^='UserAvatar-Container'] * {
border-width: 0 !important;
}
:is([data-testid='ownProfilePaymentsButton'], [data-testid$='PaymentsButton']) {
display: none !important;
}
[data-testid='editProfileButton'] {
min-height: 30px !important;
height: 30px !important;
border-radius: 4px !important;
border: 1px solid var(--rx-line-2) !important;
background-color: transparent !important;
}
[data-testid='editProfileButton'] {
padding-inline: 14px !important;
}
[data-testid='editProfileButton'] [dir] {
font-size: 13px !important;
font-weight: 500 !important;
color: var(--rx-ink) !important;
}
[data-rx-profile-head] [data-testid='UserName'] > div > div > div > div:first-child span {
font-family: var(--rx-sans) !important;
font-size: 28px !important;
line-height: 34px !important;
font-weight: 650 !important;
letter-spacing: -0.03em;
color: var(--rx-ink) !important;
}
[data-rx-profile-head] [data-testid='UserName'] > div > div > div > div:not(:first-child) span {
font-family: var(--rx-sys) !important;
font-size: var(--rx-meta) !important;
line-height: 18px !important;
font-weight: 400 !important;
color: var(--rx-ink-3) !important;
}
[data-rx-profile-head] [data-testid='UserName'] {
margin-bottom: 12px !important;
}
[data-testid='UserDescription'],
[data-testid='UserDescription'] span {
font-size: 15px !important;
line-height: 22px !important;
color: var(--rx-ink) !important;
}
[data-testid='UserProfileHeader_Items'] {
color: var(--rx-ink-3) !important;
}
[data-testid='UserProfileHeader_Items'] :is(span, a) {
color: var(--rx-ink-3) !important;
margin-inline-end: 0 !important;
line-height: 18px !important;
}
[data-testid='UserProfileHeader_Items'] a:not([data-testid='UserUrl']) span {
color: var(--rx-ink-3) !important;
}
[data-rx-profile-head] :is(a, button):is([href$='/following'], [href$='/followers'], [href$='/verified_followers'], [href$='/affiliates'], [data-rx-affil], [data-rx-fcount]) span span {
font-size: var(--rx-meta) !important;
color: var(--rx-ink-3) !important;
font-weight: 400 !important;
}
[data-rx-profile-head] :is(a, button):is([href$='/following'], [href$='/followers'], [href$='/verified_followers'], [href$='/affiliates'], [data-rx-affil], [data-rx-fcount]) > span:first-child span {
color: var(--rx-ink) !important;
font-weight: 500 !important;
}
[data-rx-profile-head] div:has(> a[href$='/following']),
[data-rx-profile-head] div:has(> button[data-rx-fcount]:first-child):first-child {
margin-inline-end: 18px !important;
}
:is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) {
width: 100% !important;
}
:is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) > [data-rx-right] {
margin-inline-start: auto !important;
}
[aria-modal='true'] [role='group'] > [data-rx-right] {
margin-inline-start: 22px !important;
}
:is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) :is(button, a) > div > div:last-child {
padding-inline-start: 4px !important;
margin: 0 !important;
min-width: 0 !important;
}
:is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) [data-testid='app-text-transition-container'],
:is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) [data-testid='app-text-transition-container'] span {
padding: 0 !important;
margin: 0 !important;
min-width: 0 !important;
}
article[data-testid='notification'] {
background-color: transparent !important;
transition: background-color var(--rx-fast) var(--rx-ease);
}
article[data-testid='notification']:hover {
background-color: var(--rx-hover-faint) !important;
}
article[data-testid='tweet']:not([data-rx-focal]):hover {
background-color: var(--rx-hover-faint) !important;
}
article[data-testid='tweet'][data-rx-focal] {
background-color: transparent !important;
}
html {
--rx-row-px: 16px;
}
[data-rx-header] div:has(> h2[role='heading']) {
flex-direction: row !important;
align-items: baseline !important;
gap: 8px;
min-width: 0;
}
[data-testid='primaryColumn'] [data-rx-header] h2[role='heading'] span {
font-size: 15.5px !important;
line-height: 20px !important;
font-weight: 600 !important;
letter-spacing: -0.012em;
}
[data-rx-header] h2[role='heading'] + div,
[data-rx-header] h2[role='heading'] + div * {
font-family: var(--rx-sys) !important;
font-size: var(--rx-meta) !important;
line-height: 20px !important;
color: var(--rx-ink-3) !important;
font-weight: 400 !important;
}
[data-rx-header] h2[role='heading'] + div::before {
content: '·';
margin-inline-end: 8px;
color: var(--rx-ink-3);
}
[data-rx-header] :is(button, a)[aria-label] svg {
width: 18px !important;
height: 18px !important;
color: var(--rx-ink-2) !important;
}
[data-rx-header] :is(button, a)[aria-label]:hover svg {
color: var(--rx-ink) !important;
}
[data-rx-header] :is(button, a)[aria-label] {
min-width: 32px !important;
min-height: 32px !important;
background-color: transparent !important;
transition: background-color var(--rx-fast) var(--rx-ease);
}
[data-rx-header] :is(button, a)[aria-label]:hover {
background-color: var(--rx-hover) !important;
}
[data-rx-header] :is(button, a)[aria-label] div {
background-color: transparent !important;
}
html[data-rx-on-actions] [role='tooltip'] {
display: none !important;
}
html[data-rx-route='home'][data-rx-hometabs='hide'] [aria-label='Home timeline'] > [data-rx-header] > div:first-child {
display: none !important;
}
article:not([data-rx-focal]) :is([data-rx-un1], [data-rx-un2]) {
flex: 1 1 auto !important;
min-width: 0 !important;
}
article:not([data-rx-focal]) [data-testid='User-Name'] {
flex: 1 1 auto !important;
width: 100%;
min-width: 0 !important;
}
article:not([data-rx-focal]) [data-testid='User-Name'] > div[data-rx-unh],
article:not([data-rx-focal]) [data-testid='User-Name'] > div[data-rx-unh] > div {
flex: 1 1 auto !important;
min-width: 0 !important;
}
:is([data-testid$='-subscribe'], [data-testid='subscribeButton'], button[aria-label^='Subscribe']) {
display: none !important;
}
[data-testid='inline_reply_offscreen'] .r-18kxxzh.r-1wron08.r-onrtq4 {
display: none !important;
}
[data-testid='inline_reply_offscreen'] .r-gtdqiz {
position: relative !important;
}
[data-testid='inline_reply_offscreen'] [data-rx-composer] {
border: 1px solid var(--rx-line-2) !important;
border-radius: 12px !important;
background-color: transparent !important;
padding-inline-start: 12px !important;
transition: border-color var(--rx-fast) var(--rx-ease);
}
[data-testid='inline_reply_offscreen'] [data-rx-composer]:focus-within {
border-color: var(--rx-ink-3) !important;
}
[data-testid='inline_reply_offscreen'] [data-rx-composer] div:not([data-testid='tweetButtonInline'] div) {
background-color: transparent !important;
}
[data-testid='inline_reply_offscreen'] :is(.public-DraftEditorPlaceholder-inner, .public-DraftEditor-content, .public-DraftEditor-content *) {
font-size: 15px !important;
letter-spacing: -0.004em;
}
[data-testid='inline_reply_offscreen'] .public-DraftEditorPlaceholder-inner {
color: var(--rx-ink-3) !important;
}
:is(.public-DraftEditor-content, .DraftEditor-root, .DraftEditor-root *):focus,
:is(.public-DraftEditor-content, .DraftEditor-root, .DraftEditor-root *):focus-visible {
outline: none !important;
box-shadow: none !important;
}
[data-testid='inline_reply_offscreen'] [data-testid='tweetButtonInline'] {
min-height: 30px !important;
height: 30px !important;
padding-inline: 12px !important;
}
[data-testid='inline_reply_offscreen'] [data-testid='tweetButtonInline'] [dir] {
font-size: 12.5px !important;
}
html[data-rx-route='status'] [data-testid='primaryColumn'] [data-rx-header] h2[role='heading'] span {
font-size: 14px !important;
font-weight: 500 !important;
letter-spacing: 0;
color: var(--rx-ink-2) !important;
text-transform: var(--rx-case, lowercase);
}
[data-rx-header] div:has(> [data-testid='app-bar-back']) {
min-width: 0 !important;
width: auto !important;
padding-inline: 0 !important;
margin-inline: -8px 4px !important;
}
[data-testid='paymentsFromProfile'] {
display: none !important;
}
[data-rx-profile-top] :is(button, a)[aria-label]:not([data-testid$='-follow']):not([data-testid$='-unfollow']):not([data-testid='editProfileButton']):not([data-testid='paymentsFromProfile']):not([data-testid='ownProfilePaymentsButton']) {
width: 32px !important;
height: 32px !important;
min-width: 32px !important;
min-height: 32px !important;
padding: 0 !important;
border-radius: 8px !important;
border: 1px solid var(--rx-line-2) !important;
background-color: transparent !important;
display: inline-flex !important;
align-items: center !important;
justify-content: center !important;
transition: background-color var(--rx-fast) var(--rx-ease), border-color var(--rx-fast) var(--rx-ease);
}
[data-rx-profile-top] :is(button, a)[aria-label]:not([data-testid$='-follow']):not([data-testid$='-unfollow']):not([data-testid='editProfileButton']):not([data-testid='paymentsFromProfile']):not([data-testid='ownProfilePaymentsButton']):hover {
background-color: var(--rx-hover) !important;
border-color: var(--rx-ink-3) !important;
}
[data-rx-profile-top] :is(button, a)[aria-label]:not([data-testid$='-follow']):not([data-testid$='-unfollow']):not([data-testid='editProfileButton']):not([data-testid='paymentsFromProfile']):not([data-testid='ownProfilePaymentsButton']) :is(div, span) {
background-color: transparent !important;
min-width: 0 !important;
min-height: 0 !important;
}
[data-rx-profile-top] :is(button, a)[aria-label]:not([data-testid$='-follow']):not([data-testid$='-unfollow']):not([data-testid='editProfileButton']):not([data-testid='paymentsFromProfile']):not([data-testid='ownProfilePaymentsButton']) svg {
width: 16px !important;
height: 16px !important;
color: var(--rx-ink-2) !important;
}
[data-rx-profile-top] > div:last-child {
gap: 8px !important;
align-items: center !important;
}
[data-rx-profile-top] > div:last-child > *,
[data-rx-profile-top] > div:last-child > div > * {
margin: 0 !important;
}
html:not(#rx) [data-rx-profile-head] [data-rx-meta-prev] {
zoom: 0.84;
flex: none !important;
}
html:not(#rx) [data-rx-profile-head] [data-rx-meta] {
margin-inline-start: 10px !important;
text-decoration: none !important;
line-height: 20px !important;
}
html:not(#rx) [data-rx-profile-head] [data-rx-meta] * {
text-decoration: none !important;
font-weight: 400 !important;
}
html:not(#rx) [data-rx-profile-head] [data-rx-meta] span span {
color: var(--rx-ink-2) !important;
}
html:not(#rx) [data-rx-profile-head] :hover > [data-rx-meta] span span {
color: var(--rx-ink) !important;
}
html:not(#rx) [data-rx-profile-head] [data-rx-meta-row] {
align-items: center !important;
margin-top: 4px;
}
[data-testid='primaryColumn'] [role='tab'][aria-selected='true'] [dir] > div:last-child {
background-color: transparent !important;
height: 0 !important;
}
html[data-rx-route='profile'] [data-testid='primaryColumn'] > div > div:first-child div.r-1habvwh:has(> h2[role='heading']),
html[data-rx-route='profile'] [data-testid='primaryColumn'] > div > div:first-child [data-rx-ptitle] {
opacity: 0;
transform: translateY(4px);
transition: none;
}
html[data-rx-past] [data-rx-ptitle] {
opacity: 1 !important;
transform: none !important;
transition: opacity var(--rx-slow) var(--rx-ease), transform var(--rx-slow) var(--rx-ease);
}
[data-testid='primaryColumn'] [role='tab'] svg {
width: 12px !important;
height: 12px !important;
color: var(--rx-ink-3) !important;
margin-inline-start: 3px;
transform: translateY(-2px);
}
article[data-rx-focal] [role='group'] {
padding-inline: 0 !important;
margin-inline: 0 !important;
}
:is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) :is(button, a)[data-testid],
:is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) button[aria-label='Share post'] {
padding-inline: 0 !important;
}
[data-testid='inline_reply_offscreen'] [data-rx-composer] {
padding-inline-end: 6px !important;
}
article[data-rx-focal] a[href$='/analytics']:not([role='group'] a) span {
font-family: var(--rx-sys) !important;
font-size: var(--rx-meta) !important;
font-weight: 400 !important;
color: var(--rx-ink-3) !important;
text-transform: var(--rx-case, lowercase);
}
article[data-rx-focal] a[href$='/analytics']:not([role='group'] a) [data-testid='app-text-transition-container'] span,
article[data-rx-focal] a[href$='/analytics']:not([role='group'] a) > div span {
color: var(--rx-ink) !important;
font-weight: 500 !important;
}
[data-testid='inline_reply_offscreen'] [data-rx-composer] {
border: 0 !important;
border-radius: 0 !important;
padding-inline: 0 !important;
}
[data-testid='inline_reply_offscreen'] [data-testid='tweetButtonInline'],
[data-testid='inline_reply_offscreen'] [data-testid='tweetButton'] {
background-color: transparent !important;
border: 0 !important;
opacity: 1 !important;
padding-inline: 10px !important;
border-radius: 4px !important;
}
[data-testid='inline_reply_offscreen'] [data-testid='tweetButtonInline'] [dir],
[data-testid='inline_reply_offscreen'] [data-testid='tweetButton'] [dir] {
color: var(--rx-ink-3) !important;
font-weight: 450 !important;
text-transform: var(--rx-case, lowercase);
}
[data-testid='inline_reply_offscreen'] [data-testid='tweetButtonInline']:not([aria-disabled='true']),
[data-testid='inline_reply_offscreen'] [data-testid='tweetButton']:not([aria-disabled='true']) {
background-color: var(--rx-ink) !important;
}
[data-testid='inline_reply_offscreen'] [data-testid='tweetButtonInline']:not([aria-disabled='true']) [dir],
[data-testid='inline_reply_offscreen'] [data-testid='tweetButton']:not([aria-disabled='true']) [dir] {
color: var(--rx-bg) !important;
font-weight: 500 !important;
}
[data-rx-header] > div:first-child {
background-color: var(--rx-bg) !important;
backdrop-filter: none !important;
-webkit-backdrop-filter: none !important;
}
[data-rx-profile-head] {
display: grid !important;
grid-template-columns: 64px minmax(0, 1fr) auto;
column-gap: 16px;
row-gap: 0;
align-items: center;
padding-top: 14px !important;
}
[data-rx-profile-head] > * {
grid-column: 1 / -1;
}
[data-rx-profile-top] {
display: contents !important;
}
[data-rx-profile-top] > [data-testid^='UserAvatar-Container'] {
grid-column: 1;
grid-row: 1;
width: 64px !important;
min-width: 64px !important;
margin: 0 !important;
}
[data-rx-profile-top] > div:last-child {
grid-column: 3;
grid-row: 1;
align-self: center;
margin: 0 !important;
}
[data-rx-profile-head] > [data-testid='UserName'] {
grid-column: 2;
grid-row: 1;
margin: 0 !important;
min-width: 0;
}
[data-rx-profile-head] [data-testid='UserName'] > div > div > div > div:first-child span {
font-size: 24px !important;
line-height: 30px !important;
}
[data-rx-profile-head] > :not([data-testid='UserName']):not([data-rx-profile-top]) {
margin-top: 0 !important;
}
html[data-rx-badges='ink']:not(#rx) [data-testid='icon-verified'].r-1cvl2hr {
color: var(--rx-ink) !important;
}
html[data-rx-badges='blue']:not(#rx) [data-testid='icon-verified'].r-1cvl2hr {
color: rgb(29, 155, 240) !important;
}
[data-rx-profile-head] > :not([data-rx-profile-top]):not([data-testid='UserName']),
[data-rx-profile-head] > * > [data-testid='UserDescription'],
[data-rx-profile-head] [data-testid='UserProfileHeader_Items'] {
margin-block: 0 !important;
}
html:not(#rx) [data-rx-profile-head] > [data-rx-phrow='1'] {
margin-top: 16px !important;
}
html:not(#rx) [data-rx-profile-head] > [data-rx-phrow='2'] {
margin-top: 12px !important;
}
html:not(#rx) [data-rx-profile-head] > [data-rx-phrow='n'] {
margin-top: 10px !important;
}
[data-rx-profile-head] {
padding-bottom: 12px !important;
margin-bottom: 0 !important;
}
[data-rx-profile-top] > [data-testid^='UserAvatar-Container'] {
margin-inline-start: -4px !important;
}
html:not(#rx) [data-rx-profile-head] :is(a[href$='/following'], a[href$='/followers'], a[href$='/verified_followers'], a[href$='/affiliates'], [data-rx-affil], [data-rx-fcount], [data-rx-meta], [data-testid='UserJoinDate']),
html[data-rx-route='profile'] [data-testid='primaryColumn'] > div > div:first-child h2[role='heading'] + div {
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) article[data-rx-pinned] [data-rx-time]::before {
font-size: var(--rx-meta) !important;
}
article[data-rx-pinned] > div > div > div:not(:first-child) {
padding-top: 12px !important;
}
article [data-testid='User-Name'],
article [data-testid='User-Name'] > div,
article [data-testid='User-Name'] > div > div,
article [data-testid='User-Name'] [data-rx-time] {
align-items: baseline !important;
}
html[data-rx-route='home'][data-rx-hometabs='hide'] [data-testid='primaryColumn'] {
padding-top: 40px !important;
}
article [data-rx-strip] {
clip-path: inset(-2px var(--rx-cr, 0px) -2px var(--rx-cl, 0px) round 12px);
}
article [data-rx-strip] [data-testid='ScrollSnap-prevButtonWrapper'] {
left: calc(var(--rx-cl, 0px) + 8px) !important;
}
article [data-rx-strip] [data-testid='ScrollSnap-nextButtonWrapper'] {
right: calc(var(--rx-cr, 0px) + 8px) !important;
}
html:not(#rx) [role='group'] > [data-rx-tr] {
all: unset;
cursor: pointer;
align-self: center;
margin-inline-start: auto;
margin-inline-end: 28px;
font-family: var(--rx-sys);
font-size: var(--rx-meta);
line-height: 20px;
color: var(--rx-ink-3);
transition: color var(--rx-fast) var(--rx-ease);
}
html:not(#rx) [role='group'] > [data-rx-tr]:hover {
color: var(--rx-ink);
}
html:not(#rx) [role='group'] > [data-rx-tr] + [data-rx-right] {
margin-inline-start: 0 !important;
}
html:not(#rx) main article:not([data-rx-focal]) [role='group'][data-rx-ledger] {
align-items: center !important;
justify-content: flex-start !important;
min-height: 20px;
margin: 0 0 5px !important;
gap: 24px !important;
}
html:not(#rx) main article:not([data-rx-focal]) [role='group'][data-rx-ledger] > div {
flex: none !important;
margin: 0 !important;
}
html:not(#rx) main article:not([data-rx-focal]) [role='group'][data-rx-ledger] > [data-rx-tr] {
order: 10;
}
html:not(#rx) main article:not([data-rx-focal]) [role='group'][data-rx-ledger] [data-testid='app-text-transition-container'] span {
color: var(--rx-ink-3) !important;
font-variant-numeric: tabular-nums;
}
html:not(#rx) main article:not([data-rx-focal]) [role='group'][data-rx-ledger] [data-rx-n0] > div > div:last-child {
display: none !important;
}
html[data-rx-counts='hover']:not(#rx) main article:not([data-rx-focal]):not(:hover):not(:focus-within) [role='group'][data-rx-ledger] :is(button, a) > div > div:last-child {
opacity: 0;
}
html[data-rx-counts='off']:not(#rx) main article:not([data-rx-focal]) [role='group'][data-rx-ledger] :is(button, a) > div > div:last-child {
display: none !important;
}
[data-rx-header] {
z-index: 3 !important;
}
html:not(#rx) [data-rx-pillwrap] {
opacity: 1 !important;
transform: none !important;
transition: none !important;
background: transparent !important;
box-shadow: none !important;
}
html:not(#rx) button[data-rx-pillbtn] {
display: flex !important;
flex-direction: row !important;
align-items: center !important;
gap: 8px;
height: 32px !important;
min-height: 0 !important;
padding: 0 14px 0 12px !important;
margin: 0 !important;
border: 1px solid var(--rx-line-2) !important;
border-radius: 999px !important;
background: var(--rx-elev) !important;
backdrop-filter: none !important;
-webkit-backdrop-filter: none !important;
box-shadow: 0 6px 20px -8px rgb(0 0 0 / 0.45) !important;
opacity: 0;
translate: 0 -4px;
pointer-events: none;
transition: none !important;
}
html[data-rx-past]:not(#rx) button[data-rx-pillbtn]:not([aria-hidden='true']) {
opacity: 1;
translate: 0 0;
pointer-events: auto;
transition: opacity var(--rx-fast) var(--rx-ease), translate var(--rx-fast) var(--rx-ease) !important;
}
html:not(#rx) button[data-rx-pillbtn] > * {
display: none !important;
}
html:not([data-rx-route='home']):not([data-rx-route='explore']):not(#rx) button[data-rx-pillbtn] {
display: none !important;
}
html:not(#rx) button[data-rx-pillbtn]::before {
content: '';
width: 6px;
height: 6px;
border-radius: 50%;
background: var(--rx-accent);
}
html:not(#rx) button[data-rx-pillbtn]::after {
content: '新帖子';
font: 450 12.5px/16px var(--rx-sys);
color: var(--rx-ink);
}
html:not(#rx) button[data-rx-pillbtn]:hover {
background: color-mix(in srgb, var(--rx-ink) 8%, var(--rx-elev)) !important;
}
html:not(#rx) main article:not([data-rx-focal]) [role='group'][data-rx-ledger] > div,
html:not(#rx) main article:not([data-rx-focal]) [role='group'][data-rx-ledger] > div > div {
align-self: center !important;
align-items: center !important;
height: 20px;
}
html:not(#rx) main article:not([data-rx-focal]) [role='group'][data-rx-ledger] :is(button, a) > div {
align-items: baseline !important;
line-height: 20px !important;
height: 20px;
}
[data-testid='primaryColumn'] {
transition: opacity var(--rx-fast) var(--rx-ease);
}
html[data-rx-dip] [data-testid='primaryColumn'] {
opacity: 0.25;
}
html[data-rx-fresh] main [data-testid='cellInnerDiv']:not([data-rx-old]) > * {
animation: rx-arrive 0.6s var(--rx-ease) both;
}
@keyframes rx-arrive {
from { opacity: 0; }
}
article [data-testid='card.wrapper'] {
border: 0 !important;
border-radius: 0 !important;
background: transparent !important;
}
article [data-testid='card.layoutLarge.media'] a {
display: grid !important;
grid-template-columns: minmax(0, 1fr);
grid-template-rows: auto auto auto;
row-gap: 2px;
}
article [data-testid='card.layoutLarge.media'] a > div:first-child {
grid-row: 1;
width: 100% !important;
margin-bottom: 10px;
border-radius: 10px;
overflow: hidden;
}
article [data-testid='card.layoutLarge.media'] a > div:not(:first-child) {
display: none !important;
}
article [data-testid='card.layoutLarge.media'] a::before,
article [data-testid='card.layoutLarge.media'] a::after {
grid-column: 1;
min-width: 0;
font-family: var(--rx-sys);
}
article [data-testid='card.layoutLarge.media'] a::after {
content: attr(data-rx-title);
grid-row: 2;
display: -webkit-box;
-webkit-box-orient: vertical;
-webkit-line-clamp: 2;
overflow: hidden;
font-size: 15px;
line-height: 22px;
color: var(--rx-ink);
text-wrap: pretty;
transition: color var(--rx-fast) var(--rx-ease);
}
article [data-testid='card.layoutLarge.media'] a::before {
content: attr(data-rx-domain) ' ↗';
grid-row: 3;
white-space: nowrap;
overflow: hidden;
text-overflow: ellipsis;
font-size: var(--rx-meta);
line-height: 18px;
color: var(--rx-ink-3);
}
article [data-testid='card.layoutLarge.media'] a:hover::after {
color: var(--rx-ink-2);
}
article [data-testid='card.layoutLarge.media'] a[data-rx-textcard] > div:first-child {
display: none !important;
}
article [data-testid='card.layoutLarge.media'] a[data-rx-textcard] {
padding-inline-start: 12px;
border-inline-start: 1px solid var(--rx-line-2);
}
article [data-testid='card.layoutLarge.media'] a[data-rx-textcard]::after {
font-size: 14px;
line-height: 21px;
}
article [data-testid='card.wrapper'] ~ div {
display: none !important;
}
article [data-testid='card.layoutSmall.media'] {
display: none !important;
}
article [data-testid='card.layoutSmall.detail'] {
padding: 0 0 0 12px !important;
border-inline-start: 1px solid var(--rx-line-2);
justify-content: flex-start !important;
gap: 2px !important;
min-height: 0;
}
article [data-testid='card.layoutSmall.detail'] > *:first-child {
order: 2;
}
article [data-testid='card.layoutSmall.detail'] > *:first-child,
article [data-testid='card.layoutSmall.detail'] > *:first-child [dir] {
font-size: var(--rx-meta) !important;
line-height: 18px !important;
color: var(--rx-ink-3) !important;
}
article [data-testid='card.layoutSmall.detail'] > *:not(:first-child),
article [data-testid='card.layoutSmall.detail'] > *:not(:first-child) [dir] {
font-size: 14px !important;
line-height: 21px !important;
color: var(--rx-ink) !important;
-webkit-line-clamp: 2 !important;
}
article [data-testid='card.layoutSmall.detail'] > *:nth-child(n + 3) {
display: none !important;
}
html:not(#rx) article [data-rx-quote] {
border: 0 !important;
border-radius: 0 !important;
background: transparent !important;
position: relative;
}
html:not(#rx) article [data-rx-quote]::before {
content: '';
position: absolute;
left: 0;
top: 12px;
bottom: 12px;
width: 1px;
background: var(--rx-line-2);
pointer-events: none;
}
html:not(#rx) article [data-rx-quote] :is([data-testid='tweetPhoto'], [data-testid='videoPlayer']) {
border-radius: 8px !important;
overflow: hidden;
}
html:not(#rx) article [data-rx-trline] {
order: 2;
margin-top: 6px !important;
display: flex !important;
align-items: baseline;
gap: 6px;
}
html:not(#rx) article [data-rx-trline],
html:not(#rx) article [data-rx-trline] * {
font-family: var(--rx-sys) !important;
font-size: var(--rx-meta) !important;
line-height: 18px !important;
color: var(--rx-ink-3) !important;
text-decoration: none !important;
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) article [data-rx-trline] :is(button, [role='button'])::before {
content: '·';
margin-inline-end: 6px;
}
html:not(#rx) article [data-rx-trline] :is(button, [role='button']):hover,
html:not(#rx) article [data-rx-trline] :is(button, [role='button']):hover * {
color: var(--rx-ink) !important;
}
main [data-testid='cellInnerDiv'] > div,
main [data-testid='cellInnerDiv'] article {
background-color: transparent !important;
}
html:not(#rx) main article:not([data-rx-focal]) [role='group'][data-rx-ledger] > div {
gap: 18px !important;
padding-inline: 0 !important;
}
html:not(#rx) main article:not([data-rx-focal]) [role='group'][data-rx-ledger] > div:not(:first-child):not([data-rx-right]) {
margin-inline-start: 0 !important;
}
article[data-testid='notification'] > div > div:first-child {
align-items: center !important;
}
article[data-testid='notification'] ul[role='list'] {
padding-inline-start: 3px !important;
}
article[data-testid='notification'] ul[role='list'] > * {
margin-inline-start: -9px !important;
}
article[data-testid='notification'] ul[role='list'] > *:first-child {
margin-inline-start: -3px !important;
}
article[data-testid='notification'] ul[role='list'] > *:nth-child(n + 7) {
display: none !important;
}
article[data-testid='notification'] ul[role='list'] [data-testid^='UserAvatar-Container'] {
margin: 0 !important;
border-radius: 50%;
box-shadow: 0 0 0 3px var(--rx-bg);
}
html:not(#rx) article[data-testid='notification'] [data-rx-faces] {
margin-bottom: 8px !important;
}
html:not(#rx) article[data-testid='notification'] [dir='ltr'] > span:first-child > span,
html:not(#rx) article[data-testid='notification'] [dir='ltr'] > span:first-child > span * {
color: var(--rx-ink-2) !important;
}
html:not(#rx) article[data-testid='notification'] [dir='ltr'] > span:first-child a[href^='/'] span {
color: var(--rx-ink) !important;
font-weight: 500 !important;
}
html:not(#rx) article[data-testid='notification'] [data-testid='tweetText'],
html:not(#rx) article[data-testid='notification'] [data-testid='tweetText'] a {
color: var(--rx-ink-3) !important;
font-size: 14px !important;
line-height: 20px !important;
}
html:not(#rx) article[data-testid='notification'] [data-testid='tweetText'] {
margin-top: 3px !important;
display: -webkit-box !important;
-webkit-line-clamp: 2;
-webkit-box-orient: vertical;
overflow: hidden;
}
article[data-testid='notification'] > div > div:last-child:not(:only-child):not(:nth-child(2)) > div {
width: 44px !important;
height: 44px !important;
}
article[data-testid='notification'] > div > div:last-child:not(:nth-child(2)) :is(img, video) {
border-radius: 6px !important;
}
html:not([data-rx-route='profile']) [data-testid='primaryColumn'] [data-rx-header] h2[role='heading'] span {
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) article [data-rx-meta] a,
html:not(#rx) article [data-rx-meta] a * {
color: var(--rx-ink-2) !important;
}
html:not(#rx) [data-rx-tomb] {
background: transparent !important;
border: 0 !important;
border-radius: 0 !important;
padding: 10px 0 10px var(--rx-inset, 68px) !important;
}
html:not(#rx) [data-rx-tomb] *,
html:not(#rx) [data-rx-tomb] {
font-family: var(--rx-sys) !important;
font-size: var(--rx-meta) !important;
line-height: 20px !important;
color: var(--rx-ink-3) !important;
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) [data-rx-tomb] a,
html:not(#rx) [data-rx-tomb] a * {
color: var(--rx-ink-2) !important;
text-decoration: none !important;
}
html:not(#rx) [data-rx-tomb] a::before {
content: '·  ';
white-space: pre;
color: var(--rx-ink-3);
}
html[data-rx-route='home'] [aria-label='Home timeline'] > [data-rx-header],
html[data-rx-route='home'] [aria-label='Home timeline'] > [data-rx-header] * {
border-bottom-width: 0 !important;
border-top-width: 0 !important;
}
html:not(#rx) article [data-rx-trline] :is(button, [role='button']),
html:not(#rx) article [data-rx-trline] :is(button, [role='button']) > *,
html:not(#rx) article [data-rx-trline] > * {
display: inline-flex !important;
flex-direction: row !important;
align-items: baseline !important;
padding: 0 !important;
margin: 0 !important;
min-height: 0 !important;
min-width: 0 !important;
border: 0 !important;
background: transparent !important;
}
html:not(#rx) article [data-rx-trline] {
flex-direction: row !important;
flex-wrap: wrap;
}
html:not(#rx) article[data-rx-focal] [data-rx-meta],
html:not(#rx) article[data-rx-focal] [data-rx-meta] * {
text-decoration: none !important;
text-transform: var(--rx-case, lowercase);
}
[data-testid='cardPoll'] :is([role='radio'], [role='button'], button) {
border: 1px solid var(--rx-line-2) !important;
border-radius: 8px !important;
background-color: transparent !important;
justify-content: flex-start !important;
padding-inline: 14px !important;
transition: background-color var(--rx-fast) var(--rx-ease), border-color var(--rx-fast) var(--rx-ease);
}
[data-testid='cardPoll'] :is([role='radio'], [role='button'], button):hover {
background-color: var(--rx-hover) !important;
border-color: color-mix(in srgb, var(--rx-ink) 30%, transparent) !important;
}
[data-testid='cardPoll'] :is([role='radio'], [role='button'], button) [dir] {
justify-content: flex-start !important;
text-align: start !important;
color: var(--rx-ink) !important;
font-family: var(--rx-sans) !important;
font-weight: 450 !important;
}
[data-testid='cardPoll'] div:empty {
background-color: color-mix(in srgb, var(--rx-ink) 9%, transparent) !important;
border-radius: 6px !important;
}
[data-testid='cardPoll'] span {
font-family: var(--rx-sans) !important;
color: var(--rx-ink-2) !important;
}
[data-testid='cardPoll'] :is(b, strong, [style*='font-weight: 700']) {
color: var(--rx-ink) !important;
}
[data-testid='cardPoll'] > div:last-child,
[data-testid='cardPoll'] > div:last-child [dir] {
font-family: var(--rx-sys) !important;
font-size: var(--rx-meta) !important;
color: var(--rx-ink-3) !important;
}
html:not(#rx) [data-rx-profile-head] [data-rx-affil] img {
display: none !important;
}
html:not(#rx) article [data-rx-trline] :is([data-rx-hide], svg) {
display: none !important;
}
html[data-rx-banner='off'] [data-rx-banner-box] {
display: none !important;
}
html:not(#rx) [data-rx-follows] {
display: block !important;
flex: none;
align-self: center !important;
height: 20px !important;
margin: 0 0 0 10px !important;
padding: 0 !important;
border: 0 !important;
border-radius: 0 !important;
background: transparent !important;
font-size: 15px !important;
line-height: 20px !important;
white-space: nowrap;
}
html:not(#rx) [data-rx-follows]::before {
content: '';
display: inline-block;
vertical-align: middle;
width: 5px;
height: 5px;
margin-inline-end: 6px;
border-radius: 50%;
background: var(--rx-accent);
}
html:not(#rx) [data-rx-follows] * {
margin: 0 !important;
padding: 0 !important;
border: 0 !important;
border-radius: 0 !important;
background: transparent !important;
font-size: 13px !important;
line-height: 18px !important;
}
html:not(#rx) [data-rx-follows],
html:not(#rx) [data-rx-follows] * {
font-family: var(--rx-sys) !important;
font-weight: 450 !important;
color: var(--rx-ink) !important;
text-transform: var(--rx-case, lowercase);
}
main article:not([data-rx-focal]) .r-18kxxzh.r-1wron08.r-onrtq4 {
flex-basis: 32px !important;
width: 32px !important;
min-width: 32px !important;
margin-inline-end: 12px !important;
}
main article:not([data-rx-focal]) [data-testid='Tweet-User-Avatar'],
main article:not([data-rx-focal]) [data-testid='Tweet-User-Avatar'] > div {
width: 32px !important;
flex-basis: 32px !important;
}
main article:not([data-rx-focal]) [data-testid='Tweet-User-Avatar'] [data-testid^='UserAvatar-Container'] {
width: 32px !important;
height: 32px !important;
}
main article:not([data-rx-focal]) [data-testid='Tweet-User-Avatar'] {
transform: translateY(3px);
}
article [data-testid='User-Name'] [data-testid='icon-verified'] {
width: 14px !important;
height: 14px !important;
margin-inline-start: 3px !important;
align-self: center;
}
main article:not([data-rx-focal]) [data-testid='tweetText'] {
max-width: 31em;
text-wrap: pretty;
}
html:not(#rx) article [data-rx-quote] {
margin-top: -8px !important;
}
html:not(#rx) article [data-rx-quote]:not([data-rx-qmedia]) {
margin-bottom: -8px !important;
}
html:not(#rx) article [data-rx-quote]::before {
z-index: 1;
}
html:not(#rx) article [data-rx-qbox] {
margin-inline: 12px 12px !important;
max-width: calc(100% - 24px);
border-radius: 8px !important;
overflow: hidden;
}
html:not(#rx) article [data-rx-qmedia]::before {
bottom: 0;
}
html:not(#rx) article [data-rx-qav] {
display: none !important;
}
html:not(#rx) article [data-rx-quote] [data-testid='User-Name'] [dir],
html:not(#rx) article [data-rx-quote] [data-testid='User-Name'] span {
font-family: var(--rx-sys) !important;
font-size: var(--rx-meta) !important;
font-weight: 400 !important;
color: var(--rx-ink-3) !important;
}
html:not(#rx) article [data-rx-quote] [data-testid='User-Name'] > div:first-child [dir] {
color: var(--rx-ink-2) !important;
}
html:not(#rx) article [data-rx-quote] [data-testid='User-Name'] [data-testid='icon-verified'] {
width: 12px !important;
height: 12px !important;
}
html:not(#rx) article [data-rx-quote] [data-testid='tweetText'] {
font-size: calc(var(--rx-read-size) - 1px) !important;
line-height: calc(var(--rx-read-lh) - 2px) !important;
color: var(--rx-ink-2) !important;
}
[data-rx-header] nav[role='navigation'],
[data-testid='primaryColumn'] > div > nav[role='navigation'] {
border-bottom-color: transparent !important;
position: relative;
}
[data-rx-header] nav[role='navigation']::after,
[data-testid='primaryColumn'] > div > nav[role='navigation']::after {
content: '';
position: absolute;
left: 16px;
right: 16px;
bottom: 0;
height: 1px;
background: var(--rx-line);
pointer-events: none;
}
html:not(#rx) article[data-testid='notification'] [data-rx-nthumb] {
flex: none !important;
align-self: flex-start !important;
margin: 0 0 0 16px !important;
padding: 0 !important;
}
html:not(#rx) article[data-testid='notification'] [data-rx-nthumb] > div,
html:not(#rx) article[data-testid='notification'] [data-rx-nthumb] > div > div {
width: 40px !important;
height: 40px !important;
min-width: 0 !important;
margin: 0 !important;
padding: 0 !important;
border-radius: 6px !important;
overflow: hidden;
}
html:not(#rx) article[data-testid='notification'] [data-rx-faces] {
margin-bottom: 6px !important;
}
html[data-rx-route='home'] [aria-label='Home timeline'] > [data-rx-hide='composer'] + div:empty {
display: none !important;
}
html:not(#rx) button[data-rx-newposts] {
flex-direction: row !important;
align-items: center !important;
justify-content: flex-start !important;
padding-inline: 29px 16px !important;
}
html:not(#rx) button[data-rx-newposts] > * {
display: none !important;
}
html:not(#rx) button[data-rx-newposts]::before {
content: '';
flex: none;
width: 6px;
height: 6px;
margin-inline-end: 25px;
border-radius: 50%;
background: var(--rx-accent);
}
html:not(#rx) button[data-rx-newposts]::after {
content: attr(data-rx-newposts) ' 条新帖子';
font: 400 14px/20px var(--rx-sans);
color: var(--rx-ink-2);
transition: color var(--rx-fast) var(--rx-ease);
}
html:not(#rx) button[data-rx-newposts='1']::after {
content: '1 条新帖子';
}
html:not(#rx) button[data-rx-newposts]:hover::after {
color: var(--rx-ink);
}
article .r-1bnu78o.r-m5arl1 {
width: 1px !important;
background-color: var(--rx-line-2) !important;
}
html:not(#rx) article [data-rx-quote] [data-rx-affbadge] {
display: none !important;
}
html:not(#rx) article [data-rx-quote] [data-rx-replying] {
display: none !important;
}
html:not(#rx) article[data-rx-translated] [data-testid='tweetText']:not([data-rx-quote] *) {
display: none !important;
}
html:not(#rx) article:not([data-rx-translated]) [data-rx-trbody] {
display: none;
}
html:not(#rx) [data-rx-trbody] {
font-family: var(--rx-read);
font-size: var(--rx-read-size);
line-height: var(--rx-read-lh);
letter-spacing: var(--rx-read-track);
color: var(--rx-ink);
white-space: pre-wrap;
overflow-wrap: anywhere;
max-width: 31em;
text-wrap: pretty;
}
html:not(#rx) [data-rx-trnote] {
margin-top: 6px;
font: 400 var(--rx-meta)/18px var(--rx-sys);
color: var(--rx-ink-3);
}
html:not(#rx) [data-rx-trnote] button {
all: unset;
cursor: pointer;
color: var(--rx-ink-3);
transition: color var(--rx-fast) var(--rx-ease);
}
html:not(#rx) [data-rx-trnote] button:hover {
color: var(--rx-ink);
}
html:not(#rx) article[data-rx-hastr] [role='group'] > [data-rx-tr] {
display: none !important;
}
html:not(#rx) [data-rx-tr][data-rx-busy] {
color: var(--rx-ink-3) !important;
cursor: default !important;
}
:is([data-testid$='-follow'], [data-testid$='-unfollow']) [dir],
:is([data-testid$='-follow'], [data-testid$='-unfollow']) [dir] span {
font-family: var(--rx-sys) !important;
text-transform: var(--rx-case, lowercase);
}
:is([data-testid$='-follow'], [data-testid$='-unfollow']) [dir] span {
font-size: inherit !important;
}
article [data-testid$='-follow'],
[data-testid='UserCell'] [data-testid$='-follow'] {
height: 28px !important;
min-height: 28px !important;
padding-inline: 12px !important;
background-color: transparent !important;
border: 1px solid var(--rx-line-2) !important;
transition: border-color var(--rx-fast) var(--rx-ease) !important;
}
article [data-testid$='-follow']:hover,
[data-testid='UserCell'] [data-testid$='-follow']:hover {
border-color: var(--rx-ink-3) !important;
}
article [data-testid$='-follow'] [dir],
[data-testid='UserCell'] [data-testid$='-follow'] [dir] {
color: var(--rx-ink) !important;
}
[data-testid='UserCell'] [data-testid$='-unfollow'] {
height: 28px !important;
min-height: 28px !important;
padding-inline: 12px !important;
background-color: transparent !important;
border: 1px solid var(--rx-line) !important;
}
[data-testid='UserCell'] [data-testid$='-unfollow']:not(:hover) [dir]::before {
content: '✓';
margin-inline-end: 6px;
font-size: 11px;
}
[data-testid='UserCell'] [data-testid$='-unfollow'] [dir] {
color: var(--rx-ink-3) !important;
transition: color var(--rx-fast) var(--rx-ease);
}
[data-testid$='-unfollow']:hover [dir] {
color: #e5484d !important;
}
[data-testid$='-unfollow']:hover {
border-color: color-mix(in srgb, #e5484d 40%, transparent) !important;
background-color: transparent !important;
}
html:not(#rx) article [data-rx-trline] [aria-label='About automatic translation'] {
display: none !important;
}
html:not(#rx) article [data-rx-trline] [aria-label='Show translation']::before {
content: none !important;
}
html:not(#rx) article[data-rx-focal] [data-rx-fmeta] {
margin-top: 16px !important;
margin-bottom: 0 !important;
padding-bottom: 0 !important;
border-bottom-color: transparent !important;
}
html:not(#rx) [data-testid='primaryColumn'] [data-rx-focalcell] > div:is(.r-1igl3o0, .r-j5o65s).r-qklmqi::after {
left: 16px;
}
html:not(#rx) article[data-rx-focal] [data-rx-actbox] {
border-top-color: transparent !important;
margin-top: 6px !important;
padding-bottom: 6px !important;
}
article[data-rx-focal] [role='group'] {
justify-content: flex-start !important;
gap: 28px;
}
article[data-rx-focal] [role='group'] > div {
flex: none !important;
}
article[data-rx-focal] [role='group'] > [data-rx-right] {
margin-inline-start: auto !important;
}
article[data-rx-focal] [role='group'] [data-testid='app-text-transition-container'] span {
color: var(--rx-ink-3) !important;
}
[data-testid='toolBar'] svg :is(path, g, circle) {
fill: currentColor !important;
}
html:not(#rx) [data-testid='tweetText'][data-rx-coded] {
display: none !important;
}
html:not(#rx) [data-rx-codecopy] {
white-space: pre-wrap !important;
}
html:not(#rx) [data-rx-codecopy] [data-rx-pre] {
display: block;
margin: 10px 0;
padding: 10px 12px;
border-radius: 6px;
background: color-mix(in srgb, var(--rx-ink) 6%, transparent);
font: 400 calc(var(--rx-read-size) - 2px) / 1.6 var(--rx-mono);
letter-spacing: 0;
color: var(--rx-ink);
white-space: pre;
overflow-x: auto;
scrollbar-width: none;
}
html:not(#rx) [data-rx-codecopy] [data-rx-pre]:last-child {
margin-bottom: 0;
}
html:not(#rx) [data-rx-codecopy] [data-rx-pre]:first-child {
margin-top: 4px;
}
html:not(#rx) [data-rx-codecopy] code {
padding: 1px 4px;
border-radius: 4px;
background: color-mix(in srgb, var(--rx-ink) 7%, transparent);
font: 400 0.88em var(--rx-mono);
letter-spacing: 0;
}
[data-testid='UserProfileHeader_Items'],
[data-testid='UserProfileHeader_Items'] * {
text-transform: var(--rx-case, lowercase) !important;
}
[data-rx-profile-head][data-rx-namewrap] > [data-testid='UserName'] {
grid-column: 1 / -1 !important;
grid-row: 2 !important;
margin-top: 14px !important;
}
[data-rx-profile-head][data-rx-namewrap] [data-rx-profile-top] > div:last-child {
grid-column: 2 / -1 !important;
justify-self: end;
}
html:not(#rx) article [data-rx-cardsrc]::after {
content: ' ↗';
}
html:not(#rx) article [data-rx-videocard] [data-testid='card.layoutSmall.media'] {
display: block !important;
position: relative !important;
width: 100% !important;
min-width: 0 !important;
height: auto !important;
aspect-ratio: 16 / 9;
margin-bottom: 10px !important;
border-radius: 10px !important;
overflow: hidden !important;
box-shadow: none !important;
}
html:not(#rx) article [data-rx-videocard] [data-testid='card.layoutSmall.media'] > *,
html:not(#rx) article [data-rx-videocard] [data-testid='card.layoutSmall.media'] > * > * {
position: absolute !important;
inset: 0 !important;
width: 100% !important;
height: 100% !important;
padding: 0 !important;
margin: 0 !important;
}
html:not(#rx) article [data-rx-videocard] [data-testid='card.layoutSmall.media'] div[style*='background-image'] {
background-size: cover !important;
background-position: center !important;
}
html:not(#rx) article [data-rx-videocard] [data-testid='card.layoutSmall.media'] img {
object-fit: cover !important;
}
html:not(#rx) article [data-rx-videorow] {
flex-direction: column !important;
align-items: stretch !important;
}
html:not(#rx) [data-testid='toast'] {
background-color: var(--rx-elev) !important;
border: 1px solid var(--rx-line-2) !important;
border-radius: 8px !important;
box-shadow: var(--rx-shadow) !important;
min-height: 0 !important;
padding: 10px 14px !important;
gap: 16px;
}
html:not(#rx) [data-testid='toast'] * {
background-color: transparent !important;
}
html:not(#rx) [data-testid='toast'] :is([dir], span) {
font-family: var(--rx-sys) !important;
font-size: 13px !important;
line-height: 18px !important;
font-weight: 400 !important;
color: var(--rx-ink-2) !important;
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) [data-testid='toast'] :is(a, button, [role='button']) {
padding: 0 !important;
min-height: 0 !important;
margin: 0 !important;
}
html:not(#rx) [data-testid='toast'] :is(a, button, [role='button']) :is([dir], span) {
color: var(--rx-ink) !important;
font-weight: 500 !important;
}
html:not(#rx) [data-testid='toast'] :is(a, button, [role='button']):hover :is([dir], span) {
text-decoration: underline !important;
text-underline-offset: 3px;
}
html:not(#rx) :is([data-testid='UserDescription'], [data-rx-hc-bio]) a,
html:not(#rx) :is([data-testid='UserDescription'], [data-rx-hc-bio]) a > span,
html:not(#rx) :is([data-testid='UserDescription'], [data-rx-hc-bio]) a > span > span {
color: var(--rx-ink) !important;
background-color: transparent !important;
}
html:not(#rx) :is([data-testid='UserDescription'], [data-rx-hc-bio]) a {
text-decoration: underline !important;
text-decoration-color: var(--rx-line-2) !important;
text-decoration-thickness: 1px !important;
text-underline-offset: 3px;
}
html:not(#rx) [data-rx-header] :is([data-testid$='-follow'], [data-testid$='-unfollow'], [data-testid='placementTracking']) {
display: none !important;
}
html:not(#rx) [data-rx-emptycell] *,
html:not(#rx) [data-rx-emptycell] {
border-color: transparent !important;
background-color: transparent !important;
}
html:not(#rx) [data-testid='primaryColumn'] [data-rx-emptycell] > div::after {
display: none !important;
}
html:not([data-rx-route='home']) [data-testid='primaryColumn'] [data-rx-header] > div:first-child,
html:not([data-rx-route='home']) [data-testid='primaryColumn'] > div > div.r-gtdqiz:first-child > div:first-child {
padding-top: 20px !important;
}
@keyframes rx-hc-in {
from { opacity: 0; transform: translateY(3px); }
}
html:not(#rx) [data-testid='HoverCard'] {
width: 340px !important;
max-width: 340px !important;
animation: rx-hc-in 140ms var(--rx-ease) both;
}
html:not(#rx) [data-testid='HoverCard'] {
background: transparent !important;
box-shadow: none !important;
border: 0 !important;
overflow: visible !important;
}
html:not(#rx) [data-testid='HoverCard'] > div {
width: 100% !important;
max-width: none !important;
padding: 0 !important;
background-color: var(--rx-elev) !important;
border: 1px solid var(--rx-line-2) !important;
border-radius: 10px !important;
box-shadow: var(--rx-shadow) !important;
}
html:not(#rx) [data-rx-hc-inner] {
display: grid !important;
grid-template-columns: 40px minmax(0, 1fr) auto;
column-gap: 12px;
align-items: center;
padding: 16px !important;
margin: 0 !important;
}
html:not(#rx) [data-rx-hc-inner] > * {
grid-column: 1 / -1;
margin: 12px 0 0 !important;
padding: 0 !important;
}
html:not(#rx) [data-rx-hc-top] {
display: contents !important;
}
html:not(#rx) [data-rx-hc-av] {
grid-column: 1;
grid-row: 1;
width: 40px !important;
height: 40px !important;
margin: 0 !important;
}
html:not(#rx) [data-rx-hc-btn] {
grid-column: 3;
grid-row: 1;
margin: 0 !important;
}
html:not(#rx) [data-rx-hc-sr] {
position: absolute !important;
width: 1px !important;
height: 1px !important;
overflow: hidden !important;
clip-path: inset(50%);
}
html:not(#rx) [data-rx-hc-inner] > [data-rx-hc-name] {
grid-column: 2;
grid-row: 1;
margin: 0 !important;
min-width: 0;
}
html:not(#rx) [data-testid='HoverCard'] [data-rx-name] {
font-family: var(--rx-sans) !important;
font-size: 15px !important;
line-height: 20px !important;
font-weight: 470 !important;
letter-spacing: -0.006em;
color: var(--rx-ink) !important;
}
html:not(#rx) [data-testid='HoverCard'] [data-rx-handle] {
font-family: var(--rx-sys) !important;
font-size: var(--rx-meta) !important;
line-height: 18px !important;
color: var(--rx-ink-3) !important;
}
html:not(#rx) [data-rx-hc-bio],
html:not(#rx) [data-rx-hc-bio] * {
font-family: var(--rx-read) !important;
font-size: calc(var(--rx-read-size) - 1px) !important;
line-height: calc(var(--rx-read-lh) - 2px) !important;
color: var(--rx-ink) !important;
}
html:not(#rx) [data-rx-hc-counts] a > span:not(:first-child) span {
color: var(--rx-ink-3) !important;
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) [data-rx-hc-counts] a,
html:not(#rx) [data-rx-hc-counts] span {
font-family: var(--rx-sys) !important;
font-size: var(--rx-meta) !important;
line-height: 18px !important;
}
html:not(#rx) [data-rx-hc-known],
html:not(#rx) [data-rx-hc-known] * {
font-family: var(--rx-sys) !important;
font-size: 12.5px !important;
line-height: 18px !important;
color: var(--rx-ink-3) !important;
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) [data-rx-hc-known] [data-testid^='UserAvatar-Container'] {
width: 18px !important;
height: 18px !important;
}
html:not(#rx) [data-rx-hc-btn] :is([data-testid$='-follow'], [data-testid$='-unfollow']) {
height: 28px !important;
min-height: 28px !important;
padding-inline: 12px !important;
}
html:not(#rx) [data-testid='HoverCard'],
html:not(#rx) [data-testid='HoverCard'] > div {
border-radius: 10px !important;
}
html:not(#rx) [data-rx-countsrow] {
align-items: baseline !important;
column-gap: 20px;
}
html:not(#rx) [data-rx-countsrow] > :not([data-rx-hide]),
html:not(#rx) [data-rx-countsrow] > :not([data-rx-hide]) > a {
display: block !important;
align-self: baseline !important;
margin: 0 !important;
padding: 0 !important;
min-height: 0 !important;
height: auto !important;
line-height: 20px !important;
}
html:not(#rx) [data-rx-countsrow] a span {
line-height: 20px !important;
vertical-align: baseline !important;
margin: 0 !important;
padding: 0 !important;
}
html:not(#rx) [data-rx-header]::after {
content: '';
position: absolute;
left: 0;
right: 0;
top: 100%;
height: 18px;
background: linear-gradient(var(--rx-bg), color-mix(in srgb, var(--rx-bg) 0%, transparent));
pointer-events: none;
z-index: -1;
}
html:not(#rx) [data-rx-noline] {
border-top-color: transparent !important;
border-bottom-color: transparent !important;
}
html:not(#rx) article[data-rx-focal] [data-rx-actbox] {
margin-top: 14px !important;
padding-bottom: 4px !important;
}
html:not(#rx) article[data-rx-focal] [role='group'] > [data-rx-right] {
margin-inline-start: 0 !important;
}
html:not(#rx) article[data-rx-focal] [role='group'] {
gap: 24px;
}
html:not(#rx) [data-rx-sortrow] {
justify-content: flex-start !important;
align-items: baseline !important;
gap: 10px;
margin-top: 8px !important;
padding: 0 !important;
min-height: 0 !important;
}
html:not(#rx) [data-rx-sortrow] :is(a, button, [role='button'], span, div) {
font-family: var(--rx-sys) !important;
font-size: 12.5px !important;
line-height: 18px !important;
min-height: 0 !important;
padding: 0 !important;
}
html:not(#rx) [data-rx-sortrow] [data-rx-meta] {
margin: 0 !important;
}
html:not(#rx) [data-rx-sortrow] [data-rx-meta]::before {
content: '·';
margin-inline-end: 10px;
color: var(--rx-ink-3);
}
html:not(#rx) [data-rx-sortrow] [data-rx-meta] svg {
display: none !important;
}
html:not(#rx) [data-testid='inline_reply_offscreen'] [data-testid='toolBar'] [role='tablist'] {
gap: 4px !important;
}
html:not(#rx) [data-testid='inline_reply_offscreen'] [data-testid='toolBar'] [role='presentation'] {
width: auto !important;
min-width: 0 !important;
margin: 0 !important;
}
html:not(#rx) [data-testid='inline_reply_offscreen'] [data-testid='toolBar'] [role='tablist'] :is(button, [role='button']) {
min-width: 28px !important;
min-height: 28px !important;
opacity: 0.45;
transition: opacity var(--rx-fast) var(--rx-ease);
}
html:not(#rx) [data-testid='inline_reply_offscreen'] [data-testid='toolBar'] [role='tablist'] :is(button, [role='button']):hover {
opacity: 1;
}
html:not(#rx) [data-testid='inline_reply_offscreen'] [data-testid='toolBar'] svg {
width: 16px !important;
height: 16px !important;
}
html:not(#rx) article[data-rx-focal] [data-rx-fmeta] {
margin-top: 20px !important;
}
html:not(#rx) article[data-rx-focal] [data-rx-actbox] [role='group'] {
min-height: 0 !important;
height: auto !important;
padding-block: 0 !important;
margin-block: 0 !important;
}
html:not(#rx) [data-rx-sortrow] {
gap: 8px;
}
html:not(#rx) [data-rx-sortrow] [data-rx-meta]::before {
margin-inline-end: 8px;
}
html:not(#rx) [data-rx-stock] {
border: 0 !important;
background: transparent !important;
border-radius: 0 !important;
padding: 0 !important;
}
html:not(#rx) [data-rx-stock] > div {
padding: 6px 0 !important;
background: transparent !important;
}
html:not(#rx) [data-rx-stock-logo],
html:not(#rx) [data-rx-stock-logo] > div {
width: 32px !important;
height: 32px !important;
min-width: 32px !important;
margin-inline-end: 12px !important;
}
html:not(#rx) [data-rx-stock-name],
html:not(#rx) [data-rx-stock-name] * {
font-family: var(--rx-read) !important;
font-size: var(--rx-read-size) !important;
line-height: 20px !important;
font-weight: 470 !important;
color: var(--rx-ink) !important;
}
html:not(#rx) [data-rx-stock-row] {
gap: 8px;
}
html:not(#rx) [data-rx-stock-row] * {
font-family: var(--rx-sys) !important;
font-size: var(--rx-meta) !important;
line-height: 18px !important;
font-weight: 400 !important;
font-variant-numeric: tabular-nums;
}
html:not(#rx) [data-rx-stock-row] > :first-child * {
color: var(--rx-ink-3) !important;
letter-spacing: 0.02em;
}
html:not(#rx) [data-rx-stock-row] > [data-rx-stock-px] * {
color: var(--rx-ink) !important;
}
html:not(#rx) [data-rx-stock] .recharts-area-area {
display: none !important;
}
html:not(#rx) [data-rx-stock] .recharts-responsive-container {
opacity: 0.85;
}
html:not(#rx) [data-rx-stock] .recharts-area-curve,
html:not(#rx) [data-rx-stock] .recharts-curve {
stroke-width: 1.25px !important;
}
html:not(#rx) [data-rx-xart] {
display: block !important;
border: 0 !important;
background: transparent !important;
border-radius: 0 !important;
padding: 0 !important;
}
html:not(#rx) [data-rx-xart] * {
padding-inline: 0 !important;
background-color: transparent !important;
border-color: transparent !important;
}
html:not(#rx) [data-rx-xart-badge] {
display: none !important;
}
html:not(#rx) [data-rx-xart-title] {
font-family: var(--rx-read) !important;
font-size: calc(var(--rx-read-size) + 1px) !important;
line-height: calc(var(--rx-read-lh) + 1px) !important;
font-weight: 560 !important;
letter-spacing: -0.01em;
color: var(--rx-ink) !important;
}
html:not(#rx) [data-rx-xart-text] {
display: -webkit-box !important;
-webkit-box-orient: vertical;
-webkit-line-clamp: 2;
overflow: hidden;
margin-top: 4px !important;
font-family: var(--rx-read) !important;
font-size: calc(var(--rx-read-size) - 1px) !important;
line-height: calc(var(--rx-read-lh) - 2px) !important;
color: var(--rx-ink-2) !important;
}
html:not(#rx) [data-rx-xart]::after {
content: 'X 文章 ↗';
display: block;
margin-top: 6px;
font: 400 var(--rx-meta) / 18px var(--rx-sys);
color: var(--rx-ink-3);
}
html:not(#rx) [data-rx-xart]:hover [data-rx-xart-title] {
color: var(--rx-ink-2) !important;
}
html:not(#rx) article[data-rx-focal] [data-rx-fmeta] {
margin: 20px 0 0 !important;
padding: 0 !important;
}
html:not(#rx) article[data-rx-focal] [data-rx-fmeta] :is(a, span, div):not([data-rx-date] *) {
font-size: var(--rx-meta) !important;
line-height: 18px !important;
}
html:not(#rx) article[data-rx-focal] [data-rx-fmeta] [data-rx-date]::after {
font-size: var(--rx-meta) !important;
}
html:not(#rx) article[data-rx-focal] [data-rx-actbox] {
display: flex !important;
flex-direction: row !important;
flex-wrap: wrap !important;
align-items: baseline !important;
column-gap: 24px;
row-gap: 8px;
margin: 12px 0 0 !important;
padding: 0 !important;
}
html:not(#rx) article[data-rx-focal] [data-rx-actbox] > :first-child {
flex: none !important;
}
html:not(#rx) article[data-rx-focal] [data-rx-actbox] [role='group'] {
gap: 20px;
}
html:not(#rx) article[data-rx-focal] [data-rx-actbox] [role='group'] *,
html:not(#rx) article[data-rx-focal] [data-rx-actbox] [role='group'] :is(button, a) > div > div:first-child::before {
font-size: var(--rx-meta) !important;
line-height: 18px !important;
}
html:not(#rx) [data-rx-sortrow] {
margin: 0 0 0 auto !important;
gap: 6px;
}
html:not(#rx) [data-rx-sortrow] :is(a, button, [role='button'], span, div) {
font-size: var(--rx-meta) !important;
}
html:not(#rx) [data-rx-sortrow] [data-rx-sort]::before {
content: '排序';
margin-inline-end: 2px;
}
html:not(#rx) [data-rx-sortrow] [data-rx-meta]::before {
margin-inline: 2px 8px;
}
html:not(#rx) [data-testid='inline_reply_offscreen'] {
margin: 20px 0 16px !important;
}
html:not(#rx) [data-testid='inline_reply_offscreen'] :is(.r-1h8ys4a, .r-3pj75a, .r-1mmae3n) {
padding-top: 0 !important;
padding-bottom: 0 !important;
}
html:not(#rx) [data-testid='primaryColumn'] [data-rx-header] h2[role='heading'],
html:not(#rx) [data-testid='primaryColumn'] [data-rx-header] h2[role='heading'] > span {
text-box: trim-both ex alphabetic;
line-height: 1 !important;
}
html:not(#rx) [data-testid='primaryColumn'] [data-rx-header] h2[role='heading'] {
display: flex !important;
align-items: center !important;
align-self: center !important;
margin-block: 0 !important;
}
html:not(#rx) [data-testid='inline_reply_offscreen'] .public-DraftEditorPlaceholder-inner {
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) [data-testid='inline_reply_offscreen'] .public-DraftEditorPlaceholder-inner::before {
content: '>';
margin-inline-end: 0.5em;
color: var(--rx-ink-3);
}
html[data-rx-route='profile']:not(#rx) [data-testid='primaryColumn'] [role='tab'] svg {
display: none !important;
}
html[data-rx-route='profile']:not(#rx):not(#q) [data-testid='primaryColumn'] [role='tab'][href$='/media'] svg {
display: inline-block !important;
width: 12px !important;
height: 12px !important;
margin-inline-start: 3px;
vertical-align: -3px;
color: var(--rx-ink-3) !important;
fill: currentColor !important;
}
html:not(#rx) [data-testid='primaryColumn'] [role='tablist'] > a[data-rx-hltab] {
align-self: center;
flex: none;
padding: 0;
font-family: var(--rx-sys);
font-size: var(--rx-meta);
color: var(--rx-ink-3);
text-decoration: none;
white-space: nowrap;
}
html:not(#rx) [data-testid='primaryColumn'] [role='tablist'] > a[data-rx-hltab]:hover,
html:not(#rx) [data-testid='primaryColumn'] [role='tablist'] > a[data-rx-hltab][data-rx-on] {
color: var(--rx-ink);
}
html:not(#rx) article[data-rx-focal] [role='group'] :is(button, a) > div {
align-items: baseline !important;
}
html:not(#rx) [data-testid='primaryColumn'] [data-testid='cellInnerDiv'] article {
border-top-color: transparent !important;
}
html:not(#rx) [data-rx-hide] {
display: none !important;
}
html[data-rx-route='settings']:not(#rx) main[role='main'] > div {
--rx-settings-w: min(900px, calc(50vw + 296px));
width: var(--rx-settings-w) !important;
max-width: none !important;
margin-left: max(0px, calc(var(--rx-settings-w) - var(--rx-column-width, 640px))) !important;
}
html[data-rx-route='settings']:not(#rx) main[role='main'] section[role='region']:first-of-type {
flex: 0 0 240px !important;
width: 240px !important;
min-width: 240px !important;
max-width: 240px !important;
border-inline: 0 !important;
}
html[data-rx-route='settings']:not(#rx) main[role='main'] section[role='region']:first-of-type ~ section[role='region'] {
flex: 1 1 0 !important;
width: auto !important;
min-width: 0 !important;
max-width: var(--rx-column-width, 640px) !important;
border-inline: 0 !important;
}
@media (max-width: 999px) {
html[data-rx-route='settings']:not(#rx) main[role='main'] > div {
width: 100% !important;
margin-left: 0 !important;
}
}
html[data-rx-route='settings']:not(#rx) main[role='main'] section[role='region'] {
margin-inline: 0 !important;
}
html[data-rx-route='settings']:not(#rx) main[role='main'] section[role='region'] > div:first-child {
padding-top: 20px;
}
html[data-rx-route='settings']:not(#rx) main[role='main'] section[role='region'] > div:first-child div {
background-color: var(--rx-bg) !important;
backdrop-filter: none !important;
}
html[data-rx-route='settings']:not(#rx) main[role='main'] h2[role='heading'] span {
font-size: 15.5px !important;
line-height: 20px !important;
font-weight: 600 !important;
letter-spacing: -0.012em;
text-transform: var(--rx-case, lowercase);
}
html[data-rx-route='settings']:not(#rx) section[aria-label='Section navigation'] > div:first-child > div > div > div > div {
padding-left: var(--rx-gutter) !important;
}
html[data-rx-route='settings']:not(#rx) section[aria-label='Section navigation'] form[role='search'] {
display: none !important;
}
html[data-rx-route='settings']:not(#rx) section[aria-label='Section navigation'] [role='tablist'] {
padding-top: 8px;
}
html[data-rx-route='settings']:not(#rx) section[aria-label='Section navigation'] [role='tablist'] > div {
background-color: transparent !important;
}
html[data-rx-route='settings']:not(#rx) section[aria-label='Section navigation'] [role='tab'] {
padding: 4px 16px 4px var(--rx-gutter) !important;
min-height: 0 !important;
background-color: transparent !important;
}
html[data-rx-route='settings']:not(#rx) section[aria-label='Section navigation'] [role='tab'] > div {
padding: 0 !important;
}
html[data-rx-route='settings']:not(#rx) section[aria-label='Section navigation'] [role='tab'] span {
font-size: var(--rx-rail) !important;
line-height: 20px !important;
text-transform: var(--rx-case, lowercase);
color: var(--rx-ink-2) !important;
transition: color var(--rx-fast) var(--rx-ease);
}
html[data-rx-route='settings']:not(#rx) section[aria-label='Section navigation'] [role='tab']:is([aria-selected='true'], :hover) span {
color: var(--rx-ink) !important;
}
html[data-rx-route='settings']:not(#rx) section[aria-label='Section navigation'] [role='tab'] svg,
html[data-rx-route='settings']:not(#rx) section[aria-label='Section navigation'] [role='tab'] + div {
display: none !important;
}
html[data-rx-route='settings']:not(#rx) section[aria-label='Section details'] :is(a, [role='button'], label)[role],
html[data-rx-route='settings']:not(#rx) section[aria-label='Section details'] a[href] {
background-color: transparent !important;
}
html[data-rx-route='settings']:not(#rx) section[aria-label='Section details'] a[data-testid='pivot'] svg {
width: 16px !important;
height: 16px !important;
color: var(--rx-ink-3) !important;
}
html[data-rx-route='settings']:not(#rx) section[aria-label='Section details'] a[data-testid='pivot']:hover span {
color: var(--rx-ink) !important;
}
:is(main, #layers) [style*='background-color: rgb(29, 155, 240)']:not([aria-label='Color options'] *),
:is(main, #layers) [style*='background-color: rgb(255, 212, 0)']:not([aria-label='Color options'] *),
:is(main, #layers) [style*='background-color: rgb(249, 24, 128)']:not([aria-label='Color options'] *),
:is(main, #layers) [style*='background-color: rgb(120, 86, 255)']:not([aria-label='Color options'] *),
:is(main, #layers) [style*='background-color: rgb(255, 122, 0)']:not([aria-label='Color options'] *),
:is(main, #layers) [style*='background-color: rgb(0, 186, 124)']:not([aria-label='Color options'] *) {
background-color: var(--rx-ink) !important;
}
#layers [data-rx-accent][data-rx-accent] :is(span, [dir], svg) {
color: var(--rx-bg) !important;
}
html[data-rx-route='settings'] main [data-rx-accent][data-rx-accent] :is(span, [dir], svg) {
color: var(--rx-bg) !important;
}
:is(main, #layers) [style*='border-color: rgb(29, 155, 240)']:not([aria-label='Color options'] *),
:is(main, #layers) [style*='border-color: rgb(255, 212, 0)']:not([aria-label='Color options'] *),
:is(main, #layers) [style*='border-color: rgb(249, 24, 128)']:not([aria-label='Color options'] *),
:is(main, #layers) [style*='border-color: rgb(120, 86, 255)']:not([aria-label='Color options'] *),
:is(main, #layers) [style*='border-color: rgb(255, 122, 0)']:not([aria-label='Color options'] *),
:is(main, #layers) [style*='border-color: rgb(0, 186, 124)']:not([aria-label='Color options'] *) {
border-color: var(--rx-ink) !important;
}
:is(main, #layers) [style^='color: rgb(29, 155, 240)']:not([aria-label='Color options'] *),
:is(main, #layers) [style*='; color: rgb(29, 155, 240)']:not([aria-label='Color options'] *) {
color: var(--rx-ink-2) !important;
}
:is(main, #layers) :is([style*='background-color: rgb(142, 205, 248)'], [style*='background-color: rgb(107, 201, 251)']) {
background-color: var(--rx-line-2) !important;
}
html:not(#rx) [data-testid='verified_profile_visitor_upsell'] {
display: none !important;
}
html:not(#rx) [data-testid='emptyState'] {
margin: 0 !important;
padding: 28px var(--rx-gutter) !important;
max-width: none !important;
width: 100% !important;
align-items: flex-start !important;
}
html:not(#rx) [data-testid='emptyState'] > div {
padding: 0 !important;
margin: 0 !important;
max-width: 31em !important;
align-items: flex-start !important;
}
html:not(#rx) [data-testid='empty_state_header_text'],
html:not(#rx) [data-testid='empty_state_header_text'] span {
font-size: 15px !important;
line-height: 22px !important;
font-weight: 500 !important;
letter-spacing: -0.006em;
text-transform: var(--rx-case, lowercase);
text-align: start !important;
margin: 0 !important;
}
html:not(#rx) [data-testid='empty_state_body_text'],
html:not(#rx) [data-testid='empty_state_body_text'] span {
font-size: 13.5px !important;
line-height: 20px !important;
color: var(--rx-ink-3) !important;
text-align: start !important;
margin: 0 !important;
}
html:not(#rx) [data-testid='emptyState'] :is(a, button)[role] {
margin-top: 14px !important;
min-height: 30px !important;
border-radius: 6px !important;
}
html:not(#rx) [data-testid='error-detail'] > div > div {
padding: 28px var(--rx-gutter) !important;
align-items: flex-start !important;
}
html:not(#rx) [data-testid='error-detail'] > div > div > div {
align-items: flex-start !important;
}
html:not(#rx) [data-testid='error-detail'] span {
font-size: 13.5px !important;
text-align: start !important;
text-transform: var(--rx-case, lowercase);
color: var(--rx-ink-3) !important;
}
html:not(#rx) [data-testid='error-detail'] a[role='link'] {
min-height: 30px !important;
padding-inline: 12px !important;
border-radius: 6px !important;
margin-top: 14px !important;
align-self: flex-start !important;
}
html:not(#rx) [data-testid='error-detail'] a[role='link'] span {
color: var(--rx-bg) !important;
font-size: 13px !important;
}
html[data-rx-route='settings']:not(#rx) section[aria-label='Section details'] > div:first-child > div > div > div > div {
padding-inline: var(--rx-gutter) !important;
max-width: none !important;
width: 100% !important;
}
html[data-rx-route='settings']:not(#rx) section[aria-label='Section details'] > div:first-child > div > div > div > div > div {
padding-inline: 0 !important;
}
html[data-rx-route='settings']:not(#rx) section[aria-label='Section details'] > div:nth-child(n + 2) {
max-width: none !important;
width: 100% !important;
margin-inline: 0 !important;
}
html[data-rx-route='settings']:not(#rx) section[aria-label='Section details'] a[data-testid='pivot'],
html[data-rx-route='settings']:not(#rx) section[aria-label='Section details'] a[role='tab'],
html[data-rx-route='settings']:not(#rx) section[aria-label='Section details'] a[role='link']:has(> div > svg) {
padding: 9px var(--rx-gutter) !important;
min-height: 0 !important;
}
html[data-rx-route='settings']:not(#rx) section[aria-label='Section details'] a[data-testid='pivot'] > div {
padding: 0 !important;
min-height: 0 !important;
align-items: center !important;
}
html[data-rx-route='settings']:not(#rx) section[aria-label='Section details'] a[data-testid='pivot'] > div > div:first-child:has(> svg) {
display: none !important;
}
html[data-rx-route='settings']:not(#rx) section[aria-label='Section details'] a[data-testid='pivot'] > div > div {
margin-inline: 0 !important;
padding-inline: 0 !important;
}
html[data-rx-route='settings']:not(#rx) section[aria-label='Section details'] a[data-testid='pivot'] span {
font-size: 14.5px !important;
line-height: 20px !important;
color: var(--rx-ink) !important;
}
html[data-rx-route='settings']:not(#rx) section[aria-label='Section details'] a[data-testid='pivot'] [data-testid='pivot-description'] span,
html[data-rx-route='settings']:not(#rx) section[aria-label='Section details'] a[data-testid='pivot']:hover [data-testid='pivot-description'] span {
font-size: 13px !important;
line-height: 18px !important;
color: var(--rx-ink-3) !important;
}
html[data-rx-route='settings']:not(#rx) section[aria-label='Section details'] a[data-testid='pivot'] > div > svg {
width: 14px !important;
height: 14px !important;
color: var(--rx-ink-3) !important;
opacity: 0.7;
}
html[data-rx-route='settings']:not(#rx) section[aria-label='Section details'] h2[role='heading']:not([aria-level='2']) span,
html[data-rx-route='settings']:not(#rx) section[aria-label='Section details'] > div:nth-child(n + 2) h2[role='heading'] span {
font-size: 12px !important;
line-height: 16px !important;
font-weight: 400 !important;
letter-spacing: 0;
text-transform: var(--rx-case, lowercase);
color: var(--rx-ink-3) !important;
}
:is(main, #layers) .r-l5o3uw {
background-color: var(--rx-ink) !important;
}
:is(main, #layers) .r-l5o3uw svg {
color: var(--rx-bg) !important;
}
:is(main, #layers) .r-vhj8yc {
border-color: var(--rx-ink) !important;
}
html:not(#rx) [data-testid='primaryColumn'] [data-testid='cellInnerDiv'] h2[role='heading'],
html:not(#rx) [data-testid='primaryColumn'] section h2[role='heading']:not([data-rx-header] *) {
padding-block: 18px 6px !important;
min-height: 0 !important;
}
html:not(#rx) [data-testid='primaryColumn'] [data-testid='cellInnerDiv'] h2[role='heading'] span,
html:not(#rx) [data-testid='primaryColumn'] section h2[role='heading']:not([data-rx-header] *) span {
font-size: 15.5px !important;
line-height: 20px !important;
font-weight: 600 !important;
letter-spacing: -0.012em;
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) [data-testid='cellInnerDiv'] > div > div.r-109y4c4:empty {
margin-inline: var(--rx-gutter) !important;
background-color: var(--rx-line) !important;
}
html:not(#rx) [data-rx-searchbox] {
border: 0 !important;
border-bottom: 1px solid var(--rx-line) !important;
border-radius: 0 !important;
background-color: transparent !important;
min-height: 36px !important;
height: 36px !important;
}
html:not(#rx) [data-rx-searchbox]:focus-within {
border-bottom-color: var(--rx-ink-3) !important;
}
html:not(#rx) [data-rx-searchbox] > div,
html:not(#rx) [data-rx-searchbox] > div > div,
html:not(#rx) [data-rx-searchbox] [data-testid='SearchBox_Search_Input_label'] {
min-height: 0 !important;
height: 34px !important;
border: 0 !important;
margin: 0 !important;
}
html:not(#rx) [data-rx-searchbox] [data-testid='SearchBox_Search_Input_label'] {
align-items: center !important;
}
html:not(#rx) [data-rx-searchbox] [data-testid='SearchBox_Search_Input_label'] > div {
height: 34px !important;
min-height: 0 !important;
display: flex !important;
align-items: center !important;
}
html:not(#rx) [data-rx-searchbox] [data-testid='SearchBox_Search_Input_label'] > div > div {
width: 100%;
}
html:not(#rx) [data-rx-searchbox] [data-testid='SearchBox_Search_Input_label'] > div:first-child {
width: 22px !important;
min-width: 22px !important;
justify-content: center !important;
align-items: flex-start !important;
padding: 0 !important;
}
html:not(#rx) [data-rx-searchbox] svg {
width: 14px !important;
height: 14px !important;
padding: 0 !important;
margin: 0 !important;
}
html:not(#rx) input[data-testid='SearchBox_Search_Input'] {
font-size: 13.5px !important;
padding: 0 !important;
height: 34px !important;
}
html:not(#rx) input[data-testid='SearchBox_Search_Input']::placeholder {
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) [data-testid='trend'] > div {
padding-block: 9px !important;
}
html:not(#rx) [data-testid='trend'] span {
font-size: 13px !important;
line-height: 18px !important;
}
html:not(#rx) [data-testid='trend'] .r-b88u0q,
html:not(#rx) [data-testid='trend'] .r-b88u0q span {
font-size: 14.5px !important;
line-height: 20px !important;
font-weight: 500 !important;
}
html:not(#rx) [data-testid='trend'] > div > div {
padding-block: 0 !important;
}
html:not(#rx) [data-testid='trend'] [aria-label='More'] {
opacity: 0;
transition: opacity var(--rx-fast) var(--rx-ease);
}
html:not(#rx) [data-testid='trend']:hover [aria-label='More'] {
opacity: 1;
}
html:not(#rx) [data-testid='trend'] img,
html:not(#rx) [data-testid='trend'] [style*='background-image'] {
border-radius: 6px !important;
}
html:not(#rx) [data-testid='UserCell'] > div > div:first-child {
width: 32px !important;
flex-basis: 32px !important;
margin-inline-end: 12px !important;
}
html:not(#rx) [data-testid='UserCell'] > div > div:first-child > div,
html:not(#rx) [data-testid='UserCell'] [data-testid^='UserAvatar-Container'] {
width: 32px !important;
height: 32px !important;
}
html:not(#rx) div:is([data-testid='UserCell'] > div):not(:last-child):not(:has([data-testid^='UserAvatar-Container'])) {
display: none !important;
}
html:not(#rx) [data-testid='trend'] {
padding-block: 7px !important;
position: relative;
}
html:not(#rx) [data-testid='trend'] > div {
padding-block: 0 !important;
}
html:not(#rx) [data-testid='trend'] > div > div:last-child:has([aria-label='More']) {
position: absolute !important;
top: 7px;
inset-inline-end: var(--rx-gutter);
}
html:not(#rx) [data-rx-searchbox] [data-testid='SearchBox_Search_Input_label'] > div {
justify-content: center !important;
}
html:not(#rx) [data-testid='trend'] > div > div > div:last-child:not(:first-child):not(.css-146c3p1) {
width: 56px !important;
height: 56px !important;
min-width: 56px !important;
flex-basis: 56px !important;
align-self: center;
}
html:not(#rx) [data-testid='trend'] > div > div > div:last-child:not(:first-child):not(.css-146c3p1) div {
max-width: 56px !important;
max-height: 56px !important;
}
html:not(#rx) [data-testid='trend'] > div > div:has(> div:nth-child(2)) {
min-height: 0 !important;
height: auto !important;
}
html:not(#rx) article[data-testid='notification'] > div {
align-items: flex-start !important;
}
html:not(#rx) article[data-testid='notification'] > div > div:first-child {
width: 32px !important;
flex-basis: 32px !important;
margin-inline-end: 12px !important;
align-items: center !important;
}
html:not(#rx) article[data-testid='notification'] > div > div:first-child svg {
width: 14px !important;
height: 14px !important;
margin-top: 5px;
color: var(--rx-ink-3) !important;
}
html:not(#rx) article[data-testid='notification'][data-rx-kind='like'] > div > div:first-child svg {
color: var(--rx-accent) !important;
}
html:not(#rx) article[data-testid='notification'] [data-rx-nthumb] {
position: relative;
min-width: 0;
}
html:not(#rx) article[data-testid='notification'] [data-rx-nthumb] > div:has(> [data-testid='caret']) {
position: absolute !important;
top: 0;
inset-inline-end: 100%;
margin-inline-end: 8px !important;
width: 24px !important;
height: 24px !important;
overflow: visible !important;
opacity: 0;
transition: opacity var(--rx-fast) var(--rx-ease);
}
html:not(#rx) article[data-testid='notification'] [data-rx-nthumb]:not(:has(img)) > div:has(> [data-testid='caret']) {
inset-inline-end: 0;
margin-inline-end: 0 !important;
}
html:not(#rx) article[data-testid='notification']:hover [data-rx-nthumb] > div:has(> [data-testid='caret']),
html:not(#rx) article[data-testid='notification'] [data-rx-nthumb] > div:has(> [data-testid='caret'][aria-expanded='true']) {
opacity: 1;
}
html:not(#rx) article[data-testid='notification'] [data-rx-nthumb] [data-testid='caret'] {
height: 24px !important;
min-height: 0 !important;
}
html:not(#rx) article[data-testid='notification'] > div > div:first-child svg * {
fill: currentColor !important;
}
html:not(#rx) article[data-testid='notification'] [dir='ltr'] .r-b88u0q,
html:not(#rx) article[data-testid='notification'] [dir='ltr'] .r-b88u0q span {
color: var(--rx-ink) !important;
font-weight: 500 !important;
}
html:not(#rx) [data-testid='primaryColumn'] form[role='search'] > div:first-child > div {
border: 0 !important;
border-bottom: 1px solid var(--rx-line) !important;
border-radius: 0 !important;
background-color: transparent !important;
min-height: 36px !important;
height: 36px !important;
}
html:not(#rx) [data-testid='primaryColumn'] form[role='search'] > div:first-child > div:focus-within {
border-bottom-color: var(--rx-ink-3) !important;
}
html:not(#rx) [data-testid='primaryColumn'] form[role='search'] > div:first-child > div > div,
html:not(#rx) [data-testid='primaryColumn'] form[role='search'] > div:first-child > div > div > div,
html:not(#rx) [data-testid='primaryColumn'] form[role='search'] > div:first-child > div > div > div > div {
min-height: 0 !important;
height: 34px !important;
border: 0 !important;
margin: 0 !important;
background-color: transparent !important;
align-items: center !important;
}
html:not(#rx) [data-testid='primaryColumn'] form[role='search'] > div:first-child > div > div > div > div > div {
height: 34px !important;
min-height: 0 !important;
display: flex !important;
justify-content: center !important;
}
html:not(#rx) [data-testid='primaryColumn'] form[role='search'] > div:first-child > div > div > div > div > div:first-child {
width: 22px !important;
min-width: 22px !important;
align-items: flex-start !important;
padding: 0 !important;
}
html:not(#rx) [data-testid='primaryColumn'] form[role='search'] svg {
width: 14px !important;
height: 14px !important;
color: var(--rx-ink-3) !important;
}
html:not(#rx) [data-testid='primaryColumn'] form[role='search'] input {
font-size: 13.5px !important;
padding: 0 !important;
height: 34px !important;
color: var(--rx-ink) !important;
}
html:not(#rx) [data-testid='primaryColumn'] form[role='search'] input::placeholder {
color: var(--rx-ink-3) !important;
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) [data-testid='primaryColumn'] [role='tab'] > div > div > svg {
display: none !important;
}
html:not(#rx) [data-testid='listCell'] {
background-color: transparent !important;
}
html:not(#rx) [data-testid='listCell'] > div {
padding-block: 9px !important;
}
html:not(#rx) [data-testid='listCell'] > div > div:first-child > div:first-child {
width: 44px !important;
flex-basis: 44px !important;
min-width: 44px !important;
}
html:not(#rx) [data-testid='listCell'] [data-testid='cellThumbnail'],
html:not(#rx) [data-testid='listCell'] [data-testid='cellThumbnail'] > div,
html:not(#rx) [data-testid='listCell'] [data-testid='cellThumbnail'] > div > div {
width: 32px !important;
height: 32px !important;
border-radius: 6px !important;
}
html:not(#rx) [data-testid='listCell'] [data-testid='cellThumbnail'] {
margin-top: 3px;
}
html:not(#rx) [data-testid='listCell'] span {
font-size: 13px !important;
line-height: 18px !important;
color: var(--rx-ink-3) !important;
font-weight: 400 !important;
}
html:not(#rx) [data-testid='listCell'] > div > div:first-child > div:last-child > div:first-child > div:first-child span {
font-size: 14.5px !important;
line-height: 20px !important;
font-weight: 500 !important;
color: var(--rx-ink) !important;
}
html:not(#rx) [data-testid='listCell'] [data-testid^='UserAvatar-Container'] {
width: 16px !important;
height: 16px !important;
}
html:not(#rx) [data-testid='listCell'] div:has(> [data-testid^='UserAvatar-Container']) {
width: auto !important;
height: 18px !important;
align-items: center;
margin-inline-end: 6px;
}
html:not(#rx) [data-testid='listCell'] [data-testid^='UserAvatar-Container'] + [data-testid^='UserAvatar-Container'] {
margin-inline-start: -5px !important;
}
html:not(#rx) [data-testid='listCell'] button[aria-label='Follow'] svg,
html:not(#rx) [data-testid='listCell'] button[aria-label='Unfollow'] svg {
width: 15px !important;
height: 15px !important;
color: var(--rx-ink-2) !important;
}
html:not(#rx) [data-testid='listCell'] {
padding-block: 0 !important;
min-height: 0 !important;
}
html:not(#rx) [data-testid='listCell'] > div > div:first-child > div:last-child > div:not(:first-child) {
margin-top: 1px !important;
min-height: 0 !important;
height: 18px !important;
}
html:not(#rx) [data-testid='primaryColumn'] form[role='search'] > div:first-child > div > div > div > [data-testid='SearchBox_Search_Input_label'] > div:has(> div > input),
html:not(#rx) [data-testid='primaryColumn'] form[role='search'] > div:first-child > div > div > div > [data-testid='SearchBox_Search_Input_label'] > div:has(> div > input) > div,
html:not(#rx) [data-testid='primaryColumn'] form[role='search'] input {
flex: 1 1 auto !important;
width: 100% !important;
align-items: stretch !important;
}
html:not(#rx) [data-testid='primaryColumn'] div:has(> [data-testid='inlinePrompt']) > :not([data-testid='inlinePrompt']) {
display: none !important;
}
html:not(#rx) [data-testid='inlinePrompt'] {
padding: 20px var(--rx-gutter) !important;
margin: 0 !important;
max-width: none !important;
}
html:not(#rx) [data-testid='inlinePrompt'] h1,
html:not(#rx) [data-testid='inlinePrompt'] h1 span {
font-size: 15px !important;
line-height: 22px !important;
font-weight: 500 !important;
letter-spacing: -0.006em;
text-transform: var(--rx-case, lowercase);
margin: 0 !important;
}
html:not(#rx) [data-testid='inlinePrompt'] > div,
html:not(#rx) [data-testid='inlinePrompt'] > div span {
font-size: 13.5px !important;
line-height: 20px !important;
color: var(--rx-ink-3) !important;
margin: 0 !important;
}
html:not(#rx) [data-testid='primaryColumn'] form[role='search'] > div:first-child > div > div {
align-items: stretch !important;
}
html:not(#rx) [data-testid='primaryColumn'] form[role='search'] > div:first-child > div > div > div {
width: 100% !important;
}
html:not(#rx) #layers [role='tooltip'] {
background-color: var(--rx-ink) !important;
border-radius: 4px !important;
padding: 3px 6px !important;
box-shadow: none !important;
opacity: 1 !important;
}
html:not(#rx) #layers [role='tooltip'],
html:not(#rx) #layers [role='tooltip'] span {
color: var(--rx-bg) !important;
font-size: 11.5px !important;
line-height: 15px !important;
font-weight: 400 !important;
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) [data-testid='primaryColumn'] form[role='search'] > div:first-child > div {
box-shadow: none !important;
}
html:not(#rx) form[role='search'] > div:not(:first-child) > div {
box-shadow: var(--rx-shadow) !important;
border: 1px solid var(--rx-line-2) !important;
border-radius: 10px !important;
background-color: var(--rx-bg) !important;
overflow: hidden;
margin-top: 6px;
}
html:not(#rx) form[role='search'] [role='listbox'] {
background-color: var(--rx-bg) !important;
}
html:not(#rx) [data-testid='typeaheadResult'] > [role='button'],
html:not(#rx) [data-testid='typeaheadResult'] > button {
min-height: 0 !important;
background-color: transparent !important;
}
html:not(#rx) [data-testid='typeaheadResult'] > button > div {
padding-block: 0 !important;
min-height: 0 !important;
}
html:not(#rx) [data-testid='typeaheadResult'] > button > div > div {
padding-block: 7px !important;
min-height: 0 !important;
}
html:not(#rx) [data-testid='typeaheadResult'] > button > div > div > div:first-child:has(> div > svg) {
width: 30px !important;
height: 20px !important;
min-height: 0 !important;
margin-inline-end: 8px !important;
}
html:not(#rx) [data-testid='typeaheadResult'] > button > div > div > div:first-child:has(> div > svg) > div {
width: 30px !important;
height: 20px !important;
justify-content: center !important;
align-items: center !important;
}
html:not(#rx) [data-testid='typeaheadResult'] svg {
width: 13px !important;
height: 13px !important;
color: var(--rx-ink-3) !important;
}
html:not(#rx) [data-testid='typeaheadResult'] > button > div > div > div:last-child {
min-height: 0 !important;
height: auto !important;
justify-content: center;
}
html:not(#rx) [data-testid='typeaheadResult'] span {
font-size: 13.5px !important;
line-height: 20px !important;
font-weight: 400 !important;
color: var(--rx-ink-3) !important;
}
html:not(#rx) [data-testid='typeaheadResult'] .r-b88u0q,
html:not(#rx) [data-testid='typeaheadResult'] .r-b88u0q span {
color: var(--rx-ink) !important;
font-weight: 500 !important;
}
html:not(#rx) [data-testid='typeaheadResult']:hover {
background-color: var(--rx-hover) !important;
}
html:not(#rx) form[role='search'] [role='listbox'] [data-testid^='UserAvatar-Container'] {
width: 32px !important;
height: 32px !important;
}
html:not(#rx) form[role='search'] [role='listbox'] [role='progressbar'] {
display: none !important;
}
html:not(#rx) [data-testid='typeaheadResult'] > button > div > div > div:last-child > div {
height: auto !important;
min-height: 20px;
overflow: visible !important;
}
html:not(#rx) [data-testid='primaryColumn'] form[role='search'] > div:first-child > div > div > div > div > div:first-child {
flex: 0 0 22px !important;
}
html:not(#rx) [data-testid='HoverCard']:has([role='radiogroup']) > div > div > [dir] span {
font-size: 12px !important;
line-height: 16px !important;
font-weight: 400 !important;
color: var(--rx-ink-3) !important;
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) [data-testid='HoverCard'] [role='radiogroup'] label {
padding: 6px 16px !important;
min-height: 0 !important;
align-items: center !important;
}
html:not(#rx) [data-testid='HoverCard'] [role='radiogroup'] label span {
font-size: 13.5px !important;
line-height: 20px !important;
font-weight: 400 !important;
color: var(--rx-ink) !important;
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) [data-testid='HoverCard'] [role='radiogroup'] label > div:first-child {
width: 22px !important;
height: 20px !important;
min-width: 0 !important;
margin-inline-end: 4px !important;
background-color: transparent !important;
justify-content: flex-start !important;
}
html:not(#rx) [data-testid='HoverCard'] [role='radiogroup'] label > div:first-child svg {
width: 15px !important;
height: 15px !important;
color: var(--rx-ink-2) !important;
}
html:not(#rx) [data-testid='HoverCard'] [role='radiogroup'] label > div:last-child div:has(> svg),
html:not(#rx) [data-testid='HoverCard'] [role='radiogroup'] label > div:last-child > div > div {
width: 16px !important;
height: 16px !important;
}
html:not(#rx) #layers [role='combobox'] > div,
html:not(#rx) #layers form[role='search'] > div > div {
box-shadow: none !important;
border: 1px solid var(--rx-line-2) !important;
border-radius: 8px !important;
background-color: transparent !important;
}
html:not(#rx) [data-testid='primaryColumn'] form[role='search'] > div:first-child svg {
padding: 0 !important;
margin: 0 !important;
}
html:not(#rx) [data-rx-boosted] svg {
display: none !important;
}
html:not(#rx) [data-rx-boosted] span {
font-size: 12px !important;
line-height: 16px !important;
color: var(--rx-ink-3) !important;
text-transform: var(--rx-case, lowercase);
}
html[data-rx-csheet]:not(#rx) #layers [aria-modal='true'][role='dialog'] {
top: max(50px, 16vh) !important;
}
html[data-rx-compose]:not(#rx) #layers [aria-modal='true'][role='dialog'] {
width: min(var(--rx-column-width, 640px), 100vw - 32px) !important;
min-width: 0 !important;
max-width: min(var(--rx-column-width, 640px), 100vw - 32px) !important;
border-radius: 10px !important;
}
html[data-rx-compose]:not(#rx) #layers [aria-modal='true'][role='dialog'] [data-testid^='UserAvatar-Container'] {
width: 32px !important;
height: 32px !important;
}
html[data-rx-compose]:not(#rx) #layers [aria-modal='true'][role='dialog'] [data-testid^='UserAvatar-Container'] {
margin-inline-end: 4px !important;
}
html[data-rx-compose]:not(#rx) #layers [aria-modal='true'][role='dialog'] [data-testid='tweetButton'] {
border-radius: 6px !important;
min-height: 30px !important;
padding-inline: 14px !important;
}
html[data-rx-compose]:not(#rx) #layers [aria-modal='true'][role='dialog'] [data-testid='tweetButton'] span {
text-transform: var(--rx-case, lowercase);
font-size: 13px !important;
font-weight: 500 !important;
}
html[data-rx-compose]:not(#rx) #layers [aria-modal='true'][role='dialog'] [data-testid='toolBar'] svg {
color: var(--rx-ink-3) !important;
}
html[data-rx-compose]:not(#rx) #layers [aria-modal='true'][role='dialog'] [data-testid='toolBar'] :is(button, [role='button']):hover svg {
color: var(--rx-ink) !important;
}
html[data-rx-compose]:not(#rx) #layers [aria-modal='true'][role='dialog'] .r-1ye8kvj {
max-width: none !important;
}
html[data-rx-compose]:not(#rx) #layers [aria-modal='true'][role='dialog'] [data-testid$='RichTextInputContainer'] {
margin-inline-start: -7px !important;
}
html[data-rx-compose]:not(#rx) #layers [aria-modal='true'][role='dialog'] button[aria-label$='can reply'] {
margin-inline-start: -17px !important;
}
html[data-rx-compose]:not(#rx) #layers [aria-modal='true'][role='dialog'] button[aria-label$='can reply'] span {
text-transform: var(--rx-case, lowercase);
font-size: 13px !important;
color: var(--rx-ink-3) !important;
}
html:not(#rx) article [data-testid='ScrollSnap-List'][role='tablist'] {
gap: 4px !important;
}
html[data-rx-layer]:not(#rx) #layers [aria-modal='true'] {
background-color: var(--rx-bg) !important;
}
html:not(#rx) article a[href$='/media_tags'] {
margin-top: 6px !important;
text-decoration: none !important;
}
html:not(#rx) article a[href$='/media_tags'],
html:not(#rx) article a[href$='/media_tags'] span {
font-size: 13px !important;
line-height: 18px !important;
font-weight: 400 !important;
color: var(--rx-ink-3) !important;
}
html:not(#rx) article a[href$='/media_tags']:hover span {
color: var(--rx-ink) !important;
}
html:not(#rx) article a[href$='/media_tags'] svg {
display: none !important;
}
html:not([data-rx-layer]):not(#rx) #layers [aria-modal='true'][role='dialog']:has([data-testid='UserCell']) {
width: min(var(--rx-column-width, 640px), 100vw - 32px) !important;
min-width: 0 !important;
max-width: min(var(--rx-column-width, 640px), 100vw - 32px) !important;
border-radius: 10px !important;
}
html:not(#rx) #layers [aria-modal='true'] h2[role='heading'],
html:not(#rx) #layers [aria-modal='true'] h2[role='heading'] span {
font-size: 15.5px !important;
line-height: 20px !important;
font-weight: 600 !important;
letter-spacing: -0.012em;
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) article [data-rx-trline] [data-rx-askgrok] {
background: none;
border: 0;
padding: 0;
margin: 0;
cursor: pointer;
font: inherit;
color: inherit;
}
html[data-rx-grok='hide'] [data-rx-askgrok] {
display: none !important;
}
html:not(#rx) #layers [data-testid='mask'] {
background-color: rgba(0, 0, 0, 0.6) !important;
}
html[data-theme='light']:not(#rx) #layers [data-testid='mask'] {
background-color: rgba(17, 17, 17, 0.28) !important;
}
html:not(#rx) #layers [role='dialog'] h1[role='heading'],
html:not(#rx) #layers [role='dialog'] h1[role='heading'] span {
font-size: 17px !important;
line-height: 24px !important;
font-weight: 600 !important;
letter-spacing: -0.014em;
text-transform: var(--rx-case, lowercase);
}
html:not(#rx):not(#q) article [data-rx-quote] {
margin-block: 10px 2px !important;
padding: 0 !important;
border: 1px solid var(--rx-line) !important;
border-radius: 8px !important;
background: transparent !important;
overflow: hidden;
transition: border-color var(--rx-fast) var(--rx-ease);
}
html:not(#rx):not(#q) article [data-rx-quote]:hover {
border-color: var(--rx-line-2) !important;
}
html:not(#rx):not(#q) article [data-rx-quote]::before {
content: none !important;
}
html:not(#rx):not(#q) article [data-rx-quote] > div {
display: grid !important;
grid-template-columns: minmax(0, 1fr) auto;
column-gap: 12px;
row-gap: 3px;
padding: 10px 12px 11px !important;
align-items: start;
}
html:not(#rx):not(#q) article [data-rx-quote] > div > * {
grid-column: 1;
margin: 0 !important;
padding: 0 !important;
min-width: 0;
}
html:not(#rx):not(#q) article [data-rx-quote] [data-rx-qav] {
display: flex !important;
flex: 0 0 16px !important;
width: 16px !important;
max-width: 16px !important;
height: 16px !important;
min-width: 16px !important;
margin-inline-end: 7px !important;
align-self: center;
overflow: hidden;
border-radius: 50%;
}
html:not(#rx):not(#q) article [data-rx-quote] [data-rx-qav] * {
width: 16px !important;
height: 16px !important;
min-width: 0 !important;
min-height: 0 !important;
}
html:not(#rx):not(#q) article [data-rx-quote] [data-testid='User-Name'] > div:first-child [dir],
html:not(#rx):not(#q) article [data-rx-quote] [data-testid='User-Name'] > div:first-child [dir] span {
color: var(--rx-ink) !important;
font-weight: 470 !important;
}
html:not(#rx):not(#q) article [data-rx-quote] [data-testid='tweetText'] {
font-size: 14px !important;
line-height: 21px !important;
color: var(--rx-ink) !important;
}
html:not(#rx):not(#q) article [data-rx-quote] > div > [data-rx-qbox] {
grid-column: 2;
grid-row: 1 / span 2;
width: 72px !important;
height: 72px !important;
max-width: 72px !important;
margin: 1px 0 0 !important;
border-radius: 6px !important;
overflow: hidden;
position: relative;
}
html:not(#rx):not(#q) article [data-rx-quote] > div > [data-rx-qbox] :is(div, a, nav) {
width: 72px !important;
height: 72px !important;
min-width: 72px !important;
max-height: 72px !important;
padding: 0 !important;
margin: 0 !important;
gap: 0 !important;
flex: none !important;
border-radius: 0 !important;
background-color: transparent !important;
}
html:not(#rx):not(#q) article [data-rx-quote] > div > [data-rx-qbox] :is(img, video) {
object-fit: cover !important;
width: 72px !important;
height: 72px !important;
}
html:not(#rx):not(#q) article [data-rx-quote] > div > [data-rx-qbox] :is(span, [dir], svg, button, [role='button']) {
display: none !important;
}
html:not(#rx):not(#q) article [data-rx-quote] > div > [data-rx-qbox] {
box-shadow: inset 0 0 0 1px var(--rx-line);
}
html:not(#rx):not(#q):not(#z) #layers [role='tooltip'][data-rx-hide],
html:not(#rx):not(#q):not(#z)[data-rx-on-actions] #layers [role='tooltip'] {
display: none !important;
}
html:not(#rx):not(#q) #layers [role='tooltip'] {
display: inline-flex !important;
align-items: center;
gap: 8px;
background-color: color-mix(in srgb, var(--rx-ink) 9%, var(--rx-bg)) !important;
border: 1px solid var(--rx-line-2) !important;
border-radius: 6px !important;
padding: 3px 8px !important;
box-shadow: none !important;
}
html:not(#rx):not(#q) #layers [role='tooltip'],
html:not(#rx):not(#q) #layers [role='tooltip'] span {
color: var(--rx-ink) !important;
font-size: 12px !important;
line-height: 16px !important;
}
html:not(#rx):not(#q) #layers [role='menu'] {
background-color: color-mix(in srgb, var(--rx-ink) 5%, var(--rx-bg)) !important;
border: 1px solid var(--rx-line-2) !important;
border-radius: 8px !important;
padding: 5px !important;
box-shadow: var(--rx-shadow) !important;
}
html:not(#rx):not(#q) #layers [role='menu'] [role='menuitem'] {
border-radius: 5px !important;
padding: 5px 8px !important;
min-height: 0 !important;
display: flex !important;
flex-direction: row !important;
align-items: center !important;
justify-content: space-between !important;
gap: 16px;
}
html:not(#rx):not(#q) #layers [role='menu'] [role='menuitem']:hover,
html:not(#rx):not(#q) #layers [role='menu'] [role='menuitem']:focus-visible {
background-color: color-mix(in srgb, var(--rx-ink) 10%, var(--rx-bg)) !important;
}
html:not(#rx):not(#q) #layers [role='menu'] [role='menuitem'] span {
font-size: 13px !important;
line-height: 18px !important;
}
html:not(#rx):not(#q) #layers [role='menu'] {
min-width: 168px;
}
html:not(#rx) :is(#layers, main) .r-9cip40 {
box-shadow: none !important;
border-color: var(--rx-ink-3) !important;
}
html:not(#rx) #layers [aria-modal='true'] :is(button, [role='button'])[style*='background-color: rgb(239, 243, 244)'],
html:not(#rx) #layers [aria-modal='true'] :is(button, [role='button'])[style*='background-color: rgb(15, 20, 25)'] {
border-radius: 6px !important;
min-height: 30px !important;
padding-inline: 14px !important;
}
html:not(#rx) #layers [aria-modal='true'] :is(button, [role='button'])[data-rx-okbtn] span {
font-size: 13px !important;
font-weight: 500 !important;
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) #layers [aria-modal='true'] :is(form[role='search'], [role='search']) > div > div,
html:not(#rx) #layers [aria-modal='true'] div:has(> div > div > input[placeholder^='Search']) {
border: 0 !important;
border-bottom: 1px solid var(--rx-line) !important;
border-radius: 0 !important;
box-shadow: none !important;
background-color: transparent !important;
}
html:not(#rx) [data-testid='primaryColumn'] [data-testid='ScrollSnap-List'][role='tablist']:not(article *) > [role='presentation'] > div:has(> button) {
border: 0 !important;
border-radius: 0 !important;
background-color: transparent !important;
min-height: 0 !important;
}
html:not(#rx) [data-testid='primaryColumn'] [data-testid='ScrollSnap-List'][role='tablist']:not(article *) > [role='presentation'] > div > button {
padding: 0 !important;
min-height: 0 !important;
background-color: transparent !important;
}
html:not(#rx) [data-testid='primaryColumn'] [data-testid='ScrollSnap-List'][role='tablist']:not(article *) > [role='presentation'] > div > button span {
font-size: var(--rx-meta) !important;
font-weight: 400 !important;
color: var(--rx-ink-3) !important;
text-transform: var(--rx-case, lowercase);
transition: color var(--rx-fast) var(--rx-ease);
}
html:not(#rx) [data-testid='primaryColumn'] [data-testid='ScrollSnap-List'][role='tablist']:not(article *) > [role='presentation'] > div > button:hover span {
color: var(--rx-ink) !important;
}
html:not(#rx) article [data-rx-ctxicon] {
visibility: hidden;
}
html:not(#rx) article [data-testid='socialContext'],
html:not(#rx) article [data-testid='socialContext'] span {
font-size: 12px !important;
line-height: 16px !important;
font-weight: 400 !important;
color: var(--rx-ink-3) !important;
}
html:not(#rx) article a:hover:has(> [data-testid='socialContext']) span {
color: var(--rx-ink) !important;
}
html[data-rx-route='grok']:not(#rx) main canvas,
html[data-rx-route='grok']:not(#rx) main [data-testid='placementTracking'] {
display: none !important;
}
html[data-rx-route='grok']:not(#rx) main :is(a, button, [role='button']) span {
font-size: 13px !important;
font-weight: 400 !important;
text-transform: var(--rx-case, lowercase);
}
html[data-rx-route='grok']:not(#rx) main :is(a, button, [role='button']):not(:hover) span {
color: var(--rx-ink-2) !important;
}
html[data-rx-route='grok']:not(#rx) main textarea::placeholder {
text-transform: var(--rx-case, lowercase);
color: var(--rx-ink-3) !important;
}
html[data-rx-route='grok']:not(#rx) main button[role='button']:has([data-testid^='imagine-banner'], [data-testid='placementTracking']),
html[data-rx-route='grok']:not(#rx) main div:has(> [data-testid^='imagine-banner']) {
display: none !important;
}
html:not(#rx) [data-testid='listCell'] > div > div:first-child > div:last-child > div:first-child {
align-items: baseline !important;
}
html:not(#rx) article[data-rx-focal] [role='group']:not([aria-roledescription]),
html[data-rx-layer]:not(#rx) #layers article [role='group']:not([aria-roledescription]) {
flex-wrap: wrap !important;
row-gap: 0 !important;
}
html[data-rx-layer]:not(#rx) #layers article [role='group']:not([aria-roledescription]) {
gap: 0 12px !important;
min-height: 0 !important;
height: auto !important;
align-content: flex-start !important;
padding-block: 8px 10px !important;
}
html[data-rx-layer]:not(#rx) #layers article [role='group']:not([aria-roledescription]) > [data-rx-right] {
margin-inline-start: 0 !important;
}
html[data-rx-layer]:not(#rx) #layers article [role='group']:not([aria-roledescription]) {
padding-inline: 0 !important;
}
html[data-rx-layer]:not(#rx) #layers [data-rx-sortrow] {
margin: 0 !important;
padding-block: 0 10px !important;
border: 0 !important;
}
html[data-rx-layer]:not(#rx) #layers [data-rx-sortrow] :is(a, button, span, div) {
font-weight: 400 !important;
color: var(--rx-ink-2) !important;
text-transform: var(--rx-case, lowercase);
}
html[data-rx-layer]:not(#rx) #layers [data-testid='cellInnerDiv'] > div > div button[role='button']:not([data-testid]):not(article *) :is(span, div) {
font-family: var(--rx-sans) !important;
font-size: 14px !important;
line-height: 20px !important;
font-weight: 400 !important;
color: var(--rx-ink-2) !important;
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) #layers [role='listbox'] [role='group'] > div > div > div > span:only-child {
font-family: var(--rx-sys) !important;
font-size: var(--rx-meta) !important;
line-height: 18px !important;
font-weight: 400 !important;
color: var(--rx-ink-3) !important;
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) #layers input[placeholder='Search emojis']::placeholder {
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) #layers button[aria-label='Choose your default skin tone'] > div,
html:not(#rx) #layers button[aria-label*='skin tone'] > div {
box-shadow: 0 0 0 2px var(--rx-ink) !important;
}
html:not(#rx) #layers [aria-modal='true'] .r-18kxxzh.r-1wron08.r-onrtq4:not(article *) {
padding-top: 16px !important;
}
html:not(#rx) .public-DraftEditorPlaceholder-inner {
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) #layers span[class~='x-commerce-plan-offer'] > span {
color: var(--rx-ink) !important;
background-color: color-mix(in srgb, var(--rx-ink) 12%, transparent) !important;
}
html:not(#rx) [data-testid='editProfileButton'] span {
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) article [data-testid='cardPoll'] > div:last-child span {
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) #layers [aria-modal='true'] :is(button, [role='button'])[data-rx-okbtn][aria-disabled='true']:not([data-testid^='tweetButton']) {
background-color: transparent !important;
border: 1px solid var(--rx-line-2) !important;
opacity: 1 !important;
width: auto !important;
min-width: 0 !important;
padding-inline: 12px !important;
}
html:not(#rx) #layers [aria-modal='true'] :is(button, [role='button'])[data-rx-okbtn][aria-disabled='true']:not([data-testid^='tweetButton']) span {
color: var(--rx-ink-3) !important;
}
html:not(#rx) #layers [aria-modal='true'] label > div > div > span,
html:not(#rx) #layers [aria-modal='true'] label > div > div > div > span {
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) article [data-testid='twitterArticleReadView'] {
margin-top: 14px !important;
}
html:not(#rx) [data-testid='inline_reply_offscreen'] :is([data-testid='tweetButtonInline'], [data-testid='tweetButton']) {
transition: none !important;
}
html:not(#rx) [data-testid='primaryColumn'] [data-testid='cellInnerDiv'] > div > div button[role='button']:not([data-testid]):not(article *):not([data-testid='UserCell'] *) :is(span, div) {
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) main article[data-rx-focal] .r-18kxxzh.r-1wron08.r-onrtq4 > .r-1bnu78o.r-m5arl1 {
transform: translateX(-4px);
}
html[data-rx-layer]:not(#rx) #layers article [data-testid='ScrollSnap-List'] {
margin-inline: 0 !important;
padding-inline: 0 !important;
}
html[data-rx-layer]:not(#rx) #layers [data-testid='cellInnerDiv'] h2[role='heading'] + div span {
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) [data-testid='primaryColumn'] [role='tab'] [dir] span > span:not(:first-child):not(:last-child) {
display: none !important;
}
html[data-rx-route='status']:not(#rx) main [data-testid='inline_reply_offscreen'] {
min-height: 104px;
}
html[data-rx-route='status']:not(#rx) main [data-testid='inline_reply_offscreen']:not(:focus-within) {
max-height: 104px;
overflow: clip;
}
html:not(#rx) div:is([data-rx-profile-head] ~ *):has(> [role='progressbar']) {
display: none !important;
}
html:not(#rx) main article [role='status'][aria-live='polite'] {
background-color: transparent !important;
border-radius: 0 !important;
padding: 0 !important;
margin: 14px 0 6px !important;
min-height: 0 !important;
}
html:not(#rx) main article [role='status'][aria-live='polite'] svg {
width: 13px !important;
height: 13px !important;
color: var(--rx-ink-3) !important;
margin-inline-end: 6px !important;
}
html:not(#rx) main article [role='status'][aria-live='polite'] :is(span, [dir]) {
font-family: var(--rx-sys) !important;
font-size: var(--rx-meta) !important;
line-height: 18px !important;
color: var(--rx-ink-3) !important;
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) [data-testid='confirmationSheetDialog'] {
background-color: var(--rx-elev, var(--rx-surface)) !important;
border: 1px solid var(--rx-line-2) !important;
border-radius: 10px !important;
box-shadow: var(--rx-shadow) !important;
padding: 20px !important;
max-width: 300px !important;
}
html:not(#rx) [data-testid='confirmationSheetDialog'] :is(h1, [role='heading']),
html:not(#rx) [data-testid='confirmationSheetDialog'] :is(h1, [role='heading']) span {
font-family: var(--rx-sans) !important;
font-size: 15px !important;
line-height: 20px !important;
font-weight: 500 !important;
letter-spacing: 0 !important;
color: var(--rx-ink) !important;
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) [data-testid='confirmationSheetDialog'] :is(h1, [role='heading']) + div,
html:not(#rx) [data-testid='confirmationSheetDialog'] :is(h1, [role='heading']) + div span {
font-family: var(--rx-sans) !important;
font-size: 13.5px !important;
line-height: 19px !important;
color: var(--rx-ink-2) !important;
}
html:not(#rx) [data-testid='confirmationSheetDialog'] :is([data-testid='confirmationSheetConfirm'], [data-testid='confirmationSheetCancel']) {
min-height: 32px !important;
height: 32px !important;
border-radius: 4px !important;
margin-block: 0 !important;
transition: none !important;
}
html:not(#rx) [data-testid='confirmationSheetDialog'] [data-testid='confirmationSheetCancel'] {
margin-top: 8px !important;
background-color: transparent !important;
border: 1px solid var(--rx-line-2) !important;
}
html:not(#rx) [data-testid='confirmationSheetDialog'] [data-testid='confirmationSheetConfirm'] {
margin-top: 16px !important;
background-color: var(--rx-ink) !important;
border-color: var(--rx-ink) !important;
}
html:not(#rx) [data-testid='confirmationSheetDialog'] :is([data-testid='confirmationSheetConfirm'], [data-testid='confirmationSheetCancel']) span {
font-family: var(--rx-sys) !important;
font-size: 13px !important;
font-weight: 500 !important;
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) [data-testid='confirmationSheetDialog'] [data-testid='confirmationSheetConfirm'] span {
color: var(--rx-bg) !important;
}
html:not(#rx) [data-testid='confirmationSheetDialog'] [data-testid='confirmationSheetCancel'] span {
color: var(--rx-ink) !important;
}
html:not(#rx) #layers [aria-modal='true'] [role='tablist'] {
justify-content: flex-start !important;
gap: 24px;
padding-inline: 16px;
}
html:not(#rx) #layers [aria-modal='true'] [role='tablist'] > [role='presentation'] {
flex: none !important;
}
html:not(#rx) #layers [aria-modal='true'] [role='tab'] {
padding-inline: 0 !important;
min-width: 0 !important;
background-color: transparent !important;
}
html:not(#rx) #layers [aria-modal='true'] [role='tab'] [dir],
html:not(#rx) #layers [aria-modal='true'] [role='tab'] span {
font-family: var(--rx-sys) !important;
font-size: var(--rx-meta) !important;
font-weight: 400 !important;
text-transform: var(--rx-case, lowercase);
color: var(--rx-ink-3) !important;
background-color: transparent !important;
}
html:not(#rx) #layers [aria-modal='true'] [role='tab'][aria-selected='true'] [dir],
html:not(#rx) #layers [aria-modal='true'] [role='tab'][aria-selected='true'] span,
html:not(#rx) #layers [aria-modal='true'] [role='tab']:hover span {
color: var(--rx-ink) !important;
}
html:not(#rx) #layers [aria-modal='true'] [role='tab'][aria-selected='true'] span {
-webkit-text-stroke: 0.35px currentColor;
}
html:not(#rx) #layers [aria-modal='true'] [role='tab']:not([aria-selected='true']) span {
-webkit-text-stroke: 0.35px transparent;
}
html:not(#rx) #layers [aria-modal='true'] [role='tab'][aria-selected='true'] [dir] > div:last-child {
height: 1px !important;
min-width: 100% !important;
border-radius: 0 !important;
background-color: var(--rx-ink) !important;
}
html:not(#rx) #layers [aria-modal='true'] :is(button, [role='button'])[data-rx-okbtn]:not([aria-disabled='true']):not([data-testid^='tweetButton']):not([data-testid^='confirmationSheet']) {
border-radius: 4px !important;
min-height: 30px !important;
background-color: var(--rx-ink) !important;
border-color: var(--rx-ink) !important;
}
html:not(#rx) #layers [aria-modal='true'] :is(button, [role='button'])[data-rx-okbtn]:not([aria-disabled='true']):not([data-testid^='tweetButton']):not([data-testid^='confirmationSheet']) span {
color: var(--rx-bg) !important;
}
html:not(#rx) #layers [data-testid='HoverCard'] [role='radiogroup'] > label {
padding-inline: 0 !important;
align-items: center !important;
}
html:not(#rx) #layers [data-testid='HoverCard'] [role='radiogroup'] > label > div:first-child {
display: flex !important;
align-items: center !important;
justify-content: center !important;
width: 15px !important;
height: 20px !important;
margin-inline-end: 11px !important;
}
html:not(#rx) #layers [data-testid='HoverCard'] [role='radiogroup'] > label > div:first-child svg {
margin: 0 !important;
}
html:not(#rx) #layers [data-testid='HoverCard'] [role='radiogroup'] ~ * {
padding-inline: 0 !important;
margin-inline: 0 !important;
}
html:not(#rx) #layers [data-testid='HoverCard'] [role='radiogroup'] ~ * :is(a, button, [role='button'], [role='link']) {
padding-inline: 0 !important;
min-height: 32px !important;
}
html:not(#rx) #layers [data-testid='HoverCard'] [role='radiogroup'] ~ * span {
font-family: var(--rx-sans) !important;
font-size: 14px !important;
line-height: 20px !important;
font-weight: 400 !important;
color: var(--rx-ink) !important;
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) #layers [data-testid='HoverCard'] [role='radiogroup'] ~ * svg {
width: 15px !important;
height: 15px !important;
color: var(--rx-ink-2) !important;
}
html[data-rx-layer]:not(#rx) #layers article:not([data-rx-vfocal]) .r-18kxxzh.r-1wron08.r-onrtq4 {
flex-basis: 32px !important;
width: 32px !important;
min-width: 32px !important;
margin-inline-end: 12px !important;
}
html[data-rx-layer]:not(#rx) #layers article:not([data-rx-vfocal]) [data-testid='Tweet-User-Avatar'],
html[data-rx-layer]:not(#rx) #layers article:not([data-rx-vfocal]) [data-testid='Tweet-User-Avatar'] > div {
width: 32px !important;
flex-basis: 32px !important;
}
html[data-rx-layer]:not(#rx) #layers article:not([data-rx-vfocal]) [data-testid='Tweet-User-Avatar'] [data-testid^='UserAvatar-Container'] {
width: 32px !important;
height: 32px !important;
}
html[data-rx-layer]:not(#rx) #layers article:not([data-rx-vfocal]) [data-testid='Tweet-User-Avatar'] {
transform: translateY(3px);
}
html[data-rx-layer]:not(#rx) #layers article:not([data-rx-vfocal]) [role='group']:not([aria-roledescription]) {
margin-top: 6px !important;
padding-block: 0 !important;
}
html[data-rx-layer]:not(#rx) #layers article[data-rx-vfocal] div:has(> div > div > [data-rx-hide='views']) {
margin-block: 0 !important;
}
html[data-rx-layer]:not(#rx) #layers article[data-rx-vfocal] [role='group']:not([aria-roledescription]) {
margin-top: 16px !important;
}
html:not(#rx) [data-testid='inline_reply_offscreen'] :is([data-testid='tweetButtonInline'], [data-testid='tweetButton'])[aria-disabled='true'] {
padding-inline-end: 0 !important;
}
html:not(#rx):not(#q) #layers [aria-modal='true'] [data-testid='inline_reply_offscreen'] [data-testid='tweetButton'][aria-disabled='true'] {
padding-inline-end: 0 !important;
}
html:not(#rx) main article[data-rx-focal] [data-rx-fmeta] a[href$='/analytics'] {
pointer-events: none !important;
cursor: default !important;
text-decoration: none !important;
}
html:not(#rx) main article[data-rx-focal] [data-rx-fmeta] a[href$='/analytics'] * {
text-decoration: none !important;
}
html:not(#rx):not(#q):not(#z) main article [data-rx-quote] {
margin-top: 0 !important;
}
html:not(#rx):not(#q):not(#z) main article div:is([data-rx-quote] > div > *):not(:last-child):has(> [data-testid='tweetText']) {
margin-bottom: 7px !important;
}
html:not([data-rx-route='explore']):not(#rx):not(#q) [data-rx-emptycell] > div > div.r-109y4c4:empty,
html[data-rx-results]:not(#rx):not(#q) [data-rx-emptycell] > div > div.r-109y4c4:empty {
background-color: transparent !important;
}
html:not(#rx) article [aria-label='Grok actions'] svg {
width: 15px !important;
height: 15px !important;
color: var(--rx-ink-3) !important;
}
html:not(#rx) article [aria-label='Grok actions']:hover svg {
color: var(--rx-ink) !important;
}
html:not(#rx) article a[href*='rules-and-policies/authenticity'] {
align-items: center !important;
gap: 5px;
margin-top: 1px;
}
html:not(#rx) article a[href*='rules-and-policies/authenticity'] > div:first-child {
width: 12px !important;
height: 12px !important;
min-width: 12px !important;
margin: 0 !important;
filter: grayscale(1) brightness(0.8);
opacity: 0.8;
}
html:not(#rx) article a[href*='rules-and-policies/authenticity'] :is(span, div[dir]) {
font-family: var(--rx-sys) !important;
font-size: 12px !important;
line-height: 16px !important;
font-weight: 400 !important;
color: var(--rx-ink-3) !important;
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) article a[href*='rules-and-policies/authenticity'] > div:last-child {
margin: 0 !important;
padding: 0 !important;
}
html:not(#rx) article [data-testid='socialContext'][data-rx-rp]::before {
content: '';
display: inline-block;
width: 12px;
height: 12px;
margin-inline-end: 5px;
vertical-align: -2px;
background-color: currentColor;
-webkit-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M4.5 3.88l4.432 4.14-1.364 1.46L5.5 7.55V16c0 1.1.896 2 2 2H13v2H7.5c-2.209 0-4-1.79-4-4V7.55L1.432 9.48.068 8.02 4.5 3.88zM16.5 6H11V4h5.5c2.209 0 4 1.79 4 4v8.45l2.068-1.93 1.364 1.46-4.432 4.14-4.432-4.14 1.364-1.46 2.068 1.93V8c0-1.1-.896-2-2-2z'/%3E%3C/svg%3E") center / contain no-repeat;
mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M4.5 3.88l4.432 4.14-1.364 1.46L5.5 7.55V16c0 1.1.896 2 2 2H13v2H7.5c-2.209 0-4-1.79-4-4V7.55L1.432 9.48.068 8.02 4.5 3.88zM16.5 6H11V4h5.5c2.209 0 4 1.79 4 4v8.45l2.068-1.93 1.364 1.46-4.432 4.14-4.432-4.14 1.364-1.46 2.068 1.93V8c0-1.1-.896-2-2-2z'/%3E%3C/svg%3E") center / contain no-repeat;
}
html:not(#rx) [data-testid='toolBar'] [role='progressbar'] > div {
width: 16px !important;
height: 16px !important;
}
html:not(#rx) [data-testid='toolBar'] [role='progressbar'] circle {
fill: none !important;
stroke-width: 1.5px !important;
}
html:not(#rx) [data-testid='toolBar'] [role='progressbar'] circle:first-of-type {
stroke: var(--rx-line-2) !important;
}
html:not(#rx) [data-testid='toolBar'] [role='progressbar'] circle[stroke='#1D9BF0'] {
stroke: var(--rx-ink) !important;
}
html:not([data-rx-scrolled]):not(#rx) [data-rx-header]::after {
display: none;
}
html:not(#rx) [data-rx-hc-inner] > div:not([data-rx-hc-top]):not([data-rx-hc-name]):not([data-rx-hc-bio]):not([data-rx-hc-counts]):not([data-rx-hc-known]):has(> button) {
display: none !important;
}
html:not(#rx) :is([data-testid$='-follow'], [data-testid$='-unfollow']),
html:not(#rx) :is([data-testid$='-follow'], [data-testid$='-unfollow']) * {
transition: none !important;
}
html:not(#rx) [data-testid$='-follow']:active {
background-color: color-mix(in srgb, var(--rx-ink) 82%, var(--rx-bg)) !important;
}
html:not(#rx) [data-testid$='-unfollow']:active {
background-color: var(--rx-hover) !important;
}
html:not(#rx):not(#q) [data-testid='toast'] {
justify-content: center !important;
align-items: center !important;
text-align: center;
}
html:not(#rx):not(#q) [data-testid='toast'] > div {
padding: 0 !important;
margin: 0 !important;
flex: 0 1 auto !important;
}
html:not(#rx):not(#q) [data-testid='toast'] > div :is(div, span) {
padding-inline: 0 !important;
margin-inline: 0 !important;
}
html:not(#rx):not(#q) [data-testid='toast'] :is([dir], span) {
color: var(--rx-ink) !important;
}
html:not(#rx) [data-testid='primaryColumn'] [data-testid='cellInnerDiv'] > div > div button[role='button']:not([data-testid]):not([data-rx-newposts]):not(article *):not([data-testid='UserCell'] *) {
padding-inline-start: 0 !important;
}
html:not(#rx) #layers [aria-modal='true'] [data-testid='pivot'] span {
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) #layers [aria-modal='true'] a[href*='professional'] {
padding-inline: 16px !important;
}
html:not(#rx) #layers [aria-modal='true'] a[href*='professional'] span {
font-size: 15px !important;
color: var(--rx-ink) !important;
}
html:not(#rx) #layers [aria-modal='true'] :is([style*='background-color: rgb(2, 17, 61)'], [style*='background-color: rgb(0, 21, 74)'], .r-1867qdf.r-1phboty.r-rs99b7.r-1a8r3js) {
background-color: transparent !important;
border-block: 1px solid var(--rx-line) !important;
}
html[data-rx-route='settings']:not(#rx) section[aria-label='Section details'] div:has(> [data-testid='app-bar-back']) {
min-width: 0 !important;
width: 28px !important;
flex: none !important;
}
html[data-rx-route='settings']:not(#rx) section[aria-label='Section details'] :is(label > div > div[dir]:first-child, a[role='tab'] > div > div > div[dir]:only-child, [role='button'] > div > div[dir]:only-child) > span {
text-transform: var(--rx-case, lowercase);
}
html:not(#rx):not(#q) [data-testid='inline_reply_offscreen'] .public-DraftEditorPlaceholder-inner::before {
content: none;
}
html:not(#rx) [data-testid='inline_reply_offscreen'] .DraftEditor-root {
position: relative;
padding-inline-start: 18px !important;
}
html:not(#rx) [data-testid='inline_reply_offscreen'] .DraftEditor-root::before {
content: '>';
position: absolute;
inset-inline-start: 2px;
top: 0;
font: inherit;
line-height: inherit;
color: var(--rx-ink-3);
pointer-events: none;
}
html:not(#rx) main article div.r-1awozwy.r-g2wdr4.r-16cnnyw {
background-color: transparent !important;
border: 0 !important;
border-inline-start: 1px solid var(--rx-line-2) !important;
border-radius: 0 !important;
padding: 2px 0 2px 12px !important;
justify-content: flex-start !important;
}
html:not(#rx) main article div.r-1awozwy.r-g2wdr4.r-16cnnyw :is(span, [dir], a) {
font-size: 13px !important;
line-height: 18px !important;
color: var(--rx-ink-3) !important;
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) main article div.r-1awozwy.r-g2wdr4.r-16cnnyw a {
text-decoration: underline !important;
text-underline-offset: 3px;
}
html:not(#rx) article[data-rx-op] [data-testid='User-Name'] > div:first-child::after {
margin-inline: 6px 2px;
padding: 2px 4px 1px 5px;
}
html:not(#rx):not(#q) [data-testid='inline_reply_offscreen'] .DraftEditor-root {
padding-inline-start: 34px !important;
}
html:not(#rx):not(#q) [data-testid='inline_reply_offscreen'] .DraftEditor-root::before {
inset-inline-start: 18px;
}
html:not(#rx) main article div.r-1awozwy.r-g2wdr4.r-16cnnyw > div {
margin: 0 !important;
padding: 0 !important;
}
html:not(#rx):not(#q):not(#z) [data-testid='inline_reply_offscreen'] .DraftEditor-root {
padding-inline-start: 0 !important;
}
html:not(#rx):not(#q):not(#z) [data-testid='inline_reply_offscreen'] .DraftEditor-root::before {
content: none;
}
html:not(#rx) [data-testid='inline_reply_offscreen'] .DraftEditor-editorContainer {
position: relative;
}
html:not(#rx) [data-testid='inline_reply_offscreen'] .DraftEditor-editorContainer::before {
content: '>';
position: absolute;
inset-inline-start: 0;
top: 0;
font-size: 16.5px;
line-height: 24px;
color: var(--rx-ink-3);
pointer-events: none;
}
html:not(#rx) [data-testid='inline_reply_offscreen'] :is(.public-DraftEditor-content, .public-DraftEditorPlaceholder-inner) {
padding-inline-start: 18px !important;
}
html:not(#rx) form[role='search'] [role='listbox'] h2,
html:not(#rx) form[role='search'] [role='listbox'] h2 span,
html:not(#rx) [data-testid='typeaheadRecentSearchesHeader'] span {
font-family: var(--rx-sys) !important;
font-size: 12px !important;
line-height: 16px !important;
font-weight: 400 !important;
letter-spacing: 0 !important;
color: var(--rx-ink-3) !important;
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) form[role='search'] [role='listbox'] div:has(> h2) {
padding: 10px 16px 4px !important;
min-height: 0 !important;
align-items: baseline !important;
}
html:not(#rx) form[role='search'] [role='listbox'] div:has(> h2) :is(button, [role='button']) {
min-height: 0 !important;
padding: 0 !important;
background: transparent !important;
}
html:not(#rx) form[role='search'] [role='listbox'] div:has(> h2) :is(button, [role='button']) span {
font-family: var(--rx-sys) !important;
font-size: 12px !important;
font-weight: 400 !important;
color: var(--rx-ink-2) !important;
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) [data-testid='typeaheadRecentSearchesItem'] {
min-height: 0 !important;
padding-block: 7px !important;
}
html:not(#rx) [data-testid='typeaheadRecentSearchesItem'] > div {
min-height: 0 !important;
padding-block: 0 !important;
}
html:not(#rx) [data-testid='typeaheadRecentSearchesItem'] span {
font-size: 14px !important;
line-height: 20px !important;
font-weight: 400 !important;
}
html:not(#rx) [data-testid='typeaheadRecentSearchesItem'] svg {
width: 13px !important;
height: 13px !important;
color: var(--rx-ink-3) !important;
}
html:not(#rx) form[role='search'] [role='listbox'] [data-testid='typeaheadResult'] [data-testid='UserCell'] span {
font-weight: 400;
}
html:not(#rx):not(#q) article[data-testid='notification'] > div > div:first-child svg {
margin-top: 0 !important;
}
html:not(#rx) #layers [aria-modal='true'] a[href*='bookmarks'] {
background-color: transparent !important;
}
html:not(#rx) #layers [aria-modal='true'] a[href*='bookmarks'][href*='create'] span,
html:not(#rx) #layers [aria-modal='true'] a[href*='folder'] span {
text-transform: var(--rx-case, lowercase);
color: var(--rx-ink-2) !important;
font-size: 14px !important;
}
html:not(#rx) #layers [aria-modal='true'] svg.r-1cvl2hr:not([data-testid='icon-verified']) {
color: var(--rx-ink) !important;
}
html:not(#rx) #layers [aria-modal='true'] a[href*='bookmarks'] > div > div:first-child:has(> svg, > div > svg) {
width: 32px !important;
height: 32px !important;
min-width: 32px !important;
}
html:not(#rx) article [data-testid='card.wrapper'] > div > div > button[role='button'] {
width: auto !important;
align-self: flex-start !important;
min-height: 30px !important;
height: 30px !important;
padding-inline: 12px !important;
border-radius: 4px !important;
border: 1px solid var(--rx-line-2) !important;
background-color: transparent !important;
}
html:not(#rx) article [data-testid='card.wrapper'] > div > div:has(> button[role='button']) {
align-items: flex-start !important;
}
html:not(#rx) article [data-testid='card.wrapper'] > div > div > button[role='button'] span {
font-family: var(--rx-sys) !important;
font-size: 13px !important;
font-weight: 500 !important;
color: var(--rx-ink) !important;
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) article [data-testid='card.wrapper'] > div > div > button[role='button'] svg {
width: 14px !important;
height: 14px !important;
color: var(--rx-ink-2) !important;
}
html:not(#rx) [data-rx-noname]::before {
content: attr(data-rx-noname);
}
html:not(#rx) [data-rx-hc-name] [data-rx-follows] {
align-self: flex-start !important;
margin: 2px 0 0 !important;
}
html:not(#rx) [data-rx-hc-name] div:has(> div > [data-rx-follows]) {
flex-wrap: wrap !important;
}
html:not(#rx) [data-rx-hc-name] div:has(> div > [data-rx-follows]) > :first-child {
flex: none !important;
max-width: 100%;
}
html:not(#rx) [data-rx-hc-name] div:has(> [data-rx-follows]) {
flex: 0 0 100% !important;
align-items: flex-start !important;
}
html:not(#rx) [data-rx-hc-known] a > div > div:first-child {
flex: none !important;
width: auto !important;
min-width: 0 !important;
}
html:not(#rx) [data-rx-hc-known] a > div > div:not(:first-child) {
margin-inline-start: 8px !important;
}
html:not(#rx) [data-testid='editProfileButton'] span {
font-size: 13px !important;
font-weight: 500 !important;
}
html:not(#rx) #layers [aria-modal='true'] a[role='link'][style*='background-color: rgb(239, 243, 244)'] {
background-color: var(--rx-ink) !important;
border-color: var(--rx-ink) !important;
border-radius: 4px !important;
min-height: 30px !important;
height: 30px !important;
padding-inline: 14px !important;
}
html:not(#rx) #layers [aria-modal='true'] a[role='link'][style*='background-color: rgb(239, 243, 244)'] span {
color: var(--rx-bg) !important;
font-size: 13px !important;
font-weight: 500 !important;
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) #layers [data-testid='sheetDialog'] span[style*='font-size'],
html:not(#rx) #layers [data-testid='sheetDialog'] :is(h1, h2, [role='heading']) span,
html:not(#rx) #layers [data-testid='sheetDialog'] .r-1x35g6,
html:not(#rx) #layers [data-testid='sheetDialog'] .r-adyw6z {
font-family: var(--rx-sans) !important;
font-size: 17px !important;
line-height: 24px !important;
font-weight: 500 !important;
letter-spacing: -0.01em !important;
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) #layers [data-testid='sheetDialog'] span {
font-weight: 400;
}
html:not(#rx) #layers [data-testid='sheetDialog'] :is(button, [role='button'], a)[style*='background-color: rgb(239, 243, 244)'] {
background-color: var(--rx-ink) !important;
border-color: var(--rx-ink) !important;
border-radius: 4px !important;
min-height: 34px !important;
height: 34px !important;
}
html:not(#rx) #layers [data-testid='sheetDialog'] :is(button, [role='button'], a)[style*='background-color: rgb(239, 243, 244)'] span {
color: var(--rx-bg) !important;
font-size: 13px !important;
font-weight: 500 !important;
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) #layers [data-testid='sheetDialog'] :is(button, [role='button'])[style*='background-color: rgba(0, 0, 0, 0)']:not([data-testid='app-bar-close']) {
border-radius: 4px !important;
min-height: 34px !important;
border-color: var(--rx-line-2) !important;
}
html:not(#rx) #layers [data-testid='sheetDialog'] .r-yy2aun,
html:not(#rx) #layers [data-testid='sheetDialog'] .r-yy2aun span {
font-family: var(--rx-sans) !important;
font-size: 17px !important;
line-height: 24px !important;
font-weight: 500 !important;
letter-spacing: -0.01em !important;
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) #layers [aria-modal='true'] [role='radiogroup'] label [dir],
html:not(#rx) #layers [aria-modal='true'] [role='radiogroup'] label span {
font-weight: 400 !important;
}
html:not(#rx) #layers [aria-modal='true'] [role='group']:has([role='radiogroup']) {
background-color: var(--rx-elev, var(--rx-surface)) !important;
}
html:not(#rx) main article[data-rx-focal] .r-18kxxzh.r-1wron08.r-onrtq4 {
flex-basis: 36px !important;
width: 36px !important;
min-width: 36px !important;
}
html:not(#rx) main article[data-rx-focal] [data-testid='Tweet-User-Avatar'],
html:not(#rx) main article[data-rx-focal] [data-testid='Tweet-User-Avatar'] > div,
html:not(#rx) main article[data-rx-focal] [data-testid='Tweet-User-Avatar'] [data-testid^='UserAvatar-Container'] {
width: 36px !important;
height: 36px !important;
flex-basis: 36px !important;
}
html:not(#rx):not(#q) main article[data-rx-focal] .r-18kxxzh.r-1wron08.r-onrtq4 > .r-1bnu78o.r-m5arl1 {
transform: translateX(-2px);
}
html:not(#rx):not(#q) [data-testid='inline_reply_offscreen'] .DraftEditor-editorContainer::before {
inset-inline-start: -2px;
}
html:not(#rx):not(#q) #layers [aria-modal='true'] a[role='link'][href*='/lists/create'] {
border-radius: 4px !important;
min-height: 30px !important;
height: 30px !important;
padding-inline: 14px !important;
width: auto !important;
min-width: 0 !important;
}
html:not(#rx):not(#q) #layers [aria-modal='true'] a[role='link'][href*='/lists/create'] span {
font-size: 13px !important;
font-weight: 500 !important;
color: var(--rx-bg) !important;
}
html:not(#rx) #layers [aria-modal='true']:has([role='radiogroup']) [role='group'] > div:first-child,
html:not(#rx) #layers [aria-modal='true']:has([role='radiogroup']) [role='group'] > div:first-child > div {
background-color: transparent !important;
}
html:not(#rx) #layers [aria-modal='true'] div.r-1867qdf:has(> div > div > [dir] > span):has(button):not(:has(input, textarea)) {
display: none !important;
}
html:not(#rx) #layers [aria-modal='true'] div.r-g2wdr4.r-1xfd6ze:has(> button, > div > button, button):not(:has(input, textarea)) {
display: none !important;
}
html:not(#rx) [data-testid='typeaheadRecentSearchesItem'] > div,
html:not(#rx) [data-testid='typeaheadRecentSearchesItem'] > div > div {
min-height: 0 !important;
height: auto !important;
}
html:not(#rx) [data-testid='typeaheadRecentSearchesItem'] .r-18kxxzh.r-1wron08.r-onrtq4,
html:not(#rx) [data-testid='typeaheadRecentSearchesItem'] .r-18kxxzh.r-1wron08.r-onrtq4 > div {
width: 30px !important;
flex-basis: 30px !important;
height: 20px !important;
min-height: 0 !important;
margin-inline-end: 8px !important;
}
html:not(#rx) [data-testid='typeaheadRecentSearchesItem'] .r-1iusvr4.r-16y2uox {
min-height: 0 !important;
height: 20px !important;
}
html:not(#rx):not(#q) [data-testid='typeaheadRecentSearchesItem'] .r-18kxxzh.r-1wron08.r-onrtq4 {
margin-inline-end: 18px !important;
display: flex !important;
align-items: center !important;
justify-content: center !important;
}
html:not(#rx):not(#q) [data-testid='typeaheadRecentSearchesItem'] .r-18kxxzh.r-1wron08.r-onrtq4 > div {
display: flex !important;
align-items: center !important;
justify-content: center !important;
margin: 0 !important;
}
html:not(#rx) [data-testid='typeaheadRecentSearchesItem'] [data-testid='UserCell'],
html:not(#rx) [data-testid='typeaheadRecentSearchesItem'] [data-testid='UserCell']:hover,
html:not(#rx) [data-testid='typeaheadResult'] [data-testid='UserCell'],
html:not(#rx) [data-testid='typeaheadResult'] [data-testid='UserCell']:hover {
background: transparent !important;
}
html:not(#rx):not(#q):not(#z):not(#n) main article [data-testid='nestedQuotePreview'] {
border: 0 !important;
border-radius: 0 !important;
padding: 0 !important;
margin: 8px 0 0 !important;
background: transparent !important;
}
html:not(#rx):not(#q):not(#z):not(#n) main article [data-testid='nestedQuotePreview'] > div:empty {
flex: none !important;
width: 1px !important;
min-width: 0 !important;
padding: 0 !important;
margin: 2px 0 !important;
border: 0 !important;
border-radius: 0 !important;
background: var(--rx-line-2) !important;
}
html:not(#rx):not(#q):not(#z):not(#n) main article [data-testid='nestedQuotePreview'] > div:not(:empty) {
padding: 0 !important;
margin: 0 0 0 12px !important;
border: 0 !important;
}
html[data-theme='light']:not(#rx) body {
background-color: var(--rx-bg) !important;
}
html[data-theme='light'] .r-14lw9ot {
background-color: var(--rx-bg);
}
html[data-theme='light'] .r-j5o65s { border-bottom-color: var(--rx-line) }
html[data-theme='light'] .r-1dgieki { border-top-color: var(--rx-line) }
html[data-theme='light'] .r-113pe33 { border-left-color: var(--rx-line) }
html[data-theme='light'] .r-1lsmntn { border-right-color: var(--rx-line) }
html[data-theme='light'] .r-1ets6dv { border-color: var(--rx-line-2) }
html[data-theme='light'] .r-c554xy { border-top-color: var(--rx-line-2) }
html[data-theme='light'] .r-140t1nj { border-bottom-color: var(--rx-line-2) }
html[data-theme='light'] .r-14o2q70 { border-right-color: var(--rx-bg) }
html[data-theme='light'] .r-4he2d4 { border-left-color: var(--rx-bg) }
html[data-theme='light'] :is(.r-1sw30gj, .r-x572qd) { background-color: var(--rx-surface-2) }
html[data-theme='light'] .r-1bimlpy { background-color: var(--rx-line-2) }
html[data-theme='light'] .r-14j79pv { color: var(--rx-ink-2); }
html[data-theme='light'] .r-18jsvk2 { color: var(--rx-ink); }
html[data-theme='light'] .r-1xki9v7 { fill: var(--rx-ink-3); }
html[data-theme='light'] .r-1a6usv1 { fill: var(--rx-ink); }
html:not(#rx) article[data-rx-focal] > div > div > div > div > [data-rx-trbox] > [data-rx-trbody],
html:not(#rx) article[data-rx-focal] [data-rx-trbox]:not([data-rx-quote] *) > [data-rx-trbody] {
font-size: calc(var(--rx-read-size) + 2px);
line-height: calc(var(--rx-read-lh) + 3px);
}
html[data-rx-route='explore']:not(#rx) [data-testid='primaryColumn'] section [data-testid='cellInnerDiv'] {
animation: rx-settle 200ms var(--rx-ease) both;
}
@keyframes rx-settle {
from { opacity: 0; }
45% { opacity: 0; }
to { opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
html[data-rx-route='explore']:not(#rx) [data-testid='primaryColumn'] section [data-testid='cellInnerDiv'] {
animation-duration: 90ms;
}
}
html:not(#rx) [data-rx-ptitle] > div:not(:first-child) {
position: relative;
top: 3px;
}
html[data-theme='light']:not(#rx) [data-testid='primaryColumn'] [data-testid='cellInnerDiv'] > div.r-j5o65s.r-qklmqi {
border-bottom-color: transparent !important;
}
html:not(#rx) [data-testid='toast'] > div:empty {
display: none !important;
}
html:not(#rx) [data-testid='toast']:not(:has(> div:nth-child(2):not(:empty))) {
gap: 0 !important;
column-gap: 0 !important;
}
html:not(#rx) [data-rx-header] h2[role='heading'] {
overflow: visible !important;
flex-shrink: 0 !important;
min-height: 20px;
}
html:not(#rx) [data-rx-header] h2[role='heading'] > span {
line-height: 20px !important;
}
html:not(#rx) [data-testid='twitter-article-title'],
html:not(#rx) [data-testid='twitter-article-title'] * {
font-family: var(--rx-sans) !important;
font-size: 28px !important;
line-height: 35px !important;
font-weight: 620 !important;
letter-spacing: -0.018em !important;
color: var(--rx-ink) !important;
text-wrap: balance;
}
html:not(#rx) [data-testid='twitterArticleReadView'] [data-testid='tweetPhoto'] {
margin-top: 6px;
}
html:not(#rx) [data-testid='twitterArticleRichTextView'] :is(h1, h2, h3) {
font-family: var(--rx-sans) !important;
color: var(--rx-ink) !important;
font-weight: 620 !important;
letter-spacing: -0.012em !important;
}
html:not(#rx) [data-testid='twitterArticleRichTextView'] blockquote {
border-color: var(--rx-line-2) !important;
color: var(--rx-ink-2) !important;
}
html:not(#rx) main article [role='status'][aria-live='polite'] div {
align-items: center !important;
}
html:not(#rx) main article [role='status'][aria-live='polite'] svg {
flex: none;
align-self: center !important;
margin-block: 0 !important;
transform: translateY(-0.5px);
}
html:not(#rx) article .jetfuel-style-root a > .jf-element {
background: transparent !important;
border: 1px solid var(--rx-line-2) !important;
border-radius: 10px !important;
}
html:not(#rx) article .jetfuel-style-root p {
font-family: var(--rx-sans) !important;
filter: grayscale(1);
}
html:not(#rx) [data-testid='tweetButtonInline'] > [dir] span {
font-size: inherit;
}
html[data-rx-csheet]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] {
min-height: 292px !important;
height: auto !important;
max-height: calc(100vh - max(50px, 16vh) - 40px) !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] :is([data-testid^='tweetTextarea_'], .public-DraftEditorPlaceholder-inner, .public-DraftEditor-content, .public-DraftEditor-content span) {
font-size: 15px !important;
line-height: 22px !important;
letter-spacing: -0.003em;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] [data-testid$='RichTextInputContainer'] {
margin-inline-start: -8px !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] .public-DraftEditorPlaceholder-root {
margin-inline-start: 1px;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] button[aria-label$='can reply'] {
margin-inline-start: -18px !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] [data-testid='unsentButton'] {
padding-inline: 0 !important;
min-width: 0 !important;
background: transparent !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] [data-testid='unsentButton'] span {
font-size: 13px !important;
font-weight: 400 !important;
color: var(--rx-ink-2) !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] [data-testid='unsentButton']:hover span {
color: var(--rx-ink) !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] [data-testid='toolBar'] [role='tablist'] {
gap: 14px !important;
padding-inline: 0 !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] [data-testid='toolBar'] > nav {
margin-inline-start: -0.5px !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] [data-testid='toolBar'] [role='tablist'] > [role='presentation'] {
margin-inline: -9px !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] [data-testid='toolBar'] [role='tablist'] :is(button, [role='button']) {
border-color: transparent !important;
background-color: transparent !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] [data-testid='toolBar'] div:has(> [data-testid='addButton']) > div:first-child {
height: 14px !important;
align-self: center;
background-color: var(--rx-line-2) !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] [data-testid='addButton'] {
border-color: transparent !important;
background-color: transparent !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] [data-testid='addButton'] svg {
color: var(--rx-ink-3) !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] [data-testid='addButton']:hover svg {
color: var(--rx-ink) !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] [data-testid='tweetButton'][aria-disabled='true'] {
background-color: transparent !important;
opacity: 1 !important;
padding-inline: 0 !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] [data-testid='tweetButton'][aria-disabled='true'] :is([dir], span) {
color: var(--rx-ink-3) !important;
font-weight: 400 !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] div:has(> [data-testid='app-bar-back']) ~ div button:not([data-testid]) {
background-color: transparent !important;
border-color: transparent !important;
padding-inline: 0 !important;
min-width: 0 !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] div:has(> [data-testid='app-bar-back']) ~ div button:not([data-testid]) span {
font-size: 13px !important;
font-weight: 400 !important;
color: var(--rx-ink-2) !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] nav[role='navigation']:has(> div [role='tab']) {
border-bottom-color: transparent !important;
box-shadow: inset 0 -1px 0 var(--rx-line);
margin-inline: 16px;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] nav[role='navigation'] [role='tablist'] {
gap: 24px !important;
padding-inline: 0 !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] nav[role='navigation'] [role='tab'] div:empty {
display: none !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] :is(.r-1luksmd, div:has(> button > [data-testid='unsentTweet'])) {
height: auto !important;
min-height: 0 !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] nav[role='navigation'] [role='tab'] {
height: 40px !important;
min-height: 0 !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] nav[role='navigation'] [role='tab'] > div > div:last-child:not(:first-child) {
display: none !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] button:has(> [data-testid='unsentTweet']) {
border-bottom-color: transparent !important;
box-shadow: inset 0 -1px 0 var(--rx-line);
margin-inline: 16px;
padding-inline: 0 !important;
width: auto !important;
align-self: stretch;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] button:has(> [data-testid='unsentTweet']):hover {
background-color: transparent !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] [data-testid='unsentTweet'],
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] [data-testid='unsentTweet'] > div {
padding-inline: 0 !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] [data-testid='unsentTweet'] [data-testid='tweetText'] {
color: var(--rx-ink-2) !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] button:has(> [data-testid='unsentTweet']):hover [data-testid='tweetText'] {
color: var(--rx-ink) !important;
}
html:not(#rx) [data-rx-quote] [data-testid='tweetText'][data-rx-longq]::after {
content: ' … 展开';
color: var(--rx-ink-3);
}
html:not(#rx) [data-rx-loadbox] {
min-height: 66px;
flex-shrink: 0;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog']:not(:has(article)) {
animation-name: none !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog']:not(:has(article)) div:has(> [data-testid^='UserAvatar-Container']) {
display: none !important;
}
html:not(#rx) #layers [data-rx-cbar] {
position: relative;
}
html:not(#rx) #layers [data-rx-cbar]::after {
content: '';
position: absolute;
top: calc(50% - 12px);
left: calc(50% - 12px);
width: 24px;
height: 24px;
border-radius: 50%;
background: var(--rx-me) center / cover no-repeat;
pointer-events: none;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog']:not(:has(article)) [data-testid$='RichTextInputContainer'] {
margin-inline-start: -3px !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog']:not(:has(article)) :is([data-testid^='tweetTextarea_'], .public-DraftEditorPlaceholder-inner, .public-DraftEditor-content, .public-DraftEditor-content span) {
font-size: 15px !important;
line-height: 24px !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog']:not(:has(article)) .public-DraftEditor-content {
caret-color: var(--rx-accent);
min-height: 112px;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog']:not(:has(article)) button[aria-label$='can reply'] {
margin-inline-start: -49px !important;
padding-inline: 0 !important;
}
html:not(#rx) article[data-rx-focal] [role='group'] > [data-rx-tr] {
align-self: flex-end;
margin-inline: 0 !important;
line-height: 18px;
}
html[data-rx-compose]:not(#rx) #layers [role='group']:has(> [data-testid='confirmationSheetDialog']) {
align-items: flex-start !important;
padding-top: calc(max(50px, 16vh) + 44px);
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] button[aria-label$='can reply'],
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] button[aria-label$='can reply'] div {
background-color: transparent !important;
box-shadow: none !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] button[aria-label$='can reply']:is(:hover, :focus-visible) span {
color: var(--rx-ink) !important;
}
html:not(#rx) #layers [role='listbox'][id^='typeaheadDropdownWrapped'] {
background-color: var(--rx-elev, var(--rx-surface)) !important;
border: 1px solid var(--rx-line-2) !important;
border-radius: 8px !important;
box-shadow: 0 8px 24px rgb(0 0 0 / 0.28) !important;
max-height: 316px !important;
overflow-y: auto !important;
margin-top: 4px;
}
html:not(#rx) #layers [role='listbox'][id^='typeaheadDropdownWrapped']:not(:has([role='option'])) {
display: none !important;
}
html:not(#rx) #layers [id^='typeaheadDropdownWrapped'] [data-testid='typeaheadResult'] > [role='presentation'] {
background-color: transparent !important;
}
html:not(#rx) #layers [id^='typeaheadDropdownWrapped'] [data-testid='typeaheadResult']:is([id^='typeaheadFocus'], :hover) > [role='presentation'] {
background-color: var(--rx-hover) !important;
}
html:not(#rx) #layers [id^='typeaheadDropdownWrapped'] [data-testid='typeaheadResult'] :is(button, [role='button']) {
padding: 7px 12px !important;
min-height: 0 !important;
background-color: transparent !important;
}
html:not(#rx) #layers [id^='typeaheadDropdownWrapped'] [data-testid^='UserAvatar-Container'] {
width: 28px !important;
height: 28px !important;
}
html:not(#rx) #layers [id^='typeaheadDropdownWrapped'] div:has(> [data-testid^='UserAvatar-Container']) {
flex-basis: 28px !important;
width: 28px !important;
margin-inline-end: 10px !important;
justify-content: center;
}
html:not(#rx) #layers [id^='typeaheadDropdownWrapped'] [data-testid='typeaheadResult'] span {
font-size: 13.5px !important;
line-height: 18px !important;
}
html:not(#rx) #layers [id^='typeaheadDropdownWrapped'] [data-testid='TypeaheadUser'] svg:not([data-testid='icon-verified']) {
display: none !important;
}
html:not(#rx) #layers [id^='typeaheadDropdownWrapped'] [data-testid='TypeaheadUser'] :is(.r-1bwzh9t, [style*='color: rgb(113, 118, 123)']) span {
color: var(--rx-ink-3) !important;
}
html:not(#rx):not(#q) #layers [data-testid='HoverCard'] [role='radiogroup'] ~ *,
html:not(#rx):not(#q) #layers [data-testid='HoverCard'] [role='radiogroup'] ~ * :is(div, a, button) {
background-color: transparent !important;
box-shadow: none !important;
border-radius: 0 !important;
}
html:not(#rx):not(#q) #layers [data-testid='HoverCard'] [role='radiogroup'] ~ :is(a, button, [role='button'], [role='link']) {
min-height: 33px !important;
padding-inline: 0 !important;
padding-block: 0 !important;
}
html:not(#rx):not(#q) #layers [data-testid='HoverCard'] [role='radiogroup'] ~ * :is([dir], span),
html:not(#rx):not(#q) #layers [data-testid='HoverCard'] [role='radiogroup'] ~ [dir] {
font-family: var(--rx-sans) !important;
font-size: 14px !important;
line-height: 20px !important;
font-weight: 400 !important;
color: var(--rx-ink) !important;
text-transform: var(--rx-case, lowercase);
}
html:not(#rx):not(#q) #layers [data-testid='HoverCard'] [role='radiogroup'] ~ * svg {
width: 15px !important;
height: 15px !important;
color: var(--rx-ink-2) !important;
}
html:not(#rx):not(#q) #layers [data-testid='HoverCard'] [role='radiogroup'] ~ * div:has(> svg):first-child {
margin-inline-end: 11px !important;
min-width: 0 !important;
width: 15px !important;
}
html[data-rx-compose]:not(#rx) #layers [aria-modal='true'][role='dialog'] select {
padding-inline-end: 36px !important;
font-size: 14px !important;
}
html[data-rx-compose]:not(#rx) #layers [aria-modal='true'][role='dialog'] div:has(> select) {
min-width: 84px !important;
}
html[data-rx-compose]:not(#rx) #layers [aria-modal='true'][role='dialog'] label,
html[data-rx-compose]:not(#rx) #layers [aria-modal='true'][role='dialog'] label span {
text-transform: var(--rx-case, lowercase);
}
html[data-rx-compose]:not(#rx) #layers [aria-modal='true'][role='dialog']:has(select) [dir] {
text-transform: var(--rx-case, lowercase);
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog']:has([data-testid='attachments'] :is([role='group'], select)) .public-DraftEditor-content {
min-height: 48px;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] [data-testid='attachments'] [role='group'] {
border-radius: 10px !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] [data-testid='attachments'] button:is([aria-label='Edit media'], [aria-label='Remove media']) {
display: flex !important;
align-items: center !important;
justify-content: center !important;
min-height: 0 !important;
min-width: 0 !important;
height: 26px !important;
padding: 0 9px !important;
border: 0 !important;
border-radius: 6px !important;
background-color: rgb(0 0 0 / 0.62) !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] [data-testid='attachments'] button[aria-label='Remove media'] {
width: 26px !important;
padding: 0 !important;
top: 8px !important;
right: 8px !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] [data-testid='attachments'] div:has(> button[aria-label='Edit media']) {
top: 8px !important;
left: 8px !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] [data-testid='attachments'] button[aria-label='Edit media'] span {
height: auto !important;
overflow: visible !important;
font-size: 12.5px !important;
line-height: 16px !important;
font-weight: 400 !important;
color: #fff !important;
text-transform: var(--rx-case, lowercase);
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] [data-testid='attachments'] button[aria-label='Remove media'] svg {
width: 14px !important;
height: 14px !important;
color: #fff !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] [data-testid='attachments'] a[role='link'] span {
color: var(--rx-ink-3) !important;
text-transform: var(--rx-case, lowercase);
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] [data-testid='attachments'] a[role='link']:hover span {
color: var(--rx-ink) !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] [data-testid='attachments'] a[role='link'] svg {
width: 14px !important;
height: 14px !important;
margin-inline: 0 5px !important;
color: var(--rx-ink-3) !important;
}
html[data-rx-compose]:not(#rx):not(#q) #layers [aria-modal='true'][role='dialog'] [data-testid='attachments'] button:is([aria-label='Edit media'], [aria-label='Remove media']) > div {
display: flex !important;
align-items: center !important;
justify-content: center !important;
height: 100% !important;
}
html[data-rx-compose]:not(#rx) #layers [aria-modal='true'][role='dialog'] [role='status']:has(a[href^='/i/premium_sign_up']) {
display: none !important;
}
html[data-rx-compose]:not(#rx) #layers [aria-modal='true'][role='dialog'] [data-testid='attachments'] :is([dir], label span) {
text-transform: var(--rx-case, lowercase);
}
html[data-rx-compose]:not(#rx) #layers [aria-modal='true'][role='dialog'] [data-testid='attachments'] :is(input, textarea) {
text-transform: none;
}
html[data-rx-compose]:not(#rx) #layers [aria-modal='true'][role='dialog'] [data-testid='removePollButton'] {
background-color: transparent !important;
min-height: 36px !important;
}
html[data-rx-compose]:not(#rx) #layers [aria-modal='true'][role='dialog'] [data-testid='removePollButton'] span {
font-size: 13px !important;
font-weight: 400 !important;
color: var(--rx-ink-3) !important;
}
html[data-rx-compose]:not(#rx) #layers [aria-modal='true'][role='dialog'] [data-testid='removePollButton']:hover span {
color: var(--rx-ink) !important;
}
html[data-rx-route='explore']:not(#rx) [data-rx-header]:not(:has([role='tablist'])) {
min-height: 127px;
}
html:not(#rx):not(#q) article [data-testid='caret'],
html:not(#rx):not(#q) :is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) :is(button, a) > div,
html:not(#rx):not(#q) [data-rx-profile-top] :is(button, a)[aria-label],
html:not(#rx):not(#q) article[data-testid='notification'] [data-rx-nthumb] > div,
html:not(#rx):not(#q):not(#z) article [data-rx-quote] {
transition: none !important;
}
html:not(#rx):not(#q) article:hover [data-testid='caret'],
html:not(#rx):not(#q) article[data-testid='notification']:hover [data-rx-nthumb] > div {
transition: opacity var(--rx-fast) var(--rx-ease) !important;
}
html:not(#rx):not(#q) :is(article, [aria-modal='true']) [role='group']:not([aria-roledescription]) :is(button, a):hover > div {
transition: color var(--rx-fast) var(--rx-ease) !important;
}
html:not(#rx):not(#q) [data-rx-profile-top] :is(button, a)[aria-label]:hover {
transition: background-color var(--rx-fast) var(--rx-ease), border-color var(--rx-fast) var(--rx-ease) !important;
}
html:not(#rx):not(#q):not(#z) article [data-rx-quote]:hover {
transition: border-color var(--rx-fast) var(--rx-ease) !important;
}
html:not(#rx) [data-testid='primaryColumn'] .jetfuel-style-root,
html:not(#rx) [data-testid='primaryColumn'] .jetfuel-style-root :is(p, span, button, a, input, textarea) {
font-family: var(--rx-sys) !important;
}
html:not(#rx) .jetfuel-style-root p[data-rx-jf='title'] {
flex: 1 1 auto;
margin-inline: 6px auto !important;
font-size: 15.5px !important;
line-height: 20px !important;
font-weight: 600 !important;
letter-spacing: -0.012em;
text-align: start !important;
text-transform: var(--rx-case, lowercase);
color: var(--rx-ink) !important;
}
html:not(#rx) .jetfuel-style-root p[data-rx-jf='head'] {
font-size: 12px !important;
line-height: 16px !important;
font-weight: 400 !important;
text-transform: var(--rx-case, lowercase);
color: var(--rx-ink-3) !important;
}
html:not(#rx) .jetfuel-style-root p[data-rx-jf='text'] {
font-size: 14px !important;
line-height: 19px !important;
font-weight: 500 !important;
color: var(--rx-ink) !important;
}
html:not(#rx) .jetfuel-style-root p[data-rx-jf='sub'] {
font-size: 12.5px !important;
line-height: 18px !important;
font-weight: 400 !important;
color: var(--rx-ink-3) !important;
}
html:not(#rx) .jetfuel-style-root p[data-rx-jf='display'] {
font-size: 20px !important;
line-height: 26px !important;
font-weight: 600 !important;
letter-spacing: -0.015em;
color: var(--rx-ink) !important;
}
html:not(#rx) .jetfuel-style-root p[data-rx-jf='link'] {
font-size: 13px !important;
font-weight: 400 !important;
color: var(--rx-ink) !important;
text-decoration: underline;
text-decoration-color: var(--rx-ink-3);
text-underline-offset: 3px;
}
html:not(#rx) .jetfuel-style-root button:not(:has(img)) p[data-rx-jf='text'].jf-truncate-end,
html:not(#rx) .jetfuel-style-root button:not(:has(img)) p[data-rx-jf='sub'].jf-truncate-end {
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) .jetfuel-style-root svg {
color: var(--rx-ink-2);
}
html:not(#rx) .jetfuel-style-root .jf-nav svg {
width: 18px !important;
height: 18px !important;
color: var(--rx-ink-2);
}
html:not(#rx) .jetfuel-style-root button > svg,
html:not(#rx) .jetfuel-style-root button div > svg:first-child:not(:only-child) {
transform: scale(0.8);
}
html:not(#rx) .jetfuel-style-root [data-rx-jf='tag'] {
padding: 0 !important;
background-image: linear-gradient(var(--rx-bg), var(--rx-bg));
border-radius: 0 !important;
}
html:not(#rx) .jetfuel-style-root [data-rx-jf='tag'] p {
font-size: 12px !important;
font-weight: 400 !important;
color: var(--rx-ink-3) !important;
text-decoration: none;
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) .jetfuel-style-root [data-rx-jf^='chip'] {
padding: 5px 11px !important;
border: 1px solid var(--rx-line-2) !important;
border-radius: 6px !important;
background-image: linear-gradient(var(--rx-bg), var(--rx-bg));
}
html:not(#rx) .jetfuel-style-root [data-rx-jf^='chip'] p {
font-size: 13px !important;
line-height: 18px !important;
font-weight: 400 !important;
color: var(--rx-ink-2) !important;
text-decoration: none;
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) .jetfuel-style-root [data-rx-jf='chip on'] {
border-color: var(--rx-ink) !important;
}
html:not(#rx) .jetfuel-style-root [data-rx-jf='chip on'] p {
color: var(--rx-ink) !important;
font-weight: 500 !important;
}
html:not(#rx) .jetfuel-style-root [data-rx-jf^='chip'] svg {
width: 13px !important;
height: 13px !important;
color: var(--rx-ink-3) !important;
transform: none;
}
html:not(#rx) .jetfuel-style-root button[data-rx-jf^='tab'] p {
font-size: 13px !important;
line-height: 18px !important;
font-weight: 400 !important;
text-transform: var(--rx-case, lowercase);
color: var(--rx-ink-3) !important;
}
html:not(#rx) .jetfuel-style-root button[data-rx-jf='tab on'] p,
html:not(#rx) .jetfuel-style-root button[data-rx-jf^='tab']:hover p {
color: var(--rx-ink) !important;
}
html:not(#rx) .jetfuel-style-root [data-rx-jf='bar'] {
visibility: hidden !important;
}
html:not(#rx) .jetfuel-style-root [data-rx-jf='cta'] {
padding: 9px 16px !important;
border-radius: 6px !important;
background-image: linear-gradient(var(--rx-ink), var(--rx-ink));
}
html:not(#rx) .jetfuel-style-root [data-rx-jf='cta'] p {
font-size: 13.5px !important;
font-weight: 500 !important;
color: var(--rx-bg) !important;
text-decoration: none;
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) .jetfuel-style-root [data-rx-jf='card'] {
border-color: var(--rx-line) !important;
border-radius: 10px !important;
}
html:not(#rx) .jetfuel-style-root img {
border-radius: 8px !important;
}
html:not(#rx) .jetfuel-style-root div:has(> p[data-rx-jf='title']):not(:has(> .jf-nav)) {
flex: 1 1 auto !important;
margin-inline: 6px 0 !important;
text-align: start !important;
}
html:not(#rx) .jetfuel-style-root div:has(> .jf-nav):not(:has(> p)) {
flex: 0 0 auto !important;
width: auto !important;
}
html:not(#rx):not(#q) article [data-testid='caret'] > div,
html:not(#rx):not(#q) article [data-testid='caret'] svg,
html:not(#rx):not(#q) [role='group'] > [data-rx-tr] {
transition: none !important;
}
html:not(#rx):not(#q) [role='group'] > [data-rx-tr]:hover {
transition: color var(--rx-fast) var(--rx-ease) !important;
}
html[data-rx-an]:not(#rx) [data-testid='primaryColumn'] nav ~ div {
font-family: var(--rx-sys) !important;
--x-green-500: var(--rx-ink-3);
}
html[data-rx-an]:not(#rx) [data-testid='primaryColumn'] nav ~ div :is(button, input, h2, th, td, text, tspan) {
font-family: inherit !important;
}
html[data-rx-an]:not(#rx) [data-testid='primaryColumn'] nav ~ div .text-headline1 {
font-size: 15.5px !important;
line-height: 20px !important;
font-weight: 600 !important;
letter-spacing: -0.012em;
text-transform: var(--rx-case, lowercase);
}
html[data-rx-an]:not(#rx) [data-testid='primaryColumn'] nav ~ div h2 {
font-size: 13px !important;
line-height: 18px !important;
font-weight: 600 !important;
text-transform: var(--rx-case, lowercase);
}
html[data-rx-an]:not(#rx) [data-testid='primaryColumn'] nav ~ div :is(.font-medium, [data-slot='xds-select-value'], .x-button > span, button[aria-label]) {
text-transform: var(--rx-case, lowercase);
}
html[data-rx-an]:not(#rx) [data-testid='primaryColumn'] nav ~ div .bg-secondary .font-medium {
font-size: 12.5px !important;
font-weight: 400 !important;
color: var(--rx-ink-3) !important;
}
html[data-rx-an]:not(#rx) [data-testid='primaryColumn'] nav ~ div [class*='text-title'] {
font-size: 22px !important;
font-weight: 600 !important;
letter-spacing: -0.02em;
font-variant-numeric: tabular-nums;
}
html[data-rx-an]:not(#rx) [data-testid='primaryColumn'] nav ~ div .bg-secondary.border {
background: transparent !important;
border-color: var(--rx-line) !important;
border-radius: 8px !important;
}
html[data-rx-an]:not(#rx) [data-testid='primaryColumn'] nav ~ div :is(.rounded, .rounded-md):not(.bg-secondary) {
border-radius: 8px !important;
}
html[data-rx-an]:not(#rx) [data-testid='primaryColumn'] nav ~ div button {
border-radius: 6px !important;
box-shadow: none !important;
transition: none !important;
}
html[data-rx-an]:not(#rx) [data-testid='primaryColumn'] nav ~ div .sticky .select-none {
font-size: 12px !important;
font-weight: 400 !important;
text-transform: var(--rx-case, lowercase);
color: var(--rx-ink-3) !important;
}
html[data-rx-an]:not(#rx) main .recharts-wrapper [fill='#1d9bf0' i] {
fill: var(--rx-ink-2) !important;
}
html[data-rx-an]:not(#rx) main .recharts-wrapper [stroke='#1d9bf0' i] {
stroke: var(--rx-ink-2) !important;
}
html[data-rx-an]:not(#rx) main .recharts-wrapper [fill='#00ba7c' i] {
fill: var(--rx-ink-3) !important;
}
html[data-rx-an]:not(#rx) main .recharts-wrapper [stroke='#00ba7c' i] {
stroke: var(--rx-ink-3) !important;
}
html[data-rx-an]:not(#rx) main .recharts-cartesian-grid line,
html[data-rx-an]:not(#rx) main :is(.recharts-cartesian-axis-line, .recharts-cartesian-axis-tick-line) {
stroke: var(--rx-line) !important;
}
html[data-rx-an]:not(#rx) main .recharts-text {
font-size: 11px !important;
fill: var(--rx-ink-3) !important;
}
html[data-rx-wide]:not(#rx) main[role='main'] > div {
--rx-an-w: min(1000px, calc(50vw + 296px));
width: var(--rx-an-w) !important;
max-width: none !important;
margin-left: max(0px, calc(var(--rx-an-w) - var(--rx-column-width, 640px))) !important;
}
html[data-rx-wide]:not(#rx) [data-rx-colwrap],
html[data-rx-wide]:not(#rx) [data-testid='primaryColumn'] {
width: 100% !important;
max-width: none !important;
}
@media (max-width: 999px) {
html[data-rx-wide]:not(#rx) main[role='main'] > div {
width: 100% !important;
margin-left: 0 !important;
}
}
html[data-rx-an]:not(#rx) [data-testid='primaryColumn'] nav ~ div button[aria-haspopup='dialog'] {
height: 32px !important;
min-height: 0 !important;
padding: 0 10px !important;
}
html[data-rx-an]:not(#rx) [data-testid='primaryColumn'] nav ~ div .h-4.font-medium {
font-size: 12.5px !important;
font-weight: 400 !important;
color: var(--rx-ink-3) !important;
white-space: nowrap;
}
html[data-rx-an]:not(#rx) [data-testid='primaryColumn'] nav ~ div :is(.text-green-600, .text-red-600) {
font-size: 12px !important;
color: var(--rx-ink-3) !important;
}
html[data-rx-an]:not(#rx) [data-testid='primaryColumn'] nav ~ div .bg-brand.h-1.absolute {
height: 2px !important;
}
html[data-rx-an]:not(#rx) [data-testid='primaryColumn'] nav ~ div div.py-4.pl-4.font-medium {
font-size: 13px !important;
line-height: 18px !important;
font-weight: 600 !important;
text-transform: var(--rx-case, lowercase);
}
html[data-rx-an]:not(#rx) [data-testid='primaryColumn'] nav ~ div th {
height: 36px !important;
font-size: 12px !important;
font-weight: 400 !important;
text-transform: var(--rx-case, lowercase);
color: var(--rx-ink-3) !important;
}
html[data-rx-an]:not(#rx) [data-testid='primaryColumn'] nav ~ div td {
font-size: 13.5px !important;
font-variant-numeric: tabular-nums;
}
html[data-rx-an]:not(#rx) [data-testid='primaryColumn'] nav ~ div tr {
border-color: var(--rx-line) !important;
transition: none !important;
}
html[data-rx-an]:not(#rx) [data-testid='primaryColumn'] nav ~ div [role='progressbar'] {
height: 4px !important;
border-radius: 2px !important;
}
html[data-rx-an]:not(#rx) main .recharts-pie-sector .recharts-sector {
fill: var(--rx-ink) !important;
stroke: var(--rx-bg) !important;
stroke-width: 1px;
}
html[data-rx-an]:not(#rx) main .recharts-pie-sector:nth-child(2) .recharts-sector { fill-opacity: 0.55; }
html[data-rx-an]:not(#rx) main .recharts-pie-sector:nth-child(3) .recharts-sector { fill-opacity: 0.3; }
html[data-rx-an]:not(#rx) main .recharts-pie-sector:nth-child(n + 4) .recharts-sector { fill-opacity: 0.14; }
html[data-rx-an]:not(#rx) [data-testid='primaryColumn'] nav ~ div .space-y-4 > .flex > .w-1\\.5.rounded-full {
width: 3px !important;
border-radius: 0 !important;
background-color: var(--rx-ink) !important;
}
html[data-rx-an]:not(#rx) [data-testid='primaryColumn'] nav ~ div .space-y-4 > .flex:nth-child(2) > .w-1\\.5.rounded-full { opacity: 0.55; }
html[data-rx-an]:not(#rx) [data-testid='primaryColumn'] nav ~ div .space-y-4 > .flex:nth-child(3) > .w-1\\.5.rounded-full { opacity: 0.3; }
html[data-rx-an]:not(#rx) [data-testid='primaryColumn'] nav ~ div .space-y-4 > .flex:nth-child(n + 4) > .w-1\\.5.rounded-full { opacity: 0.14; }
html[data-rx-route='profile']:not(#rx) [data-testid='primaryColumn'] a[href^='/i/communities/'] > .css-146c3p1,
html[data-rx-route='profile']:not(#rx) [data-testid='primaryColumn'] a[href^='/i/communities/'] > .css-146c3p1 span {
font-size: 13px !important;
line-height: 18px !important;
font-weight: 400 !important;
color: var(--rx-ink-3) !important;
text-transform: var(--rx-case, lowercase);
}
html[data-rx-route='profile']:not(#rx) [data-testid='primaryColumn'] a[href^='/i/communities/'] > .r-1q9bdsx {
margin-top: 8px !important;
box-shadow: none !important;
border: 1px solid var(--rx-line) !important;
border-radius: 8px !important;
background: transparent !important;
}
html[data-rx-route='profile']:not(#rx) [data-testid='primaryColumn'] a[href^='/i/communities/'] > .r-1q9bdsx > .r-18u37iz {
align-items: center !important;
}
html[data-rx-route='profile']:not(#rx) [data-testid='primaryColumn'] a[href^='/i/communities/'] > .r-1q9bdsx > .r-18u37iz > .r-1xfd6ze {
flex: none !important;
width: 56px !important;
height: 56px !important;
margin: 12px 0 12px 12px !important;
border-radius: 6px !important;
}
html[data-rx-route='profile']:not(#rx) [data-testid='primaryColumn'] a[href^='/i/communities/'] > .r-1q9bdsx > .r-18u37iz > .r-13awgt0 {
padding: 10px 12px !important;
}
html[data-rx-route='profile']:not(#rx) [data-testid='primaryColumn'] a[href^='/i/communities/'] > .r-1q9bdsx > .r-18u37iz > .r-13awgt0 > .css-146c3p1 {
font-size: 15px !important;
line-height: 20px !important;
font-weight: 500 !important;
}
html[data-rx-route='profile']:not(#rx) [data-testid='primaryColumn'] a[href^='/i/communities/'] > .r-1q9bdsx > .r-18u37iz > .r-13awgt0 > .css-g5y9jx :is(div, span) {
font-size: 13px !important;
line-height: 18px !important;
color: var(--rx-ink-3) !important;
}
html[data-rx-route='profile']:not(#rx) [data-testid='primaryColumn'] a[href^='/i/communities/'] > .r-1q9bdsx > .r-18u37iz > .r-13awgt0 > .r-1awozwy span {
text-transform: var(--rx-case, lowercase);
}
html[data-rx-comm]:not(#rx) [data-testid='primaryColumn'] .r-u8s1d.r-ipm5af:is(.r-g2wdr4, .r-14lw9ot, .r-x572qd) {
background-color: transparent !important;
}
html[data-rx-comm]:not(#rx) [data-testid='primaryColumn'] .r-17s6mgv.r-136ojw6 .r-1yjpyg1,
html[data-rx-comm]:not(#rx) [data-testid='primaryColumn'] .r-17s6mgv.r-136ojw6 .r-1yjpyg1 span {
font-size: 20px !important;
line-height: 26px !important;
font-weight: 600 !important;
letter-spacing: -0.012em;
}
html[data-rx-comm]:not(#rx) [data-testid='primaryColumn'] .r-17s6mgv.r-136ojw6 button {
border-radius: 6px !important;
border-color: var(--rx-line-2) !important;
}
html[data-rx-comm]:not(#rx) [data-testid='primaryColumn'] .r-17s6mgv.r-136ojw6 button span {
font-size: 13px !important;
font-weight: 400 !important;
text-transform: var(--rx-case, lowercase);
}
html[data-rx-comm]:not(#rx) [data-testid='primaryColumn'] .r-17s6mgv.r-136ojw6 a[href$='/members'] span {
font-size: 13px !important;
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) #layers [data-testid='sheetDialog'] {
background-color: var(--rx-elev, var(--rx-surface)) !important;
border: 1px solid var(--rx-line-2) !important;
border-radius: 10px !important;
}
html[data-rx-comm]:not(#rx) [data-testid='primaryColumn'] h2[role='heading'] > div span {
font-size: 15.5px !important;
line-height: 20px !important;
font-weight: 600 !important;
text-transform: var(--rx-case, lowercase);
}
html[data-rx-comm]:not(#rx) [data-testid='primaryColumn'] li[role='listitem'] .r-b88u0q,
html[data-rx-comm]:not(#rx) [data-testid='primaryColumn'] li[role='listitem'] .r-b88u0q span {
font-weight: 500 !important;
}
html[data-rx-route='settings']:not(#rx) main[role='main'] section[role='region'] section[role='region'] {
flex: 1 1 auto !important;
width: 100% !important;
min-width: 0 !important;
max-width: none !important;
}
html[data-rx-route='settings']:not(#rx) button[data-testid='UserCell'] button:not([data-testid$='-follow']):not([data-testid$='-unfollow']) {
width: 30px !important;
min-width: 0 !important;
height: 30px !important;
min-height: 0 !important;
border-radius: 6px !important;
border-color: var(--rx-line-2) !important;
}
html:not(#rx) main[role='main'] .r-uho16t,
html:not(#rx) main[role='main'] .r-uho16t span {
font-size: 20px !important;
line-height: 26px !important;
font-weight: 600 !important;
letter-spacing: -0.012em !important;
}
html[data-rx-route='settings']:not(#rx) section[aria-label='Section details'] a[data-testid='pivot'] span {
text-transform: var(--rx-case, lowercase) !important;
}
html[data-rx-route='settings']:not(#rx) section[aria-label='Section details'] a[data-testid='pivot'] [data-testid='pivot-description'] span {
text-transform: none !important;
}
@media (min-width: 1000px) and (max-width: 1111px) {
html:not(#rx) main[role='main'] {
align-items: flex-start !important;
padding-left: 236px !important;
}
html[data-rx-route='chat']:not(#rx):not(#q) main[role='main'] > div,
html[data-rx-route='settings']:not(#rx):not(#q) main[role='main'] > div,
html[data-rx-wide]:not(#rx):not(#q) main[role='main'] > div {
width: calc(100vw - 252px) !important;
margin-left: 0 !important;
}
}
html:not(#rx) [data-testid='birdwatch-pivot'] {
border: 1px solid var(--rx-line) !important;
border-radius: 8px !important;
background: transparent !important;
}
html:not(#rx) [data-testid='birdwatch-pivot'] span {
font-size: 13.5px !important;
line-height: 19px !important;
font-weight: 400 !important;
color: var(--rx-ink-2) !important;
}
html:not(#rx) [data-testid='birdwatch-pivot'] a span {
color: var(--rx-ink) !important;
text-decoration: underline !important;
text-decoration-thickness: 1px !important;
text-underline-offset: 3px;
}
html:not(#rx) [data-testid='birdwatch-pivot'] [data-testid='icon-birdwatch-fill'] {
width: 14px !important;
height: 14px !important;
align-self: center;
color: var(--rx-ink-3) !important;
}
html:not(#rx) [data-testid='birdwatch-pivot'] [data-testid='icon-birdwatch-fill'] + div span,
html:not(#rx) [data-testid='birdwatch-pivot'] > .r-5kkj8d.r-1wtj0ep span {
font-size: 12.5px !important;
line-height: 18px !important;
color: var(--rx-ink-3) !important;
text-transform: var(--rx-case, lowercase);
}
html:not(#rx) [data-testid='birdwatch-pivot'] > .r-5kkj8d.r-1wtj0ep {
border-color: var(--rx-line) !important;
}
html:not(#rx) [data-testid='birdwatch-pivot'] > .r-5kkj8d.r-1wtj0ep [role='link'] {
height: 26px !important;
min-height: 0 !important;
padding-inline: 10px !important;
border-radius: 6px !important;
border-color: var(--rx-line-2) !important;
}
html:not(#rx) [data-testid='birdwatch-pivot'] > .r-5kkj8d.r-1wtj0ep [role='link'] span {
font-weight: 500 !important;
color: var(--rx-ink) !important;
}
html:not(#rx) article div[role='link'] [data-testid='birdwatch-pivot'] {
border-width: 1px 0 0 !important;
border-radius: 0 !important;
}
html:not(#rx) [data-testid='birdwatch-pivot'] > .r-5kkj8d.r-1wtj0ep {
margin-top: 6px !important;
}
html[data-rx-links='card']:not(#rx) article [data-testid='card.wrapper']:not([data-rx-videocard]) [data-testid='card.layoutSmall.detail'],
html[data-rx-links='card']:not(#rx) article [data-testid='card.layoutLarge.media'] a[data-rx-textcard] {
position: relative;
padding: 13px 16px 14px !important;
border: 1px solid var(--rx-line-2) !important;
border-radius: 10px !important;
gap: 0 !important;
row-gap: 0 !important;
transition: border-color var(--rx-fast) var(--rx-ease);
}
html[data-rx-links='card']:not(#rx) article [data-testid='card.wrapper']:not([data-rx-videocard]):hover [data-testid='card.layoutSmall.detail'],
html[data-rx-links='card']:not(#rx) article [data-testid='card.layoutLarge.media'] a[data-rx-textcard]:hover {
border-color: var(--rx-ink-3) !important;
}
html[data-rx-links='card']:not(#rx) article [data-testid='card.wrapper']:not([data-rx-videocard]) [data-rx-cardsrc] {
order: 0 !important;
display: flex !important;
justify-content: space-between;
margin-bottom: 6px !important;
}
html[data-rx-links='card']:not(#rx) article [data-testid='card.wrapper']:not([data-rx-videocard]) [data-rx-cardsrc],
html[data-rx-links='card']:not(#rx) article [data-testid='card.wrapper']:not([data-rx-videocard]) [data-rx-cardsrc] [dir],
html[data-rx-links='card']:not(#rx) article [data-testid='card.layoutLarge.media'] a[data-rx-textcard]::before {
font-family: var(--rx-mono) !important;
font-size: 11px !important;
line-height: 16px !important;
letter-spacing: 0.04em;
color: var(--rx-ink-3) !important;
}
html[data-rx-links='card']:not(#rx) article [data-testid='card.wrapper']:not([data-rx-videocard]) [data-rx-cardsrc]::after {
content: '↗';
font: 400 12px/16px var(--rx-sys);
letter-spacing: 0;
}
html[data-rx-links='card']:not(#rx) article [data-testid='card.wrapper']:not([data-rx-videocard]) [data-rx-cardtitle],
html[data-rx-links='card']:not(#rx) article [data-testid='card.wrapper']:not([data-rx-videocard]) [data-rx-cardtitle] [dir] {
-webkit-line-clamp: 1 !important;
}
html[data-rx-links='card']:not(#rx) article [data-testid='card.wrapper']:not([data-rx-videocard]) [data-rx-cardtext] {
display: -webkit-box !important;
margin-top: 2px !important;
}
html[data-rx-links='card']:not(#rx) article [data-testid='card.wrapper']:not([data-rx-videocard]) [data-rx-cardtext],
html[data-rx-links='card']:not(#rx) article [data-testid='card.wrapper']:not([data-rx-videocard]) [data-rx-cardtext] [dir] {
font-size: 13px !important;
line-height: 19px !important;
color: var(--rx-ink-3) !important;
-webkit-line-clamp: 1 !important;
}
html[data-rx-links='card']:not(#rx) article [data-testid='card.layoutLarge.media'] a[data-rx-textcard]::before {
content: attr(data-rx-domain);
grid-row: 1;
margin-bottom: 6px;
}
html[data-rx-links='card']:not(#rx) article [data-testid='card.layoutLarge.media'] a[data-rx-textcard]::after {
-webkit-line-clamp: 1;
}
html[data-rx-links='card']:not(#rx) article [data-testid='card.layoutLarge.media'] a[data-rx-textcard] > [data-rx-carddesc] {
display: block !important;
grid-row: 3;
height: auto !important;
margin: 0 !important;
padding: 0 !important;
border-radius: 0 !important;
position: static !important;
overflow: visible !important;
background: none !important;
}
html[data-rx-links='card']:not(#rx) article [data-testid='card.layoutLarge.media'] a[data-rx-textcard] > [data-rx-carddesc] > * {
display: none !important;
}
html[data-rx-links='card']:not(#rx) article [data-testid='card.layoutLarge.media'] a[data-rx-textcard] > [data-rx-carddesc]:not([data-rx-carddesc=''])::before {
content: attr(data-rx-carddesc);
display: block;
margin-top: 2px;
white-space: nowrap;
overflow: hidden;
text-overflow: ellipsis;
font: 400 13px/19px var(--rx-sys);
color: var(--rx-ink-3);
}
html[data-rx-links='card']:not(#rx) article [data-testid='card.layoutLarge.media'] a[data-rx-textcard] > [data-rx-carddesc]::after {
content: '↗';
position: absolute;
top: 13px;
inset-inline-end: 16px;
font: 400 12px/16px var(--rx-sys);
color: var(--rx-ink-3);
}`;

  // inline-css:entrypoints/x.content/next.css
  var next_default = "html[data-rx-app='next']:not([data-rx-route='chat']) main ~ aside,\nhtml[data-rx-app='next'] main > aside.fixed {\ndisplay: none !important;\n}\nhtml[data-rx-app='next']:not([data-rx-route='chat']) [data-rx-wrap] {\nwidth: 100% !important;\ngrid-template-columns: minmax(0, 1fr) !important;\n}\nhtml[data-rx-app='next']:not([data-rx-route='chat']) main {\nmax-width: min(var(--rx-column-width, 640px), 100%) !important;\nborder-inline: 0 !important;\npadding-bottom: 30vh;\n}\nhtml[data-rx-app='next'] main [role='tablist'] {\njustify-content: flex-start !important;\ngap: 24px;\npadding-inline: var(--rx-row-px);\n}\nhtml[data-rx-app='next'] main [role='tablist'] > [role='tab'] {\nflex: none !important;\npadding-block: 15px !important;\npadding-inline: 0 !important;\nfont-family: var(--rx-sys) !important;\nfont-size: var(--rx-meta) !important;\ntext-transform: var(--rx-case, lowercase);\ncolor: var(--rx-ink-3) !important;\ntransition: color var(--rx-fast) var(--rx-ease);\n}\nhtml[data-rx-app='next'] main [role='tablist'] > [role='tab'] * {\nfont-weight: 400 !important;\n}\nhtml[data-rx-app='next'] main [role='tablist'] > [role='tab'],\nhtml[data-rx-app='next'] main [role='tablist'] > [role='tab'] * {\nbackground-color: transparent !important;\n}\nhtml[data-rx-app='next'] main [role='tablist'] > [role='tab']:hover,\nhtml[data-rx-app='next'] main [role='tablist'] > [role='tab'][aria-selected='true'] {\ncolor: var(--rx-ink) !important;\n}\nhtml[data-rx-app='next'] main [role='tablist'] > [role='tab'][aria-selected='true'] * {\nfont-weight: 500 !important;\n}\nhtml[data-rx-app='next'] main [role='tablist'] > [role='presentation'] {\nheight: 1px !important;\nborder-radius: 0 !important;\nbackground: var(--rx-ink) !important;\n}\nhtml[data-rx-app='next'] :is(button, a)[data-slot='xds-button']:not([aria-label]),\nhtml[data-rx-app='next'] a.x-button:not([aria-label]) {\nborder-radius: 4px !important;\nfont-weight: 500;\nletter-spacing: -0.003em;\n}\nhtml[data-rx-app='next'] [data-navigation-stop].border-b {\nborder-bottom-color: transparent !important;\nposition: relative;\n}\nhtml[data-rx-app='next'] [data-navigation-stop].border-b::after {\ncontent: '';\nposition: absolute;\nleft: calc(var(--rx-row-px) + 40px);\nright: var(--rx-row-px);\nbottom: 0;\nheight: 1px;\nbackground: var(--rx-line);\npointer-events: none;\n}\nhtml[data-rx-app='next'][data-rx-avatars='off'] [data-navigation-stop].border-b::after {\nleft: var(--rx-row-px);\n}\nhtml[data-rx-app='next'] article[data-rx-pinned] > .text-subtext2.text-secondary:first-child span:last-child::before {\ncontent: '';\ndisplay: inline-block;\nwidth: 5px;\nheight: 5px;\nborder-radius: 50%;\nbackground: var(--rx-accent);\nmargin-inline-end: 7px;\nvertical-align: 2px;\n}\nhtml[data-rx-app='next'] article[data-rx-pinned] > .text-subtext2.text-secondary:first-child {\ntext-transform: var(--rx-case, lowercase);\ncolor: var(--rx-ink-2) !important;\n}\nhtml[data-rx-app='next'] [role='group']:has(> [data-engagement-action]) {\nwidth: 100% !important;\n}\nhtml[data-rx-app='next'] [role='group']:has(> [data-engagement-action]) > .flex.shrink-0 {\nmargin-inline-start: auto !important;\n}\nhtml[data-rx-app='next'][data-rx-route='home'][data-rx-hometabs='hide'] main div:has(> [role='tablist'] [data-pinned-timeline]) {\ndisplay: none !important;\n}\nhtml[data-rx-app='next'][data-rx-route='status'] main .sticky h2.text-headline2 {\nfont-size: 14px !important;\nfont-weight: 500 !important;\nletter-spacing: 0;\ncolor: var(--rx-ink-2) !important;\ntext-transform: var(--rx-case, lowercase);\n}\nhtml[data-rx-app='next'] main .sticky :has(> button[aria-label='Back']) + div {\nalign-items: flex-start !important;\ntext-align: start !important;\n}\nhtml[data-rx-app='next'] main [role='tablist'] > [role='presentation'] {\ndisplay: none !important;\n}\nhtml[data-rx-app='next'][data-rx-route='home'][data-rx-hometabs='hide'] main {\npadding-top: 40px !important;\n}\nmain [class*='bg-primary/80'] {\nbackground: var(--rx-glass) !important;\nbackdrop-filter: var(--rx-glass-filter);\n-webkit-backdrop-filter: var(--rx-glass-filter);\n}\nmain .sticky :is(h2.text-headline2, .text-headline2.font-extrabold) {\nfont-family: var(--rx-sans) !important;\nfont-weight: 600 !important;\nfont-size: 18px !important;\nline-height: 24px !important;\nletter-spacing: -0.018em;\n}\nhtml[data-rx-app='next'] :is(\nbutton:has(svg[data-icon^='icon-logo-grok']),\na:has(svg[data-icon^='icon-logo-grok']),\nli:has([data-who-to-follow]),\nli:has([data-ad-disclosure]),\nbutton:has(svg:is([data-icon^='icon-xmoney'], [data-icon^='icon-payments'], [data-icon^='icon-money'])),\ndiv.fixed.bottom-0:has(> button.shadow-popup)\n) {\ndisplay: none !important;\n}\narticle .w-10.shrink-0:has([data-post-avatar]) {\nwidth: 32px !important;\n}\narticle [data-post-avatar] .x-avatar {\nwidth: 32px !important;\nheight: 32px !important;\n}\narticle [data-post-avatar] img {\ntransition: filter var(--rx-slow) var(--rx-ease);\n}\nhtml[data-rx-avatars='mono'] article [data-post-avatar] img {\nfilter: grayscale(1) contrast(1.04);\n}\nhtml[data-rx-avatars='mono'] article:hover [data-post-avatar] img {\nfilter: none;\n}\nhtml[data-rx-avatars='off'] article .w-10.shrink-0:has([data-post-avatar]) {\ndisplay: none !important;\n}\narticle :is(.x-middot-group, [id^='base-ui']) .font-bold.text-primary {\nfont-weight: 560 !important;\nletter-spacing: -0.006em;\n}\narticle .x-middot-group,\narticle .x-middot-group :is(div, span) {\nalign-items: baseline !important;\n}\narticle .x-middot-group :is(.text-secondary, a[href*='/status/']) {\nline-height: 20px !important;\n}\narticle .x-middot-group > :not(:first-child)::before {\ncolor: var(--rx-ink-3);\npadding-inline: 6px;\n}\narticle .x-middot-group,\narticle .x-middot-group .text-secondary,\narticle .x-middot-group a[href*='/status/'] {\ncolor: var(--rx-ink-3) !important;\n}\narticle[data-rx-op] .x-middot-group > :first-child::after {\ncontent: '楼主';\nalign-self: center;\nmargin-inline-start: 7px;\npadding: 2px 5px 1px;\nborder-radius: 3px;\nbackground: var(--rx-ink);\ncolor: var(--rx-bg);\nfont: 600 9.5px/12px var(--rx-sys);\nletter-spacing: 0.08em;\ntext-transform: uppercase;\n}\narticle > .text-subtext2.text-secondary:first-child {\nfont-family: var(--rx-sys) !important;\nfont-size: var(--rx-meta) !important;\nfont-weight: 400 !important;\ncolor: var(--rx-ink-3) !important;\nmargin-bottom: 3px;\n}\narticle > .text-subtext2.text-secondary:first-child svg {\ndisplay: none;\n}\narticle > .text-subtext2.text-secondary:first-child > span:first-child {\nwidth: 32px !important;\n}\nhtml[data-rx-avatars='off'] article > .text-subtext2.text-secondary:first-child > span:first-child {\ndisplay: none;\n}\narticle [dir='auto'].whitespace-pre-wrap {\nfont-family: var(--rx-read);\nfont-size: var(--rx-read-size) !important;\nline-height: var(--rx-read-lh) !important;\nletter-spacing: var(--rx-read-track);\ncolor: var(--rx-ink);\nmargin-top: 2px;\n}\narticle :is(.rounded-md, .rounded-lg, .rounded-xl, .rounded-2xl) {\nborder-radius: 10px !important;\n}\narticle button[aria-label='More'][data-slot='xds-menu-trigger'] {\nopacity: 0;\ntransition: opacity var(--rx-fast) var(--rx-ease);\n}\narticle:hover button[aria-label='More'][data-slot='xds-menu-trigger'],\narticle button[aria-label='More'][data-slot='xds-menu-trigger']:focus-visible,\narticle button[aria-label='More'][data-slot='xds-menu-trigger'][aria-expanded='true'] {\nopacity: 1;\n}\n[role='group']:has(> [data-engagement-action]) {\njustify-content: flex-start !important;\ngap: 22px;\nwidth: auto !important;\nmargin: 12px 0 0 !important;\nheight: auto !important;\nmin-height: 0 !important;\n}\n[role='group']:has(> [data-engagement-action]) > *,\n[role='group']:has(> [data-engagement-action]) > * > * {\nflex: none !important;\nmin-width: 0;\n}\n[role='group']:has(> [data-engagement-action]) > .flex.shrink-0 {\ngap: 22px;\n}\n[data-engagement-action='reply'] { --rx-label: '回复'; }\n[data-engagement-action='retweet'] { --rx-label: '转帖'; }\n[data-engagement-action='retweet'] [aria-pressed='true'] { --rx-label: '转帖'; }\n[data-engagement-action='like'] { --rx-label: '喜欢'; }\n[data-engagement-action='like'] [aria-pressed='true'] { --rx-label: '喜欢'; }\n[data-engagement-action='bookmark'] { --rx-label: '书签'; }\n[data-engagement-action='bookmark'] [aria-pressed='true'] { --rx-label: '书签'; }\n[data-engagement-action='share'] { --rx-label: '分享'; }\nhtml[data-rx-keep] [data-engagement-action='bookmark'] { --rx-label: '收藏'; }\nhtml[data-rx-keep] [data-engagement-action='bookmark'] [aria-pressed='true'] { --rx-label: '收藏'; }\n.x-engagement-button {\ncolor: var(--rx-ink-3) !important;\nborder-radius: 3px;\ntransition: color var(--rx-fast) var(--rx-ease);\n}\narticle:hover .x-engagement-button {\ncolor: var(--rx-ink-2) !important;\n}\narticle .x-engagement-button:hover,\narticle .x-engagement-button[aria-pressed='true'],\narticle .x-engagement-button[aria-expanded='true'] {\ncolor: var(--rx-ink) !important;\n}\n.x-engagement-pill {\nposition: relative;\noverflow: visible;\nheight: auto !important;\npadding: 0 !important;\nfont-family: var(--rx-sys);\nfont-size: var(--rx-meta);\nline-height: 18px;\nletter-spacing: 0;\nisolation: auto;\n}\n.x-engagement-pill > svg {\ndisplay: none !important;\n}\n.x-engagement-pill::before {\ncontent: var(--rx-label) !important;\nposition: static !important;\ninset: auto !important;\nopacity: 1 !important;\nscale: none !important;\nbackground: none !important;\nz-index: auto !important;\nborder-radius: 0 !important;\ntransition: none !important;\n}\n[aria-pressed='true'] > .x-engagement-pill::after,\n[aria-pressed='true'] .x-engagement-pill::after {\ncontent: '';\nposition: absolute;\ninset-inline-start: -10px;\ntop: 50%;\ntransform: translateY(-50%);\nwidth: 5px;\nheight: 5px;\nmargin: 0;\nborder-radius: 50%;\nbackground: var(--rx-accent);\npointer-events: none;\n}\n[data-engagement-action='retweet'] [aria-pressed='true'] .x-engagement-pill::after,\nhtml:not([data-rx-keep]) [data-engagement-action='bookmark'] [aria-pressed='true'] .x-engagement-pill::after {\nbackground: var(--rx-ink);\n}\n.x-engagement-pill .tabular-nums {\npadding-inline-start: 5px !important;\nfont-size: inherit !important;\ncolor: inherit !important;\n}\n.x-engagement-pill > span {\ntransition: max-width var(--rx-slow) var(--rx-ease), opacity var(--rx-slow) var(--rx-ease);\nmax-width: 8ch;\n}\nhtml[data-rx-counts='off'] article:not([data-rx-focal]) .x-engagement-pill > span {\ndisplay: none !important;\n}\nhtml[data-rx-counts='hover'] article:not([data-rx-focal]) .x-engagement-pill > span {\nmax-width: 0;\nopacity: 0 !important;\n}\nhtml[data-rx-counts='hover'] article:not([data-rx-focal]):hover .x-engagement-pill > span {\nmax-width: 8ch;\nopacity: 1 !important;\n}\n[data-rx-focal] [dir='auto'].whitespace-pre-wrap {\nfont-family: var(--rx-read);\nfont-size: 17px !important;\nline-height: 26px !important;\nletter-spacing: -0.008em;\nmargin-top: 8px;\n}\nhtml[data-rx-face='mono'] [data-rx-focal] [dir='auto'].whitespace-pre-wrap {\nfont-family: var(--rx-mono);\nfont-size: 18px !important;\nline-height: 29px !important;\n}\n[data-rx-focal] .font-bold.text-primary {\nfont-weight: 560 !important;\n}\n[data-rx-focal] .text-secondary:has(a[href*='/status/']) {\ncolor: var(--rx-ink-3) !important;\nmargin-top: 4px;\n}\n[data-rx-focal] .text-secondary:has(a[href*='/status/']) * {\nfont-size: inherit !important;\n}\n[data-rx-focal] [role='group']:has(> [data-engagement-action]) {\nmargin-top: 4px !important;\npadding: 14px 0 2px;\nborder-top: 1px solid var(--rx-line);\n}\n[data-rx-focal] .x-engagement-pill {\nflex-direction: row-reverse;\nfont-size: 12px;\n}\n[data-rx-focal] .x-engagement-button {\ncolor: var(--rx-ink-2) !important;\n}\n[data-rx-focal] .x-engagement-pill .tabular-nums {\npadding-inline: 0 6px !important;\ncolor: var(--rx-ink) !important;\n}\n[data-rx-focal] [data-engagement-action='reply'] { --rx-label: '回复'; }\n[data-rx-focal] [data-engagement-action='retweet'] { --rx-label: '转帖'; }\n[data-rx-focal] [data-engagement-action='like'] { --rx-label: '喜欢'; }\n[data-rx-focal] [data-engagement-action='bookmark'] { --rx-label: '书签'; }\nhtml[data-rx-keep] [data-rx-focal] [data-engagement-action='bookmark'] { --rx-label: '收藏'; }\nmain h1.text-headline1 {\nfont-family: var(--rx-sans) !important;\nfont-weight: 650 !important;\nfont-size: 30px !important;\nline-height: 36px !important;\nletter-spacing: -0.03em;\n}\nmain div:has(> span > h1.text-headline1) {\nmargin-top: 6px;\ngap: 4px;\n}\nmain div:has(> div > svg[data-icon='icon-calendar']) {\ncolumn-gap: 0 !important;\ncolor: var(--rx-ink-2);\n}\nmain div:has(> div > svg[data-icon='icon-calendar']) svg {\ndisplay: none !important;\n}\nmain div:has(> div > svg[data-icon='icon-calendar']) * {\nfont-size: inherit !important;\n}\nmain div:has(> div > svg[data-icon='icon-calendar']) > :not(:first-child)::before {\ncontent: '·';\npadding-inline: 9px;\ncolor: var(--rx-ink-3);\n}\nmain [class*='[--profile-avatar-size:'] {\n--profile-avatar-size: 104px !important;\npadding-inline: var(--rx-row-px) !important;\n}\nmain [class*='[--profile-avatar-size:'] .x-avatar {\nborder-width: 3px !important;\n}\nmain [class*='[--profile-avatar-size:'] :is(button, a)[aria-label]:not([aria-label^='Opens']):not([aria-label^='Verified']):has(svg) {\nwidth: 32px !important;\nheight: 32px !important;\nmin-width: 32px !important;\nborder-radius: 4px !important;\nborder-color: var(--rx-line-2) !important;\n}\nmain [class*='[--profile-avatar-size:'] :is(button, a)[aria-label]:not([aria-label^='Opens']):not([aria-label^='Verified']):has(svg) svg {\nwidth: 15px !important;\nheight: 15px !important;\n}\nmain [class*='[--profile-avatar-size:'] [data-slot='xds-button']:not([aria-label]) {\nheight: 32px !important;\npadding-inline: 16px !important;\nfont-size: 13px !important;\n}\n[data-rx-pill],\n[data-rx-pill] * {\nfont-family: var(--rx-sys) !important;\nfont-size: var(--rx-meta) !important;\nfont-weight: 400 !important;\ncolor: var(--rx-ink-2) !important;\ntext-transform: var(--rx-case, lowercase);\n}\n[data-rx-pill]:hover,\n[data-rx-pill]:hover * {\ncolor: var(--rx-ink) !important;\n}\nhtml[data-rx-route='profile'] main .flex.gap-2.px-4:has([data-slot='xds-button']) {\njustify-content: flex-start;\ngap: 8px;\npadding-inline: var(--rx-row-px) !important;\nmargin-top: 2px;\n}\nhtml[data-rx-route='profile'] main .flex.gap-2.px-4:has([data-slot='xds-button']) > .min-w-0.flex-1 {\nflex: none !important;\n}\nhtml[data-rx-route='profile'] main .flex.gap-2.px-4 [data-slot='xds-button'] {\nheight: 32px !important;\npadding-inline: 16px !important;\nfont-size: 13px !important;\n}\nhtml[data-rx-route='notifications'] main section .x-avatar {\nwidth: 26px !important;\nheight: 26px !important;\n}\nhtml[data-rx-route='notifications'][data-rx-avatars='mono'] main section .x-avatar img {\nfilter: grayscale(1) contrast(1.04);\n}\nhtml[data-rx-route='notifications'] main section svg[data-icon] {\ntransform: scale(0.8);\n}\n[aria-pressed='true'] .x-engagement-pill::after {\nanimation: rx-pop 0.34s var(--rx-ease);\n}\n.x-engagement-pill .tabular-nums {\npadding-inline-start: 4px !important;\n}\n[data-rx-focal] .x-engagement-pill .tabular-nums {\npadding-inline: 0 5px !important;\n}\nhtml[data-rx-app='next'] article[data-rx-pinned] > .text-subtext2.text-secondary:first-child {\ndisplay: none !important;\n}\n[data-rx-focal] a[href*='/status/'] > .font-bold.text-primary {\nfont-family: var(--rx-sys) !important;\nfont-size: var(--rx-meta) !important;\nfont-weight: 500 !important;\n}\n[data-rx-focal] a[href*='/status/'] > .font-normal.text-secondary {\nfont-family: var(--rx-sys) !important;\nfont-size: var(--rx-meta) !important;\ntext-transform: var(--rx-case, lowercase);\ncolor: var(--rx-ink-3) !important;\n}\nmain [class*='bg-primary/80'] {\nbackground: var(--rx-bg) !important;\nbackdrop-filter: none !important;\n-webkit-backdrop-filter: none !important;\n}\nhtml[data-rx-badges='ink'] svg[aria-label='Verified account'].shrink-0 {\nfilter: grayscale(1) brightness(1.35);\n}\nhtml[data-rx-badges='ink'][data-theme='light'] svg[aria-label='Verified account'].shrink-0 {\nfilter: grayscale(1) brightness(0.45);\n}\nmain .x-button > span,\nmain .text-subtext1.text-secondary,\nmain div.flex.items-center.gap-1:has(> svg[data-icon]) {\ntext-transform: var(--rx-case, lowercase);\n}\nmain .x-button {\nborder-radius: 6px !important;\n}\narticle [data-navigation-stop]:has(> article) {\npadding: 10px 12px 11px !important;\nborder: 1px solid var(--rx-line) !important;\nborder-radius: 8px !important;\nbackground: transparent !important;\n}\narticle [data-navigation-stop]:has(> article):hover {\nborder-color: var(--rx-line-2) !important;\n}\narticle article > div.p-3 {\npadding: 0 !important;\n}\narticle article .x-link:has(img) {\nwidth: 16px !important;\nheight: 16px !important;\n}\narticle article .x-link:has(img) img,\narticle article .x-link:has(img) > * {\nwidth: 16px !important;\nheight: 16px !important;\n}\narticle article .text-body.text-primary {\nfont-size: 14px !important;\nline-height: 21px !important;\n}\narticle article > div.mx-auto.overflow-hidden {\nmargin-top: 8px !important;\nmax-height: 200px;\nborder-radius: 6px !important;\n}\narticle[data-rx-op] article .x-middot-group > :first-child::after {\ncontent: none !important;\n}\narticle article .x-middot-group,\narticle article .x-middot-group > div {\nalign-items: baseline !important;\n}\narticle article .x-middot-group :is(a, span, div) {\nline-height: 20px !important;\n}\narticle article .x-middot-group svg {\nalign-self: center;\n}\narticle article .x-middot-group :is(a, span, div) {\nfont-size: 13px !important;\n}\narticle article .x-middot-group > div:first-child :is(a, span, div):not(.text-secondary):not(.text-secondary *) {\nfont-weight: 470 !important;\n}\narticle article .x-middot-group svg[aria-label='Verified account'] {\nwidth: 12px !important;\nheight: 12px !important;\nalign-self: center;\ntransform: translateY(0.5px);\n}\narticle article .flex-col.gap-1 > .flex.items-center.gap-1:first-child :is(a, span, div) {\nfont-size: 13px !important;\nline-height: 20px !important;\n}\narticle article .flex-col.gap-1 > .flex.items-center.gap-1:first-child :is(a, span, div):not(.text-secondary):not(.text-secondary *):not(.x-middot-group *) {\nfont-weight: 470 !important;\n}\narticle article .flex-col.gap-1 > .flex.items-center.gap-1:first-child {\nalign-items: baseline !important;\n}\narticle article .flex-col.gap-1 > .flex.items-center.gap-1:first-child > .x-link:has(img) {\nalign-self: center;\n}\narticle[data-rx-focal] [data-rx-meta-row] > div :is(span, a, div, time) {\nfont-size: 14px !important;\nline-height: 20px !important;\n}\narticle [data-rx-meta-row] > div:has(> a) > span {\nfont-size: 14px !important;\nline-height: 20px !important;\n}\nhtml:not(#rx) article .x-middot-group span[aria-label='Verified account'] {\nalign-self: center !important;\n}\nhtml:not(#rx) article button[data-engagement-action='share'].x-engagement-button {\nposition: relative;\ntop: 1px;\n}\nhtml:not(#rx) article .x-middot-group span.shrink-0 > div.shrink-0 {\nalign-self: center !important;\n}\nhtml:not(#rx) article .x-engagement-pill {\nalign-items: baseline !important;\n}\nhtml:not(#rx) article .x-engagement-pill :is(span, .x-animated-count-visual) {\nline-height: 18px !important;\nheight: auto !important;\nfont-size: 13px !important;\n}";

  // inline-css:entrypoints/x.content/chat.css
  var chat_default = "[data-xchat-root]:not(#rx) {\nfont-family: var(--rx-sans) !important;\nbackground: var(--rx-bg) !important;\ncolor: var(--rx-ink);\n-webkit-font-smoothing: antialiased;\n--chat-accent: var(--rx-ink) !important;\n--color-brand: var(--rx-ink) !important;\n}\n[data-xchat-root]:not(#rx) :is(.font-chirp, input, textarea, button) {\nfont-family: inherit !important;\n}\n[data-xchat-root]:not(#rx)[data-theme='dark'] {\n--chat-accent: 0 0% 17% !important;\n}\n[data-xchat-root]:not(#rx)[data-theme='light'] {\n--chat-accent: 60 4% 90% !important;\n}\n:not(#rx) [data-testid='dm-inbox-panel'] {\nborder-color: var(--rx-line) !important;\n}\n:not(#rx) [data-testid='dm-inbox-header'] {\npadding-top: 14px;\n}\n:not(#rx) [data-testid='dm-conversation-header-layer'] {\ntop: 14px !important;\n}\n:not(#rx) [data-testid='dm-message-scroller'] {\npadding-top: 14px;\n}\n:not(#rx) .x-button {\nborder-radius: 6px !important;\ntext-transform: var(--rx-case, lowercase);\nbox-shadow: none !important;\n}\n:not(#rx) [data-testid='dm-inbox-header-main'] {\npadding-inline: var(--rx-gutter) 16px !important;\n}\n:not(#rx) [data-testid='dm-inbox-title'] {\nfont-size: 15.5px !important;\nline-height: 20px !important;\nfont-weight: 600 !important;\nletter-spacing: -0.012em;\ntext-transform: var(--rx-case, lowercase);\ncolor: var(--rx-ink) !important;\n}\n:not(#rx) :is([data-testid='dm-inbox-dropdown-trigger'], [data-testid='dm-new-chat-button'], [data-testid='dm-conversation-header'] .x-button, [data-testid='dm-composer-container'] .x-button) {\nbackground: transparent !important;\nborder-color: transparent !important;\ncolor: var(--rx-ink-2) !important;\nfont-size: var(--rx-meta) !important;\ntransition: color var(--rx-fast) var(--rx-ease);\n}\n:not(#rx) :is([data-testid='dm-inbox-dropdown-trigger'], [data-testid='dm-new-chat-button'], [data-testid='dm-conversation-header'] .x-button, [data-testid='dm-composer-container'] .x-button):hover {\ncolor: var(--rx-ink) !important;\n}\n:not(#rx) [data-testid='dm-conversation-header'] span.bg-primary {\nbackground: transparent !important;\n}\n:not(#rx) [data-testid='dm-search-bar'] {\npadding-inline: var(--rx-gutter) 16px !important;\n}\n:not(#rx) [data-testid='dm-search-input'] {\nbackground: transparent !important;\nborder: 0 !important;\nborder-bottom: 1px solid var(--rx-line) !important;\nborder-radius: 0 !important;\nbox-shadow: none !important;\noutline: 0 !important;\npadding-inline: 24px 0 !important;\nheight: 36px !important;\nfont-size: 13.5px !important;\ntransition: border-color var(--rx-fast) var(--rx-ease);\n}\n:not(#rx) [data-testid='dm-search-input']:focus {\nborder-bottom-color: var(--rx-ink-3) !important;\n}\n:not(#rx) [data-testid='dm-search-input']::placeholder {\ncolor: var(--rx-ink-3) !important;\ntext-transform: var(--rx-case, lowercase);\n}\n:not(#rx) [data-testid='dm-search-bar'] span.absolute.start-3 {\ninset-inline-start: 0 !important;\ncolor: var(--rx-ink-3) !important;\n}\n:not(#rx) [data-testid='dm-search-bar'] span.absolute.start-3 svg {\nwidth: 14px !important;\nheight: 14px !important;\n}\n:not(#rx) [data-testid='dm-conversation-scroller'] {\nborder-top-color: transparent !important;\n}\n:not(#rx) [data-inbox-row] {\nmargin-inline: calc(var(--rx-gutter) - 8px) 8px !important;\ngap: 12px !important;\nborder-radius: 6px !important;\n}\n:not(#rx) [data-inbox-row] > div:first-child {\npadding-block: 10px !important;\n}\n:not(#rx) [data-inbox-row] .rounded-full:has(> img),\n:not(#rx) [data-inbox-row] > div:first-child :is(.size-12, .min-w-12),\n:not(#rx) [data-inbox-row] button[aria-label='View profile'] {\nwidth: 32px !important;\nheight: 32px !important;\nmin-width: 32px !important;\nmin-height: 32px !important;\n}\n:not(#rx) [data-inbox-row] .text-body {\nfont-size: 14px !important;\nline-height: 19px !important;\n}\n:not(#rx) [data-inbox-row] .text-body.font-medium {\nfont-weight: 500 !important;\n}\n:not(#rx) [data-inbox-row] .text-secondary {\nfont-size: 13px !important;\ncolor: var(--rx-ink-3) !important;\n}\n:not(#rx) [data-inbox-row] .gap-1 {\ngap: 1px !important;\n}\n:not(#rx) [data-inbox-row] .x-button {\nheight: 26px !important;\npadding-inline: 10px !important;\nbackground: transparent !important;\nborder: 1px solid var(--rx-line-2) !important;\ncolor: var(--rx-ink) !important;\nfont-size: 12.5px !important;\nfont-weight: 400 !important;\n}\n:not(#rx) [data-inbox-row] .x-button:hover {\nborder-color: var(--rx-ink-3) !important;\n}\n:not(#rx) [data-inbox-row] .x-button span {\nfont-size: inherit !important;\n}\n:not(#rx) [data-testid='dm-conversation-scroller'] h2 {\npadding: 18px var(--rx-gutter) 6px !important;\nfont-size: 12px !important;\nline-height: 16px !important;\nfont-weight: 400 !important;\ntext-transform: var(--rx-case, lowercase);\ncolor: var(--rx-ink-3) !important;\n}\n:not(#rx) [data-testid='dm-cold-inbox-header'] {\nalign-items: flex-start !important;\ntext-align: start !important;\npadding: 14px var(--rx-gutter) 6px !important;\n}\n:not(#rx) [data-testid='dm-cold-inbox-header'] > svg,\n:not(#rx) [data-testid='dm-cold-inbox-header'] > .border-t {\ndisplay: none !important;\n}\n:not(#rx) [data-testid='dm-cold-inbox-header'] > div {\nmargin: 0 !important;\nfont-size: 13.5px !important;\nline-height: 20px !important;\nfont-weight: 400 !important;\ntext-transform: var(--rx-case, lowercase);\n}\n:not(#rx) [data-testid='dm-cold-inbox-header'] > div.text-secondary {\ncolor: var(--rx-ink-3) !important;\n}\n:not(#rx) [data-testid='dm-conversation-header'] .rounded-full:has(> img) {\nwidth: 32px !important;\nheight: 32px !important;\nmin-width: 32px !important;\nmin-height: 32px !important;\n}\n:not(#rx) [data-testid='dm-conversation-header'] a {\nalign-items: center;\ngap: 12px !important;\n}\n:not(#rx) [data-testid='dm-conversation-username'] {\nfont-size: 14px !important;\nfont-weight: 500 !important;\n}\n:not(#rx) [data-testid='dm-conversation-header'] .text-gray-700 {\ncolor: var(--rx-ink-3) !important;\ntext-transform: var(--rx-case, lowercase);\n}\n:not(#rx) [data-testid='dm-conversation-header'] .text-gray-700 span {\nfont-size: 12px !important;\n}\n:not(#rx) [data-testid='dm-conversation-header'] > .absolute.inset-0 {\nbackground: var(--rx-bg) !important;\n}\n:not(#rx) [data-testid='dm-conversation-header'] > .absolute.inset-0 > div {\ndisplay: none !important;\n}\n:not(#rx) [data-testid='dm-conversation-header-item'] {\nfont-size: 13px !important;\ncolor: var(--rx-ink-3) !important;\ntext-transform: var(--rx-case, lowercase);\n}\n:not(#rx) [data-testid='dm-conversation-header-item'] .x-button,\n:not(#rx) [data-testid='dm-composer-wave-suggestion'],\n:not(#rx) [data-testid='dm-composer-container'] .flex-wrap .x-button {\nheight: 28px !important;\npadding-inline: 10px !important;\nbackground: transparent !important;\nborder: 1px solid var(--rx-line-2) !important;\ncolor: var(--rx-ink) !important;\nfont-size: 12.5px !important;\nfont-weight: 400 !important;\n}\n:not(#rx) [data-testid='dm-composer-input-container'] {\nbackground: transparent !important;\nborder: 1px solid var(--rx-line) !important;\nborder-radius: 10px !important;\nbox-shadow: none !important;\ntransition: border-color var(--rx-fast) var(--rx-ease);\n}\n:not(#rx) [data-testid='dm-composer-input-container']:focus-within {\nborder-color: var(--rx-line-2) !important;\n}\n:not(#rx) [data-testid='dm-composer-textarea'] {\nfont-size: 14.5px !important;\n}\n:not(#rx) [data-testid='dm-composer-textarea']::placeholder {\ncolor: var(--rx-ink-3) !important;\ntext-transform: var(--rx-case, lowercase);\n}\n:not(#rx) [data-testid='dm-empty-conversation-state'] > .rounded-full {\ndisplay: none !important;\n}\n:not(#rx) [data-testid='dm-empty-conversation-title'] {\nfont-size: 15.5px !important;\nfont-weight: 600 !important;\nletter-spacing: -0.012em;\ntext-transform: var(--rx-case, lowercase);\n}\n:not(#rx) [data-testid='dm-empty-conversation-description'] {\nfont-size: 13.5px !important;\ncolor: var(--rx-ink-3) !important;\ntext-transform: var(--rx-case, lowercase);\n}\n:not(#rx) [data-testid^='dm-empty-conversation-new'] {\nheight: 30px !important;\npadding-inline: 12px !important;\nfont-size: 13px !important;\n}\n:not(#rx) [data-inbox-row] .font-bold,\n:not(#rx) [data-testid='dm-conversation-username'] .font-bold {\nfont-weight: 500 !important;\n}\n[data-xchat-root]:not(#rx) {\n--radius-chat-bubble: 10px;\n}\n:not(#rx) [data-dm-message-row] [data-testid^='message-text'] {\npadding: 7px 11px !important;\nbackground-color: color-mix(in srgb, var(--rx-ink) 8%, var(--rx-bg)) !important;\n}\n:not(#rx) [data-dm-message-row].justify-end [data-testid^='message-text'] {\nbackground-color: color-mix(in srgb, var(--rx-ink) 16%, var(--rx-bg)) !important;\n}\n:not(#rx) [data-dm-message-row] [data-testid^='message-text'] > div {\ncolor: var(--rx-ink) !important;\n}\n:not(#rx) [data-dm-message-row] [data-message-text],\n:not(#rx) [data-dm-message-row] [data-message-text] span {\nfont-size: 14.5px !important;\nline-height: 21px !important;\nletter-spacing: -0.004em;\n}\n:not(#rx) [data-testid='message-status-line'],\n:not(#rx) [data-testid='message-status-line'] :is(span, button) {\nfont-size: 11.5px !important;\ncolor: var(--rx-ink-3) !important;\ntext-transform: var(--rx-case, lowercase);\n}\n:not(#rx) [data-dm-item-key] .text-subtext2.text-center {\nfont-size: 11.5px !important;\nfont-weight: 400 !important;\ncolor: var(--rx-ink-3) !important;\ntext-transform: var(--rx-case, lowercase);\n}\n:not(#rx) [data-testid^='dm-conversation-item'] [data-inbox-row] {\nbackground-color: transparent !important;\n}\n:not(#rx) [data-testid^='dm-conversation-item'][data-selected='true'] [data-inbox-row] .text-secondary {\ncolor: var(--rx-ink) !important;\n}\n:not(#rx) [data-testid^='dm-conversation-item'] [data-inbox-row]:hover .text-secondary {\ncolor: var(--rx-ink-2) !important;\n}\n:not(#rx) :is([role='menu'], [data-slot='xds-menu-content'], [data-slot='xds-context-menu-content'], [data-slot='popover-content'], [data-slot='hover-card-content']) {\nbackground: var(--rx-bg) !important;\nborder: 1px solid var(--rx-line-2) !important;\nborder-radius: 10px !important;\nbox-shadow: var(--rx-shadow) !important;\nfont-family: var(--rx-sans) !important;\n}\n:not(#rx) :is([role='menu'], [data-slot='xds-menu-content'], [data-slot='xds-context-menu-content']) :is([role^='menuitem'], [data-slot*='menu-item'], [data-slot*='menu-label']) {\nfont-size: 13.5px !important;\nline-height: 20px !important;\nfont-weight: 400 !important;\nmin-height: 0 !important;\npadding-block: 6px !important;\nborder-radius: 6px !important;\ntext-transform: var(--rx-case, lowercase);\n}\n:not(#rx) :is([role='menu'], [data-slot='xds-menu-content'], [data-slot='xds-context-menu-content']) :is([role^='menuitem'], [data-slot*='menu-item']) * {\nfont-size: inherit !important;\nfont-weight: inherit !important;\n}\n:not(#rx) :is([role='menu'], [data-slot='xds-menu-content'], [data-slot='xds-context-menu-content']) [data-slot*='menu-label'] {\nfont-size: 12px !important;\ncolor: var(--rx-ink-3) !important;\n}\n:not(#rx) :is([role='menu'], [data-slot='xds-menu-content'], [data-slot='xds-context-menu-content']) svg {\nwidth: 15px !important;\nheight: 15px !important;\ncolor: var(--rx-ink-2);\n}\n:not(#rx) [role='menu'] [role='group'] > [aria-hidden='true'] {\nfont-size: 12px !important;\nfont-weight: 400 !important;\ncolor: var(--rx-ink-3) !important;\ntext-transform: var(--rx-case, lowercase);\n}\n:not(#rx) [role='dialog'].x-anchored-popup-motion {\nborder: 1px solid var(--rx-line-2) !important;\nborder-radius: 10px !important;\nbackground: var(--rx-bg) !important;\nbox-shadow: var(--rx-shadow) !important;\noverflow: hidden;\n}\n:not(#rx) [role='dialog'].x-anchored-popup-motion > .bg-gray-0 {\nbackground: var(--rx-bg) !important;\nborder: 0 !important;\nborder-radius: 0 !important;\npadding: 6px !important;\ngap: 2px !important;\noutline: 0 !important;\n}\n:not(#rx) [role='dialog'].x-anchored-popup-motion button.rounded {\nborder-radius: 6px !important;\n}\n:not(#rx) [data-dm-message-row] :is(button[aria-label^='Who reacted'], .flex-row.-mt-2\\.5 button) {\nborder: 1px solid var(--rx-line-2) !important;\nborder-radius: 6px !important;\nbackground: var(--rx-bg) !important;\npadding-inline: 5px !important;\n}\n:not(#rx) [data-dm-message-row] :is([data-testid^='message-reaction-button'], [data-testid^='message-reply-button'], [data-testid^='message-overflow-button']) {\nbackground: transparent !important;\ncolor: var(--rx-ink-3) !important;\nwidth: 26px !important;\nheight: 26px !important;\n}\n:not(#rx) [data-dm-message-row] :is([data-testid^='message-reaction-button'], [data-testid^='message-reply-button'], [data-testid^='message-overflow-button']):hover {\ncolor: var(--rx-ink) !important;\n}\n:not(#rx) [data-testid='dm-conversation-header-layer']::before {\ncontent: '';\nposition: absolute;\ninset: -14px 0 auto 0;\nheight: 14px;\nbackground: var(--rx-bg);\n}\n:not(#rx) [data-dm-message-row] .rounded-chat.px-3 {\nbackground: transparent !important;\nborder: 1px solid var(--rx-line-2) !important;\nborder-radius: 8px !important;\ncolor: var(--rx-ink-2) !important;\n}\n:not(#rx) [data-dm-message-row] .rounded-chat.px-3 span {\ncolor: var(--rx-ink-2) !important;\nfont-size: 12.5px !important;\n}\n[data-xchat-root][data-theme='light']:not(#rx) [data-dm-message-row] [data-testid^='message-text'] {\nbackground-color: var(--rx-bg) !important;\nbox-shadow: inset 0 0 0 1px var(--rx-line-2);\n}\n[data-xchat-root][data-theme='light']:not(#rx) [data-dm-message-row].justify-end [data-testid^='message-text'] {\nbackground-color: color-mix(in srgb, var(--rx-ink) 6%, var(--rx-bg)) !important;\nbox-shadow: none;\n}\n:host([data-rx-chat='stacked']) [data-dm-message-row]:not(#rx):not(#q) {\njustify-content: flex-start !important;\nflex-wrap: wrap;\ncolumn-gap: 8px;\npadding: 1px 104px 1px 60px !important;\nposition: relative;\n}\n:host([data-rx-chat='stacked']) [data-dm-message-row]:not(#rx):not(#q) .flex-row.-mt-2\\.5 {\njustify-content: flex-start !important;\nmargin: 3px 0 2px !important;\n}\n:host([data-rx-chat='stacked']) [data-dm-message-row]:not(#rx):not(#q):hover > .absolute.inset-0 {\nbackground: var(--rx-hover-faint);\n}\n:host([data-rx-chat='stacked']) [data-dm-message-row]:not(#rx):not(#q) > .absolute.inset-0::before {\ncontent: '';\nposition: absolute;\nleft: 16px;\ntop: 13px;\nwidth: 32px;\nheight: 32px;\nborder-radius: 50%;\nbackground: var(--rx-av, none) center / cover no-repeat, color-mix(in srgb, var(--rx-ink) 12%, var(--rx-bg));\n}\n:host([data-rx-chat='stacked']) [data-dm-message-row][data-rx-who]:not(#rx):not(#q)::before,\n:host([data-rx-chat='stacked']) [data-dm-message-row][data-rx-who]:not(#rx):not(#q)::after {\nposition: relative;\nz-index: 1;\nmargin-top: 12px;\nline-height: 18px;\ntext-transform: var(--rx-case, lowercase);\n}\n:host([data-rx-chat='stacked']) [data-dm-message-row][data-rx-who]:not(#rx):not(#q)::before {\ncontent: attr(data-rx-who);\norder: 0;\nfont-size: 14px;\nfont-weight: 500;\ncolor: var(--rx-ink);\n}\n:host([data-rx-chat='stacked']) [data-dm-message-row][data-rx-who]:not(#rx):not(#q)::after {\ncontent: attr(data-rx-when);\norder: 1;\nfont-size: 12px;\ncolor: var(--rx-ink-3);\n}\n:host([data-rx-chat='stacked']) [data-dm-message-row][data-rx-run='cont']:not(#rx):not(#q)::before {\ncontent: none;\n}\n:host([data-rx-chat='stacked']) [data-dm-message-row][data-rx-run='cont']:not(#rx):not(#q) > .absolute.inset-0::before {\ncontent: none;\n}\n:host([data-rx-chat='stacked']) [data-dm-message-row][data-rx-run='cont']:not(#rx):not(#q)::after {\nposition: absolute;\nleft: 4px;\ntop: 5px;\nwidth: 50px;\nmargin: 0;\ntext-align: right;\nfont-size: 10px;\nline-height: 14px;\nwhite-space: nowrap;\nopacity: 0;\ntransition: opacity var(--rx-fast) var(--rx-ease);\n}\n:host([data-rx-chat='stacked']) [data-dm-message-row][data-rx-run='cont']:not(#rx):not(#q):hover::after {\nopacity: 1;\n}\n:host([data-rx-chat='stacked']) [data-dm-message-row]:not(#rx):not(#q) > .grid {\norder: 2;\nflex: 0 0 100%;\nmax-width: 100% !important;\nmargin: 0 !important;\njustify-items: start;\ngrid-template-columns: minmax(0, 1fr) !important;\n}\n:host([data-rx-chat='stacked']) [data-dm-message-row]:not(#rx):not(#q) > .grid > * {\ngrid-column: 1 !important;\njustify-self: start !important;\n}\n:host([data-rx-chat='stacked']) [data-dm-message-row]:not(#rx):not(#q) > .grid > .flex-col {\nwidth: 100%;\n}\n:host([data-rx-chat='stacked']) [data-dm-message-row]:not(#rx):not(#q) :is(.items-end, .items-start) {\nalign-items: flex-start !important;\n}\n:host([data-rx-chat='stacked']) [data-dm-message-row]:not(#rx):not(#q) .justify-end {\njustify-content: flex-start !important;\n}\n:host([data-rx-chat='stacked']) [data-dm-message-row]:not(#rx):not(#q) [data-testid^='message-text'] {\nbackground: transparent !important;\nbox-shadow: none !important;\npadding: 0 !important;\nborder-radius: 0 !important;\nmax-width: 34em;\n}\n:host([data-rx-chat='stacked']) [data-dm-message-row]:not(#rx):not(#q) .rounded-chat-bubble.outline-hidden {\nposition: static !important;\nwidth: 100%;\n}\n:host([data-rx-chat='stacked']) [data-dm-message-row]:not(#rx):not(#q) .rounded-chat-bubble.outline-hidden > .absolute.z-20 {\ninset: 0 0 auto auto !important;\nheight: 22px;\ntransform: none !important;\n}\n:host([data-rx-chat='stacked']) [data-dm-message-row]:not(#rx):not(#q) [data-testid='message-status-line'] {\npadding: 0 !important;\n}\n:host([data-rx-chat='stacked']) [data-dm-message-row]:not(#rx):not(#q) .rounded-chat.px-3 {\nborder: 0 !important;\nborder-inline-start: 1px solid var(--rx-line-2) !important;\nborder-radius: 0 !important;\npadding: 0 0 0 10px !important;\n}\n:host([data-rx-chat='stacked']) [data-dm-message-row]:not(#rx):not(#q) .text-secondary.px-2 {\npadding-inline: 0 !important;\n}\n:host([data-rx-chat='stacked']) [data-dm-message-row]:not(#rx):not(#q) :is(div, span):has(> button[aria-label^='Who reacted']),\n:host([data-rx-chat='stacked']) [data-dm-message-row]:not(#rx):not(#q) :is(div, span):has(> :is(div, span) > button[aria-label^='Who reacted']) {\nposition: static !important;\nmargin: 3px 0 2px !important;\ntransform: none !important;\ninset: auto !important;\npadding: 0 !important;\njustify-content: flex-start !important;\n}\n:host([data-rx-chat='stacked']) [data-dm-item-key^='dateBoundary']:not(#rx):not(#q) .justify-center {\njustify-content: center !important;\nalign-items: center !important;\ngap: 12px;\nmargin: 18px 16px 4px !important;\npadding: 0 !important;\n}\n:host([data-rx-chat='stacked']) [data-dm-item-key^='dateBoundary']:not(#rx):not(#q) .justify-center::before,\n:host([data-rx-chat='stacked']) [data-dm-item-key^='dateBoundary']:not(#rx):not(#q) .justify-center::after {\ncontent: '';\nflex: 1;\nheight: 1px;\nbackground: var(--rx-line);\n}\n:host([data-rx-chat='stacked']) [data-rx-sys]:not(#rx):not(#q) .justify-center:has(> .text-subtext2) {\njustify-content: center !important;\nmargin: 2px 16px !important;\npadding: 0 !important;\n}\n:host([data-rx-chat='stacked']) [data-rx-sys]:not(#rx):not(#q) .justify-center > .text-subtext2 {\nfont-size: 11px !important;\nline-height: 15px !important;\n}\n:host([data-rx-chat='stacked']) :not([data-rx-sys]) + [data-rx-sys]:not(#rx):not(#q) .justify-center:has(> .text-subtext2) {\nmargin-top: 14px !important;\n}\n:host([data-rx-chat='stacked']) [data-rx-sys]:not(#rx):not(#q):has(+ :not([data-rx-sys])) .justify-center:has(> .text-subtext2) {\nmargin-bottom: 6px !important;\n}\n:host([data-rx-chat='stacked']) [data-rx-sys='dup']:not(#rx):not(#q) > * {\ndisplay: none !important;\n}\n:host([data-rx-chat='stacked']) [data-dm-message-row]:not(#rx):not(#q) > .grid > div:has(> [data-testid='message-status-line']) {\nposition: static !important;\ngrid-column: 1 / -1;\njustify-self: start;\nleft: auto !important;\nwidth: auto !important;\npadding: 0 !important;\nmargin-top: 1px;\n}\n:host([data-rx-chat='stacked']) [data-dm-message-row]:not(#rx):not(#q) [data-testid='message-status-line']:not(#z) {\njustify-content: flex-start !important;\npadding: 0 !important;\n}\n:host([data-rx-chat='stacked']) [data-dm-message-row]:not(#rx):not(#q) [data-testid='message-status-line']:not(#z) :is(span, button) {\nfont-size: 11px !important;\nline-height: 15px !important;\ncolor: var(--rx-ink-3) !important;\n}\n:host([data-rx-badges='ink']) svg[data-icon='icon-verified']:not(#rx) {\nfill: var(--rx-ink) !important;\ncolor: var(--rx-ink) !important;\n}\n:host([data-rx-badges='hide']) [aria-label='Verified account']:not(#rx) {\ndisplay: none !important;\n}\n:not(#rx) [data-testid='dm-conversation-scroller'] .text-secondary.line-clamp-1 {\ntext-transform: var(--rx-case, lowercase);\n}\n:not(#rx) [role='dialog'] [data-slot='xds-list-label'],\n:not(#rx) [role='dialog'] ul[role='list'] li button,\n:not(#rx) [role='dialog'] .justify-center > .flex-col.items-center > .text-body.font-normal {\ntext-transform: var(--rx-case, lowercase);\n}\n[data-xchat-root]:not(#rx)[data-theme='dark'] {\n--color-blue-500: 45 9% 92% !important;\n}\n[data-xchat-root]:not(#rx)[data-theme='light'] {\n--color-blue-500: 0 0% 9% !important;\n}\n:not(#rx) [data-inbox-row] {\nbackground-color: transparent !important;\n}\n:not(#rx) [data-inbox-row] > div:first-child {\npadding-block: 13px !important;\n}\n:not(#rx) [data-inbox-row] .gap-1 {\ngap: 3px !important;\n}\n:not(#rx) [data-inbox-row] .text-body.font-medium .gap-1 {\ngap: 4px !important;\n}\n:not(#rx) .bg-modal {\nbackground-color: var(--rx-elev, var(--rx-surface)) !important;\nborder-radius: 10px !important;\n}\n:not(#rx) .bg-modal .text-headline2 {\nfont-size: 15px !important;\nline-height: 20px !important;\nfont-weight: 500 !important;\nletter-spacing: 0 !important;\ntext-transform: var(--rx-case, lowercase);\n}\n:not(#rx) .bg-modal .justify-center:has(> .text-headline2) {\njustify-content: flex-start !important;\n}\n:not(#rx) .bg-modal input {\nborder: 0 !important;\nborder-bottom: 1px solid var(--rx-line-2) !important;\nborder-radius: 0 !important;\nbackground: transparent !important;\nbox-shadow: none !important;\noutline: 0 !important;\nfont-size: 14px !important;\n}\n:not(#rx) .bg-modal input::placeholder {\ntext-transform: var(--rx-case, lowercase);\ncolor: var(--rx-ink-3) !important;\n}\n:not(#rx) .bg-modal [role='option'] {\nborder-radius: 6px !important;\n}\n:not(#rx) .bg-modal [role='option'] :is(img, .rounded-full:has(> img)) {\nwidth: 32px !important;\nheight: 32px !important;\nmin-width: 32px !important;\n}\n:not(#rx) .bg-modal [role='option'] .text-body {\nfont-size: 14px !important;\nline-height: 19px !important;\n}\n:not(#rx) .bg-modal [role='option'] .font-bold,\n:not(#rx) .bg-modal [role='option'] .font-medium {\nfont-weight: 500 !important;\n}\n:not(#rx) .bg-modal [role='option'] .text-secondary {\nfont-size: 13px !important;\ncolor: var(--rx-ink-3) !important;\n}\n:not(#rx) .bg-modal [role='option'] .rounded-full:has(> img),\n:not(#rx) .bg-modal [role='option'] .isolate:has(img) {\nwidth: 32px !important;\nheight: 32px !important;\nmin-height: 0 !important;\n}\n:not(#rx) .bg-modal [role='option'] .text-secondary {\ntext-transform: none;\n}\n:not(#rx) .bg-modal [data-testid='new-dm-suggestions-list'],\n:not(#rx) .bg-modal [data-testid='new-dm-create-group-button'] {\nwidth: calc(100% + 16px) !important;\nmax-width: none !important;\nmargin-inline: -8px !important;\n}\n:not(#rx) .bg-modal [data-testid='new-dm-create-group-button'] {\npadding-inline: 8px !important;\ngap: 10px !important;\nfont-size: 14px !important;\nfont-weight: 400 !important;\ncolor: var(--rx-ink) !important;\n}\n:not(#rx) .bg-modal [data-testid='new-dm-create-group-button'] .x-button-slot {\nwidth: 32px !important;\njustify-content: center !important;\ncolor: var(--rx-ink-3) !important;\n}\n:not(#rx) .bg-modal [data-testid^='new-dm-user-suggestion'] {\ngap: 10px !important;\npadding: 6px 8px !important;\nborder-radius: 6px !important;\n}\n:not(#rx) .bg-modal [data-testid^='new-dm-user-suggestion']:hover {\nbackground: var(--rx-hover-faint) !important;\n}\n:not(#rx) .bg-modal [data-testid^='new-dm-user-suggestion'] :is(img, .rounded-full:has(> img), .isolate:has(img)) {\nwidth: 32px !important;\nheight: 32px !important;\nmin-width: 32px !important;\nmin-height: 0 !important;\n}\n:not(#rx) .bg-modal [data-testid^='new-dm-user-suggestion'] .text-body {\nfont-size: 14px !important;\nline-height: 19px !important;\n}\n:not(#rx) .bg-modal [data-testid^='new-dm-user-suggestion'] .font-bold {\nfont-weight: 500 !important;\n}\n:not(#rx) .bg-modal [data-testid^='new-dm-user-suggestion'] .text-gray-700 {\nfont-size: 13px !important;\ncolor: var(--rx-ink-3) !important;\n}\n:not(#rx) .bg-modal .start-3 > span.text-secondary {\ndisplay: block;\nmargin-inline-start: -12px;\nfont-size: 14px;\ntext-transform: var(--rx-case, lowercase);\ncolor: var(--rx-ink-3) !important;\n}\n:not(#rx) .bg-modal div:has(> [data-testid='new-dm-suggestions-list']) input {\npadding-inline-start: 28px !important;\n}\n:not(#rx) .bg-modal .sticky > button.size-9 {\nmargin-inline-end: -9px !important;\n}\n:not(#rx) [data-testid^='message-text'] a,\n:not(#rx) [data-testid^='message-text'] a * ,\n:not(#rx) [data-dm-message-row] a[href]:not(:has(img)) {\ncolor: var(--rx-ink) !important;\ntext-decoration: underline !important;\ntext-decoration-color: var(--rx-line-2) !important;\ntext-underline-offset: 3px;\n}\n:not(#rx) [data-testid='dm-conversation-panel'] .pointer-events-none.absolute.inset-x-0.z-20.flex.justify-center {\ndisplay: none !important;\n}\n:not(#rx) [data-testid^='message-'] .rounded-chat-bubble:has(> .contents > :is(img, video), > :is(img, video), video) {\nmargin-top: 6px;\nborder-radius: 10px !important;\noverflow: hidden;\n}\n:not(#rx) [data-testid^='message-'] .rounded-chat-bubble :is(img.object-cover, video) {\nborder-radius: 10px !important;\n}\n:not(#rx) [data-testid='dm-inbox-search-tabs'] > div {\nborder-bottom: 1px solid var(--rx-line) !important;\nbackground: transparent !important;\npadding-inline: 16px;\n}\n:not(#rx) [data-testid='dm-inbox-search-tabs'] [role='tablist'] {\ngap: 24px;\ncursor: default !important;\n}\n:not(#rx) [data-testid='dm-inbox-search-tabs'] [role='tab'] {\nflex: none !important;\nwidth: auto !important;\npadding: 12px 0 !important;\nfont: 400 13.5px/20px var(--rx-sys) !important;\ncolor: var(--rx-ink-3) !important;\ntext-transform: var(--rx-case, lowercase);\n}\n:not(#rx) [data-testid='dm-inbox-search-tabs'] [role='tab'] span {\nfont-weight: 400 !important;\ncolor: inherit !important;\n}\n:not(#rx) [data-testid='dm-inbox-search-tabs'] [role='tab'][aria-selected='true'] {\ncolor: var(--rx-ink) !important;\n-webkit-text-stroke: 0.3px currentColor;\n}\n:not(#rx) [data-testid='dm-inbox-search-tabs'] [role='tab']:not([aria-selected='true']) {\n-webkit-text-stroke: 0.3px transparent;\n}\n:not(#rx) [data-testid='dm-inbox-search-tabs'] [role='tablist'] > span[role='presentation'] {\ndisplay: none !important;\n}\n:not(#rx) [data-testid='dm-inbox-search-tabs'] ~ div .grid {\ndisplay: flex !important;\nflex-direction: column;\ngap: 0 !important;\npadding: 6px 0 !important;\n}\n:not(#rx) [data-testid='dm-inbox-search-tabs'] ~ div .grid > a {\ndisplay: grid !important;\ngrid-template-columns: 32px auto minmax(0, 1fr);\nalign-items: center;\ncolumn-gap: 12px;\npadding: 9px 16px !important;\nborder-radius: 0 !important;\ntext-align: start;\n}\n:not(#rx) [data-testid='dm-inbox-search-tabs'] ~ div .grid > a:hover {\nbackground: var(--rx-hover-faint) !important;\n}\n:not(#rx) [data-testid='dm-inbox-search-tabs'] ~ div .grid > a > .size-14 {\nwidth: 32px !important;\nheight: 32px !important;\n}\n:not(#rx) [data-testid='dm-inbox-search-tabs'] ~ div .grid > a > div:not(.size-14) {\nmargin: 0 !important;\njustify-content: flex-start !important;\ntext-align: start !important;\nfont-size: 14px !important;\nline-height: 20px !important;\n}\n:not(#rx) [data-testid='dm-inbox-search-tabs'] ~ div .grid > a > div:not(.size-14) > div {\nfont-size: 14px !important;\nline-height: 20px !important;\n-webkit-line-clamp: 1 !important;\n}\n:not(#rx) [data-testid='dm-inbox-search-tabs'] ~ div .grid > a > div:last-child {\ncolor: var(--rx-ink-3) !important;\nfont-size: 13px !important;\nmargin-inline-start: -4px !important;\n}\n:not(#rx) [data-testid='dm-search-messages-empty'] {\njustify-content: flex-start !important;\nalign-items: flex-start !important;\ngap: 2px !important;\npadding: 20px 16px;\n}\n:not(#rx) [data-testid='dm-search-messages-empty'] > div:first-child {\ndisplay: none !important;\n}\n:not(#rx) [data-testid='dm-search-messages-empty'] > div {\nfont: 400 13.5px/20px var(--rx-sys) !important;\ncolor: var(--rx-ink-3) !important;\ntext-transform: var(--rx-case, lowercase);\n}\n:not(#rx) [data-testid='dm-search-messages-empty'] > div:nth-child(2) {\ncolor: var(--rx-ink) !important;\n}\n:not(#rx) [data-testid='dm-composer-container'] {\nbackground: var(--rx-bg) !important;\n}\n:not(#rx) [data-testid='dm-composer-container']::before {\ncontent: '';\nposition: absolute;\ninset: -18px 0 auto 0;\nheight: 18px;\nbackground: linear-gradient(to top, var(--rx-bg), transparent);\npointer-events: none;\n}\n:not(#rx) [data-testid='dm-message-requests'] > div:first-child {\npadding: 28px 16px 12px var(--rx-gutter) !important;\ngap: 8px !important;\n}\n:not(#rx) [data-testid='dm-message-requests'] > div:first-child > .text-headline1 {\nfont-size: 15.5px !important;\nline-height: 20px !important;\nfont-weight: 600 !important;\nletter-spacing: -0.012em;\ntext-transform: var(--rx-case, lowercase);\ncolor: var(--rx-ink) !important;\n}\n:not(#rx) [data-testid='dm-message-requests-back'] {\nmargin-inline-start: -9px;\nbackground: transparent !important;\ncolor: var(--rx-ink-2) !important;\n}\n:not(#rx) [data-testid='dm-message-requests-back']:hover {\ncolor: var(--rx-ink) !important;\n}\n:not(#rx) [data-testid='dm-message-requests-other-button'] {\nheight: auto !important;\npadding: 0 !important;\nborder: 0 !important;\nbackground: transparent !important;\nfont-size: 13px !important;\nfont-weight: 400 !important;\ncolor: var(--rx-ink-2) !important;\n}\n:not(#rx) [data-testid='dm-message-requests-other-button']:hover {\ncolor: var(--rx-ink) !important;\n}\n:not(#rx) [data-testid='dm-message-requests'] [data-inbox-row] {\nbackground-color: transparent !important;\n}\n:not(#rx) [data-testid='dm-message-requests'] [data-inbox-row] > .flex-col {\npadding-block: 11px;\ngap: 2px !important;\n}\n:not(#rx) [data-testid='dm-message-requests'] [data-inbox-row] > .flex-col > div ~ div ~ div,\n:not(#rx) [data-testid='dm-message-requests'] [data-inbox-row] > .flex-col > div ~ div ~ div :is(div, span) {\nfont-size: 12.5px !important;\nline-height: 18px !important;\ncolor: var(--rx-ink-3) !important;\ntext-transform: var(--rx-case, lowercase);\n}\n:not(#rx) [data-testid='dm-message-requests'] [data-inbox-row] > .flex-col > div ~ div ~ div {\nmargin-top: 2px;\n}\n:not(#rx) [data-testid='dm-message-requests'] [data-inbox-row] > .flex-col > div ~ div ~ div :is(img, div:has(> img)) {\nwidth: 16px !important;\nheight: 16px !important;\nmin-width: 0 !important;\nmin-height: 0 !important;\n}\n:not(#rx) :is([data-testid='dm-message-requests-empty'], [data-testid='dm-message-requests-info-sheet']) .size-20 {\ndisplay: none !important;\n}\n:not(#rx) [data-testid='dm-message-requests-empty'] .text-headline2 {\nfont-size: 15px !important;\nline-height: 20px !important;\nfont-weight: 600 !important;\ntext-transform: var(--rx-case, lowercase);\n}\n:not(#rx) [data-testid='dm-message-requests-empty'] .text-body {\nfont-size: 13.5px !important;\nline-height: 19px !important;\ncolor: var(--rx-ink-2) !important;\ntext-transform: var(--rx-case, lowercase);\n}\n:not(#rx) [data-inbox-row] > div:first-child :is(.size-12, .min-w-12) > :is(svg, img, div) {\nmax-width: 100%;\nmax-height: 100%;\n}\n:not(#rx) [data-inbox-row] > div:first-child .size-12 :is(span, svg) {\nmax-width: 100% !important;\nmax-height: 100% !important;\n}\n:not(#rx) [data-inbox-row] > div:first-child span.size-12 svg {\nwidth: 100% !important;\nheight: 100% !important;\n}\n:not(#rx) [data-inbox-row] .text-body.font-bold {\nfont-size: 14px !important;\nline-height: 19px !important;\nfont-weight: 500 !important;\n}\n:not(#rx) [data-inbox-row] .text-subtext1.text-gray-700 {\nfont-size: 12.5px !important;\nline-height: 18px !important;\ncolor: var(--rx-ink-3) !important;\ntext-transform: var(--rx-case, lowercase);\n}\n:not(#rx) [data-dm-message-row] .rounded-lg.border:has(> svg[data-icon='icon-attachment']) {\ndisplay: inline-flex !important;\nalign-items: center;\ngap: 8px;\npadding: 7px 11px !important;\nborder: 1px solid var(--rx-line-2) !important;\nborder-radius: 8px !important;\nbackground: transparent !important;\nbox-shadow: none !important;\n}\n:not(#rx) [data-dm-message-row] .rounded-lg.border:has(> svg[data-icon='icon-attachment']) > svg {\nwidth: 15px !important;\nheight: 15px !important;\ncolor: var(--rx-ink-3) !important;\n}\n:not(#rx) [data-dm-message-row] .rounded-lg.border:has(> svg[data-icon='icon-attachment']) > .text-body {\nfont-size: 13.5px !important;\nline-height: 18px !important;\nfont-weight: 400 !important;\ncolor: var(--rx-ink-2) !important;\ntext-transform: var(--rx-case, lowercase);\n}\n:not(#rx) [data-testid='dm-message-request-prompt'] {\ngap: 10px !important;\npadding-bottom: 4px;\n}\n:not(#rx) [data-testid='dm-message-request-description'] {\nfont-size: 13px !important;\nline-height: 18px !important;\ncolor: var(--rx-ink-3) !important;\ntext-transform: var(--rx-case, lowercase);\n}\n:not(#rx) [data-testid='dm-message-request-profile-link'] {\nfont-size: 13px !important;\nfont-weight: 400 !important;\ncolor: var(--rx-ink) !important;\ntext-transform: none;\n}\n:not(#rx) [data-testid='dm-message-request-prompt'] > div:last-child {\nwidth: auto !important;\njustify-content: center;\ngap: 8px !important;\n}\n:not(#rx) [data-testid='dm-message-request-prompt'] .x-button {\nflex: 0 0 auto !important;\nwidth: auto !important;\nmin-width: 96px;\nheight: 30px !important;\npadding: 0 14px !important;\nborder: 1px solid var(--rx-line-2) !important;\nborder-radius: 6px !important;\nbackground: transparent !important;\ncolor: var(--rx-ink) !important;\nfont-size: 13px !important;\nfont-weight: 400 !important;\n}\n:not(#rx) [data-testid='dm-message-request-prompt'] .x-button:hover {\nborder-color: var(--rx-ink-3) !important;\n}\n:not(#rx) [data-testid='dm-message-request-prompt'] .x-button.bg-btn-primary {\nborder-color: var(--rx-ink) !important;\nbackground: var(--rx-ink) !important;\ncolor: var(--rx-bg) !important;\nfont-weight: 500 !important;\n}\n:not(#rx) [data-testid='dm-message-requests-other-disclaimer'] {\nmargin: 0 0 6px !important;\npadding: 0 16px 0 var(--rx-gutter) !important;\nbackground: transparent !important;\n}\n:not(#rx) [data-testid='dm-message-requests-other-disclaimer'] > div {\nfont-size: 12.5px !important;\nline-height: 18px !important;\ntext-align: start !important;\ncolor: var(--rx-ink-3) !important;\ntext-transform: var(--rx-case, lowercase);\n}\n:not(#rx) [data-testid='dm-composer-container'] > div > .pointer-events-none.absolute.-top-3 {\ntop: 0 !important;\nright: 16px !important;\nmargin: 0 !important;\nheight: 16px;\nalign-items: center !important;\n}\n:host([data-rx-chat='stacked']) [data-testid='dm-composer-container']:not(#rx) > div > .pointer-events-none.absolute.-top-3 {\nleft: 60px !important;\n}\n:not(#rx) [data-testid='dm-composer-container'] > div > .pointer-events-none.-top-3 > .rounded-full {\ngap: 0 !important;\npadding: 0 !important;\nborder-radius: 0 !important;\nbackground: transparent !important;\n}\n:not(#rx) [data-testid='dm-composer-container'] > div > .pointer-events-none.-top-3 > .rounded-full > .shrink-0 {\ndisplay: none !important;\n}\n:not(#rx) [data-testid='dm-composer-container'] > div > .pointer-events-none.-top-3 span {\nfont-size: 11px !important;\nline-height: 15px !important;\ncolor: var(--rx-ink-3) !important;\n-webkit-text-fill-color: currentColor !important;\nbackground: none !important;\nanimation: none !important;\n}";

  // inline-css:entrypoints/x.content/calls.css
  var calls_default = "[data-xcalls-root]:not(#rx) {\nfont-family: var(--rx-sys) !important;\nbackground: var(--rx-bg) !important;\n}\n:not(#rx) .x-button {\nborder-radius: 6px !important;\nbox-shadow: none !important;\nfont-size: 13px !important;\nfont-weight: 500 !important;\ntext-transform: var(--rx-case, lowercase);\ntransition: none !important;\n}\n:not(#rx) .x-button.h-9 {\nheight: 30px !important;\nmin-height: 0 !important;\n}\n:not(#rx) .x-button.h-9.px-4,\n:not(#rx) .x-button.h-9:has(> span.min-w-0) {\npadding-inline: 12px !important;\n}\n:not(#rx) header {\nbackground: var(--rx-bg) !important;\nborder-color: var(--rx-line) !important;\nbackdrop-filter: none !important;\n}\n:not(#rx) :is(.text-headline1, .text-headline2) {\nfont-size: 15.5px !important;\nline-height: 20px !important;\nfont-weight: 600 !important;\nletter-spacing: -0.012em;\ntext-transform: var(--rx-case, lowercase);\n}\n:not(#rx) .font-bold {\nfont-weight: 600 !important;\n}\n:not(#rx) main .rounded-lg[class*='bg-secondary'] {\nborder: 1px solid var(--rx-line) !important;\nborder-radius: 8px !important;\nbackground: transparent !important;\n}\n:not(#rx) main .rounded-lg[class*='bg-secondary'] .rounded-full.bg-secondary {\nbackground: transparent !important;\n}\n:not(#rx) main .rounded-lg[class*='bg-secondary'] :is(.text-secondary, p) {\ncolor: var(--rx-ink-3) !important;\n}\n:not(#rx) header > div {\nheight: 73px !important;\npadding: 20px 16px 0 var(--rx-gutter) !important;\n}\n:not(#rx) main {\npadding-inline: var(--rx-gutter) !important;\npadding-top: 16px !important;\n}";

  // lib/accounts.ts (PR #5: multi-account listing & switching, direct MAIN-world fetch for @grant none userscript)
  var BEARER = "AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA";
  function accountApi() {
    return `https://api.${/(?:^|\.)twitter\.com$/i.test(location.hostname) ? "twitter" : "x"}.com`;
  }
  function accountHeaders() {
    const ct0 = document.cookie.match(/(?:^|;\s*)ct0=([^;]+)/)?.[1] ?? "";
    return {
      authorization: `Bearer ${BEARER}`,
      "x-csrf-token": ct0,
      "x-twitter-active-user": "yes",
      "x-twitter-auth-type": "OAuth2Session"
    };
  }
  function accountStatusMessage(status) {
    if (status === 401 || status === 403) return "登录状态已失效，请刷新页面或重新登录后重试";
    if (status === 429) return "请求过于频繁，请稍后再试";
    if (status >= 500) return "X 服务暂时不可用，请稍后重试";
    return "X 账号请求失败，请稍后重试";
  }
  function accountNetworkMessage() {
    return "网络连接失败或 X 暂时无响应，请检查网络后重试";
  }
  async function listAccounts(me) {
    let r;
    try {
      r = await fetch(`${accountApi()}/1.1/account/multi/list.json`, {
        credentials: "include",
        headers: accountHeaders()
      });
    } catch {
      throw new Error(accountNetworkMessage());
    }
    if (!r.ok) throw new Error(accountStatusMessage(r.status));
    let j;
    try {
      j = await r.json();
    } catch {
      throw new Error(accountStatusMessage(502));
    }
    const users = Array.isArray(j?.users) ? j.users : [];
    const who = (me || "").toLowerCase();
    return users.flatMap((u) => {
      const id = typeof u?.user_id === "string" ? u.user_id : "";
      const handle = typeof u?.screen_name === "string" ? u.screen_name : "";
      if (!/^\d+$/.test(id) || !/^\w{1,20}$/.test(handle)) return [];
      const avatar = typeof u.avatar_image_url === "string" && u.avatar_image_url.startsWith("https://pbs.twimg.com/") ? u.avatar_image_url : "";
      return [{
        id,
        handle,
        name: typeof u.name === "string" && u.name.trim() ? u.name : handle,
        avatar,
        verified: !!u.is_verified,
        current: handle.toLowerCase() === who
      }];
    });
  }
  async function switchAccount(id) {
    let r;
    try {
      r = await fetch(`${accountApi()}/1.1/account/multi/switch.json`, {
        method: "POST",
        credentials: "include",
        headers: { ...accountHeaders(), "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ user_id: id }).toString()
      });
    } catch {
      throw new Error(accountNetworkMessage());
    }
    if (!r.ok) throw new Error(accountStatusMessage(r.status));
  }

  // entrypoints/x.content/ui.ts
  var VERSION = (() => {
    try {
      return `v${__rxBrowser.runtime.getManifest().version}`;
    } catch {
      return "";
    }
  })();
  var ONOFF = ["on", "off"];
  var ONOFF_SHOW = { on: "开", off: "关" };
  var SECTION_LABELS = {
    look: "外观",
    posts: "帖子",
    replies: "回复",
    home: "主页",
    profiles: "个人资料",
    chat: "私信",
    general: "通用"
  };
  var GROUP_LABELS = {
    go: "前往",
    do: "操作",
    people: "用户",
    accounts: "账号",
    debug: "调试",
    tune: "设置"
  };
  var VERIFIED = "M22.25 12c0-1.43-.88-2.67-2.19-3.34.46-1.39.2-2.9-.81-3.91s-2.52-1.27-3.91-.81c-.66-1.31-1.91-2.19-3.34-2.19s-2.67.88-3.33 2.19c-1.4-.46-2.91-.2-3.92.81s-1.26 2.52-.8 3.91c-1.31.67-2.2 1.91-2.2 3.34s.89 2.67 2.2 3.34c-.46 1.39-.21 2.9.8 3.91s2.52 1.26 3.91.81c.67 1.31 1.91 2.19 3.34 2.19s2.68-.88 3.34-2.19c1.39.45 2.9.2 3.91-.81s1.27-2.52.81-3.91c1.31-.67 2.19-1.91 2.19-3.34zm-11.71 4.2L6.8 12.46l1.41-1.42 2.26 2.26 4.8-5.23 1.47 1.36-6.2 6.77z";
  var TUNE = [
    { section: "look", key: "ground", label: "主题", options: CHOICES.ground, show: { ink: "深色", paper: "浅色", auto: "自动" }, note: "深色或浅色；自动跟随系统" },
    { section: "look", key: "face", label: "正文字体", options: CHOICES.face, show: { sans: "无衬线", mono: "等宽", x: "X 默认" }, note: "系统无衬线、等宽字体，或 X 默认字体" },
    { section: "look", key: "readSize", label: "正文字号", options: CHOICES.readSize, note: "单位为像素（px）" },
    { section: "look", key: "columnWidth", label: "阅读栏宽", options: CHOICES.columnWidth, note: "时间线阅读栏最大宽度，单位为像素（px）" },
    { section: "look", key: "system", label: "界面字体", options: CHOICES.system, show: { sans: "无衬线", mono: "等宽" }, note: "用户名、时间、计数、标签页与菜单" },
    { section: "look", key: "case", label: "英文大小写", options: CHOICES.case, show: { lower: "全小写", x: "X 原样" }, note: "菜单、标签与按钮；用户名和帖子正文不变" },
    { section: "look", key: "density", label: "排版间距", options: CHOICES.density, show: { airy: "宽松", compact: "紧凑" }, note: "帖子之间的留白大小" },
    { section: "posts", key: "counts", label: "时间线计数", options: CHOICES.counts, show: { off: "关闭", hover: "悬停显示", on: "始终显示" }, note: "帖子下方的回复、转帖与喜欢数量" },
    { section: "posts", key: "views", label: "查看次数", options: CHOICES.views, show: { post: "详情页显示", off: "关闭" }, note: "在帖子详情页日期旁显示，或全部隐藏" },
    { section: "posts", key: "avatars", label: "头像", options: CHOICES.avatars, show: { color: "彩色", mono: "灰度", off: "隐藏" }, note: "彩色、悬停前灰度显示，或隐藏" },
    { section: "posts", key: "badges", label: "认证徽章", options: CHOICES.badges, show: { ink: "素色", blue: "官方蓝", hide: "隐藏" }, note: "昵称旁的认证图标：文字同色、X 蓝色或隐藏" },
    { section: "posts", key: "grok", label: "Grok 按钮", options: CHOICES.grok, show: { show: "显示", hide: "隐藏" }, note: "每条帖子旁及翻译行末尾的 Grok 入口" },
    { section: "posts", key: "translate", label: "自动翻译", options: ONOFF, show: ONOFF_SHOW, note: "浏览到外语帖子时自动翻译" },
    { section: "posts", key: "signal", label: "高收藏标记", options: ONOFF, show: ONOFF_SHOW, note: "在书签增长较快的帖子旁显示 ✦ 标记" },
    { section: "posts", key: "keep", label: "书签同步喜欢", options: ONOFF, show: ONOFF_SHOW, note: "加入书签时同时点喜欢；取消时一并撤销" },
    { section: "posts", key: "links", label: "链接卡片", options: CHOICES.links, show: { card: "卡片", line: "纯文本" }, note: "无配图链接：边框卡片或两行纯文本" },
    { section: "posts", key: "boosted", label: "推广帖子", options: CHOICES.boosted, show: { hide: "隐藏", show: "显示" }, note: "信息流中的付费推广内容" },
    { section: "replies", key: "asideGrok", label: "折叠 @grok 回复", options: ONOFF, show: ONOFF_SHOW, note: "将“@grok 这是真的吗”类回复收起至折叠栏" },
    { section: "replies", key: "asideEmoji", label: "折叠纯表情回复", options: ONOFF, show: ONOFF_SHOW, note: "将仅包含表情符号的回复一并收起" },
    { section: "home", key: "home", label: "默认时间线", options: CHOICES.home, show: { "for you": "为你推荐", following: "正在关注", free: "跟随 X" }, note: "打开主页时默认进入的标签页，仍可手动切换" },
    { section: "home", key: "homeTabs", label: "顶部标签栏", options: CHOICES.homeTabs, show: { show: "显示", hide: "隐藏" }, note: "主页顶部的“为你推荐 / 正在关注”切换栏" },
    { section: "home", key: "marker", label: "上次阅读线", options: ONOFF, show: ONOFF_SHOW, note: "在“正在关注”中标出上次停止阅读的位置" },
    { section: "home", key: "railLists", label: "侧栏显示列表", options: ONOFF, show: ONOFF_SHOW, note: "在左侧栏书签下方显示“列表”入口" },
    { section: "profiles", key: "banner", label: "个人页横幅", options: CHOICES.banner, show: { full: "完整", slim: "窄幅", off: "隐藏" }, note: "个人资料页顶部的背景横幅图" },
    { section: "profiles", key: "highlights", label: "亮点标签页", options: ONOFF, show: ONOFF_SHOW, note: "在个人资料页标签栏末尾显示“亮点”" },
    { section: "chat", key: "chat", label: "私信排版", options: CHOICES.chat, show: { stacked: "堆叠", bubbles: "气泡" }, note: "按发送者姓名堆叠排版，或左右气泡样式" },
    { section: "general", key: "enabled", label: "极简阅读模式", options: ONOFF, show: ONOFF_SHOW, note: "关闭后恢复 X 原貌（快捷键 ⌥⇧R / Alt+Shift+R）" }
  ];
  var MARK = '<svg viewBox="9 15 46 34" aria-hidden="true"><polygon points="17,15 24,15 47,49 40,49"/><polygon points="40,15 47,15 24,49 17,49"/><rect x="9" y="29.1" width="46" height="5.8"/></svg>';
  var X_LOGO = "M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z";
  function mountUi(d) {
    const host = document.createElement("x-minimal-ui");
    host.style.cssText = "all:initial;position:fixed;inset:0 auto auto 0;z-index:2147483000;";
    const root = host.attachShadow({ mode: false ? "open" : "closed" });
    root.innerHTML = `<style>${STYLE}</style>
    <nav class="rail" aria-label="极简阅读模式">
      <a class="mark" href="/home" data-go="/home" aria-label="X 主页"><svg class="x" viewBox="0 0 24 24" aria-hidden="true"><path d="${X_LOGO}"/></svg><span class="crumb">/ 主页</span></a>
      <div class="items"></div>
      <div class="gap"></div>
      <a href="#" data-act="write">发帖 <kbd>n</kbd></a>
      <a href="#" data-act="search">搜索 <kbd>/</kbd></a>
      <a href="#" data-act="tune">设置 <kbd>${navigator.platform.includes("Mac") ? "⌘" : "ctrl "}k</kbd></a>
      <div class="aside" hidden></div>
    </nav>
    <div class="toast" hidden></div>
    <div class="scrim" hidden>
      <div class="pal" role="dialog" aria-label="极简阅读模式命令面板">
        <label class="bar"><kbd>${navigator.platform.includes("Mac") ? "⌘" : "ctrl "}k</kbd><input spellcheck="false" autocomplete="off" placeholder="跳转、搜索、发帖或调整设置…"><span class="esc">esc</span></label>
        <div class="secs" hidden></div>
        <div class="list" role="listbox"></div>
        <div class="keys" hidden></div>
      </div>
    </div>`;
    document.documentElement.append(host);
    const $ = (q) => root.querySelector(q);
    const rail = $(".rail");
    const items = $(".items");
    const crumb = $(".crumb");
    const asideEl = $(".aside");
    const scrim = $(".scrim");
    const input = $("input");
    const list = $(".list");
    const pal = $(".pal");
    const secs = $(".secs");
    const keys = $(".keys");
    scrim.addEventListener(
      "wheel",
      (e) => {
        const overList = e.composedPath().includes(list) && list.scrollHeight > list.clientHeight + 1;
        if (!overList) e.preventDefault();
      },
      { passive: false }
    );
    const toastEl = $(".toast");
    let toastTimer = 0;
    function toast(msg, action) {
      toastEl.textContent = msg;
      if (action) {
        const b = document.createElement("button");
        b.type = "button";
        b.dataset.toastAction = "1";
        b.textContent = action.label;
        b.onclick = () => {
          clearTimeout(toastTimer);
          toastEl.hidden = true;
          action.run();
        };
        const dismiss = document.createElement("button");
        dismiss.type = "button";
        dismiss.dataset.toastDismiss = "1";
        dismiss.setAttribute("aria-label", "关闭提示");
        dismiss.textContent = "关闭";
        dismiss.onclick = () => {
          clearTimeout(toastTimer);
          toastEl.hidden = true;
        };
        toastEl.append(" · ", b, " · ", dismiss);
      }
      toastEl.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => toastEl.hidden = true, action ? action.duration ?? 1e4 : 4200);
    }
    for (const t of ["keydown", "keyup", "keypress"]) root.addEventListener(t, (e) => e.stopPropagation());
    let path2 = location.pathname;
    const meHandle = () => {
      const h = d.counts().me;
      return /^[A-Za-z0-9_]{1,15}$/.test(h) ? h : "";
    };
    function nav() {
      const c = d.counts();
      const me = meHandle();
      return [
        { label: "主页", path: "/home" },
        { label: "探索", path: "/explore" },
        { label: "通知", path: "/notifications", count: c.notifications },
        { label: "私信", path: "/i/chat", count: c.chat },
        // X folded bookmarks and likes into one "history" page; its tabs
        // live under several addresses, all of them this item.
        {
          label: "书签",
          path: "/i/bookmarks",
          also: new RegExp(`^/i/(bookmarks|history|saved)(/|$)|/bookmarks(/|$)${me ? `|^/${me}/likes/?$` : ""}`, "i")
        },
        ...me ? [
          ...d.settings().railLists ? [{ label: "列表", path: `/${me}/lists` }] : [],
          { label: "个人资料", path: `/${me}` }
        ] : []
      ];
    }
    function drawRail() {
      const all = nav();
      const current = all.filter((n) => path2 === n.path || n.path !== "/home" && path2.startsWith(n.path + "/") || !!n.also?.test(path2)).map((n) => ({ path: n.path, rank: n.also?.test(path2) ? 1e3 : n.path.length })).sort((a, b) => b.rank - a.rank)[0]?.path;
      items.innerHTML = all.map((n) => {
        const on2 = n.path === current;
        return `<a href="${esc(n.path)}" data-go="${esc(n.path)}" class="${on2 ? "on" : ""}">${n.label}${n.count ? `<span class="n">${esc(n.count)}</span>` : ""}</a>`;
      }).join("");
    }
    rail.addEventListener("click", (e) => {
      const a = e.target.closest("a");
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      if (a.dataset.go) d.go(a.dataset.go);
      else if (a.dataset.act === "write") d.write();
      else if (a.dataset.act === "search") open("");
      else if (a.dataset.act === "tune") open("", "tune");
    });
    asideEl.addEventListener("click", (e) => {
      if (e.target.closest("button")) d.reveal();
      asideEl.querySelector("button").textContent = document.documentElement.hasAttribute("data-rx-reveal") ? "收起" : "展开";
    });
    let sel = 0;
    let shown = [];
    let tuneOnly = false;
    let accountsOnly = false;
    let accountList = null;
    let accountAt = 0;
    let accountErr = "";
    let accountBusy = false;
    let people = [];
    let peopleTimer = 0;
    let peopleAsk = 0;
    const who = (q) => q.trim().replace(/^@/, "").trim();
    function askPeople() {
      clearTimeout(peopleTimer);
      const q = who(input.value);
      if (tuneOnly || accountsOnly || !q) {
        people = [];
        return;
      }
      const ask = ++peopleAsk;
      peopleTimer = window.setTimeout(() => {
        void d.people(q).then((list2) => {
          if (ask !== peopleAsk || scrim.hidden) return;
          people = list2;
          drawList();
        });
      }, 130);
    }
    const grokOwnsTranslate = () => document.documentElement.dataset.xGrokTranslatorReady === "1";
    const activeTune = () => grokOwnsTranslate() ? TUNE.filter((x) => x.key !== "translate") : TUNE;
    function commands(q) {
      if (accountsOnly) return accountCommands(q);
      const s = d.settings();
      const me = meHandle();
      const go = nav().map((n) => ({
        group: "go",
        label: n.label,
        hint: n.count ? n.count : n.path,
        run: () => d.go(n.path)
      }));
      const act = [
        { group: "do", label: "发帖", hint: "n", run: d.write },
        ...me ? [{ group: "do", label: "切换账号", hint: `@${me}`, note: "当前浏览器中已登录的账号", run: () => open("", "accounts") }] : []
      ];
      const debug = [
        { group: "debug", label: "measure lag (27s)", hint: "scroll as usual", run: () => {
          toast("measuring for about 27s. scroll and hover as usual; x will switch looks partway");
          void d.measure().then(toast, (e) => toast(`measure failed: ${e}`));
        } },
        { group: "debug", label: "send page structure", hint: "dev receiver", run: () => void d.capture("send").then(toast, (e) => toast(`send failed: ${e}`)) },
        { group: "debug", label: "check styles", hint: "what still looks like x", run: () => void d.check().then(toast, (e) => toast(`check failed: ${e}`)) },
        { group: "debug", label: "send the next popup", hint: "hover card, menu…", run: () => {
          toast("open a hover card or menu: it sends when it appears");
          void d.captureNext("send").then(toast, (e) => toast(`send failed: ${e}`));
        } },
        { group: "debug", label: "copy the next popup", hint: "hover card, menu…", run: () => {
          toast("open a hover card or menu: it is copied when it appears");
          void d.captureNext("copy").then(toast, (e) => toast(`copy failed: ${e}`));
        } },
        { group: "debug", label: "copy page structure", hint: "clipboard", run: () => void d.capture("copy").then(toast, (e) => toast(`capture failed: ${e}`)) },
        // For everyone, in every build: the same outline with all names, text and links removed. The first two
        // also open GitHub's issue form, filled in, to paste it into; the third only copies it.
        { group: "debug", label: "反馈页面问题", note: "复制当前页面结构摘要（已移除姓名、正文与链接）并打开 GitHub 反馈页", run: () => void d.report("page").then(toast, (e) => toast(`反馈失败：${e}`)) },
        { group: "debug", label: "反馈弹窗问题", note: "选择后打开菜单或悬浮卡片，自动生成脱敏反馈", run: () => {
          toast("请打开菜单或悬浮卡片，出现后将自动生成反馈");
          void d.report("popup").then(toast, (e) => toast(`反馈失败：${e}`));
        } },
        { group: "debug", label: "复制诊断摘要", note: "仅复制脱敏后的页面结构摘要，便于自行发送", run: () => void d.capture("report").then(toast, (e) => toast(`复制失败：${e}`)) }
      ];
      const tune = TUNE.map((t) => t.key === "translate" && grokOwnsTranslate() ? {
        group: "tune",
        label: t.label,
        section: t.section,
        hint: "打开 Grok 设置",
        note: "当前由 Grok 翻译管理，选择以打开 Grok 翻译设置",
        run: () => window.dispatchEvent(new CustomEvent("x-grok-translator:open-settings"))
      } : { group: "tune", label: t.label, key: t.key, options: t.options, note: t.note, section: t.section, show: t.show });
      if (true) debug.splice(0, debug.length - 3);
      const all = [...go, ...act, ...tune, ...debug];
      const query = q.trim().toLowerCase();
      if (!query && tuneOnly) return [...tune, ...debug];
      if (!query) return s.enabled ? all : [...tune.filter((t) => t.key === "enabled"), ...go, ...act, ...tune.filter((t) => t.key !== "enabled"), ...debug];
      const hits = all.filter((c) => c.label.toLowerCase().includes(query) || c.group.startsWith(query) || (GROUP_LABELS[c.group] ?? "").includes(query) || !!c.section?.startsWith(query) || (c.section ? (SECTION_LABELS[c.section] ?? "").includes(query) : false) || !!c.note?.toLowerCase().includes(query) || !!c.options?.some((o) => (c.show?.[o] ?? o).toLowerCase().includes(query)));
      if (tuneOnly) return hits.filter((c) => c.group === "tune" || c.group === "debug");
      const isTuneQuery = query === "tune" || query === "设置";
      const folk = (isTuneQuery ? [] : people).map((p) => ({ group: "people", label: p.name, hint: p.note, person: p, run: () => d.go(`/${p.handle}`) }));
      const find = !isTuneQuery && who(q) ? [{ group: "do", label: `在 X 搜索“${q.trim()}”`, hint: "↵", run: () => d.search(q.trim()) }] : [];
      if (query.startsWith("@")) return [...folk, ...find];
      const named = hits.filter((c) => c.label.startsWith(query));
      const rest = hits.filter((c) => !named.includes(c));
      return [...named, ...rest.filter((c) => c.group === "go" || c.group === "do"), ...folk, ...rest.filter((c) => c.group !== "go" && c.group !== "do"), ...find];
    }
    function value(c) {
      const v = d.settings()[c.key];
      return typeof v === "boolean" ? v ? "on" : "off" : String(v);
    }
    function defVal(c) {
      const v = DEFAULTS[c.key];
      return typeof v === "boolean" ? v ? "on" : "off" : String(v);
    }
    function set(c, opt) {
      const cur = d.settings()[c.key];
      d.save({ [c.key]: typeof cur === "boolean" ? opt === "on" : opt });
      scrim.classList.add("peek");
      armed = false;
      drawList();
    }
    function loadAccounts(force = false) {
      if (accountBusy || !force && accountList && Date.now() - accountAt < 3e4) return;
      accountBusy = true;
      accountErr = "";
      drawList();
      void d.accounts().then(
        (list2) => {
          accountList = list2;
          accountAt = Date.now();
        },
        (e) => {
          accountErr = e instanceof Error ? e.message : String(e);
        }
      ).finally(() => {
        accountBusy = false;
        if (!scrim.hidden && accountsOnly) drawList();
      });
    }
    function useAccount(a) {
      close();
      toast(`正在切换到 @${a.handle}…`);
      void d.switchTo(a.id).then(
        () => location.assign("/home"),
        (e) => toast(`切换 @${a.handle} 失败：${e instanceof Error ? e.message : String(e)}`, {
          label: "重试",
          run: () => useAccount(a)
        })
      );
    }
    function accountCommands(q) {
      const query = q.trim().toLowerCase();
      const out = [];
      if (accountList) {
        const rows = [...accountList].filter((a) => !query || a.name.toLowerCase().includes(query) || a.handle.toLowerCase().includes(query)).sort((a, b) => Number(b.current) - Number(a.current));
        out.push(...rows.map((a) => ({
          group: "accounts",
          label: a.name,
          hint: a.current ? "当前账号" : "",
          still: a.current,
          person: { handle: a.handle, name: a.name, avatar: a.avatar, verified: a.verified, note: "" },
          run: a.current ? void 0 : () => useAccount(a)
        })));
        if (query && !rows.length) out.push({ group: "accounts", label: "没有匹配的账号", still: true });
      } else if (accountBusy) {
        out.push({ group: "accounts", label: "正在获取账号列表…", still: true });
      } else if (accountErr) {
        out.push({
          group: "accounts",
          label: "无法获取账号列表 · 点击重试",
          hint: "重试",
          note: accountErr,
          keepOpen: true,
          run: () => loadAccounts(true)
        });
      }
      const more = [
        { group: "accounts", label: "添加已有账号", note: "登录另一个账号", run: () => d.go("/i/flow/login") },
        { group: "accounts", label: "管理账号", note: "打开 X 原生账号管理", run: () => d.go("/account/switch") }
      ].filter((c) => !query || c.label.toLowerCase().includes(query) || !!c.note?.toLowerCase().includes(query));
      return [...out, ...more];
    }
    let armed = false;
    let litSec = "";
    let secHold = 0;
    function drawFixed() {
      const bare = tuneOnly && !input.value.trim();
      secs.hidden = !bare;
      keys.hidden = !tuneOnly;
      if (bare) {
        const names = [...new Set(TUNE.map((x) => x.section))];
        if (!names.includes(litSec)) litSec = names[0];
        secs.innerHTML = names.map((n) => `<span data-sec="${n}" class="${n === litSec ? "on" : ""}">${SECTION_LABELS[n] ?? n}</span>`).join("");
      }
      if (tuneOnly) {
        const s = d.settings();
        const n = activeTune().filter((x) => s[x.key] !== DEFAULTS[x.key]).length;
        keys.innerHTML = `<span>↑↓ 移动 · ←→ 切换 · esc 关闭</span>${n ? `<u data-resetall>${armed ? `确认重置 ${n} 项设置？` : "全部重置"}</u>` : ""}`;
      }
    }
    const secTop = (g) => g.offsetTop - list.offsetTop;
    secs.addEventListener("click", (e) => {
      const name = e.target.closest("[data-sec]")?.dataset.sec;
      if (!name) return;
      const i = shown.findIndex((c) => c.section === name);
      if (i >= 0) sel = i;
      litSec = name;
      secHold = Date.now() + 300;
      drawList();
      const g = list.querySelector(`.g[data-sec="${name}"]`);
      if (g) list.scrollTop = secTop(g);
      input.focus();
    });
    list.addEventListener("scroll", () => {
      if (secs.hidden || Date.now() < secHold) return;
      let cur = "";
      for (const g of list.querySelectorAll(".g[data-sec]")) if (secTop(g) <= list.scrollTop + 12) cur = g.dataset.sec;
      if (list.scrollTop + list.clientHeight >= list.scrollHeight - 2) cur = TUNE[TUNE.length - 1].section;
      if (!cur || cur === litSec) return;
      litSec = cur;
      for (const el of secs.children) el.classList.toggle("on", el.dataset.sec === cur);
    }, { passive: true });
    keys.addEventListener("click", (e) => {
      if (!e.target.closest("[data-resetall]")) return;
      if (!armed) {
        armed = true;
        drawFixed();
        return;
      }
      armed = false;
      d.save(Object.fromEntries(activeTune().map((x) => [x.key, DEFAULTS[x.key]])));
      scrim.classList.add("peek");
      drawList();
      input.focus();
    });
    function step(c, dir) {
      const o = c.options;
      set(c, o[(o.indexOf(value(c)) + dir + o.length) % o.length] ?? o[0]);
    }
    function lit(label) {
      const q = input.value.trim().toLowerCase();
      const at = q ? label.toLowerCase().indexOf(q) : -1;
      return at < 0 ? esc(label) : `${esc(label.slice(0, at))}<mark>${esc(label.slice(at, at + q.length))}</mark>${esc(label.slice(at + q.length))}`;
    }
    function drawList() {
      shown = commands(input.value);
      drawFixed();
      sel = Math.min(sel, Math.max(0, shown.length - 1));
      let last = "";
      list.innerHTML = shown.map((c, i) => {
        const title = c.section ? `设置 · ${SECTION_LABELS[c.section] ?? c.section}` : GROUP_LABELS[c.group] ?? c.group;
        const head = title !== last ? `<div class="g"${c.section ? ` data-sec="${c.section}"` : ""}>${title}</div>` : "";
        last = title;
        const chg = !!c.options && value(c) !== defVal(c);
        const right = c.options ? `${chg ? '<u class="rs" data-reset>重置</u>' : ""}<span class="seg">${c.options.map((o) => `<span data-opt="${o}" class="${o === value(c) ? "on" : ""}">${c.show?.[o] ?? o}</span>`).join("")}</span>` : `<span class="hint">${esc(String(c.hint ?? ""))}</span>`;
        const face = c.person ? c.person.avatar ? `<img class="av" src="${esc(c.person.avatar)}" alt="" width="24" height="24">` : '<span class="av"></span>' : "";
        const lab = c.person ? `<span class="who"><b>${esc(c.label)}</b>${c.person.verified && d.settings().badges !== "hide" ? `<svg class="vf${d.settings().badges === "blue" ? " blue" : ""}" viewBox="0 0 24 24" role="img" aria-label="已认证"><path d="${VERIFIED}"/></svg>` : ""}<span>@${esc(c.person.handle)}</span></span>` : `<span class="lab"><span class="nm"><span>${lit(c.label)}</span>${chg ? '<i class="dot" aria-label="已修改"></i>' : ""}</span>${c.note ? `<small>${esc(c.note)}</small>` : ""}</span>`;
        return `${head}<div class="it ${c.person ? "pp " : ""}${c.still ? "still " : ""}${i === sel ? "sel" : ""}" data-i="${i}" role="option">${face}${lab}${right}</div>`;
      }).join("");
      const qLower = input.value.trim().toLowerCase();
      const about = tuneOnly || qLower === "tune" || qLower === "设置";
      list.insertAdjacentHTML("beforeend", about ? `<div class="foot"><span>极简阅读模式 ${VERSION}</span><a href="/codycollier" data-foot>原作者 @codycollier</a></div>` : `<div class="foot"><button class="logo" data-tune aria-label="极简阅读模式：打开设置" title="极简阅读模式">${MARK}</button></div>`);
      list.querySelector(".sel")?.scrollIntoView({ block: "nearest" });
    }
    function open(q, focus) {
      scrim.hidden = false;
      input.value = q;
      input.placeholder = focus === "tune" ? "输入关键词查找设置…" : focus === "accounts" ? "切换账号…" : "跳转、搜索、发帖或调整设置…";
      tuneOnly = focus === "tune";
      accountsOnly = focus === "accounts";
      pal.classList.toggle("tune", tuneOnly);
      scrim.classList.remove("peek");
      armed = false;
      litSec = "";
      sel = 0;
      people = [];
      askPeople();
      drawList();
      if (accountsOnly) loadAccounts();
      requestAnimationFrame(() => input.focus());
    }
    function close() {
      scrim.hidden = true;
      input.blur();
    }
    input.addEventListener("input", () => {
      sel = 0;
      askPeople();
      drawList();
    });
    input.addEventListener("keydown", (e) => {
      const c = shown[sel];
      if (e.key === "Escape") close();
      else if (e.key === "ArrowDown") sel = Math.min(sel + 1, shown.length - 1);
      else if (e.key === "ArrowUp") sel = Math.max(sel - 1, 0);
      else if (c?.options && (e.key === "ArrowRight" || e.key === "ArrowLeft")) step(c, e.key === "ArrowRight" ? 1 : -1);
      else if (e.key === "Enter" && c) {
        if (c.options) step(c, 1);
        else if (c.run) {
          if (!c.keepOpen) close();
          c.run();
        }
      } else return;
      e.preventDefault();
      drawList();
    });
    list.addEventListener("mousemove", (e) => {
      const it = e.target.closest(".it");
      if (!it) return;
      const i = Number(it.dataset.i);
      if (i === sel) return;
      list.querySelector(".sel")?.classList.remove("sel");
      it.classList.add("sel");
      sel = i;
    });
    list.addEventListener("click", (e) => {
      const t = e.target;
      if (t.closest("[data-foot]")) {
        e.preventDefault();
        close();
        d.go("/codycollier");
        return;
      }
      if (t.closest("[data-tune]")) {
        open("", "tune");
        return;
      }
      const it = t.closest(".it");
      if (!it) return;
      const c = shown[Number(it.dataset.i)];
      if (!c) return;
      const opt = t.closest("[data-opt]")?.dataset.opt;
      if (c.options && t.closest("[data-reset]")) set(c, defVal(c));
      else if (c.options) opt ? set(c, opt) : step(c, 1);
      else if (c.run) {
        if (!c.keepOpen) close();
        c.run();
        if (c.keepOpen) input.focus();
      }
    });
    scrim.addEventListener("mousedown", (e) => {
      if (e.target === scrim) close();
    });
    addEventListener(
      "keydown",
      (e) => {
        if (hasCompanionOverlayOpen()) {
          return;
        }
        const k = e.key.toLowerCase();
        if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && k === "k") {
          e.preventDefault();
          e.stopImmediatePropagation();
          scrim.hidden ? open("") : close();
        } else if (k === "/" && !e.metaKey && !e.ctrlKey && !e.altKey && !isEditableTarget(e) && d.settings().enabled) {
          e.preventDefault();
          e.stopImmediatePropagation();
          open("");
        }
      },
      true
    );
    return {
      update(s) {
        host.toggleAttribute("data-off", !s.enabled);
        rail.hidden = !s.enabled;
        drawRail();
        if (!scrim.hidden) drawList();
      },
      route(p, route) {
        path2 = p;
        host.dataset.route = route;
        const segs = p.split("/").filter(Boolean);
        const CRUMB_MAP = { home: "主页", explore: "探索", notifications: "通知", chat: "私信", messages: "私信", bookmarks: "书签", history: "书签", saved: "书签", lists: "列表" };
        const seg0 = segs[0] === "i" ? segs[1] ?? "" : segs[0] ?? "home";
        crumb.textContent = route === "status" ? `/ ${segs[0]} / 帖子` : route === "profile" ? `/ ${segs.join(" / ")}` : `/ ${CRUMB_MAP[seg0] ?? seg0}`;
        asideEl.hidden = true;
        drawRail();
      },
      modal(open2) {
        host.toggleAttribute("data-modal", open2);
      },
      railRight() {
        return rail.getBoundingClientRect().right;
      },
      toast,
      scrolling(on2) {
        host.toggleAttribute("data-scrolling", on2);
      },
      aside(n, isShown) {
        const parts = [n.grok && `${n.grok} 条 @grok`, n.emoji && `${n.emoji} 条纯表情`].filter(Boolean);
        asideEl.hidden = !parts.length;
        asideEl.innerHTML = `<span>已折叠</span><span>${parts.join(" · ")}</span><button type="button">${isShown ? "收起" : "展开"}</button>`;
      },
      openTune() {
        open("", "tune");
      }
    };
  }
  function esc(s) {
    return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  }
  var STYLE = `
:host {
  color-scheme: inherit;
  --rx-sans: system-ui, sans-serif;
  --rx-mono: ui-monospace, monospace;
  --rx-sys: var(--rx-sans);
  --rx-ease: cubic-bezier(0.2, 0.8, 0.2, 1);
  --rx-fast: 120ms;
  --rx-slow: 240ms;
}
:host([data-off]) {
  --rx-bg: #ffffff;
  --rx-surface: #ffffff;
  --rx-surface-2: #f2f2ef;
  --rx-ink: #151514;
  --rx-ink-2: #62615c;
  --rx-ink-3: #8a8983;
  --rx-line: #e9e8e4;
  --rx-line-2: #d9d8d3;
  --rx-hover: rgba(21, 21, 20, 0.045);
  --rx-accent: #f2541b;
  --rx-shadow: 0 18px 50px rgba(17, 17, 17, 0.12), 0 2px 8px rgba(17, 17, 17, 0.05);
  --rx-elev: var(--rx-surface);
  --rx-glass: var(--rx-elev);
  --rx-glass-filter: none;
  --rx-glass-edge: inset 0 0 0 1px color-mix(in srgb, var(--rx-ink) 9%, transparent), inset 0 1px 0 color-mix(in srgb, var(--rx-ink) 6%, transparent);
}
@media (prefers-color-scheme: dark) {
  :host([data-off]) {
    --rx-bg: #0d0d0d;
    --rx-surface: #151515;
    --rx-surface-2: #1c1c1c;
    --rx-ink: #ecebe8;
    --rx-ink-2: #9a9a96;
    --rx-ink-3: #74746f;
    --rx-line: #222222;
    --rx-line-2: #333333;
    --rx-hover: rgba(255, 255, 255, 0.04);
    --rx-accent: #ff6b3d;
    --rx-shadow: 0 18px 50px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(255, 255, 255, 0.04);
    --rx-elev: color-mix(in srgb, var(--rx-ink) 5.5%, var(--rx-bg));
    --rx-glass: var(--rx-elev);
  }
}
* { box-sizing: border-box; }
a { color: inherit; text-decoration: none; }
kbd { font: inherit; color: var(--rx-ink-3); }
[hidden] { display: none !important; }

.rail {
  position: fixed;
  /* The logo's line shares a center with X's page header (53px, given 20px
   * of air on top in classic.css): header center 20 + 26.5 = 46.5px, logo
   * row 32 + 29 / 2 = 46.5px. The row has a fixed height: with only an icon
   * in it, it shrank to the icon and sat 5px high. */
  top: 32px;
  left: max(28px, calc(50vw - 320px - 236px));
  width: 176px;
  display: flex; flex-direction: column;
  font: 400 var(--rx-rail, 13.5px)/28px var(--rx-sys);
  color: var(--rx-ink-2);
  -webkit-font-smoothing: antialiased;
}
@media (max-width: 999px) { .rail { display: none; } }
.rail a { display: flex; justify-content: space-between; align-items: baseline; transition: color var(--rx-fast) var(--rx-ease); }
.rail a:hover, .rail a.on { color: var(--rx-ink); }
/* The dot: bottom on the baseline, lifted so its middle is 0.31em up (where every x–minimal dot sits;
 * see the liked dot in classic.css). It takes no room: the margins put it 14px left of the word. */
.rail a.on { justify-content: flex-start; }
.rail a.on .n { margin-inline-start: auto; }
.rail a.on::before { content: ''; flex: none; align-self: baseline; margin-inline: -14px 10px; transform: translateY(calc(2px - 0.31em)); width: 4px; height: 4px; border-radius: 50%; background: var(--rx-ink); }
.rail .n { color: var(--rx-ink); font-variant-numeric: tabular-nums; }
.rail .mark { justify-content: flex-start; gap: 10px; align-items: center; margin-bottom: 30px; color: var(--rx-ink); height: 29px; }
.rail .mark .x { width: 19px; height: 19px; fill: currentColor; flex: none; }
.rail .mark .crumb { display: none; color: var(--rx-ink-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 150px; }
.rail .gap { height: 20px; }
:host([data-route='media']) .rail, :host([data-modal]) .rail { display: none; }
.rail { transition: opacity var(--rx-slow) var(--rx-ease); }
.toast { position: fixed; left: 50%; bottom: 28px; z-index: 10; transform: translateX(-50%); padding: 10px 16px; border-radius: 999px; background: var(--rx-glass, #111); backdrop-filter: var(--rx-glass-filter); -webkit-backdrop-filter: var(--rx-glass-filter); color: var(--rx-ink, #fff); border: 0; font: 400 13px/16px var(--rx-sys); box-shadow: var(--rx-shadow); animation: rise-t .22s var(--rx-ease); box-shadow: var(--rx-glass-edge), var(--rx-shadow); white-space: nowrap; max-width: calc(100vw - 32px); overflow: hidden; text-overflow: ellipsis; }
.toast button { all: unset; cursor: pointer; color: var(--rx-ink); text-decoration: underline; text-underline-offset: 3px; text-decoration-color: var(--rx-line-2); }
@keyframes rise-t { from { opacity: 0; transform: translate(-50%, 8px); } }
.rail .aside { margin-top: 22px; padding-top: 12px; border-top: 1px solid var(--rx-line); display: flex; flex-direction: column; line-height: 20px; color: var(--rx-ink-3); }
.rail .aside span:nth-child(2) { color: var(--rx-ink-2); }
.rail .aside button { all: unset; cursor: pointer; color: var(--rx-ink); text-decoration: underline; text-underline-offset: 3px; text-decoration-color: var(--rx-line-2); width: fit-content; }

.scrim {
  position: fixed; inset: 0; width: 100vw; height: 100vh;
  background: color-mix(in srgb, var(--rx-bg, #f7f7f5) 55%, transparent);
  backdrop-filter: blur(3px);
  animation: in .14s ease-out;
}
.pal {
  position: absolute; left: 50%; top: 11vh; width: min(620px, calc(100vw - 32px)); transform: translateX(-50%);
  background: var(--rx-glass, var(--rx-surface, #fff)); color: var(--rx-ink, #111);
  backdrop-filter: var(--rx-glass-filter); -webkit-backdrop-filter: var(--rx-glass-filter);
  border: 0; border-radius: 12px;
  box-shadow: var(--rx-glass-edge), var(--rx-shadow);
  overflow: hidden;
  font: 400 14px/20px var(--rx-sans);
  -webkit-font-smoothing: antialiased;
  animation: rise .18s cubic-bezier(.2,.8,.2,1);
}
.bar { display: flex; align-items: center; gap: 12px; height: 56px; padding: 0 18px; border-bottom: 1px solid var(--rx-line); }
.bar kbd, .bar .esc { font: 400 11px/1 var(--rx-sys); color: var(--rx-ink-3); }
.bar kbd { border: 1px solid var(--rx-line-2); border-radius: 3px; padding: 5px 6px 6px; text-box: trim-both cap alphabetic; }
input { all: unset; flex: 1; font: 400 17px/24px var(--rx-sans); letter-spacing: -0.01em; color: var(--rx-ink); caret-color: var(--rx-accent); }
input::placeholder { color: var(--rx-ink-3); }
/* The scrollbar has its own lane (it used to sit over the option chips) and is a thin gray line, not the system's. */
/* contain: reaching the end of the list must not hand the wheel on to the feed behind the palette. */
.list { max-height: min(62vh, 560px); overflow-y: auto; overscroll-behavior: contain; padding: 4px 0 8px; scrollbar-width: thin; scrollbar-color: var(--rx-line-2, #d4d2ca) transparent; scrollbar-gutter: stable; }
.foot { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 4px 16px; margin-top: 14px; padding: 14px 18px 8px; border-top: 1px solid var(--rx-line); font: 400 12px/16px var(--rx-sys); color: var(--rx-ink-3); }
.foot a { color: var(--rx-ink-2); text-decoration: none; cursor: pointer; transition: color .06s; }
.foot a:hover { color: var(--rx-ink); text-decoration: underline; text-underline-offset: 3px; }
.foot .logo { all: unset; display: flex; align-items: center; height: 16px; cursor: pointer; color: var(--rx-ink-3); transition: color .06s; }
.foot .logo:hover, .foot .logo:focus-visible { color: var(--rx-ink); }
.foot .logo svg { width: 15px; height: 11px; fill: currentColor; }
.g { padding: 12px 18px 4px; font: 400 12px/16px var(--rx-sys); color: var(--rx-ink-3); }
.it { display: flex; justify-content: space-between; align-items: center; gap: 16px; min-height: 38px; padding: 0 18px; cursor: pointer; transition: background-color .06s; }
.it.sel { background: var(--rx-hover); }
.it.pp { justify-content: flex-start; gap: 10px; }
.it.pp .hint { margin-inline-start: auto; flex: none; }
.av { flex: none; width: 24px; height: 24px; border-radius: 50%; background: var(--rx-surface-2, var(--rx-hover)); object-fit: cover; }
.who { display: flex; align-items: baseline; gap: 6px; min-width: 0; white-space: nowrap; overflow: hidden; }
.who b { font-weight: 500; overflow: hidden; text-overflow: ellipsis; }
.who > span { color: var(--rx-ink-3); font-size: 12.5px; flex: none; }
.vf { flex: none; align-self: center; width: 14px; height: 14px; fill: var(--rx-ink); margin-inline-start: -2px; }
.vf.blue { fill: #1d9bf0; }
.it:active { background: color-mix(in srgb, var(--rx-ink) 10%, transparent); }
.it:has(.seg) { cursor: pointer; }
.it:has(.seg):active { background: var(--rx-hover); }
.it.still { cursor: default; }
.it.still .hint::after { content: none; }
.lab { display: flex; flex-direction: column; gap: 3px; min-width: 0; padding: 9px 0; }
.lab small { font: 400 11.5px/1.35 var(--rx-sys); color: var(--rx-ink-3); }
.it .seg { flex: none; }
.hint { font: 400 12.5px/1 var(--rx-sys); color: var(--rx-ink-3); transition: color .06s; }
.it.sel .hint { color: var(--rx-ink-2); }
.hint::after { content: '↵'; margin-inline-start: 10px; color: transparent; }
.it.sel .hint::after { color: var(--rx-ink-3); }
/* Options are small buttons: a filled chip for the one in force, a lighter
 * chip under the pointer, and a visible press. */
.seg { display: flex; gap: 2px; font: 400 12.5px/1 var(--rx-sys); margin-inline-end: -8px; }
/* The chip's box is trimmed to the word's capital height and baseline (text-box), so it centers by the letters
 * themselves, not by the font's built-in space above and below, which differs from San Francisco to Segoe to
 * Inter: a padding nudge that centered it on one system sank it on another. One px more below than above lifts
 * the word half a px, so plain lowercase words (sans) and ones with tall letters (dark, 14) balance. */
.seg span { color: var(--rx-ink-3); cursor: pointer; padding: 7px 8px 8px; text-box: trim-both cap alphabetic; border-radius: 4px; transition: background-color .06s, color .06s; }
.seg span:hover { color: var(--rx-ink); background: color-mix(in srgb, var(--rx-ink) 7%, transparent); }
.seg span:active { background: color-mix(in srgb, var(--rx-ink) 16%, transparent); transform: translateY(0.5px); }
.seg span.on { color: var(--rx-ink); background: color-mix(in srgb, var(--rx-ink) 12%, transparent); font-weight: 500; }
.scrim { transition: background-color .2s ease-out, backdrop-filter .2s ease-out; }
.scrim.peek { background: transparent; backdrop-filter: none; }
/* Tune is taller (most settings without scrolling), and centered like the
 * palette at every width. */
.pal.tune { top: 7vh; }
.pal.tune .list { max-height: calc(86vh - 56px - 38px - 41px); }
.secs { display: flex; gap: 18px; height: 38px; align-items: center; padding: 0 18px; border-bottom: 1px solid var(--rx-line); font: 400 12.5px/1 var(--rx-sys); color: var(--rx-ink-3); }
.secs span { cursor: pointer; padding: 6px 0; transition: color .06s; }
.secs span:hover, .secs span.on { color: var(--rx-ink); }
.keys { display: flex; justify-content: space-between; align-items: center; height: 41px; padding: 0 18px; border-top: 1px solid var(--rx-line); font: 400 11.5px/1 var(--rx-sys); color: var(--rx-ink-3); }
.keys u, .rs { text-decoration: none; cursor: pointer; transition: color .06s; }
.keys u { color: var(--rx-ink-2); }
.keys u:hover, .rs:hover { color: var(--rx-ink); }
.pal.tune .foot { margin-top: 6px; }
.nm { display: flex; align-items: baseline; gap: 7px; }
.dot { flex: none; width: 4px; height: 4px; border-radius: 50%; background: var(--rx-ink); transform: translateY(calc(2px - 0.31em)); }
.rs { flex: none; margin-inline-start: auto; margin-inline-end: -6px; font: 400 12px/1 var(--rx-sys); color: var(--rx-ink-3); visibility: hidden; }
.it.sel .rs { visibility: visible; }
mark { background: none; color: inherit; text-decoration: underline; text-underline-offset: 3px; text-decoration-color: var(--rx-ink-3); }
@keyframes in { from { opacity: 0; } }
@keyframes rise { from { opacity: 0; transform: translate(-50%, 6px) scale(.99); } }
@media (prefers-reduced-motion: reduce) { .scrim, .pal { animation: none; } }
`;

  // entrypoints/x.content/capture.ts
  var PAGE = {
    home: "home",
    status: "a post",
    profile: "a profile",
    explore: "explore or search",
    notifications: "notifications",
    chat: "chat",
    bookmarks: "bookmarks",
    settings: "settings",
    grok: "grok",
    media: "the photo or video viewer",
    modal: "a dialog"
  };
  function issueUrl(ctx, kind) {
    let home = "https://github.com/os6/x-minimal";
    let version = "?";
    try {
      const m = __rxBrowser.runtime.getManifest();
      if (m.homepage_url?.startsWith("https://github.com/")) home = m.homepage_url.replace(/\/$/, "");
      version = m.version;
    } catch {
    }
    const page = kind === "popup" ? "a menu, hover card or popup" : PAGE[ctx.route] ?? "another page";
    const where = `${page} (${ctx.app === "classic" ? "X's classic app" : ctx.app === "next" ? "X's new app" : "X's app not detected"})`;
    const browserName = /(Firefox|Edg|OPR|Chrome)\/(\d+)/.exec(navigator.userAgent);
    const os = /Mac/.test(navigator.platform) ? "macOS" : /Win/.test(navigator.platform) ? "Windows" : /Linux/.test(navigator.platform) ? "Linux" : navigator.platform;
    const q = new URLSearchParams({
      template: "bug.yml",
      title: `[${page}] `,
      page: where,
      version,
      browser: `${browserName ? `${{ Firefox: "Firefox", Edg: "Edge", OPR: "Opera", Chrome: "Chrome" }[browserName[1]]} ${browserName[2]}` : "unknown"} on ${os}`
    });
    return `${home}/issues/new?${q}`;
  }
  var SKIP = /* @__PURE__ */ new Set(["SCRIPT", "STYLE", "NOSCRIPT", "LINK", "META", "TEMPLATE", "X-MINIMAL-UI"]);
  var ROWS = "LI";
  var MAX_ROWS = 8;
  var MAX_LINES = 7e3;
  var REPORT_ROWS = 4;
  var REPORT_CHARS = 5e4;
  var redact = false;
  async function capture(ctx, mode = "copy") {
    redact = mode === "report";
    const lines = [];
    const h = document.documentElement;
    if (redact) {
      let version = "?";
      try {
        version = __rxBrowser.runtime.getManifest().version;
      } catch {
      }
      const ua = /(Firefox|Edg|OPR|Chrome)\/[\d.]+/.exec(navigator.userAgent)?.[0] ?? "browser";
      lines.push(`x-minimal report · v${version} · ${ua} · ${navigator.platform} · names, text and links removed`, `settings ${JSON.stringify(ctx.settings)}`);
    }
    lines.push(
      `x-minimal capture · ${redact ? safePath(location.pathname) : location.pathname.replace(/\d{6,}/g, "#")} · app=${ctx.app} route=${ctx.route} · ${innerWidth}x${innerHeight}`,
      `html ${attrs(h)}`,
      `body bg=${getComputedStyle(document.body).backgroundColor}`,
      ""
    );
    const layers = ["layers", document.getElementById("layers")];
    const roots = [
      // In a report the layers (menus, hover cards, dialogs) come first: if the outline is cut, they survive.
      ...redact ? [layers] : [],
      ["nav", document.querySelector('header[role="banner"], [data-rx-navcol]')],
      ["main", document.querySelector("main")],
      ["aside", document.querySelector('[data-testid="sidebarColumn"], main ~ aside')],
      ...redact ? [] : [layers]
    ];
    for (const [name, el] of roots) {
      if (!el) continue;
      lines.push(`── ${name} ──`);
      walk(el, 0, lines);
      lines.push("");
    }
    let text = lines.slice(0, MAX_LINES).join("\n") + (lines.length > MAX_LINES ? `
… cut at ${MAX_LINES} lines` : "");
    if (redact && text.length > REPORT_CHARS) text = text.slice(0, text.lastIndexOf("\n", REPORT_CHARS)) + `
… cut at ${REPORT_CHARS} characters, to fit a GitHub issue`;
    const kbs = Math.round(text.length / 1024);
    if (mode === "send") {
      const name = `${ctx.app ?? "x"}-${ctx.route || "page"}`;
      let res;
      try {
        res = await __rxBrowser.runtime.sendMessage({ type: "rx:send", name, text });
      } catch (e) {
        if (/context invalidated/i.test(String(e))) return "x–minimal was updated: reload this tab (⌘r), then send again";
        throw e;
      }
      return res?.ok ? `sent ${kbs} KB to the receiver as ${name}` : `send failed (${res?.error ?? "no answer"}). is the receiver running?`;
    }
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
    }
    if (!copied) {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
      a.download = `x-minimal-capture-${ctx.route || "page"}.txt`;
      a.click();
    }
    const kb = Math.round(text.length / 1024);
    if (redact) return copied ? `已复制 ${kb} KB 脱敏诊断摘要（已移除姓名与正文），请粘贴到问题反馈中` : `已保存 ${kb} KB 脱敏诊断摘要为文件（已移除姓名与正文）`;
    return copied ? `已复制 ${kb} KB 页面结构` : `已保存 ${kb} KB 文件`;
  }
  function walk(el, depth, out) {
    if (out.length > MAX_LINES || SKIP.has(el.tagName)) return;
    const chain = [];
    let cur = el;
    while (isPlain(cur) && cur.children.length === 1 && !ownText(cur)) {
      chain.push(tag(cur));
      cur = cur.children[0];
    }
    const pad = "  ".repeat(depth);
    const tx = ownText(cur);
    out.push(`${pad}${chain.length ? chain.join(" › ") + " › " : ""}${tag(cur)}${attrs(cur) ? " " + attrs(cur) : ""}${tx ? ` "${tx}"` : ""}`);
    const name = cur.tagName.toLowerCase();
    if (name === "svg" || name === "img" || name === "video" || name === "canvas") return;
    if (cur.shadowRoot) {
      out.push(`${pad}  #shadow-root`);
      let srows = 0;
      for (const c of cur.shadowRoot.children) if (!SKIP.has(c.tagName) && ++srows <= 40) walk(c, depth + 2, out);
    }
    const msgs = [...cur.children].filter((c) => c.hasAttribute("data-dm-item-key") || !!c.querySelector(":scope > [data-dm-item-key]"));
    if (msgs.length > 12) {
      out.push(`${pad}  … ${msgs.length - 12} earlier messages`);
      for (const c of [...cur.children]) if (!msgs.includes(c) || msgs.indexOf(c) >= msgs.length - 12) walk(c, depth + 1, out);
      return;
    }
    let rows = 0;
    let skipped = 0;
    for (const c of cur.children) {
      const isRow = c.tagName === ROWS || c.getAttribute("data-testid") === "cellInnerDiv" || !!c.querySelector(":scope > [data-inbox-row]");
      if (isRow && ++rows > (redact ? REPORT_ROWS : MAX_ROWS)) {
        skipped++;
        continue;
      }
      walk(c, depth + 1, out);
    }
    if (skipped) out.push(`${pad}  … ${skipped} more rows`);
  }
  function tag(el) {
    const t = el.tagName.toLowerCase();
    const cls = typeof el.className === "string" ? el.className.trim() : "";
    if (!cls) return t;
    const parts = cls.split(/\s+/);
    const keep = parts[0]?.startsWith("css-") ? parts.slice(0, redact ? 3 : 6) : parts.slice(0, redact ? 8 : 14);
    return `${t}.${keep.join(".")}${parts.length > keep.length ? "…" : ""}`;
  }
  function attrs(el) {
    const out = [];
    for (const a of el.attributes) {
      const n = a.name;
      if (n === "class" || n === "style" || n === "src" || n === "srcset" || n === "d" || n === "viewBox" || n === "xmlns") continue;
      if (!(n === "id" || n === "role" || n === "href" || n === "type" || n === "dir" || n === "tabindex" || n === "alt" || n.startsWith("data-") || n.startsWith("aria-"))) continue;
      let v = a.value.replace(/\s+/g, " ");
      if (redact) {
        out.push(v === "" ? n : `${n}=${JSON.stringify(safeValue(n, v))}`);
        continue;
      }
      if (n === "href") v = v.replace(/^https?:\/\/(x|twitter)\.com/, "").replace(/\d{6,}/g, "#").replace(/\?.*/, "?…");
      if (n === "id" && /^(_R_|base-ui|id__)/.test(v)) v = "…";
      if (v.length > 48) v = v.slice(0, 48) + "…";
      out.push(v === "" ? n : `${n}=${JSON.stringify(v)}`);
    }
    return out.join(" ");
  }
  function isPlain(el) {
    if (el.tagName !== "DIV" && el.tagName !== "SPAN") return false;
    for (const a of el.attributes) if (a.name !== "class" && a.name !== "style" && a.name !== "dir") return false;
    return true;
  }
  function ownText(el) {
    let t = "";
    for (const n of el.childNodes) if (n.nodeType === Node.TEXT_NODE) t += n.textContent ?? "";
    t = t.replace(/\s+/g, " ").trim();
    if (redact) return t ? `‹${t.length}›` : "";
    return t.length > 40 ? t.slice(0, 40) + "…" : t;
  }
  var SAFE = /^(role|type|dir|tabindex|data-slot|data-state|data-theme|data-index|data-side|data-icon|data-active|data-selected|data-send-status|aria-(selected|expanded|hidden|haspopup|disabled|checked|modal|level|live|orientation|current|atomic|relevant))$/;
  var SYSTEM = /* @__PURE__ */ new Set(["home", "explore", "search", "notifications", "messages", "i", "settings", "compose", "jobs", "tos", "privacy", "hashtag", "intent", "login", "logout", "follower_requests"]);
  var SAFE_RX = /* @__PURE__ */ new Set(["data-rx-app", "data-rx-route", "data-rx-scroll", "data-rx-state", "data-rx-run", "data-rx-group", "data-rx-kind", "data-rx-hide", "data-rx-jf", "data-rx-phrow", "data-rx-nudged", "data-rx-layer", "data-rx-sys", "data-rx-system", "data-rx-face", "data-rx-density", "data-rx-badges", "data-rx-links", "data-rx-hometabs", "data-rx-grok", "data-rx-counts", "data-rx-chat", "data-rx-banner", "data-rx-avatars", "data-rx-ground"]);
  var ids = (v) => v.replace(/[0-9a-f]{8}-[0-9a-f-]{20,}/gi, "#").replace(/\d{5,}/g, "#");
  function safePath(path2) {
    const [, first2 = "", ...rest] = path2.split("/");
    if (!first2) return "/";
    if (first2 === "hashtag") return "/hashtag/‹tag›";
    if (first2 === "search") return "/search";
    const tail = rest.map((seg) => /^(status|photo|video|followers|following|verified_followers|followers_you_follow|with_replies|media|likes|highlights|articles|lists|quotes|retweets|analytics|media_tags|about|members|\d+|#)$/.test(ids(seg)) || SYSTEM.has(first2) && /^([a-z_]+|#)$/.test(ids(seg)) ? ids(seg) : "‹…›");
    return "/" + [SYSTEM.has(first2) ? first2 : "‹user›", ...tail].join("/");
  }
  function safeValue(name, v) {
    if (SAFE.test(name)) return v.length > 48 ? v.slice(0, 48) + "…" : v;
    if (name === "href") {
      if (/^https?:\/\/(x|twitter)\.com/.test(v) || v.startsWith("/")) return safePath(v.replace(/^https?:\/\/(x|twitter)\.com/, "").replace(/[?#].*/, ""));
      return "‹external link›";
    }
    if (name === "data-testid") return ids(v.replace(/^(UserAvatar-Container-).*/, "$1‹user›")).replace(/[A-Za-z]*\d[A-Za-z0-9]*|[A-Za-z]+\d+[A-Za-z0-9]*/g, (m) => /^\d+$/.test(m) ? m : "‹…›");
    if (name === "data-rx-alias") return "…";
    if (SAFE_RX.has(name) && /^[a-z0-9 _-]{0,32}$/i.test(v) && !/\d{5}/.test(v)) return v;
    return `‹${v.length}›`;
  }

  // entrypoints/x.content/perf.ts
  var stats = /* @__PURE__ */ new Map();
  var on = false;
  function timed(name, fn) {
    if (!on) return fn();
    const t0 = performance.now();
    try {
      return fn();
    } finally {
      const d = performance.now() - t0;
      const st = stats.get(name) ?? { n: 0, t: 0, max: 0 };
      st.n++;
      st.t += d;
      st.max = Math.max(st.max, d);
      stats.set(name, st);
    }
  }
  async function measure(seconds = 10) {
    stats.clear();
    const frames = [];
    let po = null;
    try {
      po = new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          frames.push({
            dur: e.duration,
            block: e.blockingDuration,
            style: e.styleAndLayoutStart ? e.startTime + e.duration - e.styleAndLayoutStart : 0,
            scripts: (e.scripts ?? []).map((sc) => ({
              src: /^chrome-extension|^moz-extension/.test(sc.sourceURL) ? "margin" : sc.sourceURL.replace(/^https?:\/\/([^/]+).*/, "$1") || "?",
              inv: sc.invoker.slice(0, 60),
              dur: sc.duration,
              forced: sc.forcedStyleAndLayoutDuration
            }))
          });
        }
      });
      po.observe({ type: "long-animation-frame", buffered: false });
    } catch {
      po = null;
    }
    on = true;
    await new Promise((r2) => setTimeout(r2, seconds * 1e3));
    on = false;
    po?.disconnect();
    const r = (n) => Math.round(n * 10) / 10;
    const lines = [`x-minimal lag report · ${seconds}s · ${location.pathname.replace(/\d{6,}/g, "#")} · ${innerWidth}x${innerHeight}`, ""];
    lines.push(`slow frames (>50ms): ${frames.length}${po ? "" : " (long-animation-frame not supported here)"}`);
    if (frames.length) {
      const sum = (f) => r(frames.reduce((a, x) => a + f(x), 0));
      lines.push(`  total ${sum((x) => x.dur)}ms · blocking ${sum((x) => x.block)}ms · style+layout ${sum((x) => x.style)}ms`);
      const bySrc = /* @__PURE__ */ new Map();
      for (const f of frames) for (const sc of f.scripts) {
        const b = bySrc.get(sc.src) ?? { t: 0, forced: 0 };
        b.t += sc.dur;
        b.forced += sc.forced;
        bySrc.set(sc.src, b);
      }
      lines.push("  script by source:");
      for (const [k, v] of [...bySrc].sort((a, b) => b[1].t - a[1].t)) lines.push(`    ${k}: ${r(v.t)}ms (forced style/layout ${r(v.forced)}ms)`);
      lines.push("  worst frames:");
      for (const f of [...frames].sort((a, b) => b.dur - a.dur).slice(0, 12)) {
        lines.push(`    ${r(f.dur)}ms · style+layout ${r(f.style)} · ${f.scripts.map((sc) => `${sc.src}:${sc.inv}=${r(sc.dur)}`).join(" | ")}`);
      }
    }
    lines.push("", "x-minimal steps (count · total · max):");
    for (const [k, v] of [...stats].sort((a, b) => b[1].t - a[1].t)) lines.push(`  ${k}: ${v.n} · ${r(v.t)}ms · ${r(v.max)}ms`);
    lines.push("", `dom: ${document.getElementsByTagName("*").length} elements · ${document.querySelectorAll("main article").length} posts`);
    return lines.join("\n");
  }

  // entrypoints/x.content/check.ts
  var PARTS = [
    { name: "follows-you tag", sel: "[data-rx-follows]", want: { color: "var(--rx-ink)", "font-size": "12px" } },
    { name: "toast", sel: '[data-testid="toast"]', want: { "background-color": "var(--rx-elev)" } },
    { name: "new-posts pill", sel: "button[data-rx-pillbtn]", want: { "background-color": "var(--rx-elev)" } },
    { name: "new-posts row", sel: "button[data-rx-newposts]", want: { "background-color": "rgba(0, 0, 0, 0)" } },
    { name: "counts line", sel: 'main article:not([data-rx-focal]) [role="group"][data-rx-ledger]', want: { "align-items": "center" } },
    { name: "quote", sel: "article [data-rx-quote]", want: { "background-color": "rgba(0, 0, 0, 0)", "border-top-width": "0px" } },
    { name: "translation note", sel: "[data-rx-trnote]", want: { color: "var(--rx-ink-3)" } },
    { name: "code block", sel: "[data-rx-pre]", want: { "font-family": "var(--rx-mono)" } },
    { name: "hover card", sel: '[data-testid="HoverCard"] > div', want: { "background-color": "var(--rx-elev)" } },
    { name: "post text", sel: 'main article [data-testid="tweetText"]:not([data-rx-coded]):not([data-rx-quote] *)', want: { "font-family": "var(--rx-read)", color: "var(--rx-ink)" } },
    { name: "meta line", sel: "article [data-rx-meta]", want: { color: "var(--rx-ink-3)" } }
  ];
  var SKIP2 = /* @__PURE__ */ new Set(["SCRIPT", "STYLE", "NOSCRIPT", "LINK", "META", "TEMPLATE", "X-MINIMAL-UI", "svg", "path", "g", "circle", "IMG", "VIDEO"]);
  function checkStyles(ctx) {
    const out = [`x-minimal style check · ${location.pathname.replace(/\d{6,}/g, "#")} · app=${ctx.app} route=${ctx.route}`, ""];
    const probe = document.createElement("div");
    probe.style.cssText = "position:absolute;visibility:hidden;pointer-events:none";
    document.body.append(probe);
    const resolve = (prop, v) => {
      if (!v.includes("var(")) return v;
      probe.style.setProperty(prop, v);
      return getComputedStyle(probe).getPropertyValue(prop);
    };
    out.push("── parts ──");
    for (const p of PARTS) {
      const els = [...document.querySelectorAll(p.sel)].filter(visible);
      if (!els.length) {
        out.push(`  ·  ${p.name}: not on this page`);
        continue;
      }
      const bad = [];
      for (const el of els.slice(0, 6)) {
        const cs = getComputedStyle(el);
        for (const [prop, v] of Object.entries(p.want)) {
          const want = norm(resolve(prop, v));
          const got = norm(cs.getPropertyValue(prop));
          if (prop === "font-family" ? first(got) !== first(want) : got !== want) bad.push(`${prop}: ${got} (want ${want}) at ${path(el)}`);
        }
      }
      out.push(bad.length ? `  ✗  ${p.name}:
${[...new Set(bad)].map((b) => `       ${b}`).join("\n")}` : `  ✓  ${p.name} (${els.length})`);
    }
    probe.remove();
    const blue = /* @__PURE__ */ new Map();
    const chirp = /* @__PURE__ */ new Map();
    const roots = [document.querySelector("main"), document.getElementById("layers"), document.querySelector('header[role="banner"]')].filter(Boolean);
    let seen2 = 0;
    for (const root of roots) {
      for (const el of root.querySelectorAll("*")) {
        if (SKIP2.has(el.tagName) || ++seen2 > 6e3) continue;
        if (el.closest('[data-testid="icon-verified"]') || el.matches('[data-testid="icon-verified"] *')) continue;
        if (!visible(el)) continue;
        const cs = getComputedStyle(el);
        const key = sig(el);
        for (const prop of ["color", "background-color", "border-top-color", "border-bottom-color"]) {
          if (prop === "color" && !ownText2(el)) continue;
          if (prop.startsWith("border") && parseFloat(cs.getPropertyValue(prop.replace("color", "width"))) === 0) continue;
          if (isXBlue(cs.getPropertyValue(prop))) {
            const b = blue.get(key) ?? { n: 0, where: path(el), props: /* @__PURE__ */ new Set() };
            b.n++;
            b.props.add(prop);
            blue.set(key, b);
          }
        }
        if (ownText2(el) && /chirp/i.test(first(cs.fontFamily))) {
          const c = chirp.get(key) ?? { n: 0, where: path(el) };
          c.n++;
          chirp.set(key, c);
        }
      }
    }
    const lines = /* @__PURE__ */ new Map();
    for (const el of document.querySelectorAll('[data-testid="primaryColumn"] *, #layers *')) {
      if (SKIP2.has(el.tagName) || !visible(el)) continue;
      const cs = getComputedStyle(el);
      for (const side of ["top", "bottom"]) {
        const w = parseFloat(cs.getPropertyValue(`border-${side}-width`));
        const c = cs.getPropertyValue(`border-${side}-color`);
        if (w > 0 && cs.getPropertyValue(`border-${side}-style`) !== "none" && !/rgba\(.*,\s*0\)|transparent/.test(c) && el.getBoundingClientRect().width > 120) {
          const key = `${sig(el)} [${side}]`;
          const l = lines.get(key) ?? { n: 0, where: path(el), side };
          l.n++;
          lines.set(key, l);
        }
      }
    }
    out.push("", `── lines drawn (${lines.size}) ──`);
    for (const [k, v] of [...lines].sort((a, b) => b[1].n - a[1].n).slice(0, 30)) out.push(`  ${v.n}× ${k}
       at ${v.where}`);
    out.push("", `── X blue still showing (${blue.size}) ──`);
    for (const [k, v] of [...blue].sort((a, b) => b[1].n - a[1].n).slice(0, 25)) out.push(`  ${v.n}× ${k} [${[...v.props].join(", ")}]
       at ${v.where}`);
    out.push("", `── X's face (Chirp) still showing (${chirp.size}) ──`);
    for (const [k, v] of [...chirp].sort((a, b) => b[1].n - a[1].n).slice(0, 25)) out.push(`  ${v.n}× ${k}
       at ${v.where}`);
    return out.join("\n");
  }
  function visible(el) {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight * 3;
  }
  function ownText2(el) {
    for (const n of el.childNodes) if (n.nodeType === 3 && n.textContent.trim()) return true;
    return false;
  }
  function norm(v) {
    return v.trim().replace(/\s+/g, " ").replace(/"/g, "'");
  }
  function first(fam) {
    return (fam.split(",")[0] ?? "").trim().replace(/['"]/g, "").toLowerCase();
  }
  function isXBlue(v) {
    const m = v.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/);
    if (!m) return false;
    const [r, g, b, a] = [+m[1], +m[2], +m[3], m[4] === void 0 ? 1 : +m[4]];
    return a > 0.05 && r < 70 && g > 120 && g < 180 && b > 200;
  }
  function sig(el) {
    const own = desc(el);
    const anc = el.parentElement?.closest("[data-testid]");
    return anc ? `${own} in ${desc(anc)}` : own;
  }
  function desc(el) {
    let s = el.tagName.toLowerCase();
    const t = el.getAttribute("data-testid");
    if (t) s += `[testid=${t.replace(/\d{4,}/g, "#")}]`;
    const r = el.getAttribute("role");
    if (r) s += `[role=${r}]`;
    for (const a of el.getAttributeNames()) if (a.startsWith("data-rx-")) s += `[${a}]`;
    return s;
  }
  function path(el) {
    const parts = [];
    for (let e = el, i = 0; e && i < 5; e = e.parentElement, i++) parts.unshift(desc(e));
    const tx = (el.textContent ?? "").trim().slice(0, 30);
    return `${parts.join(" › ")}${tx ? ` "${tx}"` : ""}`;
  }

  // entrypoints/x.content/index.ts
  var x_default = __rxDefineContentScript({
    matches: ["https://x.com/*", "https://twitter.com/*", "https://pro.x.com/*"],
    runAt: "document_start",
    main() {
      const html2 = document.documentElement;
      let s = readMirror();
      let kick = () => {
      };
      let wasOn = s.enabled;
      let ui = null;
      let app = null;
      let href = "";
      let route = "";
      const systemDark = window.matchMedia("(prefers-color-scheme: dark)");
      const ground = () => s.ground === "auto" ? systemDark.matches ? "ink" : "paper" : s.ground;
      systemDark.addEventListener("change", () => {
        if (s.ground === "auto") applyGround();
      });
      let homeOpened = false;
      let lastPop = 0;
      let xTheme = void 0;
      let classicThemeOrig = void 0;
      let forcing = false;
      const gate = /rx-gate\s*\{[^}]*\}/.exec(base_default);
      const GATE = gate ? gate.index : base_default.length;
      const GATED = gate ? base_default.slice(gate.index + gate[0].length) : "";
      const style = document.createElement("style");
      style.id = "x-minimal";
      style.textContent = base_default.slice(0, GATE);
      html2.append(style);
      const sheets = document.createElement("rx-sheets");
      sheets.id = "x-minimal-sheets";
      let runs = [];
      let composerOn = false;
      const signedOut = () => !/(?:^|;\s*)twid=/.test(document.cookie);
      let bare = signedOut();
      const chatRuns = /* @__PURE__ */ new Map();
      let watchAttrs;
      let composerGone = 0;
      let lastText = "";
      function render(r) {
        let text = "";
        for (const p of r.parts) if (p.need.every((n) => PRESENT.has(n))) text += `${p.text}
`;
        if (text === r.text) return;
        r.text = text;
        r.el.textContent = text;
      }
      onNewPart = () => {
        for (const r of runs) render(r);
      };
      function setSheets(text) {
        lastText = text;
        runs = groupRules(text, app).map(([group, parts]) => {
          const el = document.createElement("style");
          el.dataset.rxGroup = group;
          const r = { group, el, parts, text: "" };
          render(r);
          return r;
        });
        sheets.replaceChildren(...runs.map((r) => r.el));
        syncSheets();
        html2.setAttribute("data-rx-alias", ALIAS.size ? JSON.stringify({ exact: Object.fromEntries(ALIAS), pats: ALIAS_PAT }) : "");
        stampTree(html2);
        watchAttrs?.();
      }
      function groupOn(group) {
        if (group === "base") return true;
        if (group === "next") return app !== "classic";
        if (group === "composer") return composerOn || route === "status";
        if (group.startsWith("r:")) return group.slice(2) === route;
        if (group === "c:an") return html2.hasAttribute("data-rx-an");
        if (group === "c:explore") return route === "explore";
        if (group === "c:lists") return /\/lists\b|\/i\/communities|\/communities\b/.test(location.pathname) || /[?&]f=list\b/.test(location.search);
        return true;
      }
      function syncSheets() {
        const active = s.enabled && !bare;
        if (active === (style.media === "not all")) style.media = active ? "" : "not all";
        for (const r of runs) {
          const on2 = active && groupOn(r.group);
          if (on2 === (r.el.media === "not all")) r.el.media = on2 ? "" : "not all";
        }
      }
      setSheets(GATED);
      html2.append(sheets);
      function sheetsLast() {
        if (!document.body) return;
        if (style.parentElement !== html2 || sheets.parentElement !== html2 || sheets.nextElementSibling || style.nextElementSibling !== sheets) html2.append(style, sheets);
      }
      document.addEventListener("DOMContentLoaded", sheetsLast, { once: true });
      function setEnabled(_on) {
        syncSheets();
      }
      if (false) {
        document.addEventListener("rx:measure", () => void measure(8).then((t) => html2.setAttribute("data-rx-measure", t)));
        document.addEventListener("rx:capture", () => {
          const real = navigator.clipboard.writeText;
          navigator.clipboard.writeText = async (t) => html2.setAttribute("data-rx-capture", t);
          void capture({ app, route, settings: s }, "copy").finally(() => navigator.clipboard.writeText = real);
        });
        document.addEventListener("rx:report", () => {
          const real = navigator.clipboard.writeText;
          navigator.clipboard.writeText = async (t) => html2.setAttribute("data-rx-capture", t);
          void capture({ app, route, settings: s }, "report").finally(() => navigator.clipboard.writeText = real);
        });
        document.addEventListener("rx:parts", () => html2.setAttribute("data-rx-parts", JSON.stringify({ present: [...PRESENT], own: [...OWN_MARKS], off: runs.flatMap((r) => r.parts.filter((p) => !p.need.every((n) => PRESENT.has(n))).map((p) => [p.need.filter((n) => !PRESENT.has(n)).join(" "), p.text])) })));
        document.addEventListener("rx:ab", () => {
          const PROPS = ["display", "position", "width", "height", "margin", "padding", "color", "background-color", "font-size", "font-weight", "font-family", "line-height", "border", "border-radius", "opacity", "visibility", "transform", "flex", "gap", "text-transform", "justify-content", "align-items", "top", "left", "right", "bottom", "overflow", "box-shadow", "text-decoration", "letter-spacing", "order", "grid-template-columns", "min-height", "max-width", "content"];
          const els = [...document.querySelectorAll("main *, #layers *")];
          const snap = () => els.map((el) => {
            const out = [];
            for (const pseudo of [void 0, "::before", "::after"]) {
              const cs = getComputedStyle(el, pseudo);
              out.push(PROPS.map((p) => cs.getPropertyValue(p)).join("|"));
            }
            return out;
          });
          const keep = EXP;
          EXP = "plain";
          setSheets(lastText);
          const a = snap();
          EXP = "";
          setSheets(lastText);
          const b = snap();
          EXP = keep;
          const diffs = [];
          for (let i = 0; i < els.length; i++)
            for (let k = 0; k < 3; k++) {
              if (a[i][k] === b[i][k]) continue;
              const pa = a[i][k].split("|");
              const pb = b[i][k].split("|");
              const which = PROPS.filter((_, j) => pa[j] !== pb[j]).slice(0, 4).map((p) => `${p}: ${pa[PROPS.indexOf(p)]} → ${pb[PROPS.indexOf(p)]}`);
              if (diffs.length < 12) diffs.push(`${els[i].tagName.toLowerCase()}${els[i].dataset.testid ? `[${els[i].dataset.testid}]` : ""}${["", "::before", "::after"][k]} ${which.join("; ")}`);
            }
          html2.dataset.rxAb = JSON.stringify({ elements: els.length, rules: runs.reduce((n, r) => n + (r.el.sheet?.cssRules.length ?? 0), 0), diffs });
        });
      }
      apply();
      void __rxBrowser.storage.local.get(KEY).then((got) => {
        if (false) return;
        if (got[KEY] === void 0) {
          s = { ...sanitize(s), enabled: true, keep: DEFAULTS.keep };
          void __rxBrowser.storage.local.set({ [KEY]: s });
        } else s = sanitize(got[KEY]);
        writeMirror(s);
        apply();
      });
      __rxBrowser.storage.onChanged.addListener((changes, area) => {
        if (area !== "local" || !changes[KEY]) return;
        s = sanitize(changes[KEY].newValue);
        writeMirror(s);
        apply();
      });
      function save(next) {
        s = { ...s, ...next };
        writeMirror(s);
        apply();
        void __rxBrowser.storage.local.set({ [KEY]: s });
      }
      function clearDisabledState() {
        for (const prop of ["--rx-read-size", "--rx-read-lh", "--rx-column-width", "--rx-case", "--rx-bg", "--rx-surface"]) {
          html2.style.removeProperty(prop);
        }
        if (document.body) {
          document.body.style.removeProperty("--rx-bg");
          document.body.style.removeProperty("--rx-surface");
        }
        for (const attr of [
          "data-rx-face",
          "data-rx-system",
          "data-rx-hometabs",
          "data-rx-keep",
          "data-rx-counts",
          "data-rx-avatars",
          "data-rx-banner",
          "data-rx-density",
          "data-rx-badges",
          "data-rx-grok",
          "data-rx-links",
          "data-rx-reveal",
          "data-rx-scroll",
          "data-rx-dip",
          "data-rx-fresh",
          "data-rx-layer"
        ]) {
          html2.removeAttribute(attr);
        }
        for (const el of document.querySelectorAll("[data-rx-trbox], [data-rx-codecopy], [data-rx-tr]")) {
          el.remove();
        }
      }
      function apply() {
        const active = s.enabled && !bare;
        if (s.enabled && !wasOn) kick();
        wasOn = s.enabled;
        if (!style.isConnected) html2.append(style);
        if (!sheets.isConnected) html2.append(sheets);
        toggleAttr("data-rx", active);
        syncMinimalPublicState(active);
        setEnabled(s.enabled);
        document.querySelector('[data-testid="xchatEmbedRoute"]')?.shadowRoot?.querySelector("style#x-minimal-chat")?.toggleAttribute("media", false);
        if (!active) document.querySelector('[data-testid="xchatEmbedRoute"]')?.shadowRoot?.querySelector("style#x-minimal-chat")?.setAttribute("media", "not all");
        const callsStyle = document.querySelector('[data-testid="xcallsRemoteHost"]')?.shadowRoot?.querySelector("style#x-minimal-calls");
        callsStyle?.toggleAttribute("media", false);
        if (!active) callsStyle?.setAttribute("media", "not all");
        if (active) {
          html2.dataset.rxFace = s.face;
          const px = Number(s.readSize) || 14;
          const size = s.face === "mono" ? px - 1.5 : px;
          html2.style.setProperty("--rx-read-size", `${size}px`);
          html2.style.setProperty("--rx-read-lh", `${Math.round(size * (s.face === "mono" ? 1.62 : 1.53))}px`);
          const colWidth = Number(s.columnWidth) || 640;
          html2.style.setProperty("--rx-column-width", `${colWidth}px`);
          html2.dataset.rxSystem = s.system;
          html2.dataset.rxHometabs = s.homeTabs;
          toggleAttr("data-rx-keep", s.keep);
          html2.dataset.rxCounts = s.counts;
          html2.dataset.rxAvatars = s.avatars;
          html2.dataset.rxBanner = s.banner;
          html2.dataset.rxDensity = s.density;
          html2.dataset.rxBadges = s.badges;
          html2.dataset.rxGrok = s.grok;
          html2.dataset.rxLinks = s.links;
          if (route === "chat" || document.querySelector('#layers [data-testid="xchatEmbedShare"]')) chatSheet();
          else if (location.pathname.startsWith("/i/calls")) window.setTimeout(chatSheet, 0);
          html2.style.setProperty("--rx-case", s.case === "x" ? "none" : "lowercase");
        } else {
          clearDisabledState();
        }
        applyGround();
        ui?.update(s);
      }
      function groundWanted() {
        if (!s.enabled || app === "classic") return null;
        return ground() === "ink" ? "dark" : "light";
      }
      const classicGroundKey = "rx:classic-ground";
      const nativeGround = () => document.cookie.match(/(?:^|;\s*)night_mode=([^;]*)/)?.[1] ?? null;
      function writeNativeGround(value) {
        const domain = location.hostname.replace(/^(www|pro)\./, "");
        document.cookie = `night_mode=${value ?? ""}; domain=.${domain}; path=/; max-age=${value === null ? 0 : 31536000}; secure; samesite=lax`;
      }
      function readClassicGround() {
        try {
          const fromLocal = localStorage.getItem(classicGroundKey);
          if (fromLocal !== null) return JSON.parse(fromLocal);
        } catch {
        }
        try {
          const fromSession = sessionStorage.getItem(classicGroundKey);
          if (fromSession !== null) return JSON.parse(fromSession);
        } catch {
        }
        return null;
      }
      function writeClassicGround(record) {
        const raw = JSON.stringify(record);
        try {
          localStorage.setItem(classicGroundKey, raw);
        } catch {
        }
        try {
          sessionStorage.setItem(classicGroundKey, raw);
        } catch {
        }
      }
      function clearClassicGround() {
        try {
          localStorage.removeItem(classicGroundKey);
        } catch {
        }
        try {
          sessionStorage.removeItem(classicGroundKey);
          sessionStorage.removeItem("rx:ground");
        } catch {
        }
      }
      let pendingToast = null;
      function showToast(msg, action) {
        if (!ui && document.body) startUi();
        if (ui) ui.toast(msg, action);
        else pendingToast = [msg, action];
      }
      function promptReload(msg) {
        showToast(msg, {
          label: "立即刷新",
          run: () => location.reload()
        });
      }
      function restoreNativeGround() {
        try {
          const saved = readClassicGround();
          clearClassicGround();
          if (!saved || saved.applied !== nativeGround()) return;
          writeNativeGround(saved.original);
          if (nativeGround() === saved.original) {
            promptReload("已恢复 X 原生主题设置，刷新页面生效");
          }
        } catch {
        }
      }
      function restoreClassicHtmlTheme() {
        classicBg = "";
        if (classicThemeOrig !== void 0) {
          forcing = true;
          if (classicThemeOrig === null) html2.removeAttribute("data-theme");
          else html2.setAttribute("data-theme", classicThemeOrig);
          forcing = false;
          classicThemeOrig = void 0;
        }
      }
      function applyGround() {
        if (app === "classic") {
          if (!s.enabled || bare) {
            restoreClassicHtmlTheme();
            if (!s.enabled) restoreNativeGround();
            return;
          }
          themeDirty = true;
          return classicTheme();
        }
        const want = groundWanted();
        forcing = true;
        if (want) {
          if (xTheme === void 0) xTheme = html2.getAttribute("data-theme");
          html2.setAttribute("data-theme", want);
        } else if (xTheme !== void 0) {
          if (xTheme === null) html2.removeAttribute("data-theme");
          else html2.setAttribute("data-theme", xTheme);
          xTheme = void 0;
        }
        forcing = false;
      }
      let classicBg = "";
      let themeDirty = true;
      let bodyWatched = false;
      function classicTheme() {
        if (!document.body || !s.enabled || bare) return;
        if (!bodyWatched) {
          bodyWatched = true;
          new MutationObserver(() => {
            if (s.enabled && !bare) themeDirty = true;
          }).observe(document.body, { attributes: true, attributeFilter: ["style", "class"] });
        }
        if (!themeDirty) return;
        themeDirty = false;
        const bg = document.body.style.backgroundColor || getComputedStyle(document.body).backgroundColor;
        const hasBg = !!bg && bg !== "rgba(0, 0, 0, 0)";
        const [r0 = 0, g0 = 0, b0 = 0] = hasBg ? bg.match(/\d+/g)?.map(Number) ?? [] : [];
        const isDark = hasBg && 0.2126 * r0 + 0.7152 * g0 + 0.0722 * b0 < 128;
        const want = ground();
        const wantDark = want === "ink";
        const nextTheme = wantDark ? "dark" : "light";
        if (hasBg) {
          const current = nativeGround();
          const saved = readClassicGround();
          const applied = wantDark ? "2" : "0";
          if (isDark !== wantDark) {
            if (current !== applied) {
              try {
                writeClassicGround({
                  original: saved && saved.applied === current ? saved.original : current,
                  applied
                });
                sessionStorage.setItem("rx:ground", want);
                writeNativeGround(applied);
                promptReload("已更新主题设置，刷新页面以应用 X 原生主题");
              } catch {
              }
            }
          } else if (saved && saved.applied === current) {
            try {
              writeNativeGround(saved.original);
              clearClassicGround();
            } catch {
            }
          }
        }
        const useBodyBg = hasBg && isDark && wantDark;
        if (useBodyBg) {
          if (document.body.style.getPropertyValue("--rx-bg") !== bg) {
            document.body.style.setProperty("--rx-bg", bg);
            document.body.style.setProperty("--rx-surface", bg);
          }
        } else {
          if (document.body.style.getPropertyValue("--rx-bg")) {
            document.body.style.removeProperty("--rx-bg");
            document.body.style.removeProperty("--rx-surface");
          }
        }
        const themeKey = `${hasBg ? bg : ""}|${nextTheme}`;
        if (themeKey === classicBg && html2.getAttribute("data-theme") === nextTheme) return;
        classicBg = themeKey;
        forcing = true;
        if (classicThemeOrig === void 0) classicThemeOrig = html2.getAttribute("data-theme");
        html2.setAttribute("data-theme", nextTheme);
        forcing = false;
        if (useBodyBg) {
          html2.style.setProperty("--rx-bg", bg);
          html2.style.setProperty("--rx-surface", bg);
        } else {
          html2.style.removeProperty("--rx-bg");
          html2.style.removeProperty("--rx-surface");
        }
      }
      new MutationObserver(() => {
        if (forcing) return;
        const want = groundWanted();
        if (want) {
          const now = html2.getAttribute("data-theme");
          if (now !== want) {
            xTheme = now;
            applyGround();
          }
        }
        if (!style.isConnected) html2.append(style);
        if (!sheets.isConnected) html2.append(sheets);
      }).observe(html2, { attributes: true, attributeFilter: ["data-theme"] });
      function markReady() {
        html2.setAttribute("data-rx-ready", "");
        html2.setAttribute("data-rx-in", "");
        window.setTimeout(() => html2.removeAttribute("data-rx-in"), 400);
      }
      function toggleAttr(name, on2) {
        if (on2) html2.setAttribute(name, "");
        else html2.removeAttribute(name);
      }
      function syncMinimalPublicState(active) {
        html2.dataset.xMinimalReady = "1";
        if (active) html2.dataset.xMinimalActive = "1";
        else delete html2.dataset.xMinimalActive;
        window.dispatchEvent(new CustomEvent("x-minimal:state", { detail: { active, enabled: s.enabled } }));
      }
      function detectApp() {
        if (app) return;
        if (document.getElementById("react-root") || document.querySelector('[data-testid="primaryColumn"]')) app = "classic";
        else if (html2.hasAttribute("data-app-env") || document.querySelector("[data-engagement-action], [data-navigation-stop]")) app = "next";
        if (!app) return;
        html2.dataset.rxApp = app;
        setSheets(GATED + (app === "classic" ? classic_default : next_default));
        applyGround();
      }
      const captureNext = (mode) => new Promise((resolve) => {
        const SEL = '#layers :is([data-testid="HoverCard"], [role="menu"], [data-rx-popover], [role="dialog"])';
        const before = new Set(document.querySelectorAll(SEL));
        const t0 = performance.now();
        const tick = () => {
          const fresh = [...document.querySelectorAll(SEL)].find((el) => !before.has(el) && el.getBoundingClientRect().width > 0);
          if (fresh) {
            window.setTimeout(() => void capture({ app, route, settings: s }, mode).then(resolve, (e) => resolve(`${mode} failed: ${e}`)), 600);
            return;
          }
          if (performance.now() - t0 > 6e4) return resolve("1 分钟内未检测到弹窗打开");
          window.setTimeout(tick, 150);
        };
        tick();
      });
      const startUi = () => {
        if (ui || !document.body) return;
        ui = mountUi({
          settings: () => s,
          save,
          go,
          write,
          search,
          people: findPeople,
          reveal,
          counts: () => counts,
          accounts: () => listAccounts(counts.me),
          switchTo: switchAccount,
          capture: (mode) => capture({ app, route, settings: s }, mode),
          captureNext,
          // A bug report in one step: the redacted outline goes to the clipboard and GitHub's issue form opens in
          // a new tab with the page, version and browser filled in, ready for a sentence, a screenshot and a paste.
          report: async (kind) => {
            const done = kind === "popup" ? await captureNext("report") : await capture({ app, route, settings: s }, "report");
            if (!/^(已复制|已保存|copied|saved)/.test(done)) return done;
            const url = issueUrl({ app, route, settings: s }, kind);
            try {
              await __rxBrowser.runtime.sendMessage({ type: "rx:issue", url });
            } catch {
              window.open(url, "_blank", "noopener");
            }
            const paste = navigator.platform.includes("Mac") ? "⌘V" : "Ctrl+V";
            return /^(已复制|copied)/.test(done) ? `诊断摘要已复制，并已在新标签页打开 GitHub 反馈页：填写说明、附上截图并粘贴（${paste}）到页面结构栏` : `${done}，已在新标签页打开 GitHub 反馈页，请将文件附在反馈中`;
          },
          check: async () => {
            const text = checkStyles({ app, route });
            const bad = (text.match(/✗/g) ?? []).length;
            const res = await __rxBrowser.runtime.sendMessage({ type: "rx:send", name: `check-${route || "page"}`, text }).catch((e) => ({
              ok: false,
              error: /context invalidated/i.test(String(e)) ? "x–minimal was updated: reload this tab (⌘r)" : String(e)
            }));
            return res?.ok ? `style check sent (${bad} part${bad === 1 ? "" : "s"} off)` : `send failed (${res?.error ?? "no answer"})`;
          },
          measure: async () => {
            const parts = [];
            parts.push(`── WITH x-minimal ──
${await measure(6)}`);
            for (const r of runs) r.el.media = "not all";
            ui?.toast("now 6s of stock x, keep scrolling");
            await new Promise((r) => setTimeout(r, 800));
            parts.push(`── WITHOUT x-minimal ──
${await measure(6)}`);
            syncSheets();
            const text = parts.join("\n\n");
            const res = await __rxBrowser.runtime.sendMessage({ type: "rx:send", name: `lag-${route || "page"}`, text }).catch((e) => ({
              ok: false,
              error: /context invalidated/i.test(String(e)) ? "x–minimal was updated: reload this tab (⌘r)" : String(e)
            }));
            return res?.ok ? "lag report sent" : `send failed (${res?.error ?? "no answer"}). is the receiver running?`;
          }
        });
        ui.update(s);
        ui.route(location.pathname, route);
        if (pendingToast) {
          const [msg, action] = pendingToast;
          pendingToast = null;
          ui.toast(msg, action);
        }
      };
      window.addEventListener("x-minimal:open-settings", () => {
        startUi();
        ui?.openTune();
      });
      function routeOf(p) {
        if (p === "/home" || p === "/") return "home";
        if (/^\/[^/]+\/status\/\d+\/media_tags\b/.test(p)) return "modal";
        if (/^\/[^/]+\/status\/\d+\/(photo|video|analytics|quotes|retweets|likes)\b/.test(p)) return "media";
        if (/^\/[^/]+\/status\/\d+/.test(p)) return "status";
        if (/^\/[A-Za-z0-9_]{1,15}\/(photo|header_photo)\/?$/.test(p)) return "modal";
        if (p.startsWith("/notifications")) return "notifications";
        if (p.startsWith("/explore") || p.startsWith("/search") || p.startsWith("/i/trends")) return "explore";
        if (p.startsWith("/messages/compose")) return "modal";
        if (p.startsWith("/i/chat") || p.startsWith("/messages")) return "chat";
        if (/^\/i\/(bookmarks|history|saved)(\/|$)/.test(p)) return "bookmarks";
        if (/^\/(compose\/|i\/display|i\/keyboard_shortcuts|i\/premium_sign_up|i\/flow\/|i\/lists\/create|i\/lists\/add_member|i\/communitynotes\/noterequest|i\/bookmarks\/(add|folders?|new)|i\/verified-get-verified|i\/verified-choose|i\/safety\/report|i\/report|i\/foundmedia|settings\/profile)/.test(p)) return "modal";
        if (p.startsWith("/i/grok")) return "grok";
        if (p.startsWith("/settings")) return "settings";
        if (/^\/(i|compose|jf)\b/.test(p)) return "other";
        if (/^\/[A-Za-z0-9_]{1,15}(\/[a-z_]+)?\/?$/.test(p)) return "profile";
        return "other";
      }
      let underHref = "";
      let composeBody = null;
      function composeMarks() {
        const onPath = location.pathname.startsWith("/compose/");
        if (onPath) composeBody = document.querySelector('#layers [aria-modal="true"] [data-testid="toolBar"]') ?? composeBody;
        const drawn = onPath || !!composeBody?.isConnected;
        if (!drawn) composeBody = null;
        if (drawn !== html2.hasAttribute("data-rx-compose")) toggleAttr("data-rx-compose", drawn);
        const sheet = /^\/compose\/(post|tweet)(\/unsent\b|\/?$)/.test(location.pathname) || !onPath && drawn && html2.hasAttribute("data-rx-csheet");
        if (sheet !== html2.hasAttribute("data-rx-csheet")) toggleAttr("data-rx-csheet", sheet);
      }
      function checkRoute() {
        if (location.href === href) return false;
        const next = routeOf(location.pathname);
        const nowBare = signedOut() || /^\/i\/(broadcasts|spaces)\/(?!start\b)/.test(location.pathname);
        if (nowBare !== bare) {
          bare = nowBare;
          toggleAttr("data-rx", s.enabled && !bare);
          syncMinimalPublicState(s.enabled && !bare);
          syncSheets();
        }
        if (location.pathname.startsWith("/search") !== html2.hasAttribute("data-rx-results")) toggleAttr("data-rx-results", location.pathname.startsWith("/search"));
        composeMarks();
        const anPath = location.pathname.startsWith("/i/account_analytics");
        if (anPath !== html2.hasAttribute("data-rx-an")) {
          toggleAttr("data-rx-an", anPath);
          syncSheets();
        }
        const widePath = anPath || location.pathname.startsWith("/i/calls");
        if (widePath !== html2.hasAttribute("data-rx-wide")) toggleAttr("data-rx-wide", widePath);
        const commPath = /^\/i\/communities\/\d/.test(location.pathname);
        if (commPath !== html2.hasAttribute("data-rx-comm")) toggleAttr("data-rx-comm", commPath);
        if (next === "media" || next === "modal") {
          if (!underHref) underHref = href;
          href = location.href;
          if (!route) {
            route = next === "media" ? "status" : "home";
            html2.dataset.rxRoute = route;
            syncSheets();
          }
          if (next === "media") {
            html2.setAttribute("data-rx-layer", "");
            topViewer();
            ui?.route(location.pathname, "media");
          }
          return true;
        }
        html2.removeAttribute("data-rx-layer");
        if (underHref && location.href === underHref) {
          underHref = "";
          href = location.href;
          ui?.route(location.pathname, route);
          return true;
        }
        underHref = "";
        href = location.href;
        if (next === "home" && route !== "home" && Date.now() - lastPop > 800) homeOpened = false;
        route = next;
        html2.dataset.rxRoute = route;
        syncSheets();
        html2.removeAttribute("data-rx-reveal");
        for (const el of document.querySelectorAll("[data-rx-seen]")) el.removeAttribute("data-rx-seen");
        markedId = null;
        document.querySelector("[data-rx-header]")?.removeAttribute("data-rx-header");
        html2.dataset.rxScroll = "up";
        ui?.route(location.pathname, route);
        return true;
      }
      function nativeLink(path2) {
        const col = document.querySelector("[data-rx-navcol]");
        const sel = `a[href="${CSS.escape(path2)}"]`;
        return col?.querySelector(sel) ?? document.querySelector(sel);
      }
      function go(path2) {
        const a = nativeLink(path2);
        if (a) return a.click();
        history.pushState(history.state, "", path2);
        dispatchEvent(new PopStateEvent("popstate", { state: history.state }));
      }
      function write() {
        const a = nativeLink("/compose/post") ?? document.querySelector('[data-testid="SideNav_NewTweet_Button"]');
        if (a) a.click();
        else go("/compose/post");
      }
      function search(q) {
        go(`/search?q=${encodeURIComponent(q)}&src=typed_query&f=live`);
      }
      function reveal() {
        toggleAttr("data-rx-reveal", !html2.hasAttribute("data-rx-reveal"));
      }
      let counts = { notifications: "", chat: "", me: "" };
      function readNav() {
        const col = document.querySelector("[data-rx-navcol]");
        if (!col) return;
        const badge = (a) => a?.textContent?.match(/\d+\+?/)?.[0] ?? "";
        const me = [...col.querySelectorAll('a[href^="/"]')].find(
          (a) => a.dataset.testid === "AppTabBar_Profile_Link" || /^profile$/i.test((a.getAttribute("aria-label") ?? a.textContent ?? "").trim())
        );
        const next = {
          notifications: badge(col.querySelector('a[href="/notifications"]')),
          chat: badge(col.querySelector('a[href^="/i/chat"], a[href^="/messages"]')),
          // Only a handle as X allows them (it goes into the rail's links and a pattern): anything else is ignored.
          me: /^[A-Za-z0-9_]{1,15}$/.test(me?.getAttribute("href")?.slice(1) ?? "") ? me.getAttribute("href").slice(1) : counts.me
        };
        if (JSON.stringify(next) !== JSON.stringify(counts)) {
          counts = next;
          ui?.update(s);
        }
      }
      function markShell() {
        if (app === "classic" && !document.querySelector("[data-rx-colwrap]")) document.querySelector('[data-testid="primaryColumn"]')?.parentElement?.setAttribute("data-rx-colwrap", "");
        if (document.querySelector("[data-rx-navcol]")) return;
        if (app === "classic") {
          document.querySelector('header[role="banner"]')?.setAttribute("data-rx-navcol", "");
          document.querySelector('[data-testid="primaryColumn"]')?.parentElement?.setAttribute("data-rx-colwrap", "");
          return;
        }
        const main = document.querySelector("main");
        const wrap = main?.parentElement;
        if (!wrap) return;
        wrap.setAttribute("data-rx-wrap", "");
        const col = wrap.previousElementSibling;
        if (col && !col.contains(main)) col.setAttribute("data-rx-navcol", "");
      }
      const MAP = base_default.slice(base_default.indexOf("--rx-map-start"), base_default.indexOf("--rx-map-end"));
      function chatSheet() {
        let waiting = false;
        for (const h of document.querySelectorAll('[data-testid="xchatEmbedRoute"], [data-testid="xchatEmbedShare"]')) {
          chatSheetFor(h);
          if (!h.shadowRoot?.querySelector("style#x-minimal-chat")) waiting = true;
        }
        for (const h of document.querySelectorAll('[data-testid="xcallsRemoteHost"]')) {
          const root = h.shadowRoot;
          if (!root) waiting = true;
          else if (!root.querySelector("style#x-minimal-calls")) {
            let map;
            try {
              map = MAP;
            } catch {
              waiting = true;
              continue;
            }
            const el = document.createElement("style");
            el.id = "x-minimal-calls";
            el.textContent = `[data-xcalls-root]:not(#rx), [data-xcalls-root]:not(#rx) [data-theme] {${map}}
${calls_default}`;
            if (!s.enabled) el.setAttribute("media", "not all");
            root.append(el);
          }
        }
        if (waiting && chatTries < 20) {
          chatTries++;
          window.setTimeout(chatSheet, 100);
        } else if (!waiting) chatTries = 0;
      }
      let chatTries = 0;
      function chatSheetFor(hostEl) {
        const root = hostEl.shadowRoot;
        if (!root) return;
        if (hostEl.dataset.rxChat !== s.chat) hostEl.dataset.rxChat = s.chat;
        if (hostEl.dataset.rxBadges !== s.badges) hostEl.dataset.rxBadges = s.badges;
        let el = root.querySelector("style#x-minimal-chat");
        if (!el) {
          el = document.createElement("style");
          el.id = "x-minimal-chat";
          el.textContent = `[data-xchat-root]:not(#rx), [data-xchat-root]:not(#rx) [data-theme] {${MAP}}
${chat_default}`;
          root.append(el);
          let seenOpen = 0;
          const SEEN = '[data-testid="message-status-seen"], [data-testid="message-status-line"]';
          for (const type of ["pointerover", "pointerenter", "pointermove", "mouseover", "mouseenter", "mousemove"])
            root.addEventListener(
              type,
              (e) => {
                if (!s.enabled || performance.now() < seenOpen) return;
                if (e.target?.closest?.(SEEN)) e.stopPropagation();
              },
              true
            );
          root.addEventListener(
            "click",
            (e) => {
              const t = e.target?.closest?.(SEEN);
              if (!t || !s.enabled) return;
              seenOpen = performance.now() + 400;
              const at = { bubbles: true, composed: true, clientX: e.clientX, clientY: e.clientY, pointerType: "mouse" };
              const inner = e.target;
              inner.dispatchEvent(new PointerEvent("pointerover", at));
              inner.dispatchEvent(new PointerEvent("pointerenter", { ...at, bubbles: false }));
              inner.dispatchEvent(new MouseEvent("mouseover", at));
              inner.dispatchEvent(new PointerEvent("pointermove", at));
              inner.dispatchEvent(new MouseEvent("mousemove", at));
            },
            true
          );
          let queued = false;
          const mark = () => {
            queued = false;
            for (const item of root.querySelectorAll("[data-dm-item-key]:not([data-rx-sys])")) {
              if (item.querySelector("[data-dm-message-row]") || item.dataset.dmItemKey?.startsWith("dateBoundary") || item.dataset.dmItemKey === "ConversationHeader") continue;
              const text = item.textContent?.trim() ?? "";
              if (!text) continue;
              const prev = item.previousElementSibling;
              item.dataset.rxSys = prev?.dataset.rxSys !== void 0 && prev.textContent?.trim() === text ? "dup" : "";
            }
            for (const row of root.querySelectorAll("[data-dm-message-row][data-rx-for]")) {
              if (row.dataset.rxFor === row.dataset.dmMessageRow) continue;
              row.removeAttribute("data-rx-who");
              row.removeAttribute("data-rx-run");
            }
            for (const row of root.querySelectorAll("[data-dm-message-row]:not([data-rx-who])")) {
              row.dataset.rxFor = row.dataset.dmMessageRow ?? "";
              const [who, when] = row.querySelectorAll(":scope > span[hidden]");
              row.dataset.rxWho = who?.textContent?.trim() ?? "";
              row.dataset.rxWhen = when?.textContent?.trim() ?? "";
              const mine = row.classList.contains("justify-end");
              const src = mine ? document.querySelector('[data-testid="SideNav_AccountSwitcher_Button"] img')?.src : root.querySelectorAll('[data-testid="dm-conversation-header"] img').length === 1 ? root.querySelector('[data-testid="dm-conversation-header"] img')?.src : void 0;
              if (src && /^https:\/\/pbs\.twimg\.com\//.test(src)) row.style.setProperty("--rx-av", `url("${src}")`);
            }
            for (const row of root.querySelectorAll("[data-dm-message-row]:not([data-rx-run]), [data-dm-message-row][data-rx-run-open]")) {
              const item = row.closest("[data-dm-item-key]");
              const key = item?.dataset.dmItemKey ?? "";
              let run2 = key ? chatRuns.get(key) : void 0;
              if (!run2) {
                const idx = Number(item?.dataset.index ?? NaN);
                const prev = Number.isFinite(idx) ? idx > 0 ? item.parentElement.querySelector(`:scope > [data-index="${idx - 1}"]`) : null : item?.previousElementSibling;
                const prow = prev?.querySelector("[data-dm-message-row]");
                if (prow) run2 = prow.classList.contains("justify-end") === row.classList.contains("justify-end") && (!prow.dataset.rxWho || !row.dataset.rxWho || prow.dataset.rxWho === row.dataset.rxWho) ? "cont" : "first";
                else if (prev || idx === 0) run2 = "first";
                if (run2 && key) {
                  chatRuns.set(key, run2);
                  if (chatRuns.size > 4e3) chatRuns.delete(chatRuns.keys().next().value);
                }
              }
              row.toggleAttribute("data-rx-run-open", !run2);
              if (row.dataset.rxRun !== (run2 ?? "first")) row.dataset.rxRun = run2 ?? "first";
            }
          };
          new MutationObserver(() => {
            if (queued) return;
            queued = true;
            requestAnimationFrame(mark);
          }).observe(root, { childList: true, subtree: true });
          mark();
        }
        if (s.enabled) el.removeAttribute("media");
        else el.setAttribute("media", "not all");
      }
      const dirty = /* @__PURE__ */ new Set();
      const ROW = 'li, [data-testid="cellInnerDiv"]';
      const TEXT = '[dir="auto"].whitespace-pre-wrap, [data-testid="tweetText"]';
      const NOISE = /^(who to follow|you might like|relevant people|creators for you|topics to follow|trending( now)?|what[’']s happening|subscribe to premium|get verified|discover more|more posts|related posts|spaces)$/i;
      const META = /^(show translation|translate post|show original|translated from .+|replying to|made with ai|show more|show this thread|show replies|show more replies|show probable spam|relevant|recent|most liked|view quotes|view activity|view post activity)$/i;
      const SHOWROW = /^show (replies|more replies|probable spam|additional replies.*|\d+ more repl(y|ies))$/i;
      let partsPath = location.pathname;
      let recountAt = 0;
      function scan() {
        if (location.pathname !== partsPath) {
          partsPath = location.pathname;
          recountAt = performance.now() + 1500;
          if (document.body) sweepMarks(document.body);
        } else if (recountAt && performance.now() > recountAt) {
          recountAt = 0;
          recountParts();
        }
        sheetsLast();
        detectApp();
        checkRoute();
        markShell();
        readNav();
        if (app === "classic") classicTheme();
        watchLayers();
        if (app === "classic") markAccent();
        if (route === "chat" || document.querySelector('#layers [data-testid="xchatEmbedShare"]')) chatSheet();
        else if (location.pathname.startsWith("/i/calls")) window.setTimeout(chatSheet, 0);
        const comp = !!document.querySelector('[data-testid="toolBar"]:not([data-rx-hide] *)');
        if (html2.hasAttribute("data-rx-compose")) composeMarks();
        if (comp) composerGone = 0;
        else if (composerOn && !composerGone) composerGone = performance.now();
        if (comp !== composerOn && (comp || performance.now() - composerGone > 2e3)) {
          composerOn = comp;
          syncSheets();
        }
        timed("scan.markPosts", () => markPosts());
        if (html2.hasAttribute("data-rx-layer")) markViewer();
        if (route === "explore") hideTrendAds();
        timed("scan.metaLines", () => metaLines());
        timed("scan.watchTranslations", () => watchTranslations());
        timed("scan.signals", () => signals());
        if (app !== "classic") pills();
        else if (route === "home") newPostsRow();
        timed("scan.markHeader", () => markHeader());
        for (const row of app === "classic" ? [] : document.querySelectorAll(`main :is(${ROW}):not([data-rx-showrow])`)) {
          if (row.querySelector("article") || !row.textContent?.trim()) continue;
          row.setAttribute("data-rx-showrow", "");
          for (const el of row.querySelectorAll("span, div")) {
            if (el.childElementCount === 0 && SHOWROW.test(el.textContent?.trim() ?? "")) {
              (el.closest('button, [role="button"], a') ?? el).setAttribute("data-rx-meta", "");
              break;
            }
          }
        }
        if (app === "classic") timed("scan.classicMarks", () => classicMarks());
        if (app === "classic") timed("scan.tombstones", () => tombstones());
        timed("scan.ledger", () => ledger());
        timed("scan.code", () => codeText());
        moreMarks();
        if (route === "status") {
          replyingRows();
          expandReply();
        }
        markNotifications();
        fillNames();
        for (const x of document.querySelectorAll('main :is(button, [role="button"])[aria-label="Close" i]:not([data-rx-co]), main :is(button, [role="button"])[aria-label="Dismiss" i]:not([data-rx-co])')) {
          x.setAttribute("data-rx-co", "");
          if (x.closest('article, form, [role="dialog"]')) continue;
          let box = x.parentElement;
          for (let i = 0; i < 5 && box; i++, box = box.parentElement) {
            if (box.querySelector('article, img, video, input, textarea, [role="tab"], [data-testid="tweetText"]') || (box.textContent ?? "").length > 140) break;
            const m = getComputedStyle(box).backgroundColor.match(/[\d.]+/g)?.map(Number) ?? [];
            if (m.length < 3 || m[3] === 0) continue;
            if (m[2] > m[0] + 40 && m[2] > m[1] + 20) {
              const p = box.parentElement;
              const whole = p && !p.querySelector('article, [role="tab"], img') && (p.textContent ?? "") === (box.textContent ?? "") ? p : box;
              whole.setAttribute("data-rx-hide", "callout");
            }
            break;
          }
        }
        for (const t of document.querySelectorAll('[data-testid="userFollowIndicator"]:not([data-rx-follows])')) t.setAttribute("data-rx-follows", "");
        ui?.modal(!!document.querySelector('[aria-modal="true"]'));
        timed("scan.hoverCards", () => {
          hoverCards();
          hoverCardParts();
        });
        if (ui) {
          const floats = document.querySelectorAll('#layers :is([data-testid="HoverCard"], [role="menu"], [data-rx-popover])');
          if (floats.length) {
            const rail = ui.railRight();
            for (const f of floats) {
              if (f.dataset.rxNudged) continue;
              const r = f.getBoundingClientRect();
              if (!r.width) continue;
              f.dataset.rxNudged = "1";
              const dx = Math.ceil(rail + 16 - r.left);
              if (dx > 0) f.style.translate = `${dx}px 0`;
            }
          }
        }
        for (const menu of document.querySelectorAll('[role="menu"]:not([data-rx-menu])')) {
          if (!menu.querySelector('[role^="menuitem"]')) continue;
          menu.setAttribute("data-rx-menu", "");
          for (const it of menu.querySelectorAll('[role^="menuitem"]')) {
            if (/^(delete|block @|report )/i.test(it.textContent?.trim() ?? "")) {
              it.setAttribute("data-rx-danger", "");
              it.parentElement?.setAttribute("data-rx-danger-list", "");
            }
          }
          for (const el of menu.querySelectorAll("span, div")) {
            if (el.childElementCount || !el.textContent?.trim() || el.closest('[role^="menuitem"]')) continue;
            let block = el;
            while (block.parentElement && block.parentElement !== menu && !block.parentElement.querySelector(':scope > [role^="menuitem"]')) block = block.parentElement;
            block.setAttribute("data-rx-menu-head", "");
          }
        }
        for (const t of document.querySelectorAll('[role="tooltip"]:not([data-rx-tip])')) {
          t.setAttribute("data-rx-tip", "");
          const tip = (t.textContent ?? "").trim().toLowerCase();
          const said = (hoverEl?.closest('button, a, [role="button"], [role="link"], [role="tab"]')?.innerText ?? "").trim().toLowerCase().replace(/\s+[\d.,]+[kmb]?$/, "");
          if (/^(reply|repost|undo repost|like|unlike|bookmark|remove bookmark|share|share post|views?|more)$/.test(tip) || tip && tip === said) t.setAttribute("data-rx-hide", "tip");
        }
        for (const el of document.querySelectorAll("#layers span:not([data-rx-seen])")) {
          el.setAttribute("data-rx-seen", "");
          if (el.querySelector("span span") || !/^(about this account|verified account|.{0,24} account)$/i.test(el.textContent?.trim() ?? "") || el.closest('[role="menu"], [data-rx-hc-inner], [data-rx-pop-title], [aria-modal="true"], [role="tooltip"]')) continue;
          el.setAttribute("data-rx-pop-title", "");
          let box = el;
          while (box && box.id !== "layers" && parseFloat(getComputedStyle(box).borderTopLeftRadius) < 10) box = box.parentElement;
          if (box && box.id !== "layers") box.setAttribute("data-rx-popover", "");
        }
        modules();
        if (route === "home" && app !== "classic") home();
        if (route === "home" && s.home !== "free") holdHomeTab(s.home);
        if (route === "profile") profileMeta();
        highlightsTab();
        countAside();
      }
      function markPosts(only) {
        const fresh = [];
        const focalId = route === "status" ? location.pathname.match(/\/status\/(\d+)/)?.[1] : void 0;
        const opHandle = route === "status" ? location.pathname.split("/")[1]?.toLowerCase() : void 0;
        for (const art of only ?? document.querySelectorAll("main article")) {
          if (!art.isConnected || art.parentElement?.closest("article")) continue;
          const pid = art.querySelector("time")?.closest("a")?.getAttribute("href") ?? art.querySelector('[data-testid="User-Name"] a')?.getAttribute("href") ?? "";
          if (art.hasAttribute("data-rx-seen") && art.dataset.rxPid === pid) {
            const own = art.querySelector('[data-testid="User-Name"]');
            let late = false;
            for (const q of art.querySelectorAll('div[role="link"][tabindex="0"]:not([data-rx-quote])'))
              if (q.querySelector('[data-testid="User-Name"]') && !(own && q.contains(own))) {
                late = true;
                break;
              }
            if (!late) continue;
          }
          art.dataset.rxPid = pid;
          for (const a of ["data-rx-op", "data-rx-pinned", "data-rx-focal", "data-rx-meta-done", "data-rx-translated", "data-rx-hastr"]) art.removeAttribute(a);
          art.closest("[data-rx-focalcell]")?.removeAttribute("data-rx-focalcell");
          for (const box of art.querySelectorAll("[data-rx-trbox], [data-rx-codecopy]")) box.remove();
          for (const t of art.querySelectorAll("[data-rx-coded]")) t.removeAttribute("data-rx-coded");
          for (const l of art.querySelectorAll("[data-rx-stocklist]")) {
            l.style.marginInlineStart = "";
            l.removeAttribute("data-rx-stocklist");
          }
          const prevRow = art.closest(ROW);
          if (prevRow?.getAttribute("data-rx-hide") === "ad") prevRow.removeAttribute("data-rx-hide");
          prevRow?.removeAttribute("data-rx-aside");
          art.setAttribute("data-rx-seen", "");
          fresh.push(art);
          for (const el of art.querySelectorAll("[data-rx-qav]")) el.removeAttribute("data-rx-qav");
          const ownName = art.querySelector('[data-testid="User-Name"]');
          for (const q of art.querySelectorAll("[data-rx-quote]")) q.removeAttribute("data-rx-quote");
          for (const q of art.querySelectorAll('div[role="link"][tabindex="0"]')) {
            if (!q.querySelector('[data-testid="User-Name"]') || ownName && q.contains(ownName)) continue;
            q.setAttribute("data-rx-quote", "");
            const qt = q.querySelector('[data-testid="tweetText"]');
            if (qt && !qt.hasAttribute("data-rx-longq") && (qt.textContent?.length ?? 0) >= 200) qt.dispatchEvent(new CustomEvent("rx:long", { bubbles: true }));
            let av = q.querySelector('[data-testid^="UserAvatar-Container"]');
            while (av?.parentElement && av.parentElement !== q && !av.parentElement.textContent?.trim()) av = av.parentElement;
            av?.setAttribute("data-rx-qav", "");
            q.removeAttribute("data-rx-qmedia");
            for (const el of q.querySelectorAll("[data-rx-qbox]")) el.removeAttribute("data-rx-qbox");
            for (const m of q.querySelectorAll('[data-testid="tweetPhoto"], [data-testid="videoPlayer"], [data-testid="card.wrapper"]')) {
              let box = m;
              while (box.parentElement && box.parentElement !== q && !box.parentElement.querySelector(':scope > * [data-testid="User-Name"], :scope > * [data-testid="tweetText"]')) box = box.parentElement;
              if (box === q || box.hasAttribute("data-rx-qbox")) continue;
              box.setAttribute("data-rx-qbox", "");
              if (!box.nextElementSibling) q.setAttribute("data-rx-qmedia", "");
            }
          }
          for (const el of art.querySelectorAll("[data-rx-affbadge]")) el.removeAttribute("data-rx-affbadge");
          for (const img of art.querySelectorAll('[data-testid="User-Name"] img[src*="profile_images"]')) {
            (img.closest('div[role="link"]') ?? img.parentElement)?.setAttribute("data-rx-affbadge", "");
          }
          const row = art.closest(ROW);
          const un = art.querySelector('[data-testid="User-Name"]');
          if (un) {
            const un2 = un.parentElement?.parentElement;
            un.children[1]?.setAttribute("data-rx-unh", "");
            un.parentElement?.setAttribute("data-rx-un1", "");
            un2?.setAttribute("data-rx-un2", "");
            un2?.parentElement?.setAttribute("data-rx-un3", "");
            un2?.nextElementSibling?.setAttribute("data-rx-caret", "");
            un.querySelector("a > time")?.parentElement?.parentElement?.setAttribute("data-rx-time", "");
          }
          const mg = art.querySelector(".x-middot-group");
          if (mg) {
            mg.parentElement?.setAttribute("data-rx-un3", "");
            mg.nextElementSibling?.setAttribute("data-rx-caret", "");
            mg.querySelector(":scope > span:last-child")?.setAttribute("data-rx-time", "");
          }
          const ctx = art.querySelector('[data-testid="socialContext"], article > .text-subtext2');
          for (const el of art.querySelectorAll("[data-rx-ctxicon]")) el.removeAttribute("data-rx-ctxicon");
          if (ctx?.matches('[data-testid="socialContext"]')) {
            let up = ctx.parentElement;
            for (let i = 0; up && up !== art && i < 6; i++, up = up.parentElement) {
              const first2 = up.firstElementChild;
              if (first2 && !first2.contains(ctx) && first2.tagName === "DIV" && first2.querySelector("svg")) {
                first2.setAttribute("data-rx-ctxicon", "");
                break;
              }
            }
          }
          if (/^pinned$/i.test(ctx?.textContent?.trim() ?? "")) art.setAttribute("data-rx-pinned", "");
          if (ctx?.matches('[data-testid="socialContext"]')) ctx.toggleAttribute("data-rx-rp", /\breposted$/i.test(ctx.textContent?.trim() ?? ""));
          if (row && isAd(art)) {
            row.setAttribute("data-rx-hide", "ad");
            continue;
          }
          if (route !== "status" || !focalId) continue;
          if (isFocal(art, focalId)) {
            art.setAttribute("data-rx-focal", "");
            art.closest("[data-navigation-stop]")?.setAttribute("data-rx-focal-row", "");
            const box = art.querySelector('[role="group"]')?.parentElement?.parentElement;
            const actbox = box && !box.querySelector('[data-testid="twitterArticleRichTextView"], [data-testid="tweetText"]') ? box : void 0;
            actbox?.setAttribute("data-rx-actbox", "");
            const sortrow = actbox?.lastElementChild;
            if (sortrow && !sortrow.querySelector('[role="group"]')) sortrow.setAttribute("data-rx-sortrow", "");
            beforePaint(() => focalLines(art));
            let m = art.querySelector("a > time");
            while (m?.parentElement && !m.parentElement.querySelector('[data-testid="tweetText"]')) m = m.parentElement;
            m?.setAttribute("data-rx-fmeta", "");
            art.closest('[data-testid="cellInnerDiv"]')?.setAttribute("data-rx-focalcell", "");
            if (s.views === "off") hideViews(art);
            fullDate(art);
            continue;
          }
          const author = authorOf(art);
          if (author && author === opHandle) art.setAttribute("data-rx-op", "");
          else if (row) {
            const text = art.querySelector(TEXT)?.textContent?.trim() ?? "";
            if (s.asideGrok && /(^|\s)@grok\b/i.test(text) && text.length < 160) row.setAttribute("data-rx-aside", "grok");
            else if (s.asideEmoji && text && isEmojiOnly(text) && !hasMedia(art)) row.setAttribute("data-rx-aside", "emoji");
          }
        }
        return fresh;
      }
      function isFocal(art, id) {
        if (app === "classic") return !!art.querySelector(`a[href$="/status/${id}"] time`);
        const row = art.closest("[data-navigation-stop]");
        return !!row && !row.matches('[role="link"]') && !!art.querySelector(`a[href$="/status/${id}"]`);
      }
      function fullDate(art) {
        const time = art.querySelector('a[href*="/status/"] time[datetime]');
        let when = time ? new Date(time.getAttribute("datetime")) : null;
        let el = time;
        if (!when) {
          el = [...art.querySelectorAll('a[href*="/status/"]')].find((a) => /\d{4}$/.test(a.textContent?.trim() ?? "")) ?? null;
          const parsed = el ? new Date((el.textContent ?? "").replace("·", "")) : null;
          when = parsed && !isNaN(+parsed) ? parsed : null;
        }
        if (!el || !when || isNaN(+when)) return;
        const t = when.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
        const d = when.toLocaleDateString([], { month: "long", day: "numeric", year: "numeric" });
        el.setAttribute("data-rx-date", `${t} · ${d}`);
      }
      function collapseCell(cell, why) {
        const h = cell.getBoundingClientRect().height;
        cell.setAttribute("data-rx-hide", why);
        const next = cell.nextElementSibling;
        if (!h || !next) return;
        const lifted = [];
        for (let c = next; c; c = c.nextElementSibling) {
          const el = c;
          const cur = parseFloat(el.style.translate.split(" ")[1] ?? "0") || 0;
          el.style.translate = `0 ${cur - h}px`;
          lifted.push(el);
        }
        const was = next.style.transform;
        const drop = () => {
          mo.disconnect();
          clearTimeout(timer2);
          for (const el of lifted) el.style.translate = "";
        };
        const mo = new MutationObserver(() => next.style.transform !== was && drop());
        mo.observe(next, { attributes: true, attributeFilter: ["style"] });
        const timer2 = window.setTimeout(drop, 900);
      }
      function hideTrendAds() {
        for (const t of document.querySelectorAll('[data-testid="trend"]:not([data-rx-adseen])')) {
          t.setAttribute("data-rx-adseen", "");
          for (const sp of t.querySelectorAll("span"))
            if (!sp.childElementCount && /^Promoted( by .+)?$/.test(sp.textContent?.trim() ?? "")) {
              (t.closest('[data-testid="cellInnerDiv"]') ?? t).setAttribute("data-rx-hide", "ad");
              break;
            }
        }
        for (const g of document.querySelectorAll('main [data-testid="cellInnerDiv"] [role="group"]:not([data-rx-adseen]):not(article *)')) {
          g.setAttribute("data-rx-adseen", "");
          if (/^Is this post relevant to your search\?/.test(g.textContent?.trim() ?? "")) g.closest('[data-testid="cellInnerDiv"]')?.setAttribute("data-rx-hide", "survey");
        }
        for (const hero of document.querySelectorAll('main [data-testid="eventHero"]:not([data-rx-adseen])')) {
          if (!hero.textContent?.trim()) continue;
          hero.setAttribute("data-rx-adseen", "");
          if (/Promoted by /.test(hero.textContent ?? "")) (hero.closest('[data-testid="cellInnerDiv"]') ?? hero).setAttribute("data-rx-hide", "ad");
        }
        if (route === "explore") {
          for (const cell of document.querySelectorAll('main [data-testid="cellInnerDiv"]')) {
            const guess = cell.getAttribute("data-rx-hide") === "promo?";
            const wordless = !cell.textContent?.trim();
            if (guess && !wordless) cell.removeAttribute("data-rx-hide");
            else if (!guess && !cell.hasAttribute("data-rx-hide") && wordless && cell.querySelector(':scope > div > div > div > [role="button"][tabindex]') && !cell.querySelector("[data-testid]")) collapseCell(cell, "promo?");
          }
          for (const cell of document.querySelectorAll('main [data-testid="cellInnerDiv"][data-rx-hide^="promo"]')) {
            const next = cell.nextElementSibling;
            if (next?.matches('[data-testid="cellInnerDiv"]:not([data-rx-hide])') && !next.textContent?.trim() && !next.querySelector('img, svg, [role="button"]')) collapseCell(next, "promo-rule");
          }
        }
        for (const img of document.querySelectorAll('main [role="button"] img[src*="/topics/topic/"]:not([data-rx-adseen])')) {
          img.setAttribute("data-rx-adseen", "");
          const cell = img.closest('[data-testid="cellInnerDiv"]') ?? img.closest('[role="button"]');
          cell?.setAttribute("data-rx-hide", "promo");
          const next = cell?.nextElementSibling;
          if (next?.matches('[data-testid="cellInnerDiv"]') && !next.textContent?.trim() && !next.querySelector("img, svg")) next.setAttribute("data-rx-hide", "promo");
        }
      }
      const BLANK = /^[\p{M}\p{Z}\p{C}\u115F\u1160\u3164\uFFA0\u2800]*$/u;
      function fillNames(roots) {
        const list = [];
        if (roots) for (const r of roots) list.push(...r.querySelectorAll('[data-testid="User-Name"]'));
        else list.push(...document.querySelectorAll('[data-testid="UserName"], [data-rx-hc-name]'));
        for (const un of list) {
          let leaf;
          for (const sp of un.querySelectorAll("span")) {
            if (!sp.childElementCount) {
              leaf = sp;
              break;
            }
          }
          if (!leaf) continue;
          const text = leaf.textContent ?? "";
          if (text.startsWith("@") || !BLANK.test(text)) {
            if (leaf.hasAttribute("data-rx-noname")) leaf.removeAttribute("data-rx-noname");
            continue;
          }
          const handle = /@([A-Za-z0-9_]{1,15})/.exec(un.textContent ?? "")?.[1];
          if (handle && leaf.getAttribute("data-rx-noname") !== handle) leaf.setAttribute("data-rx-noname", handle);
        }
      }
      function jfMarks() {
        const root = document.querySelector('[data-testid="primaryColumn"] .jetfuel-style-root');
        if (!root) return;
        const rgb = (v) => (v.match(/[\d.]+/g) ?? []).map(Number);
        const gray = (v) => {
          const [r, g, b] = rgb(v);
          if (r === void 0) return false;
          const hi = Math.max(r, g, b);
          const lo = Math.min(r, g, b);
          return hi - lo < 45 && (r + g + b) / 3 > 70 && (r + g + b) / 3 < 170;
        };
        const blueish = (v) => {
          const [r, , b, a] = rgb(v);
          return r !== void 0 && (a === void 0 || a > 0.3) && b > 180 && b - r > 60;
        };
        for (const p of root.querySelectorAll("p:not([data-rx-jf])")) {
          if (p.closest("article")) {
            p.setAttribute("data-rx-jf", "");
            continue;
          }
          const cs = getComputedStyle(p);
          const size = parseFloat(cs.fontSize);
          const weight = parseFloat(cs.fontWeight);
          let kind = "text";
          if (size >= 20) kind = "display";
          else if (weight >= 700 && size >= 16.5 && !p.closest("button, a")) kind = "title";
          else if (weight >= 700 && size >= 14.5 && !p.closest("button, a")) kind = "head";
          else if (blueish(cs.color)) kind = "link";
          else if (gray(cs.color)) kind = "sub";
          p.setAttribute("data-rx-jf", kind);
          for (let box = p.parentElement, i = 0; box && box !== root && i < 4; box = box.parentElement, i++) {
            if (box.hasAttribute("data-rx-jf")) break;
            const b = getComputedStyle(box);
            const round = parseFloat(b.borderTopLeftRadius);
            if (round < 20) continue;
            const h = box.getBoundingClientRect().height;
            const filled = b.backgroundColor !== "rgba(0, 0, 0, 0)";
            const [r, g, bl] = rgb(b.backgroundColor);
            const white = filled && r > 235 && g > 235 && bl > 235;
            const bordered = parseFloat(b.borderTopWidth) > 0;
            if (h >= 44 && filled) box.setAttribute("data-rx-jf", "cta");
            else if (h <= 26 && !bordered) box.setAttribute("data-rx-jf", "tag");
            else if (h <= 44) box.setAttribute("data-rx-jf", filled && !white && blueish(b.backgroundColor) || white ? "chip on" : "chip");
            break;
          }
        }
        for (const box of root.querySelectorAll('[data-rx-jf^="chip"]')) {
          const bg = getComputedStyle(box).backgroundColor;
          const [r, g, bl] = rgb(bg);
          const want = bg !== "rgba(0, 0, 0, 0)" && (blueish(bg) || r > 235 && g > 235 && bl > 235) ? "chip on" : "chip";
          if (box.getAttribute("data-rx-jf") !== want) box.setAttribute("data-rx-jf", want);
        }
        for (const bar of root.querySelectorAll("button > div:not([data-rx-jf]), button div:empty:not([data-rx-jf])")) {
          if (bar.childElementCount || bar.textContent) continue;
          const r = bar.getBoundingClientRect();
          if (r.height > 0 && r.height <= 5 && r.width > 20 && getComputedStyle(bar).backgroundColor !== "rgba(0, 0, 0, 0)") {
            bar.setAttribute("data-rx-jf", "bar");
            bar.closest("button")?.setAttribute("data-rx-jf", "tab on");
          }
        }
        for (const on2 of root.querySelectorAll('button[data-rx-jf="tab on"]'))
          for (const sib of on2.parentElement?.children ?? []) if (sib !== on2 && sib.tagName === "BUTTON" && !sib.hasAttribute("data-rx-jf")) sib.setAttribute("data-rx-jf", "tab");
        for (const on2 of root.querySelectorAll('button[data-rx-jf="tab on"]')) if (!on2.querySelector('[data-rx-jf="bar"]')) on2.setAttribute("data-rx-jf", "tab");
        for (const box of root.querySelectorAll("div:not([data-rx-jf]):has(> p[data-rx-jf])")) {
          const b = getComputedStyle(box);
          if (parseFloat(b.borderTopWidth) > 0 && parseFloat(b.borderTopLeftRadius) >= 12 && box.getBoundingClientRect().height > 60) box.setAttribute("data-rx-jf", "card");
        }
      }
      function markNotifications() {
        for (const cell of route === "notifications" ? document.querySelectorAll('main [data-testid="cellInnerDiv"]:not([data-rx-tipseen])') : []) {
          if (!cell.textContent?.trim()) continue;
          cell.setAttribute("data-rx-tipseen", "");
          if (cell.querySelector("article")) continue;
          if (cell.querySelector('[data-testid="inlinePrompt"]') || /^Control which conversations/i.test(cell.querySelector('h1, h2, [role="heading"]')?.textContent?.trim() ?? "")) cell.setAttribute("data-rx-hide", "tip");
        }
        for (const n of document.querySelectorAll('article[data-testid="notification"]:not([data-rx-kind])')) {
          const t = n.textContent ?? "";
          if (!t.trim()) continue;
          n.querySelector('ul[role="list"]')?.parentElement?.setAttribute("data-rx-faces", "");
          const nrow = n.firstElementChild;
          if (nrow && nrow.childElementCount === 3) nrow.lastElementChild.setAttribute("data-rx-nthumb", "");
          n.dataset.rxKind = /\bliked\b/.test(t) ? "like" : /\bfollowed you\b/.test(t) ? "follow" : /\breposted\b/.test(t) ? "repost" : "other";
        }
      }
      function hideSuggested() {
        const col = document.querySelector('[data-testid="primaryColumn"]');
        const tabs = col?.querySelector('nav [role="tablist"]');
        if (!col || !tabs) return;
        for (const cell of col.querySelectorAll('[data-testid="UserCell"]')) {
          if (!(cell.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING) || cell.closest("[data-rx-hide]")) continue;
          let block = cell;
          while (block.parentElement && !block.parentElement.querySelector('[data-testid="UserName"], [role="tablist"]')) block = block.parentElement;
          block.setAttribute("data-rx-hide", "suggested");
        }
      }
      function hideUpsell(top) {
        const headWrap = top?.parentElement?.parentElement ?? null;
        if (!headWrap || headWrap.querySelector('[data-rx-hide="upsell"]')) return;
        for (const sp of headWrap.querySelectorAll("span")) {
          if (sp.childElementCount || !/^You aren.t verified yet$/i.test(sp.textContent?.trim() ?? "")) continue;
          let box = sp;
          while (box && box !== headWrap && getComputedStyle(box).backgroundColor === "rgba(0, 0, 0, 0)") box = box.parentElement;
          if (box && box !== headWrap) box.setAttribute("data-rx-hide", "upsell");
          break;
        }
      }
      function isAd(art) {
        if (art.querySelector('[data-ad-disclosure], [data-testid="placementTracking"] [data-testid="top-impression-pixel"]')) return true;
        for (const el of art.querySelectorAll("span, a, div")) {
          if (el.childElementCount !== 0) continue;
          const t = el.textContent?.trim() ?? "";
          if ((t === "Ad" || t === "Promoted") && !el.closest(TEXT)) return true;
          if (t === "Boosted" && !el.closest(TEXT)) {
            if (s.boosted === "hide") return true;
            el.parentElement?.parentElement?.parentElement?.setAttribute("data-rx-boosted", "");
          }
        }
        return false;
      }
      function authorOf(art) {
        const a = art.querySelector(
          '[data-post-avatar] a[href^="/"], [data-testid="Tweet-User-Avatar"] a[href^="/"], [data-testid="User-Name"] a[href^="/"]'
        );
        return a?.getAttribute("href")?.slice(1).split("/")[0]?.toLowerCase();
      }
      function isEmojiOnly(t) {
        return t.replace(/[\p{Extended_Pictographic}\p{Emoji_Component}\p{Emoji_Modifier}\s‍️!?.,]/gu, "") === "";
      }
      function hasMedia(art) {
        return !!art.querySelector('video, [data-testid="tweetPhoto"], img:not([data-post-avatar] img):not(.x-avatar img):not([data-testid="Tweet-User-Avatar"] img)');
      }
      function hideViews(art) {
        for (const a of art.querySelectorAll('a[href$="/analytics"]')) a.setAttribute("data-rx-hide", "views");
        for (const el of art.querySelectorAll("div, span")) {
          if (el.childElementCount === 0 && el.textContent?.trim() === "Views") {
            const a = el.closest("a");
            if (!a) continue;
            a.setAttribute("data-rx-hide", "views");
            const sep = a.previousElementSibling;
            if (sep?.textContent?.trim() === "·") sep.setAttribute("data-rx-hide", "views");
          }
        }
      }
      const soon = /* @__PURE__ */ new Set();
      let soonQueued = false;
      function beforePaint(fn) {
        soon.add(fn);
        if (soonQueued) return;
        soonQueued = true;
        requestAnimationFrame(() => {
          soonQueued = false;
          const fns = [...soon];
          soon.clear();
          for (const f of fns) timed(`pre.${f.name}`, f);
        });
      }
      const strips = /* @__PURE__ */ new Set();
      function clipStrips() {
        const jobs = [];
        for (const art of strips) {
          strips.delete(art);
          if (!art.isConnected) continue;
          for (const list of art.querySelectorAll('[data-testid="ScrollSnap-SwipeableList"]')) {
            const strip = list.closest("nav") ?? list.parentElement;
            const name = art.querySelector('[data-testid="User-Name"], [data-testid="tweetText"]');
            const bar = art.querySelector('[role="group"]:not([aria-roledescription])');
            if (!strip || !name) continue;
            const sr = strip.getBoundingClientRect();
            if (!sr.width) continue;
            const edge = art.hasAttribute("data-rx-focal") && art.querySelector('[data-testid="tweetText"]') || name;
            const l = Math.max(0, Math.round(edge.getBoundingClientRect().left - sr.left));
            const right = art.hasAttribute("data-rx-focal") || !bar ? art.getBoundingClientRect().right - 16 : bar.getBoundingClientRect().right;
            jobs.push({ strip, l, r: Math.max(0, Math.round(sr.right - right)) });
          }
        }
        for (const { strip, l, r } of jobs) {
          strip.style.setProperty("--rx-cl", `${l}px`);
          strip.style.setProperty("--rx-cr", `${r}px`);
          if (!strip.hasAttribute("data-rx-strip")) strip.setAttribute("data-rx-strip", "");
        }
      }
      const VIDEO = /^(youtube\.com|youtu\.be|m\.youtube\.com|vimeo\.com|twitch\.tv|loom\.com|tiktok\.com|instagram\.com|dribbble\.com|behance\.net|are\.na|open\.spotify\.com|soundcloud\.com)$/;
      const TEXTCARD = /^(github\.com|gist\.github\.com|gitlab\.com|npmjs\.com|pypi\.org|crates\.io)$/i;
      function cleanTitle(t, domain) {
        const base = domain.split(".").slice(-2, -1)[0]?.toLowerCase() ?? "";
        if (!base) return t;
        const squash = (x) => x.toLowerCase().replace(/[^a-z0-9]/g, "");
        const lead = t.match(/^(.{1,24}?)\s+[|–—·-]\s+(.+)$/);
        if (lead?.[1] && lead[2] && squash(lead[1]).includes(base)) return lead[2];
        const end = t.match(/^(.+)\s+[|–—·-]\s+(.{1,24})$/);
        if (end?.[1] && end[2] && squash(end[2]).includes(base)) return end[1];
        return t;
      }
      function metaLines() {
        const todo = new Set(dirty);
        dirty.clear();
        for (const el of document.querySelectorAll('main article:not([data-rx-meta-done]), [aria-modal="true"] [role="dialog"]:not([data-rx-meta-done])')) todo.add(el);
        for (const box of document.querySelectorAll('[data-testid^="tweetTextarea_"]:not([data-testid$="_label"]), .public-DraftEditor-content')) {
          let el = box;
          while (el && el !== document.body && !el.querySelector('[data-testid^="tweetButton"], [data-testid="toolBar"]')) el = el.parentElement;
          if (!el || el === document.body) continue;
          el.setAttribute("data-rx-composer", "");
          const sheet = el.closest('#layers [aria-modal="true"][role="dialog"]');
          if (sheet && !sheet.querySelector("[data-rx-cbar]") && !sheet.querySelector("article")) {
            const face = sheet.querySelector('[data-testid^="UserAvatar-Container"] img')?.src ?? "";
            let bar = sheet.querySelector('[data-testid="app-bar-close"]');
            while (bar?.parentElement && !bar.parentElement.contains(el)) bar = bar.parentElement;
            if (bar && /^https:\/\/pbs\.twimg\.com\/[\w\-./%]+$/.test(face)) {
              sheet.style.setProperty("--rx-me", `url("${face}")`);
              bar.setAttribute("data-rx-cbar", "");
              sheet.setAttribute("data-rx-sheet", "");
            }
          }
          let area = el;
          for (let i = 0; i < 3 && area.parentElement && !/replying to/i.test(area.textContent ?? ""); i++) area = area.parentElement;
          area.removeAttribute("data-rx-meta-done");
          todo.add(area);
        }
        beforePaint(clipStrips);
        for (const art of todo) {
          if (!art.isConnected) continue;
          art.setAttribute("data-rx-meta-done", "");
          for (const a of art.querySelectorAll('[data-testid="card.layoutLarge.media"] a[aria-label]:not([data-rx-domain])')) {
            const l = a.getAttribute("aria-label").trim();
            const sp = l.indexOf(" ");
            const first2 = sp > 0 ? l.slice(0, sp) : l;
            const isDomain = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(first2);
            const domain = isDomain ? first2.replace(/^www\./i, "") : "";
            a.dataset.rxDomain = domain;
            a.dataset.rxTitle = cleanTitle(isDomain ? l.slice(sp + 1) : l, domain);
            if (TEXTCARD.test(domain)) {
              a.setAttribute("data-rx-textcard", "");
              const m = a.dataset.rxTitle.match(/^(\S{1,80}):\s+(.+)$/);
              if (m) a.dataset.rxTitle = m[1];
              a.firstElementChild?.setAttribute("data-rx-carddesc", m ? m[2].replace(/^(:[a-z0-9_+-]+:\s*)+/i, "") : "");
            }
          }
          for (const a of art.querySelectorAll('a[href*="/article/"]:not([data-rx-xart])')) {
            const texts = [...a.querySelectorAll("span, div")].filter((e) => !e.childElementCount && e.textContent?.trim());
            if (!texts.length) continue;
            a.setAttribute("data-rx-xart", "");
            const badge = texts.find((e) => /^article$/i.test(e.textContent.trim()));
            let b = badge;
            while (b?.parentElement && b.parentElement !== a && !b.parentElement.querySelector("svg ~ *, * ~ svg")) b = b.parentElement;
            (b?.parentElement && b.parentElement !== a ? b.parentElement : b)?.setAttribute("data-rx-xart-badge", "");
            const rest = texts.filter((e) => e !== badge);
            rest[0]?.setAttribute("data-rx-xart-title", "");
            rest[1]?.setAttribute("data-rx-xart-text", "");
          }
          for (const a of art.querySelectorAll('a[href^="/search"]:not([data-rx-stock])')) {
            if (!a.querySelector(".recharts-responsive-container") && !(/(%24|\$)[A-Za-z]/.test(a.getAttribute("href") ?? "") && a.closest('[data-testid="ScrollSnap-List"]'))) continue;
            a.setAttribute("data-rx-stock", "");
            const texts = [...a.querySelectorAll("span")].filter((e) => !e.childElementCount && e.textContent?.trim());
            texts[0]?.closest('[class*="css-146c3p1"]')?.setAttribute("data-rx-stock-name", "");
            const tick = texts[1]?.closest('[class*="css-146c3p1"]')?.parentElement;
            tick?.setAttribute("data-rx-stock-row", "");
            tick?.children[1]?.setAttribute("data-rx-stock-px", "");
            a.querySelector("img")?.closest('[class*="r-bnwqim"]')?.setAttribute("data-rx-stock-logo", "");
            queueMicrotask(() => queueMicrotask(() => {
              const list = a.closest('[data-testid="ScrollSnap-List"]');
              const edge = art.querySelector('[data-testid="tweetText"], [data-testid="User-Name"]');
              if (!list || !edge || !a.isConnected) return;
              const dx = Math.round(a.getBoundingClientRect().left - edge.getBoundingClientRect().left);
              if (Math.abs(dx) > 1) {
                list.style.marginInlineStart = `${(parseFloat(list.style.marginInlineStart) || 0) - dx}px`;
                list.setAttribute("data-rx-stocklist", "");
              }
            }));
          }
          for (const d of art.querySelectorAll('[data-testid="card.layoutSmall.detail"]')) {
            const src = d.firstElementChild?.textContent?.trim().toLowerCase().replace(/^www\./, "") ?? "";
            d.firstElementChild?.setAttribute("data-rx-cardsrc", "");
            d.children[1]?.setAttribute("data-rx-cardtitle", "");
            d.children[2]?.setAttribute("data-rx-cardtext", "");
            const w = d.closest('[data-testid="card.wrapper"]');
            const media = w?.querySelector('[data-testid="card.layoutSmall.media"]');
            const video = VIDEO.test(src) && !!media?.querySelector("img");
            w?.toggleAttribute("data-rx-videocard", video);
            media?.parentElement?.toggleAttribute("data-rx-videorow", video);
          }
          if (art.querySelector('[data-testid="ScrollSnap-SwipeableList"]')) strips.add(art);
          const trLine = (line) => {
            let row = line;
            const WORDS = ':scope > [data-testid="tweetText"], :scope > div > [data-testid="tweetText"]';
            for (let i = 0; i < 4 && row.parentElement && !row.parentElement.querySelector(WORDS); i++) row = row.parentElement;
            if (row.parentElement?.querySelector(WORDS)) {
              row.setAttribute("data-rx-trline", "");
              row.closest("article")?.querySelector('[role="group"] > [data-rx-tr]')?.remove();
              if (!row.querySelector("[data-rx-askgrok]")) {
                const b = document.createElement("button");
                b.type = "button";
                b.setAttribute("data-rx-askgrok", "");
                b.setAttribute("aria-label", "Explain this post with Grok");
                b.textContent = "grok";
                b.addEventListener("click", (e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  row.closest("article")?.querySelector('[aria-label="Grok actions"]')?.click();
                });
                row.append(b);
              }
            }
          };
          for (const m of art.querySelectorAll("[data-rx-meta]")) if (!m.closest("[data-rx-trline]") && /^(translated from |show original)/i.test((m.textContent ?? "").trim())) trLine(m);
          for (const el of art.querySelectorAll("span, a, button, div")) {
            if (el.childElementCount && el.firstChild?.nodeType === 3 && /^\s*replying to\s*$/i.test(el.firstChild.textContent ?? "") && !el.closest("[data-rx-meta]")) {
              el.setAttribute("data-rx-meta", "");
              el.setAttribute("data-rx-replying", "");
              if (el.closest('[data-testid="inline_reply_offscreen"]')) {
                let row = el;
                while (row.parentElement && !row.parentElement.querySelector('.DraftEditor-root, [data-testid^="tweetTextarea_"]')) row = row.parentElement;
                row.setAttribute("data-rx-hide", "replying");
              }
              el.parentElement?.setAttribute("data-rx-meta-row", "");
              continue;
            }
            if (el.childElementCount !== 0 || el.closest("[data-rx-meta]")) continue;
            const t = el.textContent?.trim() ?? "";
            if (/^(relevant|recent|likes|most liked)$/i.test(t)) {
              const btn = el.closest('button[aria-haspopup="menu"], [role="button"][aria-haspopup="menu"]');
              if (btn) {
                btn.setAttribute("data-rx-sort", "");
                continue;
              }
            }
            if (/^rate this translation:?$/i.test(t)) {
              let row = el;
              while (row.parentElement && row.parentElement !== art && !row.parentElement.querySelector('[data-testid="tweetText"]')) row = row.parentElement;
              row.setAttribute("data-rx-hide", "rate");
              continue;
            }
            if (/^(boost|promote)$/i.test(t) && el.closest('button, [role="button"], a')) {
              el.closest('button, [role="button"], a').setAttribute("data-rx-hide", "boost");
              continue;
            }
            if (/^edit image$/i.test(t)) {
              (el.closest('button, [role="button"], a') ?? el).setAttribute("data-rx-hide", "edit-image");
              continue;
            }
            if (!t || t.length > 48 || !META.test(t) || el.closest(TEXT)) continue;
            const line = /^show (more|this thread|replies|more replies|probable spam)$/i.test(t) ? el.closest('a, button, [role="button"]') ?? el : (el.closest('a, button, [role="button"]') ?? el).parentElement ?? el;
            line.setAttribute("data-rx-meta", "");
            if (/^replying to$/i.test(t) && line.closest('[data-testid="inline_reply_offscreen"]')) {
              let row = line;
              while (row.parentElement && !row.parentElement.querySelector('.DraftEditor-root, [data-testid^="tweetTextarea_"]')) row = row.parentElement;
              row.setAttribute("data-rx-hide", "replying");
            }
            if (/^show more$/i.test(t)) line.setAttribute("data-rx-more", "");
            line.parentElement?.setAttribute("data-rx-meta-row", "");
            line.previousElementSibling?.setAttribute("data-rx-meta-prev", "");
            if (/^(translated from .+|show original)$/i.test(t)) trLine(line);
            for (const svg of line.querySelectorAll("svg")) {
              let n = svg;
              while (n.parentElement && n.parentElement !== line && !(n.parentElement.textContent ?? "").trim()) n = n.parentElement;
              n.setAttribute("data-rx-hide", "icon");
            }
          }
        }
      }
      function classicMarks(only) {
        if (route === "profile") {
          for (const b of document.querySelectorAll('[data-testid="primaryColumn"] :is(button, a)[aria-label]:not([data-testid]):not([data-rx-hide]):not([data-rx-lbl])')) {
            b.setAttribute("data-rx-lbl", "");
            const label = b.getAttribute("aria-label") ?? "";
            if (/grok|money|tip|subscribe|profile summary/i.test(label)) b.setAttribute("data-rx-hide", "profile-extra");
          }
          const name = document.querySelector('[data-testid="primaryColumn"] [data-testid="UserName"]');
          const top = name?.parentElement;
          const bannerBox = top?.previousElementSibling;
          if (bannerBox && !bannerBox.hasAttribute("data-rx-banner-box") && !bannerBox.querySelector('[data-testid="UserName"]')) bannerBox.setAttribute("data-rx-banner-box", "");
          if (top && !top.hasAttribute("data-rx-profile-head")) {
            top.setAttribute("data-rx-profile-head", "");
            top.firstElementChild?.setAttribute("data-rx-profile-top", "");
          }
          if (top && name) {
            let i = 0;
            for (let c = name.nextElementSibling; c; c = c.nextElementSibling, i++) {
              const v = i === 0 ? "1" : i === 1 ? "2" : "n";
              if (c.getAttribute("data-rx-phrow") !== v) c.setAttribute("data-rx-phrow", v);
            }
          }
          hideUpsell(top ?? null);
          hideSuggested();
          if (top) {
            for (const b of top.querySelectorAll('button[dir="ltr"]:not([data-rx-fcount]):not([data-testid])'))
              if (/^[\d.,]+[KMB]?\s+(Following|Followers?)$/i.test(b.textContent?.trim() ?? "")) b.setAttribute("data-rx-fcount", "");
          }
          const who = location.pathname.split("/")[1]?.toLowerCase() ?? "";
          if (top && top.dataset.rxNameFor !== who) {
            top.dataset.rxNameFor = who;
            top.removeAttribute("data-rx-namewrap");
            beforePaint(() => {
              const n = top.querySelector('[data-testid="UserName"] > div > div > div > div:first-child [dir]');
              if (!n) return;
              const lh = parseFloat(getComputedStyle(n).lineHeight) || 30;
              if (n.getBoundingClientRect().height > lh * 1.5) top.setAttribute("data-rx-namewrap", "");
            });
          }
        }
        const input = document.querySelector('input[data-testid="SearchBox_Search_Input"]:not([data-rx-seen])');
        if (input) {
          input.setAttribute("data-rx-seen", "");
          let el = input.parentElement;
          for (let i = 0; el && i < 8; i++, el = el.parentElement) {
            if (parseFloat(getComputedStyle(el).borderTopLeftRadius) > 14) {
              el.setAttribute("data-rx-searchbox", "");
              break;
            }
          }
        }
        for (const cell of document.querySelectorAll('[data-testid="primaryColumn"] [data-testid="cellInnerDiv"]:not([data-rx-cell])')) {
          if (cell.querySelector("article")) {
            cell.setAttribute("data-rx-cell", "");
            continue;
          }
          const suggestion = cell.querySelector('[data-testid="UserCell"], a[href^="/i/connect_people"], [data-testid="trend"]');
          if (!suggestion && !cell.textContent?.trim() && !cell.querySelector("img, video")) {
            if (!cell.hasAttribute("data-rx-emptycell")) cell.setAttribute("data-rx-emptycell", "");
            continue;
          }
          cell.removeAttribute("data-rx-emptycell");
          cell.setAttribute("data-rx-cell", "");
          const peopleList = /\/(followers|following|verified_followers|followers_you_follow|members|subscribers)\b/.test(location.pathname);
          if (suggestion && (route === "home" || route === "status" || route === "profile" && !peopleList)) cell.setAttribute("data-rx-hide", "module");
        }
        const roots = only ? [...only] : [document];
        for (const root of roots) {
          for (const b of root.querySelectorAll('[role="group"] :is([data-testid="bookmark"], [data-testid="removeBookmark"])')) {
            let w = b;
            while (w && w.parentElement && w.parentElement.getAttribute("role") !== "group") w = w.parentElement;
            if (w && !w.hasAttribute("data-rx-right")) w.setAttribute("data-rx-right", "");
          }
          for (const a of root.querySelectorAll('[role="group"] a[href$="/analytics"]:not([data-rx-views])')) {
            a.setAttribute("data-rx-views", "");
            a.parentElement?.setAttribute("data-rx-hide", "views");
          }
        }
        for (const art of only ?? document.querySelectorAll("main article[data-rx-pid]")) {
          if (!art.dataset.rxPid || art.dataset.rxTrFor === art.dataset.rxPid || !art.closest("main")) continue;
          if (offerTranslate(art)) art.dataset.rxTrFor = art.dataset.rxPid;
        }
        if (route === "home" && !document.querySelector('[data-rx-hide="composer"]')) {
          const bar = document.querySelector('[aria-label="Home timeline"] [data-testid="toolBar"]');
          let el = bar;
          while (el && el.parentElement?.getAttribute("aria-label") !== "Home timeline") el = el.parentElement;
          if (el && !el.querySelector('[data-testid="cellInnerDiv"], [role="tablist"][data-testid="ScrollSnap-List"]:not([data-testid="toolBar"] *)')) el.setAttribute("data-rx-hide", "composer");
        }
      }
      function hoverCardParts() {
        for (const card of document.querySelectorAll('[data-testid="HoverCard"][data-rx-card]')) {
          const handle = card.querySelector("[data-rx-handle]");
          const av = card.querySelector('[data-testid^="UserAvatar-Container"]');
          const top = av?.parentElement;
          const inner = top?.parentElement;
          if (!handle || !av || !top || !inner) continue;
          if (!inner.hasAttribute("data-rx-hc-inner")) inner.setAttribute("data-rx-hc-inner", "");
          if (!top.hasAttribute("data-rx-hc-top")) top.setAttribute("data-rx-hc-top", "");
          if (!av.hasAttribute("data-rx-hc-av")) av.setAttribute("data-rx-hc-av", "");
          for (const c of top.children) {
            if (c === av) continue;
            const want = c.querySelector('button, [role="button"]') ? "data-rx-hc-btn" : "data-rx-hc-sr";
            for (const a of ["data-rx-hc-btn", "data-rx-hc-sr"]) if (c.hasAttribute(a) !== (a === want)) c.toggleAttribute(a, a === want);
          }
          for (const c of inner.children) {
            if (c === top) continue;
            const want = c.contains(handle) ? "data-rx-hc-name" : c.querySelector('a[href$="/following"], a[href$="/followers"], a[href$="/verified_followers"]') ? "data-rx-hc-counts" : c.querySelector('a[href$="/followers_you_follow"]') ? "data-rx-hc-known" : !c.querySelector("[data-rx-hide]") && c.textContent?.trim() ? "data-rx-hc-bio" : "";
            for (const a of ["data-rx-hc-name", "data-rx-hc-counts", "data-rx-hc-known", "data-rx-hc-bio"]) if (c.hasAttribute(a) !== (a === want)) c.toggleAttribute(a, a === want);
          }
        }
      }
      function hoverCards() {
        for (const card of document.querySelectorAll('[data-testid="HoverCard"]:not([data-rx-card])')) {
          const leaves = [...card.querySelectorAll("span, div")].filter((e) => e.childElementCount === 0 && e.textContent?.trim());
          const at = leaves.findIndex((e) => /^@\w{1,15}$/.test(e.textContent.trim()));
          if (at < 0) continue;
          card.setAttribute("data-rx-card", "");
          leaves[at].setAttribute("data-rx-handle", "");
          if (at > 0) leaves[at - 1].setAttribute("data-rx-name", "");
          for (const b of card.querySelectorAll('button, [role="button"], a')) {
            const t = b.textContent?.trim() ?? "";
            if (/^(profile summary|explain this profile)$/i.test(t)) b.setAttribute("data-rx-hide", "grok");
            else if (!t && b.querySelector("svg") && !b.querySelector("img")) b.setAttribute("data-rx-hide", "money");
          }
          for (const el of leaves) {
            if (/^Not followed by anyone you/.test(el.textContent.trim())) (el.closest("a") ?? el).setAttribute("data-rx-hide", "not-followed");
            else if (/^Followed by /.test(el.textContent.trim())) el.setAttribute("data-rx-meta", "");
          }
        }
      }
      function pills() {
        for (const b of document.querySelectorAll('main :is(button, [role="button"]):not([data-rx-pill])')) {
          if (/^show [\d,.]+[km]? (new )?posts?$/i.test(b.textContent?.trim() ?? "")) b.setAttribute("data-rx-pill", "");
        }
      }
      function newPostsRow() {
        for (const b of document.querySelectorAll('main [data-testid="cellInnerDiv"] button[role="button"]:not([data-testid])')) {
          if (b.closest("article")) continue;
          const m = (b.textContent?.trim() ?? "").match(/^show ([\d,.]+[km]?) (?:new )?posts?$/i);
          const n = m?.[1] ?? null;
          if (n === null) b.removeAttribute("data-rx-newposts");
          else if (b.getAttribute("data-rx-newposts") !== n) b.setAttribute("data-rx-newposts", n);
        }
      }
      function highlightsTab() {
        const list = document.querySelector('[data-testid="primaryColumn"] nav [role="tablist"]');
        const mine = list?.querySelector("a[data-rx-hltab]");
        const who = location.pathname.split("/")[1] ?? "";
        if (!list || !s.highlights || route !== "profile" || !who) {
          mine?.remove();
          return;
        }
        const path2 = `/${who}/highlights`;
        const on2 = location.pathname.toLowerCase() === path2.toLowerCase();
        if (mine && mine.getAttribute("href") === path2) {
          mine.toggleAttribute("data-rx-on", on2);
          return;
        }
        mine?.remove();
        const a = document.createElement("a");
        a.href = path2;
        a.textContent = "亮点";
        a.setAttribute("data-rx-hltab", "");
        a.toggleAttribute("data-rx-on", on2);
        a.addEventListener("click", (e) => {
          e.preventDefault();
          go(path2);
        });
        list.append(a);
      }
      function profileMeta() {
        const head = document.querySelector('main [class*="[--profile-avatar-size:"]') ?? document.querySelector('[data-testid="UserProfileHeader_Items"]')?.parentElement?.parentElement;
        if (!head) return;
        for (const a of head.querySelectorAll('a[href*="/creator-subscriptions"]:not([data-rx-subs])')) {
          a.setAttribute("data-rx-subs", "");
          a.parentElement?.setAttribute("data-rx-hide", "subscriptions");
        }
        const row = head.querySelector('a[href$="/following"]')?.parentElement?.parentElement;
        if (row && !row.hasAttribute("data-rx-countsrow")) row.setAttribute("data-rx-countsrow", "");
        for (const el of head.querySelectorAll("span")) {
          if (el.childElementCount || !/^affiliates?$/i.test(el.textContent?.trim() ?? "")) continue;
          const unit = el.closest('a, button, [role="button"], [role="link"]') ?? el.parentElement?.parentElement;
          unit?.setAttribute("data-rx-affil", "");
          for (const n of unit?.querySelectorAll("span") ?? []) {
            if (!n.childElementCount && /^[\d.,]+[KMkm]?$/.test(n.textContent?.trim() ?? "")) n.setAttribute("data-rx-affil-n", "");
          }
        }
        for (const el of head.querySelectorAll("span, div")) {
          if (el.childElementCount || !/^follows you$/i.test(el.textContent?.trim() ?? "")) continue;
          const tag2 = el.closest('[data-testid="userFollowIndicator"]') ?? el.parentElement ?? el;
          tag2.setAttribute("data-rx-follows", "");
        }
        const re = /^(Not followed by anyone you|Followed by )/;
        for (const el of head.querySelectorAll("div, span, a")) {
          if (el.hasAttribute("data-rx-meta")) continue;
          const t = el.textContent?.trim() ?? "";
          if (re.test(t) && ![...el.children].some((c) => re.test(c.textContent?.trim() ?? ""))) {
            if (/^Not followed/.test(t)) {
              let block = el;
              while (block.parentElement && block.parentElement !== head && head.contains(block.parentElement)) block = block.parentElement;
              block.setAttribute("data-rx-hide", "not-followed");
              continue;
            }
            el.setAttribute("data-rx-meta", "");
            el.parentElement?.setAttribute("data-rx-meta-row", "");
            el.previousElementSibling?.setAttribute("data-rx-meta-prev", "");
          }
        }
      }
      let asideCount = { grok: 0, emoji: 0 };
      function countAside() {
        const next = { grok: 0, emoji: 0 };
        for (const row of document.querySelectorAll("[data-rx-aside]")) next[row.dataset.rxAside]++;
        if (next.grok !== asideCount.grok || next.emoji !== asideCount.emoji) {
          asideCount = next;
          ui?.aside(next, html2.hasAttribute("data-rx-reveal"));
        }
      }
      let markedId = null;
      const seenStart = readSeen();
      let seenMax = seenStart;
      let seenTimer = 0;
      const io = new IntersectionObserver(
        (entries) => {
          if (!followingActive()) return;
          for (const e of entries) {
            if (!e.isIntersecting) continue;
            const id = postId(e.target);
            if (id && !isRepost(e.target) && (!seenMax || BigInt(id) > BigInt(seenMax.id))) {
              seenMax = { id, at: Date.now() };
              clearTimeout(seenTimer);
              seenTimer = window.setTimeout(() => void __rxBrowser.storage.local.set({ "rx:seen": seenMax }), 1500);
            }
          }
        },
        { threshold: 0.6 }
      );
      function followingTab() {
        return document.querySelector('[data-pinned-timeline="following"]') ?? [...document.querySelectorAll('main [role="tab"]')].find((t) => t.textContent?.trim() === "Following") ?? null;
      }
      function followingActive() {
        return followingTab()?.getAttribute("aria-selected") === "true";
      }
      function postId(el) {
        const href2 = el.querySelector('[data-href*="/status/"]')?.dataset.href ?? (el.matches("[data-href]") ? el.dataset.href : void 0) ?? // (The first <time> can belong to a quoted post, which is not a link:
        // take the first one that is.)
        el.querySelector('a[href*="/status/"] time')?.closest("a")?.getAttribute("href") ?? el.dataset.rxPid ?? void 0;
        return href2?.match(/\/status\/(\d+)/)?.[1];
      }
      function isRepost(el) {
        const ctx = el.querySelector('[data-testid="socialContext"], article > .text-subtext2');
        return /repost/i.test(ctx?.textContent ?? "");
      }
      let lastHold = 0;
      window.addEventListener("popstate", () => lastPop = Date.now());
      document.addEventListener("click", (e) => {
        if (e.isTrusted && route === "home" && e.target?.closest?.('main [role="tab"]')) homeOpened = true;
      }, true);
      function holdHomeTab(which) {
        if (homeOpened) return;
        const tab = which === "following" ? followingTab() : document.querySelector('[data-pinned-timeline="for-you"]') ?? [...document.querySelectorAll('main [role="tab"]')].find((t) => t.textContent?.trim() === "For you") ?? null;
        if (!tab) return;
        if (tab.getAttribute("aria-selected") === "true") return void (homeOpened = true);
        if (Date.now() - lastHold < 1500) return;
        lastHold = Date.now();
        tab.click();
      }
      function home() {
        hideComposer();
        if (!followingActive()) return;
        const rows = [...document.querySelectorAll(`main :is(${ROW}):has(article)`)];
        rows.forEach((row, i) => {
          const id = postId(row);
          if (!id) return;
          if (row.dataset.rxObserved !== id) {
            row.dataset.rxObserved = id;
            io.observe(row);
          }
          if (!markedId && s.marker && seenStart && i > 0 && !isRepost(row) && BigInt(id) <= BigInt(seenStart.id)) markedId = id;
          if (markedId === id) row.setAttribute("data-rx-mark", `上次看到这里 · ${clock(seenStart.at)}`);
          else row.removeAttribute("data-rx-mark");
        });
      }
      function hideComposer() {
        const main = document.querySelector("main");
        if (!main || main.querySelector('[data-rx-hide="composer"]')) return;
        const box = main.querySelector('[contenteditable="true"], textarea');
        if (!box || box.closest('[role="dialog"]')) return;
        let el = box;
        while (el.parentElement && el.parentElement !== main) {
          const p = el.parentElement;
          if ([...p.children].some((c) => c !== el && c.querySelector(`section, article, [role="tablist"], ${ROW}`))) break;
          el = p;
        }
        if (el !== main && !el.querySelector('article, [role="tablist"]')) el.setAttribute("data-rx-hide", "composer");
      }
      function readSeen() {
        try {
          const v = JSON.parse(localStorage.getItem("rx:seen") ?? "null");
          return v && /^\d+$/.test(v.id) ? v : null;
        } catch {
          return null;
        }
      }
      void __rxBrowser.storage.local.get("rx:seen").then((got) => {
        const v = got["rx:seen"];
        if (v?.id && /^\d+$/.test(v.id)) {
          try {
            localStorage.setItem("rx:seen", JSON.stringify(v));
          } catch {
          }
        }
      });
      addEventListener("pagehide", () => {
        if (seenMax) {
          try {
            localStorage.setItem("rx:seen", JSON.stringify(seenMax));
          } catch {
          }
        }
      });
      const sigSeen = (() => {
        try {
          const v = JSON.parse(localStorage.getItem("rx:sig") ?? "[]");
          return Array.isArray(v) ? v.filter((n) => typeof n === "number").slice(-500) : [];
        } catch {
          return [];
        }
      })();
      addEventListener("pagehide", () => {
        try {
          localStorage.setItem("rx:sig", JSON.stringify(sigSeen.slice(-500)));
        } catch {
        }
      });
      function metric(label, word) {
        const m = label.match(new RegExp(`([\\d,.]+)\\s*${word}`, "i"));
        return m ? Number(m[1].replace(/,/g, "")) || 0 : 0;
      }
      function signals(only) {
        if (!s.signal) return;
        for (const art of only ?? document.querySelectorAll("main article")) {
          if (!art.isConnected || art.parentElement?.closest("article")) continue;
          const href2 = art.querySelector("time")?.closest("a")?.getAttribute("href") ?? art.closest("[data-href]")?.dataset.href;
          const id = href2?.match(/\/status\/(\d+)/)?.[1];
          if (!id || art.dataset.rxSigId === id) continue;
          const label = art.querySelector('[role="group"][aria-label]')?.getAttribute("aria-label") ?? "";
          if (!label) continue;
          art.dataset.rxSigId = id;
          art.removeAttribute("data-rx-signal");
          const replies = metric(label, "repl");
          const reposts = metric(label, "repost");
          const likes = metric(label, "like");
          const saves = metric(label, "bookmark");
          const views = metric(label, "view");
          const posted = Number((BigInt(id) >> 22n) + 1288834974657n);
          const hours = Math.max(0, (Date.now() - posted) / 36e5);
          const velocity = (likes + 2 * reposts + 4 * saves) / Math.pow(hours + 2, 1.5);
          const saveRate = views ? saves / views : 0;
          const score = velocity * (1 + Math.min(saveRate * 100, 5));
          sigSeen.push(score);
          if (sigSeen.length > 500) sigSeen.shift();
          if (replies > likes && likes > 20) continue;
          let top = false;
          let pct = 0;
          if (sigSeen.length >= 30) {
            const sorted = [...sigSeen].sort((a, b) => a - b);
            const rank = sorted.findIndex((v) => v >= score);
            pct = Math.max(1, Math.round((1 - rank / sorted.length) * 100));
            top = score >= (sorted[Math.floor(sorted.length * 0.95)] ?? Infinity) && score > 0;
          } else {
            top = saveRate >= 0.015 && likes >= 100;
          }
          if (!top) continue;
          art.setAttribute("data-rx-signal", "");
          const why = [pct ? `前 ${pct}%` : "热门", saveRate ? `书签率 ${(saveRate * 100).toFixed(saveRate < 0.01 ? 2 : 1)}%` : ""].filter(Boolean).join(" · ");
          art.querySelector("[data-rx-time]")?.setAttribute("data-rx-why", why);
        }
      }
      const trIo = new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            if (!e.isIntersecting) continue;
            trIo.unobserve(e.target);
            translatePost(e.target);
          }
        },
        { rootMargin: "0px 0px 600px 0px" }
      );
      function watchTranslations(only) {
        if (!s.enabled || !s.translate || html2.dataset.xGrokTranslatorReady === "1") return;
        for (const art of only ?? document.querySelectorAll('main article, [aria-modal="true"] article')) {
          if (!art.isConnected) continue;
          const id = postId(art) ?? "";
          if (art.dataset.rxTrId === id) continue;
          art.dataset.rxTrId = id;
          trIo.observe(art);
        }
      }
      function modules() {
        for (const h of document.querySelectorAll(`main :is(${ROW}) :is(h2, h3, [role="heading"]):not([data-rx-seen])`)) {
          h.setAttribute("data-rx-seen", "");
          const row = h.closest(ROW);
          if (!row || row.querySelector("article")) continue;
          const t = h.textContent?.trim() ?? "";
          if (NOISE.test(t)) {
            row.setAttribute("data-rx-hide", "module");
            if (/discover more|more posts|related posts/i.test(t)) row.setAttribute("data-rx-discover", "");
          }
        }
        for (const d of document.querySelectorAll("[data-rx-discover]")) {
          for (let n = d.nextElementSibling; n; n = n.nextElementSibling) if (n.getAttribute("data-rx-hide") !== "discover") n.setAttribute("data-rx-hide", "discover");
        }
      }
      function ledger(only) {
        if (app !== "classic") return;
        const n = (g, sel) => g.querySelector(sel)?.querySelector('[data-testid="app-text-transition-container"]')?.textContent?.trim() ?? "";
        const say = (v, one, many) => v && v !== "0" ? `${v} ${v === "1" ? one : many}` : "";
        const groups = only ? [...only].flatMap((a) => a.matches("[data-rx-focal]") ? [] : [...a.querySelectorAll('[role="group"]')]) : [...document.querySelectorAll('main article:not([data-rx-focal]) [role="group"]')];
        for (const g of groups) {
          const like = n(g, '[data-testid="like"], [data-testid="unlike"]');
          const rt = n(g, '[data-testid="retweet"], [data-testid="unretweet"]');
          const re = n(g, '[data-testid="reply"]');
          const line = [say(like, "like", "likes"), say(rt, "repost", "reposts"), say(re, "reply", "replies")].filter(Boolean).join(" · ");
          const kept = !!g.querySelector('[data-testid="removeBookmark"]');
          const liked = !!g.querySelector('[data-testid="unlike"]');
          const state = [
            kept ? s.keep ? "kept" : "saved" : "",
            liked && !(kept && s.keep) ? "liked" : "",
            g.querySelector('[data-testid="unretweet"]') ? "reposted" : ""
          ].filter(Boolean).join(" · ");
          if (g.dataset.rxLedger !== line) g.dataset.rxLedger = line;
          for (const b of g.querySelectorAll("button, a")) {
            const none = !b.querySelector('[data-testid="app-text-transition-container"]')?.textContent?.trim();
            if (none !== b.hasAttribute("data-rx-n0")) b.toggleAttribute("data-rx-n0", none);
          }
          if (state) {
            if (g.dataset.rxState !== state) g.dataset.rxState = state;
          } else if (g.hasAttribute("data-rx-state")) g.removeAttribute("data-rx-state");
        }
      }
      function translatePost(art, tries = 4) {
        if (html2.dataset.xGrokTranslatorReady === "1" || !art.isConnected) return;
        for (const el of art.querySelectorAll('span, button, [role="button"]')) {
          if (el.closest(`${TEXT}, [data-testid="User-Name"], a[href]`)) continue;
          if (el.childElementCount === 0 && /^(show translation|translate post)$/i.test(el.textContent?.trim() ?? "")) {
            (el.closest('button, [role="button"]') ?? el).click();
            return;
          }
        }
        if (tries > 0 && art.querySelector('[data-testid="tweetText"][lang]:not([lang^="en"])')) window.setTimeout(() => translatePost(art, tries - 1), 500);
      }
      const myLang = (html2.lang || navigator.language || "en").slice(0, 2).toLowerCase();
      function offerTranslate(art) {
        if (html2.dataset.xGrokTranslatorReady === "1") return true;
        if (art.parentElement?.closest("article")) return true;
        const lang = art.querySelector('[data-testid="tweetText"][lang]')?.getAttribute("lang")?.toLowerCase() ?? "";
        const has = art.querySelector("[data-rx-tr]");
        const text = art.querySelector('[data-testid="tweetText"]')?.textContent ?? "";
        const letters = text.replace(/[\s\d\p{P}\p{S}]/gu, "");
        const nonLatin = letters.replace(/[\p{Script=Latin}]/gu, "").length;
        const sure = letters.length > 0 && (nonLatin / letters.length > 0.3 || (myLang !== "en" ? letters.length > 20 : letters.length > 60 && /[^\x00-\x7f]/.test(letters)));
        const foreign = sure && !!lang && !/^(und|zxx|q)/.test(lang) && lang.slice(0, 2) !== myLang;
        const offered = [...art.querySelectorAll("[data-rx-meta]")].some((m) => /translat|show original/i.test(m.textContent ?? ""));
        if (!foreign || offered) {
          has?.remove();
          return !!art.querySelector('[role="group"]');
        }
        if (has) return true;
        const right = art.querySelector('[role="group"] > [data-rx-right]');
        if (!right) return false;
        const b = document.createElement("button");
        b.type = "button";
        b.setAttribute("data-rx-tr", "");
        b.textContent = "翻译";
        right.before(b);
        return true;
      }
      let noteY = () => {
      };
      {
        const TAB = /^\/([^/]+)(?:\/(?:with_replies|reposts|media|highlights|articles|likes|superfollows))?\/?$/;
        let seenY = 0;
        let seenPath = location.pathname;
        const left = /* @__PURE__ */ new Map();
        let holdUntil = 0;
        const moved = () => {
          const p = location.pathname;
          if (p === seenPath) return;
          left.set(seenPath, seenY);
          seenPath = p;
        };
        addEventListener(
          "scroll",
          () => {
            moved();
            if (holdUntil && performance.now() < holdUntil) {
              if (scrollY > 40) window.scrollTo({ top: 0, behavior: "instant" });
            } else holdUntil = 0;
          },
          { passive: true, capture: true }
        );
        noteY = (y) => {
          if (location.pathname === seenPath && !holdUntil) seenY = y;
        };
        addEventListener("popstate", () => {
          const from = TAB.exec(seenPath);
          const to = TAB.exec(location.pathname);
          moved();
          if (s.enabled && from && to && from[1] === to[1] && (left.get(location.pathname) ?? 0) < 5) holdUntil = performance.now() + 450;
        });
      }
      let lastY = 0;
      let idle = 0;
      addEventListener(
        "scroll",
        () => {
          const y = scrollY;
          noteY(y);
          const dir = y > lastY + 4 ? "down" : y < lastY - 4 ? "up" : null;
          const want = dir && (y < 140 ? "up" : dir);
          if (want && html2.dataset.rxScroll !== want) html2.dataset.rxScroll = want;
          if (y > 8 !== html2.hasAttribute("data-rx-scrolled")) toggleAttr("data-rx-scrolled", y > 8);
          if (y > 300 !== html2.hasAttribute("data-rx-past")) toggleAttr("data-rx-past", y > 300);
          lastY = y;
          ui?.scrolling(true);
          clearTimeout(idle);
          idle = window.setTimeout(() => ui?.scrolling(false), 700);
        },
        { passive: true }
      );
      function markHeader() {
        if (document.querySelector("[data-rx-header]")) return;
        const main = document.querySelector('[data-testid="primaryColumn"], main');
        if (!main) return;
        const walk2 = (el, depth) => {
          if (depth > 5) return null;
          for (const c of el.children) {
            if (getComputedStyle(c).position === "sticky") return c;
            const found = walk2(c, depth + 1);
            if (found) return found;
          }
          return null;
        };
        walk2(main, 0)?.setAttribute("data-rx-header", "");
      }
      {
        let guardHref = "";
        let guardUntil = 0;
        let inputAt = 0;
        const input = () => inputAt = performance.now();
        for (const ev of ["wheel", "touchstart", "keydown"]) addEventListener(ev, input, { passive: true, capture: true });
        addEventListener(
          "scroll",
          () => {
            if (!s.enabled || route !== "status") return;
            const now = performance.now();
            if (location.href !== guardHref) {
              guardHref = location.href;
              guardUntil = now + 1500;
            }
            if (now > guardUntil || inputAt > guardUntil - 1500 || scrollY <= 0 || scrollY > 40) return;
            const first2 = document.querySelector("main article");
            const id = location.pathname.match(/\/status\/(\d+)/)?.[1];
            if (first2 && id && (first2.hasAttribute("data-rx-focal") || first2.querySelector(`a[href*="/status/${id}"] time`) || !first2.querySelector("a time"))) window.scrollTo({ top: 0, behavior: "instant" });
          },
          { passive: true }
        );
      }
      addEventListener(
        "mouseover",
        (e) => {
          hoverEl = e.target;
          const on2 = !!e.target.closest?.('article [role="group"], [aria-modal="true"] [role="group"]');
          if (on2 !== html2.hasAttribute("data-rx-on-actions")) toggleAttr("data-rx-on-actions", on2);
        },
        { passive: true }
      );
      let flying = false;
      let passing = false;
      let abortFly = false;
      const stopFly = () => flying && (abortFly = true);
      addEventListener("wheel", stopFly, { passive: true });
      addEventListener("touchstart", stopFly, { passive: true });
      addEventListener("keydown", stopFly);
      const ease = (t) => t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
      const frame = () => new Promise((r) => requestAnimationFrame(r));
      const wait = (ms) => new Promise((r) => window.setTimeout(r, ms));
      async function glideTop() {
        flying = true;
        abortFly = false;
        html2.dataset.rxScroll = "up";
        const far = innerHeight * 1.5;
        if (scrollY > far) {
          html2.setAttribute("data-rx-dip", "");
          await wait(140);
          window.scrollTo({ top: far, behavior: "instant" });
          await frame();
          html2.removeAttribute("data-rx-dip");
        }
        const from = scrollY;
        const dur = Math.min(620, 320 + from * 0.18);
        const t0 = await frame();
        for (let now = t0; !abortFly; now = await frame()) {
          const t = Math.min(1, (now - t0) / dur);
          window.scrollTo({ top: Math.round(from * (1 - ease(t))), behavior: "instant" });
          if (t === 1) break;
        }
        flying = false;
        return !abortFly;
      }
      document.addEventListener(
        "click",
        (e) => {
          if (!s.enabled || passing) return;
          const pill = e.target.closest?.('button:has([data-testid="pillLabel"])');
          if (!pill) return;
          e.preventDefault();
          e.stopImmediatePropagation();
          if (flying) return;
          void glideTop().then((ok) => {
            if (!ok) return;
            for (const c of document.querySelectorAll('main [data-testid="cellInnerDiv"]')) c.setAttribute("data-rx-old", "");
            html2.setAttribute("data-rx-fresh", "");
            const target = (pill.isConnected ? pill : null) ?? document.querySelector('button:has([data-testid="pillLabel"])') ?? [...document.querySelectorAll('main [data-testid="cellInnerDiv"] [role="button"], main [data-testid="cellInnerDiv"] button')].find(
              (b) => /^show [\d,.]+k? posts?$/i.test(b.textContent?.trim() ?? "")
            );
            passing = true;
            target?.click();
            passing = false;
            window.setTimeout(() => {
              html2.removeAttribute("data-rx-fresh");
              for (const c of document.querySelectorAll("[data-rx-old]")) c.removeAttribute("data-rx-old");
            }, 1200);
          });
        },
        true
      );
      document.addEventListener(
        "click",
        (e) => {
          if (!s.enabled) return;
          const t = e.target;
          const text = t.closest?.('[data-testid="tweetText"], [dir="auto"].whitespace-pre-wrap');
          if (!text || text.closest('[role="link"]') || t.closest("a")) return;
          const more = text.closest("article")?.querySelector('[data-testid="tweet-text-show-more-link"], [data-rx-more]');
          if (!more) return;
          e.preventDefault();
          e.stopImmediatePropagation();
          (more.closest('button, [role="button"], a') ?? more).click();
        },
        true
      );
      document.addEventListener(
        "click",
        (e) => {
          if (!s.enabled) return;
          const more = e.target.closest?.('[data-rx-more], [data-testid="tweet-text-show-more-link"]');
          const art = more?.closest("article");
          const text = art?.querySelector('[data-testid="tweetText"], [dir="auto"].whitespace-pre-wrap');
          if (!art || !text) return;
          art.style.setProperty("--rx-h0", `${Math.round(text.getBoundingClientRect().height)}px`);
          art.removeAttribute("data-rx-unveil");
          requestAnimationFrame(() => art.setAttribute("data-rx-unveil", ""));
          window.setTimeout(() => art.removeAttribute("data-rx-unveil"), 900);
        },
        true
      );
      document.addEventListener(
        "click",
        (e) => {
          if (!s.enabled || route !== "profile") return;
          const tab = e.target.closest?.('[data-testid="primaryColumn"] [role="tab"][aria-haspopup="menu"]');
          if (tab && tab.getAttribute("aria-selected") === "true" && !/\/media\/?$/.test(tab.getAttribute("href") ?? "")) {
            e.preventDefault();
            e.stopPropagation();
          }
        },
        true
      );
      document.addEventListener(
        "mouseover",
        (e) => {
          if (!s.enabled) return;
          const a = e.target.closest?.("a[title]");
          if (a && a.closest("#react-root, #layers")) a.removeAttribute("title");
        },
        { capture: true, passive: true }
      );
      function moreMarks(only) {
        for (const art of only ?? document.querySelectorAll('main article, [aria-modal="true"] article')) {
          if (art.dataset.testid === "notification") {
            const faces = art.querySelector('ul[role="list"]')?.parentElement;
            if (faces && !faces.hasAttribute("data-rx-faces")) faces.setAttribute("data-rx-faces", "");
            continue;
          }
          const more = !!art.querySelector('[data-testid="tweet-text-show-more-link"], [data-rx-more]');
          if (more !== art.hasAttribute("data-rx-hasmore")) art.toggleAttribute("data-rx-hasmore", more);
        }
      }
      function focalLines(art) {
        if (!art.isConnected) return;
        const cell = art.closest('[data-testid="cellInnerDiv"]') ?? art;
        for (const el of cell.querySelectorAll("div, nav, section")) {
          if (el.hasAttribute("data-rx-noline") || el.closest('[data-rx-quote], [data-testid="card.wrapper"], [data-testid="tweetPhoto"]')) continue;
          const cs = getComputedStyle(el);
          if (parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== "none" || parseFloat(cs.borderBottomWidth) > 0 && cs.borderBottomStyle !== "none") {
            if (el === cell.firstElementChild) continue;
            el.setAttribute("data-rx-noline", "");
          }
        }
      }
      function replyingRows() {
        const field = document.querySelector('[data-testid="inline_reply_offscreen"] [data-rx-composer]');
        if (field && !field.hasAttribute("data-rx-replyfield")) field.setAttribute("data-rx-replyfield", "");
        for (const b of document.querySelectorAll('[data-testid="inline_reply_offscreen"] :is(button, [role="button"]):not([data-rx-rt])')) {
          b.setAttribute("data-rx-rt", "");
          if (!/^replying to\b/i.test(b.textContent?.trim() ?? "")) continue;
          let row = b;
          while (row.parentElement && !row.parentElement.querySelector('.DraftEditor-root, [data-testid^="tweetTextarea_"]')) row = row.parentElement;
          row.setAttribute("data-rx-hide", "replying");
        }
      }
      let focalLinesQueued = false;
      let expandedFor = "";
      let expandedAt = 0;
      function expandReply() {
        if (route !== "status") return;
        const box = document.querySelector('[data-testid="inline_reply_offscreen"]');
        const ed = box?.querySelector('.public-DraftEditor-content, [data-testid="tweetTextarea_0"]');
        if (!box || !ed) return;
        const now = performance.now();
        if (expandedFor === location.pathname && (box.querySelector('[data-testid="toolBar"]') || now - expandedAt < 1e3)) return;
        expandedAt = now;
        expandedFor = location.pathname;
        if (box.querySelector('[data-testid="toolBar"]')) return;
        const active = document.activeElement;
        ed.focus({ preventScroll: true });
        requestAnimationFrame(() => {
          ed.blur();
          if (active && active !== document.body && active.isConnected) active.focus({ preventScroll: true });
        });
      }
      const CODE = /```|`[^`\n]+`/;
      const codeLinks = /* @__PURE__ */ new WeakMap();
      function codeText(only) {
        const arts = only ?? document.querySelectorAll('main article, [aria-modal="true"] article');
        for (const art of arts) {
          if (!art.isConnected) continue;
          for (const t of art.querySelectorAll('[data-testid="tweetText"]:not([data-rx-codecopy])')) {
            const text = t.textContent ?? "";
            const sig2 = `${text.length}:${text.slice(0, 40)}`;
            if (t.dataset.rxCoded === sig2) continue;
            const next = t.nextElementSibling;
            if (next?.hasAttribute("data-rx-codecopy")) next.remove();
            if (!CODE.test(text)) {
              t.removeAttribute("data-rx-coded");
              continue;
            }
            t.after(codeCopy(t));
            t.dataset.rxCoded = sig2;
          }
        }
      }
      function codeCopy(t) {
        const toks = [];
        const walk2 = (n) => {
          for (const c of n.childNodes) {
            if (c.nodeType === 3) toks.push(c.textContent ?? "");
            else if (c.nodeType === 1) {
              const el = c;
              if (el.tagName === "A" || el.tagName === "IMG") {
                const k = el.cloneNode(true);
                if (el.tagName === "A") codeLinks.set(k, el);
                toks.push(k);
              } else walk2(el);
            }
          }
        };
        walk2(t);
        const lines = [[]];
        for (const tok of toks) {
          if (typeof tok !== "string") {
            lines[lines.length - 1].push(tok);
            continue;
          }
          tok.split("\n").forEach((part, i) => {
            if (i > 0) lines.push([]);
            if (part) lines[lines.length - 1].push(part);
          });
        }
        const out = t.cloneNode(false);
        out.removeAttribute("id");
        out.removeAttribute("data-rx-coded");
        out.setAttribute("data-rx-codecopy", "");
        const inline = (str, into) => {
          let last2 = 0;
          for (const m of str.matchAll(/`([^`\n]+)`/g)) {
            if (m.index > last2) into.appendChild(document.createTextNode(str.slice(last2, m.index)));
            const c = document.createElement("code");
            c.textContent = m[1];
            into.appendChild(c);
            last2 = m.index + m[0].length;
          }
          if (last2 < str.length) into.appendChild(document.createTextNode(str.slice(last2)));
        };
        let pre = null;
        let afterBlock = false;
        const trimTail = () => {
          let n = out.lastChild;
          while (n && n.nodeType === 3 && !n.textContent.trim()) {
            out.removeChild(n);
            n = out.lastChild;
          }
          if (n?.nodeType === 3) n.textContent = n.textContent.replace(/\s+$/, "");
        };
        lines.forEach((line) => {
          const plain = line.every((x) => typeof x === "string");
          const lt = line.map((x) => typeof x === "string" ? x : x.textContent ?? "").join("");
          if (plain && /^\s*```[\w+-]*\s*$/.test(lt)) {
            if (pre) {
              pre = null;
              afterBlock = true;
            } else {
              trimTail();
              pre = document.createElement("pre");
              pre.setAttribute("data-rx-pre", "");
              out.appendChild(pre);
            }
            return;
          }
          if (pre) {
            if (pre.childNodes.length) pre.appendChild(document.createTextNode("\n"));
            for (const x of line) pre.appendChild(typeof x === "string" ? document.createTextNode(x) : x);
            return;
          }
          if (afterBlock && !lt.trim()) return;
          if (out.childNodes.length && !afterBlock) out.appendChild(document.createTextNode("\n"));
          afterBlock = false;
          for (const x of line) {
            if (typeof x === "string") inline(x, out);
            else out.appendChild(x);
          }
        });
        return out;
      }
      document.addEventListener(
        "click",
        (e) => {
          const a = e.target.closest?.("[data-rx-codecopy] a");
          const orig = a && codeLinks.get(a);
          if (!orig?.isConnected) return;
          e.preventDefault();
          e.stopPropagation();
          orig.click();
        },
        true
      );
      const trCache = /* @__PURE__ */ new Map();
      async function fetchTranslation(id) {
        const hit = trCache.get(id);
        if (hit) return hit;
        const ct0 = document.cookie.match(/(?:^|;\s*)ct0=([^;]+)/)?.[1];
        if (!ct0) return null;
        const url = `/i/api/1.1/strato/column/None/tweetId=${id},destinationLanguage=None,translationSource=Some(Google),feature=None,timeout=None,onlyCached=None/translation/service/translateTweet`;
        const f = globalThis.content?.fetch ?? fetch;
        try {
          const r = await f(url, {
            credentials: "include",
            headers: {
              authorization: `Bearer ${BEARER}`,
              "x-csrf-token": ct0,
              "x-twitter-active-user": "yes",
              "x-twitter-auth-type": "OAuth2Session",
              "x-twitter-client-language": myLang
            }
          });
          if (false) html2.dataset.rxTrDebug = String(r.status);
          if (!r.ok) return null;
          const j = await r.json();
          if (false) html2.dataset.rxTrDebug += " " + Object.keys(j).join(",");
          const text = typeof j.translation === "string" ? j.translation : typeof j.translatedText === "string" ? j.translatedText : "";
          if (!text.trim()) return null;
          const from = typeof j.localizedSourceLanguage === "string" ? j.localizedSourceLanguage : typeof j.sourceLanguage === "string" ? j.sourceLanguage : "";
          const out = { text, from };
          trCache.set(id, out);
          return out;
        } catch (e) {
          if (false) html2.dataset.rxTrDebug = "threw " + String(e);
          return null;
        }
      }
      const peopleCache = /* @__PURE__ */ new Map();
      async function findPeople(q) {
        const hit = peopleCache.get(q);
        if (hit) return hit;
        const ct0 = document.cookie.match(/(?:^|;\s*)ct0=([^;]+)/)?.[1];
        if (!ct0) return [];
        const f = globalThis.content?.fetch ?? fetch;
        try {
          const r = await f(`/i/api/1.1/search/typeahead.json?include_ext_is_blue_verified=1&include_ext_verified_type=1&q=${encodeURIComponent(q)}&src=search_box&result_type=users`, {
            credentials: "include",
            headers: { authorization: `Bearer ${BEARER}`, "x-csrf-token": ct0, "x-twitter-active-user": "yes", "x-twitter-auth-type": "OAuth2Session" }
          });
          if (!r.ok) return [];
          const j = await r.json();
          const out = (j.users ?? []).slice(0, 8).flatMap((u) => {
            const handle = typeof u.screen_name === "string" ? u.screen_name : "";
            if (!/^\w{1,20}$/.test(handle)) return [];
            const sc = u.social_context ?? {};
            const rc = u.result_context ?? {};
            const said = typeof rc.display_string === "string" ? rc.display_string.toLowerCase().slice(0, 40) : "";
            const avatar = typeof u.profile_image_url_https === "string" && u.profile_image_url_https.startsWith("https://pbs.twimg.com/") ? u.profile_image_url_https : "";
            return [{ handle, name: typeof u.name === "string" ? u.name : handle, avatar, verified: !!(u.ext_is_blue_verified || u.verified), note: said || (sc.following && sc.followed_by ? "you follow each other" : sc.following ? "following" : sc.followed_by ? "follows you" : "") }];
          });
          if (peopleCache.size > 60) peopleCache.clear();
          peopleCache.set(q, out);
          return out;
        } catch {
          return [];
        }
      }
      function showTranslation(art, on2) {
        art.toggleAttribute("data-rx-translated", on2);
        const note = art.querySelector("[data-rx-trnote] button");
        if (note) note.textContent = on2 ? "查看原文" : "查看翻译";
      }
      document.addEventListener(
        "click",
        (e) => {
          const t = e.target;
          const toggle = t.closest?.("[data-rx-trnote] button");
          if (toggle) {
            e.preventDefault();
            e.stopPropagation();
            const art2 = toggle.closest("article");
            if (art2) showTranslation(art2, !art2.hasAttribute("data-rx-translated"));
            return;
          }
          const b = t.closest?.("[data-rx-tr]");
          if (!b) return;
          e.preventDefault();
          e.stopPropagation();
          const art = b.closest("article");
          const id = art && postId(art);
          const textEl = art?.querySelector('[data-testid="tweetText"]');
          const open = () => art?.querySelector("a:has(> time)")?.click();
          if (!art || !id || !textEl) return open();
          if (b.hasAttribute("data-rx-busy")) return;
          b.setAttribute("data-rx-busy", "");
          b.textContent = "翻译中…";
          void fetchTranslation(id).then((tr) => {
            b.removeAttribute("data-rx-busy");
            b.textContent = "翻译";
            if (!tr || !art.isConnected || postId(art) !== id) return tr ? void 0 : open();
            art.querySelector("[data-rx-trbox]")?.remove();
            const box = document.createElement("div");
            box.setAttribute("data-rx-trbox", "");
            box.dataset.rxFor = id;
            const body = document.createElement("div");
            body.setAttribute("data-rx-trbody", "");
            body.textContent = tr.text;
            const note = document.createElement("div");
            note.setAttribute("data-rx-trnote", "");
            note.textContent = tr.from ? `翻译自 ${tr.from.toLowerCase()} · ` : "已翻译 · ";
            const tog = document.createElement("button");
            tog.type = "button";
            note.append(tog);
            box.append(body, note);
            textEl.after(box);
            art.setAttribute("data-rx-hastr", "");
            showTranslation(art, true);
          });
        },
        true
      );
      document.addEventListener(
        "click",
        (e) => {
          if (!s.enabled || !s.keep) return;
          const btn = e.target.closest?.('[data-testid="bookmark"], [data-testid="removeBookmark"], [data-engagement-action="bookmark"] button');
          const art = btn?.closest("article") ?? btn?.closest('[role="group"]');
          if (!btn || !art) return;
          const adding = btn.matches('[data-testid="bookmark"]') || btn.getAttribute("aria-pressed") === "false";
          window.setTimeout(() => {
            const like = art.querySelector(
              adding ? '[data-testid="like"], [data-engagement-action="like"] button[aria-pressed="false"]' : '[data-testid="unlike"], [data-engagement-action="like"] button[aria-pressed="true"]'
            );
            like?.click();
            if (adding) {
              ui?.toast("已收藏并喜欢", {
                label: "撤销",
                run: () => art.querySelector('[data-testid="removeBookmark"], [data-engagement-action="bookmark"] button[aria-pressed="true"]')?.click()
              });
            }
          }, 80);
        },
        true
      );
      let timer = 0;
      let last = 0;
      const run = () => {
        timer = 0;
        last = performance.now();
        if (!document.body) return;
        startUi();
        const uiEl = document.querySelector("x-minimal-ui");
        if (uiEl && uiEl.style.display === "none" !== bare) uiEl.style.display = bare ? "none" : "";
        if (s.enabled && !bare) {
          timed("scan (all)", scan);
          if (!html2.hasAttribute("data-rx-ready") && document.querySelector('main article, main [data-testid="cellInnerDiv"]')) markReady();
        } else {
          detectApp();
          checkRoute();
        }
      };
      const TOMB = /^(this post is (from a suspended account|unavailable|from an account that no longer exists)|this post was deleted|you're unable to view this post)/i;
      function tombstones() {
        for (const cell of document.querySelectorAll('main [data-testid="cellInnerDiv"]:not([data-rx-tomb-seen])')) {
          cell.setAttribute("data-rx-tomb-seen", "");
          if (cell.querySelector("article")) continue;
          const t = cell.textContent?.trim() ?? "";
          if (!t || t.length > 220 || !TOMB.test(t)) continue;
          let box = [...cell.querySelectorAll("span")].find((sp) => TOMB.test(sp.textContent?.trim() ?? "")) ?? null;
          while (box && box !== cell && parseFloat(getComputedStyle(box).borderTopLeftRadius) < 8) box = box.parentElement;
          if (!box || box === cell) continue;
          box.setAttribute("data-rx-tomb", "");
          const text = document.querySelector('main article:not([data-rx-focal]) [data-testid="tweetText"]');
          const inset = text ? Math.round(text.getBoundingClientRect().left - box.getBoundingClientRect().left) : 0;
          if (inset > 0 && inset < 120) box.style.setProperty("--rx-inset", `${inset}px`);
        }
      }
      const QUIET = '[data-testid="videoPlayer"], [data-testid="videoComponent"], [role="tooltip"], [role="progressbar"], [data-rx-ignore], rx-sheets, style#x-minimal, .tm-screenshot-capture, #minis-x-waterfall-host, #x-suite-settings-overlay, #x-suite-toast, #tm-preview-container, #grok-tl-picker-overlay, #grok-tl-toast';
      const schedule = () => {
        if (timer) return;
        timer = window.setTimeout(() => requestAnimationFrame(run), Math.max(0, 120 - (performance.now() - last)));
      };
      new MutationObserver((records) => timed("observer", () => onMutations(records))).observe(html2, { childList: true, subtree: true });
      const attrObs = new MutationObserver((records) => {
        for (const r of records) {
          const t = r.target;
          if (!r.attributeName.startsWith("data-rx-")) stamp(t, r.attributeName, r.oldValue);
          else if (t !== html2 && t.hasAttribute(r.attributeName)) seen(r.attributeName);
        }
      });
      watchAttrs = () => {
        attrObs.disconnect();
        attrObs.observe(html2, { attributes: true, attributeFilter: [...ALIAS_NAMES, ...OWN_MARKS], attributeOldValue: true, subtree: true });
        recountParts();
      };
      watchAttrs();
      recountParts();
      window.setTimeout(recountParts, 2500);
      function watchLayers() {
      }
      const ACCENT = ["29, 155, 240", "255, 212, 0", "249, 24, 128", "120, 86, 255", "255, 122, 0", "0, 186, 124"].map((c) => `[style*="background-color: rgb(${c})"]`).join(",");
      const PILL = ':is(button, [role="button"]):is([style*="background-color: rgb(239, 243, 244)"], [style*="background-color: rgb(215, 219, 220)"], [style*="background-color: rgb(15, 20, 25)"], [style*="background-color: rgb(39, 44, 48)"])';
      function markAccent() {
        const roots = [document.getElementById("layers"), route === "settings" ? document.querySelector("main") : null];
        for (const root of roots) {
          if (!root?.firstElementChild) continue;
          for (const el of root.querySelectorAll("[data-rx-accent]")) if (!el.matches(ACCENT)) el.removeAttribute("data-rx-accent");
          for (const el of root.querySelectorAll(ACCENT)) if (!el.hasAttribute("data-rx-accent") && !el.closest('[aria-label="Color options"]')) el.setAttribute("data-rx-accent", "");
          if (root.id !== "layers") continue;
          for (const el of root.querySelectorAll("[data-rx-okbtn]")) if (!el.matches(PILL)) el.removeAttribute("data-rx-okbtn");
          for (const el of root.querySelectorAll(`[aria-modal="true"] ${PILL}:not([data-rx-okbtn])`)) el.setAttribute("data-rx-okbtn", "");
          for (const el of root.querySelectorAll('[aria-labelledby="modal-header"] > div:not([data-rx-dpanel])')) el.setAttribute("data-rx-dpanel", "");
        }
      }
      function topViewer() {
        let touched = false;
        const stop = () => touched = true;
        for (const ev of ["wheel", "touchstart", "keydown"]) window.addEventListener(ev, stop, { once: true, capture: true, passive: true });
        const t0 = performance.now();
        const tick = () => {
          if (touched || !html2.hasAttribute("data-rx-layer") || performance.now() - t0 > 8e3) return;
          const art = document.querySelector('#layers [aria-modal="true"] article');
          let sc = art;
          while (sc && !(sc.scrollHeight > sc.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
          if (sc && sc.scrollTop > 0 && sc.scrollTop < 400) sc.scrollTop = 0;
          window.setTimeout(tick, 150);
        };
        window.setTimeout(tick, 150);
      }
      function markViewer() {
        const firstArt = document.querySelector('#layers [aria-modal="true"] article');
        if (firstArt && !firstArt.hasAttribute("data-rx-vfocal")) firstArt.setAttribute("data-rx-vfocal", "");
        for (const un of document.querySelectorAll('#layers [aria-modal="true"] article [data-testid="User-Name"]')) {
          const h = un.children[1];
          if (h && !h.hasAttribute("data-rx-unh")) h.setAttribute("data-rx-unh", "");
        }
        const btn = [...document.querySelectorAll('#layers [aria-modal="true"] button[aria-haspopup="menu"]:not([data-rx-sort]):not([data-testid])')].find(
          (b) => /^(relevant|recent|likes|most liked)$/i.test(b.textContent?.trim() ?? "")
        );
        if (!btn) return;
        let row = btn.parentElement;
        while (row?.parentElement && !row.parentElement.querySelector('[role="group"], article')) row = row.parentElement;
        const quotes = row?.querySelector('a[href$="/quotes"]');
        if (!row || row.querySelector('[role="group"], article')) return;
        btn.setAttribute("data-rx-sort", "");
        quotes?.setAttribute("data-rx-meta", "");
        row.setAttribute("data-rx-sortrow", "");
      }
      function onMutations(records) {
        let routeChanged = false;
        if (location.href !== href && document.body) {
          routeChanged = true;
          detectApp();
          checkRoute();
        }
        let relevant = false;
        let inLayers = false;
        let structural = routeChanged;
        const layersEl = document.getElementById("layers");
        const posts = /* @__PURE__ */ new Set();
        const rows = /* @__PURE__ */ new Set();
        let newComposer = false;
        let newRow = false;
        let rowCell = null;
        const addedCells = /* @__PURE__ */ new Set();
        let folded = false;
        let upsell = false;
        let suggested = false;
        for (const r of records) {
          if (!folded && route === "status" && r.removedNodes.length) {
            for (const n of r.removedNodes) if (n.nodeType === 1 && (n.matches('[data-testid="toolBar"]') || n.querySelector('[data-testid="toolBar"]'))) folded = true;
          }
          for (const n of r.addedNodes) {
            if (!upsell && route === "profile" && (n.textContent ?? "").includes("verified yet")) upsell = true;
            if (!suggested && route === "profile" && n.nodeType === 1 && (n.matches('[data-testid="UserCell"]') || n.querySelector('[data-testid="UserCell"]'))) suggested = true;
            if (!newRow && n.nodeType === 3 && route === "home" && /^show /i.test(n.textContent ?? "") && !n.parentElement?.closest("article")) newRow = true;
            if (n.nodeType !== 1) continue;
            stampTree(n);
            if (route === "notifications") {
              const pb = n.getAttribute("role") === "progressbar" ? n : n.querySelector('[role="progressbar"]');
              if (pb && !pb.hasAttribute("aria-valuenow") && !pb.closest('[data-testid="cellInnerDiv"]')) pb.parentElement?.setAttribute("data-rx-loadbox", "");
            }
            if (route === "home" && n.matches('[data-testid="cellInnerDiv"]') && !n.querySelector("article") && n.querySelector('button[role="button"]')) {
              newRow = true;
              rowCell = n;
            } else if (route === "home" && n.hasAttribute("data-testid")) addedCells.add(n);
            if (!newComposer && (route === "status" || PRESENT.has("data-rxt-toolbar"))) newComposer = !!n.querySelector('[data-testid="toolBar"], [data-testid^="tweetTextarea_"], .public-DraftEditor-content') || n.matches('[data-testid="toolBar"]');
          }
          const t = r.target;
          if (t.nodeName === "X-MINIMAL-UI" || t.closest?.(QUIET)) continue;
          relevant = true;
          if (!inLayers && layersEl?.contains(t)) inLayers = true;
          if (t.closest?.('[role="group"]')) {
            const ra = t.closest("article");
            if (ra) rows.add(ra);
            else structural = true;
            continue;
          }
          const art = t.closest?.('article, [role="dialog"]');
          if (art) dirty.add(art);
          if (art?.tagName === "ARTICLE") posts.add(art);
          else structural = true;
          for (const n of r.addedNodes) {
            if (n.nodeType !== 1 || art) continue;
            const el = n;
            if (el.tagName === "ARTICLE") posts.add(el);
            else if (el.firstElementChild) for (const a of el.getElementsByTagName("article")) posts.add(a);
          }
        }
        if (!relevant) return;
        if (s.enabled && app === "classic") {
          if (inLayers || route === "settings") markAccent();
          beforePaint(tombstones);
          const pill = document.querySelector('[data-testid="pillLabel"]')?.closest("button");
          if (pill && !pill.hasAttribute("data-rx-pillbtn")) {
            pill.setAttribute("data-rx-pillbtn", "");
            pill.parentElement?.setAttribute("data-rx-pillwrap", "");
          }
          if (route === "profile") {
            const t = document.querySelector('[data-testid="primaryColumn"] > div > div:first-child h2[role="heading"]')?.parentElement;
            if (t && !t.hasAttribute("data-rx-ptitle")) t.setAttribute("data-rx-ptitle", "");
          }
        }
        if (s.enabled && app === "classic") {
          if (route === "notifications") markNotifications();
          if (location.pathname.startsWith("/i/jf/")) jfMarks();
          if (newRow) newPostsRow();
          if (rowCell?.querySelector("[data-rx-newposts]") && !rowCell.previousElementSibling && rowCell.nextElementSibling && !addedCells.has(rowCell.nextElementSibling) && window.scrollY < 600 && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
            const h = rowCell.getBoundingClientRect().height;
            if (h > 0 && h < 120) {
              const timing = { duration: 260, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" };
              for (let c = rowCell.nextElementSibling; c; c = c.nextElementSibling) c.animate({ translate: [`0 ${-h}px`, "0 0"] }, timing);
              rowCell.animate({ opacity: [0, 0, 1], offset: [0, 0.5, 1] }, timing);
            }
          }
          if (suggested) hideSuggested();
          if (route === "explore") hideTrendAds();
          if (upsell) hideUpsell(document.querySelector("[data-rx-profile-head]") ?? document.querySelector('[data-testid="primaryColumn"] [data-testid="UserName"]')?.parentElement ?? null);
        }
        if (s.enabled && app === "classic" && !document.querySelector("[data-rx-header]")) markHeader();
        if (s.enabled && app === "classic" && route === "profile") {
          const un = document.querySelector('[data-testid="primaryColumn"] [data-testid="UserName"]');
          if (un && !un.parentElement?.hasAttribute("data-rx-profile-head")) timed("obs.profile", scan);
        }
        if (s.enabled && folded) {
          for (const ms of [0, 120, 300, 600, 1100])
            window.setTimeout(() => {
              if (document.querySelector('[data-testid="inline_reply_offscreen"] [data-testid="toolBar"]')) return;
              expandedAt = 0;
              expandReply();
            }, ms);
        }
        if (s.enabled && app && newComposer) {
          if (!composerOn) {
            composerOn = true;
            syncSheets();
          }
          timed("obs.composer", () => metaLines());
        }
        if (s.enabled && app && posts.size) {
          const fresh = timed("obs.markPosts", () => markPosts(posts));
          if (fresh.length) {
            for (const f of fresh) dirty.add(f);
            timed("obs.metaLines", () => metaLines());
          }
          fillNames(posts);
          timed("obs.ledger", () => ledger(posts));
          timed("obs.code", () => codeText(posts));
          moreMarks(posts);
          timed("obs.signals", () => signals(posts));
          timed("obs.watchTranslations", () => watchTranslations(posts));
        }
        if (s.enabled && app && rows.size) {
          const rowOnly = posts.size ? [...rows].filter((a) => !posts.has(a)) : rows;
          if (rowOnly.length || rowOnly.size) {
            timed("obs.ledger", () => ledger(rowOnly));
            timed("obs.signals", () => signals(rowOnly));
          }
        }
        if (s.enabled && app) {
          timed("obs.modules", () => modules());
          if (app === "classic") timed("obs.classicMarks", () => classicMarks([...posts, ...rows]));
          if (route === "profile") profileMeta();
          if (route === "status") {
            replyingRows();
            const focal = document.querySelector("main article[data-rx-focal]");
            const cell = focal?.closest('[data-testid="cellInnerDiv"]');
            if (focal && cell && !focalLinesQueued && records.some((r) => cell.contains(r.target))) {
              focalLinesQueued = true;
              beforePaint(() => {
                focalLinesQueued = false;
                focalLines(focal);
              });
            }
          }
          if (document.querySelector('#layers [data-testid="HoverCard"]')) {
            hoverCards();
            hoverCardParts();
          }
        }
        const needsScan = !app || structural || inLayers || newComposer || folded || upsell || suggested || newRow || !posts.size && !rows.size;
        if (needsScan) schedule();
      }
      setInterval(() => {
        if (location.href !== href) schedule();
      }, 400);
      kick = () => {
        if (timer) {
          clearTimeout(timer);
          timer = 0;
        }
        requestAnimationFrame(run);
      };
      schedule();
      window.setTimeout(() => html2.hasAttribute("data-rx-ready") || markReady(), 1500);
      document.addEventListener(
        "click",
        (e) => {
          const b = e.target.closest?.('[role="group"] :is([data-testid="like"], [data-testid="bookmark"])');
          const g = b?.closest('[role="group"]');
          if (!g) return;
          g.setAttribute("data-rx-popnow", "");
          window.setTimeout(() => g.removeAttribute("data-rx-popnow"), 900);
        },
        { capture: true, passive: true }
      );
    }
  });
  var NEXT = /\.x-[a-z]|\[data-engagement|\[data-slot|\[data-post-avatar|\[data-navigation-stop|\[data-pinned-timeline|\.text-(secondary|tertiary|primary|subtext|headline|body)|\[data-who-to-follow|\[data-ad-disclosure|\.sticky\b|\[data-icon|\.whitespace-pre|\[data-grok-composer|\[data-subscription|\[data-claim|\[data-spaces-dock|\.shadow-popup/;
  var CLASSIC = /data-testid|aria-label|role=|#layers|\.r-[a-z0-9]{5,}|data-rx-(?!route|app)|href|#react-root|\[dir/;
  var COMPOSER = /inline_reply|DraftEditor|toolBar|tweetTextarea|tweetButton|attachments|Add photos|Add a GIF/;
  var NOT_ONLY_COMPOSER = /\barticle\b|#layers :not|primaryColumn\] \[role='tab/;
  function groupOfSelector(sel) {
    const m = /^html\[data-rx-route=['"]?([\w-]+)['"]?\]/.exec(sel);
    if (m) return `r:${m[1]}`;
    if (sel.includes("[data-rx-an]")) return "c:an";
    if (COMPOSER.test(sel) && !NOT_ONLY_COMPOSER.test(sel)) return "composer";
    if (/data-testid=['"]?(trend|news_)/.test(sel)) return "c:explore";
    if (/data-testid=['"]?(listCell|inlinePrompt|cellThumbnail)/.test(sel)) return "c:lists";
    if (/data-testid=['"]?notification/.test(sel)) return "r:notifications";
    if (/UserProfileHeader|data-rx-profile|data-rx-banner|data-rx-affil|data-rx-ptitle|data-testid=['"]?(UserName|UserJoinDate|UserUrl|UserLocation|userActions|editProfileButton)/.test(sel) && !/HoverCard|data-rx-hc/.test(sel)) return "r:profile";
    if (NEXT.test(sel) && !CLASSIC.test(sel)) return "next";
    return "base";
  }
  function splitTop(text, sep) {
    const out = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === "(" || c === "[") depth++;
      else if (c === ")" || c === "]") depth--;
      else if (c === sep && depth === 0) {
        out.push(text.slice(start, i));
        start = i + 1;
      }
    }
    out.push(text.slice(start));
    return out;
  }
  var hoverEl = null;
  var LAYER_ONLY = /data-testid=['"]?(toast|HoverCard|sheetDialog|mask)|role=['"]?(menu|menuitem|tooltip)|data-rx-popover/;
  var NOT_LAYER_ONLY = /\barticle\b|\bmain\b|primaryColumn|UserDescription|data-rx-hc|#layers|aria-modal|form\[role/;
  function firstTopIs(sel) {
    let depth = 0;
    for (let i = 0; i < sel.length; i++) {
      const c = sel[i];
      if (depth === 0 && sel.startsWith(":is(", i)) {
        let d = 0;
        for (let j = i + 3; j < sel.length; j++) {
          if (sel[j] === "(" || sel[j] === "[") d++;
          else if (sel[j] === ")" || sel[j] === "]") {
            if (--d === 0) return [i, j];
          }
        }
        return null;
      }
      if (c === "(" || c === "[") depth++;
      else if (c === ")" || c === "]") depth--;
    }
    return null;
  }
  function rewrite(sel, app) {
    let out = [sel.trim()];
    if (app === "classic") {
      out = out.flatMap((x) => {
        if (!NEXT.test(x) || x.includes("[data-rx-an]") || /:not\([^)]*(\.x-|\.text-|data-slot|data-engagement)/.test(x)) return [x];
        const at = firstTopIs(x);
        if (!at) return [];
        const args = splitTop(x.slice(at[0] + 4, at[1]), ",").map((a) => a.trim()).filter((a) => !NEXT.test(a));
        if (!args.length) return [];
        const y = `${x.slice(0, at[0])}:is(${args.join(",")})${x.slice(at[1] + 1)}`;
        return NEXT.test(y.replace(`:is(${args.join(",")})`, "")) ? [] : [y];
      });
    }
    out = out.flatMap((x) => {
      const at = firstTopIs(x);
      if (!at) return [x];
      const before = x.slice(0, at[0]);
      const after = x.slice(at[1] + 1);
      const leading = before === "" && !after.startsWith("::");
      const trailing = after === "" && /[\s>+~]$/.test(before);
      if (!leading && !trailing) return [x];
      return splitTop(x.slice(at[0] + 4, at[1]), ",").map((a) => `${before}${a.trim()}${after}`);
    });
    if (EXP !== "plain") {
      for (let pass = 0; pass < 2; pass++) {
        out = out.flatMap((x) => {
          if (out.length > 12) return [x];
          const at = firstTopIs(x);
          if (!at) return [x];
          const before = x.slice(0, at[0]);
          const after = x.slice(at[1] + 1);
          if (after.startsWith("::") || before === "" || after === "") return [x];
          const args = splitTop(x.slice(at[0] + 4, at[1]), ",").map((a) => a.trim());
          if (args.length > 4 || !args.every((a) => /^([a-z][a-z0-9]*|\[[^\]]+\]|[a-z][a-z0-9]*\[[^\]]+\])$/.test(a))) return [x];
          const spec = (a) => (/\[/.test(a) ? 10 : 0) + (/^[a-z]/.test(a) ? 1 : 0);
          const max = Math.max(...args.map(spec));
          return args.map((a) => {
            let pad = "";
            const d = max - spec(a);
            if (d >= 9) pad += ":not([_])";
            if ((d % 10 + 10) % 10 === 1 || d === -9) pad += "";
            return `${before}${a}${pad}${after}`;
          });
        });
      }
    }
    if (EXP !== "plain") out = out.map((x) => x.replace(/(^|[\s>])(div|span|\*)?:nth-child\(2\)/g, (_m, pre, tag2) => `${pre}:first-child + ${tag2 ?? "*"}`));
    out = out.map((x) => {
      if (!LAYER_ONLY.test(x) || NOT_LAYER_ONLY.test(x)) return x;
      const m = /^(html\S*\s+)?(.*)$/.exec(x);
      return `${m[1] ?? ""}#layers ${m[2]}`;
    });
    return out;
  }
  var EXP = (() => {
    try {
      return localStorage.getItem("rx:exp") ?? "";
    } catch {
      return "";
    }
  })();
  var ALIAS = /* @__PURE__ */ new Map();
  var ALIAS_PAT = [];
  var ALIAS_NAMES = ["data-testid", "role", "aria-modal", "aria-label"];
  var ALIAS_PREFIX = { "data-testid": "data-rxt-", role: "data-rxr-", "aria-modal": "data-rxm-", "aria-label": "data-rxl-" };
  var ALIAS_RE = /\[(data-testid|role|aria-modal|aria-label)([\^$*]?)=(['"]?)([^'"\]]+)\3\]/g;
  var ALIASED = "[data-testid], [role], [aria-modal], [aria-label]";
  function aliasTestids(sel) {
    return sel.replace(ALIAS_RE, (_m, name, op, _q, raw) => {
      const v = raw.replace(/\\(.)/g, "$1");
      const attr = `${ALIAS_PREFIX[name]}${v.toLowerCase().replace(/[^a-z0-9]+/g, "-")}${op === "^" ? "-pre" : op === "$" ? "-suf" : op === "*" ? "-has" : ""}`;
      if (!op) ALIAS.set(`${name}=${v}`, attr);
      else if (!ALIAS_PAT.some((p) => p.attr === attr)) ALIAS_PAT.push({ name, op, v, attr });
      return `[${attr}]`;
    });
  }
  var PRESENT = /* @__PURE__ */ new Set();
  var onNewPart = () => {
  };
  var partsDirty = false;
  var missing = null;
  function missingMarks() {
    if (missing === null) missing = [...OWN_MARKS].filter((m) => !PRESENT.has(m)).map((m) => `[${m}]`).join(",");
    return missing;
  }
  function sweepMarks(root) {
    const sel = missingMarks();
    if (!sel) return;
    for (const el of root.querySelectorAll(sel)) for (const a of el.attributes) if (a.name.startsWith("data-rx-")) seen(a.name);
  }
  function seen(attr) {
    if (PRESENT.has(attr)) return;
    PRESENT.add(attr);
    missing = null;
    if (partsDirty) return;
    partsDirty = true;
    queueMicrotask(() => {
      partsDirty = false;
      onNewPart();
    });
  }
  function needOf(sel) {
    let flat = sel;
    for (let prev = ""; prev !== flat; ) {
      prev = flat;
      flat = flat.replace(/\([^()]*\)/g, "");
    }
    flat = flat.trim().replace(/^(html|:root)\S*/, "");
    const out = /* @__PURE__ */ new Set();
    for (const m of flat.matchAll(/\[(data-rx[trml]?-[a-z0-9-]+)/g)) {
      out.add(m[1]);
      if (m[1].startsWith("data-rx-")) OWN_MARKS.add(m[1]);
    }
    return [...out];
  }
  var OWN_MARKS = /* @__PURE__ */ new Set();
  function recountParts() {
    const now = /* @__PURE__ */ new Set();
    for (const el of document.body?.querySelectorAll("*") ?? []) for (const a of el.attributes) if (a.name.startsWith("data-rx")) now.add(a.name);
    let changed = now.size !== PRESENT.size;
    for (const a of now) if (!PRESENT.has(a)) changed = true;
    PRESENT.clear();
    for (const a of now) PRESENT.add(a);
    missing = null;
    if (changed) onNewPart();
  }
  function aliasesOf(name, val) {
    const out = [];
    const exact = ALIAS.get(`${name}=${val}`);
    if (exact) out.push(exact);
    for (const p of ALIAS_PAT) if (p.name === name && (p.op === "^" ? val.startsWith(p.v) : p.op === "$" ? val.endsWith(p.v) : val.includes(p.v))) out.push(p.attr);
    return out;
  }
  function stamp(el, name, old) {
    if (name && old) for (const a of aliasesOf(name, old)) el.removeAttribute(a);
    for (const n of name ? [name] : ALIAS_NAMES) {
      const v = el.getAttribute(n);
      if (v)
        for (const a of aliasesOf(n, v)) {
          seen(a);
          if (!el.hasAttribute(a)) el.setAttribute(a, "");
        }
    }
  }
  function stampTree(root) {
    if (root.hasAttribute?.("data-rx-ignore") || root.closest?.("[data-rx-ignore], .tm-screenshot-capture, #minis-x-waterfall-host, #x-suite-settings-overlay, #grok-tl-picker-overlay")) {
      return;
    }
    if (root !== document.documentElement) {
      for (const a of root.attributes) if (a.name.startsWith("data-rx-")) seen(a.name);
    }
    if (root.firstElementChild) sweepMarks(root);
    if (root.matches(ALIASED)) stamp(root);
    if (root.firstElementChild) for (const el of root.querySelectorAll(ALIASED)) stamp(el);
  }
  function groupRules(text, app) {
    let expOrd = 0;
    const src = text.replace(/\/\*[\s\S]*?\*\//g, "");
    const runs = [];
    const push = (group, rule, need = []) => {
      const last = runs[runs.length - 1];
      const parts = last && last[0] === group ? last[1] : (runs[runs.length] = [group, []])[1];
      const tail = parts[parts.length - 1];
      if (tail && tail.need.join() === need.join()) tail.text += `
${rule}`;
      else parts.push({ text: rule, need });
    };
    let depth = 0;
    let start = 0;
    for (let i = 0; i < src.length; i++) {
      const c = src[i];
      if (c === "{") depth++;
      else if (c === "}" && --depth <= 0) {
        if (depth < 0) {
          depth = 0;
          start = i + 1;
          continue;
        }
        let rule = src.slice(start, i + 1).trim();
        start = i + 1;
        if (!rule) continue;
        const brace = rule.indexOf("{");
        const prelude = rule.slice(0, brace).trim();
        let group = "base";
        if (!prelude.startsWith("@") && rule.indexOf("{", brace + 1) === -1) {
          let sels = splitTop(prelude, ",").flatMap((x) => rewrite(x, app));
          if (false) sels = sels.filter((x) => !/(^|[\s>+~])(div|span|\*|a|button|svg)(:[\w-]+(\([^)]*\))?)*(::[\w-]+)?$/.test(x.trim()));
          if (false) {
            const re = new RegExp(EXP.slice(5));
            sels = sels.filter((x) => !re.test(x));
          }
          if (false) {
            const n = expOrd++;
            if (EXP.slice(5).split(",").some((r) => n >= Number(r.split("-")[0]) && n < Number(r.split("-")[1]))) continue;
          }
          if (false) {
            const [from, to] = EXP.slice(5).split("-").map(Number);
            const n = expOrd++;
            if (n < from || n >= to) continue;
            document.documentElement.dataset.rxKept = `${document.documentElement.dataset.rxKept ?? ""}${n}: ${prelude.replace(/\s+/g, " ").slice(0, 200)}
`;
          }
          if (!sels.length) continue;
          const body = rule.slice(brace);
          const by = /* @__PURE__ */ new Map();
          for (const x of sels) {
            const g = groupOfSelector(x);
            const y = EXP !== "plain" ? aliasTestids(x) : x;
            const need = EXP !== "plain" && EXP !== "nogate" ? needOf(y).sort() : [];
            const k = `${g}|${need.join()}`;
            (by.get(k) ?? by.set(k, { g, need, xs: [] }).get(k)).xs.push(y);
          }
          for (const { g, need, xs } of by.values()) push(g, `${xs.join(",")}${body}`, need);
          continue;
        }
        push(group, rule);
      }
    }
    return runs;
  }
  function readMirror() {
    try {
      return sanitize(JSON.parse(localStorage.getItem(KEY) ?? "null") ?? DEFAULTS);
    } catch {
      return { ...DEFAULTS };
    }
  }
  function writeMirror(s) {
    try {
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch {
    }
  }
  function clock(at) {
    const d = new Date(at);
    const today = (/* @__PURE__ */ new Date()).toDateString() === d.toDateString();
    const hm = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
    return today ? hm : `${d.toLocaleDateString([], { weekday: "short" }).toLowerCase()} ${hm}`;
  }

  // userscript/entry.ts
  var GUARD_ATTR = "data-rx-userscript";
  var html = document.documentElement;
  if (html && !html.hasAttribute(GUARD_ATTR)) {
    html.setAttribute(GUARD_ATTR, "");
    const shim = createBrowserShim();
    __rxSetBrowser(shim);
    stamp_content_default.main();
    x_default.main();
    installToggleShortcut(shim);
  }
})();

})();