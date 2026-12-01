// ==UserScript==
// @name         X Enhancement Suite
// @name:zh-CN   X (Twitter) 综合增强套件
// @namespace    https://github.com/beckyeeky/myGMjs
// @version      1.0.5
// @description  Unified, conflict-free X/Twitter enhancements: layout controls, media filter patch, right-side hover preview, tweet screenshot button, and Jingyu Telegram Bot button (individually toggleable).
// @author       beckyeeky (incorporating X Preview by @pueka_3 and Telegram Bot button by jingyu)
// @license      MIT
// @updateURL    https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Enhancement%20Suite.user.js
// @downloadURL  https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Enhancement%20Suite.user.js
// @match        https://x.com/*
// @match        https://twitter.com/*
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

  function sanitizeCssLength(value, fallback) {
    const trimmed = String(value || '').trim();
    return /^\d+(?:\.\d+)?(?:px|vw|rem|em|%)$/.test(trimmed) ? trimmed : fallback;
  }

  // ───────────────────────────────────────── Single CSS Manager
  function buildStylesheet(cfg) {
    const rules = [];
    const primaryMax = sanitizeCssLength(cfg.primaryColumnMaxWidth, DEFAULT_CONFIG.primaryColumnMaxWidth);
    const leftWidth = sanitizeCssLength(cfg.forceLeftWidth, DEFAULT_CONFIG.forceLeftWidth);

    if (cfg.hideBanner) {
      rules.push('[role="banner"] { display: none !important; }');
    }
    if (cfg.hideSidebar) {
      rules.push('[data-testid="sidebarColumn"] { display: none !important; }');
    }
    if (cfg.hideTweetText) {
      rules.push('[data-testid="tweetText"] { display: none !important; }');
    }
    if (cfg.hideFloatingDrawers) {
      rules.push(
        '[data-testid="GrokDrawer"], [data-testid="chat-drawer-root"], [data-testid="DMDrawer"] { display: none !important; }',
      );
    }
    if (cfg.widenTimeline) {
      rules.push(`[data-testid="primaryColumn"] { max-width: ${primaryMax} !important; }`);
    }
    if (cfg.forceLeft) {
      rules.push(`
        #react-root > div,
        #react-root > div > div,
        #react-root > div > div > div {
          justify-content: flex-start !important;
          align-items: flex-start !important;
          margin-left: 0 !important;
        }
        #react-root > div > div > div > div {
          max-width: ${leftWidth} !important;
          width: ${leftWidth} !important;
          flex-shrink: 0 !important;
          margin-left: 0 !important;
        }
      `);
    }
    if (cfg.mediaFilterButtonStyle) {
      rules.push(`
        nav[role="navigation"] > button:first-child {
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
        nav[role="navigation"] > button:first-child:hover {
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
        .${SCREENSHOT_BTN_CLASS}[data-busy="1"] {
          opacity: 0.5;
          pointer-events: none;
        }
        .tm-screenshot-capture * {
          -webkit-font-smoothing: antialiased !important;
          -moz-osx-font-smoothing: grayscale !important;
          text-rendering: optimizeLegibility !important;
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
          z-index: 999999;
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
        z-index: 9999999;
        background: rgba(0, 0, 0, 0.55);
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      }
      #x-suite-settings-dialog {
        width: 440px;
        max-width: calc(100vw - 32px);
        max-height: 85vh;
        overflow-y: auto;
        background: #15202b;
        color: #f7f9f9;
        border: 1px solid #38444d;
        border-radius: 16px;
        padding: 20px 22px;
        box-shadow: 0 12px 36px rgba(0, 0, 0, 0.45);
      }
      #x-suite-settings-dialog h2 {
        margin: 0 0 4px;
        font-size: 18px;
      }
      #x-suite-settings-dialog .x-suite-sub {
        font-size: 12px;
        color: #8b98a5;
        margin-bottom: 14px;
      }
      #x-suite-settings-dialog .x-suite-group {
        border-top: 1px solid #2f3336;
        padding-top: 10px;
        margin-top: 10px;
      }
      #x-suite-settings-dialog .x-suite-group-title {
        font-size: 12px;
        font-weight: 700;
        color: #1d9bf0;
        margin-bottom: 6px;
        text-transform: uppercase;
      }
      #x-suite-settings-dialog label.x-suite-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 6px 0;
        font-size: 14px;
        cursor: pointer;
      }
      #x-suite-settings-dialog input[type="text"],
      #x-suite-settings-dialog select {
        width: 120px;
        padding: 4px 8px;
        border-radius: 6px;
        border: 1px solid #38444d;
        background: #0f1419;
        color: #f7f9f9;
        font-size: 13px;
      }
      #x-suite-settings-dialog .x-suite-actions {
        display: flex;
        gap: 8px;
        margin-top: 16px;
        flex-wrap: wrap;
      }
      #x-suite-settings-dialog button {
        padding: 8px 14px;
        border-radius: 9999px;
        border: 1px solid #38444d;
        background: transparent;
        color: #f7f9f9;
        cursor: pointer;
        font-size: 13px;
        font-weight: 600;
      }
      #x-suite-settings-dialog button.primary {
        background: #1d9bf0;
        border-color: #1d9bf0;
        color: #fff;
      }
      #x-suite-toast {
        position: fixed;
        bottom: 32px;
        left: 50%;
        transform: translateX(-50%);
        z-index: 10000000;
        background: #1d9bf0;
        color: #fff;
        padding: 10px 18px;
        border-radius: 9999px;
        font-size: 13px;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        box-shadow: 0 4px 16px rgba(29, 155, 240, 0.4);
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

  function showToast(message) {
    if (!document.body) return;
    document.getElementById('x-suite-toast')?.remove();
    const toast = document.createElement('div');
    toast.id = 'x-suite-toast';
    toast.textContent = message;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 2500);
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

  function downloadBlob(blob, extension = 'jpg') {
    if (!blob) throw new Error('Canvas blob generation failed');
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `tweet-${Date.now()}.${extension}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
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

  function getBackdropStyle(preset, dark, cardBg) {
    switch (preset) {
      case 'none':
        return {
          outerFallback: cardBg,
          gradientStops: null,
          cardBorderColor: null,
          outerPad: 20,
          cardPadX: 0,
          cardPadY: 0,
          cardRadius: 0,
        };
      case 'minimal':
        return dark
          ? {
              outerFallback: '#16181c',
              gradientStops: null,
              cardBorderColor: 'rgba(255, 255, 255, 0.14)',
              outerPad: 32,
              cardPadX: 20,
              cardPadY: 16,
              cardRadius: 16,
            }
          : {
              outerFallback: '#eff3f4',
              gradientStops: null,
              cardBorderColor: 'rgba(15, 20, 25, 0.08)',
              outerPad: 32,
              cardPadX: 20,
              cardPadY: 16,
              cardRadius: 16,
            };
      case 'sunset':
        return dark
          ? {
              outerFallback: '#2d1b4e',
              gradientStops: [
                [0, '#2d1b4e'],
                [0.55, '#6b2152'],
                [1, '#9a3d37'],
              ],
              cardBorderColor: 'rgba(255, 255, 255, 0.16)',
              outerPad: 36,
              cardPadX: 20,
              cardPadY: 16,
              cardRadius: 16,
            }
          : {
              outerFallback: '#fde8e8',
              gradientStops: [
                [0, '#fde8e8'],
                [0.5, '#fce7f3'],
                [1, '#e0e7ff'],
              ],
              cardBorderColor: 'rgba(15, 20, 25, 0.08)',
              outerPad: 36,
              cardPadX: 20,
              cardPadY: 16,
              cardRadius: 16,
            };
      case 'x-gradient':
      default:
        return dark
          ? {
              outerFallback: '#0f233c',
              gradientStops: [
                [0, '#0f233c'],
                [0.52, '#1b365d'],
                [1, '#234e70'],
              ],
              cardBorderColor: 'rgba(255, 255, 255, 0.16)',
              outerPad: 36,
              cardPadX: 20,
              cardPadY: 16,
              cardRadius: 16,
            }
          : {
              outerFallback: '#e8f4fd',
              gradientStops: [
                [0, '#e8f4fd'],
                [0.55, '#eef2ff'],
                [1, '#f3e8ff'],
              ],
              cardBorderColor: 'rgba(15, 20, 25, 0.08)',
              outerPad: 36,
              cardPadX: 20,
              cardPadY: 16,
              cardRadius: 16,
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

  async function inlineExternalAssets(root) {
    const tasks = [];

    for (const img of root.querySelectorAll('img')) {
      img.removeAttribute('srcset');
      const rawSrc = img.getAttribute('src') || img.src || '';
      if (!/^https?:\/\//i.test(rawSrc)) continue;
      tasks.push(
        fetchAsDataUrl(rawSrc).then((dataUrl) => {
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
        Promise.all(matches.map((m) => fetchAsDataUrl(m[2]))).then((urls) => {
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

  async function renderTweetViaForeignObject(tweetContainer, backgroundColor) {
    const backdrop = getBackdropStyle(
      config.screenshotBackground,
      isDarkColor(backgroundColor),
      backgroundColor,
    );
    const rect = tweetContainer.getBoundingClientRect();
    const articleWidth = Math.max(1, Math.round(rect.width || tweetContainer.offsetWidth || 600));
    const actionGroup = findPrimaryActionGroup(tweetContainer);
    const groupHeight = actionGroup ? Math.round(actionGroup.getBoundingClientRect().height || 0) : 0;
    const rawHeight = Math.round(rect.height || tweetContainer.offsetHeight || 400);
    const articleHeight = Math.max(80, rawHeight - groupHeight);

    const clone = tweetContainer.cloneNode(true);
    inlineComputedStyles(tweetContainer, clone);

    clone
      .querySelectorAll(`[role="group"], .${SCREENSHOT_BTN_CLASS}, .${TG_WRAP_CLASS}, [data-screenshot-ignore="1"]`)
      .forEach((el) => el.remove());

    clone.style.margin = '0';
    clone.style.position = 'static';
    clone.style.transform = 'none';
    clone.style.width = `${articleWidth}px`;
    clone.style.height = 'auto';
    clone.style.backgroundColor = backgroundColor;
    clone.style.backgroundImage = 'none';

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
    const svgXml =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${articleWidth}" height="${articleHeight}">` +
      `<foreignObject x="0" y="0" width="100%" height="100%">${serialized}</foreignObject>` +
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

    const scale = Math.min(window.devicePixelRatio || 2, 3);
    const rawCanvas = document.createElement('canvas');
    rawCanvas.width = Math.round(articleWidth * scale);
    rawCanvas.height = Math.round(articleHeight * scale);
    const ctx = rawCanvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.scale(scale, scale);
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, articleWidth, articleHeight);
    ctx.drawImage(svgImage, 0, 0, articleWidth, articleHeight);

    return compositeBackdropCanvas(rawCanvas, backdrop, backgroundColor, scale);
  }

  function compositeBackdropCanvas(rawCanvas, backdrop, cardBg, scale) {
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
    const cardW = innerW + backdrop.cardPadX * 2;
    const cardH = innerH + backdrop.cardPadY * 2;
    const totalW = cardW + backdrop.outerPad * 2;
    const totalH = cardH + backdrop.outerPad * 2;

    const out = document.createElement('canvas');
    out.width = Math.round(totalW * scale);
    out.height = Math.round(totalH * scale);
    const ctx = out.getContext('2d');
    if (!ctx) return rawCanvas;

    ctx.scale(scale, scale);
    if (backdrop.gradientStops) {
      const grad = ctx.createLinearGradient(0, 0, totalW, totalH);
      for (const [stop, color] of backdrop.gradientStops) grad.addColorStop(stop, color);
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = backdrop.outerFallback;
    }
    ctx.fillRect(0, 0, totalW, totalH);

    const x = backdrop.outerPad;
    const y = backdrop.outerPad;
    const r = backdrop.cardRadius;

    if (r > 0) {
      ctx.save();
      ctx.shadowColor = isDarkColor(cardBg) ? 'rgba(0, 0, 0, 0.45)' : 'rgba(15, 20, 25, 0.12)';
      ctx.shadowBlur = 32;
      ctx.shadowOffsetY = 12;
      ctx.fillStyle = cardBg;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(x, y, cardW, cardH, r);
      } else {
        ctx.rect(x, y, cardW, cardH);
      }
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.beginPath();
    if (r > 0 && typeof ctx.roundRect === 'function') {
      ctx.roundRect(x, y, cardW, cardH, r);
    } else {
      ctx.rect(x, y, cardW, cardH);
    }
    ctx.clip();
    ctx.fillStyle = cardBg;
    ctx.fillRect(x, y, cardW, cardH);
    ctx.drawImage(rawCanvas, x + backdrop.cardPadX, y + backdrop.cardPadY, innerW, innerH);
    ctx.restore();

    if (backdrop.cardBorderColor) {
      ctx.save();
      ctx.strokeStyle = backdrop.cardBorderColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (r > 0 && typeof ctx.roundRect === 'function') {
        ctx.roundRect(x + 0.5, y + 0.5, cardW - 1, cardH - 1, r);
      } else {
        ctx.rect(x + 0.5, y + 0.5, cardW - 1, cardH - 1);
      }
      ctx.stroke();
      ctx.restore();
    }

    return out;
  }

  async function renderTweetViaHtml2Canvas(renderer, tweetContainer, backgroundColor) {
    let captureContainer = null;
    try {
      captureContainer = document.createElement('div');
      captureContainer.className = 'tm-screenshot-capture';
      captureContainer.style.cssText = `
        position: fixed;
        left: -99999px;
        top: 0;
        padding: 20px;
        background: ${backgroundColor};
        width: ${tweetContainer.offsetWidth}px;
        z-index: -1;
      `;

      const clone = tweetContainer.cloneNode(true);
      clone.style.backgroundColor = backgroundColor;
      captureContainer.appendChild(clone);
      document.body.appendChild(captureContainer);

      clone
        .querySelectorAll(`[role="group"], .${SCREENSHOT_BTN_CLASS}, .${TG_WRAP_CLASS}`)
        .forEach((el) => el.remove());

      await waitForImages(clone);

      const scale = Math.min(window.devicePixelRatio || 2, 3);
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
      const backdrop = getBackdropStyle(
        config.screenshotBackground,
        isDarkColor(backgroundColor),
        backgroundColor,
      );
      return compositeBackdropCanvas(rawCanvas, backdrop, backgroundColor, scale);
    } finally {
      captureContainer?.parentNode?.removeChild(captureContainer);
      document.querySelectorAll('.html2canvas-container').forEach((el) => el.remove());
    }
  }

  async function captureTweet(button, buttonGroup) {
    const tweetContainer = buttonGroup.closest('article');
    if (!tweetContainer) return;

    const renderer = resolveHtml2Canvas();
    const preferForeignObject =
      /Firefox\//i.test(navigator.userAgent || '') && typeof GM_xmlhttpRequest === 'function';

    if (!preferForeignObject && !renderer && typeof GM_xmlhttpRequest !== 'function') {
      window.alert('截图库 html2canvas 尚未加载完成，请稍后重试');
      return;
    }

    const backgroundColor = detectOpaqueBackground(tweetContainer);

    button.dataset.busy = '1';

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
      downloadBlob(blob, ext);
    } catch (error) {
      console.error('[X Enhancement Suite] Screenshot failed:', error);
      window.alert('截图失败，请刷新页面后重试');
    } finally {
      delete button.dataset.busy;
    }
  }

  function createScreenshotButton(buttonGroup) {
    const container = document.createElement('div');
    container.className = SCREENSHOT_WRAP_CLASS;
    container.dataset.screenshotIgnore = '1';

    const button = document.createElement('button');
    button.className = SCREENSHOT_BTN_CLASS;
    button.type = 'button';
    button.setAttribute('aria-label', '截图');
    button.title = '截图保存推文';
    button.dataset.screenshotIgnore = '1';
    button.innerHTML = `
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <path fill="currentColor" d="M14.12 4l1.83 2H20v12H4V6h4.05l1.83-2h4.24M15 2H9L7.17 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2h-3.17L15 2zm-3 7c1.65 0 3 1.35 3 3s-1.35 3-3 3-3-1.35-3-3 1.35-3 3-3m0-2c-2.76 0-5 2.24-5 5s2.24 5 5 5 5-2.24 5-5-2.24-5-5-5z"></path>
      </svg>
    `;

    button.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (button.dataset.busy === '1') return;
      await captureTweet(button, buttonGroup);
    });

    container.appendChild(button);
    return container;
  }

  // ───────────────────────────────────────── Telegram Bot Module
  const ICON_PLANE =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21.944 2.486a1.25 1.25 0 0 0-1.353-.197L2.31 10.172a1.25 1.25 0 0 0 .105 2.34l4.757 1.486 1.83 5.716a1.25 1.25 0 0 0 2.099.483l2.688-2.753 4.823 3.553a1.25 1.25 0 0 0 1.964-.735l2.75-16.25a1.25 1.25 0 0 0-.382-1.526zM9.22 13.33l8.613-5.887-6.826 7.314-.673 2.753-.967-3.021-.147-1.159z"/></svg>';
  const ICON_LOADING =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 0 10 10h-2a8 8 0 1 1-8-8V2z"/></svg>';
  const ICON_DONE =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.64 18.952l-5.55-4.861 1.317-1.504 3.951 3.459 8.459-10.948L19.4 6.32 9.64 18.952z"/></svg>';

  function getBotConfig() {
    return {
      botBaseUrl: String(gmGet('botBaseUrl', '') || '').trim().replace(/\/+$/, ''),
      botToken: String(gmGet('botToken', '') || '').trim(),
    };
  }

  function promptBotConfig() {
    const current = getBotConfig();
    const botBaseUrl = window.prompt(
      '1/2 请输入 Bot Worker 地址（例如 https://jingyu-telegram-bot.xxx.workers.dev）：',
      current.botBaseUrl,
    );
    if (botBaseUrl === null) return false;

    const botToken = window.prompt(
      '2/2 请输入在 TG 私聊 Bot 发送 /tagrule token 获取的凭据（mi_tag_...）：',
      current.botToken,
    );
    if (botToken === null) return false;

    gmSet('botBaseUrl', botBaseUrl.trim().replace(/\/+$/, ''));
    gmSet('botToken', botToken.trim());
    return true;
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

  function sendToBot(tweetUrl) {
    return new Promise((resolve, reject) => {
      let botCfg = getBotConfig();
      if (!botCfg.botBaseUrl || !botCfg.botToken) {
        if (!promptBotConfig()) {
          reject(new Error('已取消配置'));
          return;
        }
        botCfg = getBotConfig();
      }
      if (!botCfg.botBaseUrl || !botCfg.botToken) {
        reject(new Error('Bot 配置不完整，请在油猴菜单中重新设置'));
        return;
      }
      if (typeof GM_xmlhttpRequest !== 'function') {
        reject(new Error('GM_xmlhttpRequest 不可用'));
        return;
      }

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
            reject(
              new Error('凭据无效或已过期/撤销 (401)，请在 TG 私聊发送 /tagrule token 获取新凭据并在油猴菜单更新'),
            );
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
        window.alert('未能从该推文中提取到链接');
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
      } catch (err) {
        btn.dataset.state = 'error';
        btn.innerHTML = ICON_PLANE;
        const msg = err instanceof Error ? err.message : String(err);
        btn.title = `发送失败：${msg}`;
        console.error('[jingyu-tg-bot]', err);
        window.alert(`发送到 Telegram Bot 失败：${msg}`);
      }
    });

    wrap.appendChild(btn);
    return wrap;
  }

  // ───────────────────────────────────────── Shared Tweet Action-Bar Injector
  function findPrimaryActionGroup(article) {
    const groups = article.querySelectorAll('[role="group"]');
    for (const group of groups) {
      if (group.closest('article') === article) return group;
    }
    return null;
  }

  function enhanceArticle(article) {
    if (!(article instanceof HTMLElement)) return;
    const actionGroup = findPrimaryActionGroup(article);
    if (!actionGroup) return;

    if (config.screenshotButton && !actionGroup.querySelector(`.${SCREENSHOT_BTN_CLASS}`)) {
      actionGroup.appendChild(createScreenshotButton(actionGroup));
    }

    if (
      config.telegramBotButton &&
      !actionGroup.querySelector(`.${TG_BTN_CLASS}`) &&
      (!config.telegramOnlyWithPhoto || article.querySelector('[data-testid="tweetPhoto"]'))
    ) {
      actionGroup.appendChild(createTelegramButton(article, actionGroup));
    }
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
    if (!config.screenshotButton) {
      document.querySelectorAll(`.${SCREENSHOT_WRAP_CLASS}`).forEach((el) => el.remove());
    }
    if (!config.telegramBotButton) {
      document.querySelectorAll(`.${TG_WRAP_CLASS}`).forEach((el) => el.remove());
    } else if (config.telegramOnlyWithPhoto) {
      document.querySelectorAll(`.${TG_WRAP_CLASS}`).forEach((el) => {
        const article = el.closest('article');
        if (article && !article.querySelector('[data-testid="tweetPhoto"]')) el.remove();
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
  function openSettingsModal() {
    if (!document.body) return;
    document.getElementById('x-suite-settings-overlay')?.remove();

    const overlay = document.createElement('div');
    overlay.id = 'x-suite-settings-overlay';

    const dialog = document.createElement('div');
    dialog.id = 'x-suite-settings-dialog';

    dialog.innerHTML = `
      <h2>X Enhancement Suite 设置</h2>
      <div class="x-suite-sub">模块化开关即时生效 · 保存后持久记住</div>

      <div class="x-suite-group">
        <div class="x-suite-group-title">版面与样式</div>
        <label class="x-suite-row">
          <span>加宽时间线主列 (primaryColumn)</span>
          <input type="checkbox" data-key="widenTimeline">
        </label>
        <label class="x-suite-row">
          <span>主列最大宽度</span>
          <input type="text" data-key="primaryColumnMaxWidth">
        </label>
        <label class="x-suite-row">
          <span>页面强制靠左 (Force Left)</span>
          <input type="checkbox" data-key="forceLeft">
        </label>
        <label class="x-suite-row">
          <span>靠左内容总宽度</span>
          <input type="text" data-key="forceLeftWidth">
        </label>
        <label class="x-suite-row">
          <span>隐藏右侧栏 (sidebarColumn)</span>
          <input type="checkbox" data-key="hideSidebar">
        </label>
        <label class="x-suite-row">
          <span>隐藏左侧导航栏 (banner)</span>
          <input type="checkbox" data-key="hideBanner">
        </label>
        <label class="x-suite-row">
          <span>隐藏推文正文 (tweetText)</span>
          <input type="checkbox" data-key="hideTweetText">
        </label>
        <label class="x-suite-row">
          <span>隐藏右下角浮窗按钮 (Grok / 聊天)</span>
          <input type="checkbox" data-key="hideFloatingDrawers">
        </label>
        <label class="x-suite-row">
          <span>美化第三方媒体过滤按钮</span>
          <input type="checkbox" data-key="mediaFilterButtonStyle">
        </label>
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
        <label class="x-suite-row">
          <span>截图背景风格</span>
          <select data-key="screenshotBackground">
            <option value="x-gradient">X 主题渐变卡片</option>
            <option value="minimal">极简纯色衬底</option>
            <option value="sunset">晚霞渐变卡片</option>
            <option value="none">无卡片边框</option>
          </select>
        </label>
        <label class="x-suite-row">
          <span>截图格式</span>
          <select data-key="screenshotFormat">
            <option value="jpeg">JPG（推荐）</option>
            <option value="png">PNG（无损）</option>
          </select>
        </label>
        <label class="x-suite-row">
          <span>JPG 质量 (50-100)</span>
          <input type="text" data-key="screenshotQuality">
        </label>
        <label class="x-suite-row">
          <span>镜屿 Telegram Bot 一键发送按钮</span>
          <input type="checkbox" data-key="telegramBotButton">
        </label>
        <label class="x-suite-row">
          <span>仅在含图片的推文显示 TG 按钮</span>
          <input type="checkbox" data-key="telegramOnlyWithPhoto">
        </label>
      </div>

      <div class="x-suite-actions">
        <button type="button" class="primary" data-action="save">保存并应用</button>
        <button type="button" data-action="tg-cred">配置 TG Bot 凭据</button>
        <button type="button" data-action="grok">Grok 翻译设置</button>
        <button type="button" data-action="reset">恢复默认</button>
        <button type="button" data-action="close">关闭</button>
      </div>
    `;

    for (const input of dialog.querySelectorAll('[data-key]')) {
      const key = input.dataset.key;
      if (input.type === 'checkbox') input.checked = Boolean(config[key]);
      else input.value = String(config[key] ?? '');
    }

    dialog.addEventListener('click', (e) => {
      const btn = e.target instanceof Element ? e.target.closest('button[data-action]') : null;
      if (!btn) return;
      const action = btn.dataset.action;
      if (action === 'close') {
        overlay.remove();
        return;
      }
      if (action === 'tg-cred') {
        promptBotConfig();
        return;
      }
      if (action === 'grok') {
        overlay.remove();
        openGrokTranslatorSettings();
        return;
      }
      if (action === 'reset') {
        saveConfig(DEFAULT_CONFIG);
        applyAllModules();
        overlay.remove();
        showToast('已恢复默认设置');
        return;
      }
      if (action === 'save') {
        const next = { ...config };
        for (const input of dialog.querySelectorAll('[data-key]')) {
          const key = input.dataset.key;
          if (input.type === 'checkbox') {
            next[key] = input.checked;
          } else if (key === 'screenshotQuality') {
            const parsed = Number.parseInt(input.value.trim(), 10);
            next[key] = Math.min(100, Math.max(50, Number.isFinite(parsed) ? parsed : 90));
          } else {
            next[key] = input.value.trim();
          }
        }
        saveConfig(next);
        applyAllModules();
        overlay.remove();
        showToast('设置已保存并立即生效');
      }
    });

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) overlay.remove();
    });

    overlay.appendChild(dialog);
    document.body.appendChild(overlay);
  }

  function openGrokTranslatorSettings() {
    if (document.documentElement?.dataset.xGrokTranslatorReady !== '1') {
      showToast('未检测到 X Grok Visible Translator Patch 脚本');
      return;
    }
    window.dispatchEvent(new CustomEvent('x-grok-translator:open-settings'));
  }

  gmMenu('⚙️ X 综合增强套件设置', openSettingsModal);
  gmMenu('✈️ 配置镜屿 TG Bot 参数', promptBotConfig);
  gmMenu('🌐 打开 Grok 翻译设置', openGrokTranslatorSettings);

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

    const observer = new MutationObserver((mutations) => {
      if (!config.screenshotButton && !config.telegramBotButton) return;
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (node.nodeType === 1) scanActionBars(node);
        }
      }
    });

    observer.observe(document.body, { childList: true, subtree: true });
  }

  applyStyles();

  if (document.body) {
    initDom();
  } else {
    document.addEventListener('DOMContentLoaded', initDom, { once: true });
  }
})();
