// ==UserScript==
// @name         Threads Jingyu Telegram Bot
// @name:zh-CN   Threads 一键发送到镜屿 Telegram Bot
// @namespace    https://github.com/beckyeeky/myGMjs
// @version      1.1.0
// @description  在 Threads 串文底部操作栏增加镜屿 Telegram Bot 一键发送按钮，支持通过设置面板自动读取或手动填写 Cookie 以供 Bot 解析图片。
// @author       beckyeeky (adapted from jingyu's X Telegram Bot userscript)
// @license      MIT
// @homepageURL  https://github.com/beckyeeky/myGMjs
// @supportURL   https://github.com/beckyeeky/myGMjs/issues
// @updateURL    https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Threads%20Jingyu%20Telegram%20Bot.user.js
// @downloadURL  https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Threads%20Jingyu%20Telegram%20Bot.user.js
// @match        https://www.threads.com/*
// @match        https://threads.com/*
// @match        https://www.threads.net/*
// @match        https://threads.net/*
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_cookie
// @connect      *
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  const CONFIG_KEY = 'threads_jy_tg_config_v1';
  const STYLE_ID = 'jy-threads-tg-style';
  const OVERLAY_ID = 'jy-threads-tg-overlay';
  const DIALOG_ID = 'jy-threads-tg-dialog';
  const TOAST_ID = 'jy-threads-tg-toast';
  const WRAP_CLASS = 'jy-threads-tg-wrap';
  const BTN_CLASS = 'jy-threads-tg-btn';

  const DEFAULT_CONFIG = {
    botBaseUrl: '',
    botToken: '',
    endpointPath: '/v1/threads-push',
    threadsCookie: '',
    autoRefreshCookie: true,
    requireCookie: true,
    includeMediaPayload: true,
    onlyWithPhoto: false,
  };

  const ICON_PLANE =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21.944 2.486a1.25 1.25 0 0 0-1.353-.197L2.31 10.172a1.25 1.25 0 0 0 .105 2.34l4.757 1.486 1.83 5.716a1.25 1.25 0 0 0 2.099.483l2.688-2.753 4.823 3.553a1.25 1.25 0 0 0 1.964-.735l2.75-16.25a1.25 1.25 0 0 0-.382-1.526zM9.22 13.33l8.613-5.887-6.826 7.314-.673 2.753-.967-3.021-.147-1.159z"/></svg>';
  const ICON_LOADING =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 0 10 10h-2a8 8 0 1 1-8-8V2z"/></svg>';
  const ICON_DONE =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.64 18.952l-5.55-4.861 1.317-1.504 3.951 3.459 8.459-10.948L19.4 6.32 9.64 18.952z"/></svg>';

  const ACTION_PATTERNS = {
    like: /^(?:like|unlike|表示心动|取消心动|赞|讚|取消讚|いいね|좋아요|me gusta|j'aime|gefällt mir)$/i,
    reply: /^(?:reply|回复|回覆|返信|답글|responder|répondre|antworten)$/i,
    repost: /^(?:repost|remove|转发|轉發|再投稿|리포스트|volver a publicar|republier)$/i,
    share: /^(?:share|分享|シェア|공유|compartir|partager|teilen)$/i,
  };

  let toastTimer = null;
  let rescanTimer = null;
  let activeModalCleanup = null;
  const pendingRoots = new Set();
  const injectedWrappers = new WeakMap();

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

  function normalizeBaseUrl(raw) {
    return String(raw || '').trim().replace(/\/+$/, '');
  }

  function normalizeEndpointPath(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return DEFAULT_CONFIG.endpointPath;
    return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  }

  /**
   * Normalize cookie text pasted as HTTP `Cookie:` header, Cookie-Editor JSON,
   * or Netscape `cookies.txt` into a clean `k=v; k2=v2` header string.
   */
  function normalizeCookieInput(raw) {
    const text = String(raw || '').trim();
    if (!text) return '';

    const entries = [];
    const pushPair = (name, value) => {
      const cleanName = String(name || '').replace(/[\r\n;=]/g, '').trim();
      if (!cleanName || /[\x00-\x1f\x7f]/.test(cleanName)) return;
      const cleanVal = String(value ?? '').replace(/[\r\n]/g, '').trim();
      entries.push([cleanName, cleanVal]);
    };

    if (text.startsWith('[') || text.startsWith('{')) {
      try {
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (item && typeof item === 'object' && 'name' in item) {
              pushPair(item.name, item.value);
            }
          }
          return mergeCookieEntries(entries);
        }
        if (parsed && typeof parsed === 'object') {
          for (const [k, v] of Object.entries(parsed)) {
            if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
              pushPair(k, String(v));
            }
          }
          return mergeCookieEntries(entries);
        }
      } catch (_) {}
    }

    const lines = text.split(/\r?\n/);
    const isNetscape = lines.some((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) return false;
      const cols = trimmed.split('\t');
      return cols.length >= 7 && /^(?:TRUE|FALSE)$/i.test(cols[1].trim());
    });

    if (isNetscape) {
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const cols = line.split('\t');
        if (cols.length >= 7) {
          pushPair(cols[5], cols[6]);
        }
      }
      return mergeCookieEntries(entries);
    }

    const unfolded = lines
      .map((l) => l.trim())
      .filter(Boolean)
      .join('; ')
      .replace(/^cookie\s*:\s*/i, '');

    for (const part of unfolded.split(';')) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx <= 0) continue;
      pushPair(trimmed.slice(0, eqIdx), trimmed.slice(eqIdx + 1));
    }

    return mergeCookieEntries(entries);
  }

  function mergeCookieEntries(entries) {
    const map = new Map();
    for (const [name, value] of entries) {
      map.set(name, value);
    }
    const out = [];
    for (const [name, value] of map.entries()) {
      out.push(`${name}=${value}`);
    }
    return out.join('; ');
  }

  function inspectCookieString(raw) {
    const cookieString = normalizeCookieInput(raw);
    const map = new Map();
    if (cookieString) {
      for (const part of cookieString.split(';')) {
        const idx = part.indexOf('=');
        if (idx <= 0) continue;
        const k = part.slice(0, idx).trim();
        const v = part.slice(idx + 1).trim();
        map.set(k.toLowerCase(), { name: k, value: v });
      }
    }
    const sessionEntry = map.get('sessionid');
    const csrfEntry = map.get('csrftoken');
    const dsUserEntry = map.get('ds_user_id');
    return {
      cookieString,
      count: map.size,
      names: Array.from(map.values()).map((entry) => entry.name),
      hasSessionId: Boolean(sessionEntry && sessionEntry.value),
      hasCsrfToken: Boolean(csrfEntry && csrfEntry.value),
      hasDsUserId: Boolean(dsUserEntry && dsUserEntry.value),
    };
  }

  function normalizeConfig(raw) {
    const merged = { ...DEFAULT_CONFIG, ...(raw && typeof raw === 'object' ? raw : {}) };
    return {
      botBaseUrl: normalizeBaseUrl(merged.botBaseUrl),
      botToken: String(merged.botToken || '').trim(),
      endpointPath: normalizeEndpointPath(merged.endpointPath),
      threadsCookie: normalizeCookieInput(merged.threadsCookie),
      autoRefreshCookie: Boolean(merged.autoRefreshCookie),
      requireCookie: Boolean(merged.requireCookie),
      includeMediaPayload: Boolean(merged.includeMediaPayload),
      onlyWithPhoto: Boolean(merged.onlyWithPhoto),
    };
  }

  function loadConfig() {
    return normalizeConfig(gmGet(CONFIG_KEY, null));
  }

  let config = loadConfig();

  function saveConfig(next) {
    config = normalizeConfig(next);
    gmSet(CONFIG_KEY, config);
    return config;
  }

  function getGmCookieListFn() {
    try {
      if (typeof GM_cookie !== 'undefined' && GM_cookie && typeof GM_cookie.list === 'function') {
        return GM_cookie.list.bind(GM_cookie);
      }
    } catch (_) {}
    try {
      if (typeof GM !== 'undefined' && GM && GM.cookie && typeof GM.cookie.list === 'function') {
        return GM.cookie.list.bind(GM.cookie);
      }
    } catch (_) {}
    return null;
  }

  function queryGmCookieOrigin(listFn, url) {
    return new Promise((resolve) => {
      let settled = false;
      const done = (cookies, err) => {
        if (settled) return;
        settled = true;
        resolve({
          cookies: Array.isArray(cookies) ? cookies : [],
          error: err ? String(err.message || err) : '',
        });
      };
      const timer = setTimeout(() => done([], 'GM_cookie.list 超时'), 2500);
      try {
        const ret = listFn({ url }, (cookies, err) => {
          clearTimeout(timer);
          done(cookies, err);
        });
        if (ret && typeof ret.then === 'function') {
          ret.then(
            (cookies) => {
              clearTimeout(timer);
              done(cookies, '');
            },
            (err) => {
              clearTimeout(timer);
              done([], err);
            },
          );
        }
      } catch (err) {
        clearTimeout(timer);
        done([], err);
      }
    });
  }

  function getCandidateCookieOrigins() {
    const origin = window.location.origin;
    const host = window.location.hostname.toLowerCase();
    const list = [origin];
    if (host.endsWith('threads.com')) {
      for (const candidate of ['https://www.threads.com', 'https://threads.com']) {
        if (!list.includes(candidate)) list.push(candidate);
      }
    } else if (host.endsWith('threads.net')) {
      for (const candidate of ['https://www.threads.net', 'https://threads.net']) {
        if (!list.includes(candidate)) list.push(candidate);
      }
    }
    return list;
  }

  /**
   * Read live browser cookies via GM_cookie.list (captures HttpOnly sessionid)
   * and merge with document.cookie as fallback.
   */
  async function readBrowserCookies() {
    const docCookie = normalizeCookieInput(document.cookie || '');
    const listFn = getGmCookieListFn();
    if (!listFn) {
      const info = inspectCookieString(docCookie);
      return {
        ...info,
        source: info.count > 0 ? 'document_cookie' : 'none',
        error: '',
      };
    }

    const origins = getCandidateCookieOrigins();
    const collected = [];
    let lastError = '';

    // Query sibling origins first if needed so current origin wins during merge.
    const primaryRes = await queryGmCookieOrigin(listFn, origins[0]);
    if (primaryRes.error) lastError = primaryRes.error;
    const primaryEntries = primaryRes.cookies
      .filter((c) => c && typeof c.name === 'string' && c.name.trim())
      .map((c) => [c.name, String(c.value ?? '')]);
    const primaryCheck = inspectCookieString(mergeCookieEntries(primaryEntries));

    if (!primaryCheck.hasSessionId && origins.length > 1) {
      for (let i = 1; i < origins.length; i += 1) {
        const altRes = await queryGmCookieOrigin(listFn, origins[i]);
        if (altRes.error && !lastError) lastError = altRes.error;
        if (altRes.cookies.length > 0) {
          collected.push(...altRes.cookies);
        }
      }
    }
    collected.push(...primaryRes.cookies);

    const gmEntries = collected
      .filter((c) => c && typeof c.name === 'string' && c.name.trim())
      .map((c) => [c.name, String(c.value ?? '')]);
    const gmStr = mergeCookieEntries(gmEntries);

    // Merge document.cookie underneath GM_cookie so GM_cookie values win on collisions.
    const combinedEntries = [];
    if (docCookie) {
      for (const part of docCookie.split(';')) {
        const idx = part.indexOf('=');
        if (idx > 0) combinedEntries.push([part.slice(0, idx).trim(), part.slice(idx + 1).trim()]);
      }
    }
    for (const entry of gmEntries) {
      combinedEntries.push(entry);
    }

    const merged = mergeCookieEntries(combinedEntries);
    const info = inspectCookieString(merged);
    const source = gmStr ? 'gm_cookie' : info.count > 0 ? 'document_cookie' : 'none';
    return {
      ...info,
      source,
      error: lastError,
    };
  }

  // ───────────────────────────────────────── Threads DOM Parsing

  function isOwnedByPost(el, postEl) {
    if (!el || !postEl) return false;
    const owner = typeof el.closest === 'function'
      ? el.closest('[data-pressable-container="true"]')
      : null;
    if (!owner) return postEl.contains(el);
    return owner === postEl;
  }

  function parsePostPathname(pathname) {
    const userPostMatch = /^\/@([^/?#]+)\/post\/([A-Za-z0-9_-]+)/.exec(pathname || '');
    if (userPostMatch) {
      return `https://www.threads.com/@${userPostMatch[1]}/post/${userPostMatch[2]}`;
    }
    const shortMatch = /^\/t\/([A-Za-z0-9_-]+)/.exec(pathname || '');
    if (shortMatch) {
      return `https://www.threads.com/t/${shortMatch[1]}`;
    }
    return null;
  }

  function extractPostUrl(postEl) {
    const anchors = postEl.querySelectorAll('a[href]');
    for (const anchor of anchors) {
      if (!isOwnedByPost(anchor, postEl)) continue;
      if (!anchor.querySelector('time')) continue;
      const href = anchor.getAttribute('href') || '';
      try {
        const parsed = new URL(href, window.location.origin);
        const canonical = parsePostPathname(parsed.pathname);
        if (canonical) return canonical;
      } catch (_) {}
    }

    for (const anchor of anchors) {
      if (!isOwnedByPost(anchor, postEl)) continue;
      const href = anchor.getAttribute('href') || '';
      if (!href.includes('/post/') && !href.startsWith('/t/')) continue;
      try {
        const parsed = new URL(href, window.location.origin);
        const canonical = parsePostPathname(parsed.pathname);
        if (canonical) return canonical;
      } catch (_) {}
    }

    const pageCanonical = parsePostPathname(window.location.pathname);
    if (pageCanonical) {
      const pageUserMatch = /^\/@([^/?#]+)\/post\//.exec(window.location.pathname);
      if (!pageUserMatch) return pageCanonical;

      let authorHandle = '';
      for (const anchor of anchors) {
        if (!isOwnedByPost(anchor, postEl)) continue;
        const href = anchor.getAttribute('href') || '';
        const authorMatch = /^\/@([^/?#]+)\/?$/.exec(href);
        if (authorMatch) {
          authorHandle = authorMatch[1];
          break;
        }
      }
      if (!authorHandle || authorHandle.toLowerCase() === pageUserMatch[1].toLowerCase()) {
        return pageCanonical;
      }
    }

    return null;
  }

  function isLikelyAvatar(img) {
    const wAttr = Number.parseInt(img.getAttribute('width') || '0', 10);
    const hAttr = Number.parseInt(img.getAttribute('height') || '0', 10);
    const w = wAttr || img.naturalWidth || 0;
    const h = hAttr || img.naturalHeight || 0;
    if (w > 0 && h > 0 && w <= 64 && h <= 64) return true;

    const alt = img.getAttribute('alt') || '';
    if (/头像|頭像|profile picture/i.test(alt)) return true;

    const src = img.getAttribute('src') || img.src || '';
    if (/(?:\/t51\.82787-19\/|s150x150|profile_pic)/i.test(src)) return true;

    return false;
  }

  function pickBestSrcsetUrl(srcset) {
    if (!srcset || typeof srcset !== 'string') return '';
    let bestUrl = '';
    let bestWidth = -1;
    // Split on commas followed by http(s):// or // so commas inside URLs don't break parsing.
    const candidates = srcset.split(/,\s*(?=(?:https?:)?\/\/)/);
    for (const candidate of candidates) {
      const trimmed = candidate.trim();
      if (!trimmed) continue;
      const parts = trimmed.split(/\s+/);
      const url = parts[0];
      const descriptor = parts[1] || '';
      const widthMatch = /^(\d+)w$/i.exec(descriptor);
      const width = widthMatch ? Number.parseInt(widthMatch[1], 10) : 0;
      if (width > bestWidth) {
        bestWidth = width;
        bestUrl = url;
      }
    }
    return bestUrl;
  }

  function extractPostMedia(postEl) {
    const urls = [];
    const seen = new Set();

    const addUrl = (url) => {
      if (!url || typeof url !== 'string') return;
      const trimmed = url.trim();
      if (!trimmed || seen.has(trimmed)) return;
      seen.add(trimmed);
      urls.push(trimmed);
    };

    const pictureImgs = Array.from(postEl.querySelectorAll('picture img'));
    const fallbackImgs = Array.from(postEl.querySelectorAll('img')).filter((img) => {
      if (pictureImgs.includes(img)) return false;
      const src = img.getAttribute('src') || img.src || '';
      return /cdninstagram\.com|fbcdn\.net/i.test(src);
    });

    for (const img of [...pictureImgs, ...fallbackImgs]) {
      if (!isOwnedByPost(img, postEl)) continue;
      if (isLikelyAvatar(img)) continue;
      const best = pickBestSrcsetUrl(img.getAttribute('srcset')) || img.getAttribute('src') || img.src;
      addUrl(best);
    }

    return urls;
  }

  function extractPostText(postEl, actionBar) {
    const parts = [];
    const seen = new Set();

    const pushText = (el) => {
      if (!isOwnedByPost(el, postEl)) return;
      if (actionBar && actionBar.contains(el)) return;
      if (el.closest('time, a[href^="/@"], [role="button"]')) return;
      const txt = (el.textContent || '').trim();
      if (!txt || seen.has(txt)) return;
      seen.add(txt);
      parts.push(txt);
    };

    const langBlocks = postEl.querySelectorAll('div[lang]');
    for (const block of langBlocks) {
      pushText(block);
    }
    if (parts.length > 0) return parts.join('\n');

    const spans = postEl.querySelectorAll('span[dir="auto"]');
    for (const span of spans) {
      if (span.querySelector('time, abbr')) continue;
      pushText(span);
    }
    return parts.join('\n');
  }

  function getSvgActionKind(svg) {
    if (!svg) return null;
    const labels = [
      svg.getAttribute('aria-label'),
      svg.getAttribute('title'),
      svg.querySelector('title')?.textContent,
      svg.closest('[role="button"]')?.getAttribute('aria-label'),
    ];
    for (const raw of labels) {
      const text = String(raw || '').trim();
      if (!text) continue;
      for (const [kind, regex] of Object.entries(ACTION_PATTERNS)) {
        if (regex.test(text)) return kind;
      }
    }
    return null;
  }

  function findActionBar(postEl) {
    const matchedButtons = [];
    const buttons = postEl.querySelectorAll('[role="button"]');
    for (const btn of buttons) {
      if (!isOwnedByPost(btn, postEl)) continue;
      const svg = btn.querySelector('svg');
      if (!svg) continue;
      const kind = getSvgActionKind(svg);
      if (kind) matchedButtons.push({ btn, kind });
    }

    for (const { btn } of matchedButtons) {
      let row = btn.parentElement;
      for (let depth = 0; depth < 3 && row && row !== postEl; depth += 1) {
        if (!isOwnedByPost(row, postEl)) break;
        const kindsInChildren = new Set();
        for (const child of row.children) {
          for (const item of matchedButtons) {
            if (child === item.btn || child.contains(item.btn)) {
              kindsInChildren.add(item.kind);
            }
          }
        }
        if (kindsInChildren.size >= 3) return row;
        row = row.parentElement;
      }
    }

    // Structural fallback when SVG labels are localized in an unlisted language or omitted.
    const candidates = [];
    const divs = postEl.querySelectorAll('div');
    for (const div of divs) {
      if (!isOwnedByPost(div, postEl)) continue;
      if (div.children.length < 3 || div.children.length > 5) continue;
      let actionChildren = 0;
      for (const child of div.children) {
        const btn = child.matches('[role="button"]') ? child : child.querySelector('[role="button"]');
        if (!btn) continue;
        if (btn.getAttribute('aria-haspopup') === 'menu') continue;
        if (btn.querySelector('picture')) continue;
        const svg = btn.querySelector('svg[viewBox="0 0 24 24"]');
        if (!svg) continue;
        if (svg.getAttribute('width') === '10') continue;
        actionChildren += 1;
      }
      if (actionChildren >= 3) candidates.push(div);
    }

    return candidates.length > 0 ? candidates[candidates.length - 1] : null;
  }

  // ───────────────────────────────────────── Styles, Toast & Settings Modal

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      .${WRAP_CLASS} {
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      .${BTN_CLASS} {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 36px;
        height: 36px;
        border: none;
        border-radius: 9999px;
        background: transparent;
        color: var(--barcelona-charcoal-icon, rgb(77, 77, 77));
        cursor: pointer;
        padding: 0;
        outline: none;
        transition: background-color 0.16s ease, color 0.16s ease, transform 0.12s ease;
      }
      .${BTN_CLASS}:hover {
        background-color: var(--barcelona-hovered-background, rgba(29, 155, 240, 0.1));
        color: rgb(29, 155, 240);
      }
      .${BTN_CLASS}:active {
        transform: scale(0.92);
      }
      .${BTN_CLASS} svg {
        width: 18px;
        height: 18px;
        fill: currentColor;
        display: block;
      }
      .${BTN_CLASS}[data-state="loading"] {
        color: rgb(29, 155, 240);
        pointer-events: none;
      }
      .${BTN_CLASS}[data-state="loading"] svg {
        animation: jy-threads-tg-spin 0.9s linear infinite;
      }
      .${BTN_CLASS}[data-state="done"] {
        color: rgb(0, 186, 124);
      }
      .${BTN_CLASS}[data-state="error"] {
        color: rgb(244, 33, 46);
      }
      @keyframes jy-threads-tg-spin {
        from { transform: rotate(0deg); }
        to { transform: rotate(360deg); }
      }

      #${TOAST_ID} {
        position: fixed;
        bottom: 24px;
        left: 50%;
        transform: translateX(-50%);
        z-index: 2147483647;
        max-width: min(92vw, 480px);
        padding: 10px 16px;
        border-radius: 10px;
        background: rgba(15, 20, 25, 0.92);
        color: #fff;
        font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        font-size: 13px;
        line-height: 1.45;
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28);
        pointer-events: none;
        box-sizing: border-box;
      }
      #${TOAST_ID}[data-type="error"] {
        background: rgba(185, 28, 28, 0.94);
      }
      #${TOAST_ID}[data-interactive="1"] {
        pointer-events: auto;
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding: 12px 16px;
      }
      #${TOAST_ID} .jy-ttg-toast-msg {
        word-break: break-word;
      }
      #${TOAST_ID} .jy-ttg-toast-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        justify-content: flex-end;
      }
      #${TOAST_ID} .jy-ttg-toast-btn {
        border: 1px solid rgba(255, 255, 255, 0.28);
        background: rgba(255, 255, 255, 0.14);
        color: #fff;
        border-radius: 7px;
        padding: 5px 10px;
        font-size: 12px;
        font-weight: 600;
        line-height: 1.3;
        cursor: pointer;
      }
      #${TOAST_ID} .jy-ttg-toast-btn:hover {
        background: rgba(255, 255, 255, 0.24);
      }
      #${TOAST_ID} .jy-ttg-toast-btn.primary {
        background: #fff;
        border-color: #fff;
        color: #991b1b;
      }
      #${TOAST_ID} .jy-ttg-toast-btn.primary:hover {
        background: #f4f4f5;
      }

      #${OVERLAY_ID} {
        position: fixed;
        inset: 0;
        z-index: 2147483646;
        background: rgba(0, 0, 0, 0.58);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      }
      #${DIALOG_ID} {
        width: min(560px, 100%);
        max-height: 90vh;
        overflow-y: auto;
        background: #18181b;
        color: #f4f4f5;
        border: 1px solid rgba(255, 255, 255, 0.14);
        border-radius: 16px;
        padding: 20px;
        box-shadow: 0 20px 50px rgba(0, 0, 0, 0.45);
        box-sizing: border-box;
      }
      #${DIALOG_ID} h2 {
        margin: 0 0 6px;
        font-size: 17px;
        font-weight: 700;
      }
      #${DIALOG_ID} .jy-ttg-sub {
        margin: 0 0 14px;
        font-size: 12.5px;
        color: #a1a1aa;
        line-height: 1.5;
      }
      #${DIALOG_ID} .jy-ttg-notice {
        margin: 0 0 12px;
        padding: 8px 12px;
        border-radius: 8px;
        background: rgba(29, 155, 240, 0.14);
        border: 1px solid rgba(29, 155, 240, 0.35);
        color: #bae6fd;
        font-size: 12.5px;
        line-height: 1.45;
      }
      #${DIALOG_ID} .jy-ttg-field {
        margin-bottom: 12px;
      }
      #${DIALOG_ID} .jy-ttg-label {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 5px;
        font-size: 12.5px;
        font-weight: 600;
        color: #e4e4e7;
      }
      #${DIALOG_ID} .jy-ttg-input-row {
        display: flex;
        gap: 6px;
        align-items: center;
      }
      #${DIALOG_ID} input[type="text"],
      #${DIALOG_ID} input[type="password"],
      #${DIALOG_ID} textarea {
        width: 100%;
        box-sizing: border-box;
        padding: 8px 10px;
        border-radius: 8px;
        border: 1px solid rgba(255, 255, 255, 0.16);
        background: #09090b;
        color: #fafafa;
        font-size: 13px;
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      }
      #${DIALOG_ID} textarea {
        min-height: 76px;
        resize: vertical;
        line-height: 1.4;
      }
      #${DIALOG_ID} .jy-ttg-status {
        margin-top: 6px;
        padding: 6px 10px;
        border-radius: 8px;
        font-size: 12px;
        line-height: 1.45;
        background: rgba(255, 255, 255, 0.06);
        color: #d4d4d8;
      }
      #${DIALOG_ID} .jy-ttg-status[data-ok="1"] {
        background: rgba(0, 186, 124, 0.14);
        color: #86efac;
      }
      #${DIALOG_ID} .jy-ttg-status[data-warn="1"] {
        background: rgba(245, 158, 11, 0.16);
        color: #fde68a;
      }
      #${DIALOG_ID} .jy-ttg-status[data-error="1"] {
        background: rgba(239, 68, 68, 0.16);
        color: #fca5a5;
      }
      #${DIALOG_ID} .jy-ttg-btn-row {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 8px;
      }
      #${DIALOG_ID} .jy-ttg-check {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 6px 0;
        font-size: 13px;
        color: #e4e4e7;
        cursor: pointer;
      }
      #${DIALOG_ID} details {
        margin: 10px 0 14px;
        padding: 8px 10px;
        border-radius: 8px;
        background: rgba(255, 255, 255, 0.04);
        font-size: 12px;
        color: #a1a1aa;
        line-height: 1.55;
      }
      #${DIALOG_ID} details summary {
        cursor: pointer;
        color: #d4d4d8;
        font-weight: 600;
      }
      #${DIALOG_ID} button {
        border: 1px solid rgba(255, 255, 255, 0.16);
        background: #27272a;
        color: #f4f4f5;
        border-radius: 8px;
        padding: 7px 12px;
        font-size: 12.5px;
        cursor: pointer;
      }
      #${DIALOG_ID} button:hover {
        background: #3f3f46;
      }
      #${DIALOG_ID} button:disabled {
        opacity: 0.6;
        cursor: not-allowed;
      }
      #${DIALOG_ID} button[data-confirm-armed="1"] {
        background: rgba(185, 28, 28, 0.9);
        border-color: rgba(248, 113, 113, 0.7);
        color: #fff;
        font-weight: 600;
      }
      #${DIALOG_ID} button[data-confirm-armed="1"]:hover {
        background: rgba(220, 38, 38, 0.95);
      }
      #${DIALOG_ID} button.primary {
        background: #1d9bf0;
        border-color: #1d9bf0;
        color: #fff;
        font-weight: 600;
      }
      #${DIALOG_ID} button.primary:hover {
        background: #1a8cd8;
      }
      #${DIALOG_ID} .jy-ttg-footer {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        justify-content: flex-end;
        margin-top: 14px;
        padding-top: 12px;
        border-top: 1px solid rgba(255, 255, 255, 0.1);
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function dismissToast() {
    clearTimeout(toastTimer);
    toastTimer = null;
    const toast = document.getElementById(TOAST_ID);
    if (toast) toast.remove();
  }

  function showToast(message, type = 'info', options = {}) {
    ensureStyle();
    let toast = document.getElementById(TOAST_ID);
    if (!toast) {
      toast = document.createElement('div');
      toast.id = TOAST_ID;
      toast.dataset.jyThreadsCustomUi = '1';
      (document.body || document.documentElement).appendChild(toast);
    }

    clearTimeout(toastTimer);
    toastTimer = null;

    const actions = Array.isArray(options.actions) ? options.actions : [];
    const isInteractive = actions.length > 0 || Boolean(options.persistent);

    toast.dataset.type = type;
    toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
    toast.textContent = '';

    if (isInteractive) {
      toast.dataset.interactive = '1';

      const msgEl = document.createElement('div');
      msgEl.className = 'jy-ttg-toast-msg';
      msgEl.textContent = String(message || '');
      toast.appendChild(msgEl);

      const actionsEl = document.createElement('div');
      actionsEl.className = 'jy-ttg-toast-actions';

      for (const act of actions) {
        if (!act || !act.label) continue;
        const actionBtn = document.createElement('button');
        actionBtn.type = 'button';
        actionBtn.className = act.primary ? 'jy-ttg-toast-btn primary' : 'jy-ttg-toast-btn';
        actionBtn.textContent = String(act.label);
        if (act.action) {
          actionBtn.dataset.toastAction = String(act.action);
        }
        actionBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          dismissToast();
          if (typeof act.onClick === 'function') {
            act.onClick();
          }
        });
        actionsEl.appendChild(actionBtn);
      }

      const dismissBtn = document.createElement('button');
      dismissBtn.type = 'button';
      dismissBtn.className = 'jy-ttg-toast-btn';
      dismissBtn.dataset.toastAction = 'dismiss';
      dismissBtn.setAttribute('aria-label', '关闭提示');
      dismissBtn.textContent = '关闭';
      dismissBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        dismissToast();
      });
      actionsEl.appendChild(dismissBtn);

      toast.appendChild(actionsEl);
      return;
    }

    delete toast.dataset.interactive;
    toast.textContent = String(message || '');
    toastTimer = setTimeout(() => {
      toastTimer = null;
      toast.remove();
    }, 3600);
  }

  function formatCookieStatus(rawCookie, sourceLabel = '') {
    const info = inspectCookieString(rawCookie);
    if (info.count === 0) {
      return {
        text: '尚未填写 Cookie。若需解析登录可见或高清原图，请点击「自动读取」或手动粘贴。',
        ok: false,
        warn: false,
      };
    }
    const sourceSuffix = sourceLabel ? `（来源：${sourceLabel}）` : '';
    if (info.hasSessionId) {
      const extras = [info.hasCsrfToken ? 'csrftoken' : '', info.hasDsUserId ? 'ds_user_id' : '']
        .filter(Boolean)
        .join('、');
      return {
        text: `已检测到有效 sessionid，共 ${info.count} 项 Cookie${extras ? `（含 ${extras}）` : ''}${sourceSuffix}。`,
        ok: true,
        warn: false,
      };
    }
    return {
      text: `已识别 ${info.count} 项 Cookie，但缺少关键 HttpOnly 字段 sessionid${sourceSuffix}。若自动读取受限，请按下方指引从开发者工具复制完整 Cookie。`,
      ok: false,
      warn: true,
    };
  }

  function openSettingsModal(noticeText = '') {
    ensureStyle();
    if (typeof activeModalCleanup === 'function') {
      activeModalCleanup();
    }
    const existing = document.getElementById(OVERLAY_ID);
    if (existing) existing.remove();

    const current = loadConfig();
    const overlay = document.createElement('div');
    overlay.id = OVERLAY_ID;
    overlay.dataset.jyThreadsCustomUi = '1';

    const dialog = document.createElement('div');
    dialog.id = DIALOG_ID;
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-label', 'Threads 镜屿 TG Bot 设置');

    dialog.innerHTML = `
      <h2>Threads 镜屿 Telegram Bot 设置</h2>
      <p class="jy-ttg-sub">点击串文操作栏小飞机发送链接与 Cookie 至 Bot；右键或 Shift+点击按钮可随时打开此面板。</p>
      <div class="jy-ttg-notice" data-notice style="display:none"></div>

      <div class="jy-ttg-field">
        <label class="jy-ttg-label"><span>Bot Worker 地址</span></label>
        <input type="text" data-key="botBaseUrl" placeholder="https://jingyu-telegram-bot.xxx.workers.dev">
      </div>

      <div class="jy-ttg-field">
        <label class="jy-ttg-label"><span>Bot Token（/tagrule token）</span></label>
        <div class="jy-ttg-input-row">
          <input type="password" data-key="botToken" placeholder="mi_tag_...">
          <button type="button" data-action="toggle-token">显示</button>
        </div>
      </div>

      <div class="jy-ttg-field">
        <label class="jy-ttg-label"><span>推送接口路径</span></label>
        <input type="text" data-key="endpointPath" placeholder="/v1/threads-push">
      </div>

      <div class="jy-ttg-field">
        <label class="jy-ttg-label"><span>Threads Cookie（用于 Bot 解析图片）</span></label>
        <textarea data-key="threadsCookie" placeholder="支持直接粘贴 Cookie 请求头（sessionid=...; csrftoken=...）、Cookie-Editor JSON 或 cookies.txt"></textarea>
        <div class="jy-ttg-status" data-cookie-status role="status"></div>
        <div class="jy-ttg-btn-row">
          <button type="button" data-action="read-cookie">自动读取当前 Cookie</button>
          <button type="button" data-action="normalize-cookie">格式化 / 校验</button>
          <button type="button" data-action="clear-cookie">清空</button>
        </div>
      </div>

      <label class="jy-ttg-check">
        <span>发送前自动读取/刷新浏览器 Cookie（需 GM_cookie 权限）</span>
        <input type="checkbox" data-key="autoRefreshCookie">
      </label>
      <label class="jy-ttg-check">
        <span>要求提供 Cookie 才允许发送（未填写时弹出设置）</span>
        <input type="checkbox" data-key="requireCookie">
      </label>
      <label class="jy-ttg-check">
        <span>同时附带前端提取的图片原图链接与正文（mediaUrls / text）</span>
        <input type="checkbox" data-key="includeMediaPayload">
      </label>
      <label class="jy-ttg-check">
        <span>仅在包含图片的串文上显示 TG 按钮</span>
        <input type="checkbox" data-key="onlyWithPhoto">
      </label>

      <details>
        <summary>如何手动获取包含 sessionid 的 Threads Cookie？</summary>
        <div>
          1. 在已登录 Threads 的标签页按 <code>F12</code> 打开开发者工具 → <strong>网络 (Network)</strong>。<br>
          2. 刷新页面并任选一条发往 <code>threads.com</code> 的请求，在请求头中找到 <code>Cookie</code>，复制整行值粘贴到上方。<br>
          3. 或使用 Cookie-Editor 扩展点击 Export → JSON 直接粘贴，脚本会自动转换为标准 Cookie 字符串。
        </div>
      </details>

      <div class="jy-ttg-status" data-connection-status role="status" style="display:none"></div>

      <div class="jy-ttg-footer">
        <button type="button" data-action="reset">恢复默认</button>
        <button type="button" data-action="test-connection">测试连接</button>
        <button type="button" data-action="close">关闭</button>
        <button type="button" class="primary" data-action="save">保存并应用</button>
      </div>
    `;

    const noticeEl = dialog.querySelector('[data-notice]');
    if (noticeText) {
      noticeEl.textContent = String(noticeText);
      noticeEl.style.display = 'block';
    }

    for (const input of dialog.querySelectorAll('[data-key]')) {
      const key = input.dataset.key;
      if (input.type === 'checkbox') {
        input.checked = Boolean(current[key]);
      } else {
        input.value = String(current[key] ?? '');
      }
    }

    const cookieArea = dialog.querySelector('textarea[data-key="threadsCookie"]');
    const statusEl = dialog.querySelector('[data-cookie-status]');
    const connStatusEl = dialog.querySelector('[data-connection-status]');
    const resetBtn = dialog.querySelector('button[data-action="reset"]');
    const RESET_DEFAULT_LABEL = '恢复默认';
    const RESET_CONFIRM_LABEL = '再次点击确认重置';
    let resetConfirmTimer = null;
    let resetArmed = false;
    let isTestingConnection = false;
    let isModalClosed = false;

    const updateCookieStatus = (sourceLabel = '') => {
      const status = formatCookieStatus(cookieArea.value, sourceLabel);
      statusEl.textContent = status.text;
      statusEl.dataset.ok = status.ok ? '1' : '0';
      statusEl.dataset.warn = status.warn ? '1' : '0';
    };
    updateCookieStatus();

    const updateConnectionStatus = ({ text = '', ok = false, warn = false, error = false } = {}) => {
      if (!connStatusEl) return;
      if (!text) {
        connStatusEl.textContent = '';
        connStatusEl.style.display = 'none';
        delete connStatusEl.dataset.ok;
        delete connStatusEl.dataset.warn;
        delete connStatusEl.dataset.error;
        return;
      }
      connStatusEl.textContent = String(text);
      connStatusEl.dataset.ok = ok ? '1' : '0';
      connStatusEl.dataset.warn = warn ? '1' : '0';
      connStatusEl.dataset.error = error ? '1' : '0';
      connStatusEl.style.display = 'block';
    };

    const disarmReset = () => {
      resetArmed = false;
      clearTimeout(resetConfirmTimer);
      resetConfirmTimer = null;
      if (resetBtn) {
        resetBtn.textContent = RESET_DEFAULT_LABEL;
        delete resetBtn.dataset.confirmArmed;
      }
    };

    cookieArea.addEventListener('input', () => updateCookieStatus());

    const closeModal = () => {
      if (isModalClosed) return;
      isModalClosed = true;
      disarmReset();
      document.removeEventListener('keydown', onKeyDown);
      if (activeModalCleanup === closeModal) {
        activeModalCleanup = null;
      }
      overlay.remove();
    };
    activeModalCleanup = closeModal;

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        closeModal();
      }
    };
    document.addEventListener('keydown', onKeyDown);

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeModal();
    });

    dialog.addEventListener('click', async (e) => {
      const btn = e.target && typeof e.target.closest === 'function'
        ? e.target.closest('button[data-action]')
        : null;
      if (!btn) return;
      const action = btn.dataset.action;

      if (action === 'close') {
        closeModal();
        return;
      }

      if (action === 'toggle-token') {
        const tokenInput = dialog.querySelector('input[data-key="botToken"]');
        const isPassword = tokenInput.type === 'password';
        tokenInput.type = isPassword ? 'text' : 'password';
        btn.textContent = isPassword ? '隐藏' : '显示';
        return;
      }

      if (action === 'normalize-cookie') {
        cookieArea.value = normalizeCookieInput(cookieArea.value);
        updateCookieStatus('手动格式化');
        return;
      }

      if (action === 'clear-cookie') {
        cookieArea.value = '';
        updateCookieStatus();
        return;
      }

      if (action === 'read-cookie') {
        btn.disabled = true;
        const originalText = btn.textContent;
        btn.textContent = '读取中...';
        try {
          const res = await readBrowserCookies();
          if (res.cookieString) {
            cookieArea.value = res.cookieString;
            const sourceText = res.source === 'gm_cookie' ? 'GM_cookie' : 'document.cookie';
            updateCookieStatus(sourceText);
          } else {
            updateCookieStatus(res.error || '');
          }
        } finally {
          btn.disabled = false;
          btn.textContent = originalText;
        }
        return;
      }

      if (action === 'test-connection') {
        if (isTestingConnection || btn.disabled) return;

        const baseUrl = normalizeBaseUrl(dialog.querySelector('input[data-key="botBaseUrl"]').value);
        const token = String(dialog.querySelector('input[data-key="botToken"]').value || '').trim();
        const endpoint = normalizeEndpointPath(dialog.querySelector('input[data-key="endpointPath"]').value);

        if (!baseUrl) {
          updateConnectionStatus({ text: '请先填写 Bot Worker 地址', error: true });
          return;
        }
        if (!/^https?:\/\//i.test(baseUrl)) {
          updateConnectionStatus({ text: 'Bot Worker 地址必须以 http:// 或 https:// 开头', error: true });
          return;
        }
        if (!token) {
          updateConnectionStatus({ text: '请先填写 Bot Token', error: true });
          return;
        }

        isTestingConnection = true;
        btn.disabled = true;
        const originalText = btn.textContent;
        btn.textContent = '测试中...';
        updateConnectionStatus({ text: `正在测试连接 ${baseUrl}${endpoint} ...` });

        try {
          const result = await testBotConnection({ baseUrl, token, endpoint });
          if (isModalClosed || !dialog.isConnected) return;
          updateConnectionStatus(result);
        } finally {
          isTestingConnection = false;
          if (!isModalClosed && dialog.isConnected) {
            btn.disabled = false;
            btn.textContent = originalText;
          }
        }
        return;
      }

      if (action === 'reset') {
        if (!resetArmed) {
          resetArmed = true;
          btn.textContent = RESET_CONFIRM_LABEL;
          btn.dataset.confirmArmed = '1';
          clearTimeout(resetConfirmTimer);
          resetConfirmTimer = setTimeout(() => {
            disarmReset();
          }, 4000);
          return;
        }

        disarmReset();
        saveConfig(DEFAULT_CONFIG);
        for (const input of dialog.querySelectorAll('[data-key]')) {
          const key = input.dataset.key;
          if (input.type === 'checkbox') input.checked = Boolean(config[key]);
          else input.value = String(config[key] ?? '');
        }
        updateCookieStatus();
        updateConnectionStatus();
        syncAllPosts(document, { force: true });
        showToast('已恢复默认设置');
        return;
      }

      if (action === 'save') {
        const next = { ...config };
        for (const input of dialog.querySelectorAll('[data-key]')) {
          const key = input.dataset.key;
          if (input.type === 'checkbox') next[key] = input.checked;
          else next[key] = input.value;
        }
        saveConfig(next);
        closeModal();
        syncAllPosts(document, { force: true });
        showToast('已保存 Threads TG Bot 设置');
      }
    });

    overlay.appendChild(dialog);
    (document.body || document.documentElement).appendChild(overlay);
  }

  // ───────────────────────────────────────── Bot Push Request

  function createAbortError(message) {
    const err = new Error(message);
    err.handledByUi = true;
    return err;
  }

  function parseErrorResponse(res) {
    const raw = String(res.responseText || '').trim();
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          const msg = parsed.error || parsed.message;
          if (msg) return `HTTP ${res.status}: ${String(msg)}`;
        }
      } catch (_) {}
      return `HTTP ${res.status}: ${raw}`;
    }
    return `HTTP ${res.status}: ${res.statusText || '请求失败'}`;
  }

  async function resolveCookieForPush(cfg) {
    const saved = inspectCookieString(cfg.threadsCookie);
    if (cfg.autoRefreshCookie || !saved.hasSessionId) {
      const fresh = await readBrowserCookies();
      if (fresh.hasSessionId) {
        if (fresh.cookieString !== saved.cookieString) {
          saveConfig({ ...cfg, threadsCookie: fresh.cookieString });
        }
        return fresh.cookieString;
      }
      if (!saved.cookieString && fresh.cookieString) {
        return fresh.cookieString;
      }
    }
    return saved.cookieString;
  }

  function testBotConnection({ baseUrl, token, endpoint }) {
    if (typeof GM_xmlhttpRequest !== 'function') {
      return Promise.resolve({
        text: '当前环境不支持 GM_xmlhttpRequest',
        error: true,
      });
    }

    const url = `${baseUrl}${endpoint}`;
    return new Promise((resolve) => {
      GM_xmlhttpRequest({
        method: 'POST',
        url,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        data: JSON.stringify({ dryRun: true }),
        timeout: 10000,
        onload(res) {
          if (res.status >= 200 && res.status < 300) {
            resolve({
              text: `连接成功（HTTP ${res.status}），Worker 与凭据正常。`,
              ok: true,
            });
          } else if (res.status === 400) {
            resolve({
              text: 'Worker 可达且凭据校验通过（HTTP 400，探测请求未推送真实串文）。',
              ok: true,
            });
          } else if (res.status === 405) {
            resolve({
              text: 'Worker 可达（HTTP 405，探测请求未推送真实串文）。',
              ok: true,
            });
          } else if (res.status === 401) {
            resolve({
              text: '凭据无效或已过期/撤销 (HTTP 401)，请在 TG 私聊发送 /tagrule token 获取新凭据。',
              error: true,
            });
          } else if (res.status === 404) {
            resolve({
              text: `接口路径不存在 (HTTP 404)，请检查推送接口路径（${endpoint}）。`,
              error: true,
            });
          } else {
            resolve({
              text: `连接失败：${parseErrorResponse(res)}`,
              error: true,
            });
          }
        },
        onerror() {
          resolve({
            text: '网络连接失败，请检查 Worker 地址是否正确或网络是否畅通。',
            error: true,
          });
        },
        ontimeout() {
          resolve({
            text: '连接测试超时（10s），请检查 Worker 地址或网络状态。',
            error: true,
          });
        },
      });
    });
  }

  async function sendToBot(payload) {
    const cfg = loadConfig();
    if (!cfg.botBaseUrl || !cfg.botToken) {
      openSettingsModal('请先填写 Bot Worker 地址与凭据');
      throw createAbortError('请先填写 Bot Worker 地址与凭据');
    }

    const cookieStr = await resolveCookieForPush(cfg);
    if (cfg.requireCookie && !cookieStr) {
      openSettingsModal('请先读取或粘贴 Threads Cookie（或取消勾选「要求 Cookie」）');
      throw createAbortError('请先提供 Threads Cookie');
    }

    if (typeof GM_xmlhttpRequest !== 'function') {
      throw new Error('GM_xmlhttpRequest 不可用');
    }

    const body = {
      source: 'threads',
      url: payload.url,
    };
    if (cookieStr) {
      body.cookie = cookieStr;
    }
    if (cfg.includeMediaPayload) {
      if (Array.isArray(payload.mediaUrls) && payload.mediaUrls.length > 0) {
        body.mediaUrls = payload.mediaUrls;
      }
      if (payload.text) {
        body.text = payload.text;
      }
    }

    const endpoint = normalizeEndpointPath(cfg.endpointPath);

    return new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        method: 'POST',
        url: `${cfg.botBaseUrl}${endpoint}`,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cfg.botToken}`,
        },
        data: JSON.stringify(body),
        timeout: 25000,
        onload(res) {
          if (res.status >= 200 && res.status < 300) {
            resolve();
          } else if (res.status === 401) {
            reject(
              new Error('凭据无效或已过期/撤销 (401)，请在 TG 私聊发送 /tagrule token 获取新凭据并更新'),
            );
          } else {
            reject(new Error(parseErrorResponse(res)));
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

  // ───────────────────────────────────────── Button Injection & Observer

  function createTelegramButton(postEl, actionBar) {
    const wrap = document.createElement('div');
    wrap.className = WRAP_CLASS;
    wrap.dataset.jyThreadsCustomUi = '1';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = BTN_CLASS;
    btn.title = '发送到镜屿 Telegram Bot（右键或 Shift+点击打开设置）';
    btn.setAttribute('aria-label', '发送到镜屿 Telegram Bot');
    btn.innerHTML = ICON_PLANE;

    const stopEvent = (e) => {
      e.preventDefault();
      e.stopPropagation();
    };

    btn.addEventListener('mousedown', stopEvent);
    btn.addEventListener('pointerdown', stopEvent);
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.stopPropagation();
      }
    });

    btn.addEventListener('contextmenu', (e) => {
      stopEvent(e);
      openSettingsModal();
    });

    const runPush = async () => {
      if (btn.dataset.state === 'loading') return;

      const postUrl = extractPostUrl(postEl);
      if (!postUrl) {
        showToast('未能从该串文中提取到链接', 'error');
        return;
      }

      const mediaUrls = extractPostMedia(postEl);
      const text = extractPostText(postEl, actionBar);

      btn.dataset.state = 'loading';
      btn.innerHTML = ICON_LOADING;
      btn.title = `正在推送 ${postUrl} 到 Telegram Bot...`;

      try {
        await sendToBot({ url: postUrl, mediaUrls, text });
        btn.dataset.state = 'done';
        btn.innerHTML = ICON_DONE;
        btn.title = `已推送至 Telegram Bot：${postUrl}`;
        showToast(`已推送至 Telegram Bot：${postUrl}`);
      } catch (err) {
        if (err && err.handledByUi) {
          delete btn.dataset.state;
          btn.innerHTML = ICON_PLANE;
          btn.title = '发送到镜屿 Telegram Bot（右键或 Shift+点击打开设置）';
          return;
        }
        btn.dataset.state = 'error';
        btn.innerHTML = ICON_PLANE;
        const msg = err instanceof Error ? err.message : String(err);
        btn.title = `发送失败：${msg}`;
        console.error('[jy-threads-tg-bot]', err);
        showToast(`发送失败：${msg}`, 'error', {
          actions: [
            {
              label: '重试',
              action: 'retry',
              primary: true,
              onClick: () => {
                runPush();
              },
            },
            {
              label: '打开设置',
              action: 'open-settings',
              onClick: () => {
                openSettingsModal(`发送失败：${msg}`);
              },
            },
          ],
        });
      }
    };

    btn.addEventListener('click', (e) => {
      stopEvent(e);
      if (e.shiftKey) {
        openSettingsModal();
        return;
      }
      runPush();
    });

    wrap.appendChild(btn);
    return wrap;
  }

  function isCustomUiNode(node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) return false;
    if (node.dataset && node.dataset.jyThreadsCustomUi === '1') return true;
    return typeof node.closest === 'function' && Boolean(node.closest('[data-jy-threads-custom-ui="1"]'));
  }

  function isPostInjected(postEl) {
    const wrap = injectedWrappers.get(postEl);
    if (!wrap) return false;
    if (wrap.isConnected && postEl.contains(wrap)) return true;
    injectedWrappers.delete(postEl);
    return false;
  }

  function injectButton(postEl, options = {}) {
    if (!postEl || postEl.nodeType !== Node.ELEMENT_NODE) return;
    const force = Boolean(options && options.force);
    if (!force && isPostInjected(postEl)) return;

    const actionBar = findActionBar(postEl);
    if (!actionBar) return;

    const existingWrap = Array.from(actionBar.children).find(
      (child) => child.classList && child.classList.contains(WRAP_CLASS),
    );
    if (config.onlyWithPhoto && extractPostMedia(postEl).length === 0) {
      if (existingWrap) existingWrap.remove();
      delete actionBar.dataset.jyThreadsTgInjected;
      injectedWrappers.delete(postEl);
      return;
    }

    if (actionBar.dataset.jyThreadsTgInjected === '1' && existingWrap) {
      injectedWrappers.set(postEl, existingWrap);
      return;
    }

    actionBar.dataset.jyThreadsTgInjected = '1';
    let wrap = existingWrap;
    if (!wrap) {
      wrap = createTelegramButton(postEl, actionBar);
      actionBar.appendChild(wrap);
    }
    injectedWrappers.set(postEl, wrap);
  }

  function syncAllPosts(root = document, options = {}) {
    if (!root || typeof root.querySelectorAll !== 'function') return;
    if (root.matches && root.matches('[data-pressable-container="true"]')) {
      injectButton(root, options);
    }
    if (typeof root.childElementCount === 'number' && root.childElementCount === 0) return;
    const posts = root.querySelectorAll('[data-pressable-container="true"]');
    for (const postEl of posts) {
      injectButton(postEl, options);
    }
  }

  function flushPendingSync() {
    rescanTimer = null;
    if (pendingRoots.size === 0) return;
    const roots = Array.from(pendingRoots);
    pendingRoots.clear();
    for (const root of roots) {
      if (!root || !root.isConnected) continue;
      syncAllPosts(root);
    }
  }

  function scheduleSync(root) {
    if (!root || root.nodeType !== Node.ELEMENT_NODE) return;
    pendingRoots.add(root);
    if (rescanTimer !== null) return;
    rescanTimer = setTimeout(flushPendingSync, 16);
  }

  function registerMenuCommands() {
    gmMenu('⚙️ 配置 Threads 镜屿 TG Bot 与 Cookie', () => openSettingsModal());
    gmMenu('🍪 一键读取当前 Threads Cookie', async () => {
      const res = await readBrowserCookies();
      if (res.hasSessionId) {
        saveConfig({ ...loadConfig(), threadsCookie: res.cookieString });
        showToast(`已读取并保存 Threads Cookie（共 ${res.count} 项，含 sessionid）`);
      } else {
        openSettingsModal('未能通过浏览器接口直接获取 HttpOnly sessionid，请按下方指引手动粘贴 Cookie。');
      }
    });
  }

  function init() {
    ensureStyle();
    registerMenuCommands();
    syncAllPosts(document);

    const target = document.body || document.documentElement;
    if (target && typeof MutationObserver === 'function') {
      const observer = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
          for (const node of mutation.addedNodes) {
            if (node.nodeType !== Node.ELEMENT_NODE) continue;
            if (!node.isConnected || isCustomUiNode(node)) continue;
            scheduleSync(node);
            const enclosingPost =
              node.parentElement && typeof node.parentElement.closest === 'function'
                ? node.parentElement.closest('[data-pressable-container="true"]')
                : null;
            if (enclosingPost && !isPostInjected(enclosingPost)) {
              scheduleSync(enclosingPost);
            }
          }
        }
      });
      observer.observe(target, { childList: true, subtree: true });
    }
  }

  init();
})();
