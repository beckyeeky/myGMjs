'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const clientSource = fs.readFileSync(
  path.join(__dirname, '..', 'dist', 'jingyu-bot-client.js'),
  'utf8',
);

function createSandbox(options = {}) {
  const pageDom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
    url: 'https://x.com/home',
    runScripts: 'outside-only',
  });
  const sandboxDom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
    url: 'https://x.com/home',
    runScripts: 'outside-only',
  });
  const pageWindow = pageDom.window;
  const w = sandboxDom.window;
  w.unsafeWindow = pageWindow;

  const store = new Map(Object.entries(options.store || {}));
  const menus = new Map();
  const xhrCalls = [];

  if (options.withGm !== false) {
    w.GM_getValue = (k, fallback) => (store.has(k) ? store.get(k) : fallback);
    w.GM_setValue = (k, v) => store.set(k, v);
    w.GM_registerMenuCommand = (title, fn) => menus.set(title, fn);
    w.GM_xmlhttpRequest = (opts) => {
      xhrCalls.push(opts);
      if (options.xhrHandler) options.xhrHandler(opts);
    };
  }

  w.eval(clientSource);
  return {
    w,
    pageWindow,
    client: w.__JINGYU_BOT_CLIENT__,
    store,
    menus,
    xhrCalls,
    close: () => {
      sandboxDom.window.close();
      pageDom.window.close();
    },
  };
}

test('attaches frozen client to sandbox globalThis only, never unsafeWindow, and is idempotent', () => {
  const ctx = createSandbox();
  try {
    assert.ok(ctx.client);
    assert.equal(Object.isFrozen(ctx.client), true);
    assert.equal(ctx.pageWindow.__JINGYU_BOT_CLIENT__, undefined);
    assert.equal(Object.keys(ctx.w).includes('__JINGYU_BOT_CLIENT__'), false);

    const firstRef = ctx.w.__JINGYU_BOT_CLIENT__;
    ctx.w.eval(clientSource);
    assert.strictEqual(ctx.w.__JINGYU_BOT_CLIENT__, firstRef);
  } finally {
    ctx.close();
  }
});

test('gmGet, gmSet, and gmMenu use sandbox globals, explicit overrides, and swallow errors', () => {
  const ctx = createSandbox({ store: { existing: 'ok' } });
  try {
    const { gmGet, gmSet, gmMenu } = ctx.client;

    // Sandbox globals
    assert.equal(gmGet('existing', 'fb'), 'ok');
    assert.equal(gmGet('missing', 'fb'), 'fb');
    gmSet('saved', 42);
    assert.equal(ctx.store.get('saved'), 42);
    const handler = () => {};
    gmMenu('Test Menu', handler);
    assert.strictEqual(ctx.menus.get('Test Menu'), handler);

    // Explicit overrides
    const customStore = new Map([['k', 'v']]);
    const customMenus = [];
    assert.equal(
      gmGet('k', 'fb', (key, fb) => (customStore.has(key) ? customStore.get(key) : fb)),
      'v',
    );
    gmSet('k2', 'v2', (key, val) => customStore.set(key, val));
    assert.equal(customStore.get('k2'), 'v2');
    gmMenu('Custom', handler, (title, fn) => customMenus.push([title, fn]));
    assert.deepEqual(customMenus, [['Custom', handler]]);

    // Throwing GM functions are safely swallowed
    assert.equal(
      gmGet('k', 'safe-fb', () => {
        throw new Error('boom');
      }),
      'safe-fb',
    );
    assert.doesNotThrow(() =>
      gmSet('k', 'v', () => {
        throw new Error('boom');
      }),
    );
    assert.doesNotThrow(() =>
      gmMenu('M', handler, () => {
        throw new Error('boom');
      }),
    );
  } finally {
    ctx.close();
  }
});

test('gmGet, gmSet, and gmMenu safely fall back when GM_* globals are absent', () => {
  const ctx = createSandbox({ withGm: false });
  try {
    assert.equal(ctx.client.gmGet('k', 'fallback'), 'fallback');
    assert.doesNotThrow(() => ctx.client.gmSet('k', 'v'));
    assert.doesNotThrow(() => ctx.client.gmMenu('M', () => {}));
  } finally {
    ctx.close();
  }
});

test('postWorkerJson sends Bearer-authenticated JSON POST with 25s timeout and handles errors', async () => {
  const ctx = createSandbox();
  try {
    // 2xx success
    ctx.w.GM_xmlhttpRequest = (opts) => {
      ctx.xhrCalls.push(opts);
      opts.onload({ status: 200, responseText: 'ok' });
    };
    await ctx.client.postWorkerJson({
      baseUrl: 'https://bot.example///',
      endpoint: '/v1/x-push',
      token: 'tok_123',
      payload: { url: 'https://x.com/a/status/1' },
    });
    assert.equal(ctx.xhrCalls.length, 1);
    assert.equal(ctx.xhrCalls[0].method, 'POST');
    assert.equal(ctx.xhrCalls[0].url, 'https://bot.example/v1/x-push');
    assert.equal(ctx.xhrCalls[0].headers['Content-Type'], 'application/json');
    assert.equal(ctx.xhrCalls[0].headers.Authorization, 'Bearer tok_123');
    assert.equal(ctx.xhrCalls[0].timeout, 25000);
    assert.deepEqual(JSON.parse(ctx.xhrCalls[0].data), { url: 'https://x.com/a/status/1' });

    // 401 default message (X scripts)
    ctx.w.GM_xmlhttpRequest = (opts) => opts.onload({ status: 401, responseText: 'denied' });
    await assert.rejects(
      ctx.client.postWorkerJson({ baseUrl: 'https://bot.example', token: 'bad', payload: {} }),
      /凭据无效或已过期\/撤销 \(401\)，请在 TG 私聊发送 \/tagrule token 获取新凭据并在油猴菜单更新/,
    );

    // 401 custom message (Threads script)
    await assert.rejects(
      ctx.client.postWorkerJson({
        baseUrl: 'https://bot.example',
        endpoint: '/v1/threads-push',
        token: 'bad',
        payload: {},
        unauthorizedMessage:
          '凭据无效或已过期/撤销 (401)，请在 TG 私聊发送 /tagrule token 获取新凭据并更新',
      }),
      /凭据无效或已过期\/撤销 \(401\)，请在 TG 私聊发送 \/tagrule token 获取新凭据并更新$/,
    );

    // Non-2xx raw formatting (X scripts)
    ctx.w.GM_xmlhttpRequest = (opts) =>
      opts.onload({ status: 500, responseText: '{"error":"boom"}', statusText: 'ISE' });
    await assert.rejects(
      ctx.client.postWorkerJson({ baseUrl: 'https://bot.example', token: 'tok', payload: {} }),
      /HTTP 500: \{"error":"boom"\}/,
    );

    // Non-2xx custom formatting (Threads script)
    await assert.rejects(
      ctx.client.postWorkerJson({
        baseUrl: 'https://bot.example',
        token: 'tok',
        payload: {},
        formatHttpError: (res) => `CUSTOM ${res.status}: ${JSON.parse(res.responseText).error}`,
      }),
      /CUSTOM 500: boom/,
    );

    // Network error
    ctx.w.GM_xmlhttpRequest = (opts) => opts.onerror();
    await assert.rejects(
      ctx.client.postWorkerJson({ baseUrl: 'https://bot.example', token: 'tok', payload: {} }),
      /网络请求失败，请检查 Worker 地址是否正确/,
    );

    // Timeout error
    ctx.w.GM_xmlhttpRequest = (opts) => opts.ontimeout();
    await assert.rejects(
      ctx.client.postWorkerJson({ baseUrl: 'https://bot.example', token: 'tok', payload: {} }),
      /请求超时（25s）/,
    );

    // Unavailable GM_xmlhttpRequest
    ctx.w.GM_xmlhttpRequest = undefined;
    await assert.rejects(
      ctx.client.postWorkerJson({ baseUrl: 'https://bot.example', token: 'tok', payload: {} }),
      /GM_xmlhttpRequest 不可用/,
    );
  } finally {
    ctx.close();
  }
});

test('getBotConfig, promptBotConfig, and sendXPush handle config prompts and /v1/x-push dispatch', async () => {
  const ctx = createSandbox();
  try {
    // Missing config + user cancels prompt
    ctx.w.prompt = () => null;
    await assert.rejects(
      ctx.client.sendXPush('https://x.com/bob/status/12345'),
      /已取消配置/,
    );

    // User submits blank token -> incomplete config error
    const blankAnswers = ['https://bot.example/', '   '];
    ctx.w.prompt = () => blankAnswers.shift();
    await assert.rejects(
      ctx.client.sendXPush('https://x.com/bob/status/12345'),
      /Bot 配置不完整，请在油猴菜单中重新设置/,
    );

    // User submits valid URL + token -> saves trimmed values and dispatches POST /v1/x-push
    const validAnswers = ['  https://bot.example///  ', '  mi_tag_abc  '];
    ctx.w.prompt = () => validAnswers.shift();
    ctx.w.GM_xmlhttpRequest = (opts) => {
      ctx.xhrCalls.push(opts);
      opts.onload({ status: 200, responseText: 'ok' });
    };
    await ctx.client.sendXPush('https://x.com/bob/status/12345');

    assert.deepEqual({ ...ctx.client.getBotConfig() }, {
      botBaseUrl: 'https://bot.example',
      botToken: 'mi_tag_abc',
    });
    assert.equal(ctx.xhrCalls.length, 1);
    assert.equal(ctx.xhrCalls[0].url, 'https://bot.example/v1/x-push');
    assert.equal(ctx.xhrCalls[0].headers.Authorization, 'Bearer mi_tag_abc');
    assert.deepEqual(JSON.parse(ctx.xhrCalls[0].data), { url: 'https://x.com/bob/status/12345' });
  } finally {
    ctx.close();
  }
});
