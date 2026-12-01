'use strict';
// DOM contract tests, not a live X/Tampermonkey/LiveContainer host test.
// Fixtures use time/permalink headers and role=link quote cards, including nested time links.
// Run: NODE_PATH=/path/to/node_modules node tests/waterfall.cjs [--baseline=8a3d840]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {JSDOM} = require('jsdom');
const root = path.resolve(__dirname, '..');
const baseline = process.argv.find(arg => arg.startsWith('--baseline='))?.split('=')[1];
const files = ['X Image Waterfall.user.js', 'archive/X Image Waterfall Classic.user.js'];
const tick = () => new Promise(resolve => setTimeout(resolve, 10));
const media = name => `<img src="https://pbs.twimg.com/media/${name}?format=jpg&name=small">`;
const permalink = (user, id) => `<a href="/${user}/status/${id}"><time datetime="2026-01-01T00:00:00Z">Jan 1</time></a>`;
const photo = (user, id, name = 'QUOTE') => `<a href="/${user}/status/${id}/photo/1"><div data-testid="tweetPhoto">${media(name)}</div></a>`;
const article = (user, id, content = '') => `<article id="${user}">${permalink(user, id)}${content}<button data-testid="like">Like ${user}</button></article>`;
const quote = content => `<div role="link" tabindex="0">${content}</div>`;
async function setup(file, html, adapter) {
  const dom = new JSDOM(`<!doctype html><html><head></head><body>${html}</body></html>`, {
    url: 'https://x.com/home', runScripts: 'outside-only', pretendToBeVisual: true
  });
  const w = dom.window;
  const clicks = [], calls = [], links = [];
  w.GM_getValue = (key, fallback) => fallback;
  w.GM_setValue = w.GM_registerMenuCommand = () => {};
  w.GM_openInTab = href => links.push(href);
  if (adapter) w.__X_IMAGE_WATERFALL_ACTION__ = {like: async id => { calls.push(id); return adapter(id); }};
  for (const button of w.document.querySelectorAll('[data-testid="like"]')) {
    button.onclick = () => clicks.push(button.closest('article').id);
  }
  const source = baseline ? execFileSync('git', ['show', `${baseline}:${file}`], {cwd: root, encoding: 'utf8'}) : fs.readFileSync(path.join(root, file), 'utf8');
  w.eval(source);
  await tick();
  w.document.querySelector('#minis-x-waterfall-button').click();
  return {w, clicks, calls, links, close: () => w.close()};
}
const tests = [];
function test(name, html, check, adapter) { tests.push({name, html, check, adapter}); }
const card = e => e.w.document.querySelector('.minis-x-waterfall-card');
const like = async e => { card(e).querySelector('.minis-x-waterfall-like').click(); await tick(); };
const active = e => card(e).querySelector('.minis-x-waterfall-like').classList.contains('active');

test('quoted photo uses Bob source for link and adapter', article('alice', '11111', quote(permalink('bob', '22222') + photo('bob', '22222'))), async e => {
  const tag = card(e).querySelector('.minis-x-waterfall-tag');
  const href = tag.tagName === 'A' ? tag.href : (tag.click(), e.links[0]);
  assert.match(href, /\/bob\/status\/22222(?:\/photo\/1)?$/);
  await like(e); assert.deepEqual(e.calls, ['22222']); assert.equal(active(e), true); assert.deepEqual(e.clicks, []);
}, () => ({ok: true}));

test('quoted photo fallback finds Bob original after Alice', article('alice', '11111', quote(permalink('bob', '22222') + photo('bob', '22222'))) + article('bob', '22222'), async e => {
  await like(e); assert.deepEqual(e.clicks, ['bob']); assert.equal(active(e), true);
});

test('Bob original fallback ignores earlier Alice quote link', article('alice', '11111', quote(permalink('bob', '22222'))) + article('bob', '22222', media('BOB')), async e => {
  await like(e); assert.deepEqual(e.clicks, ['bob']);
});

test('quoted photo without Bob original refuses Alice click', article('alice', '11111', quote(permalink('bob', '22222') + photo('bob', '22222'))), async e => {
  await like(e); assert.deepEqual(e.clicks, []); assert.equal(active(e), false);
});

test('exact IDs: 12345 must not match 123456', article('long', '123456') + article('short', '12345', photo('short', '12345', 'SHORT')), async e => {
  await like(e); assert.deepEqual(e.clicks, ['short']);
});

test('normal original with time permalink still succeeds', article('bob', '22222', media('BOB')), async e => {
  await like(e); assert.deepEqual(e.clicks, ['bob']); assert.equal(active(e), true);
});

test('adapter ok false without DOM target is not success or stale click', article('bob', '22222', photo('bob', '22222')), async e => {
  e.w.document.querySelector('article').remove();
  await like(e); assert.deepEqual(e.calls, ['22222']); assert.deepEqual(e.clicks, []); assert.equal(active(e), false);
}, () => ({ok: false}));

test('missing adapter never clicks a disconnected cached article', article('bob', '22222', photo('bob', '22222')), async e => {
  e.w.document.querySelector('article').remove();
  await like(e); assert.deepEqual(e.clicks, []); assert.equal(active(e), false);
});

test('adapter ok false still falls back to verified current original', article('bob', '22222', media('BOB')), async e => {
  await like(e); assert.deepEqual(e.calls, ['22222']); assert.deepEqual(e.clicks, ['bob']);
}, () => ({ok: false}));

test('recycled connected article must not retain old ownership', article('bob', '22222', photo('bob', '22222')), async e => {
  e.w.document.querySelector('time').closest('a').href = '/charlie/status/33333';
  await like(e); assert.deepEqual(e.clicks, []); assert.equal(active(e), false);
});

test('quote time before main time cannot identify outer article', `<article id="alice">${quote(permalink('bob', '22222'))}${permalink('alice', '11111')}<button data-testid="like">Like Alice</button></article>` + article('bob', '22222', media('BOB')), async e => {
  await like(e); assert.deepEqual(e.clicks, ['bob']);
});

test('unlinked quote image has unknown ownership and is not collected', article('alice', '11111', quote(permalink('bob', '22222') + media('UNKNOWN'))), async e => {
  assert.equal(card(e), null);
});

test('missing main time permalink is not guessed from arbitrary status', `<article id="alice"><a href="/bob/status/22222">quoted link only</a>${media('UNKNOWN')}<button data-testid="like">Like Alice</button></article>`, async e => {
  assert.equal(card(e), null);
});

async function setupCrossCompartmentAdapter({withCloneInto}) {
  const pageDom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
    url: 'https://x.com/home', runScripts: 'outside-only'
  });
  const sandboxDom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
    url: 'https://x.com/home', runScripts: 'outside-only'
  });
  const pageWindow = pageDom.window;
  const sandboxWindow = sandboxDom.window;
  sandboxWindow.document.cookie = 'ct0=test-csrf-token';
  sandboxWindow.unsafeWindow = pageWindow;

  // Give each realm a distinct AbortController/AbortSignal so cross-compartment leaks are caught.
  class PageAbortSignal {}
  pageWindow.AbortController = class PageAbortController {
    constructor() { this.signal = new PageAbortSignal(); this.aborted = false; }
    abort() { this.aborted = true; }
  };
  class SandboxAbortSignal {}
  sandboxWindow.AbortController = class SandboxAbortController {
    constructor() { this.signal = new SandboxAbortSignal(); this.aborted = false; }
    abort() { this.aborted = true; }
  };

  const clonedRefs = new WeakSet();
  if (withCloneInto) {
    sandboxWindow.cloneInto = function cloneInto(value, targetWin) {
      assert.equal(targetWin, pageWindow);
      const clone = v => {
        if (v === null || typeof v !== 'object') return v;
        const out = Array.isArray(v) ? new pageWindow.Array() : new pageWindow.Object();
        for (const [k, entry] of Object.entries(v)) out[k] = clone(entry);
        clonedRefs.add(out);
        return out;
      };
      return clone(value);
    };
  }

  let capturedInit = null;
  const baseFetch = async (url, init) => ({
    ok: true,
    status: 200,
    text: async () => JSON.stringify({url, body: init.body, data: {favorite_tweet: 'Done'}})
  });
  pageWindow.fetch = new pageWindow.Proxy(baseFetch, {
    apply(target, thisArg, args) {
      const init = args[1];
      if (!init || !(init instanceof pageWindow.Object) || (withCloneInto && !clonedRefs.has(init))) {
        throw new pageWindow.Error('Permission denied to access property "body"');
      }
      if (!init.headers || !(init.headers instanceof pageWindow.Object) || (withCloneInto && !clonedRefs.has(init.headers))) {
        throw new pageWindow.Error('Permission denied to access property "headers"');
      }
      if (!(init.signal instanceof PageAbortSignal)) {
        throw new pageWindow.Error('Permission denied to access property "signal"');
      }
      capturedInit = init;
      return Reflect.apply(target, thisArg, args);
    }
  });

  const adapterSource = fs.readFileSync(path.join(root, 'dist/x-like-adapter.js'), 'utf8');
  sandboxWindow.eval(adapterSource);

  return {
    action: pageWindow.__X_IMAGE_WATERFALL_ACTION__,
    getCapturedInit: () => capturedInit,
    close: () => { pageWindow.close(); sandboxWindow.close(); }
  };
}

const adapterTests = [
  {
    name: 'adapter clones fetch init/headers via cloneInto and uses pageWindow AbortController',
    withCloneInto: true,
    async check(ctx) {
      const res = await ctx.action.like('22222');
      assert.equal(res.ok, true);
      const init = ctx.getCapturedInit();
      assert.equal(JSON.parse(init.body).variables.tweet_id, '22222');
      assert.equal(init.headers['x-csrf-token'], 'test-csrf-token');
    }
  },
  {
    name: 'adapter constructs pageWindow Object/Array/AbortController when cloneInto is unavailable',
    withCloneInto: false,
    async check(ctx) {
      const res = await ctx.action.like('https://x.com/bob/status/22222');
      assert.equal(res.ok, true);
      const init = ctx.getCapturedInit();
      assert.equal(JSON.parse(init.body).variables.tweet_id, '22222');
      assert.equal(init.headers['x-csrf-token'], 'test-csrf-token');
    }
  }
];

(async () => {
  let passed = 0, failed = 0;
  for (const file of files) for (const t of tests) {
    let e;
    try { e = await setup(file, t.html, t.adapter); await t.check(e); passed++; console.log(`PASS ${file}: ${t.name}`); }
    catch (error) { failed++; console.log(`FAIL ${file}: ${t.name}\n${error.stack}`); }
    finally { e?.close(); }
  }
  if (!baseline) {
    for (const t of adapterTests) {
      let ctx;
      try { ctx = await setupCrossCompartmentAdapter(t); await t.check(ctx); passed++; console.log(`PASS dist/x-like-adapter.js: ${t.name}`); }
      catch (error) { failed++; console.log(`FAIL dist/x-like-adapter.js: ${t.name}\n${error.stack}`); }
      finally { ctx?.close(); }
    }
  }
  console.log(`RESULT ${baseline || 'working-tree'}: ${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
})();
