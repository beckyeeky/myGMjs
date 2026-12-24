// ==UserScript==
// @name         X Enhancement Suite
// @name:zh-CN   X (Twitter) 综合增强套件
// @namespace    https://github.com/beckyeeky/myGMjs
// @version      1.3.0
// @description  Unified, conflict-free X/Twitter enhancements: layout controls, media filter patch, right-side hover preview, tweet screenshot button, and Jingyu Telegram Bot button (individually toggleable).
// @author       beckyeeky (incorporating X Preview by @pueka_3 and Telegram Bot button by jingyu)
// @license      MIT
// @homepageURL  https://github.com/beckyeeky/myGMjs
// @supportURL   https://github.com/beckyeeky/myGMjs/issues
// @updateURL    https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Enhancement%20Suite.user.js
// @downloadURL  https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Enhancement%20Suite.user.js
// @match        https://x.com/*
// @match        https://twitter.com/*
// @match        https://pro.x.com/*
// @match        https://pro.twitter.com/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_xmlhttpRequest
// @connect      *
// @require      https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js
// @run-at       document-start
// ==/UserScript==

(function () {
  'use strict';

  const CONFIG_KEY = 'x_suite_config_v1';
  const STYLE_ID = 'x-suite-style';
  const PREVIEW_CONTAINER_ID = 'tm-preview-container';
  const PREVIEW_IMG_ID = 'tm-hover-preview';
  const SCREENSHOT_BTN_CLASS = 'tm-screenshot-btn';
  const SCREENSHOT_WRAP_CLASS = 'tm-screenshot-btn-container';
  const TG_BTN_CLASS = 'jy-tg-btn';
  const TG_WRAP_CLASS = 'jy-tg-btn-wrap';

  const DEFAULT_CONFIG = {
    widenTimeline: true,
    primaryColumnMaxWidth: '760px',
    forceLeft: false,
    forceLeftWidth: '950px',
    hideSidebar: false,
    hideBanner: false,
    hideTweetText: false,
    hideFloatingDrawers: true,
    mediaFilterButtonStyle: true,
    hoverPreview: false,
    screenshotButton: true,
    screenshotBackground: 'x-gradient',
    screenshotFooter: true,
    screenshotScale: 2,
    screenshotFormat: 'jpeg',
    screenshotQuality: 90,
    telegramBotButton: true,
    telegramOnlyWithPhoto: false,
  };

  function gmGet(key, fallback) {
    try {
      if (typeof GM_getValue === 'function') return GM_getValue(key, fallback);
    } catch (_) {}
    return fallback;
  }

  function gmSet(key, value) {
    try {
      if (typeof GM_setValue === 'function') GM_setValue(key, value);
    } catch (_) {}
  }

  function gmMenu(title, fn) {
    try {
      if (typeof GM_registerMenuCommand === 'function') GM_registerMenuCommand(title, fn);
    } catch (_) {}
  }

  function loadConfig() {
    const raw = gmGet(CONFIG_KEY, null);
    if (!raw || typeof raw !== 'object') return { ...DEFAULT_CONFIG };
    return { ...DEFAULT_CONFIG, ...raw };
  }

  let config = loadConfig();

  function saveConfig(next) {
    config = { ...DEFAULT_CONFIG, ...next };
    gmSet(CONFIG_KEY, config);
  }

  const CSS_LENGTH_RE = /^\d+(?:\.\d+)?(?:px|vw|rem|em|%)$/;

  function isValidCssLength(value) {
    return CSS_LENGTH_RE.test(String(value || '').trim());
  }

  function sanitizeCssLength(value, fallback) {
    const trimmed = String(value || '').trim();
    return CSS_LENGTH_RE.test(trimmed) ? trimmed : fallback;
  }

  const VALID_SCREENSHOT_BACKGROUNDS = new Set([
    'x-gradient',
    'adaptive',
    'sunset',
    'emerald',
    'obsidian',
    'editorial',
    'minimal',
    'none',
  ]);
  const VALID_SCREENSHOT_FORMATS = new Set(['jpeg', 'png']);
  const CONFIG_EXPORT_FILENAME = 'x-suite-settings.json';

  function buildExportConfig(source = config) {
    const exported = {};
    for (const key of Object.keys(DEFAULT_CONFIG)) {
      exported[key] =
        source && Object.prototype.hasOwnProperty.call(source, key) && source[key] !== undefined
          ? source[key]
          : DEFAULT_CONFIG[key];
    }
    return exported;
  }

  function exportConfigToJsonFile(source = config) {
    const payload = buildExportConfig(source);
    const json = `${JSON.stringify(payload, null, 2)}\n`;
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = CONFIG_EXPORT_FILENAME;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`已导出设置到 ${CONFIG_EXPORT_FILENAME}`);
  }

  function parseAndValidateImportedConfig(rawText) {
    let parsed;
    try {
      parsed = JSON.parse(String(rawText || ''));
    } catch (_) {
      return { ok: false, error: '导入失败：文件不是有效的 JSON 格式' };
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: '导入失败：JSON 顶层必须是配置对象' };
    }

    const validPatch = {};
    let importedCount = 0;
    let skippedCount = 0;

    for (const [key, value] of Object.entries(parsed)) {
      if (!Object.prototype.hasOwnProperty.call(DEFAULT_CONFIG, key)) {
        skippedCount += 1;
        continue;
      }

      const defaultVal = DEFAULT_CONFIG[key];
      if (typeof defaultVal === 'boolean') {
        if (typeof value === 'boolean') {
          validPatch[key] = value;
          importedCount += 1;
        } else {
          skippedCount += 1;
        }
      } else if (key === 'primaryColumnMaxWidth' || key === 'forceLeftWidth') {
        const sanitized = typeof value === 'string' ? sanitizeCssLength(value, null) : null;
        if (sanitized !== null) {
          validPatch[key] = sanitized;
          importedCount += 1;
        } else {
          skippedCount += 1;
        }
      } else if (key === 'screenshotBackground') {
        const normalized = typeof value === 'string' ? value.trim() : '';
        if (VALID_SCREENSHOT_BACKGROUNDS.has(normalized)) {
          validPatch[key] = normalized;
          importedCount += 1;
        } else {
          skippedCount += 1;
        }
      } else if (key === 'screenshotScale') {
        const isNumericInput =
          typeof value === 'number' || (typeof value === 'string' && value.trim() !== '');
        const num = isNumericInput ? Number(value) : NaN;
        if (num === 2 || num === 3) {
          validPatch[key] = num;
          importedCount += 1;
        } else {
          skippedCount += 1;
        }
      } else if (key === 'screenshotFormat') {
        const normalized = typeof value === 'string' ? value.trim().toLowerCase() : '';
        const mapped = normalized === 'jpg' ? 'jpeg' : normalized;
        if (VALID_SCREENSHOT_FORMATS.has(mapped)) {
          validPatch[key] = mapped;
          importedCount += 1;
        } else {
          skippedCount += 1;
        }
      } else if (key === 'screenshotQuality') {
        const isNumericInput =
          typeof value === 'number' || (typeof value === 'string' && value.trim() !== '');
        const num = isNumericInput ? Number(value) : NaN;
        if (Number.isFinite(num)) {
          validPatch[key] = Math.min(100, Math.max(50, Math.round(num)));
          importedCount += 1;
        } else {
          skippedCount += 1;
        }
      } else {
        skippedCount += 1;
      }
    }

    if (importedCount === 0) {
      return { ok: false, error: '导入失败：未找到任何可识别的有效设置项' };
    }

    return { ok: true, values: validPatch, importedCount, skippedCount };
  }

  function readTextFile(file) {
    if (file && typeof file.text === 'function') {
      return file.text();
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(reader.error || new Error('File read failed'));
      reader.readAsText(file);
    });
  }

  // ───────────────────────────────────────── Single CSS Manager
  function buildStylesheet(cfg) {
    const rules = [];
    const primaryMax = sanitizeCssLength(cfg.primaryColumnMaxWidth, DEFAULT_CONFIG.primaryColumnMaxWidth);
    const leftWidth = sanitizeCssLength(cfg.forceLeftWidth, DEFAULT_CONFIG.forceLeftWidth);
    const NOT_MINIMAL = ':root:not([data-rx]):not([data-x-minimal-active="1"])';
    const IN_MINIMAL = ':root:is([data-rx], [data-x-minimal-active="1"])';

    if (cfg.hideBanner) {
      rules.push(`${NOT_MINIMAL} [role="banner"] { display: none !important; }`);
    }
    if (cfg.hideSidebar) {
      rules.push(`${NOT_MINIMAL} [data-testid="sidebarColumn"] { display: none !important; }`);
    }
    if (cfg.hideTweetText) {
      rules.push(`${NOT_MINIMAL} [data-testid="tweetText"] { display: none !important; }`);
    }
    if (cfg.hideFloatingDrawers) {
      rules.push(
        `${NOT_MINIMAL} [data-testid="GrokDrawer"], ${NOT_MINIMAL} [data-testid="chat-drawer-root"], ${NOT_MINIMAL} [data-testid="DMDrawer"] { display: none !important; }`,
      );
    }
    if (cfg.widenTimeline) {
      rules.push(`${NOT_MINIMAL} [data-testid="primaryColumn"] { max-width: ${primaryMax} !important; }`);
    }
    if (cfg.forceLeft) {
      rules.push(`
        ${NOT_MINIMAL} #react-root > div,
        ${NOT_MINIMAL} #react-root > div > div,
        ${NOT_MINIMAL} #react-root > div > div > div {
          justify-content: flex-start !important;
          align-items: flex-start !important;
          margin-left: 0 !important;
        }
        ${NOT_MINIMAL} #react-root > div > div > div > div {
          max-width: ${leftWidth} !important;
          width: ${leftWidth} !important;
          flex-shrink: 0 !important;
          margin-left: 0 !important;
        }
      `);
    }
    if (cfg.mediaFilterButtonStyle) {
      rules.push(`
        ${NOT_MINIMAL} nav[role="navigation"] > button:first-child {
          font-size: 12px !important;
          padding: 5px 10px !important;
          background-color: #1DA1F2 !important;
          color: white !important;
          border: none !important;
          border-radius: 15px !important;
          cursor: pointer !important;
          margin-right: 10px !important;
          transition: background-color 0.3s !important;
        }
        ${NOT_MINIMAL} nav[role="navigation"] > button:first-child:hover {
          background-color: #1a91da !important;
        }
      `);
    }
    if (cfg.screenshotButton) {
      rules.push(`
        .${SCREENSHOT_WRAP_CLASS} {
          display: flex;
          align-items: center;
        }
        .${SCREENSHOT_BTN_CLASS} {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 34px;
          height: 34px;
          margin: 0;
          padding: 0;
          border: 0;
          border-radius: 9999px;
          background: transparent;
          color: rgb(83, 100, 113);
          cursor: pointer;
          transition: background-color 0.15s ease, opacity 0.15s ease, color 0.15s ease;
        }
        .${SCREENSHOT_BTN_CLASS}:hover {
          background: rgba(29, 155, 240, 0.1);
          color: rgb(29, 155, 240);
        }
        .${SCREENSHOT_BTN_CLASS} svg {
          width: 18px;
          height: 18px;
          fill: currentColor;
        }
        .${SCREENSHOT_BTN_CLASS}[data-busy="1"],
        .${SCREENSHOT_BTN_CLASS}[data-state="loading"] {
          color: rgb(29, 155, 240);
          pointer-events: none;
        }
        .${SCREENSHOT_BTN_CLASS}[data-state="loading"] svg {
          animation: jy-tg-spin 0.9s linear infinite;
        }
        .${SCREENSHOT_BTN_CLASS}[data-state="done"] {
          color: rgb(0, 186, 124);
        }
        .${SCREENSHOT_BTN_CLASS}[data-state="error"] {
          color: rgb(244, 33, 46);
        }
        @keyframes jy-tg-spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        .tm-screenshot-capture * {
          -webkit-font-smoothing: antialiased !important;
          -moz-osx-font-smoothing: grayscale !important;
          text-rendering: optimizeLegibility !important;
        }
        ${IN_MINIMAL} .${SCREENSHOT_WRAP_CLASS} {
          display: inline-flex !important;
          align-items: center !important;
          height: 20px !important;
          margin-left: 0 !important;
        }
        ${IN_MINIMAL} .${SCREENSHOT_BTN_CLASS} {
          display: inline-flex !important;
          align-items: baseline !important;
          justify-content: flex-start !important;
          box-sizing: border-box !important;
          width: auto !important;
          height: 20px !important;
          min-height: 0 !important;
          margin: 0 0 -2px 0 !important;
          padding: 7px 0 0 !important;
          border-radius: 0 !important;
          background: transparent !important;
          font-family: var(--rx-sys, system-ui, sans-serif) !important;
          font-size: var(--rx-meta, 13px) !important;
          line-height: 20px !important;
          white-space: nowrap !important;
          color: var(--rx-ink-3, rgb(113, 118, 123)) !important;
          transition: color var(--rx-fast, 120ms) var(--rx-ease, ease) !important;
        }
        ${IN_MINIMAL} article:hover .${SCREENSHOT_BTN_CLASS}:not([data-state="loading"]):not([data-state="done"]):not([data-state="error"]) {
          color: var(--rx-ink-2, rgb(83, 100, 113)) !important;
        }
        ${IN_MINIMAL} .${SCREENSHOT_BTN_CLASS}:not([data-state="loading"]):not([data-state="done"]):not([data-state="error"]):hover {
          background: transparent !important;
          color: var(--rx-ink, rgb(15, 20, 25)) !important;
        }
        ${IN_MINIMAL} .${SCREENSHOT_BTN_CLASS}:hover {
          background: transparent !important;
        }
        ${IN_MINIMAL} .${SCREENSHOT_BTN_CLASS}[data-state="loading"] {
          color: rgb(29, 155, 240) !important;
          opacity: 0.75;
        }
        ${IN_MINIMAL} .${SCREENSHOT_BTN_CLASS}[data-state="done"] {
          color: rgb(0, 186, 124) !important;
        }
        ${IN_MINIMAL} .${SCREENSHOT_BTN_CLASS}[data-state="error"] {
          color: rgb(244, 33, 46) !important;
        }
        ${IN_MINIMAL} .${SCREENSHOT_BTN_CLASS} svg {
          display: none !important;
        }
        ${IN_MINIMAL} .${SCREENSHOT_BTN_CLASS}::before {
          content: '截图';
        }
        ${IN_MINIMAL} .${SCREENSHOT_BTN_CLASS}[data-state="loading"]::before {
          content: '截图中...';
        }
        ${IN_MINIMAL} .${SCREENSHOT_BTN_CLASS}[data-state="done"]::before {
          content: '已截图';
        }
        ${IN_MINIMAL} .${SCREENSHOT_BTN_CLASS}[data-state="error"]::before {
          content: '截图失败';
        }
      `);
    }
    if (cfg.telegramBotButton) {
      rules.push(`
        .${TG_WRAP_CLASS} {
          display: inline-flex;
          align-items: center;
          margin-left: 6px;
        }
        .${TG_BTN_CLASS} {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 34.75px;
          height: 34.75px;
          margin: -8px;
          border: none;
          border-radius: 9999px;
          background: transparent;
          color: rgb(83, 100, 113);
          cursor: pointer;
          transition: background-color 0.2s, color 0.2s, transform 0.15s;
          padding: 0;
          outline: none;
        }
        .${TG_BTN_CLASS}:hover {
          background-color: rgba(29, 155, 240, 0.1);
          color: rgb(29, 155, 240);
        }
        .${TG_BTN_CLASS}:active {
          transform: scale(0.92);
        }
        .${TG_BTN_CLASS} svg {
          width: 18.75px;
          height: 18.75px;
          fill: currentColor;
        }
        .${TG_BTN_CLASS}[data-state="loading"] {
          color: rgb(29, 155, 240);
          pointer-events: none;
        }
        .${TG_BTN_CLASS}[data-state="loading"] svg {
          animation: jy-tg-spin 0.9s linear infinite;
        }
        .${TG_BTN_CLASS}[data-state="done"] {
          color: rgb(0, 186, 124);
        }
        .${TG_BTN_CLASS}[data-state="error"] {
          color: rgb(244, 33, 46);
        }
        @keyframes jy-tg-spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        ${IN_MINIMAL} .${TG_WRAP_CLASS} {
          display: inline-flex !important;
          align-items: center !important;
          height: 20px !important;
          margin-left: 0 !important;
        }
        ${IN_MINIMAL} .${TG_BTN_CLASS} {
          display: inline-flex !important;
          align-items: baseline !important;
          justify-content: flex-start !important;
          box-sizing: border-box !important;
          width: auto !important;
          height: 20px !important;
          min-height: 0 !important;
          margin: 0 0 -2px 0 !important;
          padding: 7px 0 0 !important;
          border-radius: 0 !important;
          background: transparent !important;
          font-family: var(--rx-sys, system-ui, sans-serif) !important;
          font-size: var(--rx-meta, 13px) !important;
          line-height: 20px !important;
          white-space: nowrap !important;
          color: var(--rx-ink-3, rgb(113, 118, 123)) !important;
          transition: color var(--rx-fast, 120ms) var(--rx-ease, ease) !important;
        }
        ${IN_MINIMAL} article:hover .${TG_BTN_CLASS}:not([data-state="loading"]):not([data-state="done"]):not([data-state="error"]) {
          color: var(--rx-ink-2, rgb(83, 100, 113)) !important;
        }
        ${IN_MINIMAL} .${TG_BTN_CLASS}:not([data-state="loading"]):not([data-state="done"]):not([data-state="error"]):hover {
          background: transparent !important;
          color: var(--rx-ink, rgb(15, 20, 25)) !important;
        }
        ${IN_MINIMAL} .${TG_BTN_CLASS}:hover {
          background: transparent !important;
        }
        ${IN_MINIMAL} .${TG_BTN_CLASS}[data-state="loading"] {
          color: rgb(29, 155, 240) !important;
          opacity: 0.7;
        }
        ${IN_MINIMAL} .${TG_BTN_CLASS}[data-state="done"] {
          color: rgb(0, 186, 124) !important;
        }
        ${IN_MINIMAL} .${TG_BTN_CLASS}[data-state="error"] {
          color: rgb(244, 33, 46) !important;
        }
        ${IN_MINIMAL} .${TG_BTN_CLASS} svg {
          display: none !important;
        }
        ${IN_MINIMAL} .${TG_BTN_CLASS}::before {
          content: '发到TG';
        }
        ${IN_MINIMAL} .${TG_BTN_CLASS}[data-state="loading"]::before {
          content: '推送中...';
        }
        ${IN_MINIMAL} .${TG_BTN_CLASS}[data-state="done"]::before {
          content: '已发TG';
        }
        ${IN_MINIMAL} .${TG_BTN_CLASS}[data-state="error"]::before {
          content: '发送失败';
        }
      `);
    }
    if (cfg.hoverPreview) {
      rules.push(`
        #${PREVIEW_CONTAINER_ID} {
          position: fixed;
          top: 0;
          right: 0;
          width: 40vw;
          max-width: 600px;
          height: 100vh;
          display: none;
          align-items: center;
          justify-content: center;
          z-index: 2147483638;
          pointer-events: none;
          opacity: 0;
          transition: opacity 0.15s ease-out;
          background: transparent;
        }
        #${PREVIEW_IMG_ID} {
          display: block;
          max-width: 95%;
          max-height: 95vh;
          width: auto;
          height: auto;
          object-fit: contain;
          box-sizing: border-box;
          border: 2px solid #fff;
          box-shadow: 0 0 12px rgba(0, 0, 0, .7);
          background: #000;
        }
      `);
    }

    rules.push(`
      #x-suite-settings-overlay {
        position: fixed;
        inset: 0;
        z-index: 2147483640;
        background: rgba(15, 20, 25, 0.48);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        box-sizing: border-box;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      }
      #x-suite-settings-dialog {
        --xs-bg: #15202b;
        --xs-text: #f7f9f9;
        --xs-text-muted: #8b98a5;
        --xs-border: #38444d;
        --xs-divider: #2f3336;
        --xs-surface: #1e2732;
        --xs-surface-hover: #273340;
        --xs-input-bg: #0f1419;
        --xs-input-disabled-bg: #192430;
        --xs-input-border: #38444d;
        --xs-swatch-bg: #0f1419;
        --xs-swatch-border: #2f3b45;
        --xs-swatch-hover-border: #6b7b8a;
        --xs-accent: #1d9bf0;
        --xs-accent-hover: #1a8cd8;
        --xs-accent-soft: rgba(29, 155, 240, 0.14);
        --xs-focus-ring: #38bdf8;
        --xs-error: #f87171;
        --xs-error-bg: rgba(248, 113, 113, 0.12);
        --xs-danger: #e71327;
        --xs-danger-hover: #c50f20;
        --xs-shadow: 0 12px 36px rgba(0, 0, 0, 0.45);
        width: 520px;
        max-width: calc(100vw - 32px);
        max-height: 88vh;
        overflow-y: auto;
        background: var(--xs-bg);
        color: var(--xs-text);
        border: 1px solid var(--xs-border);
        border-radius: 16px;
        padding: 20px 22px;
        box-sizing: border-box;
        box-shadow: var(--xs-shadow);
      }
      #x-suite-settings-dialog[data-theme="light"] {
        --xs-bg: #ffffff;
        --xs-text: #0f1419;
        --xs-text-muted: #536471;
        --xs-border: #cfd9de;
        --xs-divider: #eff3f4;
        --xs-surface: #f7f9f9;
        --xs-surface-hover: #eff3f4;
        --xs-input-bg: #ffffff;
        --xs-input-disabled-bg: #f0f4f8;
        --xs-input-border: #cfd9de;
        --xs-swatch-bg: #ffffff;
        --xs-swatch-border: #dee3ea;
        --xs-swatch-hover-border: #8b98a5;
        --xs-accent: #1d9bf0;
        --xs-accent-hover: #1a8cd8;
        --xs-accent-soft: rgba(29, 155, 240, 0.1);
        --xs-focus-ring: #00629d;
        --xs-error: #ba1a1a;
        --xs-error-bg: #fff5f5;
        --xs-danger: #e71327;
        --xs-danger-hover: #bb001a;
        --xs-shadow: 0 0 24px rgba(15, 20, 25, 0.22), 0 4px 12px rgba(15, 20, 25, 0.12);
      }
      #x-suite-settings-dialog:focus {
        outline: none;
      }
      #x-suite-settings-dialog .x-suite-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin-bottom: 4px;
      }
      #x-suite-settings-dialog .x-suite-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin-bottom: 4px;
      }
      #x-suite-settings-dialog .x-suite-dialog-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin-bottom: 6px;
      }
      #x-suite-settings-dialog h2 {
        margin: 0;
        font-size: 18px;
        line-height: 1.3;
        color: var(--xs-text);
      }
      #x-suite-settings-dialog .x-suite-close-btn {
        width: 32px;
        height: 32px;
        padding: 0;
        border-radius: 9999px;
        border: 1px solid transparent;
        background: transparent;
        color: var(--xs-text-muted);
        font-size: 20px;
        line-height: 1;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }
      #x-suite-settings-dialog .x-suite-close-btn:hover {
        background: var(--xs-surface-hover);
        color: var(--xs-text);
      }
      #x-suite-settings-dialog .x-suite-header-actions {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        flex-shrink: 0;
      }
      #x-suite-settings-dialog .x-suite-esc-hint {
        font-size: 12px;
        color: var(--xs-text-muted);
        flex-shrink: 0;
      }
      #x-suite-settings-dialog .x-suite-close-icon {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 30px;
        height: 30px;
        padding: 0;
        border: 0;
        border-radius: 9999px;
        background: transparent;
        color: #8b98a5;
        font-size: 18px;
        line-height: 1;
        cursor: pointer;
      }
      #x-suite-settings-dialog .x-suite-close-icon:hover {
        background: rgba(255, 255, 255, 0.08);
        color: #f7f9f9;
      }
      #x-suite-settings-dialog .x-suite-sub {
        font-size: 12px;
        color: var(--xs-text-muted);
        margin-bottom: 10px;
      }
      #x-suite-settings-dialog .x-suite-group {
        border-top: 1px solid var(--xs-divider);
        padding-top: 12px;
        margin-top: 12px;
      }
      #x-suite-settings-dialog .x-suite-group-title {
        font-size: 14px;
        font-weight: 700;
        color: var(--xs-accent);
        margin-bottom: 8px;
      }
      #x-suite-settings-dialog fieldset.x-suite-layout {
        border: 0;
        padding: 0;
        margin: 0;
        min-width: 0;
      }
      #x-suite-settings-dialog fieldset.x-suite-layout:disabled {
        opacity: 0.6;
      }
      #x-suite-settings-dialog label.x-suite-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 6px 0;
        font-size: 14px;
        color: var(--xs-text);
        cursor: pointer;
      }
      #x-suite-settings-dialog .x-suite-child-block {
        margin: 2px 0 6px;
        padding-left: 14px;
        border-left: 2px solid var(--xs-divider);
      }
      #x-suite-settings-dialog .x-suite-child-block label.x-suite-row {
        font-size: 13px;
        color: var(--xs-text-muted);
      }
      #x-suite-settings-dialog .x-suite-disabled {
        opacity: 0.5;
      }
      #x-suite-settings-dialog label.x-suite-row.x-suite-disabled,
      #x-suite-settings-dialog .x-suite-disabled label.x-suite-row,
      #x-suite-settings-dialog .x-suite-disabled .x-suite-swatch {
        cursor: not-allowed;
      }
      #x-suite-settings-dialog .x-suite-field-error {
        margin: 2px 0 4px;
        font-size: 12px;
        line-height: 1.35;
        color: var(--xs-error);
        text-align: right;
      }
      #x-suite-settings-dialog .x-suite-helper-note {
        margin: -2px 0 6px;
        font-size: 12px;
        line-height: 1.35;
        color: var(--xs-text-muted);
      }
      #x-suite-settings-dialog .x-suite-field-label {
        font-size: 13px;
        color: var(--xs-text-muted);
        margin: 8px 0 4px;
      }
      #x-suite-settings-dialog .x-suite-swatch-grid {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 8px;
        margin: 6px 0 10px;
      }
      #x-suite-settings-dialog .x-suite-swatch {
        position: relative;
        cursor: pointer;
        display: block;
      }
      #x-suite-settings-dialog .x-suite-swatch input[type="radio"] {
        position: absolute;
        opacity: 0;
        width: 1px;
        height: 1px;
        pointer-events: none;
      }
      #x-suite-settings-dialog .x-suite-swatch-box {
        display: flex;
        flex-direction: column;
        padding: 4px;
        border-radius: 10px;
        border: 1.5px solid var(--xs-swatch-border);
        background: var(--xs-swatch-bg);
        transition: border-color 160ms cubic-bezier(0.22, 1, 0.36, 1), transform 160ms cubic-bezier(0.22, 1, 0.36, 1), background-color 160ms ease;
      }
      #x-suite-settings-dialog .x-suite-swatch:hover .x-suite-swatch-box {
        border-color: var(--xs-swatch-hover-border);
        transform: translateY(-1px);
      }
      #x-suite-settings-dialog .x-suite-swatch-grid.x-suite-disabled .x-suite-swatch:hover .x-suite-swatch-box {
        border-color: var(--xs-swatch-border);
        transform: none;
      }
      #x-suite-settings-dialog .x-suite-swatch input[type="radio"]:checked + .x-suite-swatch-box {
        border-color: var(--xs-accent);
        background: var(--xs-accent-soft);
        box-shadow: 0 0 0 1px var(--xs-accent);
      }
      #x-suite-settings-dialog .x-suite-swatch input[type="radio"]:focus-visible + .x-suite-swatch-box {
        outline: 2px solid var(--xs-focus-ring);
        outline-offset: 2px;
      }
      #x-suite-settings-dialog .x-suite-swatch-preview {
        height: 44px;
        border-radius: 7px;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 7px;
        position: relative;
        overflow: hidden;
      }
      #x-suite-settings-dialog .x-suite-swatch-card {
        width: 100%;
        height: 100%;
        border-radius: 4px;
        background: rgba(15, 20, 25, 0.88);
        border: 1px solid rgba(255, 255, 255, 0.22);
        box-shadow: 0 3px 8px rgba(0, 0, 0, 0.45);
      }
      #x-suite-settings-dialog .x-suite-swatch-preview[data-theme="x-gradient"] {
        background: radial-gradient(circle at 20% 20%, rgba(0, 214, 255, 0.7), transparent 60%),
          radial-gradient(circle at 85% 25%, rgba(59, 130, 246, 0.72), transparent 58%),
          linear-gradient(135deg, #050a18, #091836, #041c2c);
      }
      #x-suite-settings-dialog .x-suite-swatch-preview[data-theme="adaptive"] {
        background: radial-gradient(circle at 18% 20%, rgba(168, 85, 247, 0.65), transparent 58%),
          radial-gradient(circle at 82% 78%, rgba(56, 189, 248, 0.65), transparent 60%),
          linear-gradient(135deg, #0f172a, #1e1b4b, #0c1629);
      }
      #x-suite-settings-dialog .x-suite-swatch-preview[data-theme="sunset"] {
        background: radial-gradient(circle at 20% 20%, rgba(251, 146, 60, 0.72), transparent 60%),
          radial-gradient(circle at 82% 28%, rgba(244, 63, 94, 0.68), transparent 60%),
          linear-gradient(135deg, #16081d, #2c0d2e, #1d0c18);
      }
      #x-suite-settings-dialog .x-suite-swatch-preview[data-theme="emerald"] {
        background: radial-gradient(circle at 20% 20%, rgba(16, 185, 129, 0.7), transparent 60%),
          radial-gradient(circle at 82% 25%, rgba(45, 212, 191, 0.6), transparent 60%),
          linear-gradient(135deg, #031716, #062c2b, #071e26);
      }
      #x-suite-settings-dialog .x-suite-swatch-preview[data-theme="obsidian"] {
        background: radial-gradient(circle at 22% 18%, rgba(245, 208, 128, 0.36), transparent 58%),
          linear-gradient(135deg, #07080a, #111318, #090a0d);
      }
      #x-suite-settings-dialog .x-suite-swatch-preview[data-theme="obsidian"] .x-suite-swatch-card {
        border-color: rgba(245, 208, 128, 0.72);
      }
      #x-suite-settings-dialog .x-suite-swatch-preview[data-theme="editorial"] {
        background-color: #cbd5e1;
        background-image: radial-gradient(rgba(15, 23, 42, 0.28) 1px, transparent 1px);
        background-size: 6px 6px;
      }
      #x-suite-settings-dialog .x-suite-swatch-preview[data-theme="editorial"] .x-suite-swatch-card {
        background: rgba(255, 255, 255, 0.94);
        border-color: rgba(15, 23, 42, 0.2);
        border-radius: 3px;
        box-shadow: 0 2px 6px rgba(15, 23, 42, 0.22);
      }
      #x-suite-settings-dialog .x-suite-swatch-preview[data-theme="minimal"] {
        background: linear-gradient(135deg, #12151b, #1d232c);
      }
      #x-suite-settings-dialog .x-suite-swatch-preview[data-theme="none"] {
        background: var(--xs-surface);
        border: 1px dashed var(--xs-border);
      }
      #x-suite-settings-dialog .x-suite-swatch-preview[data-theme="none"] .x-suite-swatch-card {
        border-radius: 0;
        border-style: dashed;
        box-shadow: none;
      }
      #x-suite-settings-dialog .x-suite-swatch-label {
        font-size: 12px;
        font-weight: 500;
        color: var(--xs-text);
        text-align: center;
        margin-top: 5px;
        line-height: 1.25;
      }
      #x-suite-settings-dialog input[type="text"],
      #x-suite-settings-dialog select {
        width: 156px;
        padding: 5px 10px;
        border-radius: 8px;
        border: 1px solid var(--xs-input-border);
        background: var(--xs-input-bg);
        color: var(--xs-text);
        font-size: 13px;
        box-sizing: border-box;
      }
      #x-suite-settings-dialog input[type="text"]:disabled,
      #x-suite-settings-dialog select:disabled {
        background: var(--xs-input-disabled-bg);
        color: var(--xs-text-muted);
        cursor: not-allowed;
      }
      #x-suite-settings-dialog input[type="text"][aria-invalid="true"] {
        border-color: var(--xs-error);
        box-shadow: 0 0 0 1px var(--xs-error);
        background: var(--xs-error-bg);
      }
      #x-suite-settings-dialog input[type="checkbox"],
      #x-suite-settings-dialog input[type="range"] {
        accent-color: var(--xs-accent);
      }
      #x-suite-settings-dialog .x-suite-range-wrap {
        display: inline-flex;
        align-items: center;
        gap: 10px;
        width: 156px;
      }
      #x-suite-settings-dialog .x-suite-range-wrap input[type="range"] {
        flex: 1;
        min-width: 0;
        margin: 0;
      }
      #x-suite-settings-dialog .x-suite-range-val {
        min-width: 28px;
        text-align: right;
        font-size: 13px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        color: var(--xs-text-muted);
      }
      #x-suite-settings-dialog .x-suite-bot-card {
        margin-top: 10px;
        padding: 12px 14px;
        border-radius: 12px;
        border: 1px solid var(--xs-border);
        background: var(--xs-surface);
        transition: border-color 160ms ease, box-shadow 160ms ease;
      }
      #x-suite-settings-dialog .x-suite-bot-card.x-suite-bot-focused {
        border-color: var(--xs-accent);
        box-shadow: 0 0 0 1px var(--xs-accent-soft);
      }
      #x-suite-settings-dialog .x-suite-bot-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 10px;
      }
      #x-suite-settings-dialog .x-suite-bot-title {
        font-size: 14px;
        font-weight: 700;
        color: var(--xs-text);
      }
      #x-suite-settings-dialog .x-suite-bot-badge {
        padding: 2px 9px;
        border-radius: 9999px;
        font-size: 11px;
        font-weight: 600;
        background: var(--xs-surface-hover);
        color: var(--xs-text-muted);
      }
      #x-suite-settings-dialog .x-suite-bot-badge[data-configured="1"] {
        background: rgba(0, 186, 124, 0.16);
        color: #00ba7c;
      }
      #x-suite-settings-dialog .x-suite-bot-field {
        display: flex;
        flex-direction: column;
        gap: 5px;
        margin-bottom: 10px;
      }
      #x-suite-settings-dialog .x-suite-bot-field label {
        font-size: 12px;
        font-weight: 600;
        color: var(--xs-text);
      }
      #x-suite-settings-dialog .x-suite-input-wrap {
        position: relative;
        display: flex;
        align-items: center;
      }
      #x-suite-settings-dialog .x-suite-bot-input {
        width: 100%;
        box-sizing: border-box;
        padding: 8px 36px 8px 11px;
        border-radius: 10px;
        border: 1px solid var(--xs-input-border);
        background: var(--xs-input-bg);
        color: var(--xs-text);
        font-size: 13px;
        outline: none;
        transition: border-color 150ms ease;
      }
      #x-suite-settings-dialog .x-suite-bot-input:focus {
        border-color: var(--xs-accent);
      }
      #x-suite-settings-dialog .x-suite-bot-input[aria-invalid="true"] {
        border-color: var(--xs-error);
        background: var(--xs-error-bg);
      }
      #x-suite-settings-dialog .x-suite-url-status {
        position: absolute;
        right: 10px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        color: #00ba7c;
        opacity: 0;
        pointer-events: none;
        transition: opacity 150ms ease;
      }
      #x-suite-settings-dialog .x-suite-url-status[data-valid="1"] {
        opacity: 1;
      }
      #x-suite-settings-dialog .x-suite-token-toggle {
        position: absolute;
        right: 6px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 28px;
        height: 28px;
        padding: 0;
        border: 0;
        border-radius: 9999px;
        background: transparent;
        color: var(--xs-text-muted);
        cursor: pointer;
      }
      #x-suite-settings-dialog .x-suite-token-toggle:hover {
        background: var(--xs-surface-hover);
        color: var(--xs-text);
      }
      #x-suite-settings-dialog .x-suite-bot-help {
        margin: 0;
        font-size: 12px;
        line-height: 1.45;
        color: var(--xs-text-muted);
      }
      #x-suite-settings-dialog .x-suite-bot-error {
        display: none;
        margin-top: 8px;
        padding: 7px 10px;
        border-radius: 8px;
        border: 1px solid var(--xs-error);
        background: var(--xs-error-bg);
        color: var(--xs-error);
        font-size: 12px;
        line-height: 1.4;
      }
      #x-suite-settings-dialog .x-suite-bot-error.visible {
        display: block;
      }
      #x-suite-settings-dialog .x-suite-actions {
        display: flex;
        gap: 8px;
        margin-top: 14px;
        flex-wrap: wrap;
        align-items: center;
      }
      #x-suite-settings-dialog .x-suite-footer {
        border-top: 1px solid var(--xs-divider);
        margin-top: 14px;
        padding-top: 12px;
      }
      #x-suite-settings-dialog .x-suite-footer .x-suite-actions {
        margin-top: 0;
      }
      #x-suite-settings-dialog .x-suite-reset-confirm {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        margin-top: 10px;
        padding: 8px 12px;
        border-radius: 10px;
        background: var(--xs-surface);
        border: 1px solid var(--xs-border);
        font-size: 13px;
        color: var(--xs-text-muted);
      }
      #x-suite-settings-dialog .x-suite-reset-confirm[hidden] {
        display: none;
      }
      #x-suite-settings-dialog .x-suite-reset-confirm-actions {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        flex-shrink: 0;
      }
      #x-suite-settings-dialog .x-suite-backup-actions {
        display: flex;
        gap: 8px;
        margin-top: 8px;
        flex-wrap: wrap;
      }
      #x-suite-settings-dialog .x-suite-reset-confirm-text {
        font-size: 13px;
        color: var(--xs-text);
        line-height: 1.4;
      }
      #x-suite-settings-dialog button {
        padding: 7px 14px;
        border-radius: 9999px;
        border: 1px solid var(--xs-border);
        background: var(--xs-bg);
        color: var(--xs-text);
        cursor: pointer;
        font-size: 13px;
        font-weight: 600;
        transition: background-color 160ms ease, border-color 160ms ease;
      }
      #x-suite-settings-dialog button:hover:not(:disabled) {
        background: var(--xs-surface-hover);
      }
      #x-suite-settings-dialog button:disabled {
        opacity: 0.5;
        cursor: not-allowed;
      }
      #x-suite-settings-dialog button:focus-visible,
      #x-suite-settings-dialog input:focus-visible,
      #x-suite-settings-dialog select:focus-visible {
        outline: 2px solid var(--xs-focus-ring);
        outline-offset: 2px;
      }
      #x-suite-settings-dialog button.primary {
        background: var(--xs-accent);
        border-color: var(--xs-accent);
        color: #fff;
      }
      #x-suite-settings-dialog button.primary:hover:not(:disabled) {
        background: var(--xs-accent-hover);
        border-color: var(--xs-accent-hover);
      }
      #x-suite-settings-dialog button.danger {
        background: var(--xs-danger);
        border-color: var(--xs-danger);
        color: #fff;
      }
      #x-suite-settings-dialog button.danger:hover:not(:disabled) {
        background: var(--xs-danger-hover);
        border-color: var(--xs-danger-hover);
      }
      #x-suite-preview-overlay {
        position: fixed;
        inset: 0;
        z-index: 2147483640;
        background: rgba(4, 15, 25, 0.75);
        backdrop-filter: blur(2px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        box-sizing: border-box;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      }
      #x-suite-preview-dialog {
        width: 560px;
        max-width: calc(100vw - 32px);
        max-height: 90vh;
        background: #15202b;
        color: #f7f9f9;
        border: 1px solid #38444d;
        border-radius: 16px;
        padding: 24px;
        box-sizing: border-box;
        box-shadow: 0 12px 40px rgba(0, 0, 0, 0.55);
        display: flex;
        flex-direction: column;
        gap: 16px;
      }
      #x-suite-preview-dialog .x-suite-preview-header {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 16px;
      }
      #x-suite-preview-dialog .x-suite-preview-heading {
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
      #x-suite-preview-dialog h2 {
        margin: 0;
        font-size: 20px;
        line-height: 24px;
        font-weight: 700;
        letter-spacing: -0.01em;
        color: #f7f9f9;
      }
      #x-suite-preview-dialog .x-suite-preview-meta {
        margin: 0;
        font-size: 13px;
        line-height: 16px;
        font-weight: 500;
        color: #8b98a5;
        word-break: break-all;
      }
      #x-suite-preview-dialog .x-suite-preview-close-icon {
        flex-shrink: 0;
        width: 32px;
        height: 32px;
        padding: 0;
        border: 0;
        border-radius: 9999px;
        background: transparent;
        color: #8b98a5;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: background-color 150ms ease, color 150ms ease;
      }
      #x-suite-preview-dialog .x-suite-preview-close-icon:hover {
        background: rgba(255, 255, 255, 0.08);
        color: #f7f9f9;
      }
      #x-suite-preview-dialog .x-suite-preview-stage {
        background: radial-gradient(circle at 50% 45%, rgba(29, 155, 240, 0.22) 0%, rgba(153, 203, 255, 0.07) 42%, rgba(17, 29, 39, 0.95) 80%);
        border: 1px solid #38444d;
        border-radius: 12px;
        padding: 16px;
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: auto;
        min-height: 140px;
        max-height: calc(90vh - 196px);
        box-sizing: border-box;
      }
      #x-suite-preview-dialog .x-suite-preview-img {
        display: block;
        max-width: 100%;
        max-height: calc(90vh - 230px);
        width: auto;
        height: auto;
        object-fit: contain;
        border-radius: 8px;
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
      }
      #x-suite-preview-dialog .x-suite-preview-actions {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 8px;
        padding-top: 4px;
        flex-wrap: wrap;
      }
      #x-suite-preview-dialog .x-suite-preview-btn {
        padding: 8px 18px;
        border-radius: 9999px;
        border: 1px solid #38444d;
        background: transparent;
        color: #f7f9f9;
        cursor: pointer;
        font-size: 14px;
        line-height: 20px;
        font-weight: 600;
        transition: background-color 150ms ease, border-color 150ms ease, opacity 150ms ease, transform 150ms ease;
      }
      #x-suite-preview-dialog .x-suite-preview-btn:hover:not(:disabled) {
        background: rgba(255, 255, 255, 0.08);
      }
      #x-suite-preview-dialog .x-suite-preview-btn:active:not(:disabled) {
        transform: scale(0.97);
      }
      #x-suite-preview-dialog .x-suite-preview-btn:disabled {
        opacity: 0.6;
        cursor: not-allowed;
      }
      #x-suite-preview-dialog .x-suite-preview-btn.ghost {
        border-color: transparent;
        color: #8b98a5;
        padding: 8px 14px;
      }
      #x-suite-preview-dialog .x-suite-preview-btn.ghost:hover:not(:disabled) {
        color: #f7f9f9;
      }
      #x-suite-preview-dialog .x-suite-preview-btn.primary {
        background: #1d9bf0;
        border-color: #1d9bf0;
        color: #fff;
      }
      #x-suite-preview-dialog .x-suite-preview-btn.primary:hover:not(:disabled) {
        background: #1a8cd8;
        border-color: #1a8cd8;
      }
      @media (prefers-reduced-motion: reduce) {
        #x-suite-settings-dialog .x-suite-swatch-box,
        #x-suite-settings-dialog button,
        #x-suite-preview-dialog .x-suite-preview-btn,
        #x-suite-preview-dialog .x-suite-preview-close-icon {
          transition: none;
        }
        #x-suite-settings-dialog .x-suite-swatch:hover .x-suite-swatch-box,
        #x-suite-preview-dialog .x-suite-preview-btn:active:not(:disabled) {
          transform: none;
        }
      }
      #x-suite-toast {
        position: fixed;
        bottom: 24px;
        left: 50%;
        transform: translateX(-50%);
        z-index: 2147483641;
        display: inline-flex;
        align-items: center;
        gap: 10px;
        max-width: calc(100vw - 32px);
        background: #1d9bf0;
        color: #fff;
        border: 1px solid rgba(153, 203, 255, 0.35);
        padding: 10px 16px;
        border-radius: 9999px;
        font-size: 13px;
        line-height: 18px;
        font-weight: 600;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.38);
        backdrop-filter: blur(8px);
        box-sizing: border-box;
      }
      #x-suite-toast[data-type="success"],
      #x-suite-toast[data-toast-type="success"] {
        background: rgba(1, 105, 69, 0.94);
        border-color: rgba(74, 223, 157, 0.45);
        color: #e6fff5;
      }
      #x-suite-toast[data-type="error"],
      #x-suite-toast[data-toast-type="error"],
      #x-suite-toast.x-suite-toast-error {
        background: rgba(147, 0, 10, 0.92);
        border-color: rgba(255, 94, 88, 0.5);
        color: #ffdad6;
      }
      #x-suite-toast .x-suite-toast-icon {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }
      #x-suite-toast[data-type="info"] .x-suite-toast-icon {
        color: #fff;
      }
      #x-suite-toast[data-type="success"] .x-suite-toast-icon {
        color: #4adf9d;
      }
      #x-suite-toast[data-type="error"] .x-suite-toast-icon {
        color: #ffb3ad;
      }
      #x-suite-toast .x-suite-toast-msg {
        line-height: 1.35;
      }
      #x-suite-toast .x-suite-toast-action {
        margin-left: 2px;
        padding: 4px 12px;
        border: 0;
        border-radius: 9999px;
        background: #d8e4f3;
        color: #09141f;
        font-size: 12px;
        font-weight: 700;
        line-height: 16px;
        cursor: pointer;
        white-space: nowrap;
        flex-shrink: 0;
      }
      #x-suite-toast .x-suite-toast-action:hover {
        opacity: 0.9;
      }
    `);

    return rules.join('\n');
  }

  function applyStyles() {
    const parent = document.head || document.documentElement;
    if (!parent) return;

    let style = document.getElementById(STYLE_ID);
    if (!style) {
      style = document.createElement('style');
      style.id = STYLE_ID;
      parent.appendChild(style);
    }
    style.textContent = buildStylesheet(config);
  }

  const TOAST_ICONS = {
    info: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z"/></svg>',
    success: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1.2 14.2-4-4 1.4-1.4 2.6 2.6 5.6-5.6 1.4 1.4-7 7z"/></svg>',
    error: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/></svg>',
  };

  let activeToastTimer = null;

  function showToast(message, options = {}) {
    if (typeof document === 'undefined' || !document || !document.body) return;
    if (activeToastTimer !== null) {
      clearTimeout(activeToastTimer);
      activeToastTimer = null;
    }
    document.getElementById('x-suite-toast')?.remove();

    const opts = typeof options === 'string' ? { type: options } : (options || {});
    const type = opts.type === 'success' || opts.type === 'error' ? opts.type : 'info';
    const hasAction = Boolean(opts.actionLabel && typeof opts.onAction === 'function');
    const duration =
      Number.isFinite(opts.duration) && opts.duration > 0
        ? opts.duration
        : hasAction || type === 'error'
          ? 6000
          : 2500;

    const toast = document.createElement('div');
    toast.id = 'x-suite-toast';
    if (type === 'error') toast.className = 'x-suite-toast-error';
    toast.dataset.type = type;
    toast.setAttribute('data-toast-type', type);
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    toast.setAttribute('data-rx-ignore', '1');
    toast.setAttribute('data-screenshot-ignore', '1');

    const icon = document.createElement('span');
    icon.className = 'x-suite-toast-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = TOAST_ICONS[type];
    toast.appendChild(icon);

    const text = document.createElement('span');
    text.className = 'x-suite-toast-msg';
    text.textContent = String(message ?? '');
    toast.appendChild(text);

    if (hasAction) {
      const actionBtn = document.createElement('button');
      actionBtn.type = 'button';
      actionBtn.className = 'x-suite-toast-action';
      actionBtn.textContent = String(opts.actionLabel);
      actionBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (activeToastTimer !== null) {
          clearTimeout(activeToastTimer);
          activeToastTimer = null;
        }
        toast.remove();
        opts.onAction();
      });
      toast.appendChild(actionBtn);
    }

    document.body.appendChild(toast);
    if (duration > 0) {
      activeToastTimer = setTimeout(() => {
        activeToastTimer = null;
        toast.remove();
      }, duration);
    }
  }

  // ───────────────────────────────────────── Screenshot Module
  function waitForImages(root) {
    const promises = Array.from(root.querySelectorAll('img')).map((img) => {
      if (img.complete) return Promise.resolve();
      return new Promise((resolve) => {
        const done = () => resolve();
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', done, { once: true });
        setTimeout(done, 5000);
      });
    });
    return Promise.allSettled(promises);
  }

  function resolveScreenshotFilename(tweetContainer, buttonGroup, extension = 'jpg') {
    const ext = String(extension || 'jpg').replace(/^\.+/, '') || 'jpg';
    let handle = '';
    let tweetId = '';

    const statusRegex = /\/([^/]+)\/status\/(\d+)/;
    const tweetUrl = tweetContainer ? extractTweetUrl(tweetContainer, buttonGroup) : null;
    if (tweetUrl) {
      const match = statusRegex.exec(tweetUrl);
      if (match) {
        if (match[1] && match[1] !== 'i') handle = match[1];
        tweetId = match[2];
      }
    }

    if (tweetContainer && (!handle || !tweetId) && typeof tweetContainer.querySelectorAll === 'function') {
      for (const anchor of tweetContainer.querySelectorAll('a[href*="/status/"]')) {
        const match = statusRegex.exec(anchor.getAttribute('href') || '');
        if (!match) continue;
        if (!tweetId && match[2]) tweetId = match[2];
        if (!handle && match[1] && match[1] !== 'i') handle = match[1];
        if (handle && tweetId) break;
      }
    }

    if (!handle && tweetId && tweetContainer) {
      const footerMeta = extractTweetFooterMeta(tweetContainer);
      if (footerMeta && typeof footerMeta.handle === 'string' && footerMeta.handle.startsWith('@')) {
        handle = footerMeta.handle.slice(1);
      }
    }

    const safeHandle = String(handle || '')
      .replace(/^@/, '')
      .replace(/[^A-Za-z0-9_]/g, '');

    if (safeHandle && tweetId) {
      return `@${safeHandle}-${tweetId}.${ext}`;
    }
    return `tweet-${Date.now()}.${ext}`;
  }

  function downloadBlob(blob, filename = `tweet-${Date.now()}.jpg`) {
    if (!blob) throw new Error('Canvas blob generation failed');
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  let activePreviewModalClose = null;

  function openScreenshotPreviewModal({ canvas, blob, mimeType, filename, width, height }) {
    if (!document.body) return;
    if (typeof activePreviewModalClose === 'function') {
      activePreviewModalClose();
    }

    const previewUrl = URL.createObjectURL(blob);
    let closed = false;
    let copying = false;

    const overlay = document.createElement('div');
    overlay.id = 'x-suite-preview-overlay';
    overlay.setAttribute('data-rx-ignore', '1');
    overlay.setAttribute('data-screenshot-ignore', '1');
    overlay.setAttribute('data-x-custom-ui', '1');

    const dialog = document.createElement('div');
    dialog.id = 'x-suite-preview-dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'x-suite-preview-title');
    dialog.setAttribute('data-rx-ignore', '1');
    dialog.setAttribute('data-screenshot-ignore', '1');

    const header = document.createElement('div');
    header.className = 'x-suite-preview-header';

    const heading = document.createElement('div');
    heading.className = 'x-suite-preview-heading';

    const titleEl = document.createElement('h2');
    titleEl.id = 'x-suite-preview-title';
    titleEl.textContent = 'Tweet Screenshot Preview';
    heading.appendChild(titleEl);

    const metaEl = document.createElement('p');
    metaEl.className = 'x-suite-preview-meta';
    metaEl.textContent = width > 0 && height > 0 ? `${filename} · ${width} × ${height} px` : filename;
    heading.appendChild(metaEl);

    const closeIconBtn = document.createElement('button');
    closeIconBtn.type = 'button';
    closeIconBtn.className = 'x-suite-preview-close-icon';
    closeIconBtn.setAttribute('aria-label', 'Close modal');
    closeIconBtn.dataset.action = 'close';
    closeIconBtn.innerHTML =
      '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M18.3 5.71a1 1 0 0 0-1.41 0L12 10.59 7.11 5.7A1 1 0 1 0 5.7 7.11L10.59 12 5.7 16.89a1 1 0 1 0 1.41 1.41L12 13.41l4.89 4.89a1 1 0 0 0 1.41-1.41L13.41 12l4.89-4.89a1 1 0 0 0 0-1.4z"/></svg>';

    header.appendChild(heading);
    header.appendChild(closeIconBtn);

    const stage = document.createElement('div');
    stage.className = 'x-suite-preview-stage';

    const img = document.createElement('img');
    img.className = 'x-suite-preview-img';
    img.src = previewUrl;
    img.alt = filename;
    stage.appendChild(img);

    const actions = document.createElement('div');
    actions.className = 'x-suite-preview-actions';

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'x-suite-preview-btn ghost';
    closeBtn.dataset.action = 'close';
    closeBtn.textContent = 'Close';

    const downloadBtn = document.createElement('button');
    downloadBtn.type = 'button';
    downloadBtn.className = 'x-suite-preview-btn';
    downloadBtn.dataset.action = 'download';
    downloadBtn.textContent = 'Download';

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'x-suite-preview-btn primary';
    copyBtn.dataset.action = 'copy';
    copyBtn.textContent = 'Copy Image';

    actions.appendChild(closeBtn);
    actions.appendChild(downloadBtn);
    actions.appendChild(copyBtn);

    dialog.appendChild(header);
    dialog.appendChild(stage);
    dialog.appendChild(actions);
    overlay.appendChild(dialog);

    function closeModal() {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKeyDown, true);
      overlay.remove();
      URL.revokeObjectURL(previewUrl);
      if (activePreviewModalClose === closeModal) {
        activePreviewModalClose = null;
      }
    }

    function onKeyDown(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeModal();
      }
    }

    async function handleCopyImage() {
      if (copying) return;
      copying = true;
      copyBtn.disabled = true;
      try {
        if (
          typeof navigator === 'undefined' ||
          !navigator.clipboard ||
          typeof navigator.clipboard.write !== 'function' ||
          typeof ClipboardItem !== 'function'
        ) {
          throw new Error('Clipboard image write is not supported');
        }
        const pngBlob =
          mimeType === 'image/png' && blob
            ? blob
            : await new Promise((resolve) => canvas.toBlob(resolve, 'image/png', 1.0));
        if (!pngBlob) throw new Error('PNG encoding failed');
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
        showToast('Copied screenshot to clipboard', { type: 'success' });
      } catch (err) {
        console.error('[X Enhancement Suite] Clipboard copy failed:', err);
        showToast('Clipboard copy failed — use Download instead', { type: 'error' });
      } finally {
        copying = false;
        copyBtn.disabled = false;
      }
    }

    function handleDownload() {
      try {
        downloadBlob(blob, filename);
        showToast(`推文截图已保存：${filename}`, { type: 'success' });
      } catch (err) {
        console.error('[X Enhancement Suite] Screenshot download failed:', err);
        showToast('Download failed. Please try again.', { type: 'error' });
      }
    }

    dialog.addEventListener('click', (e) => {
      const btn = e.target instanceof Element ? e.target.closest('button[data-action]') : null;
      if (!btn) return;
      const action = btn.dataset.action;
      if (action === 'close') {
        closeModal();
      } else if (action === 'download') {
        handleDownload();
      } else if (action === 'copy') {
        handleCopyImage();
      }
    });

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeModal();
    });

    document.addEventListener('keydown', onKeyDown, true);
    activePreviewModalClose = closeModal;
    document.body.appendChild(overlay);
  }

  function parseCssColor(cssColor) {
    const str = String(cssColor || '').trim();
    if (!str || str.toLowerCase() === 'transparent') {
      return { r: 0, g: 0, b: 0, a: 0 };
    }
    const commaMatch = str.match(
      /^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)(?:\s*,\s*(\d+(?:\.\d+)?|\.\d+))?\s*\)$/i,
    );
    if (commaMatch) {
      return {
        r: Math.round(Number(commaMatch[1])),
        g: Math.round(Number(commaMatch[2])),
        b: Math.round(Number(commaMatch[3])),
        a: commaMatch[4] !== undefined ? Number(commaMatch[4]) : 1,
      };
    }
    const spaceMatch = str.match(
      /^rgba?\(\s*(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)(?:\s*\/\s*(\d+(?:\.\d+)?%?|\.\d+))?\s*\)$/i,
    );
    if (spaceMatch) {
      let alpha = 1;
      if (spaceMatch[4] !== undefined) {
        alpha = spaceMatch[4].endsWith('%')
          ? Number.parseFloat(spaceMatch[4]) / 100
          : Number(spaceMatch[4]);
      }
      return {
        r: Math.round(Number(spaceMatch[1])),
        g: Math.round(Number(spaceMatch[2])),
        b: Math.round(Number(spaceMatch[3])),
        a: alpha,
      };
    }
    if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(str)) {
      const hex = str.slice(1);
      if (hex.length === 3) {
        return {
          r: Number.parseInt(hex[0] + hex[0], 16),
          g: Number.parseInt(hex[1] + hex[1], 16),
          b: Number.parseInt(hex[2] + hex[2], 16),
          a: 1,
        };
      }
      return {
        r: Number.parseInt(hex.slice(0, 2), 16),
        g: Number.parseInt(hex.slice(2, 4), 16),
        b: Number.parseInt(hex.slice(4, 6), 16),
        a: 1,
      };
    }
    return null;
  }

  function isDarkColor(cssColor) {
    const parsed = parseCssColor(cssColor);
    if (!parsed || parsed.a < 0.1) return false;
    return 0.299 * parsed.r + 0.587 * parsed.g + 0.114 * parsed.b < 128;
  }

  function rgbToHsl(r, g, b) {
    const rn = r / 255;
    const gn = g / 255;
    const bn = b / 255;
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const l = (max + min) / 2;
    if (max === min) return { h: 0, s: 0, l };
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h = 0;
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    return { h: (h * 60 + 360) % 360, s, l };
  }

  function hslStr(h, s, l, a = 1) {
    const hh = ((Math.round(h) % 360) + 360) % 360;
    const ss = Math.round(Math.max(0, Math.min(100, s)));
    const ll = Math.round(Math.max(0, Math.min(100, l)));
    return a >= 1 ? `hsl(${hh}, ${ss}%, ${ll}%)` : `hsla(${hh}, ${ss}%, ${ll}%, ${Number(a.toFixed(3))})`;
  }

  function lerpHue(h1, h2) {
    let diff = ((h2 - h1 + 540) % 360) - 180;
    return (h1 + diff * 0.5 + 360) % 360;
  }

  function traceRoundedRect(ctx, x, y, w, h, r) {
    const radius = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    if (radius <= 0) {
      ctx.rect(x, y, w, h);
      return;
    }
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(x, y, w, h, radius);
      return;
    }
    if (typeof ctx.moveTo === 'function' && typeof ctx.arcTo === 'function') {
      ctx.moveTo(x + radius, y);
      ctx.arcTo(x + w, y, x + w, y + h, radius);
      ctx.arcTo(x + w, y + h, x, y + h, radius);
      ctx.arcTo(x, y + h, x, y, radius);
      ctx.arcTo(x, y, x + w, y, radius);
      if (typeof ctx.closePath === 'function') ctx.closePath();
      return;
    }
    ctx.rect(x, y, w, h);
  }

  let cachedGrainTile = null;
  function getGrainTile() {
    if (cachedGrainTile) return cachedGrainTile;
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
    const size = 96;
    const tile = document.createElement('canvas');
    tile.width = size;
    tile.height = size;
    const ctx = tile.getContext?.('2d');
    if (!ctx || typeof ctx.createImageData !== 'function' || typeof ctx.putImageData !== 'function') {
      return null;
    }
    const imgData = ctx.createImageData(size, size);
    const data = imgData.data;
    let seed = 0x51a7e9;
    for (let i = 0; i < data.length; i += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const noise = (seed >>> 24) & 255;
      const shade = noise > 127 ? 245 : 18;
      const alpha = Math.round((Math.abs(noise - 128) / 128) * 18);
      data[i] = shade;
      data[i + 1] = shade;
      data[i + 2] = shade;
      data[i + 3] = alpha;
    }
    ctx.putImageData(imgData, 0, 0);
    cachedGrainTile = tile;
    return tile;
  }

  function extractTweetFooterMeta(tweetContainer) {
    let handle = '';
    if (tweetContainer && typeof tweetContainer.querySelector === 'function') {
      const userNameSection = tweetContainer.querySelector('[data-testid="User-Name"]');
      if (userNameSection) {
        const text = userNameSection.textContent || '';
        const handleMatch = text.match(/@([A-Za-z0-9_]{1,30})/);
        if (handleMatch) handle = `@${handleMatch[1]}`;
      }
      if (!handle) {
        const hostDataHref = tweetContainer.closest?.('[data-href*="/status/"]')?.getAttribute('data-href') || '';
        const hostMatch = /\/([^/]+)\/status\/\d+/.exec(hostDataHref);
        if (hostMatch && hostMatch[1] && hostMatch[1] !== 'i') {
          handle = `@${hostMatch[1]}`;
        }
      }
      if (!handle) {
        for (const anchor of tweetContainer.querySelectorAll('a[href*="/status/"]')) {
          const match = /\/([^/]+)\/status\/\d+/.exec(anchor.getAttribute('href') || '');
          if (match && match[1] && match[1] !== 'i') {
            handle = `@${match[1]}`;
            break;
          }
        }
      }
    }
    if (!handle) handle = 'x.com';

    let dateStr = '';
    if (tweetContainer && typeof tweetContainer.querySelectorAll === 'function') {
      const timeEls = tweetContainer.querySelectorAll('time[datetime]');
      for (const timeEl of timeEls) {
        if (timeEl.closest?.('div[role="link"]')) continue;
        const dt = new Date(timeEl.getAttribute('datetime') || '');
        if (!Number.isNaN(dt.getTime())) {
          dateStr = `${dt.getFullYear()}.${String(dt.getMonth() + 1).padStart(2, '0')}.${String(dt.getDate()).padStart(2, '0')}`;
          break;
        }
      }
      if (!dateStr && timeEls.length > 0) {
        const dt = new Date(timeEls[0].getAttribute('datetime') || '');
        if (!Number.isNaN(dt.getTime())) {
          dateStr = `${dt.getFullYear()}.${String(dt.getMonth() + 1).padStart(2, '0')}.${String(dt.getDate()).padStart(2, '0')}`;
        }
      }
    }
    if (!dateStr) {
      const now = new Date();
      dateStr = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`;
    }
    return { handle, date: dateStr };
  }

  function extractAdaptivePalette(rawCanvas, cardBg, dark) {
    try {
      if (typeof document === 'undefined' || !rawCanvas || !rawCanvas.width || !rawCanvas.height) {
        return null;
      }
      const sampleSize = 32;
      const sampleCanvas = document.createElement('canvas');
      sampleCanvas.width = sampleSize;
      sampleCanvas.height = sampleSize;
      const sctx = sampleCanvas.getContext?.('2d');
      if (!sctx || typeof sctx.drawImage !== 'function' || typeof sctx.getImageData !== 'function') {
        return null;
      }
      sctx.drawImage(rawCanvas, 0, 0, sampleSize, sampleSize);
      const imageData = sctx.getImageData(0, 0, sampleSize, sampleSize);
      const data = imageData?.data;
      if (!data || !data.length) return null;

      const bg = parseCssColor(cardBg) || (dark ? { r: 0, g: 0, b: 0 } : { r: 255, g: 255, b: 255 });
      const buckets = Array.from({ length: 12 }, () => ({ weight: 0, cosSum: 0, sinSum: 0 }));
      let colorfulCount = 0;

      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 128) continue;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        if (Math.abs(r - bg.r) + Math.abs(g - bg.g) + Math.abs(b - bg.b) < 42) continue;

        const { h, s, l } = rgbToHsl(r, g, b);
        if (l > 0.92 || l < 0.08 || s < 0.18) continue;

        const weight = s * (1 - Math.abs(l - 0.52));
        if (weight <= 0) continue;

        const idx = Math.floor(h / 30) % 12;
        const rad = (h * Math.PI) / 180;
        buckets[idx].weight += weight;
        buckets[idx].cosSum += Math.cos(rad) * weight;
        buckets[idx].sinSum += Math.sin(rad) * weight;
        colorfulCount += 1;
      }

      if (colorfulCount < 12) return null;

      const bucketHue = (idx, bucket) => {
        if (!bucket.cosSum && !bucket.sinSum) return idx * 30 + 15;
        return ((Math.atan2(bucket.sinSum, bucket.cosSum) * 180) / Math.PI + 360) % 360;
      };

      let bestIdx = 0;
      for (let i = 1; i < 12; i += 1) {
        if (buckets[i].weight > buckets[bestIdx].weight) bestIdx = i;
      }
      if (buckets[bestIdx].weight <= 0) return null;

      const h1 = bucketHue(bestIdx, buckets[bestIdx]);
      let secondIdx = -1;
      let secondHue = (h1 + 32) % 360;
      for (let i = 0; i < 12; i += 1) {
        if (buckets[i].weight <= 0) continue;
        const candidateHue = bucketHue(i, buckets[i]);
        const diff = Math.abs((((candidateHue - h1 + 540) % 360) - 180));
        if (diff >= 25 && (secondIdx === -1 || buckets[i].weight > buckets[secondIdx].weight)) {
          secondIdx = i;
          secondHue = candidateHue;
        }
      }
      const h2 = secondHue;
      const hMid = lerpHue(h1, h2);

      if (dark) {
        const gradientStops = [
          [0, hslStr(h1, 68, 9)],
          [0.52, hslStr(hMid, 62, 13)],
          [1, hslStr(h2, 66, 8)],
        ];
        return {
          outerFallback: gradientStops[0][1],
          gradientStops,
          orbs: [
            { x: 0.14, y: 0.16, r: 0.74, color: hslStr(h1, 88, 56, 0.56) },
            { x: 0.86, y: 0.2, r: 0.68, color: hslStr(h2, 86, 54, 0.52) },
            { x: 0.78, y: 0.88, r: 0.7, color: hslStr((h1 + 18) % 360, 82, 48, 0.42) },
            { x: 0.22, y: 0.86, r: 0.62, color: hslStr((h2 + 340) % 360, 78, 52, 0.34) },
          ],
          underglowColor: hslStr(h1, 85, 55, 0.30),
          bezelTint: hslStr(h1, 70, 78, 0.16),
        };
      }

      const gradientStops = [
        [0, hslStr(h1, 74, 28)],
        [0.52, hslStr(hMid, 72, 36)],
        [1, hslStr(h2, 70, 26)],
      ];
      return {
        outerFallback: gradientStops[0][1],
        gradientStops,
        orbs: [
          { x: 0.14, y: 0.16, r: 0.74, color: hslStr(h1, 92, 62, 0.68) },
          { x: 0.86, y: 0.2, r: 0.68, color: hslStr(h2, 88, 60, 0.62) },
          { x: 0.8, y: 0.86, r: 0.7, color: hslStr((h1 + 20) % 360, 85, 64, 0.5) },
          { x: 0.2, y: 0.84, r: 0.64, color: hslStr(h2, 90, 86, 0.36) },
        ],
        underglowColor: hslStr(h1, 80, 48, 0.24),
        bezelTint: hslStr(h1, 75, 92, 0.22),
      };
    } catch (_) {
      return null;
    }
  }

  function detectOpaqueBackground(tweetContainer) {
    for (let node = tweetContainer; node; node = node.parentElement) {
      const parsed = parseCssColor(getComputedStyle(node).backgroundColor);
      if (parsed && parsed.a >= 0.9) {
        return `rgb(${parsed.r}, ${parsed.g}, ${parsed.b})`;
      }
    }
    const textEl = tweetContainer.querySelector('[data-testid="tweetText"]') || tweetContainer;
    const textParsed = parseCssColor(getComputedStyle(textEl).color);
    if (textParsed && 0.299 * textParsed.r + 0.587 * textParsed.g + 0.114 * textParsed.b > 150) {
      return 'rgb(0, 0, 0)';
    }
    return 'rgb(255, 255, 255)';
  }

  function withZeroAlpha(color) {
    if (!color) return 'rgba(0, 0, 0, 0)';
    const hslaMatch = String(color).match(/^hsla\(\s*([^,]+),\s*([^,]+),\s*([^,]+),\s*[^)]+\)$/i);
    if (hslaMatch) return `hsla(${hslaMatch[1]}, ${hslaMatch[2]}, ${hslaMatch[3]}, 0)`;
    const rgbaMatch = String(color).match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    if (rgbaMatch) return `rgba(${rgbaMatch[1]}, ${rgbaMatch[2]}, ${rgbaMatch[3]}, 0)`;
    return 'rgba(0, 0, 0, 0)';
  }

  function getBackdropStyle(preset, dark, cardBg, adaptivePalette = null, innerW = 600) {
    const showcasePad = Math.round(Math.min(72, Math.max(46, innerW * 0.088)));
    const minimalPad = Math.round(Math.min(56, Math.max(36, innerW * 0.068)));

    switch (preset) {
      case 'none':
        return {
          preset: 'none',
          frameStyle: 'none',
          outerFallback: cardBg,
          gradientStops: null,
          orbs: null,
          bezelWidth: 0,
          cardBorderColor: null,
          outerPad: 20,
          cardPadX: 0,
          cardPadY: 0,
          cardRadius: 0,
          grainAlpha: 0,
          footerColor: null,
        };
      case 'minimal':
        return dark
          ? {
              preset: 'minimal',
              frameStyle: 'minimal',
              outerFallback: '#12151b',
              gradientStops: [
                [0, '#12151b'],
                [1, '#191e26'],
              ],
              orbs: null,
              vignette: true,
              bezelWidth: 0,
              cardBorderColor: 'rgba(255, 255, 255, 0.13)',
              outerPad: minimalPad,
              cardPadX: 20,
              cardPadY: 16,
              cardRadius: 18,
              grainAlpha: 0.14,
              footerColor: 'rgba(148, 163, 184, 0.82)',
            }
          : {
              preset: 'minimal',
              frameStyle: 'minimal',
              outerFallback: '#edf1f5',
              gradientStops: [
                [0, '#edf1f5'],
                [1, '#e2e8f0'],
              ],
              orbs: null,
              vignette: true,
              bezelWidth: 0,
              cardBorderColor: 'rgba(15, 23, 42, 0.1)',
              outerPad: minimalPad,
              cardPadX: 20,
              cardPadY: 16,
              cardRadius: 18,
              grainAlpha: 0.12,
              footerColor: 'rgba(71, 85, 105, 0.85)',
            };
      case 'editorial':
        return dark
          ? {
              preset: 'editorial',
              frameStyle: 'editorial',
              outerFallback: '#0c0f14',
              gradientStops: [
                [0, '#0c0f14'],
                [1, '#131820'],
              ],
              orbs: [
                { x: 0.5, y: 0.08, r: 0.72, color: 'rgba(148, 163, 184, 0.10)' },
              ],
              dotGrid: true,
              dotColor: 'rgba(255, 255, 255, 0.08)',
              ruleColor: 'rgba(255, 255, 255, 0.11)',
              bezelWidth: 0,
              cardBorderColor: 'rgba(255, 255, 255, 0.16)',
              outerPad: showcasePad,
              cardPadX: 22,
              cardPadY: 18,
              cardRadius: 12,
              grainAlpha: 0.18,
              footerColor: 'rgba(203, 213, 225, 0.78)',
            }
          : {
              preset: 'editorial',
              frameStyle: 'editorial',
              outerFallback: '#e8edf3',
              gradientStops: [
                [0, '#e8edf3'],
                [1, '#dde4ed'],
              ],
              orbs: [
                { x: 0.5, y: 0.1, r: 0.75, color: 'rgba(255, 255, 255, 0.48)' },
              ],
              dotGrid: true,
              dotColor: 'rgba(15, 23, 42, 0.075)',
              ruleColor: 'rgba(15, 23, 42, 0.10)',
              bezelWidth: 0,
              cardBorderColor: 'rgba(15, 23, 42, 0.12)',
              outerPad: showcasePad,
              cardPadX: 22,
              cardPadY: 18,
              cardRadius: 12,
              grainAlpha: 0.16,
              footerColor: 'rgba(51, 65, 85, 0.84)',
            };
      case 'obsidian':
        return dark
          ? {
              preset: 'obsidian',
              frameStyle: 'luxe-rim',
              outerFallback: '#07080a',
              gradientStops: [
                [0, '#07080a'],
                [0.52, '#111318'],
                [1, '#090a0d'],
              ],
              orbs: [
                { x: 0.18, y: 0.16, r: 0.74, color: 'rgba(245, 208, 128, 0.24)' },
                { x: 0.84, y: 0.82, r: 0.68, color: 'rgba(217, 169, 86, 0.18)' },
                { x: 0.5, y: 0.06, r: 0.58, color: 'rgba(255, 255, 255, 0.08)' },
              ],
              beam: true,
              underglowColor: 'rgba(234, 179, 8, 0.18)',
              bezelWidth: 0,
              cardBorderColor: 'rgba(245, 208, 128, 0.45)',
              outerPad: showcasePad,
              cardPadX: 22,
              cardPadY: 18,
              cardRadius: 18,
              grainAlpha: 0.42,
              footerColor: 'rgba(245, 224, 173, 0.84)',
            }
          : {
              preset: 'obsidian',
              frameStyle: 'luxe-rim',
              outerFallback: '#0c0e12',
              gradientStops: [
                [0, '#0c0e12'],
                [0.52, '#171a21'],
                [1, '#0d0f14'],
              ],
              orbs: [
                { x: 0.16, y: 0.16, r: 0.76, color: 'rgba(245, 208, 128, 0.30)' },
                { x: 0.86, y: 0.84, r: 0.7, color: 'rgba(217, 169, 86, 0.22)' },
                { x: 0.5, y: 0.08, r: 0.6, color: 'rgba(255, 255, 255, 0.11)' },
              ],
              beam: true,
              underglowColor: 'rgba(234, 179, 8, 0.20)',
              bezelWidth: 0,
              cardBorderColor: 'rgba(245, 208, 128, 0.55)',
              outerPad: showcasePad,
              cardPadX: 22,
              cardPadY: 18,
              cardRadius: 18,
              grainAlpha: 0.42,
              footerColor: 'rgba(245, 224, 173, 0.88)',
            };
      case 'emerald':
        return dark
          ? {
              preset: 'emerald',
              frameStyle: 'glass-bezel',
              outerFallback: '#031716',
              gradientStops: [
                [0, '#031716'],
                [0.54, '#062c2b'],
                [1, '#071e26'],
              ],
              orbs: [
                { x: 0.14, y: 0.16, r: 0.74, color: 'rgba(16, 185, 129, 0.54)' },
                { x: 0.86, y: 0.22, r: 0.68, color: 'rgba(45, 212, 191, 0.48)' },
                { x: 0.78, y: 0.86, r: 0.68, color: 'rgba(6, 182, 212, 0.34)' },
                { x: 0.22, y: 0.84, r: 0.62, color: 'rgba(253, 230, 138, 0.24)' },
              ],
              underglowColor: 'rgba(16, 185, 129, 0.28)',
              bezelTint: 'rgba(167, 243, 208, 0.16)',
              bezelSpecular: 'rgba(209, 250, 229, 0.54)',
              bezelWidth: 9,
              sheen: true,
              cardBorderColor: 'rgba(255, 255, 255, 0.16)',
              outerPad: showcasePad,
              cardPadX: 22,
              cardPadY: 18,
              cardRadius: 18,
              grainAlpha: 0.34,
              footerColor: 'rgba(236, 253, 245, 0.88)',
            }
          : {
              preset: 'emerald',
              frameStyle: 'glass-bezel',
              outerFallback: '#064e3b',
              gradientStops: [
                [0, '#064e3b'],
                [0.52, '#0f766e'],
                [1, '#115e59'],
              ],
              orbs: [
                { x: 0.14, y: 0.16, r: 0.74, color: 'rgba(52, 211, 153, 0.68)' },
                { x: 0.86, y: 0.22, r: 0.68, color: 'rgba(94, 234, 212, 0.58)' },
                { x: 0.8, y: 0.86, r: 0.68, color: 'rgba(167, 243, 208, 0.42)' },
                { x: 0.2, y: 0.84, r: 0.64, color: 'rgba(254, 240, 138, 0.32)' },
              ],
              underglowColor: 'rgba(13, 148, 136, 0.24)',
              bezelTint: 'rgba(236, 253, 245, 0.28)',
              bezelSpecular: 'rgba(255, 255, 255, 0.65)',
              bezelWidth: 9,
              sheen: true,
              cardBorderColor: 'rgba(15, 23, 42, 0.08)',
              outerPad: showcasePad,
              cardPadX: 22,
              cardPadY: 18,
              cardRadius: 18,
              grainAlpha: 0.32,
              footerColor: 'rgba(236, 253, 245, 0.90)',
            };
      case 'sunset':
        return dark
          ? {
              preset: 'sunset',
              frameStyle: 'glass-bezel',
              outerFallback: '#16081d',
              gradientStops: [
                [0, '#16081d'],
                [0.54, '#2c0d2e'],
                [1, '#1d0c18'],
              ],
              orbs: [
                { x: 0.14, y: 0.16, r: 0.74, color: 'rgba(251, 146, 60, 0.58)' },
                { x: 0.86, y: 0.22, r: 0.68, color: 'rgba(244, 63, 94, 0.54)' },
                { x: 0.8, y: 0.86, r: 0.7, color: 'rgba(217, 70, 239, 0.38)' },
                { x: 0.2, y: 0.84, r: 0.62, color: 'rgba(250, 204, 21, 0.30)' },
              ],
              underglowColor: 'rgba(244, 63, 94, 0.28)',
              bezelTint: 'rgba(254, 215, 170, 0.16)',
              bezelSpecular: 'rgba(255, 237, 213, 0.56)',
              bezelWidth: 9,
              sheen: true,
              cardBorderColor: 'rgba(255, 255, 255, 0.16)',
              outerPad: showcasePad,
              cardPadX: 22,
              cardPadY: 18,
              cardRadius: 18,
              grainAlpha: 0.34,
              footerColor: 'rgba(255, 247, 237, 0.88)',
            }
          : {
              preset: 'sunset',
              frameStyle: 'glass-bezel',
              outerFallback: '#7c2d12',
              gradientStops: [
                [0, '#7c2d12'],
                [0.52, '#be185d'],
                [1, '#4c1d95'],
              ],
              orbs: [
                { x: 0.14, y: 0.16, r: 0.74, color: 'rgba(251, 113, 133, 0.72)' },
                { x: 0.86, y: 0.2, r: 0.68, color: 'rgba(253, 186, 116, 0.68)' },
                { x: 0.78, y: 0.88, r: 0.7, color: 'rgba(232, 121, 249, 0.46)' },
                { x: 0.2, y: 0.84, r: 0.64, color: 'rgba(254, 243, 199, 0.38)' },
              ],
              underglowColor: 'rgba(190, 24, 93, 0.24)',
              bezelTint: 'rgba(255, 241, 242, 0.28)',
              bezelSpecular: 'rgba(255, 255, 255, 0.66)',
              bezelWidth: 9,
              sheen: true,
              cardBorderColor: 'rgba(15, 23, 42, 0.08)',
              outerPad: showcasePad,
              cardPadX: 22,
              cardPadY: 18,
              cardRadius: 18,
              grainAlpha: 0.32,
              footerColor: 'rgba(255, 247, 237, 0.90)',
            };
      case 'adaptive': {
        const fallback = dark
          ? {
              outerFallback: '#090e1d',
              gradientStops: [
                [0, '#090e1d'],
                [0.52, '#141c36'],
                [1, '#0c1629'],
              ],
              orbs: [
                { x: 0.14, y: 0.16, r: 0.74, color: 'rgba(129, 140, 248, 0.48)' },
                { x: 0.86, y: 0.22, r: 0.68, color: 'rgba(56, 189, 248, 0.42)' },
                { x: 0.78, y: 0.88, r: 0.68, color: 'rgba(192, 132, 252, 0.34)' },
                { x: 0.22, y: 0.84, r: 0.6, color: 'rgba(226, 232, 240, 0.22)' },
              ],
              underglowColor: 'rgba(99, 102, 241, 0.26)',
              bezelTint: 'rgba(224, 231, 255, 0.16)',
            }
          : {
              outerFallback: '#1e1b4b',
              gradientStops: [
                [0, '#1e1b4b'],
                [0.52, '#312e81'],
                [1, '#0f172a'],
              ],
              orbs: [
                { x: 0.14, y: 0.16, r: 0.74, color: 'rgba(129, 140, 248, 0.62)' },
                { x: 0.86, y: 0.22, r: 0.68, color: 'rgba(56, 189, 248, 0.56)' },
                { x: 0.78, y: 0.88, r: 0.68, color: 'rgba(196, 181, 253, 0.44)' },
                { x: 0.22, y: 0.84, r: 0.62, color: 'rgba(224, 242, 254, 0.32)' },
              ],
              underglowColor: 'rgba(67, 56, 202, 0.24)',
              bezelTint: 'rgba(238, 242, 255, 0.28)',
            };
        const pal = adaptivePalette || fallback;
        return {
          preset: 'adaptive',
          frameStyle: 'glass-bezel',
          outerFallback: pal.outerFallback,
          gradientStops: pal.gradientStops,
          orbs: pal.orbs,
          underglowColor: pal.underglowColor,
          bezelTint: pal.bezelTint,
          bezelSpecular: dark ? 'rgba(255, 255, 255, 0.52)' : 'rgba(255, 255, 255, 0.65)',
          bezelWidth: 9,
          sheen: true,
          cardBorderColor: dark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(15, 23, 42, 0.08)',
          outerPad: showcasePad,
          cardPadX: 22,
          cardPadY: 18,
          cardRadius: 18,
          grainAlpha: 0.34,
          footerColor: 'rgba(241, 245, 249, 0.88)',
        };
      }
      case 'x-gradient':
      default:
        return dark
          ? {
              preset: 'x-gradient',
              frameStyle: 'glass-bezel',
              outerFallback: '#050a18',
              gradientStops: [
                [0, '#050a18'],
                [0.52, '#091836'],
                [1, '#041c2c'],
              ],
              orbs: [
                { x: 0.14, y: 0.16, r: 0.74, color: 'rgba(0, 214, 255, 0.56)' },
                { x: 0.86, y: 0.2, r: 0.68, color: 'rgba(59, 130, 246, 0.62)' },
                { x: 0.78, y: 0.88, r: 0.7, color: 'rgba(20, 184, 166, 0.42)' },
                { x: 0.22, y: 0.86, r: 0.62, color: 'rgba(99, 102, 241, 0.34)' },
              ],
              underglowColor: 'rgba(14, 165, 233, 0.30)',
              bezelTint: 'rgba(186, 230, 253, 0.16)',
              bezelSpecular: 'rgba(224, 242, 254, 0.54)',
              bezelWidth: 9,
              sheen: true,
              cardBorderColor: 'rgba(255, 255, 255, 0.16)',
              outerPad: showcasePad,
              cardPadX: 22,
              cardPadY: 18,
              cardRadius: 18,
              grainAlpha: 0.34,
              footerColor: 'rgba(241, 245, 249, 0.86)',
            }
          : {
              preset: 'x-gradient',
              frameStyle: 'glass-bezel',
              outerFallback: '#0c4a6e',
              gradientStops: [
                [0, '#0c4a6e'],
                [0.52, '#1d4ed8'],
                [1, '#312e81'],
              ],
              orbs: [
                { x: 0.14, y: 0.16, r: 0.74, color: 'rgba(56, 189, 248, 0.72)' },
                { x: 0.86, y: 0.2, r: 0.68, color: 'rgba(96, 165, 250, 0.65)' },
                { x: 0.78, y: 0.88, r: 0.7, color: 'rgba(129, 140, 248, 0.55)' },
                { x: 0.2, y: 0.84, r: 0.64, color: 'rgba(224, 242, 254, 0.42)' },
              ],
              underglowColor: 'rgba(37, 99, 235, 0.24)',
              bezelTint: 'rgba(224, 242, 254, 0.28)',
              bezelSpecular: 'rgba(255, 255, 255, 0.68)',
              bezelWidth: 9,
              sheen: true,
              cardBorderColor: 'rgba(15, 23, 42, 0.08)',
              outerPad: showcasePad,
              cardPadX: 22,
              cardPadY: 18,
              cardRadius: 18,
              grainAlpha: 0.32,
              footerColor: 'rgba(241, 245, 249, 0.90)',
            };
    }
  }

  function resolveHtml2Canvas() {
    if (typeof html2canvas === 'function') return html2canvas;
    if (typeof window !== 'undefined' && typeof window.html2canvas === 'function') {
      return window.html2canvas;
    }
    return null;
  }

  const dataUrlCache = new Map();

  function fetchAsDataUrl(url) {
    if (!url || url.startsWith('data:') || url.startsWith('blob:')) return Promise.resolve(url);
    if (dataUrlCache.has(url)) return dataUrlCache.get(url);
    if (typeof GM_xmlhttpRequest !== 'function') return Promise.resolve(null);

    const promise = new Promise((resolve) => {
      GM_xmlhttpRequest({
        method: 'GET',
        url,
        responseType: 'blob',
        timeout: 10000,
        onload(res) {
          if (res.status < 200 || res.status >= 300 || !res.response) {
            resolve(null);
            return;
          }
          const reader = new FileReader();
          reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(res.response);
        },
        onerror: () => resolve(null),
        ontimeout: () => resolve(null),
      });
    });

    dataUrlCache.set(url, promise);
    return promise;
  }

  const COMPUTED_STYLE_PROPS = [
    'display', 'position', 'top', 'right', 'bottom', 'left', 'z-index', 'box-sizing',
    'width', 'min-width', 'max-width', 'height', 'min-height', 'max-height',
    'flex', 'flex-direction', 'flex-wrap', 'flex-grow', 'flex-shrink', 'flex-basis',
    'align-items', 'align-self', 'justify-content', 'gap', 'row-gap', 'column-gap',
    'grid-template-columns', 'grid-template-rows',
    'margin', 'padding', 'border', 'border-radius',
    'background-color', 'background-image', 'background-position', 'background-size', 'background-repeat',
    'color', 'opacity', 'overflow', 'overflow-x', 'overflow-y',
    'font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing',
    'text-align', 'text-decoration', 'white-space', 'word-break', 'overflow-wrap', 'vertical-align',
    'object-fit', 'object-position', 'transform', 'box-shadow',
    'fill', 'stroke', 'stroke-width', 'visibility',
  ];

  function inlineComputedStyles(sourceEl, clonedEl) {
    if (!(sourceEl instanceof Element) || !(clonedEl instanceof Element)) return;
    const cs = getComputedStyle(sourceEl);
    for (const prop of COMPUTED_STYLE_PROPS) {
      const val = cs.getPropertyValue(prop);
      if (val) clonedEl.style.setProperty(prop, val);
    }
    const len = Math.min(sourceEl.children.length, clonedEl.children.length);
    for (let i = 0; i < len; i += 1) {
      inlineComputedStyles(sourceEl.children[i], clonedEl.children[i]);
    }
  }

  function resolveScreenshotScale() {
    const preferred = Number(config.screenshotScale) === 3 ? 3 : 2;
    return Math.min(3, Math.max(preferred, window.devicePixelRatio || 2));
  }

  function upgradeScreenshotAssetUrl(rawUrl, imgEl = null) {
    const linked = imgEl?.closest?.('a[data-x-orig-image-url]')?.getAttribute('data-x-orig-image-url');
    if (linked) return linked;
    if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) return rawUrl;

    try {
      const u = new URL(rawUrl, location.href);
      if (u.hostname === 'pbs.twimg.com') {
        if (u.pathname.startsWith('/media/')) {
          if (u.searchParams.has('name') || u.searchParams.has('format')) {
            u.searchParams.set('name', '4096x4096');
            return u.href;
          }
          return u.href.replace(/:(?:small|medium|large|orig)$/i, ':orig');
        }
        if (u.pathname.startsWith('/profile_images/')) {
          const nextPath = u.pathname.replace(/_(?:normal|mini|bigger|200x200)(\.[a-z0-9]+)$/i, '_400x400$1');
          if (nextPath !== u.pathname) {
            u.pathname = nextPath;
            return u.href;
          }
        }
      }
      return u.href;
    } catch (_) {
      return rawUrl;
    }
  }

  async function fetchBestDataUrl(rawUrl, imgEl = null) {
    const upgraded = upgradeScreenshotAssetUrl(rawUrl, imgEl);
    if (upgraded && upgraded !== rawUrl) {
      const upgradedData = await fetchAsDataUrl(upgraded);
      if (upgradedData) return upgradedData;
    }
    return fetchAsDataUrl(rawUrl);
  }

  async function inlineExternalAssets(root) {
    const tasks = [];

    for (const img of root.querySelectorAll('img')) {
      img.removeAttribute('srcset');
      const rawSrc = img.getAttribute('src') || img.src || '';
      if (!/^https?:\/\//i.test(rawSrc)) continue;
      tasks.push(
        fetchBestDataUrl(rawSrc, img).then((dataUrl) => {
          if (dataUrl) img.setAttribute('src', dataUrl);
          else img.removeAttribute('src');
        }),
      );
    }

    for (const el of root.querySelectorAll('*')) {
      const bg = el.style?.backgroundImage;
      if (!bg || !bg.includes('http')) continue;
      const matches = [...bg.matchAll(/url\((['"]?)(https?:\/\/[^)'"]+)\1\)/gi)];
      if (!matches.length) continue;
      tasks.push(
        Promise.all(matches.map((m) => fetchBestDataUrl(m[2]))).then((urls) => {
          let nextBg = bg;
          matches.forEach((m, idx) => {
            nextBg = nextBg.replace(m[0], urls[idx] ? `url("${urls[idx]}")` : 'none');
          });
          el.style.backgroundImage = nextBg;
        }),
      );
    }

    await Promise.all(tasks);
  }

  function findOuterPhotoContainers(root) {
    const ownerArticle = root.matches?.('article') ? root : root.closest?.('article');
    const isOuter = (el) => {
      if (ownerArticle && el.closest('article') && el.closest('article') !== ownerArticle) return false;
      const quoteCard = el.closest('div[role="link"]');
      return !quoteCard || !root.contains(quoteCard);
    };
    const classic = Array.from(root.querySelectorAll('[data-testid="tweetPhoto"]')).filter(isOuter);
    if (classic.length) return classic;
    // X new x-web frontend omits data-testid="tweetPhoto"
    return Array.from(
      root.querySelectorAll('[data-engagement-action="media"][href*="/photo/"], a[href*="/status/"][href*="/photo/"]'),
    ).filter((el) => Boolean(el.querySelector('img')) && isOuter(el));
  }

  function computeScreenshotLayoutPlan(tweetContainer) {
    const liveRect = tweetContainer.getBoundingClientRect();
    const liveW = Math.max(1, Math.round(liveRect.width || tweetContainer.offsetWidth || 600));
    const liveH = Math.max(80, Math.round(liveRect.height || tweetContainer.offsetHeight || 400));

    const ownerArticle = tweetContainer.matches?.('article') ? tweetContainer : tweetContainer.closest?.('article');
    const isOuterMedia = (el) => {
      if (ownerArticle && el.closest('article') && el.closest('article') !== ownerArticle) return false;
      const quoteCard = el.closest('div[role="link"]');
      return !quoteCard || !tweetContainer.contains(quoteCard);
    };

    const photos = findOuterPhotoContainers(tweetContainer);
    const videos = Array.from(tweetContainer.querySelectorAll('[data-testid="videoPlayer"]')).filter(isOuterMedia);
    const cards = Array.from(tweetContainer.querySelectorAll('[data-testid="card.wrapper"]')).filter(isOuterMedia);

    // Case 1: Single narrow/portrait photo leaving blank space on the right
    if (photos.length === 1 && videos.length === 0 && cards.length === 0) {
      const photo = photos[0];
      const mediaRect = photo.getBoundingClientRect();
      const mediaW = Math.round(mediaRect.width || photo.offsetWidth || 0);
      const mediaH = Math.round(mediaRect.height || photo.offsetHeight || 0);
      const mediaLeftOffset = mediaRect.width > 0 ? Math.max(12, Math.round(mediaRect.left - liveRect.left)) : 16;
      const availableContentW = Math.max(1, liveW - mediaLeftOffset - 16);

      if (mediaW > 40 && mediaW < availableContentW * 0.88) {
        const isTimeline = mediaLeftOffset >= 48;
        const tweetTextLen = (
          tweetContainer.querySelector('[data-testid="tweetText"], [dir="auto"][lang], div[lang]')?.textContent || ''
        ).trim().length;
        let minCardW = isTimeline ? 480 : 440;
        if (tweetTextLen > 140) minCardW = Math.min(liveW, 540);

        const targetWidth = Math.min(
          liveW,
          Math.max(minCardW, Math.min(mediaW + mediaLeftOffset + 16, 580)),
        );
        const innerAvailableW = Math.max(240, targetWidth - mediaLeftOffset - 16);

        const img = photo.querySelector('img');
        const natW = img?.naturalWidth || 0;
        const natH = img?.naturalHeight || 0;
        const aspect = natW > 0 && natH > 0 ? natW / natH : mediaW / Math.max(1, mediaH);

        const maxExpandedH = Math.min(720, Math.round(innerAvailableW * 1.65));
        let desiredW = innerAvailableW;
        let desiredH = Math.round(desiredW / Math.max(0.1, aspect));
        if (desiredH > maxExpandedH) {
          desiredH = maxExpandedH;
          desiredW = Math.max(160, Math.round(desiredH * aspect));
        }

        return {
          liveW,
          liveH,
          targetWidth,
          reflowNeeded: true,
          singlePhotoPlan: {
            desiredW,
            desiredH,
            center: desiredW < innerAvailableW - 4,
          },
        };
      }
    }

    // Case 2: Single narrow portrait video leaving blank space on the right
    if (videos.length === 1 && photos.length === 0 && cards.length === 0) {
      const video = videos[0];
      const mediaRect = video.getBoundingClientRect();
      const mediaW = Math.round(mediaRect.width || video.offsetWidth || 0);
      const mediaLeftOffset = mediaRect.width > 0 ? Math.max(12, Math.round(mediaRect.left - liveRect.left)) : 16;
      const availableContentW = Math.max(1, liveW - mediaLeftOffset - 16);

      if (mediaW > 40 && mediaW < availableContentW * 0.85) {
        const isTimeline = mediaLeftOffset >= 48;
        const minCardW = isTimeline ? 480 : 440;
        const targetWidth = Math.min(
          liveW,
          Math.max(minCardW, Math.min(mediaW + mediaLeftOffset + 16, 580)),
        );
        return {
          liveW,
          liveH,
          targetWidth,
          reflowNeeded: targetWidth < liveW,
          singlePhotoPlan: null,
        };
      }
    }

    // Case 3: Text-only tweet in widened primary column
    if (photos.length === 0 && videos.length === 0 && cards.length === 0 && liveW > 620) {
      return {
        liveW,
        liveH,
        targetWidth: 600,
        reflowNeeded: true,
        singlePhotoPlan: null,
      };
    }

    return {
      liveW,
      liveH,
      targetWidth: liveW,
      reflowNeeded: false,
      singlePhotoPlan: null,
    };
  }

  function applyBalancedMediaLayout(cloneRoot, singlePhotoPlan) {
    if (!singlePhotoPlan) return;
    const photoEl = findOuterPhotoContainers(cloneRoot)[0];
    if (!photoEl) return;

    const chain = [photoEl];
    let cur = photoEl.parentElement;
    while (cur && cur !== cloneRoot) {
      if (cur.querySelector('[data-testid="tweetText"], [data-testid="User-Name"], [role="group"], time')) {
        break;
      }
      chain.push(cur);
      cur = cur.parentElement;
    }

    if (chain.length >= 2) {
      const outer = chain[chain.length - 1];
      outer.style.setProperty('width', '100%', 'important');
      outer.style.setProperty('max-width', '100%', 'important');
      outer.style.setProperty('max-height', 'none', 'important');
      outer.style.setProperty('display', 'flex', 'important');
      outer.style.setProperty('justify-content', 'center', 'important');
    }

    for (let i = 1; i < chain.length - 1; i += 1) {
      const node = chain[i];
      node.style.setProperty('width', `${singlePhotoPlan.desiredW}px`, 'important');
      node.style.setProperty('max-width', `${singlePhotoPlan.desiredW}px`, 'important');
      node.style.setProperty('height', `${singlePhotoPlan.desiredH}px`, 'important');
      node.style.setProperty('min-height', `${singlePhotoPlan.desiredH}px`, 'important');
      node.style.setProperty('max-height', `${singlePhotoPlan.desiredH}px`, 'important');
      node.style.setProperty('margin-left', 'auto', 'important');
      node.style.setProperty('margin-right', 'auto', 'important');
    }

    for (let i = 1; i < chain.length; i += 1) {
      const node = chain[i];
      for (const child of node.children) {
        if (child === chain[i - 1]) continue;
        if (!child.textContent?.trim() && !child.querySelector('img, svg, video')) {
          child.style.setProperty('padding-bottom', '0', 'important');
          child.style.setProperty('height', '0', 'important');
        }
      }
    }

    photoEl.style.setProperty('width', `${singlePhotoPlan.desiredW}px`, 'important');
    photoEl.style.setProperty('max-width', `${singlePhotoPlan.desiredW}px`, 'important');
    photoEl.style.setProperty('height', `${singlePhotoPlan.desiredH}px`, 'important');
    photoEl.style.setProperty('min-height', `${singlePhotoPlan.desiredH}px`, 'important');
    photoEl.style.setProperty('max-height', `${singlePhotoPlan.desiredH}px`, 'important');
    photoEl.style.setProperty('margin-left', 'auto', 'important');
    photoEl.style.setProperty('margin-right', 'auto', 'important');

    const img = photoEl.querySelector('img');
    if (img) {
      img.style.setProperty('width', '100%', 'important');
      img.style.setProperty('height', '100%', 'important');
      img.style.setProperty('max-height', 'none', 'important');
      img.style.setProperty('object-fit', 'contain', 'important');
    }
    for (const bgDiv of photoEl.querySelectorAll('div[style*="background-image"]')) {
      bgDiv.style.setProperty('background-size', 'contain', 'important');
      bgDiv.style.setProperty('background-position', 'center', 'important');
      bgDiv.style.setProperty('background-repeat', 'no-repeat', 'important');
    }
  }

  function prepareTweetCloneBase(clone, widthPx, backgroundColor) {
    clone
      .querySelectorAll(
        `.${SCREENSHOT_WRAP_CLASS}, .${SCREENSHOT_BTN_CLASS}, .${TG_WRAP_CLASS}, .${TG_BTN_CLASS}, [data-screenshot-ignore="1"]`,
      )
      .forEach((el) => el.remove());

    clone.style.margin = '0';
    clone.style.position = 'static';
    clone.style.transform = 'none';
    clone.style.width = `${widthPx}px`;
    clone.style.maxWidth = `${widthPx}px`;
    clone.style.height = 'auto';
    clone.style.backgroundColor = backgroundColor;
    clone.style.backgroundImage = 'none';
    if (config.screenshotBackground !== 'none') {
      clone.style.border = 'none';
      clone.style.outline = 'none';
      clone.style.boxShadow = 'none';
    }
  }

  async function renderTweetViaForeignObject(tweetContainer, backgroundColor) {
    const layoutPlan = computeScreenshotLayoutPlan(tweetContainer);
    const scale = resolveScreenshotScale();

    let articleWidth = layoutPlan.liveW;
    let articleHeight = layoutPlan.liveH;
    let clone;

    if (layoutPlan.reflowNeeded && document.body) {
      let layoutSandbox = null;
      try {
        const sourceCs = getComputedStyle(tweetContainer);
        layoutSandbox = document.createElement('div');
        layoutSandbox.className = 'tm-screenshot-capture';
        layoutSandbox.dataset.screenshotIgnore = '1';
        layoutSandbox.dataset.rxIgnore = '1';
        layoutSandbox.style.cssText = `
          position: fixed;
          left: -99999px;
          top: 0;
          width: ${layoutPlan.targetWidth}px;
          margin: 0;
          padding: 0;
          background: ${backgroundColor};
          pointer-events: none;
          z-index: -1;
        `;
        if (sourceCs.color) layoutSandbox.style.color = sourceCs.color;
        if (sourceCs.fontFamily) layoutSandbox.style.fontFamily = sourceCs.fontFamily;

        const layoutClone = tweetContainer.cloneNode(true);
        prepareTweetCloneBase(layoutClone, layoutPlan.targetWidth, backgroundColor);
        layoutSandbox.appendChild(layoutClone);
        document.body.appendChild(layoutSandbox);

        if (layoutPlan.singlePhotoPlan) {
          applyBalancedMediaLayout(layoutClone, layoutPlan.singlePhotoPlan);
        }

        const reflowRect = layoutClone.getBoundingClientRect();
        articleWidth = Math.max(1, Math.round(reflowRect.width || layoutClone.offsetWidth || layoutPlan.targetWidth));
        articleHeight = Math.max(80, Math.round(reflowRect.height || layoutClone.offsetHeight || layoutPlan.liveH));

        clone = layoutClone.cloneNode(true);
        inlineComputedStyles(layoutClone, clone);
        prepareTweetCloneBase(clone, articleWidth, backgroundColor);
        if (layoutPlan.singlePhotoPlan) {
          applyBalancedMediaLayout(clone, layoutPlan.singlePhotoPlan);
        }
      } finally {
        layoutSandbox?.parentNode?.removeChild(layoutSandbox);
      }
    } else {
      clone = tweetContainer.cloneNode(true);
      inlineComputedStyles(tweetContainer, clone);
      prepareTweetCloneBase(clone, articleWidth, backgroundColor);
    }

    await inlineExternalAssets(clone);

    const wrapper = document.createElementNS('http://www.w3.org/1999/xhtml', 'div');
    wrapper.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
    wrapper.style.cssText = `
      box-sizing: border-box;
      width: ${articleWidth}px;
      min-height: ${articleHeight}px;
      padding: 0;
      margin: 0;
      background: ${backgroundColor};
      -webkit-font-smoothing: antialiased;
      -moz-osx-font-smoothing: grayscale;
      text-rendering: optimizeLegibility;
    `;
    wrapper.appendChild(clone);

    const serialized = new XMLSerializer().serializeToString(wrapper);
    const svgWidth = Math.round(articleWidth * scale);
    const svgHeight = Math.round(articleHeight * scale);
    const svgXml =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${svgWidth}" height="${svgHeight}" viewBox="0 0 ${articleWidth} ${articleHeight}">` +
      `<foreignObject x="0" y="0" width="${articleWidth}" height="${articleHeight}">${serialized}</foreignObject>` +
      `</svg>`;
    const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgXml)}`;

    const svgImage = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('SVG foreignObject rasterization failed'));
      img.src = svgDataUrl;
    });
    if (typeof svgImage.decode === 'function') {
      await svgImage.decode().catch(() => {});
    }

    const rawCanvas = document.createElement('canvas');
    rawCanvas.width = svgWidth;
    rawCanvas.height = svgHeight;
    const ctx = rawCanvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.scale(scale, scale);
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, articleWidth, articleHeight);
    ctx.drawImage(svgImage, 0, 0, articleWidth, articleHeight);

    const footerMeta = extractTweetFooterMeta(tweetContainer);
    return compositeBackdropCanvas(rawCanvas, config.screenshotBackground, backgroundColor, scale, footerMeta);
  }

  function drawStudioFooter(ctx, meta, frameX, frameY, frameW, frameH, bottomPad, color, isLightOnDark) {
    if (typeof ctx.fillText !== 'function') return;
    const footerY = frameY + frameH + bottomPad * 0.56;
    const leftX = frameX + 4;
    const rightX = frameX + frameW - 4;

    ctx.save();
    if (isLightOnDark) {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 1;
    }

    // Minimalist vector X mark (11x11 box)
    const iconSize = 11;
    const iconY = footerY - iconSize * 0.52;
    if (typeof ctx.moveTo === 'function' && typeof ctx.lineTo === 'function') {
      ctx.save();
      if (typeof ctx.translate === 'function') {
        ctx.translate(leftX, iconY);
      }
      const s = iconSize / 24;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(18.244 * s, 2.25 * s);
      ctx.lineTo(21.552 * s, 2.25 * s);
      ctx.lineTo(14.325 * s, 10.51 * s);
      ctx.lineTo(22.827 * s, 21.75 * s);
      ctx.lineTo(16.17 * s, 21.75 * s);
      ctx.lineTo(10.956 * s, 14.933 * s);
      ctx.lineTo(4.99 * s, 21.75 * s);
      ctx.lineTo(1.68 * s, 21.75 * s);
      ctx.lineTo(9.41 * s, 12.915 * s);
      ctx.lineTo(1.254 * s, 2.25 * s);
      ctx.lineTo(8.08 * s, 2.25 * s);
      ctx.lineTo(12.793 * s, 8.481 * s);
      ctx.lineTo(18.244 * s, 2.25 * s);
      if (typeof ctx.closePath === 'function') ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    ctx.fillStyle = color;
    ctx.textBaseline = 'middle';
    ctx.font = '600 12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(meta.handle || 'x.com', leftX + 18, footerY);

    ctx.font = '500 11.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(meta.date || '', rightX, footerY);
    ctx.restore();
  }

  function compositeBackdropCanvas(rawCanvas, presetOrBackdrop, cardBg, scale, footerMeta = null) {
    if (
      typeof HTMLCanvasElement === 'undefined' ||
      !(rawCanvas instanceof HTMLCanvasElement) ||
      !rawCanvas.width ||
      !rawCanvas.height
    ) {
      return rawCanvas;
    }

    const innerW = rawCanvas.width / scale;
    const innerH = rawCanvas.height / scale;
    const dark = isDarkColor(cardBg);

    let backdrop;
    if (presetOrBackdrop && typeof presetOrBackdrop === 'object') {
      backdrop = presetOrBackdrop;
    } else {
      const presetName = String(presetOrBackdrop || config.screenshotBackground || 'x-gradient');
      const adaptivePalette = presetName === 'adaptive' ? extractAdaptivePalette(rawCanvas, cardBg, dark) : null;
      backdrop = getBackdropStyle(presetName, dark, cardBg, adaptivePalette, innerW);
    }

    const bezel = backdrop.bezelWidth || 0;
    const cardW = innerW + backdrop.cardPadX * 2;
    const cardH = innerH + backdrop.cardPadY * 2;
    const frameW = cardW + bezel * 2;
    const frameH = cardH + bezel * 2;
    const drawFooter = Boolean(config.screenshotFooter && footerMeta && backdrop.frameStyle !== 'none');
    const topPad = backdrop.outerPad;
    const sidePad = backdrop.outerPad;
    const bottomPad = drawFooter ? backdrop.outerPad + 18 : backdrop.outerPad;
    const totalW = frameW + sidePad * 2;
    const totalH = frameH + topPad + bottomPad;

    const out = document.createElement('canvas');
    out.width = Math.round(totalW * scale);
    out.height = Math.round(totalH * scale);
    const ctx = out.getContext('2d');
    if (!ctx) return rawCanvas;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.scale(scale, scale);

    // 1. Directional base gradient
    if (backdrop.gradientStops && typeof ctx.createLinearGradient === 'function') {
      const grad = ctx.createLinearGradient(0, 0, totalW, totalH);
      for (const [stop, color] of backdrop.gradientStops) grad.addColorStop(stop, color);
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = backdrop.outerFallback;
    }
    ctx.fillRect(0, 0, totalW, totalH);

    // 2. Multi-orb radial light fields
    if (Array.isArray(backdrop.orbs) && typeof ctx.createRadialGradient === 'function') {
      const span = Math.max(totalW, totalH);
      for (const orb of backdrop.orbs) {
        const ox = totalW * orb.x;
        const oy = totalH * orb.y;
        const radius = span * orb.r;
        const rg = ctx.createRadialGradient(ox, oy, 0, ox, oy, radius);
        rg.addColorStop(0, orb.color);
        rg.addColorStop(1, withZeroAlpha(orb.color));
        ctx.fillStyle = rg;
        ctx.fillRect(0, 0, totalW, totalH);
      }
    }

    // 3. Diagonal studio sheen (glass themes)
    if (backdrop.sheen && typeof ctx.createLinearGradient === 'function') {
      const sheenGrad = ctx.createLinearGradient(0, 0, totalW, totalH);
      sheenGrad.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
      sheenGrad.addColorStop(0.45, 'rgba(255, 255, 255, 0)');
      sheenGrad.addColorStop(1, 'rgba(255, 255, 255, 0.05)');
      ctx.fillStyle = sheenGrad;
      ctx.fillRect(0, 0, totalW, totalH);
    }

    // 4. Sculpted diagonal beam (obsidian darkroom)
    if (backdrop.beam && typeof ctx.createLinearGradient === 'function') {
      const beamGrad = ctx.createLinearGradient(0, totalH * 0.15, totalW, totalH * 0.85);
      beamGrad.addColorStop(0, 'rgba(245, 208, 128, 0)');
      beamGrad.addColorStop(0.38, 'rgba(245, 208, 128, 0.10)');
      beamGrad.addColorStop(0.52, 'rgba(254, 240, 138, 0.16)');
      beamGrad.addColorStop(0.66, 'rgba(217, 169, 86, 0.07)');
      beamGrad.addColorStop(1, 'rgba(245, 208, 128, 0)');
      ctx.fillStyle = beamGrad;
      ctx.fillRect(0, 0, totalW, totalH);
    }

    // 5. Soft studio vignette (minimal)
    if (backdrop.vignette && typeof ctx.createRadialGradient === 'function') {
      const cx = totalW * 0.5;
      const cy = totalH * 0.48;
      const vr = Math.max(totalW, totalH) * 0.78;
      const vg = ctx.createRadialGradient(cx, cy, vr * 0.25, cx, cy, vr);
      vg.addColorStop(0, dark ? 'rgba(255, 255, 255, 0.04)' : 'rgba(255, 255, 255, 0.45)');
      vg.addColorStop(1, dark ? 'rgba(0, 0, 0, 0.28)' : 'rgba(15, 23, 42, 0.08)');
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, totalW, totalH);
    }

    // 6. Architectural dot-grid & gallery perimeter rule (editorial)
    if (backdrop.dotGrid) {
      if (typeof ctx.arc === 'function') {
        ctx.save();
        ctx.fillStyle = backdrop.dotColor || 'rgba(15, 23, 42, 0.075)';
        const step = 24;
        for (let gx = step; gx < totalW - 8; gx += step) {
          for (let gy = step; gy < totalH - 8; gy += step) {
            ctx.beginPath();
            ctx.arc(gx, gy, 1.05, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }
      const inset = 16;
      if (totalW > inset * 2 + 40 && totalH > inset * 2 + 40) {
        ctx.save();
        ctx.strokeStyle = backdrop.ruleColor || 'rgba(15, 23, 42, 0.1)';
        ctx.lineWidth = 1;
        ctx.strokeRect(inset + 0.5, inset + 0.5, totalW - inset * 2 - 1, totalH - inset * 2 - 1);
        if (typeof ctx.moveTo === 'function' && typeof ctx.lineTo === 'function') {
          const tick = 8;
          ctx.beginPath();
          ctx.moveTo(inset, inset + tick);
          ctx.lineTo(inset, inset);
          ctx.lineTo(inset + tick, inset);
          ctx.moveTo(totalW - inset - tick, inset);
          ctx.lineTo(totalW - inset, inset);
          ctx.lineTo(totalW - inset, inset + tick);
          ctx.moveTo(inset, totalH - inset - tick);
          ctx.lineTo(inset, totalH - inset);
          ctx.lineTo(inset + tick, totalH - inset);
          ctx.moveTo(totalW - inset - tick, totalH - inset);
          ctx.lineTo(totalW - inset, totalH - inset);
          ctx.lineTo(totalW - inset, totalH - inset - tick);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // 7. Procedural micro-grain anti-banding layer
    if (backdrop.grainAlpha > 0 && typeof ctx.createPattern === 'function') {
      const grainTile = getGrainTile();
      if (grainTile) {
        const pattern = ctx.createPattern(grainTile, 'repeat');
        if (pattern) {
          ctx.save();
          ctx.globalAlpha = backdrop.grainAlpha;
          ctx.fillStyle = pattern;
          ctx.fillRect(0, 0, totalW, totalH);
          ctx.restore();
        }
      }
    }

    const frameX = sidePad;
    const frameY = topPad;
    const cardX = frameX + bezel;
    const cardY = frameY + bezel;
    const r = backdrop.cardRadius;
    const outerR = r > 0 ? r + bezel : 0;

    // 8. Dual-pass realistic elevation shadows + optional colored underglow
    if (r > 0) {
      if (backdrop.underglowColor) {
        ctx.save();
        ctx.shadowColor = backdrop.underglowColor;
        ctx.shadowBlur = 64;
        ctx.shadowOffsetY = 18;
        ctx.fillStyle = cardBg;
        traceRoundedRect(ctx, frameX, frameY, frameW, frameH, outerR);
        ctx.fill();
        ctx.restore();
      }

      ctx.save();
      ctx.shadowColor = dark ? 'rgba(0, 0, 0, 0.58)' : 'rgba(15, 23, 42, 0.24)';
      ctx.shadowBlur = 52;
      ctx.shadowOffsetY = 22;
      ctx.fillStyle = cardBg;
      traceRoundedRect(ctx, frameX, frameY, frameW, frameH, outerR);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.shadowColor = dark ? 'rgba(0, 0, 0, 0.45)' : 'rgba(15, 23, 42, 0.14)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 5;
      ctx.fillStyle = cardBg;
      traceRoundedRect(ctx, frameX, frameY, frameW, frameH, outerR);
      ctx.fill();
      ctx.restore();
    }

    // 9. Concentric frosted glass bezel
    if (backdrop.frameStyle === 'glass-bezel' && bezel > 0) {
      ctx.save();
      if (typeof ctx.createLinearGradient === 'function') {
        const glassGrad = ctx.createLinearGradient(frameX, frameY, frameX + frameW, frameY + frameH);
        glassGrad.addColorStop(0, backdrop.bezelTint || 'rgba(255, 255, 255, 0.26)');
        glassGrad.addColorStop(0.5, dark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(255, 255, 255, 0.18)');
        glassGrad.addColorStop(1, dark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(255, 255, 255, 0.14)');
        ctx.fillStyle = glassGrad;
      } else {
        ctx.fillStyle = backdrop.bezelTint || 'rgba(255, 255, 255, 0.18)';
      }
      traceRoundedRect(ctx, frameX, frameY, frameW, frameH, outerR);
      ctx.fill();

      if (typeof ctx.createLinearGradient === 'function') {
        const rimGrad = ctx.createLinearGradient(frameX, frameY, frameX + frameW, frameY + frameH);
        rimGrad.addColorStop(0, backdrop.bezelSpecular || 'rgba(255, 255, 255, 0.56)');
        rimGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.18)');
        rimGrad.addColorStop(1, 'rgba(255, 255, 255, 0.10)');
        ctx.strokeStyle = rimGrad;
      } else {
        ctx.strokeStyle = backdrop.bezelSpecular || 'rgba(255, 255, 255, 0.45)';
      }
      ctx.lineWidth = 1.25;
      traceRoundedRect(ctx, frameX + 0.625, frameY + 0.625, frameW - 1.25, frameH - 1.25, outerR);
      ctx.stroke();
      ctx.restore();
    }

    // 10. Opaque inner tweet card
    ctx.save();
    traceRoundedRect(ctx, cardX, cardY, cardW, cardH, r);
    ctx.clip();
    ctx.fillStyle = cardBg;
    ctx.fillRect(cardX, cardY, cardW, cardH);
    ctx.drawImage(rawCanvas, cardX + backdrop.cardPadX, cardY + backdrop.cardPadY, innerW, innerH);
    ctx.restore();

    // 11. Inner card rim stroke
    if (backdrop.frameStyle === 'luxe-rim') {
      ctx.save();
      if (typeof ctx.createLinearGradient === 'function') {
        const goldRim = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + cardH);
        goldRim.addColorStop(0, '#fde68a');
        goldRim.addColorStop(0.45, '#d4a054');
        goldRim.addColorStop(1, 'rgba(255, 255, 255, 0.16)');
        ctx.strokeStyle = goldRim;
      } else {
        ctx.strokeStyle = backdrop.cardBorderColor || '#d4a054';
      }
      ctx.lineWidth = 1.5;
      traceRoundedRect(ctx, cardX + 0.75, cardY + 0.75, cardW - 1.5, cardH - 1.5, r);
      ctx.stroke();
      ctx.restore();
    } else if (backdrop.cardBorderColor) {
      ctx.save();
      ctx.strokeStyle = backdrop.cardBorderColor;
      ctx.lineWidth = 1;
      traceRoundedRect(ctx, cardX + 0.5, cardY + 0.5, cardW - 1, cardH - 1, r);
      ctx.stroke();
      ctx.restore();
    }

    // 12. Optional studio attribution footer
    if (drawFooter && backdrop.footerColor) {
      const lightFooterOnDark =
        backdrop.preset !== 'editorial' && backdrop.preset !== 'minimal' ? true : dark;
      drawStudioFooter(
        ctx,
        footerMeta,
        frameX,
        frameY,
        frameW,
        frameH,
        bottomPad,
        backdrop.footerColor,
        lightFooterOnDark,
      );
    }

    return out;
  }

  async function renderTweetViaHtml2Canvas(renderer, tweetContainer, backgroundColor) {
    let captureContainer = null;
    try {
      const layoutPlan = computeScreenshotLayoutPlan(tweetContainer);
      const targetW = layoutPlan.reflowNeeded ? layoutPlan.targetWidth : tweetContainer.offsetWidth;

      captureContainer = document.createElement('div');
      captureContainer.className = 'tm-screenshot-capture';
      captureContainer.dataset.screenshotIgnore = '1';
      captureContainer.dataset.rxIgnore = '1';
      captureContainer.style.cssText = `
        position: fixed;
        left: -99999px;
        top: 0;
        padding: ${config.screenshotBackground === 'none' ? 20 : 0}px;
        background: ${backgroundColor};
        width: ${targetW}px;
        z-index: -1;
      `;

      const clone = tweetContainer.cloneNode(true);
      prepareTweetCloneBase(clone, targetW, backgroundColor);
      captureContainer.appendChild(clone);
      document.body.appendChild(captureContainer);

      if (layoutPlan.singlePhotoPlan) {
        applyBalancedMediaLayout(clone, layoutPlan.singlePhotoPlan);
      }

      for (const img of clone.querySelectorAll('img')) {
        img.removeAttribute('srcset');
        const rawSrc = img.getAttribute('src') || img.src || '';
        if (!/^https?:\/\//i.test(rawSrc)) continue;
        const upgraded = upgradeScreenshotAssetUrl(rawSrc, img);
        if (upgraded && upgraded !== rawSrc) {
          img.addEventListener(
            'error',
            () => {
              if (img.getAttribute('src') !== rawSrc) {
                img.setAttribute('src', rawSrc);
              }
            },
            { once: true },
          );
          img.setAttribute('src', upgraded);
        }
      }

      await waitForImages(clone);

      const scale = resolveScreenshotScale();
      const rawCanvas = await renderer(clone, {
        backgroundColor,
        scale,
        logging: false,
        allowTaint: false,
        useCORS: true,
        imageTimeout: 0,
        removeContainer: true,
        ignoreElements: (element) =>
          Boolean(
            element.classList?.contains(SCREENSHOT_BTN_CLASS) ||
              element.classList?.contains(TG_WRAP_CLASS) ||
              element.dataset?.screenshotIgnore === '1',
          ),
        onclone: (clonedDoc) => {
          const clonedArticle = clonedDoc.querySelector('article');
          if (clonedArticle) {
            clonedArticle.style.transform = 'scale(1)';
          }
        },
      });
      const footerMeta = extractTweetFooterMeta(tweetContainer);
      return compositeBackdropCanvas(rawCanvas, config.screenshotBackground, backgroundColor, scale, footerMeta);
    } finally {
      captureContainer?.parentNode?.removeChild(captureContainer);
      document.querySelectorAll('.html2canvas-container').forEach((el) => el.remove());
    }
  }

  const ICON_CAMERA =
    '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M14.12 4l1.83 2H20v12H4V6h4.05l1.83-2h4.24M15 2H9L7.17 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2h-3.17L15 2zm-3 7c1.65 0 3 1.35 3 3s-1.35 3-3 3-3-1.35-3-3 1.35-3 3-3m0-2c-2.76 0-5 2.24-5 5s2.24 5 5 5 5-2.24 5-5-2.24-5-5-5z"></path></svg>';
  const ICON_PLANE =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21.944 2.486a1.25 1.25 0 0 0-1.353-.197L2.31 10.172a1.25 1.25 0 0 0 .105 2.34l4.757 1.486 1.83 5.716a1.25 1.25 0 0 0 2.099.483l2.688-2.753 4.823 3.553a1.25 1.25 0 0 0 1.964-.735l2.75-16.25a1.25 1.25 0 0 0-.382-1.526zM9.22 13.33l8.613-5.887-6.826 7.314-.673 2.753-.967-3.021-.147-1.159z"/></svg>';
  const ICON_LOADING =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 0 10 10h-2a8 8 0 1 1-8-8V2z"/></svg>';
  const ICON_DONE =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.64 18.952l-5.55-4.861 1.317-1.504 3.951 3.459 8.459-10.948L19.4 6.32 9.64 18.952z"/></svg>';
  const ICON_EYE =
    '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 5C6.5 5 2.1 8.4 1 12c1.1 3.6 5.5 7 11 7s9.9-3.4 11-7c-1.1-3.6-5.5-7-11-7zm0 11.5A4.5 4.5 0 1 1 12 7.5a4.5 4.5 0 0 1 0 9zm0-7.2a2.7 2.7 0 1 0 0 5.4 2.7 2.7 0 0 0 0-5.4z"/></svg>';
  const ICON_EYE_OFF =
    '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M2.8 1.4 1.4 2.8l3.2 3.2C2.9 7.5 1.6 9.6 1 12c1.1 3.6 5.5 7 11 7 2.1 0 4-.5 5.7-1.4l3.5 3.5 1.4-1.4L2.8 1.4zM12 16.5a4.5 4.5 0 0 1-4.5-4.5c0-.6.1-1.2.4-1.7l1.5 1.5a2.7 2.7 0 0 0 3.4 3.4l1.5 1.5c-.7.5-1.5.8-2.3.8zm0-11.5c-1.5 0-2.9.3-4.2.8l1.6 1.6A4.5 4.5 0 0 1 16.5 12c0 .6-.1 1.2-.3 1.7l2.9 2.9c1.8-1.2 3.2-2.8 3.9-4.6-1.1-3.6-5.5-7-11-7z"/></svg>';
  const ICON_CHECK_CIRCLE =
    '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1.2 14.2-4-4 1.4-1.4 2.6 2.6 5.6-5.6 1.4 1.4-7 7z"/></svg>';

  const screenshotResetTimers = new WeakMap();

  function clearScreenshotResetTimer(button) {
    const timer = screenshotResetTimers.get(button);
    if (timer !== undefined) {
      clearTimeout(timer);
      screenshotResetTimers.delete(button);
    }
  }

  async function captureTweet(button, buttonGroup) {
    const tweetContainer = buttonGroup.closest('article');
    if (!tweetContainer) return;
    if (button.dataset.busy === '1' || button.dataset.state === 'loading') return;

    const renderer = resolveHtml2Canvas();
    const preferForeignObject =
      /Firefox\//i.test(navigator.userAgent || '') && typeof GM_xmlhttpRequest === 'function';

    if (!preferForeignObject && !renderer && typeof GM_xmlhttpRequest !== 'function') {
      clearScreenshotResetTimer(button);
      button.dataset.state = 'error';
      button.innerHTML = ICON_CAMERA;
      button.title = '截图库 html2canvas 尚未加载完成';
      showToast('截图库 html2canvas 尚未加载完成，请稍后重试', {
        type: 'error',
        actionLabel: '重试',
        onAction: () => {
          if (button.dataset.busy !== '1') captureTweet(button, buttonGroup);
        },
      });
      return;
    }

    const backgroundColor = detectOpaqueBackground(tweetContainer);

    clearScreenshotResetTimer(button);
    button.dataset.busy = '1';
    button.dataset.state = 'loading';
    button.innerHTML = ICON_LOADING;
    button.title = '正在生成推文截图...';

    try {
      let canvas;
      if (preferForeignObject) {
        canvas = await renderTweetViaForeignObject(tweetContainer, backgroundColor);
      } else if (renderer) {
        try {
          canvas = await renderTweetViaHtml2Canvas(renderer, tweetContainer, backgroundColor);
        } catch (err) {
          if (typeof GM_xmlhttpRequest !== 'function') throw err;
          console.warn('[X Enhancement Suite] html2canvas blocked, falling back to SVG foreignObject:', err);
          canvas = await renderTweetViaForeignObject(tweetContainer, backgroundColor);
        }
      } else {
        canvas = await renderTweetViaForeignObject(tweetContainer, backgroundColor);
      }

      const isPng = config.screenshotFormat === 'png';
      const mimeType = isPng ? 'image/png' : 'image/jpeg';
      const ext = isPng ? 'png' : 'jpg';
      const rawQ = Number.parseInt(config.screenshotQuality, 10);
      const quality = isPng ? 1.0 : Math.min(100, Math.max(50, Number.isFinite(rawQ) ? rawQ : 90)) / 100;
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, mimeType, quality));
      if (!blob) throw new Error('Canvas blob generation failed');
      const filename = resolveScreenshotFilename(tweetContainer, buttonGroup, ext);
      button.dataset.state = 'done';
      button.innerHTML = ICON_DONE;
      button.title = `推文截图已就绪：${filename}`;
      const resetTimer = setTimeout(() => {
        screenshotResetTimers.delete(button);
        if (button.dataset.state === 'done') {
          delete button.dataset.state;
          button.innerHTML = ICON_CAMERA;
          button.title = '截图保存推文';
        }
      }, 2200);
      screenshotResetTimers.set(button, resetTimer);
      openScreenshotPreviewModal({
        canvas,
        blob,
        mimeType,
        filename,
        width: Number(canvas?.width) || 0,
        height: Number(canvas?.height) || 0,
      });
    } catch (error) {
      console.error('[X Enhancement Suite] Screenshot failed:', error);
      const reason =
        error && typeof error.message === 'string' && error.message.trim()
          ? error.message.trim()
          : typeof error === 'string' && error.trim()
            ? error.trim()
            : '未知错误';
      button.dataset.state = 'error';
      button.innerHTML = ICON_CAMERA;
      button.title = `截图失败：${reason}`;
      showToast(`截图失败：${reason}`, {
        type: 'error',
        actionLabel: '重试',
        onAction: () => {
          if (button.dataset.busy !== '1') captureTweet(button, buttonGroup);
        },
      });
    } finally {
      delete button.dataset.busy;
    }
  }

  function createScreenshotButton(buttonGroup) {
    const container = document.createElement('div');
    container.className = SCREENSHOT_WRAP_CLASS;
    container.dataset.screenshotIgnore = '1';
    container.dataset.xCustomUi = '1';
    container.dataset.rxIgnore = '1';

    const button = document.createElement('button');
    button.className = SCREENSHOT_BTN_CLASS;
    button.type = 'button';
    button.setAttribute('aria-label', '截图');
    button.title = '截图保存推文';
    button.dataset.screenshotIgnore = '1';
    button.innerHTML = ICON_CAMERA;

    button.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (button.dataset.busy === '1' || button.dataset.state === 'loading') return;
      await captureTweet(button, buttonGroup);
    });

    container.appendChild(button);
    return container;
  }

  // ───────────────────────────────────────── Telegram Bot Module
  function isValidHttpsUrl(rawUrl) {
    const normalized = String(rawUrl || '').trim().replace(/\/+$/, '');
    if (!normalized) return false;
    try {
      const parsed = new URL(normalized);
      return parsed.protocol === 'https:' && Boolean(parsed.hostname);
    } catch (_) {
      return false;
    }
  }

  function validateBotCredentials(rawUrl, rawToken, { requireConfigured = false } = {}) {
    const botBaseUrl = String(rawUrl || '').trim().replace(/\/+$/, '');
    const botToken = String(rawToken || '').trim();

    if (!botBaseUrl && !botToken) {
      if (requireConfigured) {
        return {
          valid: false,
          field: 'botBaseUrl',
          message: '请填写 Bot Worker HTTPS 地址和 Bot 凭据后再保存',
          botBaseUrl,
          botToken,
        };
      }
      return { valid: true, botBaseUrl: '', botToken: '' };
    }

    if (!botBaseUrl) {
      return {
        valid: false,
        field: 'botBaseUrl',
        message: '请输入 Bot Worker 地址（必须以 https:// 开头）',
        botBaseUrl,
        botToken,
      };
    }

    if (!isValidHttpsUrl(botBaseUrl)) {
      return {
        valid: false,
        field: 'botBaseUrl',
        message: 'Bot Worker 地址必须使用有效的 HTTPS 链接（例如 https://xxx.workers.dev）',
        botBaseUrl,
        botToken,
      };
    }

    if (!botToken) {
      return {
        valid: false,
        field: 'botToken',
        message: '请输入 Bot 凭据 (Token)，不能为空',
        botBaseUrl,
        botToken,
      };
    }

    return { valid: true, botBaseUrl, botToken };
  }

  function getBotConfig() {
    return {
      botBaseUrl: String(gmGet('botBaseUrl', '') || '').trim().replace(/\/+$/, ''),
      botToken: String(gmGet('botToken', '') || '').trim(),
    };
  }

  function createBotConfigCancelledError() {
    const err = new Error('已取消配置');
    err.code = 'BOT_CONFIG_CANCELLED';
    err.cancelled = true;
    return err;
  }

  function isBotConfigCancelledError(err) {
    return Boolean(err && (err.cancelled === true || err.code === 'BOT_CONFIG_CANCELLED'));
  }

  function requestBotConfig() {
    if (typeof document === 'undefined' || !document || !document.body) return Promise.resolve(false);
    return new Promise((resolve) => {
      openSettingsModal({
        focusBotConfig: true,
        requireBotConfig: true,
        onBotConfigComplete: (saved) => resolve(Boolean(saved)),
      });
    });
  }

  function extractTweetUrl(article, actionGroup) {
    const statusRegex = /\/([^/]+)\/status\/(\d+)/;

    const userNameSection = article.querySelector('[data-testid="User-Name"]');
    if (userNameSection) {
      const timeLink = userNameSection.querySelector('a[href*="/status/"]');
      const match = timeLink && statusRegex.exec(timeLink.getAttribute('href') || '');
      if (match) return `https://x.com/${match[1]}/status/${match[2]}`;
    }

    if (actionGroup) {
      const analyticsLink = actionGroup.querySelector('a[href*="/status/"]');
      const match = analyticsLink && statusRegex.exec(analyticsLink.getAttribute('href') || '');
      if (match) return `https://x.com/${match[1]}/status/${match[2]}`;
    }

    const timeEls = article.querySelectorAll('a[href*="/status/"] time');
    for (const timeEl of timeEls) {
      if (timeEl.closest('div[role="link"]')) continue;
      const anchor = timeEl.closest('a');
      const match = anchor && statusRegex.exec(anchor.getAttribute('href') || '');
      if (match) return `https://x.com/${match[1]}/status/${match[2]}`;
    }

    // X new x-web frontend: timestamp/permalink anchors have no <time> and may sit inside outer role="link"
    const hostDataHref = article.closest?.('[data-href*="/status/"]')?.getAttribute('data-href') || '';
    const hostMatch = statusRegex.exec(hostDataHref);
    if (hostMatch) return `https://x.com/${hostMatch[1]}/status/${hostMatch[2]}`;

    const permalinkAnchors = article.querySelectorAll(
      'a[href*="/status/"]:not([href*="/photo/"]):not([href*="/video/"]):not([href*="/analytics"])',
    );
    for (const anchor of permalinkAnchors) {
      if (anchor.closest('article') !== article) continue;
      const match = statusRegex.exec(anchor.getAttribute('href') || '');
      if (match) return `https://x.com/${match[1]}/status/${match[2]}`;
    }

    const pageMatch = statusRegex.exec(window.location.pathname);
    if (pageMatch) {
      const authorLink = userNameSection?.querySelector('a[href^="/"]');
      const authorHref = authorLink
        ? (authorLink.getAttribute('href') || '').replace(/^\//, '').split('/')[0]
        : '';
      if (!authorHref || authorHref.toLowerCase() === pageMatch[1].toLowerCase()) {
        return `https://x.com/${pageMatch[1]}/status/${pageMatch[2]}`;
      }
    }

    return null;
  }

  async function sendToBot(tweetUrl) {
    let botCfg = getBotConfig();
    if (!botCfg.botBaseUrl || !botCfg.botToken) {
      const configured = await requestBotConfig();
      if (!configured) {
        throw createBotConfigCancelledError();
      }
      botCfg = getBotConfig();
    }
    if (!isValidHttpsUrl(botCfg.botBaseUrl) || !botCfg.botToken) {
      const err = new Error('Bot 配置不完整或地址非 HTTPS，请重新配置');
      err.code = 'BOT_CONFIG_INVALID';
      throw err;
    }
    if (typeof GM_xmlhttpRequest !== 'function') {
      throw new Error('GM_xmlhttpRequest 不可用');
    }

    return new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        method: 'POST',
        url: `${botCfg.botBaseUrl}/v1/x-push`,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${botCfg.botToken}`,
        },
        data: JSON.stringify({ url: tweetUrl }),
        timeout: 25000,
        onload(res) {
          if (res.status >= 200 && res.status < 300) {
            resolve();
          } else if (res.status === 401) {
            const authErr = new Error('凭据无效或已过期 (401)');
            authErr.status = 401;
            authErr.code = 'BOT_AUTH_401';
            reject(authErr);
          } else {
            reject(new Error(`HTTP ${res.status}: ${res.responseText || res.statusText}`));
          }
        },
        onerror() {
          reject(new Error('网络请求失败，请检查 Worker 地址是否正确'));
        },
        ontimeout() {
          reject(new Error('请求超时（25s）'));
        },
      });
    });
  }

  function createTelegramButton(article, actionGroup) {
    const wrap = document.createElement('div');
    wrap.className = `css-g5y9jx r-18u37iz r-1h0z5md ${TG_WRAP_CLASS}`;
    wrap.dataset.screenshotIgnore = '1';
    wrap.dataset.xCustomUi = '1';
    wrap.dataset.rxIgnore = '1';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = TG_BTN_CLASS;
    btn.title = '发送到镜屿 Telegram Bot';
    btn.setAttribute('aria-label', '发送到镜屿 Telegram Bot');
    btn.dataset.screenshotIgnore = '1';
    btn.innerHTML = ICON_PLANE;

    const stopEvent = (e) => {
      e.preventDefault();
      e.stopPropagation();
    };
    btn.addEventListener('mousedown', stopEvent);
    btn.addEventListener('pointerdown', stopEvent);

    btn.addEventListener('click', async (e) => {
      stopEvent(e);
      if (btn.dataset.state === 'loading') return;

      const tweetUrl = extractTweetUrl(article, actionGroup);
      if (!tweetUrl) {
        showToast('未能从该推文中提取到链接', { type: 'error' });
        return;
      }

      btn.dataset.state = 'loading';
      btn.innerHTML = ICON_LOADING;
      btn.title = `正在推送 ${tweetUrl} 到 Telegram Bot...`;

      try {
        await sendToBot(tweetUrl);
        btn.dataset.state = 'done';
        btn.innerHTML = ICON_DONE;
        btn.title = `已推送至 Telegram Bot：${tweetUrl}`;
        showToast('已推送至 Telegram Bot', { type: 'success' });
      } catch (err) {
        if (isBotConfigCancelledError(err)) {
          delete btn.dataset.state;
          btn.innerHTML = ICON_PLANE;
          btn.title = '发送到镜屿 Telegram Bot';
          return;
        }
        btn.dataset.state = 'error';
        btn.innerHTML = ICON_PLANE;
        const msg = err instanceof Error ? err.message : String(err);
        btn.title = `发送失败：${msg}`;
        console.error('[jingyu-tg-bot]', err);
        if (err && (err.code === 'BOT_AUTH_401' || err.status === 401)) {
          showToast('凭据无效或已过期 (401)', {
            type: 'error',
            actionLabel: '重新配置',
            onAction: () => openSettingsModal({ focusBotConfig: true, focusField: 'botToken' }),
          });
        } else if (err && err.code === 'BOT_CONFIG_INVALID') {
          showToast(msg, {
            type: 'error',
            actionLabel: '重新配置',
            onAction: () => openSettingsModal({ focusBotConfig: true }),
          });
        } else {
          showToast(`发送到 Telegram Bot 失败：${msg}`, { type: 'error' });
        }
      }
    });

    wrap.appendChild(btn);
    return wrap;
  }

  function normalizeBridgeTweetUrl(rawUrl) {
    try {
      const parsed = new URL(String(rawUrl || ''));
      if (parsed.protocol !== 'https:' || !/^(?:www\.)?(?:x\.com|twitter\.com)$/.test(parsed.hostname)) {
        return null;
      }
      const match = parsed.pathname.match(/^\/(i\/web|[^/]+)\/status\/(\d{5,25})(?:\/photo\/\d+)?\/?$/);
      return match ? `https://x.com/${match[1]}/status/${match[2]}` : null;
    } catch (_) {
      return null;
    }
  }

  document.addEventListener('x-suite:tg-push', (event) => {
    let payload;
    try {
      payload = JSON.parse(String(event?.detail || ''));
    } catch (_) {
      return;
    }
    const requestId = payload && payload.requestId != null ? String(payload.requestId) : '';
    if (!requestId) return;

    document.dispatchEvent(new CustomEvent('x-suite:tg-push-ack', { detail: requestId }));

    const emitResult = (ok, error = '') => {
      document.dispatchEvent(
        new CustomEvent('x-suite:tg-push-result', {
          detail: JSON.stringify(ok ? { requestId, ok: true } : { requestId, ok: false, error }),
        }),
      );
    };

    const canonicalUrl = normalizeBridgeTweetUrl(payload.url);
    if (!canonicalUrl) {
      emitResult(false, '无效的推文链接');
      return;
    }

    sendToBot(canonicalUrl).then(
      () => emitResult(true),
      (err) => emitResult(false, err instanceof Error ? err.message : String(err)),
    );
  });

  // ───────────────────────────────────────── Shared Tweet Action-Bar Injector
  const TWEET_PHOTO_PRIMARY_SELECTOR = '[data-testid="tweetPhoto"]';
  const TWEET_PHOTO_FALLBACK_SELECTOR =
    '[data-engagement-action="media"][href*="/photo/"], a[href*="/status/"][href*="/photo/"] img, img[src*="pbs.twimg.com/media/"]';
  const TWEET_PHOTO_SELECTOR = `${TWEET_PHOTO_PRIMARY_SELECTOR}, ${TWEET_PHOTO_FALLBACK_SELECTOR}`;

  let enhancedArticles = new WeakSet();
  let articlesPendingPhoto = new WeakSet();
  const pendingArticles = new Set();
  let flushScheduled = false;

  function findPrimaryActionGroup(article) {
    const groups = article.querySelectorAll('[role="group"]');
    for (const group of groups) {
      if (group.closest('article') === article) return group;
    }
    return null;
  }

  function hasTweetPhoto(article) {
    if (!article || typeof article.querySelector !== 'function') return false;
    return Boolean(article.querySelector(TWEET_PHOTO_SELECTOR));
  }

  function nodeMatchesTweetPhotoSelf(node) {
    if (node.getAttribute('data-testid') === 'tweetPhoto') return true;
    if (node.tagName === 'IMG') {
      const src = node.getAttribute('src') || '';
      if (src.includes('pbs.twimg.com/media/')) return true;
      return typeof node.matches === 'function' && node.matches('a[href*="/status/"][href*="/photo/"] img');
    }
    if (node.getAttribute('data-engagement-action') === 'media') {
      const href = node.getAttribute('href') || '';
      return href.includes('/photo/');
    }
    return false;
  }

  function nodeHasTweetPhoto(node) {
    if (!node || node.nodeType !== 1) return false;
    if (nodeMatchesTweetPhotoSelf(node)) return true;
    return node.childElementCount > 0 && Boolean(node.querySelector(TWEET_PHOTO_SELECTOR));
  }

  function isIgnoredMutationNode(node) {
    return (
      node.getAttribute('data-x-custom-ui') === '1' ||
      node.getAttribute('data-screenshot-ignore') === '1' ||
      Boolean(node.classList && node.classList.contains('tm-screenshot-capture'))
    );
  }

  function findMutationContext(target) {
    let article = null;
    for (let el = target; el && el.nodeType === 1; el = el.parentElement) {
      if (isIgnoredMutationNode(el)) {
        return { ignored: true, article: null };
      }
      if (!article && el.tagName === 'ARTICLE') {
        article = el;
      }
    }
    return { ignored: false, article };
  }

  function enhanceArticle(article) {
    if (!(article instanceof HTMLElement)) return;
    if (enhancedArticles.has(article)) return;
    if (article.closest('.tm-screenshot-capture, [data-screenshot-ignore="1"]')) return;
    const actionGroup = findPrimaryActionGroup(article);
    if (!actionGroup) return;

    if (config.screenshotButton && !actionGroup.querySelector(`.${SCREENSHOT_BTN_CLASS}`)) {
      actionGroup.appendChild(createScreenshotButton(actionGroup));
    }

    let awaitingPhotoForTg = false;
    if (config.telegramBotButton && !actionGroup.querySelector(`.${TG_BTN_CLASS}`)) {
      if (!config.telegramOnlyWithPhoto || hasTweetPhoto(article)) {
        actionGroup.appendChild(createTelegramButton(article, actionGroup));
      } else {
        awaitingPhotoForTg = true;
      }
    }

    if (awaitingPhotoForTg) {
      articlesPendingPhoto.add(article);
    } else {
      articlesPendingPhoto.delete(article);
    }
    enhancedArticles.add(article);
  }

  function flushPendingArticles() {
    flushScheduled = false;
    if (pendingArticles.size === 0) return;
    const articles = Array.from(pendingArticles);
    pendingArticles.clear();
    if (!config.screenshotButton && !config.telegramBotButton) return;
    for (const article of articles) {
      if (article.isConnected) enhanceArticle(article);
    }
  }

  function scheduleArticleFlush() {
    if (flushScheduled || pendingArticles.size === 0) return;
    flushScheduled = true;
    if (document.visibilityState === 'visible' && typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(flushPendingArticles);
    } else if (typeof queueMicrotask === 'function') {
      queueMicrotask(flushPendingArticles);
    } else {
      Promise.resolve().then(flushPendingArticles);
    }
  }

  function enqueueDescendantArticles(node) {
    if (!node || node.childElementCount === 0 || typeof node.querySelectorAll !== 'function') return;
    const articles = node.querySelectorAll('article');
    for (const article of articles) {
      if (!enhancedArticles.has(article)) pendingArticles.add(article);
    }
  }

  function collectPendingArticlesFromMutations(mutations) {
    if (!config.screenshotButton && !config.telegramBotButton) return;

    for (const mutation of mutations) {
      let targetChecked = false;
      let targetIgnored = false;
      let targetArticle = null;

      for (const node of mutation.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (isIgnoredMutationNode(node)) continue;

        if (!targetChecked) {
          targetChecked = true;
          const ctx = findMutationContext(mutation.target);
          targetIgnored = ctx.ignored;
          targetArticle = ctx.article;
        }
        if (targetIgnored) break;

        if (node.tagName === 'ARTICLE') {
          if (!enhancedArticles.has(node)) pendingArticles.add(node);
          enqueueDescendantArticles(node);
        } else {
          if (targetArticle) {
            if (!enhancedArticles.has(targetArticle)) {
              pendingArticles.add(targetArticle);
            } else if (
              config.telegramBotButton &&
              config.telegramOnlyWithPhoto &&
              articlesPendingPhoto.has(targetArticle) &&
              nodeHasTweetPhoto(node)
            ) {
              enhancedArticles.delete(targetArticle);
              pendingArticles.add(targetArticle);
            }
          }
          enqueueDescendantArticles(node);
        }
      }
    }

    if (pendingArticles.size > 0) scheduleArticleFlush();
  }

  function scanActionBars(root = document) {
    if (!root || typeof root.querySelectorAll !== 'function') return;
    if (root instanceof HTMLElement) {
      const ownArticle = root.closest('article');
      if (ownArticle) enhanceArticle(ownArticle);
    }
    root.querySelectorAll('article').forEach(enhanceArticle);
  }

  function syncActionBarsWithConfig() {
    if (!document.body) return;
    pendingArticles.clear();
    enhancedArticles = new WeakSet();
    articlesPendingPhoto = new WeakSet();
    if (!config.screenshotButton) {
      document.querySelectorAll(`.${SCREENSHOT_WRAP_CLASS}`).forEach((el) => el.remove());
    }
    if (!config.telegramBotButton) {
      document.querySelectorAll(`.${TG_WRAP_CLASS}`).forEach((el) => el.remove());
    } else if (config.telegramOnlyWithPhoto) {
      document.querySelectorAll(`.${TG_WRAP_CLASS}`).forEach((el) => {
        const article = el.closest('article');
        if (article && !hasTweetPhoto(article)) el.remove();
      });
    }
    scanActionBars(document);
  }

  // ───────────────────────────────────────── Hover Preview Module
  let currentGallery = [];
  let currentIndex = 0;
  let wheelBound = false;
  let previewListenersBound = false;
  let activeHoverImg = null;
  let activeRequestId = 0;

  function ensurePreview() {
    let container = document.getElementById(PREVIEW_CONTAINER_ID);
    let img = document.getElementById(PREVIEW_IMG_ID);

    if (!container) {
      container = document.createElement('div');
      container.id = PREVIEW_CONTAINER_ID;
      container.setAttribute('data-rx-ignore', '1');
      document.body.appendChild(container);
    }
    if (!img) {
      img = document.createElement('img');
      img.id = PREVIEW_IMG_ID;
      container.appendChild(img);
    }
    return { container, img };
  }

  function resolvePreviewUrl(img) {
    // Cooperate with Twitter X Original Image Links when both are installed.
    const linked = img.closest('a[data-x-orig-image-url]')?.getAttribute('data-x-orig-image-url');
    if (linked) return linked;

    const raw = img.currentSrc || img.src || '';
    try {
      const u = new URL(raw, location.href);
      if (u.hostname === 'pbs.twimg.com' && u.pathname.startsWith('/media/')) {
        // Use name=4096x4096 instead of name=orig so webp-transcoded URLs do not 404.
        if (u.searchParams.has('name') || u.searchParams.has('format')) {
          u.searchParams.set('name', '4096x4096');
          return u.href;
        }
        return u.href.replace(/:(?:small|medium|large|orig)$/i, ':orig');
      }
      return u.href;
    } catch (_) {
      return raw;
    }
  }

  function getMediaImage(target) {
    const img = target instanceof HTMLImageElement ? target : target.closest?.('img');
    if (!(img instanceof HTMLImageElement)) return null;
    if (!img.src || !img.src.includes('/media/')) return null;
    return img;
  }

  function getMediaRoot(img) {
    return (
      img.closest(
        '[data-testid="tweetPhoto"], [data-testid="card.wrapper"], [data-testid="videoPlayer"], [data-testid="videoPlayerThumbnail"]',
      ) ||
      img.closest('a[href*="/photo/"], a[href*="/status/"]') ||
      img.parentElement
    );
  }

  function isVideoContext(img) {
    const mediaRoot = getMediaRoot(img);
    if (!mediaRoot) return false;
    return Boolean(
      mediaRoot.closest('[data-testid="videoPlayer"], [data-testid="videoPlayerThumbnail"]') ||
        mediaRoot.querySelector('video') ||
        mediaRoot.matches?.('[aria-label*="動画" i], [aria-label*="video" i]') ||
        mediaRoot.closest?.('[aria-label*="動画" i], [aria-label*="video" i]'),
    );
  }

  function isPhotoUrl(url) {
    let u;
    try {
      u = new URL(url, location.href);
    } catch {
      return false;
    }
    if (/(?:^|\/)(?:amplify|ext_tw|tweet)_video(?:_|\/|$)/i.test(u.pathname)) return false;
    if (/video_thumb|animated_gif/i.test(u.pathname)) return false;

    const mime = u.searchParams.get('mimetype');
    if (mime && mime.startsWith('video')) return false;
    const fmt = u.searchParams.get('format');
    if (fmt) return /^(?:jpe?g|png|webp)$/i.test(fmt);
    return /\.(?:jpe?g|png|webp)$/i.test(u.pathname);
  }

  function collectGallery(img) {
    const article = img.closest('article');
    if (!article) return [resolvePreviewUrl(img)];

    const urls = [];
    for (const item of article.querySelectorAll('img')) {
      if (!item.src || !item.src.includes('/media/')) continue;
      const url = resolvePreviewUrl(item);
      if (isPhotoUrl(url) && !isVideoContext(item) && !urls.includes(url)) {
        urls.push(url);
      }
    }
    return urls.length ? urls : [resolvePreviewUrl(img)];
  }

  function canHandleWheel(eventTarget) {
    if (activeHoverImg && activeHoverImg.isConnected) {
      if (getMediaRoot(activeHoverImg)?.contains(eventTarget)) return true;
    }
    const container = document.getElementById(PREVIEW_CONTAINER_ID);
    return Boolean(container && container.contains(eventTarget));
  }

  function loadPreview(src, onReady) {
    const requestId = ++activeRequestId;
    const buffer = new Image();
    buffer.onload = () => {
      if (requestId !== activeRequestId) return;
      onReady(buffer.src);
    };
    buffer.src = src;
  }

  function onWheel(e) {
    if (currentGallery.length <= 1) return;
    if (!(e.target instanceof Element)) return;
    if (!canHandleWheel(e.target)) return;

    const direction = e.deltaY > 0 ? 1 : -1;
    if (currentIndex === 0 && direction === -1) return;
    if (currentIndex === currentGallery.length - 1 && direction === 1) return;

    e.preventDefault();
    currentIndex += direction;
    const nextSrc = currentGallery[currentIndex];
    const { img } = ensurePreview();
    loadPreview(nextSrc, (loadedSrc) => {
      img.src = loadedSrc;
    });
  }

  function bindWheel() {
    if (!wheelBound) {
      window.addEventListener('wheel', onWheel, { passive: false });
      wheelBound = true;
    }
  }

  function unbindWheel() {
    if (wheelBound) {
      window.removeEventListener('wheel', onWheel, { passive: false });
      wheelBound = false;
    }
  }

  function hidePreview() {
    const container = document.getElementById(PREVIEW_CONTAINER_ID);
    activeRequestId += 1;
    activeHoverImg = null;
    if (container) {
      container.style.opacity = '0';
      container.addEventListener(
        'transitionend',
        () => {
          if (container.style.opacity === '0') container.style.display = 'none';
        },
        { once: true },
      );
    }
    unbindWheel();
    currentGallery = [];
    currentIndex = 0;
  }

  function showPreviewFor(img) {
    if (!config.hoverPreview || isVideoContext(img)) {
      hidePreview();
      return;
    }

    const src = resolvePreviewUrl(img);
    if (!isPhotoUrl(src)) {
      hidePreview();
      return;
    }

    activeHoverImg = img;
    currentGallery = collectGallery(img);
    currentIndex = currentGallery.indexOf(src);
    if (currentIndex === -1) currentIndex = 0;

    const { container, img: previewImg } = ensurePreview();
    if (container.style.display === 'none') {
      container.style.opacity = '0';
    }

    loadPreview(src, (loadedSrc) => {
      previewImg.src = loadedSrc;
      container.style.display = 'flex';
      void container.offsetWidth;
      container.style.opacity = '1';
      bindWheel();
    });
  }

  function onPointerOver(e) {
    const img = getMediaImage(e.target);
    if (!img || img === activeHoverImg) return;
    showPreviewFor(img);
  }

  function onPointerOut(e) {
    if (!(e.target instanceof Element) || !activeHoverImg) return;
    const nextTarget = e.relatedTarget;
    const mediaRoot = getMediaRoot(activeHoverImg);
    const container = document.getElementById(PREVIEW_CONTAINER_ID);
    if (!mediaRoot?.contains(e.target) && !container?.contains(e.target)) return;

    if (nextTarget instanceof Node) {
      if (mediaRoot?.contains(nextTarget) || container?.contains(nextTarget)) return;
    }
    hidePreview();
  }

  function syncPreviewModule() {
    if (!document.body) return;
    if (config.hoverPreview && !previewListenersBound) {
      document.addEventListener('mouseover', onPointerOver, true);
      document.addEventListener('mouseout', onPointerOut, true);
      previewListenersBound = true;
    } else if (!config.hoverPreview && previewListenersBound) {
      document.removeEventListener('mouseover', onPointerOver, true);
      document.removeEventListener('mouseout', onPointerOut, true);
      previewListenersBound = false;
      hidePreview();
      document.getElementById(PREVIEW_CONTAINER_ID)?.remove();
    }
  }

  // ───────────────────────────────────────── Settings Modal
  function detectPageDarkTheme() {
    for (const el of [document.body, document.documentElement]) {
      if (!el) continue;
      const bg = getComputedStyle(el).backgroundColor;
      const parsed = parseCssColor(bg);
      if (parsed && parsed.a >= 0.1) {
        return isDarkColor(bg);
      }
    }
    if (typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return true;
  }

  let activeModalClose = null;

  function syncDialogInputs(dialog, cfg) {
    for (const input of dialog.querySelectorAll('[data-key]')) {
      const key = input.dataset.key;
      if (input.type === 'checkbox') input.checked = Boolean(cfg[key]);
      else if (input.type === 'radio') input.checked = input.value === String(cfg[key] ?? '');
      else if (key === 'screenshotQuality') {
        const parsed = Number.parseInt(String(cfg[key] ?? 90), 10);
        input.value = String(Math.min(100, Math.max(50, Number.isFinite(parsed) ? parsed : 90)));
      } else input.value = String(cfg[key] ?? '');
    }
  }

  function openSettingsModal(options = {}) {
    if (typeof document === 'undefined' || !document || !document.body) return;
    if (typeof activeModalClose === 'function') {
      activeModalClose(false, false);
    } else {
      const existing = document.getElementById('x-suite-settings-overlay');
      if (existing) {
        if (typeof existing._xSuiteCleanup === 'function') existing._xSuiteCleanup();
        existing.remove();
      }
    }

    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const opts = options && typeof options === 'object' ? options : {};
    const requireBotConfig = Boolean(opts.requireBotConfig);
    const onBotConfigComplete = typeof opts.onBotConfigComplete === 'function' ? opts.onBotConfigComplete : null;
    let resolved = false;

    const overlay = document.createElement('div');
    overlay.id = 'x-suite-settings-overlay';
    overlay.setAttribute('data-rx-ignore', '1');
    overlay.setAttribute('data-screenshot-ignore', '1');

    const dialog = document.createElement('div');
    dialog.id = 'x-suite-settings-dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'x-suite-settings-title');
    dialog.setAttribute('data-rx-ignore', '1');
    dialog.setAttribute('data-screenshot-ignore', '1');
    dialog.tabIndex = -1;
    dialog.dataset.theme = detectPageDarkTheme() ? 'dark' : 'light';

    dialog.innerHTML = `
      <div class="x-suite-header">
        <h2 id="x-suite-settings-title">X Enhancement Suite 设置</h2>
        <span class="x-suite-header-actions">
          <span class="x-suite-esc-hint">Esc 关闭</span>
          <button type="button" class="x-suite-close-btn" data-action="close" aria-label="关闭设置">×</button>
        </span>
      </div>

      <div class="x-suite-group">
        <div class="x-suite-group-title">版面与样式</div>
        <div class="x-suite-sub" data-minimal-status role="status"></div>
        <div class="x-suite-actions">
          <button type="button" data-action="minimal-toggle"></button>
          <button type="button" data-action="minimal-tune">🎛️ 极简阅读设置</button>
        </div>
        <fieldset class="x-suite-layout" aria-label="套件版面设置">
          <label class="x-suite-row">
            <span>加宽时间线主列</span>
            <input type="checkbox" data-key="widenTimeline">
          </label>
          <div class="x-suite-child-block" data-dependent-row="primaryColumnMaxWidth">
            <label class="x-suite-row">
              <span>主列最大宽度</span>
              <input type="text" data-key="primaryColumnMaxWidth" placeholder="例如 760px 或 60vw">
            </label>
            <div class="x-suite-field-error" id="x-suite-err-primaryColumnMaxWidth" data-error-for="primaryColumnMaxWidth" role="alert" hidden></div>
          </div>
          <label class="x-suite-row">
            <span>时间线页面靠左显示</span>
            <input type="checkbox" data-key="forceLeft">
          </label>
          <div class="x-suite-child-block" data-dependent-row="forceLeftWidth">
            <label class="x-suite-row">
              <span>靠左内容总宽度</span>
              <input type="text" data-key="forceLeftWidth" placeholder="例如 950px 或 80vw">
            </label>
            <div class="x-suite-field-error" id="x-suite-err-forceLeftWidth" data-error-for="forceLeftWidth" role="alert" hidden></div>
          </div>
          <label class="x-suite-row">
            <span>隐藏右侧栏</span>
            <input type="checkbox" data-key="hideSidebar">
          </label>
          <label class="x-suite-row">
            <span>隐藏左侧导航栏</span>
            <input type="checkbox" data-key="hideBanner">
          </label>
          <label class="x-suite-row">
            <span>隐藏推文正文</span>
            <input type="checkbox" data-key="hideTweetText">
          </label>
          <label class="x-suite-row">
            <span>隐藏右下角浮窗按钮（Grok / 聊天）</span>
            <input type="checkbox" data-key="hideFloatingDrawers">
          </label>
          <label class="x-suite-row">
            <span>美化第三方媒体过滤按钮</span>
            <input type="checkbox" data-key="mediaFilterButtonStyle">
          </label>
        </fieldset>
      </div>

      <div class="x-suite-group">
        <div class="x-suite-group-title">媒体与推文操作栏</div>
        <label class="x-suite-row">
          <span>右侧图片悬停大图预览（支持滚轮切图）</span>
          <input type="checkbox" data-key="hoverPreview">
        </label>
        <label class="x-suite-row">
          <span>推文截图按钮</span>
          <input type="checkbox" data-key="screenshotButton">
        </label>
        <div class="x-suite-field-label" data-dependent-row="screenshotBackgroundLabel">截图背景风格</div>
        <div class="x-suite-swatch-grid" role="radiogroup" aria-label="截图背景风格" data-dependent-row="screenshotBackground">
          <label class="x-suite-swatch">
            <input type="radio" name="x-suite-screenshot-bg" data-key="screenshotBackground" value="x-gradient">
            <span class="x-suite-swatch-box">
              <span class="x-suite-swatch-preview" data-theme="x-gradient"><span class="x-suite-swatch-card"></span></span>
              <span class="x-suite-swatch-label">极光星蓝</span>
            </span>
          </label>
          <label class="x-suite-swatch">
            <input type="radio" name="x-suite-screenshot-bg" data-key="screenshotBackground" value="adaptive">
            <span class="x-suite-swatch-box">
              <span class="x-suite-swatch-preview" data-theme="adaptive"><span class="x-suite-swatch-card"></span></span>
              <span class="x-suite-swatch-label">推文取色</span>
            </span>
          </label>
          <label class="x-suite-swatch">
            <input type="radio" name="x-suite-screenshot-bg" data-key="screenshotBackground" value="sunset">
            <span class="x-suite-swatch-box">
              <span class="x-suite-swatch-preview" data-theme="sunset"><span class="x-suite-swatch-card"></span></span>
              <span class="x-suite-swatch-label">炽烈暮光</span>
            </span>
          </label>
          <label class="x-suite-swatch">
            <input type="radio" name="x-suite-screenshot-bg" data-key="screenshotBackground" value="emerald">
            <span class="x-suite-swatch-box">
              <span class="x-suite-swatch-preview" data-theme="emerald"><span class="x-suite-swatch-card"></span></span>
              <span class="x-suite-swatch-label">翡翠流光</span>
            </span>
          </label>
          <label class="x-suite-swatch">
            <input type="radio" name="x-suite-screenshot-bg" data-key="screenshotBackground" value="obsidian">
            <span class="x-suite-swatch-box">
              <span class="x-suite-swatch-preview" data-theme="obsidian"><span class="x-suite-swatch-card"></span></span>
              <span class="x-suite-swatch-label">黑金影棚</span>
            </span>
          </label>
          <label class="x-suite-swatch">
            <input type="radio" name="x-suite-screenshot-bg" data-key="screenshotBackground" value="editorial">
            <span class="x-suite-swatch-box">
              <span class="x-suite-swatch-preview" data-theme="editorial"><span class="x-suite-swatch-card"></span></span>
              <span class="x-suite-swatch-label">画廊画框</span>
            </span>
          </label>
          <label class="x-suite-swatch">
            <input type="radio" name="x-suite-screenshot-bg" data-key="screenshotBackground" value="minimal">
            <span class="x-suite-swatch-box">
              <span class="x-suite-swatch-preview" data-theme="minimal"><span class="x-suite-swatch-card"></span></span>
              <span class="x-suite-swatch-label">极简浮雕</span>
            </span>
          </label>
          <label class="x-suite-swatch">
            <input type="radio" name="x-suite-screenshot-bg" data-key="screenshotBackground" value="none">
            <span class="x-suite-swatch-box">
              <span class="x-suite-swatch-preview" data-theme="none"><span class="x-suite-swatch-card"></span></span>
              <span class="x-suite-swatch-label">无衬底</span>
            </span>
          </label>
        </div>
        <label class="x-suite-row" data-dependent-row="screenshotFooter">
          <span>截图底部角标（@作者与日期）</span>
          <input type="checkbox" data-key="screenshotFooter">
        </label>
        <div class="x-suite-helper-note" data-helper-for="screenshotFooter" hidden>无衬底模式不显示底部角标</div>
        <label class="x-suite-row" data-dependent-row="screenshotScale">
          <span>截图清晰度倍率</span>
          <select data-key="screenshotScale">
            <option value="2">2× 高清（推荐）</option>
            <option value="3">3× 超清</option>
          </select>
        </label>
        <label class="x-suite-row" data-dependent-row="screenshotFormat">
          <span>截图格式</span>
          <select data-key="screenshotFormat">
            <option value="jpeg">JPG（推荐）</option>
            <option value="png">PNG（无损）</option>
          </select>
        </label>
        <label class="x-suite-row" data-dependent-row="screenshotQuality">
          <span>JPG 质量 (50-100)</span>
          <span class="x-suite-range-wrap">
            <input type="range" min="50" max="100" step="1" data-key="screenshotQuality">
            <span class="x-suite-range-val" data-quality-value></span>
          </span>
        </label>
        <label class="x-suite-row">
          <span>镜屿 Telegram Bot 一键发送按钮</span>
          <input type="checkbox" data-key="telegramBotButton">
        </label>
        <div class="x-suite-child-block" data-dependent-row="telegramOnlyWithPhoto">
          <label class="x-suite-row">
            <span>仅在含图片的推文显示 TG 按钮</span>
            <input type="checkbox" data-key="telegramOnlyWithPhoto">
          </label>
        </div>
        <div class="x-suite-bot-card" data-section="tg-bot-config">
          <div class="x-suite-bot-header">
            <span class="x-suite-bot-title">Telegram Bot 凭据</span>
            <span class="x-suite-bot-badge" data-bot-status>未配置</span>
          </div>
          <div class="x-suite-bot-field">
            <label for="x-suite-bot-url">Bot Worker 地址</label>
            <div class="x-suite-input-wrap">
              <input id="x-suite-bot-url" class="x-suite-bot-input" type="url" data-bot-key="botBaseUrl" placeholder="https://jingyu-telegram-bot.xxx.workers.dev" autocomplete="off" spellcheck="false">
              <span class="x-suite-url-status" data-bot-url-valid title="HTTPS 地址有效">${ICON_CHECK_CIRCLE}</span>
            </div>
          </div>
          <div class="x-suite-bot-field">
            <label for="x-suite-bot-token">Bot 凭据 (Token)</label>
            <div class="x-suite-input-wrap">
              <input id="x-suite-bot-token" class="x-suite-bot-input" type="password" data-bot-key="botToken" placeholder="mi_tag_..." autocomplete="off" spellcheck="false">
              <button type="button" class="x-suite-token-toggle" data-action="toggle-bot-token" aria-label="显示或隐藏 Token" aria-pressed="false">${ICON_EYE}</button>
            </div>
          </div>
          <p class="x-suite-bot-help">在 TG 私聊 Bot 发送 /tagrule token 获取凭据，用于授权推送推文内容。</p>
          <div class="x-suite-bot-error" data-bot-validation role="alert"></div>
        </div>
      </div>

      <div class="x-suite-group">
        <div class="x-suite-group-title">备份与重置</div>
        <div class="x-suite-sub">导出或导入 18 项偏好设置（不含 TG 凭据）</div>
        <div class="x-suite-backup-actions">
          <button type="button" data-action="export-json">导出 JSON</button>
          <button type="button" data-action="import-json">导入 JSON</button>
          <input type="file" accept=".json,application/json" hidden data-role="import-file">
        </div>
      </div>

      <div class="x-suite-footer">
        <div class="x-suite-actions">
          <button type="button" class="primary" data-action="save">保存并应用</button>
          <button type="button" data-action="tg-cred">配置 TG Bot 凭据</button>
          <button type="button" data-action="grok">Grok 翻译设置</button>
          <button type="button" data-action="reset">恢复默认</button>
        </div>
        <div class="x-suite-reset-confirm" data-reset-confirm data-role="reset-confirm" role="alert" hidden>
          <span class="x-suite-reset-confirm-text">确认恢复默认设置？将重置全部 18 项偏好</span>
          <span class="x-suite-reset-confirm-actions">
            <button type="button" class="danger" data-action="reset-confirm">确认恢复默认</button>
            <button type="button" data-action="reset-cancel">取消</button>
          </span>
        </div>
      </div>
    `;

    syncDialogInputs(dialog, config);

    const importFileInput = dialog.querySelector('[data-role="import-file"]');

    const layoutFieldset = dialog.querySelector('fieldset.x-suite-layout');
    const widenInput = dialog.querySelector('[data-key="widenTimeline"]');
    const primaryWidthInput = dialog.querySelector('[data-key="primaryColumnMaxWidth"]');
    const forceLeftInput = dialog.querySelector('[data-key="forceLeft"]');
    const forceLeftWidthInput = dialog.querySelector('[data-key="forceLeftWidth"]');
    const screenshotBtnInput = dialog.querySelector('[data-key="screenshotButton"]');
    const screenshotBgRadios = Array.from(dialog.querySelectorAll('input[type="radio"][data-key="screenshotBackground"]'));
    const screenshotFooterInput = dialog.querySelector('[data-key="screenshotFooter"]');
    const screenshotScaleSelect = dialog.querySelector('[data-key="screenshotScale"]');
    const screenshotFormatSelect = dialog.querySelector('[data-key="screenshotFormat"]');
    const screenshotQualityInput = dialog.querySelector('[data-key="screenshotQuality"]');
    const qualityValueEl = dialog.querySelector('[data-quality-value]');
    const tgBtnInput = dialog.querySelector('[data-key="telegramBotButton"]');
    const tgOnlyPhotoInput = dialog.querySelector('[data-key="telegramOnlyWithPhoto"]');
    const footerHelperNote = dialog.querySelector('[data-helper-for="screenshotFooter"]');
    const resetConfirmBar = dialog.querySelector('[data-reset-confirm]');

    const WIDTH_ERROR_MSG = '请输入有效单位（px / vw / rem / em / %），例如 760px 或 60vw';

    function setRowDisabled(key, disabled) {
      const row = dialog.querySelector(`[data-dependent-row="${key}"]`);
      if (row) row.classList.toggle('x-suite-disabled', disabled);
    }

    const botSection = dialog.querySelector('[data-section="tg-bot-config"]');
    const botUrlInput = dialog.querySelector('[data-bot-key="botBaseUrl"]');
    const botTokenInput = dialog.querySelector('[data-bot-key="botToken"]');
    const botStatusBadge = dialog.querySelector('[data-bot-status]');
    const botUrlValidIcon = dialog.querySelector('[data-bot-url-valid]');
    const botValidationEl = dialog.querySelector('[data-bot-validation]');
    const toggleTokenBtn = dialog.querySelector('[data-action="toggle-bot-token"]');

    const currentBotCfg = getBotConfig();
    botUrlInput.value = currentBotCfg.botBaseUrl;
    botTokenInput.value = currentBotCfg.botToken;

    const clearBotValidation = () => {
      botValidationEl.textContent = '';
      botValidationEl.classList.remove('visible');
      botUrlInput.removeAttribute('aria-invalid');
      botTokenInput.removeAttribute('aria-invalid');
    };

    const showBotValidation = (message, field) => {
      botValidationEl.textContent = message;
      botValidationEl.classList.add('visible');
      botUrlInput.setAttribute('aria-invalid', field === 'botBaseUrl' ? 'true' : 'false');
      botTokenInput.setAttribute('aria-invalid', field === 'botToken' ? 'true' : 'false');
    };

    const syncBotUiState = () => {
      const urlValid = isValidHttpsUrl(botUrlInput.value);
      const tokenPresent = Boolean(botTokenInput.value.trim());
      botUrlValidIcon.dataset.valid = urlValid ? '1' : '0';
      const configured = urlValid && tokenPresent;
      botStatusBadge.dataset.configured = configured ? '1' : '0';
      botStatusBadge.textContent = configured ? '已配置' : '未配置';
    };

    const focusBotSection = (preferredField = null) => {
      botSection?.classList.add('x-suite-bot-focused');
      botSection?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      const target =
        preferredField === 'botToken'
          ? botTokenInput
          : preferredField === 'botBaseUrl'
            ? botUrlInput
            : botUrlInput.value.trim()
              ? botTokenInput
              : botUrlInput;
      target?.focus?.();
    };

    syncBotUiState();

    botUrlInput.addEventListener('input', () => {
      clearBotValidation();
      syncBotUiState();
    });
    botTokenInput.addEventListener('input', () => {
      clearBotValidation();
      syncBotUiState();
    });

    function updateQualityLabel() {
      if (qualityValueEl && screenshotQualityInput) {
        qualityValueEl.textContent = screenshotQualityInput.value;
      }
    }

    function clearWidthError(input) {
      if (!input) return;
      input.removeAttribute('aria-invalid');
      input.removeAttribute('aria-describedby');
      const errEl = dialog.querySelector(`[data-error-for="${input.dataset.key}"]`);
      if (errEl) {
        errEl.textContent = '';
        errEl.hidden = true;
      }
    }

    function validateWidthField(input) {
      if (!input) return true;
      if (input.disabled || (layoutFieldset && layoutFieldset.disabled)) {
        clearWidthError(input);
        return true;
      }
      if (isValidCssLength(input.value)) {
        clearWidthError(input);
        return true;
      }
      const errEl = dialog.querySelector(`[data-error-for="${input.dataset.key}"]`);
      input.setAttribute('aria-invalid', 'true');
      if (errEl) {
        input.setAttribute('aria-describedby', errEl.id);
        errEl.textContent = WIDTH_ERROR_MSG;
        errEl.hidden = false;
      }
      return false;
    }

    function validateAllWidthFields() {
      const primaryOk = validateWidthField(primaryWidthInput);
      const leftOk = validateWidthField(forceLeftWidthInput);
      if (!primaryOk) {
        primaryWidthInput.focus();
        return false;
      }
      if (!leftOk) {
        forceLeftWidthInput.focus();
        return false;
      }
      return true;
    }

    function syncDependentControls() {
      const primaryDisabled = !widenInput.checked;
      primaryWidthInput.disabled = primaryDisabled;
      setRowDisabled('primaryColumnMaxWidth', primaryDisabled);
      if (primaryDisabled) clearWidthError(primaryWidthInput);

      const leftDisabled = !forceLeftInput.checked;
      forceLeftWidthInput.disabled = leftDisabled;
      setRowDisabled('forceLeftWidth', leftDisabled);
      if (leftDisabled) clearWidthError(forceLeftWidthInput);

      const shotDisabled = !screenshotBtnInput.checked;
      for (const radio of screenshotBgRadios) radio.disabled = shotDisabled;
      setRowDisabled('screenshotBackgroundLabel', shotDisabled);
      setRowDisabled('screenshotBackground', shotDisabled);

      const selectedBg = screenshotBgRadios.find((r) => r.checked)?.value || '';
      const isNoneBg = selectedBg === 'none';
      const footerDisabled = shotDisabled || isNoneBg;
      screenshotFooterInput.disabled = footerDisabled;
      setRowDisabled('screenshotFooter', footerDisabled);
      if (footerHelperNote) footerHelperNote.hidden = !(!shotDisabled && isNoneBg);

      screenshotScaleSelect.disabled = shotDisabled;
      setRowDisabled('screenshotScale', shotDisabled);

      screenshotFormatSelect.disabled = shotDisabled;
      setRowDisabled('screenshotFormat', shotDisabled);

      const qualityDisabled = shotDisabled || screenshotFormatSelect.value === 'png';
      screenshotQualityInput.disabled = qualityDisabled;
      setRowDisabled('screenshotQuality', qualityDisabled);

      const tgPhotoDisabled = !tgBtnInput.checked;
      tgOnlyPhotoInput.disabled = tgPhotoDisabled;
      setRowDisabled('telegramOnlyWithPhoto', tgPhotoDisabled);

      updateQualityLabel();
    }

    function getFocusableElements() {
      const selector =
        'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';
      return Array.from(dialog.querySelectorAll(selector)).filter(
        (el) => !el.hidden && !el.closest('[hidden]') && !el.closest('fieldset:disabled'),
      );
    }

    let closed = false;
    function onKeyDown(e) {
      if (!overlay.isConnected) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (resetConfirmBar && !resetConfirmBar.hidden) {
          resetConfirmBar.hidden = true;
          const resetBtn = dialog.querySelector('[data-action="reset"]');
          if (resetBtn) resetBtn.focus();
          return;
        }
        closeModal(false, true);
        return;
      }
      if (e.key === 'Tab') {
        const focusables = getFocusableElements();
        if (focusables.length === 0) {
          e.preventDefault();
          dialog.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;
        if (e.shiftKey) {
          if (active === first || !dialog.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (active === last || !dialog.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    }

    function closeModal(saved = false, restoreFocus = true) {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKeyDown, true);
      if (activeModalClose === closeModal) activeModalClose = null;
      overlay.remove();
      if (!resolved) {
        resolved = true;
        if (onBotConfigComplete) onBotConfigComplete(saved);
      }
      if (restoreFocus && previousFocus && previousFocus.isConnected && typeof previousFocus.focus === 'function') {
        previousFocus.focus();
      }
    }
    activeModalClose = closeModal;

    overlay._xSuiteCleanup = () => {
      closed = true;
      document.removeEventListener('keydown', onKeyDown, true);
      if (activeModalClose === closeModal) activeModalClose = null;
      if (!resolved) {
        resolved = true;
        if (onBotConfigComplete) onBotConfigComplete(false);
      }
    };

    importFileInput.addEventListener('change', async () => {
      const file = importFileInput.files && importFileInput.files[0];
      if (!file) return;
      try {
        const rawText = await readTextFile(file);
        const result = parseAndValidateImportedConfig(rawText);
        if (!result.ok) {
          showToast(result.error, 'error');
          return;
        }
        saveConfig({ ...config, ...result.values });
        applyAllModules();
        syncDialogInputs(dialog, config);
        clearWidthError(primaryWidthInput);
        clearWidthError(forceLeftWidthInput);
        syncDependentControls();
        if (resetConfirmBar) resetConfirmBar.hidden = true;
        const msg =
          result.skippedCount > 0
            ? `已导入 ${result.importedCount} 项设置，已忽略 ${result.skippedCount} 项未知或无效键`
            : `已导入 ${result.importedCount} 项设置并立即生效`;
        showToast(msg);
      } catch (_) {
        showToast('导入失败：无法读取所选文件', 'error');
      } finally {
        importFileInput.value = '';
      }
    });

    dialog.addEventListener('change', (e) => {
      syncDependentControls();
      if (e.target === primaryWidthInput || e.target === forceLeftWidthInput) {
        validateWidthField(e.target);
      }
    });

    dialog.addEventListener('input', (e) => {
      if (e.target === screenshotQualityInput) {
        updateQualityLabel();
      } else if (e.target === primaryWidthInput || e.target === forceLeftWidthInput) {
        validateWidthField(e.target);
      }
    });

    dialog.addEventListener('click', (e) => {
      const btn = e.target instanceof Element ? e.target.closest('button[data-action]') : null;
      if (!btn) return;
      const action = btn.dataset.action;
      if (action === 'close') {
        closeModal(false, true);
        return;
      }
      if (action === 'toggle-bot-token') {
        const showing = botTokenInput.type === 'text';
        botTokenInput.type = showing ? 'password' : 'text';
        toggleTokenBtn.innerHTML = showing ? ICON_EYE : ICON_EYE_OFF;
        toggleTokenBtn.setAttribute('aria-pressed', showing ? 'false' : 'true');
        return;
      }
      if (action === 'tg-cred') {
        focusBotSection();
        return;
      }
      if (action === 'grok') {
        closeModal(false, false);
        openGrokTranslatorSettings();
        return;
      }
      if (action === 'minimal-toggle') {
        toggleMinimalReadingMode();
        return;
      }
      if (action === 'minimal-tune') {
        closeModal(false, false);
        openMinimalReadingSettings();
        return;
      }
      if (action === 'export-json') {
        exportConfigToJsonFile(config);
        return;
      }
      if (action === 'import-json') {
        importFileInput.value = '';
        importFileInput.click();
        return;
      }
      if (action === 'reset') {
        if (resetConfirmBar) {
          resetConfirmBar.hidden = false;
          if (typeof resetConfirmBar.scrollIntoView === 'function') {
            resetConfirmBar.scrollIntoView({ block: 'nearest' });
          }
          const confirmBtn = resetConfirmBar.querySelector('[data-action="reset-confirm"]');
          if (confirmBtn) confirmBtn.focus();
        }
        return;
      }
      if (action === 'reset-cancel') {
        if (resetConfirmBar) resetConfirmBar.hidden = true;
        const resetBtn = dialog.querySelector('[data-action="reset"]');
        if (resetBtn) resetBtn.focus();
        return;
      }
      if (action === 'reset-confirm') {
        saveConfig(DEFAULT_CONFIG);
        applyAllModules();
        closeModal(false, true);
        showToast('已恢复默认设置', { type: 'info' });
        return;
      }
      if (action === 'save') {
        syncDependentControls();
        if (!validateAllWidthFields()) return;
        const botCheck = validateBotCredentials(botUrlInput.value, botTokenInput.value, {
          requireConfigured: requireBotConfig,
        });
        if (!botCheck.valid) {
          showBotValidation(botCheck.message, botCheck.field);
          focusBotSection(botCheck.field);
          return;
        }
        const next = { ...config };
        for (const input of dialog.querySelectorAll('[data-key]')) {
          const key = input.dataset.key;
          if (input.type === 'checkbox') {
            next[key] = input.checked;
          } else if (input.type === 'radio') {
            if (input.checked) next[key] = input.value;
          } else if (key === 'screenshotQuality') {
            const parsed = Number.parseInt(input.value.trim(), 10);
            next[key] = Math.min(100, Math.max(50, Number.isFinite(parsed) ? parsed : 90));
          } else if (key === 'screenshotScale') {
            next[key] = Number(input.value) === 3 ? 3 : 2;
          } else {
            next[key] = input.value.trim();
          }
        }
        saveConfig(next);
        gmSet('botBaseUrl', botCheck.botBaseUrl);
        gmSet('botToken', botCheck.botToken);
        applyAllModules();
        closeModal(Boolean(botCheck.botBaseUrl && botCheck.botToken), true);
        showToast(
          requireBotConfig ? 'Bot 凭据已保存，正在推送推文...' : '设置已保存并立即生效',
          { type: 'success' },
        );
      }
    });

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeModal(false, true);
    });

    document.addEventListener('keydown', onKeyDown, true);
    overlay.appendChild(dialog);
    document.body.appendChild(overlay);
    syncMinimalSettings();
    syncDependentControls();

    if (opts.focusBotConfig) {
      focusBotSection(opts.focusField || null);
    } else {
      const initialFocusables = getFocusableElements();
      if (initialFocusables.length > 0) initialFocusables[0].focus();
      else dialog.focus();
    }
  }

  function openGrokTranslatorSettings() {
    if (document.documentElement?.dataset.xGrokTranslatorReady !== '1') {
      showToast('未检测到 X Grok Visible Translator Patch 脚本');
      return;
    }
    window.dispatchEvent(new CustomEvent('x-grok-translator:open-settings'));
  }

  function isMinimalReadingReady() {
    const html = document.documentElement;
    return Boolean(
      html &&
        (html.dataset.xMinimalReady === '1' ||
          html.hasAttribute('data-rx-userscript') ||
          html.hasAttribute('data-rx')),
    );
  }

  function isMinimalReadingActive() {
    const html = document.documentElement;
    return Boolean(html && (html.dataset.xMinimalActive === '1' || html.hasAttribute('data-rx')));
  }

  function syncMinimalSettings() {
    const dialog = document.getElementById('x-suite-settings-dialog');
    if (!dialog) return;
    const ready = isMinimalReadingReady();
    const active = isMinimalReadingActive();
    dialog.querySelector('.x-suite-layout').disabled = active;
    dialog.querySelector('[data-minimal-status]').textContent = active
      ? '当前由极简阅读管理版面。关闭极简阅读后，套件版面设置会自动恢复。'
      : '当前使用套件版面设置，保存后立即应用。';
    const toggle = dialog.querySelector('[data-action="minimal-toggle"]');
    toggle.textContent = ready
      ? (active ? '📖 关闭极简阅读' : '📖 开启极简阅读')
      : '📖 极简阅读（未安装）';
    toggle.disabled = !ready;
    dialog.querySelector('[data-action="minimal-tune"]').disabled = !ready;
  }

  function toggleMinimalReadingMode() {
    if (!isMinimalReadingReady()) {
      showToast('未检测到 X Minimal Reading Mode 脚本');
      return;
    }
    window.dispatchEvent(new CustomEvent('x-minimal:toggle'));
  }

  function openMinimalReadingSettings() {
    if (!isMinimalReadingReady()) {
      showToast('未检测到 X Minimal Reading Mode 脚本');
      return;
    }
    window.dispatchEvent(new CustomEvent('x-minimal:open-settings'));
  }

  gmMenu('⚙️ X 综合增强套件设置', () => openSettingsModal());
  gmMenu('✈️ 配置镜屿 TG Bot 参数', () => openSettingsModal({ focusBotConfig: true }));
  gmMenu('🌐 打开 Grok 翻译设置', openGrokTranslatorSettings);
  gmMenu('📖 切换极简阅读模式 (Alt+Shift+R)', toggleMinimalReadingMode);
  gmMenu('🎛️ 打开极简阅读设置 (Ctrl+K)', openMinimalReadingSettings);

  // ───────────────────────────────────────── Lifecycle
  let domInitialized = false;

  function applyAllModules() {
    applyStyles();
    syncActionBarsWithConfig();
    syncPreviewModule();
  }

  function initDom() {
    if (domInitialized || !document.body) return;
    domInitialized = true;

    applyAllModules();

    new MutationObserver(syncMinimalSettings).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-rx', 'data-rx-userscript', 'data-x-minimal-active', 'data-x-minimal-ready'],
    });

    const observer = new MutationObserver(collectPendingArticlesFromMutations);

    observer.observe(document.body, { childList: true, subtree: true });
  }

  applyStyles();

  if (document.body) {
    initDom();
  } else {
    document.addEventListener('DOMContentLoaded', initDom, { once: true });
  }
})();
