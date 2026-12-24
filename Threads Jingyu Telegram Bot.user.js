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
  const FAB_ID = 'jy-threads-tg-fab';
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
  const ICON_SETTINGS =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.14 12.94c.04-.31.06-.63.06-.94s-.02-.63-.06-.94l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.6-.22l-2.39.96a7.28 7.28 0 0 0-1.62-.94l-.36-2.54a.49.49 0 0 0-.49-.42h-3.84a.49.49 0 0 0-.49.42l-.36 2.54c-.58.24-1.12.56-1.62.94l-2.39-.96a.5.5 0 0 0-.6.22L2.71 8.84a.5.5 0 0 0 .12.64l2.03 1.58c-.04.31-.06.63-.06.94s.02.63.06.94l-2.03 1.58a.5.5 0 0 0-.12.64l1.92 3.32a.5.5 0 0 0 .6.22l2.39-.96c.5.38 1.04.7 1.62.94l.36 2.54c.05.24.25.42.49.42h3.84c.24 0 .44-.18.49-.42l.36-2.54c.58-.24 1.12-.56 1.62-.94l2.39.96a.5.5 0 0 0 .6-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58zM12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7z"/></svg>';
  const ICON_CHECK_CIRCLE =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm-1.15 14.42L6.8 12.37l1.41-1.41 2.64 2.63 5.34-5.34 1.41 1.41z"/></svg>';
  const ICON_INFO =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm1 15h-2v-6h2zm0-8h-2V7h2z"/></svg>';
  const ICON_WARN =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"/></svg>';
  const ICON_CLOSE =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18.3 5.71 12 12l6.3 6.29-1.41 1.41L10.59 13.4 4.29 19.7 2.88 18.29 9.17 12 2.88 5.71 4.29 4.3l6.3 6.29 6.29-6.3z"/></svg>';
  const ICON_CHEVRON =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.29 6.71a1 1 0 0 0 0 1.41L13.17 12l-3.88 3.88a1 1 0 1 0 1.41 1.41l4.59-4.59a1 1 0 0 0 0-1.41L10.7 6.71a1 1 0 0 0-1.41 0z"/></svg>';

  const ACTION_PATTERNS = {
    like: /^(?:like|unlike|表示心动|取消心动|赞|讚|取消讚|いいね|좋아요|me gusta|j'aime|gefällt mir)$/i,
    reply: /^(?:reply|回复|回覆|返信|답글|responder|répondre|antworten)$/i,
    repost: /^(?:repost|remove|转发|轉發|再投稿|리포스트|volver a publicar|republier)$/i,
    share: /^(?:share|分享|シェア|공유|compartir|partager|teilen)$/i,
  };

  let toastTimer = null;
  let rescanTimer = null;
  const pendingRoots = new Set();
  const injectedWrappers = new WeakMap();
  let pendingSend = null;
  let activeModalCleanup = null;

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

  function validateBotBaseUrl(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) {
      return {
        valid: false,
        empty: true,
        normalized: '',
        message: 'Enter your Bot address (e.g., https://bot.example.workers.dev).',
      };
    }
    if (/\s/.test(trimmed)) {
      return {
        valid: false,
        empty: false,
        normalized: '',
        message: 'Bot address cannot contain spaces.',
      };
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return {
          valid: false,
          empty: false,
          normalized: '',
          message: 'Bot address must start with http:// or https://.',
        };
      }
      if (!parsed.hostname) {
        return {
          valid: false,
          empty: false,
          normalized: '',
          message: 'Enter a valid http:// or https:// address.',
        };
      }
      return {
        valid: true,
        empty: false,
        normalized: normalizeBaseUrl(trimmed),
        message: 'Valid URL',
      };
    } catch (_) {
      return {
        valid: false,
        empty: false,
        normalized: '',
        message: 'Enter a valid http:// or https:// address.',
      };
    }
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

  // ───────────────────────────────────────── Theme, Styles, Toast & Settings Modal

  function parseRgbColor(colorStr) {
    const match = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/i.exec(
      String(colorStr || '').trim(),
    );
    if (!match) return null;
    const alpha = match[4] !== undefined ? Number.parseFloat(match[4]) : 1;
    if (Number.isNaN(alpha) || alpha <= 0) return null;
    return {
      r: Number.parseInt(match[1], 10),
      g: Number.parseInt(match[2], 10),
      b: Number.parseInt(match[3], 10),
    };
  }

  function detectHostTheme() {
    const root = document.documentElement;
    const body = document.body;
    const elements = [root, body].filter(Boolean);

    for (const el of elements) {
      const cls = el.classList;
      if (cls) {
        if (cls.contains('__fb-dark-mode') || cls.contains('dark')) return 'dark';
        if (cls.contains('__fb-light-mode') || cls.contains('light')) return 'light';
      }
      const dataTheme = (el.getAttribute('data-theme') || el.getAttribute('data-color-mode') || '').toLowerCase();
      if (dataTheme === 'dark') return 'dark';
      if (dataTheme === 'light') return 'light';
    }

    if (typeof window.getComputedStyle === 'function') {
      for (const el of [body, root].filter(Boolean)) {
        try {
          const style = window.getComputedStyle(el);
          const colorScheme = String(style.colorScheme || '').toLowerCase();
          if (colorScheme === 'dark') return 'dark';
          if (colorScheme === 'light') return 'light';
          const rgb = parseRgbColor(style.backgroundColor);
          if (rgb) {
            const luminance = 0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b;
            return luminance < 128 ? 'dark' : 'light';
          }
        } catch (_) {}
      }
    }

    try {
      if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches) {
        return 'dark';
      }
    } catch (_) {}

    return 'light';
  }

  function syncThemeAttributes() {
    const theme = detectHostTheme();
    for (const id of [OVERLAY_ID, DIALOG_ID, FAB_ID, TOAST_ID]) {
      const el = document.getElementById(id);
      if (el) el.dataset.theme = theme;
    }
    return theme;
  }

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
        touch-action: manipulation;
        user-select: none;
        -webkit-user-select: none;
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

      #${FAB_ID},
      #${DIALOG_ID},
      #${TOAST_ID} {
        --jy-ttg-surface: #ffffff;
        --jy-ttg-surface-subtle: #f4f7fb;
        --jy-ttg-surface-hover: #eef2f8;
        --jy-ttg-text: #151c27;
        --jy-ttg-text-muted: #52606d;
        --jy-ttg-border: #d0d8e2;
        --jy-ttg-border-subtle: #e4e9f0;
        --jy-ttg-input-bg: #ffffff;
        --jy-ttg-primary: #0ea5e9;
        --jy-ttg-primary-hover: #006591;
        --jy-ttg-primary-text: #006591;
        --jy-ttg-on-primary: #ffffff;
        --jy-ttg-banner-bg: rgba(201, 230, 255, 0.48);
        --jy-ttg-banner-border: #89ceff;
        --jy-ttg-banner-text: #004c6e;
        --jy-ttg-ok-bg: rgba(130, 245, 193, 0.28);
        --jy-ttg-ok-border: #68dba9;
        --jy-ttg-ok-text: #006c4a;
        --jy-ttg-warn-bg: rgba(255, 220, 189, 0.45);
        --jy-ttg-warn-border: #f59e0b;
        --jy-ttg-warn-text: #8a5100;
        --jy-ttg-err-bg: #ffdad6;
        --jy-ttg-err-border: #ba1a1a;
        --jy-ttg-err-text: #93000a;
        --jy-ttg-shadow: 0 20px 25px -5px rgba(17, 24, 39, 0.12), 0 8px 10px -6px rgba(17, 24, 39, 0.06);
        --jy-ttg-fab-shadow: 0 4px 12px rgba(17, 24, 39, 0.12);
      }

      #${FAB_ID}[data-theme="dark"],
      #${DIALOG_ID}[data-theme="dark"],
      #${TOAST_ID}[data-theme="dark"] {
        --jy-ttg-surface: #18181b;
        --jy-ttg-surface-subtle: #202024;
        --jy-ttg-surface-hover: #2c2c32;
        --jy-ttg-text: #f4f4f5;
        --jy-ttg-text-muted: #a1a1aa;
        --jy-ttg-border: rgba(255, 255, 255, 0.16);
        --jy-ttg-border-subtle: rgba(255, 255, 255, 0.1);
        --jy-ttg-input-bg: #0f0f12;
        --jy-ttg-primary: #0ea5e9;
        --jy-ttg-primary-hover: #38bdf8;
        --jy-ttg-primary-text: #7dd3fc;
        --jy-ttg-on-primary: #ffffff;
        --jy-ttg-banner-bg: rgba(14, 165, 233, 0.16);
        --jy-ttg-banner-border: rgba(56, 189, 248, 0.4);
        --jy-ttg-banner-text: #bae6fd;
        --jy-ttg-ok-bg: rgba(16, 185, 129, 0.16);
        --jy-ttg-ok-border: rgba(52, 211, 153, 0.4);
        --jy-ttg-ok-text: #6ee7b7;
        --jy-ttg-warn-bg: rgba(245, 158, 11, 0.18);
        --jy-ttg-warn-border: rgba(251, 191, 36, 0.45);
        --jy-ttg-warn-text: #fde68a;
        --jy-ttg-err-bg: rgba(239, 68, 68, 0.18);
        --jy-ttg-err-border: rgba(248, 113, 113, 0.5);
        --jy-ttg-err-text: #fca5a5;
        --jy-ttg-shadow: 0 24px 50px rgba(0, 0, 0, 0.55);
        --jy-ttg-fab-shadow: 0 4px 16px rgba(0, 0, 0, 0.42);
      }

      #${FAB_ID} {
        position: fixed;
        bottom: 20px;
        right: 20px;
        z-index: 2147483645;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 8px 14px;
        border-radius: 9999px;
        border: 1px solid var(--jy-ttg-border);
        background: var(--jy-ttg-surface);
        color: var(--jy-ttg-text);
        font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        font-size: 13px;
        font-weight: 500;
        line-height: 1;
        cursor: pointer;
        box-shadow: var(--jy-ttg-fab-shadow);
        transition: background-color 0.15s ease, transform 0.12s ease, border-color 0.15s ease;
      }
      #${FAB_ID}:hover {
        background: var(--jy-ttg-surface-hover);
      }
      #${FAB_ID}:active {
        transform: scale(0.96);
      }
      #${FAB_ID} svg {
        width: 16px;
        height: 16px;
        fill: currentColor;
        display: block;
        flex-shrink: 0;
      }
      #${FAB_ID} .jy-ttg-fab-plane {
        color: var(--jy-ttg-primary-text);
      }
      #${FAB_ID} .jy-ttg-fab-gear {
        color: var(--jy-ttg-text-muted);
        width: 15px;
        height: 15px;
      }
      @media (max-width: 640px) {
        #${FAB_ID} {
          bottom: 14px;
          right: 14px;
          padding: 7px 12px;
          font-size: 12px;
        }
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
        font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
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
        background: rgba(21, 28, 39, 0.45);
        backdrop-filter: blur(2px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      }
      #${OVERLAY_ID}[data-theme="dark"] {
        background: rgba(0, 0, 0, 0.64);
      }

      #${DIALOG_ID} {
        width: min(580px, 100%);
        max-height: 90vh;
        overflow-y: auto;
        background: var(--jy-ttg-surface);
        color: var(--jy-ttg-text);
        border: 1px solid var(--jy-ttg-border);
        border-radius: 14px;
        padding: 24px;
        box-shadow: var(--jy-ttg-shadow);
        box-sizing: border-box;
      }
      #${DIALOG_ID} * {
        box-sizing: border-box;
      }
      #${DIALOG_ID} .jy-ttg-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin-bottom: 16px;
      }
      #${DIALOG_ID} h2 {
        margin: 0;
        font-size: 19px;
        line-height: 26px;
        font-weight: 600;
        letter-spacing: -0.01em;
        color: var(--jy-ttg-text);
      }
      #${DIALOG_ID} .jy-ttg-icon-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 32px;
        height: 32px;
        padding: 0;
        border: none;
        border-radius: 9999px;
        background: transparent;
        color: var(--jy-ttg-text-muted);
        cursor: pointer;
        flex-shrink: 0;
      }
      #${DIALOG_ID} .jy-ttg-icon-btn:hover {
        background: var(--jy-ttg-surface-hover);
        color: var(--jy-ttg-text);
      }
      #${DIALOG_ID} .jy-ttg-icon-btn svg {
        width: 18px;
        height: 18px;
        fill: currentColor;
      }

      #${DIALOG_ID} .jy-ttg-notice {
        display: none;
        align-items: center;
        gap: 10px;
        margin: 0 0 18px;
        padding: 11px 14px;
        border-radius: 10px;
        background: var(--jy-ttg-banner-bg);
        border: 1px solid var(--jy-ttg-banner-border);
        color: var(--jy-ttg-banner-text);
        font-size: 13.5px;
        font-weight: 500;
        line-height: 1.45;
      }
      #${DIALOG_ID} .jy-ttg-notice.is-visible {
        display: flex;
      }
      #${DIALOG_ID} .jy-ttg-notice svg {
        width: 18px;
        height: 18px;
        fill: currentColor;
        flex-shrink: 0;
      }

      #${DIALOG_ID} .jy-ttg-section-title {
        margin: 0 0 14px;
        font-size: 15px;
        font-weight: 600;
        color: var(--jy-ttg-text);
      }

      #${DIALOG_ID} .jy-ttg-field {
        margin-bottom: 16px;
      }
      #${DIALOG_ID} .jy-ttg-label {
        display: block;
        margin-bottom: 6px;
        font-size: 13.5px;
        font-weight: 500;
        color: var(--jy-ttg-text);
      }
      #${DIALOG_ID} .jy-ttg-input-wrap {
        position: relative;
        display: flex;
        align-items: center;
      }
      #${DIALOG_ID} input[type="text"],
      #${DIALOG_ID} input[type="url"],
      #${DIALOG_ID} input[type="password"],
      #${DIALOG_ID} textarea {
        width: 100%;
        padding: 10px 12px;
        border-radius: 8px;
        border: 1px solid var(--jy-ttg-border);
        background: var(--jy-ttg-input-bg);
        color: var(--jy-ttg-text);
        font-size: 14px;
        line-height: 20px;
        font-family: inherit;
        transition: border-color 0.15s ease, box-shadow 0.15s ease;
      }
      #${DIALOG_ID} input[type="text"]:focus,
      #${DIALOG_ID} input[type="url"]:focus,
      #${DIALOG_ID} input[type="password"]:focus,
      #${DIALOG_ID} textarea:focus {
        outline: none;
        border-color: var(--jy-ttg-primary);
        box-shadow: 0 0 0 3px rgba(14, 165, 233, 0.22);
      }
      #${DIALOG_ID} input.has-trailing-icon {
        padding-right: 38px;
      }
      #${DIALOG_ID} input.has-trailing-btn {
        padding-right: 68px;
      }
      #${DIALOG_ID} input[aria-invalid="true"] {
        border-color: var(--jy-ttg-err-border);
      }
      #${DIALOG_ID} input[aria-invalid="true"]:focus {
        box-shadow: 0 0 0 3px rgba(186, 26, 26, 0.2);
      }
      #${DIALOG_ID} .jy-ttg-input-icon {
        position: absolute;
        right: 11px;
        display: none;
        align-items: center;
        color: var(--jy-ttg-ok-text);
        pointer-events: none;
      }
      #${DIALOG_ID} .jy-ttg-input-icon.is-visible {
        display: inline-flex;
      }
      #${DIALOG_ID} .jy-ttg-input-icon svg {
        width: 18px;
        height: 18px;
        fill: currentColor;
      }
      #${DIALOG_ID} .jy-ttg-inline-toggle {
        position: absolute;
        right: 6px;
        border: none;
        background: transparent;
        color: var(--jy-ttg-primary-text);
        font-size: 12.5px;
        font-weight: 500;
        padding: 5px 9px;
        border-radius: 6px;
        cursor: pointer;
      }
      #${DIALOG_ID} .jy-ttg-inline-toggle:hover {
        background: var(--jy-ttg-banner-bg);
      }
      #${DIALOG_ID} .jy-ttg-field-hint {
        margin: 5px 0 0;
        font-size: 12px;
        line-height: 16px;
        color: var(--jy-ttg-text-muted);
        min-height: 16px;
      }
      #${DIALOG_ID} .jy-ttg-field-hint[data-state="valid"] {
        color: var(--jy-ttg-ok-text);
        font-weight: 500;
      }
      #${DIALOG_ID} .jy-ttg-field-hint[data-state="error"] {
        color: var(--jy-ttg-err-text);
        font-weight: 500;
      }
      #${DIALOG_ID} textarea {
        min-height: 76px;
        resize: vertical;
        font-size: 12.5px;
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      }

      #${DIALOG_ID} .jy-ttg-login-card {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 11px 14px;
        border-radius: 10px;
        border: 1px solid var(--jy-ttg-border);
        background: var(--jy-ttg-surface-subtle);
        color: var(--jy-ttg-text);
      }
      #${DIALOG_ID} .jy-ttg-login-card[data-ok="1"] {
        background: var(--jy-ttg-ok-bg);
        border-color: var(--jy-ttg-ok-border);
        color: var(--jy-ttg-ok-text);
      }
      #${DIALOG_ID} .jy-ttg-login-card[data-warn="1"] {
        background: var(--jy-ttg-warn-bg);
        border-color: var(--jy-ttg-warn-border);
        color: var(--jy-ttg-warn-text);
      }
      #${DIALOG_ID} .jy-ttg-login-main {
        display: flex;
        align-items: center;
        gap: 9px;
        min-width: 0;
        font-size: 13.5px;
        font-weight: 500;
        line-height: 1.4;
      }
      #${DIALOG_ID} .jy-ttg-login-icon {
        display: inline-flex;
        flex-shrink: 0;
      }
      #${DIALOG_ID} .jy-ttg-login-icon svg {
        width: 19px;
        height: 19px;
        fill: currentColor;
      }

      #${DIALOG_ID} .jy-ttg-advanced-wrap {
        margin-top: 16px;
      }
      #${DIALOG_ID} .jy-ttg-accordion-btn {
        width: 100%;
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 6px 2px;
        border: none;
        background: transparent;
        color: var(--jy-ttg-text-muted);
        font-size: 13.5px;
        font-weight: 500;
        text-align: left;
        cursor: pointer;
      }
      #${DIALOG_ID} .jy-ttg-accordion-btn:hover {
        color: var(--jy-ttg-text);
      }
      #${DIALOG_ID} .jy-ttg-chevron {
        display: inline-flex;
        transition: transform 0.16s ease;
        flex-shrink: 0;
      }
      #${DIALOG_ID} .jy-ttg-chevron svg {
        width: 18px;
        height: 18px;
        fill: currentColor;
      }
      #${DIALOG_ID} .jy-ttg-accordion-btn[aria-expanded="true"] .jy-ttg-chevron {
        transform: rotate(90deg);
      }
      #${DIALOG_ID} .jy-ttg-advanced-panel {
        margin-top: 12px;
        padding-top: 14px;
        border-top: 1px solid var(--jy-ttg-border-subtle);
      }
      #${DIALOG_ID} .jy-ttg-advanced-panel[hidden] {
        display: none;
      }

      #${DIALOG_ID} .jy-ttg-btn-row {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 8px;
      }
      #${DIALOG_ID} .jy-ttg-check-list {
        display: flex;
        flex-direction: column;
        gap: 4px;
        margin-top: 10px;
      }
      #${DIALOG_ID} .jy-ttg-check {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 6px 0;
        font-size: 13px;
        color: var(--jy-ttg-text);
        cursor: pointer;
      }
      #${DIALOG_ID} .jy-ttg-help-box {
        margin-top: 10px;
        padding: 10px 12px;
        border-radius: 8px;
        background: var(--jy-ttg-surface-subtle);
        border: 1px solid var(--jy-ttg-border-subtle);
        font-size: 12px;
        color: var(--jy-ttg-text-muted);
        line-height: 1.55;
      }

      #${DIALOG_ID} .jy-ttg-test-status {
        display: none;
        margin-top: 14px;
        padding: 9px 12px;
        border-radius: 8px;
        font-size: 13px;
        line-height: 1.45;
        border: 1px solid var(--jy-ttg-border);
        background: var(--jy-ttg-surface-subtle);
        color: var(--jy-ttg-text);
      }
      #${DIALOG_ID} .jy-ttg-test-status.is-visible {
        display: block;
      }
      #${DIALOG_ID} .jy-ttg-test-status[data-state="ok"] {
        background: var(--jy-ttg-ok-bg);
        border-color: var(--jy-ttg-ok-border);
        color: var(--jy-ttg-ok-text);
      }
      #${DIALOG_ID} .jy-ttg-test-status[data-state="error"] {
        background: var(--jy-ttg-err-bg);
        border-color: var(--jy-ttg-err-border);
        color: var(--jy-ttg-err-text);
      }
      #${DIALOG_ID} .jy-ttg-test-status[data-state="warn"] {
        background: var(--jy-ttg-warn-bg);
        border-color: var(--jy-ttg-warn-border);
        color: var(--jy-ttg-warn-text);
      }

      #${DIALOG_ID} .jy-ttg-pill-btn {
        border: 1px solid var(--jy-ttg-border);
        background: var(--jy-ttg-surface);
        color: var(--jy-ttg-text);
        border-radius: 9999px;
        padding: 7px 15px;
        font-size: 13px;
        font-weight: 500;
        line-height: 18px;
        cursor: pointer;
        flex-shrink: 0;
        transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
      }
      #${DIALOG_ID} .jy-ttg-pill-btn:hover:not(:disabled) {
        background: var(--jy-ttg-surface-hover);
      }
      #${DIALOG_ID} .jy-ttg-pill-btn:disabled {
        opacity: 0.6;
        cursor: wait;
      }
      #${DIALOG_ID} .jy-ttg-pill-btn.primary {
        background: var(--jy-ttg-primary);
        border-color: var(--jy-ttg-primary);
        color: var(--jy-ttg-on-primary);
        font-weight: 600;
      }
      #${DIALOG_ID} .jy-ttg-pill-btn.primary:hover:not(:disabled) {
        background: var(--jy-ttg-primary-hover);
        border-color: var(--jy-ttg-primary-hover);
      }

      #${DIALOG_ID} .jy-ttg-ghost-btn {
        border: 1px solid transparent;
        background: transparent;
        color: var(--jy-ttg-text-muted);
        border-radius: 8px;
        padding: 7px 10px;
        font-size: 13px;
        font-weight: 500;
        cursor: pointer;
        transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;
      }
      #${DIALOG_ID} .jy-ttg-ghost-btn:hover {
        color: var(--jy-ttg-text);
        background: var(--jy-ttg-surface-hover);
      }
      #${DIALOG_ID} .jy-ttg-ghost-btn[data-confirm-reset="1"] {
        background: var(--jy-ttg-err-bg);
        border-color: var(--jy-ttg-err-border);
        color: var(--jy-ttg-err-text);
        font-weight: 600;
      }

      #${DIALOG_ID} .jy-ttg-footer {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        margin-top: 20px;
        padding-top: 16px;
        border-top: 1px solid var(--jy-ttg-border-subtle);
      }
      #${DIALOG_ID} .jy-ttg-footer-actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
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

    toast.dataset.theme = detectHostTheme();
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
      dismissBtn.setAttribute('aria-label', 'Dismiss notification');
      dismissBtn.textContent = 'Dismiss';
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
        text: sourceLabel
          ? `Not connected — ${sourceLabel}`
          : 'Not connected yet — click Auto-detect to connect',
        ok: false,
        warn: false,
      };
    }
    const sourceSuffix = sourceLabel ? ` (${sourceLabel})` : '';
    if (info.hasSessionId) {
      return {
        text: `Connected — ready to send high-res images${sourceSuffix}`,
        ok: true,
        warn: false,
      };
    }
    return {
      text: `Incomplete login detected${sourceSuffix} — try Auto-detect again or paste login details in Advanced Settings`,
      ok: false,
      warn: true,
    };
  }

  function testBotConnection(botBaseUrl, botToken, endpointPath) {
    if (typeof GM_xmlhttpRequest !== 'function') {
      return Promise.resolve({
        state: 'error',
        message: 'Connection test is unavailable in this browser environment.',
      });
    }
    const base = normalizeBaseUrl(botBaseUrl);
    const endpoint = normalizeEndpointPath(endpointPath);
    return new Promise((resolve) => {
      GM_xmlhttpRequest({
        method: 'POST',
        url: `${base}${endpoint}`,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${botToken}`,
        },
        data: JSON.stringify({ dryRun: true }),
        timeout: 15000,
        onload(res) {
          if ((res.status >= 200 && res.status < 300) || res.status === 400 || res.status === 422) {
            resolve({
              state: 'ok',
              message: 'Connection succeeded — Bot address is reachable and your token was accepted.',
            });
          } else if (res.status === 401 || res.status === 403) {
            resolve({
              state: 'error',
              message: 'Bot address is reachable, but your Bot Token was rejected. Check your token and try again.',
            });
          } else if (res.status === 404) {
            resolve({
              state: 'warn',
              message: 'Bot address is reachable, but the endpoint path was not found (404). Check Advanced Settings.',
            });
          } else if (res.status === 405) {
            resolve({
              state: 'warn',
              message: 'Bot address responded with HTTP 405. Check the custom path in Advanced Settings.',
            });
          } else {
            resolve({
              state: 'error',
              message: `Bot server returned an error (HTTP ${res.status}). Check your Bot service status.`,
            });
          }
        },
        onerror() {
          resolve({
            state: 'error',
            message: 'Could not reach the Bot address. Check the URL and your network connection.',
          });
        },
        ontimeout() {
          resolve({
            state: 'error',
            message: 'Connection timed out. Make sure your Bot service is online.',
          });
        },
      });
    });
  }

  function openSettingsModal(noticeText = '', options = {}) {
    ensureStyle();
    if (typeof activeModalCleanup === 'function') {
      activeModalCleanup({ keepPending: true });
    }
    const existing = document.getElementById(OVERLAY_ID);
    if (existing) existing.remove();

    const current = loadConfig();
    const theme = detectHostTheme();
    const hasPendingPost = Boolean(options.hasPendingPost || pendingSend);

    const overlay = document.createElement('div');
    overlay.id = OVERLAY_ID;
    overlay.dataset.jyThreadsCustomUi = '1';
    overlay.dataset.theme = theme;

    const dialog = document.createElement('div');
    dialog.id = DIALOG_ID;
    dialog.dataset.theme = theme;
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'jy-ttg-modal-title');

    const bannerMessage = noticeText
      ? String(noticeText)
      : hasPendingPost
        ? '1 post waiting to send — save settings to send it now.'
        : '';

    dialog.innerHTML = `
      <div class="jy-ttg-header">
        <h2 id="jy-ttg-modal-title">Threads Telegram Bot Settings</h2>
        <button type="button" class="jy-ttg-icon-btn" data-action="close" aria-label="Close settings">${ICON_CLOSE}</button>
      </div>

      <div class="jy-ttg-notice" data-notice role="status">
        ${ICON_INFO}
        <span data-notice-text></span>
      </div>

      <div class="jy-ttg-essential">
        <h3 class="jy-ttg-section-title">Essential Setup</h3>

        <div class="jy-ttg-field">
          <label class="jy-ttg-label" for="jy-ttg-bot-url">Bot Address</label>
          <div class="jy-ttg-input-wrap">
            <input id="jy-ttg-bot-url" class="has-trailing-icon" type="url" data-key="botBaseUrl" placeholder="https://bot.example.workers.dev" autocomplete="url">
            <span class="jy-ttg-input-icon" data-url-valid-icon>${ICON_CHECK_CIRCLE}</span>
          </div>
          <p class="jy-ttg-field-hint" data-url-hint role="status"></p>
        </div>

        <div class="jy-ttg-field">
          <label class="jy-ttg-label" for="jy-ttg-bot-token">Bot Token</label>
          <div class="jy-ttg-input-wrap">
            <input id="jy-ttg-bot-token" class="has-trailing-btn" type="password" data-key="botToken" placeholder="Paste your Bot Token" autocomplete="off">
            <button type="button" class="jy-ttg-inline-toggle" data-action="toggle-token">Show</button>
          </div>
        </div>

        <div class="jy-ttg-field">
          <span class="jy-ttg-label">Threads Login</span>
          <div class="jy-ttg-login-card" data-cookie-status role="status">
            <div class="jy-ttg-login-main">
              <span class="jy-ttg-login-icon" data-cookie-icon>${ICON_INFO}</span>
              <span data-cookie-text></span>
            </div>
            <button type="button" class="jy-ttg-pill-btn" data-action="read-cookie">Auto-detect</button>
          </div>
        </div>
      </div>

      <div class="jy-ttg-advanced-wrap">
        <button type="button" class="jy-ttg-accordion-btn" data-action="toggle-advanced" aria-expanded="false" aria-controls="jy-ttg-advanced-panel">
          <span class="jy-ttg-chevron">${ICON_CHEVRON}</span>
          <span>Advanced Settings (custom path, manual login paste, and send options)</span>
        </button>

        <div id="jy-ttg-advanced-panel" class="jy-ttg-advanced-panel" data-advanced-panel hidden>
          <div class="jy-ttg-field">
            <label class="jy-ttg-label" for="jy-ttg-endpoint-path">Custom Endpoint Path</label>
            <input id="jy-ttg-endpoint-path" type="text" data-key="endpointPath" placeholder="/v1/threads-push">
          </div>

          <div class="jy-ttg-field">
            <label class="jy-ttg-label" for="jy-ttg-manual-cookie">Manual Threads Login Paste</label>
            <textarea id="jy-ttg-manual-cookie" data-key="threadsCookie" placeholder="Paste exported browser login text (Cookie header, Cookie-Editor JSON, or cookies.txt)"></textarea>
            <div class="jy-ttg-btn-row">
              <button type="button" class="jy-ttg-pill-btn" data-action="normalize-cookie">Format &amp; Check</button>
              <button type="button" class="jy-ttg-pill-btn" data-action="clear-cookie">Clear</button>
            </div>
            <div class="jy-ttg-help-box">
              If Auto-detect cannot read your login in this browser, export your Threads site cookies using a cookie manager extension or copy the Cookie header from your browser's Network inspector, then paste it above.
            </div>
          </div>

          <div class="jy-ttg-check-list">
            <label class="jy-ttg-check">
              <span>Refresh Threads login automatically before sending</span>
              <input type="checkbox" data-key="autoRefreshCookie">
            </label>
            <label class="jy-ttg-check">
              <span>Require Threads login before sending posts</span>
              <input type="checkbox" data-key="requireCookie">
            </label>
            <label class="jy-ttg-check">
              <span>Include image links and post text when sending</span>
              <input type="checkbox" data-key="includeMediaPayload">
            </label>
            <label class="jy-ttg-check">
              <span>Only show the send button on posts with photos</span>
              <input type="checkbox" data-key="onlyWithPhoto">
            </label>
          </div>
        </div>
      </div>

      <div class="jy-ttg-test-status" data-test-status role="status"></div>

      <div class="jy-ttg-footer">
        <button type="button" class="jy-ttg-ghost-btn" data-action="reset">Reset Defaults</button>
        <div class="jy-ttg-footer-actions">
          <button type="button" class="jy-ttg-pill-btn" data-action="test-connection">Test Connection</button>
          <button type="button" class="jy-ttg-pill-btn" data-action="close">Cancel</button>
          <button type="button" class="jy-ttg-pill-btn primary" data-action="save">${hasPendingPost ? 'Save & Send Post' : 'Save Settings'}</button>
        </div>
      </div>
    `;

    const noticeEl = dialog.querySelector('[data-notice]');
    const noticeTextEl = dialog.querySelector('[data-notice-text]');
    if (bannerMessage) {
      noticeTextEl.textContent = bannerMessage;
      noticeEl.classList.add('is-visible');
    }

    for (const input of dialog.querySelectorAll('[data-key]')) {
      const key = input.dataset.key;
      if (input.type === 'checkbox') {
        input.checked = Boolean(current[key]);
      } else {
        input.value = String(current[key] ?? '');
      }
    }

    const urlInput = dialog.querySelector('input[data-key="botBaseUrl"]');
    const urlHintEl = dialog.querySelector('[data-url-hint]');
    const urlValidIcon = dialog.querySelector('[data-url-valid-icon]');
    const tokenInput = dialog.querySelector('input[data-key="botToken"]');
    const endpointInput = dialog.querySelector('input[data-key="endpointPath"]');
    const cookieArea = dialog.querySelector('textarea[data-key="threadsCookie"]');
    const statusCard = dialog.querySelector('[data-cookie-status]');
    const statusIconEl = dialog.querySelector('[data-cookie-icon]');
    const statusTextEl = dialog.querySelector('[data-cookie-text]');
    const testStatusEl = dialog.querySelector('[data-test-status]');
    const resetBtn = dialog.querySelector('button[data-action="reset"]');
    const advancedBtn = dialog.querySelector('button[data-action="toggle-advanced"]');
    const advancedPanel = dialog.querySelector('[data-advanced-panel]');

    let resetConfirmTimer = null;
    let isTestingConnection = false;
    let isModalClosed = false;

    const disarmReset = () => {
      clearTimeout(resetConfirmTimer);
      resetConfirmTimer = null;
      if (resetBtn) {
        delete resetBtn.dataset.confirmReset;
        resetBtn.textContent = 'Reset Defaults';
      }
    };

    const setTestStatus = (state, message) => {
      if (!message) {
        testStatusEl.classList.remove('is-visible');
        testStatusEl.textContent = '';
        delete testStatusEl.dataset.state;
        return;
      }
      testStatusEl.dataset.state = state;
      testStatusEl.textContent = message;
      testStatusEl.classList.add('is-visible');
    };

    const updateUrlValidation = ({ showEmptyError = false } = {}) => {
      const res = validateBotBaseUrl(urlInput.value);
      if (res.empty && !showEmptyError) {
        urlInput.removeAttribute('aria-invalid');
        urlValidIcon.classList.remove('is-visible');
        urlHintEl.textContent = '';
        delete urlHintEl.dataset.state;
        return res;
      }
      if (res.valid) {
        urlInput.setAttribute('aria-invalid', 'false');
        urlValidIcon.classList.add('is-visible');
        urlHintEl.textContent = res.message;
        urlHintEl.dataset.state = 'valid';
      } else {
        urlInput.setAttribute('aria-invalid', 'true');
        urlValidIcon.classList.remove('is-visible');
        urlHintEl.textContent = res.message;
        urlHintEl.dataset.state = 'error';
      }
      return res;
    };

    const updateCookieStatus = (sourceLabel = '') => {
      const status = formatCookieStatus(cookieArea.value, sourceLabel);
      statusTextEl.textContent = status.text;
      statusCard.dataset.ok = status.ok ? '1' : '0';
      statusCard.dataset.warn = status.warn ? '1' : '0';
      statusIconEl.innerHTML = status.ok ? ICON_CHECK_CIRCLE : status.warn ? ICON_WARN : ICON_INFO;
    };

    updateUrlValidation({ showEmptyError: false });
    updateCookieStatus();

    urlInput.addEventListener('input', () => {
      updateUrlValidation({ showEmptyError: false });
      setTestStatus('', '');
    });
    tokenInput.addEventListener('input', () => {
      setTestStatus('', '');
    });
    cookieArea.addEventListener('input', () => updateCookieStatus());

    const closeModal = ({ keepPending = false } = {}) => {
      if (isModalClosed) return;
      isModalClosed = true;
      disarmReset();
      document.removeEventListener('keydown', onKeyDown);
      if (activeModalCleanup === closeModal) {
        activeModalCleanup = null;
      }
      if (!keepPending) {
        pendingSend = null;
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

      if (action !== 'reset') {
        disarmReset();
      }

      if (action === 'close') {
        closeModal();
        return;
      }

      if (action === 'toggle-advanced') {
        const isExpanded = advancedBtn.getAttribute('aria-expanded') === 'true';
        advancedBtn.setAttribute('aria-expanded', isExpanded ? 'false' : 'true');
        advancedPanel.hidden = isExpanded;
        return;
      }

      if (action === 'toggle-token') {
        const isPassword = tokenInput.type === 'password';
        tokenInput.type = isPassword ? 'text' : 'password';
        btn.textContent = isPassword ? 'Hide' : 'Show';
        return;
      }

      if (action === 'normalize-cookie') {
        cookieArea.value = normalizeCookieInput(cookieArea.value);
        updateCookieStatus('formatted');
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
        btn.textContent = 'Detecting...';
        try {
          const res = await readBrowserCookies();
          if (res.cookieString) {
            cookieArea.value = res.cookieString;
            const sourceText = res.source === 'gm_cookie' ? 'auto-detected' : 'limited browser access';
            updateCookieStatus(sourceText);
          } else {
            updateCookieStatus(res.error ? 'unable to read browser login' : '');
          }
        } finally {
          btn.disabled = false;
          btn.textContent = originalText;
        }
        return;
      }

      if (action === 'test-connection') {
        if (isTestingConnection || btn.disabled) return;
        const urlCheck = updateUrlValidation({ showEmptyError: true });
        if (!urlCheck.valid) {
          setTestStatus('error', urlCheck.message);
          urlInput.focus();
          return;
        }
        const tokenVal = String(tokenInput.value || '').trim();
        if (!tokenVal) {
          setTestStatus('error', 'Enter your Bot Token before testing the connection.');
          tokenInput.focus();
          return;
        }
        isTestingConnection = true;
        btn.disabled = true;
        const originalText = btn.textContent;
        btn.textContent = 'Testing...';
        setTestStatus('info', 'Testing connection to your Bot...');
        try {
          const result = await testBotConnection(urlCheck.normalized, tokenVal, endpointInput.value);
          if (isModalClosed || !dialog.isConnected) return;
          setTestStatus(result.state, result.message);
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
        if (btn.dataset.confirmReset !== '1') {
          btn.dataset.confirmReset = '1';
          btn.textContent = 'Confirm Reset?';
          resetConfirmTimer = setTimeout(() => {
            disarmReset();
          }, 5000);
          return;
        }
        disarmReset();
        saveConfig(DEFAULT_CONFIG);
        for (const input of dialog.querySelectorAll('[data-key]')) {
          const key = input.dataset.key;
          if (input.type === 'checkbox') input.checked = Boolean(config[key]);
          else input.value = String(config[key] ?? '');
        }
        updateUrlValidation({ showEmptyError: false });
        updateCookieStatus();
        setTestStatus('', '');
        syncAllPosts(document, { force: true });
        showToast('Settings reset to defaults');
        return;
      }

      if (action === 'save') {
        const urlCheck = updateUrlValidation({ showEmptyError: true });
        if (!urlCheck.valid) {
          urlInput.focus();
          return;
        }

        const next = { ...config };
        for (const input of dialog.querySelectorAll('[data-key]')) {
          const key = input.dataset.key;
          if (input.type === 'checkbox') next[key] = input.checked;
          else next[key] = input.value;
        }
        saveConfig(next);
        const queued = pendingSend;
        pendingSend = null;
        closeModal({ keepPending: false });
        syncAllPosts(document, { force: true });

        if (queued) {
          showToast('Settings saved — sending your post...');
          executePostSend(queued.payload, queued.btn);
        } else {
          showToast('Settings saved');
        }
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

  async function sendToBot(payload, btn = null) {
    const cfg = loadConfig();
    const urlCheck = validateBotBaseUrl(cfg.botBaseUrl);
    if (!urlCheck.valid || !cfg.botToken) {
      pendingSend = { payload, btn };
      openSettingsModal(
        '1 post waiting to send — enter your Bot Address and Bot Token, then save to send it now.',
        { hasPendingPost: true },
      );
      throw createAbortError('Bot Address and Bot Token are required');
    }

    const cookieStr = await resolveCookieForPush(cfg);
    if (cfg.requireCookie && !cookieStr) {
      pendingSend = { payload, btn };
      openSettingsModal(
        '1 post waiting to send — connect your Threads login, then save to send it now.',
        { hasPendingPost: true },
      );
      throw createAbortError('Threads login is required');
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

  const BTN_DEFAULT_TITLE = 'Send to Telegram Bot (right-click, Shift+click, or long-press for settings)';

  async function executePostSend(payload, btn = null) {
    const hasBtn = Boolean(btn && btn.isConnected);
    if (hasBtn) {
      btn.dataset.state = 'loading';
      btn.innerHTML = ICON_LOADING;
      btn.title = `Sending ${payload.url} to Telegram Bot...`;
    }

    try {
      await sendToBot(payload, btn);
      if (hasBtn) {
        btn.dataset.state = 'done';
        btn.innerHTML = ICON_DONE;
        btn.title = `Sent to Telegram Bot: ${payload.url}`;
      }
      showToast(`Sent to Telegram Bot: ${payload.url}`);
    } catch (err) {
      if (err && err.handledByUi) {
        if (hasBtn) {
          delete btn.dataset.state;
          btn.innerHTML = ICON_PLANE;
          btn.title = BTN_DEFAULT_TITLE;
        }
        return;
      }
      const msg = err instanceof Error ? err.message : String(err);
      if (hasBtn) {
        btn.dataset.state = 'error';
        btn.innerHTML = ICON_PLANE;
        btn.title = `Send failed: ${msg}`;
      }
      console.error('[jy-threads-tg-bot]', err);
      showToast(`Send failed: ${msg}`, 'error', {
        actions: [
          {
            label: 'Retry',
            action: 'retry',
            primary: true,
            onClick: () => {
              executePostSend(payload, btn);
            },
          },
          {
            label: 'Open Settings',
            action: 'open-settings',
            onClick: () => {
              pendingSend = { payload, btn };
              openSettingsModal(`Send failed: ${msg}`, { hasPendingPost: true });
            },
          },
        ],
      });
    }
  }

  function ensureFloatingSettingsButton() {
    ensureStyle();
    let fab = document.getElementById(FAB_ID);
    if (!fab) {
      fab = document.createElement('button');
      fab.id = FAB_ID;
      fab.dataset.jyThreadsCustomUi = '1';
      fab.type = 'button';
      fab.setAttribute('aria-label', 'Open Threads Telegram Bot Settings');
      fab.innerHTML = `
        <span class="jy-ttg-fab-plane">${ICON_PLANE}</span>
        <span class="jy-ttg-fab-gear">${ICON_SETTINGS}</span>
        <span>Bot Settings</span>
      `;
      fab.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openSettingsModal();
      });
      (document.body || document.documentElement).appendChild(fab);
    }
    fab.dataset.theme = detectHostTheme();
    return fab;
  }

  function createTelegramButton(postEl, actionBar) {
    const wrap = document.createElement('div');
    wrap.className = WRAP_CLASS;
    wrap.dataset.jyThreadsCustomUi = '1';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = BTN_CLASS;
    btn.title = BTN_DEFAULT_TITLE;
    btn.setAttribute('aria-label', 'Send to Telegram Bot');
    btn.innerHTML = ICON_PLANE;

    const stopEvent = (e) => {
      e.preventDefault();
      e.stopPropagation();
    };

    let longPressTimer = null;
    let longPressTriggered = false;
    let touchStartX = 0;
    let touchStartY = 0;

    const clearLongPress = () => {
      if (longPressTimer !== null) {
        clearTimeout(longPressTimer);
        longPressTimer = null;
      }
    };

    const startLongPress = (clientX, clientY) => {
      clearLongPress();
      longPressTriggered = false;
      touchStartX = clientX;
      touchStartY = clientY;
      longPressTimer = setTimeout(() => {
        longPressTimer = null;
        longPressTriggered = true;
        openSettingsModal();
      }, 550);
    };

    const checkLongPressMove = (clientX, clientY) => {
      if (longPressTimer === null) return;
      if (Math.hypot(clientX - touchStartX, clientY - touchStartY) > 10) {
        clearLongPress();
      }
    };

    btn.addEventListener('mousedown', stopEvent);
    btn.addEventListener('pointerdown', (e) => {
      stopEvent(e);
      if (e.pointerType === 'touch' || e.pointerType === 'pen') {
        startLongPress(e.clientX || 0, e.clientY || 0);
      }
    });
    btn.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' || e.pointerType === 'pen') {
        checkLongPressMove(e.clientX || 0, e.clientY || 0);
      }
    });
    btn.addEventListener('pointerup', clearLongPress);
    btn.addEventListener('pointercancel', clearLongPress);

    btn.addEventListener(
      'touchstart',
      (e) => {
        e.stopPropagation();
        const touch = e.touches && e.touches[0];
        startLongPress(touch ? touch.clientX : 0, touch ? touch.clientY : 0);
      },
      { passive: true },
    );
    btn.addEventListener(
      'touchmove',
      (e) => {
        const touch = e.touches && e.touches[0];
        if (touch) checkLongPressMove(touch.clientX, touch.clientY);
      },
      { passive: true },
    );
    btn.addEventListener('touchend', clearLongPress);
    btn.addEventListener('touchcancel', clearLongPress);

    btn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.stopPropagation();
      }
    });

    btn.addEventListener('contextmenu', (e) => {
      stopEvent(e);
      clearLongPress();
      openSettingsModal();
    });

    btn.addEventListener('click', async (e) => {
      stopEvent(e);
      clearLongPress();
      if (longPressTriggered) {
        longPressTriggered = false;
        return;
      }
      if (e.shiftKey) {
        openSettingsModal();
        return;
      }
      if (btn.dataset.state === 'loading') return;

      const postUrl = extractPostUrl(postEl);
      if (!postUrl) {
        showToast('Could not extract a post link from this thread', 'error');
        return;
      }

      const mediaUrls = extractPostMedia(postEl);
      const text = extractPostText(postEl, actionBar);
      await executePostSend({ url: postUrl, mediaUrls, text }, btn);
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
        showToast('Threads login connected and saved');
      } else {
        openSettingsModal('Could not auto-detect your full Threads login. Expand Advanced Settings to paste it manually.');
      }
    });
  }

  function init() {
    ensureStyle();
    ensureFloatingSettingsButton();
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

    if (document.documentElement && typeof MutationObserver === 'function') {
      const themeObserver = new MutationObserver(() => {
        syncThemeAttributes();
      });
      themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['class', 'data-theme', 'data-color-mode', 'style'],
      });
    }

    try {
      if (typeof window.matchMedia === 'function') {
        const mq = window.matchMedia('(prefers-color-scheme: dark)');
        if (typeof mq.addEventListener === 'function') {
          mq.addEventListener('change', () => syncThemeAttributes());
        }
      }
    } catch (_) {}
  }

  init();
})();
