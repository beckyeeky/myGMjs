// ==UserScript==
// @name         X Grok Visible Translator (Native First) [patch]
// @name:zh-TW   X Grok 自動繁中翻譯（原生優先）
// @name:zh-CN   X Grok 自动中文翻译（原生优先）
// @name:ja      X Grok 自動翻訳（ネイティブ優先）
// @name:ko      X Grok 자동 번역 (기본 번역 우선)
// @namespace    ben/x-grok-visible-translator
// @version      1.3.0
// @description  Translates visible posts into X's interface language (or a custom target language), preferring X's native control, and rewrites Grok translation dst_lang requests in one unified hook.
// @description:zh-TW 僅翻譯可視貼文；可跟隨 X 介面語言或自訂目標語言，優先使用 X 原生翻譯，並統一改寫 Grok 翻譯請求語言。
// @description:zh-CN 仅翻译可见帖子；可跟随 X 界面语言或自定义目标语言，优先使用 X 原生翻译，并统一改写 Grok 翻译请求目标语言。
// @description:ja 可視ポストのみを X の表示言語（またはカスタム言語）へ翻訳し、X の標準翻訳を優先します。
// @description:ko 보이는 게시물만 X 표시 언어(또는 사용자 지정 언어)로 번역하며, X 기본 번역을 우선 사용합니다.
// @match        https://x.com/*
// @match        https://twitter.com/*
// @match        https://pro.x.com/*
// @match        https://pro.twitter.com/*
// @match        https://grok.com/*
// @grant        none
// @run-at       document-start
// @license      MIT
// @author       llpgf (original); beckyeeky (fork)
// @source       https://github.com/llpgf/x-grok-visible-translate
// @homepageURL  https://github.com/llpgf/x-grok-visible-translate
// @supportURL   https://github.com/beckyeeky/myGMjs/issues
// @updateURL    https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Grok%20Visible%20Translator%20Patch.user.js
// @downloadURL  https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Grok%20Visible%20Translator%20Patch.user.js
// ==/UserScript==

(() => {
  'use strict';

  // The small queue is intentional: this is an undocumented X endpoint.
  const SETTINGS = { minChars: 2, maxConcurrent: 1, cacheTtlMs: 24 * 60 * 60 * 1000 };
  const API_URL = 'https://api.x.com/2/grok/translation.json';
  const FALLBACK_BEARER = 'AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA';
  const CACHE_KEY = 'x-grok-visible-translate-cache-v1';
  const USER_SETTINGS_KEY = 'x-grok-visible-translate-settings-v1';

  const LANGUAGES = [
    ['auto',  '自动跟随 X 界面语言 (Auto)'],
    ['zh',    '中文 (Chinese)'],
    ['zh-CN', '简体中文 (Simplified Chinese)'],
    ['zh-TW', '繁體中文 (Traditional Chinese)'],
    ['en',    'English'],
    ['ja',    '日本語 (Japanese)'],
    ['ko',    '한국어 (Korean)'],
    ['fr',    'Français (French)'],
    ['de',    'Deutsch (German)'],
    ['es',    'Español (Spanish)'],
    ['pt',    'Português (Portuguese)'],
    ['it',    'Italiano (Italian)'],
    ['ru',    'Русский (Russian)'],
    ['ar',    'العربية (Arabic)'],
    ['hi',    'हिन्दी (Hindi)'],
    ['th',    'ไทย (Thai)'],
    ['vi',    'Tiếng Việt (Vietnamese)'],
    ['id',    'Bahasa Indonesia'],
    ['ms',    'Bahasa Melayu'],
    ['tr',    'Türkçe (Turkish)'],
    ['nl',    'Nederlands (Dutch)'],
    ['pl',    'Polski (Polish)'],
    ['sv',    'Svenska (Swedish)'],
    ['da',    'Dansk (Danish)'],
    ['fi',    'Suomi (Finnish)'],
    ['no',    'Norsk (Norwegian)'],
    ['cs',    'Čeština (Czech)'],
    ['hu',    'Magyar (Hungarian)'],
    ['ro',    'Română (Romanian)'],
    ['uk',    'Українська (Ukrainian)'],
    ['bg',    'Български (Bulgarian)'],
    ['el',    'Ελληνικά (Greek)'],
    ['he',    'עברית (Hebrew)'],
    ['fa',    'فارسی (Persian)'],
    ['ur',    'اردو (Urdu)'],
    ['bn',    'বাংলা (Bengali)'],
    ['ta',    'தமிழ் (Tamil)'],
    ['te',    'తెలుగు (Telugu)'],
    ['mr',    'मराठी (Marathi)'],
    ['gu',    'ગુજરાતી (Gujarati)'],
    ['kn',    'ಕನ್ನಡ (Kannada)'],
    ['ml',    'മലയാളം (Malayalam)'],
    ['pa',    'ਪੰਜਾਬੀ (Punjabi)'],
  ];

  const DEFAULT_USER_SETTINGS = {
    targetLang: 'auto',
    autoTranslateVisible: true,
    rewriteDstLang: true,
  };

  const RETRY_LABELS = {
    en: 'Translation failed — retry',
    'zh-tw': '翻譯失敗，點此重試',
    'zh-cn': '翻译失败，点此重试',
    ja: '翻訳に失敗しました — 再試行',
    ko: '번역 실패 — 다시 시도',
  };
  const RETRY_CAUSES = {
    en: {
      rateLimit: 'Rate limited (429)',
      auth: (s) => `Auth error (${s})`,
      server: (s) => `Server error (${s})`,
      network: 'Network error',
    },
    'zh-tw': {
      rateLimit: '請求過於頻繁 (429)',
      auth: (s) => `驗證失敗 (${s})`,
      server: (s) => `伺服器錯誤 (${s})`,
      network: '網路連線失敗',
    },
    'zh-cn': {
      rateLimit: '请求过于频繁 (429)',
      auth: (s) => `认证失败 (${s})`,
      server: (s) => `服务器错误 (${s})`,
      network: '网络连接失败',
    },
    ja: {
      rateLimit: 'レート制限 (429)',
      auth: (s) => `認証エラー (${s})`,
      server: (s) => `サーバーエラー (${s})`,
      network: 'ネットワークエラー',
    },
    ko: {
      rateLimit: '요청 한도 초과 (429)',
      auth: (s) => `인증 오류 (${s})`,
      server: (s) => `서버 오류 (${s})`,
      network: '네트워크 오류',
    },
  };
  const UI_LABELS = {
    en: { original: 'Show original', translate: 'Show translation', loading: 'Translating…' },
    'zh-tw': { original: '顯示原文', translate: '顯示翻譯', loading: '翻譯中…' },
    'zh-cn': { original: '显示原文', translate: '显示翻译', loading: '翻译中…' },
    ja: { original: '原文を表示', translate: '翻訳を表示', loading: '翻訳中…' },
    ko: { original: '원문 보기', translate: '번역 보기', loading: '번역 중…' },
  };

  const state = {
    headers: {},
    queue: [],
    active: new Map(),
    jobs: new Map(),
    cache: new Map(),
    observed: new WeakSet(),
    intersecting: new Set(),
    versions: new WeakMap(),
    scanQueued: false,
    scanRoots: new Set(),
    cooldownUntil: 0,
    settingsEpoch: 0,
  };
  let closeSettingsModal = null;

  const idle = (typeof window !== 'undefined' && window.requestIdleCallback) || ((fn) => setTimeout(fn, 200));
  const sleep = (ms, signal) =>
    new Promise((resolve, reject) => {
      if (signal?.aborted) {
        const err = new Error('Aborted');
        err.name = 'AbortError';
        reject(err);
        return;
      }
      const onAbort = () => {
        clearTimeout(timer);
        const err = new Error('Aborted');
        err.name = 'AbortError';
        reject(err);
      };
      const timer = setTimeout(() => {
        signal?.removeEventListener?.('abort', onAbort);
        resolve();
      }, ms);
      signal?.addEventListener?.('abort', onAbort, { once: true });
    });

  function loadUserSettings() {
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(USER_SETTINGS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            return { ...DEFAULT_USER_SETTINGS, ...parsed };
          }
        }
      }
    } catch { /* ignore malformed storage */ }

    return { ...DEFAULT_USER_SETTINGS };
  }

  let userSettings = loadUserSettings();

  function saveUserSettings(next) {
    userSettings = { ...DEFAULT_USER_SETTINGS, ...next };
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(USER_SETTINGS_KEY, JSON.stringify(userSettings));
      }
    } catch { /* storage is optional */ }
  }

  function customRewriteLang() {
    if (!userSettings.rewriteDstLang) return null;
    const lang = String(userSettings.targetLang || 'auto').trim();
    return lang && lang !== 'auto' ? lang : null;
  }

  function uiLocale() {
    return (typeof document !== 'undefined' ? document.documentElement?.lang : '') || 'zh-TW';
  }

  function targetLang() {
    const custom = userSettings.targetLang && userSettings.targetLang !== 'auto'
      ? userSettings.targetLang
      : null;
    if (custom) return custom;
    const locale = uiLocale().toLowerCase();
    if (locale === 'zh-hant' || locale.startsWith('zh-hant-')) return 'zh-TW';
    if (locale === 'zh-hans' || locale.startsWith('zh-hans-')) return 'zh-CN';
    return locale;
  }

  function uiLabels() {
    const locale = uiLocale().toLowerCase();
    if (locale === 'zh-hant' || locale.startsWith('zh-hant-')) return UI_LABELS['zh-tw'];
    if (locale === 'zh-hans' || locale.startsWith('zh-hans-')) return UI_LABELS['zh-cn'];
    return UI_LABELS[locale] || UI_LABELS[locale.split('-')[0]] || UI_LABELS.en;
  }

  function loadCache() {
    try {
      if (typeof sessionStorage === 'undefined') return;
      const saved = JSON.parse(sessionStorage.getItem(CACHE_KEY) || '{}');
      const now = Date.now();
      Object.entries(saved).forEach(([id, item]) => {
        if (item && item.at > now - SETTINGS.cacheTtlMs && typeof item.text === 'string') {
          state.cache.set(id, item);
        }
      });
    } catch { /* malformed cache is disposable */ }
  }

  function saveCache() {
    const entries = [...state.cache.entries()].slice(-250);
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
      }
    } catch { /* cache is optional */ }
  }

  function captureHeaders(headers) {
    if (!headers) return;
    const list =
      typeof Headers !== 'undefined' && headers instanceof Headers
        ? [...headers.entries()]
        : Array.isArray(headers)
          ? headers
          : Object.entries(headers);
    for (const [rawName, rawValue] of list) {
      const name = String(rawName).toLowerCase();
      if (
        ['authorization', 'x-csrf-token', 'x-client-transaction-id', 'x-twitter-active-user', 'x-twitter-auth-type'].includes(name) &&
        rawValue
      ) {
        state.headers[name] = String(rawValue);
      }
    }
  }

  function isTranslationEndpoint(url) {
    return url.includes('/grok/translation.json') || url.includes('/2/grok/translation');
  }

  function rewriteDstLangJson(bodyText, nextLang) {
    const parsed = JSON.parse(bodyText);
    if (
      parsed &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed) &&
      Object.prototype.hasOwnProperty.call(parsed, 'dst_lang')
    ) {
      parsed.dst_lang = nextLang;
      return JSON.stringify(parsed);
    }
    return null;
  }

  // Single unified fetch + XHR hook: captures X API auth headers and optionally
  // rewrites dst_lang on Grok translation requests without double-wrapping.
  const originalFetch = window.fetch;
  if (typeof originalFetch === 'function') {
    window.fetch = function (input, init) {
      const url = typeof input === 'string'
        ? input
        : typeof Request !== 'undefined' && input instanceof Request
          ? input.url
          : input?.url || String(input);

      if (/api\.x\.com|(?:x|twitter)\.com\/i\/api/.test(url)) {
        captureHeaders(typeof Request !== 'undefined' && input instanceof Request ? input.headers : null);
        captureHeaders(init?.headers);
      }

      const nextLang = isTranslationEndpoint(url) ? customRewriteLang() : null;
      if (nextLang) {
        try {
          if (typeof Request !== 'undefined' && input instanceof Request && (!init || init.body == null)) {
            const args = arguments;
            return input.clone().text().then(
              (body) => {
                let newInit;
                try {
                  const rewritten = rewriteDstLangJson(body, nextLang);
                  if (rewritten !== null) {
                    newInit = Object.assign(
                      {
                        referrer: input.referrer,
                        referrerPolicy: input.referrerPolicy,
                      },
                      init,
                      { body: rewritten },
                    );
                  }
                } catch (e) {
                  console.warn('[Grok TL] ⚠️ 修改请求失败:', e);
                }
                return newInit ? originalFetch.call(this, input, newInit) : originalFetch.apply(this, args);
              },
              () => originalFetch.apply(this, args),
            );
          }

          if (init && typeof init.body === 'string' && init.body.includes('dst_lang')) {
            const rewritten = rewriteDstLangJson(init.body, nextLang);
            if (rewritten !== null) {
              const newInit = Object.assign({}, init, { body: rewritten });
              return originalFetch.call(this, input, newInit);
            }
          }
        } catch (e) {
          console.warn('[Grok TL] ⚠️ 修改请求失败:', e);
        }
      }

      return originalFetch.apply(this, arguments);
    };
  }

  if (typeof XMLHttpRequest !== 'undefined') {
    const originalOpen = XMLHttpRequest.prototype.open;
    const originalSetHeader = XMLHttpRequest.prototype.setRequestHeader;
    const originalSend = XMLHttpRequest.prototype.send;

    XMLHttpRequest.prototype.open = function (method, url) {
      this.__xTranslateUrl = String(url);
      this.__xTranslateHeaders = {};
      return originalOpen.apply(this, arguments);
    };

    XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
      if (this.__xTranslateHeaders) {
        this.__xTranslateHeaders[String(name).toLowerCase()] = String(value);
      }
      return originalSetHeader.apply(this, arguments);
    };

    XMLHttpRequest.prototype.send = function (body) {
      const url = this.__xTranslateUrl || '';
      if (/api\.x\.com|(?:x|twitter)\.com\/i\/api/.test(url)) {
        captureHeaders(this.__xTranslateHeaders);
      }

      const nextLang = isTranslationEndpoint(url) ? customRewriteLang() : null;
      if (nextLang && typeof body === 'string' && body.includes('dst_lang')) {
        try {
          const rewritten = rewriteDstLangJson(body, nextLang);
          if (rewritten !== null) body = rewritten;
        } catch (e) {
          console.warn('[Grok TL] ⚠️ XHR 修改失败:', e);
        }
      }

      return originalSend.call(this, body);
    };
  }

  // Stop here in non-DOM test harnesses (e.g. vm.runInNewContext).
  if (typeof document === 'undefined') return;

  if (document.documentElement) {
    document.documentElement.dataset.xGrokTranslatorReady = '1';
  }

  function tweetIdFor(textNode) {
    if (textNode.dataset.xGrokTweetId) return textNode.dataset.xGrokTweetId;
    const article = textNode.closest('article');
    // Quoted posts live in a nested link card or x-web [data-navigation-stop] with their own status link.
    const card = textNode.closest('[role="link"]');
    const scope = card && article && card !== article && article.contains(card) ? card : article;
    const match =
      scope?.querySelector('time')?.closest('a[href*="/status/"]')?.getAttribute('href')?.match(/\/status\/(\d+)/) ||
      scope?.querySelector('a[href*="/status/"]')?.getAttribute('href')?.match(/\/status\/(\d+)/);
    if (match) return (textNode.dataset.xGrokTweetId = match[1]);
    // X new x-web frontend: outer status wrapper may carry data-href="/user/status/<id>" without <time>.
    const hostDataHrefEl = article?.closest?.('[data-href*="/status/"]');
    const navStop = article?.closest?.('[data-navigation-stop]');
    if (hostDataHrefEl && (!navStop || navStop.contains(hostDataHrefEl))) {
      const hostMatch = (hostDataHrefEl.getAttribute('data-href') || '').match(/\/status\/(\d+)/);
      if (hostMatch) return (textNode.dataset.xGrokTweetId = hostMatch[1]);
    }
    // Last-resort compatibility path; X changes this private React shape often.
    for (let node = textNode, depth = 0; node && depth++ < 8; node = node.parentElement) {
      const key = Object.keys(node).find((name) => name.startsWith('__reactFiber$'));
      let fiber = key && node[key];
      for (let hops = 0; fiber && hops++ < 12; fiber = fiber.return) {
        const tweet = fiber.memoizedProps?.tweet;
        const id = tweet?.rest_id || tweet?.id_str;
        if (id) return (textNode.dataset.xGrokTweetId = id);
      }
    }
    return null;
  }

  function meaningfulText(text) {
    return text.replace(/https?:\/\/\S+|@\w+|[#\s_\p{Extended_Pictographic}]/gu, '').trim();
  }

  function hasNativeTranslation(article) {
    const nativeStates = new Set(
      Object.values(UI_LABELS).flatMap((labels) => [labels.original, labels.translate]),
    );
    return [...(article?.querySelectorAll('button, [role="button"], span') || [])].some((node) => {
      if (node.closest('[data-x-grok-toggle]')) return false;
      const aria = (node.getAttribute('aria-label') || '').trim();
      const text = (node.textContent || '').trim();
      return nativeStates.has(aria) || nativeStates.has(text);
    });
  }

  function shouldTranslate(node, options = {}) {
    const manual = Boolean(options?.manual);
    if (!manual && !userSettings.autoTranslateVisible) return false;
    const article = node.closest('article');
    const text = meaningfulText(node.textContent || '');
    if (!article || node.dataset.xGrokState || hasNativeTranslation(article) || text.length < SETTINGS.minChars) {
      return false;
    }
    const targetBase = targetLang().split('-')[0].toLowerCase();
    const language = (node.lang || '').toLowerCase();
    if (language === targetBase || language.startsWith(`${targetBase}-`)) return false;
    // Only fall back to the Han ratio when X omitted lang entirely.
    if (language) return true;
    const han = (text.match(/\p{Script=Han}/gu) || []).length;
    return !(targetBase === 'zh' && han / Math.max(text.length, 1) > 0.7);
  }

  function parseTranslation(raw) {
    let text = '';
    for (const line of raw.trim().split('\n')) {
      try {
        const json = JSON.parse(line);
        text += json.result?.text || json.translated_text || json.text || '';
      } catch { /* streaming framing can contain non-JSON lines */ }
    }
    return text.trim() || null;
  }

  function csrfCookie() {
    return document.cookie.match(/(?:^|; )ct0=([^;]*)/)?.[1] || '';
  }

  async function translate(id, signal, lang = targetLang()) {
    const cacheId = `${lang}:${id}`;
    const cached = state.cache.get(cacheId);
    if (cached && cached.at > Date.now() - SETTINGS.cacheTtlMs) return cached.text;
    for (let attempt = 0; attempt < 3; attempt++) {
      const headers = {
        authorization: state.headers.authorization || `Bearer ${decodeURIComponent(FALLBACK_BEARER)}`,
        'content-type': 'text/plain;charset=UTF-8',
        'x-csrf-token': state.headers['x-csrf-token'] || csrfCookie(),
        'x-twitter-active-user': 'yes',
        'x-twitter-client-language': lang,
        ...state.headers,
      };
      const response = await fetch(API_URL, {
        method: 'POST',
        credentials: 'include',
        headers,
        signal,
        body: JSON.stringify({ content_type: 'POST', id, dst_lang: lang }),
      });
      if (signal?.aborted) {
        const err = new Error('Aborted');
        err.name = 'AbortError';
        throw err;
      }
      const raw = await response.text();
      if (signal?.aborted) {
        const err = new Error('Aborted');
        err.name = 'AbortError';
        throw err;
      }
      if (response.ok) {
        const text = parseTranslation(raw);
        if (text) {
          state.cache.set(cacheId, { text, at: Date.now() });
          saveCache();
          return text;
        }
      }
      // Captured headers can go stale (e.g., csrf rotation); drop and retry once with fallback headers.
      if ([401, 403].includes(response.status) && attempt === 0) {
        state.headers = {};
        continue;
      }
      if (response.status === 429) {
        state.cooldownUntil = Math.max(state.cooldownUntil, Date.now() + 5_000 + Math.floor(Math.random() * 2_000));
      }
      if (![429, 500, 502, 503, 504].includes(response.status) || attempt === 2) {
        const err = new Error(`X translation HTTP ${response.status}`);
        err.status = response.status;
        throw err;
      }
      await sleep(600 * 2 ** attempt + Math.floor(Math.random() * 350), signal);
    }
  }

  function wrapperFor(node) {
    return node.parentElement?.querySelector(':scope > .x-grok-translation');
  }

  function showLoading(node) {
    let box;
    const timer = setTimeout(() => {
      if (node.dataset.xGrokState !== 'pending') return;
      box = document.createElement('small');
      box.className = 'x-grok-translation';
      box.textContent = uiLabels().loading;
      node.insertAdjacentElement('afterend', box);
    }, 150);
    return () => {
      clearTimeout(timer);
      box?.remove();
    };
  }

  function retryLocaleKey() {
    const locale = uiLocale().toLowerCase();
    if (locale === 'zh-hant' || locale.startsWith('zh-hant-')) return 'zh-tw';
    if (locale === 'zh-hans' || locale.startsWith('zh-hans-')) return 'zh-cn';
    if (RETRY_LABELS[locale]) return locale;
    const base = locale.split('-')[0];
    return RETRY_LABELS[base] ? base : 'en';
  }

  function retryLabel() {
    return RETRY_LABELS[retryLocaleKey()];
  }

  function retryCause(error) {
    if (!error) return '';
    const causes = RETRY_CAUSES[retryLocaleKey()] || RETRY_CAUSES.en;
    const status =
      typeof error.status === 'number'
        ? error.status
        : Number(String(error.message || '').match(/HTTP\s+(\d{3})/i)?.[1] || 0);
    if (status === 429) return causes.rateLimit;
    if (status === 401 || status === 403) return causes.auth(status);
    if (status >= 500 && status < 600) return causes.server(status);
    if (!status) return causes.network;
    return `HTTP ${status}`;
  }

  function formatRetryLabel(error) {
    const base = retryLabel();
    const cause = retryCause(error);
    return cause ? `${base} (${cause})` : base;
  }

  function clearRetry(node) {
    node.parentElement?.querySelector(':scope > .x-grok-retry')?.remove();
  }

  function addRetry(node, error) {
    clearRetry(node);
    const box = document.createElement('small');
    box.className = 'x-grok-retry';
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = formatRetryLabel(error);
    Object.assign(button.style, {
      border: '0',
      padding: '0',
      background: 'transparent',
      color: 'rgb(244, 33, 46)',
      cursor: 'pointer',
      font: 'inherit',
    });
    button.onclick = () => {
      box.remove();
      delete node.dataset.xGrokState;
      state.cache.delete(`${targetLang()}:${node.dataset.xGrokTweetId}`);
      enqueue(node, { manual: true });
    };
    box.append(button);
    node.insertAdjacentElement('afterend', box);
  }

  function render(node, translated, lang = targetLang()) {
    // Deliberately replace the original in the existing X text node: no second translation block.
    const existing = state.versions.get(node);
    if (!existing) {
      state.versions.set(node, {
        original: node.textContent || '',
        originalLang: node.lang,
        translated,
        translatedLang: lang,
        showingOriginal: false,
      });
    } else {
      existing.translated = translated;
      existing.translatedLang = lang;
      existing.showingOriginal = false;
    }
    wrapperFor(node)?.remove();
    clearRetry(node);
    node.replaceChildren(document.createTextNode(translated));
    node.lang = lang;
    addPostToggle(node);
  }

  function pump() {
    if (state.cooldownUntil > Date.now()) {
      setTimeout(pump, state.cooldownUntil - Date.now());
      return;
    }
    while (state.active.size < SETTINGS.maxConcurrent && state.queue.length) {
      const job = state.queue.shift();
      if (job.cancelled || job.epoch !== state.settingsEpoch || !job.nodes.size) {
        if (state.jobs.get(job.id) === job) state.jobs.delete(job.id);
        continue;
      }
      job.started = true;
      state.active.set(job.id, job);
      translate(job.id, job.controller.signal, job.lang)
        .then((text) => {
          if (!job.cancelled && job.epoch === state.settingsEpoch) {
            for (const node of job.nodes) {
              if (node.isConnected) {
                render(node, text, job.lang);
                node.dataset.xGrokState = 'done';
              }
            }
          }
        })
        .catch((error) => {
          if (!job.cancelled && job.epoch === state.settingsEpoch && error?.name !== 'AbortError') {
            for (const node of job.nodes) {
              if (node.isConnected) {
                node.dataset.xGrokState = 'error';
                addRetry(node, error);
              }
            }
          }
        })
        .finally(() => {
          for (const stop of job.stopLoading.values()) stop();
          if (state.active.get(job.id) === job) state.active.delete(job.id);
          if (state.jobs.get(job.id) === job) state.jobs.delete(job.id);
          pump();
        });
    }
  }

  function enqueue(node, options = {}) {
    if (!shouldTranslate(node, options)) {
      if (!node.dataset.xGrokState) node.dataset.xGrokState = 'skip';
      return;
    }
    const id = tweetIdFor(node);
    if (!id) {
      node.dataset.xGrokState = 'skip';
      return;
    }
    const epoch = state.settingsEpoch;
    const lang = targetLang();
    node.dataset.xGrokState = 'pending';
    let job = state.jobs.get(id);
    if (job && (job.cancelled || job.epoch !== epoch || job.lang !== lang)) {
      state.jobs.delete(id);
      job = null;
    }
    if (job) {
      job.nodes.add(node);
      job.stopLoading.set(node, showLoading(node));
      return;
    }
    job = {
      id,
      lang,
      epoch,
      nodes: new Set([node]),
      controller: new AbortController(),
      cancelled: false,
      started: false,
      stopLoading: new Map([[node, showLoading(node)]]),
    };
    state.jobs.set(id, job);
    state.queue.push(job);
    pump();
  }

  // Only match the initial "Translate post" control, not "Show translation",
  // so clicking X's "Show original" does not bounce back to translation.
  const NATIVE_TRANSLATE_LABELS = new Set([
    'Translate post',
    '翻譯貼文',
    '翻译帖子',
    '投稿を翻訳',
    '게시물 번역하기',
    '게시물 번역',
  ]);
  const TEXT_SELECTOR = '[data-testid="tweetText"], article div[lang]';

  function nativeTranslateButton(article) {
    if (!article) return null;
    const buttons = [...article.querySelectorAll('button, [role="button"]')].filter(
      (button) => !button.closest('[data-x-grok-toggle]'),
    );
    const known = buttons.find(
      (button) =>
        NATIVE_TRANSLATE_LABELS.has((button.getAttribute('aria-label') || '').trim()) ||
        NATIVE_TRANSLATE_LABELS.has((button.textContent || '').trim()),
    );
    if (known) return known;
    const text = article.querySelector('[data-testid="tweetText"]');
    return buttons.find((button) => {
      if (!button.hasAttribute('aria-label')) return false;
      const control = button.parentElement;
      return control?.querySelector('svg') && control.parentElement === text?.parentElement;
    });
  }

  function addPostToggle(node) {
    if (nativeTranslateButton(node.closest('article')) || node.parentElement?.querySelector(':scope > [data-x-grok-toggle]')) {
      return;
    }
    const slot = document.createElement('div');
    slot.dataset.xGrokToggle = '';
    slot.style.cssText = 'display: inline-flex; align-items: center; gap: 8px;';

    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', uiLabels().original);
    button.textContent = uiLabels().original;
    Object.assign(button.style, {
      border: '0',
      padding: '0',
      background: 'transparent',
      color: 'rgb(29, 155, 240)',
      cursor: 'pointer',
      font: 'inherit',
    });
    button.onclick = (event) => {
      event.preventDefault();
      event.stopPropagation();
      const version = state.versions.get(node);
      if (!version) return;
      version.showingOriginal = !version.showingOriginal;
      node.replaceChildren(document.createTextNode(version.showingOriginal ? version.original : version.translated));
      node.lang = version.showingOriginal ? version.originalLang : (version.translatedLang || targetLang());
      const label = version.showingOriginal ? uiLabels().translate : uiLabels().original;
      button.textContent = label;
      button.setAttribute('aria-label', label);
    };

    const settingsBtn = document.createElement('button');
    settingsBtn.type = 'button';
    settingsBtn.title = 'Grok 翻译设置 (Alt+Shift+G)';
    settingsBtn.setAttribute('aria-label', 'Grok 翻译设置');
    settingsBtn.textContent = '🌐';
    Object.assign(settingsBtn.style, {
      border: '0',
      padding: '0',
      background: 'transparent',
      cursor: 'pointer',
      font: 'inherit',
      opacity: '0.75',
    });
    settingsBtn.onclick = (e) => {
      e.stopPropagation();
      showSettingsModal();
    };

    slot.append(button, settingsBtn);
    node.parentElement?.insertBefore(slot, node);
  }

  function forceNativeThenFallback(node) {
    if (!shouldTranslate(node)) {
      if (!node.dataset.xGrokState) node.dataset.xGrokState = 'skip';
      return;
    }
    const article = node.closest('article');
    const button = nativeTranslateButton(article);
    if (!button) return enqueue(node);
    const epoch = state.settingsEpoch;
    node.dataset.xGrokState = 'native';
    const before = node.textContent || '';
    button.click();
    setTimeout(() => {
      if (epoch !== state.settingsEpoch || !node.isConnected || node.dataset.xGrokState !== 'native') return;
      const worked =
        hasNativeTranslation(article) ||
        (node.textContent || '') !== before ||
        (node.lang || '').toLowerCase().startsWith(targetLang().split('-')[0].toLowerCase());
      if (worked) {
        node.dataset.xGrokState = 'done';
      } else {
        delete node.dataset.xGrokState;
        enqueue(node);
      }
    }, 2_500);
  }

  function cancel(node) {
    const id = node.dataset.xGrokTweetId;
    const job = id && state.jobs.get(id);
    if (!job) return;
    job.stopLoading.get(node)?.();
    job.stopLoading.delete(node);
    job.nodes.delete(node);
    delete node.dataset.xGrokState;
    wrapperFor(node)?.remove();
    if (!job.nodes.size) {
      job.cancelled = true;
      if (job.started) job.controller.abort();
    }
  }

  function cancelAllJobs() {
    state.settingsEpoch += 1;
    const allJobs = new Set([...state.queue, ...state.active.values(), ...state.jobs.values()]);
    state.queue.length = 0;
    state.active.clear();
    state.jobs.clear();
    for (const job of allJobs) {
      job.cancelled = true;
      for (const stop of job.stopLoading.values()) stop();
      job.stopLoading.clear();
      for (const node of job.nodes) {
        if (node.dataset.xGrokState === 'pending') {
          delete node.dataset.xGrokState;
        }
        wrapperFor(node)?.remove();
      }
      job.nodes.clear();
      if (job.started) {
        try {
          job.controller.abort();
        } catch { /* ignore abort errors */ }
      }
    }
  }

  function restoreNode(node) {
    const version = state.versions.get(node);
    if (version) {
      node.replaceChildren(document.createTextNode(version.original));
      node.lang = version.originalLang || '';
      state.versions.delete(node);
    }
    node.parentElement?.querySelector(':scope > [data-x-grok-toggle]')?.remove();
    wrapperFor(node)?.remove();
    clearRetry(node);
    delete node.dataset.xGrokState;
  }

  function reconcileSettingsChange(prevSettings, { reset = false } = {}) {
    const langChanged = reset || prevSettings.targetLang !== userSettings.targetLang;
    const autoDisabled = Boolean(prevSettings.autoTranslateVisible) && !userSettings.autoTranslateVisible;
    const autoEnabled = !prevSettings.autoTranslateVisible && Boolean(userSettings.autoTranslateVisible);
    const shouldRestore = langChanged || autoDisabled;

    for (const node of [...state.intersecting]) {
      if (!node.isConnected) state.intersecting.delete(node);
    }

    const renderedNodes = new Set(state.intersecting);
    document.querySelectorAll(TEXT_SELECTOR).forEach((node) => {
      if (node.closest('article') && !node.closest('[data-testid="User-Name"]')) {
        renderedNodes.add(node);
      }
    });

    if (shouldRestore) {
      cancelAllJobs();
      for (const node of renderedNodes) {
        restoreNode(node);
      }
    } else if (autoEnabled) {
      state.settingsEpoch += 1;
      for (const node of renderedNodes) {
        if (node.dataset.xGrokState === 'skip' || node.dataset.xGrokState === 'error') {
          delete node.dataset.xGrokState;
          clearRetry(node);
        }
      }
    }

    let hasNativePosts = false;
    const checkedArticles = new Set();
    for (const node of renderedNodes) {
      const article = node.closest('article');
      if (article && !checkedArticles.has(article)) {
        checkedArticles.add(article);
        if (hasNativeTranslation(article)) {
          hasNativePosts = true;
          break;
        }
      }
    }

    if (userSettings.autoTranslateVisible && (shouldRestore || autoEnabled)) {
      for (const node of state.intersecting) {
        if (node.isConnected) {
          forceNativeThenFallback(node);
        }
      }
    }

    return { hasNativePosts };
  }

  const visible =
    typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver(
          (entries) =>
            entries.forEach((entry) => {
              if (entry.isIntersecting) {
                state.intersecting.add(entry.target);
                forceNativeThenFallback(entry.target);
              } else {
                state.intersecting.delete(entry.target);
                cancel(entry.target);
              }
            }),
          { rootMargin: '120px 0px' },
        )
      : null;

  function observe(node) {
    if (state.observed.has(node) || !visible) return;
    state.observed.add(node);
    visible.observe(node);
  }

  function scan(root) {
    const found = new Set();
    if (typeof Element !== 'undefined' && root instanceof Element && root.matches?.(TEXT_SELECTOR)) {
      found.add(root);
    }
    root.querySelectorAll?.(TEXT_SELECTOR).forEach((node) => found.add(node));
    for (const node of found) {
      // Keep only the outermost text container per post; skip name/header areas.
      if ([...found].some((other) => other !== node && other.contains(node))) continue;
      if (!node.closest('article') || node.closest('[data-testid="User-Name"]')) continue;
      observe(node);
    }
  }

  function queueScan(root) {
    state.scanRoots.add(root);
    if (state.scanQueued) return;
    state.scanQueued = true;
    idle(() => {
      state.scanQueued = false;
      for (const pendingRoot of state.scanRoots) scan(pendingRoot);
      state.scanRoots.clear();
    });
  }

  // ───────────────────────────────────────── Settings & Language Picker UI
  function showToast(message) {
    if (!document.body) return;
    document.getElementById('grok-tl-toast')?.remove();
    const toast = document.createElement('div');
    toast.id = 'grok-tl-toast';
    toast.setAttribute('data-rx-ignore', '1');
    toast.textContent = message;
    toast.style.cssText = [
      'position: fixed',
      'bottom: 40px',
      'left: 50%',
      'transform: translateX(-50%)',
      'z-index: 2147483641',
      'background: #1d9bf0',
      'color: #fff',
      'padding: 10px 20px',
      'border-radius: 24px',
      'font-size: 14px',
      'font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      'box-shadow: 0 4px 16px rgba(29,155,240,0.4)',
    ].join(';');
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 2500);
  }

  function showSettingsModal() {
    if (!document.body) return;
    closeSettingsModal?.();
    document.getElementById('grok-tl-picker-overlay')?.remove();

    const currentLang = userSettings.targetLang || 'auto';
    const currentLabel = LANGUAGES.find((l) => l[0] === currentLang)?.[1] || currentLang;

    const overlay = document.createElement('div');
    overlay.id = 'grok-tl-picker-overlay';
    overlay.setAttribute('data-rx-ignore', '1');
    overlay.style.cssText = [
      'position: fixed',
      'inset: 0',
      'z-index: 2147483640',
      'background: rgba(0,0,0,0.5)',
      'display: flex',
      'align-items: center',
      'justify-content: center',
      'font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    ].join(';');

    let closed = false;
    const escHandler = (e) => {
      if (e.key === 'Escape') {
        closeModal();
      }
    };
    const closeModal = () => {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', escHandler);
      overlay.remove();
      if (closeSettingsModal === closeModal) {
        closeSettingsModal = null;
      }
    };
    closeSettingsModal = closeModal;

    const dialog = document.createElement('div');
    dialog.style.cssText = [
      'background: #fff',
      'border-radius: 16px',
      'padding: 22px',
      'width: 380px',
      'max-width: calc(100vw - 32px)',
      'max-height: 82vh',
      'display: flex',
      'flex-direction: column',
      'color: #0f1419',
      'box-shadow: 0 8px 32px rgba(0,0,0,0.25)',
    ].join(';');

    const headerWrap = document.createElement('div');
    headerWrap.style.cssText = 'position: relative; margin-bottom: 12px;';

    const title = document.createElement('div');
    title.style.cssText = 'font-size: 17px; font-weight: 700; margin-bottom: 4px;';
    title.textContent = '🌐 Grok 翻译设置 (Alt+Shift+G)';

    const subtitle = document.createElement('div');
    subtitle.style.cssText = 'font-size: 12px; color: #536471;';
    subtitle.textContent = `当前目标语言: ${currentLabel}`;

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = '✕';
    closeBtn.style.cssText = [
      'position: absolute',
      'top: 0',
      'right: 0',
      'width: 28px',
      'height: 28px',
      'border-radius: 50%',
      'border: none',
      'background: transparent',
      'cursor: pointer',
      'font-size: 16px',
      'color: #536471',
    ].join(';');
    closeBtn.addEventListener('click', closeModal);
    headerWrap.append(title, subtitle, closeBtn);

    const toggles = document.createElement('div');
    toggles.style.cssText = 'display: flex; flex-direction: column; gap: 6px; margin-bottom: 12px; font-size: 13px;';

    function makeToggle(labelText, key) {
      const row = document.createElement('label');
      row.style.cssText = 'display: flex; align-items: center; justify-content: space-between; cursor: pointer;';
      const span = document.createElement('span');
      span.textContent = labelText;
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = Boolean(userSettings[key]);
      cb.addEventListener('change', () => {
        const prevSettings = { ...userSettings };
        saveUserSettings({ ...userSettings, [key]: cb.checked });
        reconcileSettingsChange(prevSettings);
        showToast('已更新翻译开关');
      });
      row.append(span, cb);
      return row;
    }

    toggles.append(
      makeToggle('自动翻译可视推文', 'autoTranslateVisible'),
      makeToggle('拦截请求并改写 dst_lang 参数', 'rewriteDstLang'),
    );

    const search = document.createElement('input');
    search.type = 'text';
    search.placeholder = '搜索目标语言...';
    search.style.cssText = [
      'width: 100%',
      'padding: 9px 12px',
      'border: 1px solid #cfd9de',
      'border-radius: 8px',
      'font-size: 14px',
      'outline: none',
      'box-sizing: border-box',
      'margin-bottom: 10px',
    ].join(';');

    const list = document.createElement('div');
    list.style.cssText = 'overflow-y: auto; flex: 1; max-height: 44vh;';

    function renderList(filter = '') {
      list.innerHTML = '';
      const lf = filter.toLowerCase();
      let found = false;

      for (const [code, name] of LANGUAGES) {
        if (lf && !name.toLowerCase().includes(lf) && !code.toLowerCase().includes(lf)) continue;
        found = true;

        const item = document.createElement('div');
        item.style.cssText = [
          'padding: 9px 12px',
          'border-radius: 8px',
          'cursor: pointer',
          'font-size: 14px',
          'display: flex',
          'align-items: center',
          'justify-content: space-between',
          code === currentLang ? 'background: #e8f5fd; font-weight: 600; color: #1d9bf0;' : '',
        ].join(';');

        const nameSpan = document.createElement('span');
        nameSpan.textContent = name;
        const codeSpan = document.createElement('span');
        codeSpan.style.cssText = 'font-size: 12px; color: #536471;';
        codeSpan.textContent = code;

        item.append(nameSpan, codeSpan);
        item.addEventListener('click', () => {
          const prevSettings = { ...userSettings };
          saveUserSettings({ ...userSettings, targetLang: code });
          closeModal();
          const { hasNativePosts } = reconcileSettingsChange(prevSettings);
          const nativeHint = hasNativePosts ? '（原生翻译帖需手动切换或刷新）' : '';
          showToast(`已设置翻译目标语言: ${name}${nativeHint}`);
        });
        list.appendChild(item);
      }

      if (!found) {
        const empty = document.createElement('div');
        empty.style.cssText = 'text-align: center; padding: 18px; color: #536471; font-size: 14px;';
        empty.textContent = '未找到匹配的语言';
        list.appendChild(empty);
      }
    }

    search.addEventListener('input', () => renderList(search.value));

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.textContent = '🔄 恢复默认（跟随 X 界面语言）';
    resetBtn.style.cssText = [
      'margin-top: 10px',
      'padding: 8px',
      'border: 1px solid #cfd9de',
      'border-radius: 8px',
      'background: none',
      'cursor: pointer',
      'font-size: 13px',
      'color: #536471',
      'width: 100%',
    ].join(';');
    resetBtn.addEventListener('click', () => {
      const prevSettings = { ...userSettings };
      saveUserSettings(DEFAULT_USER_SETTINGS);
      closeModal();
      const { hasNativePosts } = reconcileSettingsChange(prevSettings, { reset: true });
      const nativeHint = hasNativePosts ? '（原生翻译帖需手动切换或刷新）' : '';
      showToast(`已恢复默认翻译设置${nativeHint}`);
    });

    dialog.append(headerWrap, toggles, search, list, resetBtn);
    overlay.appendChild(dialog);

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeModal();
    });

    document.addEventListener('keydown', escHandler);

    document.body.appendChild(overlay);
    search.focus();
    renderList();
  }

  function start() {
    if (document.documentElement) {
      document.documentElement.dataset.xGrokTranslatorReady = '1';
    }

    window.addEventListener('x-grok-translator:open-settings', showSettingsModal);
    document.addEventListener('keydown', (e) => {
      if (e.altKey && e.shiftKey && (e.key === 'G' || e.key === 'g')) {
        e.preventDefault();
        if (closeSettingsModal) {
          closeSettingsModal();
        } else {
          showSettingsModal();
        }
      }
    });

    const host = typeof location !== 'undefined' ? location.hostname : '';
    if (host.endsWith('grok.com')) return;

    loadCache();
    scan(document);
    const main = document.querySelector('main') || document.body;
    if (!main || typeof MutationObserver === 'undefined') return;

    new MutationObserver((mutations) =>
      mutations.forEach((mutation) =>
        mutation.addedNodes.forEach((node) => {
          if (node.nodeType === 1) queueScan(node);
        }),
      ),
    ).observe(main, { childList: true, subtree: true });

    document.addEventListener('click', (event) => {
      const more =
        typeof Element !== 'undefined' &&
        event.target instanceof Element &&
        event.target.closest('[data-testid="tweet-text-show-more-link"]');
      const article = more?.closest('article');
      if (!article) return;
      setTimeout(() => {
        article.querySelectorAll(TEXT_SELECTOR).forEach((node) => {
          if (node.closest('[data-testid="User-Name"]')) return;
          state.versions.delete(node);
          node.parentElement?.querySelector(':scope > [data-x-grok-toggle]')?.remove();
          delete node.dataset.xGrokState;
          forceNativeThenFallback(node);
        });
      }, 300);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
})();
