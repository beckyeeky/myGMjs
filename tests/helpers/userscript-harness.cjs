'use strict';

const { JSDOM } = require('jsdom');

const tick = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(predicate, options = {}) {
  const {
    timeoutMs = 1500, intervalMs = 20, attempts = null,
    throwOnTimeout = attempts !== null, timeoutMessage = 'timed out waiting for condition',
  } = typeof options === 'number' ? { timeoutMs: options } : options;

  if (attempts !== null) {
    for (let i = 0; i < attempts; i += 1) {
      const val = predicate();
      if (val) return val;
      await tick(intervalMs);
    }
    if (throwOnTimeout) throw new Error(timeoutMessage);
    return predicate();
  }
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const val = predicate();
    if (val) return val;
    await tick(intervalMs);
  }
  const last = predicate();
  if (!last && throwOnTimeout) throw new Error(timeoutMessage);
  return last;
}

class MockImage {
  set src(value) { this._src = value; if (typeof this.onload === 'function') this.onload(); }
  get src() { return this._src; }
}

function createUserscriptDom({
  html = '', url = 'https://x.com/home', pretendToBeVisual = false, virtualConsole,
  gm = false, mockImage = false, timers = false, trackObservers = false,
} = {}) {
  const docHtml = /^\s*(?:<!doctype|<html\b)/i.test(html)
    ? html
    : `<!doctype html><html><head></head><body>${html}</body></html>`;
  const jsdomOpts = { url, runScripts: 'outside-only' };
  if (pretendToBeVisual) jsdomOpts.pretendToBeVisual = true;
  if (virtualConsole) jsdomOpts.virtualConsole = virtualConsole;

  const dom = new JSDOM(docHtml, jsdomOpts);
  const w = dom.window;
  const gmOpts = gm === true ? {} : gm;
  const store = gmOpts?.store instanceof Map
    ? gmOpts.store
    : new Map(gmOpts?.store ? Object.entries(gmOpts.store) : []);
  const menus = new Map();
  const xhrCalls = [];
  let clipboardText = '';

  if (gmOpts) {
    w.GM_getValue = typeof gmOpts.getValue === 'function' ? gmOpts.getValue : (k, fb) => (store.has(k) ? store.get(k) : fb);
    w.GM_setValue = typeof gmOpts.setValue === 'function' ? gmOpts.setValue : (k, v) => { store.set(k, v); };
    if (gmOpts.registerMenuCommand !== false) {
      w.GM_registerMenuCommand = typeof gmOpts.registerMenuCommand === 'function'
        ? gmOpts.registerMenuCommand
        : (t, fn) => { menus.set(t, fn); };
    }
    if (gmOpts.xmlhttpRequest !== false) {
      w.GM_xmlhttpRequest = (opts) => {
        xhrCalls.push(opts);
        return typeof gmOpts.xmlhttpRequest === 'function' ? gmOpts.xmlhttpRequest(opts, w) : undefined;
      };
    }
    if (gmOpts.openInTab) w.GM_openInTab = typeof gmOpts.openInTab === 'function' ? gmOpts.openInTab : () => {};
    if (gmOpts.setClipboard) w.GM_setClipboard = typeof gmOpts.setClipboard === 'function' ? gmOpts.setClipboard : (text) => { clipboardText = text; };
    if (gmOpts.cookie) w.GM_cookie = gmOpts.cookie;
  }
  if (mockImage) w.Image = MockImage;

  const observers = [];
  if (trackObservers) {
    const OrigMO = w.MutationObserver;
    w.MutationObserver = class TrackedMO extends OrigMO {
      constructor(cb) { super(cb); observers.push(this); }
    };
  }

  const timeoutIds = new Set();
  const intervalIds = new Set();
  if (timers) {
    const { track = true, maxTimeoutMs = null, maxIntervalMs = null } = timers === true ? {} : timers;
    if (track || maxTimeoutMs !== null) {
      const origTimeout = w.setTimeout.bind(w);
      w.setTimeout = (fn, ms, ...args) => {
        const id = origTimeout(fn, maxTimeoutMs !== null ? Math.min(Number(ms) || 0, maxTimeoutMs) : ms, ...args);
        if (track) timeoutIds.add(id);
        return id;
      };
    }
    if (track || maxIntervalMs !== null) {
      const origInterval = w.setInterval.bind(w);
      w.setInterval = (fn, ms, ...args) => {
        const id = origInterval(fn, maxIntervalMs !== null ? Math.min(Number(ms) || 0, maxIntervalMs) : ms, ...args);
        if (track) intervalIds.add(id);
        return id;
      };
      if (track) {
        const origClearInterval = w.clearInterval.bind(w);
        w.clearInterval = (id) => {
          intervalIds.delete(id);
          return origClearInterval(id);
        };
      }
    }
  }

  const close = () => {
    for (const o of observers) o.disconnect();
    for (const id of timeoutIds) w.clearTimeout(id);
    for (const id of intervalIds) w.clearInterval(id);
    dom.window.close();
  };

  return {
    dom,
    w,
    store,
    menus,
    xhrCalls,
    activeIntervals: intervalIds,
    getClipboard: () => clipboardText,
    clearClipboard: () => { clipboardText = ''; },
    close,
  };
}

module.exports = { tick, waitFor, MockImage, createUserscriptDom };
