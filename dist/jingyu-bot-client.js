(() => {
  'use strict';

  const GLOBAL_KEY = '__JINGYU_BOT_CLIENT__';
  if (globalThis[GLOBAL_KEY]) return;

  const DEFAULT_TIMEOUT_MS = 25000;
  const DEFAULT_X_ENDPOINT = '/v1/x-push';
  const DEFAULT_UNAUTHORIZED_MESSAGE =
    '凭据无效或已过期/撤销 (401)，请在 TG 私聊发送 /tagrule token 获取新凭据并在油猴菜单更新';
  const DEFAULT_NETWORK_ERROR_MESSAGE = '网络请求失败，请检查 Worker 地址是否正确';
  const DEFAULT_TIMEOUT_ERROR_MESSAGE = '请求超时（25s）';
  const DEFAULT_UNAVAILABLE_ERROR_MESSAGE = 'GM_xmlhttpRequest 不可用';

  function resolveGmFn(explicitFn, lexicalFn, globalName) {
    if (typeof explicitFn === 'function') return explicitFn;
    if (typeof lexicalFn === 'function') return lexicalFn;
    if (typeof globalThis[globalName] === 'function') return globalThis[globalName];
    return null;
  }

  function gmGet(key, fallback, getValueFn) {
    try {
      const fn = resolveGmFn(
        getValueFn,
        typeof GM_getValue === 'function' ? GM_getValue : null,
        'GM_getValue',
      );
      if (fn) return fn(key, fallback);
    } catch (_) {}
    return fallback;
  }

  function gmSet(key, value, setValueFn) {
    try {
      const fn = resolveGmFn(
        setValueFn,
        typeof GM_setValue === 'function' ? GM_setValue : null,
        'GM_setValue',
      );
      if (fn) fn(key, value);
    } catch (_) {}
  }

  function gmMenu(title, fn, registerMenuFn) {
    try {
      const register = resolveGmFn(
        registerMenuFn,
        typeof GM_registerMenuCommand === 'function' ? GM_registerMenuCommand : null,
        'GM_registerMenuCommand',
      );
      if (register) register(title, fn);
    } catch (_) {}
  }

  function normalizeBaseUrl(raw) {
    return String(raw || '').trim().replace(/\/+$/, '');
  }

  function normalizeEndpoint(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return DEFAULT_X_ENDPOINT;
    return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  }

  function formatRawHttpError(res) {
    return `HTTP ${res.status}: ${res.responseText || res.statusText}`;
  }

  function postWorkerJson(options) {
    const opts = options && typeof options === 'object' ? options : {};
    return new Promise((resolve, reject) => {
      const request = resolveGmFn(
        opts.requestFn,
        typeof GM_xmlhttpRequest === 'function' ? GM_xmlhttpRequest : null,
        'GM_xmlhttpRequest',
      );
      if (!request) {
        reject(new Error(opts.unavailableErrorMessage || DEFAULT_UNAVAILABLE_ERROR_MESSAGE));
        return;
      }

      const targetUrl = opts.url
        ? String(opts.url)
        : `${normalizeBaseUrl(opts.baseUrl)}${normalizeEndpoint(opts.endpoint)}`;
      const timeout = typeof opts.timeout === 'number' ? opts.timeout : DEFAULT_TIMEOUT_MS;
      const unauthorizedMessage = opts.unauthorizedMessage || DEFAULT_UNAUTHORIZED_MESSAGE;
      const formatHttpError =
        typeof opts.formatHttpError === 'function' ? opts.formatHttpError : formatRawHttpError;
      const networkErrorMessage = opts.networkErrorMessage || DEFAULT_NETWORK_ERROR_MESSAGE;
      const timeoutErrorMessage = opts.timeoutErrorMessage || DEFAULT_TIMEOUT_ERROR_MESSAGE;

      request({
        method: 'POST',
        url: targetUrl,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${opts.token}`,
        },
        data: JSON.stringify(opts.payload),
        timeout,
        onload(res) {
          if (res.status >= 200 && res.status < 300) {
            resolve();
          } else if (res.status === 401) {
            const authErr = new Error(unauthorizedMessage);
            authErr.status = 401;
            authErr.code = 'BOT_AUTH_401';
            reject(authErr);
          } else {
            reject(new Error(formatHttpError(res)));
          }
        },
        onerror() {
          reject(new Error(networkErrorMessage));
        },
        ontimeout() {
          reject(new Error(timeoutErrorMessage));
        },
      });
    });
  }

  function getBotConfig(options) {
    const opts = options && typeof options === 'object' ? options : {};
    const getVal =
      typeof opts.gmGet === 'function'
        ? opts.gmGet
        : (key, fallback) => gmGet(key, fallback, opts.getValue);
    return {
      botBaseUrl: normalizeBaseUrl(getVal('botBaseUrl', '')),
      botToken: String(getVal('botToken', '') || '').trim(),
    };
  }

  function promptBotConfig(options) {
    const opts = options && typeof options === 'object' ? options : {};
    const current = getBotConfig(opts);
    const promptFn =
      typeof opts.prompt === 'function'
        ? opts.prompt
        : typeof window === 'object' && window && typeof window.prompt === 'function'
          ? window.prompt.bind(window)
          : typeof globalThis.prompt === 'function'
            ? globalThis.prompt.bind(globalThis)
            : null;
    if (!promptFn) return false;

    const botBaseUrl = promptFn(
      '1/2 请输入 Bot Worker 地址（例如 https://jingyu-telegram-bot.xxx.workers.dev）：',
      current.botBaseUrl,
    );
    if (botBaseUrl === null) return false;

    const botToken = promptFn(
      '2/2 请输入在 TG 私聊 Bot 发送 /tagrule token 获取的凭据（mi_tag_...）：',
      current.botToken,
    );
    if (botToken === null) return false;

    const setVal =
      typeof opts.gmSet === 'function'
        ? opts.gmSet
        : (key, value) => gmSet(key, value, opts.setValue);
    setVal('botBaseUrl', normalizeBaseUrl(botBaseUrl));
    setVal('botToken', botToken.trim());
    return true;
  }

  function sendXPush(tweetUrl, options) {
    const opts = options && typeof options === 'object' ? options : {};
    let botCfg = getBotConfig(opts);
    if (!botCfg.botBaseUrl || !botCfg.botToken) {
      if (!promptBotConfig(opts)) {
        return Promise.reject(new Error('已取消配置'));
      }
      botCfg = getBotConfig(opts);
    }
    if (!botCfg.botBaseUrl || !botCfg.botToken) {
      return Promise.reject(new Error('Bot 配置不完整，请在油猴菜单中重新设置'));
    }

    return postWorkerJson({
      baseUrl: botCfg.botBaseUrl,
      endpoint: DEFAULT_X_ENDPOINT,
      token: botCfg.botToken,
      payload: { url: tweetUrl },
      timeout: opts.timeout,
      unauthorizedMessage: opts.unauthorizedMessage,
      formatHttpError: opts.formatHttpError,
      networkErrorMessage: opts.networkErrorMessage,
      timeoutErrorMessage: opts.timeoutErrorMessage,
      unavailableErrorMessage: opts.unavailableErrorMessage,
      requestFn: opts.requestFn,
    });
  }

  Object.defineProperty(globalThis, GLOBAL_KEY, {
    configurable: false,
    enumerable: false,
    writable: false,
    value: Object.freeze({
      DEFAULT_TIMEOUT_MS,
      gmGet,
      gmSet,
      gmMenu,
      normalizeBaseUrl,
      formatRawHttpError,
      postWorkerJson,
      getBotConfig,
      promptBotConfig,
      sendXPush,
    }),
  });
})();
