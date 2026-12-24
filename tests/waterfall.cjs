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
const botClientSource = fs.readFileSync(path.join(root, 'dist', 'jingyu-bot-client.js'), 'utf8');
const baseline = process.argv.find(arg => arg.startsWith('--baseline='))?.split('=')[1];
const files = ['X Image Waterfall.user.js'];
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
  w.eval(botClientSource);
  w.eval(source);
  await tick();
  w.document.querySelector('#minis-x-waterfall-host').shadowRoot.querySelector('#minis-x-waterfall-button').click();
  return {w, clicks, calls, links, close: () => w.close()};
}
const tests = [];
function test(name, html, check, adapter) { tests.push({name, html, check, adapter}); }
const uiRoot = e => e.w.document.querySelector('#minis-x-waterfall-host').shadowRoot;
const card = e => uiRoot(e).querySelector('.minis-x-waterfall-card');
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

async function setupWaterfallTg(html, {gmStore = {}, xhrHandler = null, innerWidth = null, adapter = null, open = true, beforeEval = null} = {}) {
  const dom = new JSDOM(`<!doctype html><html><head></head><body>${html}</body></html>`, {
    url: 'https://x.com/home', runScripts: 'outside-only', pretendToBeVisual: true
  });
  const w = dom.window;
  if (innerWidth) Object.defineProperty(w, 'innerWidth', {configurable: true, value: innerWidth});
  const store = new Map(Object.entries(gmStore));
  const xhrCalls = [], calls = [], links = [], downloads = [];
  let blobSeq = 0;
  w.GM_getValue = (key, fallback) => (store.has(key) ? store.get(key) : fallback);
  w.GM_setValue = (key, value) => store.set(key, value);
  w.GM_registerMenuCommand = () => {};
  w.GM_openInTab = href => links.push(href);
  w.GM_xmlhttpRequest = opts => {
    xhrCalls.push(opts);
    if (xhrHandler) xhrHandler(opts);
  };
  w.URL.createObjectURL = blob => `blob:test-${++blobSeq}-${blob?.type || ''}`;
  w.URL.revokeObjectURL = () => {};
  const origAnchorClick = w.HTMLAnchorElement.prototype.click;
  w.HTMLAnchorElement.prototype.click = function () {
    if (this.hasAttribute('download')) {
      downloads.push({download: this.download, href: this.href});
      return;
    }
    return origAnchorClick.call(this);
  };
  if (adapter) w.__X_IMAGE_WATERFALL_ACTION__ = {like: async id => { calls.push(id); return adapter(id); }};
  if (beforeEval) beforeEval(w);
  const source = fs.readFileSync(path.join(root, 'X Image Waterfall.user.js'), 'utf8');
  w.eval(botClientSource);
  w.eval(source);
  await tick();
  if (open) {
    (w.document.querySelector('#minis-x-waterfall-host')?.shadowRoot || w.document).querySelector('#minis-x-waterfall-button').click();
  }
  return {w, store, xhrCalls, calls, links, downloads, close: () => w.close()};
}

const tgTests = [
  {
    name: 'card renders .minis-x-waterfall-tg with svg icon alongside .minis-x-waterfall-tag',
    html: article('bob', '22222', photo('bob', '22222')),
    async check(e) {
      const actions = card(e).querySelector('.minis-x-waterfall-actions');
      assert.ok(actions);
      const tgBtn = actions.querySelector('.minis-x-waterfall-tg');
      assert.ok(tgBtn);
      assert.ok(tgBtn.querySelector('svg'));
      assert.ok(actions.querySelector('.minis-x-waterfall-tag'));
    }
  },
  {
    name: 'bridge path dispatches canonical tweet url, stitches multi-photo tweet into one card, and persists done state across reopen',
    html: article('bob', '22222', photo('bob', '22222', 'IMG1') + `<a href="/bob/status/22222/photo/2"><div data-testid="tweetPhoto">${media('IMG2')}</div></a>`),
    async check(e) {
      const pushedUrls = [];
      e.w.document.addEventListener('x-suite:tg-push', ev => {
        const payload = JSON.parse(ev.detail);
        pushedUrls.push(payload.url);
        e.w.document.dispatchEvent(new e.w.CustomEvent('x-suite:tg-push-ack', {detail: payload.requestId}));
        setTimeout(() => {
          e.w.document.dispatchEvent(new e.w.CustomEvent('x-suite:tg-push-result', {
            detail: JSON.stringify({requestId: payload.requestId, ok: true})
          }));
        }, 5);
      });
      const cards = [...uiRoot(e).querySelectorAll('.minis-x-waterfall-card')];
      assert.equal(cards.length, 1);
      const tiles = [...cards[0].querySelectorAll('.minis-x-waterfall-strip .minis-x-waterfall-tile')];
      assert.equal(tiles.length, 2);
      const tgBtns = [...uiRoot(e).querySelectorAll('.minis-x-waterfall-tg')];
      assert.equal(tgBtns.length, 1);
      tgBtns[0].click();
      await new Promise(resolve => setTimeout(resolve, 25));
      assert.deepEqual(pushedUrls, ['https://x.com/bob/status/22222']);
      assert.equal(tgBtns[0].classList.contains('done'), true);
      assert.equal(e.xhrCalls.length, 0);

      uiRoot(e).querySelector('#minis-x-waterfall-bar .close').click();
      uiRoot(e).querySelector('#minis-x-waterfall-button').click();
      const reopenedBtns = [...uiRoot(e).querySelectorAll('.minis-x-waterfall-tg')];
      assert.equal(reopenedBtns.length, 1);
      assert.equal(reopenedBtns[0].classList.contains('done'), true);
    }
  },
  {
    name: 'standalone fallback sends POST to Jingyu bot via GM_xmlhttpRequest when bridge is absent',
    html: article('bob', '22222', photo('bob', '22222')),
    opts: {
      gmStore: {botBaseUrl: 'https://bot.example/', botToken: 'secret-tok'},
      xhrHandler: req => req.onload({status: 200, responseText: 'ok'})
    },
    async check(e) {
      const tgBtn = card(e).querySelector('.minis-x-waterfall-tg');
      tgBtn.click();
      await new Promise(resolve => setTimeout(resolve, 20));
      assert.equal(e.xhrCalls.length, 1);
      assert.equal(e.xhrCalls[0].method, 'POST');
      assert.equal(e.xhrCalls[0].url, 'https://bot.example/v1/x-push');
      assert.equal(e.xhrCalls[0].headers.Authorization, 'Bearer secret-tok');
      assert.equal(JSON.parse(e.xhrCalls[0].data).url, 'https://x.com/bob/status/22222');
      assert.equal(tgBtn.classList.contains('done'), true);
      const toast = uiRoot(e).querySelector('#minis-x-waterfall-toast');
      assert.equal(toast.classList.contains('show'), true);
      assert.equal(toast.classList.contains('ok'), true);
    }
  },
  {
    name: 'error path sets error class and shows toast message when push fails',
    html: article('bob', '22222', photo('bob', '22222')),
    async check(e) {
      e.w.document.addEventListener('x-suite:tg-push', ev => {
        const payload = JSON.parse(ev.detail);
        e.w.document.dispatchEvent(new e.w.CustomEvent('x-suite:tg-push-ack', {detail: payload.requestId}));
        setTimeout(() => {
          e.w.document.dispatchEvent(new e.w.CustomEvent('x-suite:tg-push-result', {
            detail: JSON.stringify({requestId: payload.requestId, ok: false, error: '凭据无效'})
          }));
        }, 5);
      });
      const tgBtn = card(e).querySelector('.minis-x-waterfall-tg');
      tgBtn.click();
      await new Promise(resolve => setTimeout(resolve, 20));
      assert.equal(tgBtn.classList.contains('error'), true);
      assert.equal(tgBtn.classList.contains('done'), false);
      const toast = uiRoot(e).querySelector('#minis-x-waterfall-toast');
      assert.equal(toast.classList.contains('err'), true);
      assert.match(toast.textContent, /凭据无效/);
    }
  }
];

const firefoxTriptychSlide = (idx, ratio, imgId) => `<div role="presentation"><div style="aspect-ratio: ${ratio} / 1;"><div><div><a href="/Nos_V_FF14/status/2128232745222717918/photo/${idx}" role="link"><div><div data-testid="tweetPhoto"><img alt="图像" src="https://pbs.twimg.com/media/${imgId}?format=jpg&name=900x900"></div></div></a></div></div></div></div>`;

const stitchTests = [
  {
    name: 'Firefox ScrollSnap 3-photo triptych stitches into one row card with native aspect ratios',
    html: `<article id="nos">${permalink('Nos_V_FF14', '2128232745222717918')}<div data-testid="ScrollSnap-List">${firefoxTriptychSlide(1, '0.623083', 'HYiYWsZaUAAwExT')}${firefoxTriptychSlide(2, '0.623813', 'HYiYWsSaoAAscPu')}${firefoxTriptychSlide(3, '0.623083', 'HYiYWsNbAAAbIsR')}</div></article>`,
    opts: {innerWidth: 1440},
    async check(e) {
      const rows = [...uiRoot(e).querySelectorAll('.minis-x-waterfall-row')];
      assert.equal(rows.length, 1);
      const cards = [...rows[0].querySelectorAll('.minis-x-waterfall-card')];
      assert.equal(cards.length, 1);
      assert.equal(cards[0].classList.contains('is-carousel'), false);
      const tiles = [...cards[0].querySelectorAll('.minis-x-waterfall-tile')];
      assert.equal(tiles.length, 3);
      assert.deepEqual(
        tiles.map(t => new URL(t.querySelector('img').src).pathname),
        ['/media/HYiYWsZaUAAwExT', '/media/HYiYWsSaoAAscPu', '/media/HYiYWsNbAAAbIsR']
      );
      const flexValues = tiles.map(t => parseFloat(t.style.flexGrow || t.style.flex));
      assert.deepEqual(flexValues, [623, 624, 623]);
    }
  },
  {
    name: 'out-of-order and late-arriving photos merge into the same card in photo index order',
    html: article('bob', '22222', `<a href="/bob/status/22222/photo/3"><div data-testid="tweetPhoto">${media('IMG3')}</div></a>` + photo('bob', '22222', 'IMG1')),
    opts: {innerWidth: 1200},
    async check(e) {
      let cards = [...uiRoot(e).querySelectorAll('.minis-x-waterfall-card')];
      assert.equal(cards.length, 1);
      let imgs = [...cards[0].querySelectorAll('.minis-x-waterfall-tile img')].map(img => new URL(img.src).pathname);
      assert.deepEqual(imgs, ['/media/IMG1', '/media/IMG3']);

      const lateLink = e.w.document.createElement('a');
      lateLink.href = '/bob/status/22222/photo/2';
      lateLink.innerHTML = `<div data-testid="tweetPhoto">${media('IMG2')}</div>`;
      e.w.document.querySelector('#bob').append(lateLink);
      await new Promise(resolve => setTimeout(resolve, 260));

      cards = [...uiRoot(e).querySelectorAll('.minis-x-waterfall-card')];
      assert.equal(cards.length, 1);
      imgs = [...cards[0].querySelectorAll('.minis-x-waterfall-tile img')].map(img => new URL(img.src).pathname);
      assert.deepEqual(imgs, ['/media/IMG1', '/media/IMG2', '/media/IMG3']);
    }
  },
  {
    name: 'outer tweet photo and quoted multi-photo tweet stay in separate cards with independent ownership',
    html: article(
      'alice',
      '11111',
      photo('alice', '11111', 'ALICE1') + quote(permalink('bob', '22222') + photo('bob', '22222', 'BOB1') + `<a href="/bob/status/22222/photo/2"><div data-testid="tweetPhoto">${media('BOB2')}</div></a>`)
    ),
    opts: {innerWidth: 1400, adapter: () => ({ok: true})},
    async check(e) {
      const cards = [...uiRoot(e).querySelectorAll('.minis-x-waterfall-card')];
      assert.equal(cards.length, 2);
      assert.equal(cards[0].dataset.tweetId, '11111');
      assert.equal(cards[0].querySelectorAll('.minis-x-waterfall-tile').length, 1);
      assert.equal(cards[1].dataset.tweetId, '22222');
      assert.equal(cards[1].querySelectorAll('.minis-x-waterfall-tile').length, 2);

      cards[0].querySelector('.minis-x-waterfall-like').click();
      cards[1].querySelector('.minis-x-waterfall-like').click();
      await tick();
      assert.deepEqual(e.calls, ['11111', '22222']);
    }
  },
  {
    name: 'narrow viewport enables native ScrollSnap carousel mode when stitched photos would be too short',
    html: `<article id="wide">${permalink('bob', '22222')}${[1, 2, 3, 4].map(i => `<div style="aspect-ratio: 16 / 9;"><a href="/bob/status/22222/photo/${i}">${media('W' + i)}</a></div>`).join('')}</article>`,
    opts: {innerWidth: 390},
    async check(e) {
      const c = card(e);
      assert.ok(c);
      assert.equal(c.classList.contains('is-carousel'), true);
      assert.equal(c.querySelectorAll('.minis-x-waterfall-tile').length, 4);
      assert.ok(c.querySelector('.minis-x-waterfall-nav-prev'));
      assert.ok(c.querySelector('.minis-x-waterfall-nav-next'));
      assert.equal(c.querySelector('.minis-x-waterfall-badge').textContent, '1 / 4');
    }
  },
  {
    name: 'liked state persists across gallery close and reopen',
    html: article('bob', '22222', photo('bob', '22222', 'IMG1') + `<a href="/bob/status/22222/photo/2"><div data-testid="tweetPhoto">${media('IMG2')}</div></a>`),
    opts: {adapter: () => ({ok: true})},
    async check(e) {
      await like(e);
      assert.equal(active(e), true);
      assert.equal(card(e).querySelector('.minis-x-waterfall-like').textContent, '♥');
      assert.deepEqual(e.calls, ['22222']);

      uiRoot(e).querySelector('#minis-x-waterfall-bar .close').click();
      uiRoot(e).querySelector('#minis-x-waterfall-button').click();
      assert.equal(active(e), true);
      assert.equal(card(e).querySelector('.minis-x-waterfall-like').textContent, '♥');
      await like(e);
      assert.deepEqual(e.calls, ['22222']);
    }
  },
  {
    name: 'single portrait photo never uses flex-grow < 1 on tile or card',
    html: `<article id="a">${permalink('a', '11111')}<div style="aspect-ratio: 0.5625 / 1;"><a href="/a/status/11111/photo/1">${media('P1')}</a></div></article>`
      + `<article id="b">${permalink('b', '22222')}<div style="aspect-ratio: 0.5625 / 1;"><a href="/b/status/22222/photo/1">${media('P2')}</a></div></article>`
      + `<article id="c">${permalink('c', '33333')}<div style="aspect-ratio: 2.5 / 1;"><a href="/c/status/33333/photo/1">${media('P3')}</a></div></article>`,
    opts: {innerWidth: 1440},
    async check(e) {
      const cards = [...uiRoot(e).querySelectorAll('.minis-x-waterfall-card')];
      assert.equal(cards.length, 3);
      for (const c of cards) {
        const tile = c.querySelector('.minis-x-waterfall-tile');
        const tileGrow = parseFloat(tile.style.flexGrow || tile.style.flex);
        assert.ok(tileGrow >= 1, `expected tile flex-grow >= 1, got ${tileGrow}`);
        const cardGrow = parseFloat(c.style.flexGrow || c.style.flex);
        assert.ok(cardGrow === 0 || cardGrow >= 1, `expected card flex-grow === 0 or >= 1, got ${cardGrow}`);
      }
    }
  },
  {
    name: 'narrow portrait card receives is-compact and is-narrow classes while wide card does not',
    html: `<article id="w1">${permalink('w1', '11111')}<div style="aspect-ratio: 3 / 1;"><a href="/w1/status/11111/photo/1">${media('W1')}</a></div></article>`
      + `<article id="n1">${permalink('n1', '22222')}<div style="aspect-ratio: 0.35 / 1;"><a href="/n1/status/22222/photo/1">${media('N1')}</a></div></article>`
      + `<article id="w2">${permalink('w2', '33333')}<div style="aspect-ratio: 1.5 / 1;"><a href="/w2/status/33333/photo/1">${media('W2')}</a></div></article>`,
    opts: {innerWidth: 1440},
    async check(e) {
      const cards = [...uiRoot(e).querySelectorAll('.minis-x-waterfall-card')];
      assert.equal(cards.length, 3);
      assert.equal(cards[0].classList.contains('is-compact'), false);
      assert.equal(cards[0].classList.contains('is-narrow'), false);
      assert.equal(cards[1].classList.contains('is-compact'), true);
      assert.equal(cards[1].classList.contains('is-narrow'), true);
      assert.equal(cards[2].classList.contains('is-compact'), false);
      assert.equal(cards[2].classList.contains('is-narrow'), false);
    }
  },
  {
    name: 'floating launch button is hidden while gallery is open and restored on close',
    html: article('bob', '22222', photo('bob', '22222')),
    async check(e) {
      const launch = uiRoot(e).querySelector('#minis-x-waterfall-button');
      assert.equal(launch.style.display, 'none');
      assert.equal(e.w.document.body.classList.contains('minis-x-waterfall-locked'), true);
      uiRoot(e).querySelector('#minis-x-waterfall-bar .close').click();
      assert.equal(launch.style.display, '');
      assert.equal(e.w.document.body.classList.contains('minis-x-waterfall-locked'), false);
    }
  },
  {
    name: '5+ photo tweet enters carousel mode without abandoning sparse preceding open row',
    html: `<article id="a">${permalink('a', '11111')}<div style="aspect-ratio: 0.5625 / 1;"><a href="/a/status/11111/photo/1">${media('A1')}</a></div></article>`
      + `<article id="b">${permalink('b', '22222')}${[1, 2, 3, 4, 5, 6].map(i => `<div style="aspect-ratio: 1.5 / 1;"><a href="/b/status/22222/photo/${i}">${media('B' + i)}</a></div>`).join('')}</article>`
      + `<article id="c">${permalink('c', '33333')}<div style="aspect-ratio: 3 / 1;"><a href="/c/status/33333/photo/1">${media('C1')}</a></div></article>`,
    opts: {innerWidth: 1440},
    async check(e) {
      const rows = [...uiRoot(e).querySelectorAll('.minis-x-waterfall-row')];
      assert.equal(rows.length, 2);
      assert.deepEqual(
        [...rows[0].querySelectorAll('.minis-x-waterfall-card')].map(c => c.dataset.tweetId),
        ['11111', '33333']
      );
      const carouselCard = rows[1].querySelector('.minis-x-waterfall-card');
      assert.equal(carouselCard.dataset.tweetId, '22222');
      assert.equal(carouselCard.classList.contains('is-carousel'), true);
      assert.equal(carouselCard.querySelector('.minis-x-waterfall-badge').textContent, '1 / 6');
    }
  },
  {
    name: 'renders button and panel inside #minis-x-waterfall-host.shadowRoot with data-rx-ignore and separate lock style',
    html: article('bob', '22222', photo('bob', '22222')),
    async check(e) {
      const host = e.w.document.querySelector('#minis-x-waterfall-host');
      assert.ok(host);
      assert.equal(host.getAttribute('data-rx-ignore'), '1');
      assert.ok(host.shadowRoot);
      assert.ok(host.shadowRoot.querySelector('style'));
      assert.ok(host.shadowRoot.querySelector('#minis-x-waterfall-button'));
      assert.ok(host.shadowRoot.querySelector('#minis-x-waterfall-panel'));
      assert.equal(e.w.document.body.querySelector('#minis-x-waterfall-panel'), null);
      const lockStyle = e.w.document.head.querySelector('#minis-x-waterfall-lock-style');
      assert.ok(lockStyle);
      assert.match(lockStyle.textContent, /overscroll-behavior:\s*none/);
    }
  },
  {
    name: 'sets html[data-x-waterfall-open="1"] while gallery is open and removes it on close',
    html: article('bob', '22222', photo('bob', '22222')),
    async check(e) {
      assert.equal(e.w.document.documentElement.dataset.xWaterfallOpen, '1');
      uiRoot(e).querySelector('#minis-x-waterfall-bar .close').click();
      assert.equal(e.w.document.documentElement.dataset.xWaterfallOpen, undefined);
      uiRoot(e).querySelector('#minis-x-waterfall-button').click();
      assert.equal(e.w.document.documentElement.dataset.xWaterfallOpen, '1');
    }
  },
  {
    name: 'x-web repost with data-href and data-engagement-action="like" collects photo and supports DOM like fallback',
    html: `
      <div role="link" data-href="/nanamonaneco/status/2130784566428446787">
        <article id="outer">
          <div>reposted</div>
          <article id="inner">
            <a href="/nanamonaneco/status/2130784566428446787">4小时</a>
            <a data-engagement-action="media" href="/nanamonaneco/status/2130784566428446787/photo/1">
              ${media('XWEB1')}
            </a>
            <button data-engagement-action="like" id="xweb-like">Like</button>
          </article>
        </article>
      </div>
    `,
    async check(e) {
      let clicked = 0;
      e.w.document.getElementById('xweb-like').addEventListener('click', () => { clicked++; });
      const c = card(e);
      assert.ok(c);
      assert.equal(c.dataset.tweetId, '2130784566428446787');
      await like(e);
      assert.equal(clicked, 1);
      assert.equal(active(e), true);
    }
  },
  {
    name: 'x-web quoted article inside [data-navigation-stop] does not inherit outer data-href',
    html: `
      <div role="link" data-href="/alice/status/11111">
        <article id="alice">
          <div data-navigation-stop="">
            <article id="quoted">
              ${media('QUOTED_UNLINKED')}
            </article>
          </div>
        </article>
      </div>
    `,
    async check(e) {
      assert.equal(card(e), null);
    }
  },
  {
    name: 'closed gallery performs zero timeline scans on init or unrelated mutations and still merges late photos once opened',
    html: article('bob', '22222', photo('bob', '22222', 'IMG1')),
    opts: {
      open: false,
      innerWidth: 1200,
      beforeEval(w) {
        w.__perfStats = {articleQueries: 0, urlCalls: 0};
        const origQsa = w.document.querySelectorAll.bind(w.document);
        w.document.querySelectorAll = function(selector, ...rest) {
          if (selector === 'article') w.__perfStats.articleQueries++;
          return origQsa(selector, ...rest);
        };
        const OrigURL = w.URL;
        w.URL = function(...args) {
          w.__perfStats.urlCalls++;
          return new OrigURL(...args);
        };
        w.URL.prototype = OrigURL.prototype;
      }
    },
    async check(e) {
      const stats = e.w.__perfStats;
      const launch = uiRoot(e).querySelector('#minis-x-waterfall-button');
      assert.equal(launch.textContent, '图片瀑布流');
      assert.equal(stats.articleQueries, 0);
      assert.equal(stats.urlCalls, 0);

      const bobArticle = e.w.document.querySelector('#bob');
      const noise = e.w.document.createElement('span');
      noise.textContent = 'unrelated';
      bobArticle.append(noise);
      const existingImg = bobArticle.querySelector('img');
      existingImg.dispatchEvent(new e.w.Event('load'));
      await new Promise(resolve => setTimeout(resolve, 260));
      assert.equal(stats.articleQueries, 0);
      assert.equal(stats.urlCalls, 0);

      launch.click();
      assert.equal(stats.articleQueries, 1);
      let imgs = [...uiRoot(e).querySelectorAll('.minis-x-waterfall-tile img')].map(img => new URL(img.src).pathname);
      assert.deepEqual(imgs, ['/media/IMG1']);

      const lateLink = e.w.document.createElement('a');
      lateLink.href = '/bob/status/22222/photo/2';
      lateLink.innerHTML = `<div data-testid="tweetPhoto">${media('IMG2')}</div>`;
      bobArticle.append(lateLink);
      await new Promise(resolve => setTimeout(resolve, 260));

      imgs = [...uiRoot(e).querySelectorAll('.minis-x-waterfall-tile img')].map(img => new URL(img.src).pathname);
      assert.deepEqual(imgs, ['/media/IMG1', '/media/IMG2']);

      uiRoot(e).querySelector('#minis-x-waterfall-bar .close').click();
      stats.articleQueries = 0;
      stats.urlCalls = 0;
      const noiseAfterClose = e.w.document.createElement('span');
      noiseAfterClose.textContent = 'after-close';
      bobArticle.append(noiseAfterClose);
      existingImg.dispatchEvent(new e.w.Event('load'));
      await new Promise(resolve => setTimeout(resolve, 260));
      assert.equal(stats.articleQueries, 0);
      assert.equal(stats.urlCalls, 0);
    }
  },
  {
    name: 'open-gallery rescans skip imageStatus() for already-collected images while still collecting recycled img src changes',
    html: article('alice', '11111', media('A1')) + article('bob', '22222', media('B1')),
    opts: {innerWidth: 1200},
    async check(e) {
      assert.equal(uiRoot(e).querySelectorAll('.minis-x-waterfall-tile').length, 2);
      let articleQueries = 0, urlCalls = 0;
      const origQsa = e.w.document.querySelectorAll.bind(e.w.document);
      e.w.document.querySelectorAll = function(selector, ...rest) {
        if (selector === 'article') articleQueries++;
        return origQsa(selector, ...rest);
      };
      const OrigURL = e.w.URL;
      e.w.URL = function(...args) {
        urlCalls++;
        return new OrigURL(...args);
      };
      e.w.URL.prototype = OrigURL.prototype;

      const noise = e.w.document.createElement('span');
      noise.textContent = 'unrelated-open';
      e.w.document.querySelector('#alice').append(noise);
      await new Promise(resolve => setTimeout(resolve, 260));
      assert.equal(articleQueries, 1);
      assert.equal(urlCalls, 0);

      // Upgrading size query param on the same photo key must still skip imageStatus().
      e.w.document.querySelector('#bob img').src = 'https://pbs.twimg.com/media/B1?format=jpg&name=large';
      await new Promise(resolve => setTimeout(resolve, 260));
      assert.equal(urlCalls, 0);
      assert.equal(uiRoot(e).querySelectorAll('.minis-x-waterfall-tile').length, 2);

      // Recycling an existing <img> node with a brand-new media src must still be collected.
      e.w.document.querySelector('#alice img').src = 'https://pbs.twimg.com/media/A2?format=jpg&name=small';
      await new Promise(resolve => setTimeout(resolve, 260));
      assert.ok(urlCalls > 0);
      assert.equal(uiRoot(e).querySelectorAll('.minis-x-waterfall-tile').length, 3);
    }
  },
  {
    name: 'scan stops immediately at maxItems and skips article queries on subsequent mutations and reopen',
    html: Array.from({length: 30}, (_, i) => article(`u${i}`, String(100000 + i), media(`M${i}_1`) + media(`M${i}_2`))).join(''),
    opts: {gmStore: {maxItems: 50}, innerWidth: 1200},
    async check(e) {
      assert.equal(uiRoot(e).querySelector('#minis-x-waterfall-count').textContent, '50/50 张');
      assert.equal(uiRoot(e).querySelectorAll('.minis-x-waterfall-tile').length, 50);

      let articleQueries = 0, urlCalls = 0;
      const origQsa = e.w.document.querySelectorAll.bind(e.w.document);
      e.w.document.querySelectorAll = function(selector, ...rest) {
        if (selector === 'article') articleQueries++;
        return origQsa(selector, ...rest);
      };
      const OrigURL = e.w.URL;
      e.w.URL = function(...args) {
        urlCalls++;
        return new OrigURL(...args);
      };
      e.w.URL.prototype = OrigURL.prototype;

      const extra = e.w.document.createElement('img');
      extra.src = 'https://pbs.twimg.com/media/EXTRA?format=jpg&name=small';
      e.w.document.querySelector('#u0').append(extra);
      extra.dispatchEvent(new e.w.Event('load'));
      await new Promise(resolve => setTimeout(resolve, 260));
      assert.equal(articleQueries, 0);
      assert.equal(urlCalls, 0);

      uiRoot(e).querySelector('#minis-x-waterfall-bar .close').click();
      uiRoot(e).querySelector('#minis-x-waterfall-button').click();
      assert.equal(articleQueries, 0);
      assert.equal(urlCalls, 0);
      assert.equal(uiRoot(e).querySelectorAll('.minis-x-waterfall-tile').length, 50);
    }
  }
];

const recoveryTests = [
  {
    name: 'empty gallery shows empty state with working Rescan and Auto-load controls',
    html: `<article id="textonly">${permalink('alice', '11111')}<p>No images here</p></article>`,
    async check(e) {
      const rootEl = uiRoot(e);
      const emptyEl = rootEl.querySelector('#minis-x-waterfall-empty');
      const gridEl = rootEl.querySelector('#minis-x-waterfall-grid');
      assert.ok(emptyEl);
      assert.equal(emptyEl.hidden, false);
      assert.equal(gridEl.hidden, true);

      // Start auto-load from empty state
      e.w.scrollBy = () => {};
      emptyEl.querySelector('.empty-auto').click();
      const autoBtn = rootEl.querySelector('#minis-x-waterfall-bar .auto');
      assert.equal(autoBtn.textContent, '停止加载');
      autoBtn.click();
      assert.equal(autoBtn.textContent, '自动加载');

      // Add an image article and click Rescan
      const newArt = e.w.document.createElement('article');
      newArt.id = 'bob';
      newArt.innerHTML = permalink('bob', '22222') + photo('bob', '22222', 'NEW1');
      e.w.document.body.append(newArt);
      emptyEl.querySelector('.rescan').click();
      assert.equal(emptyEl.hidden, true);
      assert.equal(gridEl.hidden, false);
      assert.equal(rootEl.querySelectorAll('.minis-x-waterfall-card').length, 1);
    }
  },
  {
    name: 'broken image tile shows error overlay, retries with cache-busting URL, and opens source tweet',
    html: article('bob', '22222', photo('bob', '22222', 'BROKEN1')),
    async check(e) {
      const tile = card(e).querySelector('.minis-x-waterfall-tile');
      const img = tile.querySelector('img');
      const errorBox = tile.querySelector('.minis-x-waterfall-tile-error');
      assert.ok(errorBox);
      assert.equal(errorBox.hidden, true);

      img.dispatchEvent(new e.w.Event('error'));
      assert.equal(tile.classList.contains('is-error'), true);
      assert.equal(errorBox.hidden, false);

      // Clicking error overlay or errored tile must not open lightbox
      tile.click();
      assert.equal(uiRoot(e).querySelector('#minis-x-waterfall-lightbox').classList.contains('open'), false);

      tile.querySelector('.minis-x-waterfall-tile-open').click();
      assert.equal(e.links.length, 1);
      assert.match(e.links[0], /\/bob\/status\/22222/);

      tile.querySelector('.minis-x-waterfall-tile-retry').click();
      assert.equal(tile.classList.contains('is-error'), false);
      assert.equal(errorBox.hidden, true);
      assert.match(img.src, /_wf_retry=1/);

      img.dispatchEvent(new e.w.Event('load'));
      assert.equal(tile.classList.contains('is-error'), false);
      assert.equal(errorBox.hidden, true);
    }
  },
  {
    name: 'toolbar Clear button stops auto-load, resets collection, updates count, and rescans DOM',
    html: article('alice', '11111', photo('alice', '11111', 'A1')) + article('bob', '22222', photo('bob', '22222', 'B1')),
    async check(e) {
      const rootEl = uiRoot(e);
      assert.equal(rootEl.querySelectorAll('.minis-x-waterfall-card').length, 2);
      assert.equal(rootEl.querySelector('#minis-x-waterfall-count').textContent, '2/500 张');

      // Start auto-load, then remove alice from DOM and click Clear
      e.w.scrollBy = () => {};
      rootEl.querySelector('#minis-x-waterfall-bar .auto').click();
      assert.equal(rootEl.querySelector('#minis-x-waterfall-bar .auto').textContent, '停止加载');
      e.w.document.querySelector('#alice').remove();

      rootEl.querySelector('#minis-x-waterfall-bar .clear').click();
      assert.equal(rootEl.querySelector('#minis-x-waterfall-bar .auto').textContent, '自动加载');
      assert.equal(rootEl.querySelectorAll('.minis-x-waterfall-card').length, 1);
      assert.equal(card(e).dataset.tweetId, '22222');
      assert.equal(rootEl.querySelector('#minis-x-waterfall-count').textContent, '1/500 张');

      // Remove bob and click Clear -> empty state returns
      e.w.document.querySelector('#bob').remove();
      rootEl.querySelector('#minis-x-waterfall-bar .clear').click();
      assert.equal(rootEl.querySelectorAll('.minis-x-waterfall-card').length, 0);
      assert.equal(rootEl.querySelector('#minis-x-waterfall-count').textContent, '0/500 张');
      assert.equal(rootEl.querySelector('#minis-x-waterfall-empty').hidden, false);
    }
  },
  {
    name: 'auto-load keeps stop label during scroll and shows toasts at maxItems cap and 14 idle rounds',
    html: Array.from({length: 50}, (_, i) => article(`u${i}`, String(10000 + i), photo(`u${i}`, String(10000 + i), `M${i}`))).join(''),
    opts: {gmStore: {maxItems: 50}},
    async check(e) {
      const rootEl = uiRoot(e);
      const autoBtn = rootEl.querySelector('#minis-x-waterfall-bar .auto');
      const toast = rootEl.querySelector('#minis-x-waterfall-toast');

      // At cap (50/50), clicking Auto-load shows cap toast and stays stopped
      autoBtn.click();
      assert.equal(autoBtn.textContent, '自动加载');
      assert.equal(toast.classList.contains('show'), true);
      assert.match(toast.textContent, /50/);

      // Clear DOM down to 1 article, click Clear, then test 14 idle rounds with fast timers
      const articles = [...e.w.document.querySelectorAll('article')];
      for (let i = 1; i < articles.length; i++) articles[i].remove();
      rootEl.querySelector('#minis-x-waterfall-bar .clear').click();
      assert.equal(rootEl.querySelector('#minis-x-waterfall-count').textContent, '1/50 张');

      const origSetTimeout = e.w.setTimeout;
      const origSetInterval = e.w.setInterval;
      e.w.scrollBy = () => {};
      e.w.setTimeout = (fn, ms, ...args) => origSetTimeout(fn, ms === 650 ? 1 : ms, ...args);
      e.w.setInterval = (fn, ms, ...args) => origSetInterval(fn, ms === 1400 ? 5 : ms, ...args);
      try {
        autoBtn.click();
        assert.equal(autoBtn.textContent, '停止加载');
        assert.equal(autoBtn.classList.contains('running'), true);
        // Wait for 14 fast idle rounds to complete
        for (let wait = 0; wait < 80 && autoBtn.textContent === '停止加载'; wait++) {
          await new Promise(resolve => origSetTimeout(resolve, 10));
        }
        assert.equal(autoBtn.textContent, '自动加载');
        assert.equal(toast.classList.contains('show'), true);
        assert.match(toast.textContent, /14/);
      } finally {
        e.w.setTimeout = origSetTimeout;
        e.w.setInterval = origSetInterval;
      }
    }
  },
  {
    name: 'failed Like surfaces adapter error details in error toast when DOM fallback is unavailable',
    html: article('bob', '22222', photo('bob', '22222', 'IMG1')),
    opts: {
      adapter: async () => { throw new Error('Like request failed (200): Authorization: Denied by access control (37)'); }
    },
    async check(e) {
      e.w.document.querySelector('#bob').remove();
      await like(e);
      assert.equal(active(e), false);
      const toast = uiRoot(e).querySelector('#minis-x-waterfall-toast');
      assert.equal(toast.classList.contains('show'), true);
      assert.equal(toast.classList.contains('err'), true);
      assert.match(toast.textContent, /Authorization: Denied by access control \(37\)/);
    }
  },
  {
    name: 'tweets with [data-testid="unlike"] in X DOM render with active liked heart in createCard',
    html: `<article id="liked">${permalink('bob', '22222')}${photo('bob', '22222', 'L1')}<button data-testid="unlike">Unlike bob</button></article>`,
    async check(e) {
      const btn = card(e).querySelector('.minis-x-waterfall-like');
      assert.equal(btn.classList.contains('active'), true);
      assert.equal(btn.textContent, '♥');
    }
  }
];

const lightboxTests = [
  {
    name: 'clicking a photo tile opens Shadow DOM lightbox with original 4096x4096 URL while keeping grid thumbnail on name=large',
    html: article('alice', '11111', photo('alice', '11111', 'IMG1')),
    async check(e) {
      const root = uiRoot(e);
      const tile = root.querySelector('.minis-x-waterfall-tile');
      const thumbImg = tile.querySelector('img');
      assert.match(thumbImg.src, /name=large/);
      const styleText = root.querySelector('style').textContent;
      assert.doesNotMatch(styleText, /\.minis-x-waterfall-tile img\{[^}]*pointer-events:\s*none/);

      tile.click();
      await tick();
      const lb = root.querySelector('#minis-x-waterfall-lightbox');
      assert.equal(lb.classList.contains('open'), true);
      assert.equal(e.links.length, 0);
      assert.equal(root.querySelector('#minis-x-waterfall-lb-counter').textContent, '1 / 1');
      assert.equal(root.querySelector('#minis-x-waterfall-lb-img').src, 'https://pbs.twimg.com/media/IMG1?format=jpg&name=4096x4096');
      assert.equal(root.querySelector('#minis-x-waterfall-lb-prev').disabled, true);
      assert.equal(root.querySelector('#minis-x-waterfall-lb-next').disabled, true);

      // Click-to-zoom toggle
      root.querySelector('#minis-x-waterfall-lb-img').click();
      assert.equal(lb.classList.contains('is-zoomed'), true);
      root.querySelector('#minis-x-waterfall-lb-img').click();
      assert.equal(lb.classList.contains('is-zoomed'), false);
    }
  },
  {
    name: 'respects data-x-orig-image-url and probes jpg/png when format=webp is detected',
    html: article(
      'alice',
      '11111',
      '<a href="/alice/status/11111/photo/1" data-x-orig-image-url="https://pbs.twimg.com/media/ORIG1?format=png&name=4096x4096"><div data-testid="tweetPhoto"><img src="https://pbs.twimg.com/media/ORIG1?format=webp&name=small"></div></a>'
      + '<a href="/alice/status/11111/photo/2"><div data-testid="tweetPhoto"><img src="https://pbs.twimg.com/media/WEBP2?format=webp&name=small"></div></a>'
    ),
    opts: {
      xhrHandler: req => {
        if (req.method === 'HEAD') {
          req.onload({status: req.url.includes('format=png') ? 200 : 404});
        }
      }
    },
    async check(e) {
      const root = uiRoot(e);
      const tiles = [...root.querySelectorAll('.minis-x-waterfall-tile')];
      assert.equal(tiles.length, 2);

      // Photo 1 uses data-x-orig-image-url without probing
      tiles[0].click();
      await tick();
      assert.equal(root.querySelector('#minis-x-waterfall-lb-img').src, 'https://pbs.twimg.com/media/ORIG1?format=png&name=4096x4096');
      assert.equal(e.xhrCalls.filter(c => c.method === 'HEAD').length, 0);

      // Photo 2 probes jpg (404) and png (200) -> resolves to png&name=4096x4096
      e.w.dispatchEvent(new e.w.KeyboardEvent('keydown', {key: 'ArrowRight', bubbles: true}));
      await tick();
      assert.equal(root.querySelector('#minis-x-waterfall-lb-img').src, 'https://pbs.twimg.com/media/WEBP2?format=png&name=4096x4096');
      assert.equal(e.xhrCalls.filter(c => c.method === 'HEAD').length, 2);
    }
  },
  {
    name: 'ArrowRight/ArrowLeft navigate across multi-photo tweets and cards, layered Escape closes lightbox then panel',
    html: article('alice', '11111', photo('alice', '11111', 'A1') + `<a href="/alice/status/11111/photo/2"><div data-testid="tweetPhoto">${media('A2')}</div></a>`)
      + article('bob', '22222', photo('bob', '22222', 'B1')),
    opts: {innerWidth: 1400},
    async check(e) {
      const root = uiRoot(e);
      const tiles = [...root.querySelectorAll('.minis-x-waterfall-tile')];
      assert.equal(tiles.length, 3);

      tiles[0].click();
      await tick();
      const lb = root.querySelector('#minis-x-waterfall-lightbox');
      const panel = root.querySelector('#minis-x-waterfall-panel');
      assert.equal(root.querySelector('#minis-x-waterfall-lb-counter').textContent, '1 / 3');
      assert.match(root.querySelector('#minis-x-waterfall-lb-img').src, /\/media\/A1\?/);

      // Zoom then step -> zoom should reset
      root.querySelector('#minis-x-waterfall-lb-img').click();
      assert.equal(lb.classList.contains('is-zoomed'), true);

      e.w.dispatchEvent(new e.w.KeyboardEvent('keydown', {key: 'ArrowRight', bubbles: true}));
      await tick();
      assert.equal(lb.classList.contains('is-zoomed'), false);
      assert.equal(root.querySelector('#minis-x-waterfall-lb-counter').textContent, '2 / 3');
      assert.match(root.querySelector('#minis-x-waterfall-lb-img').src, /\/media\/A2\?/);

      e.w.dispatchEvent(new e.w.KeyboardEvent('keydown', {key: 'ArrowRight', bubbles: true}));
      await tick();
      assert.equal(root.querySelector('#minis-x-waterfall-lb-counter').textContent, '3 / 3');
      assert.match(root.querySelector('#minis-x-waterfall-lb-img').src, /\/media\/B1\?/);
      assert.equal(root.querySelector('#minis-x-waterfall-lb-next').disabled, true);

      e.w.dispatchEvent(new e.w.KeyboardEvent('keydown', {key: 'ArrowLeft', bubbles: true}));
      await tick();
      assert.equal(root.querySelector('#minis-x-waterfall-lb-counter').textContent, '2 / 3');

      // First Escape closes only lightbox
      e.w.dispatchEvent(new e.w.KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
      assert.equal(lb.classList.contains('open'), false);
      assert.equal(panel.classList.contains('open'), true);

      // Second Escape closes waterfall panel
      e.w.dispatchEvent(new e.w.KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
      assert.equal(panel.classList.contains('open'), false);
    }
  },
  {
    name: 'L, D, O shortcuts and Telegram sync state between lightbox and grid cards, and ignore editable focus',
    html: article('alice', '11111', photo('alice', '11111', 'A1')) + '<input id="search-box" type="text">',
    opts: {
      adapter: () => ({ok: true}),
      gmStore: {botBaseUrl: 'https://bot.example/', botToken: 'tok'},
      xhrHandler: req => {
        if (req.method === 'GET' && req.responseType === 'blob') {
          req.onload({status: 200, response: new Blob(['imgbytes'], {type: 'image/jpeg'})});
        } else if (req.method === 'POST') {
          req.onload({status: 200, responseText: 'ok'});
        }
      }
    },
    async check(e) {
      const root = uiRoot(e);
      root.querySelector('.minis-x-waterfall-tile').click();
      await tick();

      // Focus an input -> shortcuts must be ignored
      const input = e.w.document.querySelector('#search-box');
      input.focus();
      input.dispatchEvent(new e.w.KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
      input.dispatchEvent(new e.w.KeyboardEvent('keydown', {key: 'l', bubbles: true}));
      input.dispatchEvent(new e.w.KeyboardEvent('keydown', {key: 'd', bubbles: true}));
      input.dispatchEvent(new e.w.KeyboardEvent('keydown', {key: 'o', bubbles: true}));
      await tick();
      assert.equal(root.querySelector('#minis-x-waterfall-lightbox').classList.contains('open'), true);
      assert.deepEqual(e.calls, []);
      assert.equal(e.downloads.length, 0);
      assert.equal(e.links.length, 0);
      input.blur();

      // Press L -> likes tweet and syncs both lightbox and card buttons
      e.w.dispatchEvent(new e.w.KeyboardEvent('keydown', {key: 'l', bubbles: true}));
      await tick();
      assert.deepEqual(e.calls, ['11111']);
      assert.equal(root.querySelector('#minis-x-waterfall-lb-like').classList.contains('active'), true);
      assert.equal(card(e).querySelector('.minis-x-waterfall-like').classList.contains('active'), true);
      assert.equal(card(e).querySelector('.minis-x-waterfall-like').textContent, '♥');

      // Press O -> opens tweet tab
      e.w.dispatchEvent(new e.w.KeyboardEvent('keydown', {key: 'o', bubbles: true}));
      assert.equal(e.links.length, 1);
      assert.match(e.links[0], /\/alice\/status\/11111\/photo\/1$/);

      // Press D -> downloads original photo with descriptive filename
      e.w.dispatchEvent(new e.w.KeyboardEvent('keydown', {key: 'd', bubbles: true}));
      await tick();
      assert.equal(e.downloads.length, 1);
      assert.equal(e.downloads[0].download, 'alice_11111_1.jpg');
      const toast = root.querySelector('#minis-x-waterfall-toast');
      assert.equal(toast.classList.contains('ok'), true);
      assert.match(toast.textContent, /alice_11111_1\.jpg/);

      // Telegram button in lightbox syncs to card
      root.querySelector('#minis-x-waterfall-lb-tg').click();
      await tick();
      assert.equal(root.querySelector('#minis-x-waterfall-lb-tg').classList.contains('done'), true);
      assert.equal(card(e).querySelector('.minis-x-waterfall-tg').classList.contains('done'), true);
    }
  },
  {
    name: 'card Download button sequentially saves all photos in a multi-photo card with indexed filenames',
    html: article(
      'bob',
      '22222',
      photo('bob', '22222', 'IMG1')
      + '<a href="/bob/status/22222/photo/2"><div data-testid="tweetPhoto"><img src="https://pbs.twimg.com/media/IMG2?format=png&name=small"></div></a>'
      + '<a href="/bob/status/22222/photo/3"><div data-testid="tweetPhoto"><img src="https://pbs.twimg.com/media/IMG3?format=jpg&name=small"></div></a>'
    ),
    opts: {
      xhrHandler: req => {
        if (req.method === 'GET' && req.responseType === 'blob') {
          const mime = req.url.includes('format=png') ? 'image/png' : 'image/jpeg';
          req.onload({status: 200, response: new Blob(['data'], {type: mime})});
        }
      }
    },
    async check(e) {
      const root = uiRoot(e);
      const dlBtn = card(e).querySelector('.minis-x-waterfall-dl');
      assert.ok(dlBtn);
      dlBtn.click();
      await new Promise(resolve => setTimeout(resolve, 40));

      assert.deepEqual(
        e.downloads.map(d => d.download),
        ['bob_22222_1.jpg', 'bob_22222_2.png', 'bob_22222_3.jpg']
      );
      const getUrls = e.xhrCalls.filter(c => c.method === 'GET').map(c => c.url);
      assert.deepEqual(getUrls, [
        'https://pbs.twimg.com/media/IMG1?format=jpg&name=4096x4096',
        'https://pbs.twimg.com/media/IMG2?format=png&name=4096x4096',
        'https://pbs.twimg.com/media/IMG3?format=jpg&name=4096x4096'
      ]);
      const toast = root.querySelector('#minis-x-waterfall-toast');
      assert.equal(toast.classList.contains('ok'), true);
      assert.match(toast.textContent, /3 张原图/);
    }
  },
  {
    name: 'lightbox supports touch swipe left/right navigation and ignores swipe while zoomed (fused from PR #22)',
    html: article('alice', '11111', photo('alice', '11111', 'S1') + `<a href="/alice/status/11111/photo/2"><div data-testid="tweetPhoto">${media('S2')}</div></a>`),
    opts: {innerWidth: 1200},
    async check(e) {
      const root = uiRoot(e);
      const stage = root.querySelector('#minis-x-waterfall-lb-stage');
      const lb = root.querySelector('#minis-x-waterfall-lightbox');
      const counter = root.querySelector('#minis-x-waterfall-lb-counter');
      root.querySelector('.minis-x-waterfall-tile').click();
      await tick();
      assert.equal(counter.textContent, '1 / 2');

      const dispatchSwipe = (startX, endX, y = 100) => {
        const ts = new e.w.Event('touchstart', {bubbles: true});
        Object.defineProperty(ts, 'touches', {value: [{clientX: startX, clientY: y}]});
        stage.dispatchEvent(ts);
        const te = new e.w.Event('touchend', {bubbles: true});
        Object.defineProperty(te, 'changedTouches', {value: [{clientX: endX, clientY: y}]});
        stage.dispatchEvent(te);
      };

      dispatchSwipe(240, 120);
      await tick();
      assert.equal(counter.textContent, '2 / 2');

      // While zoomed, swipe must not navigate
      root.querySelector('#minis-x-waterfall-lb-zoom').click();
      assert.equal(lb.classList.contains('is-zoomed'), true);
      dispatchSwipe(120, 240);
      await tick();
      assert.equal(counter.textContent, '2 / 2');

      // Unzoom and swipe right -> back to 1 / 2
      root.querySelector('#minis-x-waterfall-lb-zoom').click();
      dispatchSwipe(120, 240);
      await tick();
      assert.equal(counter.textContent, '1 / 2');
    }
  },
  {
    name: 'lightbox supports Z/Space keyboard zoom with aria-pressed and Enter opens tile with focus restore on Esc (fused from PR #22)',
    html: article('alice', '11111', photo('alice', '11111', 'K1')),
    async check(e) {
      const root = uiRoot(e);
      const tile = root.querySelector('.minis-x-waterfall-tile');
      const lb = root.querySelector('#minis-x-waterfall-lightbox');
      const zoomBtn = root.querySelector('#minis-x-waterfall-lb-zoom');
      assert.equal(tile.tabIndex, 0);
      assert.equal(tile.getAttribute('role'), 'button');

      tile.focus();
      tile.dispatchEvent(new e.w.KeyboardEvent('keydown', {key: 'Enter', bubbles: true}));
      await tick();
      assert.equal(lb.classList.contains('open'), true);
      assert.equal(lb.getAttribute('aria-hidden'), 'false');
      assert.equal(zoomBtn.getAttribute('aria-pressed'), 'false');

      e.w.dispatchEvent(new e.w.KeyboardEvent('keydown', {key: 'z', bubbles: true}));
      assert.equal(lb.classList.contains('is-zoomed'), true);
      assert.equal(zoomBtn.getAttribute('aria-pressed'), 'true');

      e.w.dispatchEvent(new e.w.KeyboardEvent('keydown', {key: ' ', code: 'Space', bubbles: true}));
      assert.equal(lb.classList.contains('is-zoomed'), false);
      assert.equal(zoomBtn.getAttribute('aria-pressed'), 'false');

      e.w.dispatchEvent(new e.w.KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
      assert.equal(lb.classList.contains('open'), false);
      assert.equal(lb.getAttribute('aria-hidden'), 'true');
      assert.equal(root.activeElement, tile);
    }
  },
  {
    name: 'carousel card tag button opens permalink of currently active photo (fused from PR #22)',
    html: `<article id="wide">${permalink('bob', '22222')}${[1, 2, 3, 4].map(i => `<div style="aspect-ratio: 16 / 9;"><a href="/bob/status/22222/photo/${i}">${media('C' + i)}</a></div>`).join('')}</article>`,
    opts: {innerWidth: 390},
    async check(e) {
      const c = card(e);
      assert.equal(c.classList.contains('is-carousel'), true);
      const strip = c.querySelector('.minis-x-waterfall-strip');
      const tiles = [...strip.querySelectorAll('.minis-x-waterfall-tile')];
      tiles.forEach((t, idx) => Object.defineProperty(t, 'offsetLeft', {configurable: true, value: idx * 300}));
      Object.defineProperty(strip, 'clientWidth', {configurable: true, value: 300});
      Object.defineProperty(strip, 'scrollWidth', {configurable: true, value: 1200});
      Object.defineProperty(strip, 'scrollLeft', {configurable: true, value: 600});
      strip.dispatchEvent(new e.w.Event('scroll'));
      assert.equal(c.querySelector('.minis-x-waterfall-badge').textContent, '3 / 4');

      c.querySelector('.minis-x-waterfall-tag').click();
      assert.equal(e.links.length, 1);
      assert.match(e.links[0], /\/bob\/status\/22222\/photo\/3$/);
    }
  }
];

async function runAdapterEdgeTests() {
  const results = [];
  const adapterSource = fs.readFileSync(path.join(root, 'dist/x-like-adapter.js'), 'utf8');

  async function runCase(name, fn) {
    const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
      url: 'https://x.com/home', runScripts: 'outside-only'
    });
    const w = dom.window;
    w.document.cookie = 'ct0=test-csrf-token';
    try {
      await fn(w, adapterSource);
      results.push({name, ok: true});
    } catch (error) {
      results.push({name, ok: false, error});
    } finally {
      w.close();
    }
  }

  await runCase('adapter does not cache FALLBACK_QUERY_ID before webpack chunks load', async (w, src) => {
    const requestedUrls = [];
    w.fetch = async url => {
      requestedUrls.push(url);
      return {ok: true, status: 200, text: async () => JSON.stringify({data: {favorite_tweet: 'Done'}})};
    };
    w.eval(src);
    await w.__X_IMAGE_WATERFALL_ACTION__.like('11111');
    assert.match(requestedUrls[0], /\/lI07N6Otwv1PhnEgXILM7A\/FavoriteTweet$/);

    // Webpack chunks arrive later with real queryId
    w.webpackChunk_twitter_responsive_web = [[['chunk'], {
      1: function () { return {queryId: 'RealFreshQueryId99', operationName: 'FavoriteTweet'}; }
    }]];
    await w.__X_IMAGE_WATERFALL_ACTION__.like('22222');
    assert.match(requestedUrls[1], /\/RealFreshQueryId99\/FavoriteTweet$/);
  });

  await runCase('adapter retries queryId discovery on stale-query GraphQL error and propagates data.errors', async (w, src) => {
    const requestedUrls = [];
    w.webpackChunk_twitter_responsive_web = [[['chunk'], {
      1: function () { return {queryId: 'StaleQueryId1', operationName: 'FavoriteTweet'}; }
    }]];
    w.fetch = async url => {
      requestedUrls.push(url);
      if (url.includes('StaleQueryId1')) {
        // Simulate webpack chunk updating to new queryId before retry
        w.webpackChunk_twitter_responsive_web = [[['chunk'], {
          1: function () { return {queryId: 'UpdatedQueryId2', operationName: 'FavoriteTweet'}; }
        }]];
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({errors: [{message: 'Persisted query not found', code: 404}]})
        };
      }
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({errors: [{message: 'Rate limit exceeded', code: 88}]})
      };
    };
    w.eval(src);
    await assert.rejects(
      () => w.__X_IMAGE_WATERFALL_ACTION__.like('33333'),
      err => {
        assert.match(err.message, /Like request failed \(200\): Rate limit exceeded \(88\)/);
        return true;
      }
    );
    assert.equal(requestedUrls.length, 2);
    assert.match(requestedUrls[0], /\/StaleQueryId1\/FavoriteTweet$/);
    assert.match(requestedUrls[1], /\/UpdatedQueryId2\/FavoriteTweet$/);
  });

  return results;
}
(async () => {
  let passed = 0, failed = 0;
  for (const file of files) for (const t of tests) {
    let e;
    try { e = await setup(file, t.html, t.adapter); await t.check(e); passed++; console.log(`PASS ${file}: ${t.name}`); }
    catch (error) { failed++; console.log(`FAIL ${file}: ${t.name}\n${error.stack}`); }
    finally { e?.close(); }
  }
  if (!baseline) {
    for (const t of [...tgTests, ...stitchTests, ...recoveryTests, ...lightboxTests]) {
      let e;
      try { e = await setupWaterfallTg(t.html, t.opts); await t.check(e); passed++; console.log(`PASS X Image Waterfall.user.js: ${t.name}`); }
      catch (error) { failed++; console.log(`FAIL X Image Waterfall.user.js: ${t.name}\n${error.stack}`); }
      finally { e?.close(); }
    }
    for (const t of adapterTests) {
      let ctx;
      try { ctx = await setupCrossCompartmentAdapter(t); await t.check(ctx); passed++; console.log(`PASS dist/x-like-adapter.js: ${t.name}`); }
      catch (error) { failed++; console.log(`FAIL dist/x-like-adapter.js: ${t.name}\n${error.stack}`); }
      finally { ctx?.close(); }
    }
    for (const r of await runAdapterEdgeTests()) {
      if (r.ok) { passed++; console.log(`PASS dist/x-like-adapter.js: ${r.name}`); }
      else { failed++; console.log(`FAIL dist/x-like-adapter.js: ${r.name}\n${r.error.stack}`); }
    }
  }
  console.log(`RESULT ${baseline || 'working-tree'}: ${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
})();
