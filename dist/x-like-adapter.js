(() => {
  'use strict';

  const pageWindow = typeof unsafeWindow === 'object' && unsafeWindow ? unsafeWindow : window;
  const isCrossCompartment = pageWindow !== window;
  const ACTION_KEY = '__X_IMAGE_WATERFALL_ACTION__';
  if (pageWindow[ACTION_KEY]) return;

  const BEARER =
    'Bearer AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA';
  const FALLBACK_QUERY_ID = 'lI07N6Otwv1PhnEgXILM7A';
  const inFlight = new Map();
  const pageFetch = pageWindow.fetch ? pageWindow.fetch.bind(pageWindow) : null;
  let cachedQueryId = '';

  function getCookie(name) {
    const prefix = name + '=';
    for (const entry of document.cookie.split('; ')) {
      if (entry.startsWith(prefix)) {
        return decodeURIComponent(entry.slice(prefix.length));
      }
    }
    return '';
  }

  function extractQueryId(source) {
    if (!source || !source.includes('FavoriteTweet')) return '';
    let match = source.match(
      /queryId["']?\s*:\s*["']([A-Za-z0-9_-]+)["'][\s\S]{0,240}?operationName["']?\s*:\s*["']FavoriteTweet["']/
    );
    if (match) return match[1];
    match = source.match(
      /operationName["']?\s*:\s*["']FavoriteTweet["'][\s\S]{0,240}?queryId["']?\s*:\s*["']([A-Za-z0-9_-]+)["']/
    );
    if (match) return match[1];
    const index = source.indexOf('FavoriteTweet');
    const windowSlice = source.slice(Math.max(0, index - 700), index + 700);
    match = windowSlice.match(/queryId["']?\s*:\s*["']([A-Za-z0-9_-]+)["']/);
    return match ? match[1] : '';
  }

  function findQueryId() {
    for (const prop of Object.getOwnPropertyNames(pageWindow)) {
      if (!prop.startsWith('webpackChunk')) continue;
      let chunkList;
      try {
        chunkList = pageWindow[prop];
      } catch (_) {
        continue;
      }
      if (!Array.isArray(chunkList)) continue;
      for (const chunk of chunkList) {
        const modules = chunk && chunk[1];
        if (!modules || typeof modules !== 'object') continue;
        for (const mod of Object.values(modules)) {
          try {
            if (typeof mod !== 'function') continue;
            const queryId = extractQueryId(Function.prototype.toString.call(mod));
            if (queryId) return queryId;
          } catch (_) {}
        }
      }
    }
    return '';
  }

  function buildHeaders() {
    const csrf = getCookie('ct0');
    if (!csrf) throw new Error('No active X session');
    return {
      authorization: BEARER,
      'content-type': 'application/json',
      'x-csrf-token': csrf,
      'x-twitter-active-user': 'yes',
      'x-twitter-auth-type': 'OAuth2Session',
      'x-twitter-client-language': document.documentElement.lang || navigator.language || 'en',
    };
  }

  function parseTweetId(tweetRef) {
    const ref = String(tweetRef || '');
    const match = ref.match(/status(?:es)?\/(\d{5,25})/) || ref.match(/^(\d{5,25})$/);
    if (!match) throw new Error('Invalid tweet reference');
    return match[1];
  }

  /** Clone plain options/headers into the page compartment so page-side Proxy fetch hooks can read them. */
  function toPageValue(value) {
    if (!isCrossCompartment || value === null || typeof value !== 'object') return value;
    if (typeof cloneInto === 'function') {
      try {
        return cloneInto(value, pageWindow);
      } catch (_) {}
    }
    const target = Array.isArray(value)
      ? (typeof pageWindow.Array === 'function' ? new pageWindow.Array() : [])
      : (typeof pageWindow.Object === 'function' ? new pageWindow.Object() : {});
    for (const [key, entry] of Object.entries(value)) {
      target[key] = toPageValue(entry);
    }
    return target;
  }

  async function fetchWithTimeout(url, options, timeout = 10000) {
    if (!pageFetch) throw new Error('Fetch unavailable');
    const AbortCtrl = isCrossCompartment
      ? (typeof pageWindow.AbortController === 'function' ? pageWindow.AbortController : null)
      : (typeof AbortController === 'function' ? AbortController : null);
    const controller = AbortCtrl ? new AbortCtrl() : null;
    const timer = setTimeout(() => {
      if (controller) controller.abort();
    }, timeout);
    try {
      const init = toPageValue(options || {});
      if (controller) init.signal = controller.signal;
      return await pageFetch(url, init);
    } finally {
      clearTimeout(timer);
    }
  }

  function formatGraphQLErrors(errors) {
    return errors
      .map(err => {
        if (!err) return '';
        const msg = err.message ? String(err.message).trim() : '';
        const code = err.code !== undefined && err.code !== null ? String(err.code) : '';
        if (msg && code && !msg.includes(code)) return msg + ' (' + code + ')';
        return msg || (code ? 'code ' + code : '');
      })
      .filter(Boolean)
      .join('; ');
  }

  function isStaleQueryError(status, errors) {
    if (status === 400 || status === 404 || status === 422) return true;
    return errors.some(err =>
      /query\s*id|persisted|operation|not\s+found|unknown\s+query|stale/i.test(
        String(err && (err.message || ''))
      )
    );
  }

  async function favoriteTweet(tweetId, allowRetry = true) {
    let queryId = cachedQueryId;
    if (!queryId) {
      const discovered = findQueryId();
      if (discovered) {
        cachedQueryId = discovered;
        queryId = discovered;
      } else {
        queryId = FALLBACK_QUERY_ID;
      }
    }
    const response = await fetchWithTimeout(
      location.origin + '/i/api/graphql/' + queryId + '/FavoriteTweet',
      {
        method: 'POST',
        credentials: 'include',
        headers: buildHeaders(),
        body: JSON.stringify({ variables: { tweet_id: tweetId }, queryId }),
      }
    );
    const rawText = await response.text();
    let data = {};
    try {
      data = rawText ? JSON.parse(rawText) : {};
    } catch (_) {}
    const errors = Array.isArray(data.errors) ? data.errors : [];
    const alreadyFavorited = errors.some(err =>
      /\balready\s+favorited\b/i.test(String(err && (err.message || err.code || '')))
    );
    if (response.ok && (!errors.length || alreadyFavorited)) {
      return { ok: true, already: alreadyFavorited, data };
    }
    if (allowRetry && isStaleQueryError(response.status, errors)) {
      cachedQueryId = '';
      const refreshedQueryId = findQueryId();
      if (refreshedQueryId && refreshedQueryId !== queryId) {
        cachedQueryId = refreshedQueryId;
        return favoriteTweet(tweetId, false);
      }
    }
    const detail = formatGraphQLErrors(errors);
    throw new Error(
      detail
        ? 'Like request failed (' + response.status + '): ' + detail
        : 'Like request failed (' + response.status + ')'
    );
  }

  async function like(tweetRef) {
    const tweetId = parseTweetId(tweetRef);
    if (!inFlight.has(tweetId)) {
      inFlight.set(
        tweetId,
        favoriteTweet(tweetId).finally(() => inFlight.delete(tweetId))
      );
    }
    return await inFlight.get(tweetId);
  }

  Object.defineProperty(pageWindow, ACTION_KEY, {
    configurable: false,
    enumerable: false,
    writable: false,
    value: Object.freeze({ like, tweetId: parseTweetId }),
  });
})();
