'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.resolve(__dirname, '..');
const botClientSource = fs.readFileSync(path.join(root, 'dist', 'jingyu-bot-client.js'), 'utf8');
const minimalSource = fs.readFileSync(path.join(root, 'X Minimal Reading Mode.user.js'), 'utf8');
const grokTranslatorSource = fs.readFileSync(path.join(root, 'X Grok Visible Translator Patch.user.js'), 'utf8');
const suiteSource = fs.readFileSync(path.join(root, 'X Enhancement Suite.user.js'), 'utf8');
const waterfallSource = fs.readFileSync(path.join(root, 'X Image Waterfall.user.js'), 'utf8');

const tick = (ms = 25) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(read, attempts = 30) {
  for (let i = 0; i < attempts; i += 1) {
    const value = read();
    if (value) return value;
    await tick(50);
  }
  throw new Error('timed out waiting for the userscript UI');
}

function bootMinimal(html = '<main><div data-testid="primaryColumn"></div></main>', options = {}) {
  const dom = new JSDOM(`<!doctype html><html><head></head><body>${html}</body></html>`, {
    url: options.url || 'https://x.com/home',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    virtualConsole: options.virtualConsole,
  });
  const w = dom.window;
  if (options.cookie !== null) {
    w.document.cookie = options.cookie ?? 'twid=u%3D12345';
  }
  options.prepare?.(w);
  if (options.grokReady) {
    w.document.documentElement.dataset.xGrokTranslatorReady = '1';
  }

  const shadowRoots = new Map();
  const origAttachShadow = w.Element.prototype.attachShadow;
  w.Element.prototype.attachShadow = function (init) {
    const sr = origAttachShadow.call(this, init);
    shadowRoots.set(this, sr);
    return sr;
  };

  if (!w.Element.prototype.scrollIntoView) {
    w.Element.prototype.scrollIntoView = () => {};
  }
  w.matchMedia = () => ({ matches: true, addEventListener: () => {} });
  w.IntersectionObserver = class MockIntersectionObserver {
    constructor(cb) {
      this._cb = cb;
    }
    observe(target) {
      if (options.autoIntersect) {
        this._cb([{ target, isIntersecting: true }]);
      }
    }
    unobserve() {}
    disconnect() {}
  };

  const observers = [];
  const OrigMO = w.MutationObserver;
  w.MutationObserver = class TrackedMO extends OrigMO {
    constructor(cb) {
      super(cb);
      observers.push(this);
    }
  };
  const timers = [];
  const origSetTimeout = w.setTimeout.bind(w);
  const origSetInterval = w.setInterval.bind(w);
  w.setTimeout = (fn, ms, ...args) => {
    const id = origSetTimeout(fn, ms, ...args);
    timers.push({ kind: 't', id });
    return id;
  };
  w.setInterval = (fn, ms, ...args) => {
    const id = origSetInterval(fn, ms, ...args);
    timers.push({ kind: 'i', id });
    return id;
  };

  const close = () => {
    for (const o of observers) o.disconnect();
    for (const t of timers) {
      if (t.kind === 't') w.clearTimeout(t.id);
      else w.clearInterval(t.id);
    }
    dom.window.close();
  };

  if (options.withSuiteAndWaterfall) {
    const store = new Map();
    const menus = new Map();
    w.GM_getValue = (k, fallback) => (store.has(k) ? store.get(k) : fallback);
    w.GM_setValue = (k, v) => store.set(k, v);
    w.GM_registerMenuCommand = (title, fn) => menus.set(title, fn);
    w.GM_openInTab = () => {};
    w.GM_xmlhttpRequest = () => {};
    w.eval(minimalSource);
    w.eval(botClientSource);
    w.eval(suiteSource);
    w.eval(waterfallSource);
    return { dom, w, shadowRoots, menus, store, close };
  }

  w.eval(minimalSource);
  return { dom, w, shadowRoots, close };
}

test('X Minimal Reading Mode.user.js preserves GPL-3.0-only metadata and @grant none header', () => {
  assert.match(minimalSource, /\/\/ @license\s+GPL-3\.0-only/);
  assert.match(minimalSource, /\/\/ @grant\s+none/);
  assert.match(minimalSource, /\/\/ @run-at\s+document-start/);
  assert.match(minimalSource, /\/\/ @author\s+Cody Collier \(original\); beckyeeky \(userscript fork\)/);
  assert.match(minimalSource, /\/\/ @source\s+https:\/\/github\.com\/os6\/x-minimal/);
  assert.match(
    minimalSource,
    /\/\/ @updateURL\s+https:\/\/raw\.githubusercontent\.com\/beckyeeky\/myGMjs\/main\/X%20Minimal%20Reading%20Mode\.user\.js/,
  );
  assert.match(
    minimalSource,
    /\/\/ @downloadURL\s+https:\/\/raw\.githubusercontent\.com\/beckyeeky\/myGMjs\/main\/X%20Minimal%20Reading%20Mode\.user\.js/,
  );
  assert.match(minimalSource, /\/\/ @match\s+https:\/\/pro\.twitter\.com\/\*/);
});

test('X Minimal Reading Mode exposes ready/active markers and responds to events and Alt+Shift+R', async () => {
  const { w, close } = bootMinimal();
  try {
    await tick();
    const html = w.document.documentElement;
    assert.equal(html.hasAttribute('data-rx-userscript'), true);
    assert.equal(html.dataset.xMinimalReady, '1');
    assert.equal(html.dataset.xMinimalActive, '1');

    const states = [];
    w.addEventListener('x-minimal:state', (e) => states.push(e.detail));

    w.dispatchEvent(new w.CustomEvent('x-minimal:toggle'));
    await tick();
    assert.equal(html.dataset.xMinimalActive, undefined);
    assert.equal(states.at(-1)?.active, false);

    w.dispatchEvent(new w.CustomEvent('x-minimal:set-enabled', { detail: { enabled: true } }));
    await tick();
    assert.equal(html.dataset.xMinimalActive, '1');
    assert.equal(states.at(-1)?.active, true);

    w.dispatchEvent(
      new w.KeyboardEvent('keydown', { altKey: true, shiftKey: true, code: 'KeyR', bubbles: true }),
    );
    await tick();
    assert.equal(html.dataset.xMinimalActive, undefined);
  } finally {
    close();
  }
});

test('X Minimal Reading Mode clears page styling and keeps the palette usable after it is disabled', async () => {
  const { w, shadowRoots, close } = bootMinimal();
  try {
    await tick();
    const html = w.document.documentElement;
    html.style.setProperty('--rx-bg', '#000000');
    html.setAttribute('data-rx-face', 'mono');
    const box = w.document.createElement('div');
    box.setAttribute('data-rx-trbox', '');
    w.document.body.appendChild(box);

    w.dispatchEvent(new w.CustomEvent('x-minimal:toggle'));
    await tick();

    const style = w.document.querySelector('style#x-minimal');
    assert.equal(style?.media, 'not all');
    assert.equal(html.hasAttribute('data-rx'), false);
    assert.equal(html.style.getPropertyValue('--rx-bg'), '');
    assert.equal(html.hasAttribute('data-rx-face'), false);
    assert.equal(w.document.querySelector('[data-rx-trbox]'), null);

    const uiHost = await waitFor(() => w.document.querySelector('x-minimal-ui'));
    w.dispatchEvent(
      new w.KeyboardEvent('keydown', { ctrlKey: true, key: 'k', bubbles: true, cancelable: true }),
    );
    await tick();
    assert.equal(uiHost?.hasAttribute('data-off'), true);
    assert.equal(shadowRoots.get(uiHost).querySelector('.scrim').hidden, false);
  } finally {
    close();
  }
});

test('X Minimal Reading Mode restores a classic display saved before the tab was restarted without auto-reloading', async () => {
  const navigation = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (error) => navigation.push(error.message));
  const { w, shadowRoots, close } = bootMinimal(undefined, {
    virtualConsole,
    prepare(win) {
      win.document.body.style.backgroundColor = 'rgb(255, 255, 255)';
      win.localStorage.setItem('rx:classic-ground', JSON.stringify({ original: null, applied: '2' }));
    },
  });
  try {
    await tick();
    assert.equal(navigation.length, 0);
    w.dispatchEvent(new w.CustomEvent('x-minimal:toggle'));
    await tick();
    assert.equal(w.document.cookie.match(/night_mode=([^;]*)/)?.[1] ?? null, null);
    assert.equal(w.localStorage.getItem('rx:classic-ground'), null);
    assert.equal(w.sessionStorage.getItem('rx:classic-ground'), null);
    assert.equal(navigation.length, 0);

    const uiHost = await waitFor(() => w.document.querySelector('x-minimal-ui'));
    const uiRoot = shadowRoots.get(uiHost);
    const toast = uiRoot.querySelector('.toast');
    assert.equal(toast.hidden, false);
    const reloadBtn = toast.querySelector('[data-toast-action]');
    assert.equal(reloadBtn?.textContent, '立即刷新');
    reloadBtn.click();
    await tick();
    assert.equal(navigation.length, 1);
  } finally {
    close();
  }
});

test('X Minimal Reading Mode lists signed-in accounts and switches with X’s own calls', async () => {
  const calls = [];
  const { w, shadowRoots, close } = bootMinimal(
    '<header role="banner"><a data-testid="AppTabBar_Profile_Link" href="/alice">个人资料</a></header><main><div data-testid="primaryColumn"></div></main>',
    {
    prepare(win) {
      win.document.cookie = 'ct0=csrf-token; domain=.x.com; path=/; secure';
      win.fetch = async (url, init = {}) => {
        calls.push({ url: String(url), init });
        if (String(url).endsWith('/1.1/account/multi/list.json')) {
          return {
            ok: true,
            async json() {
              return {
                users: [
                  { user_id: '222', screen_name: 'other', name: 'Other', avatar_image_url: 'https://pbs.twimg.com/other.jpg', is_verified: false },
                  { user_id: '111', screen_name: 'alice', name: 'Alice', avatar_image_url: 'https://pbs.twimg.com/alice.jpg', is_verified: true },
                ],
              };
            },
          };
        }
        return { ok: true, async json() { return {}; } };
      };
    },
  });
  try {
    w.document.body.appendChild(w.document.createElement('article'));
    const uiHost = await waitFor(() => w.document.querySelector('x-minimal-ui'));
    const uiRoot = shadowRoots.get(uiHost);

    w.dispatchEvent(
      new w.KeyboardEvent('keydown', { ctrlKey: true, key: 'k', bubbles: true, cancelable: true }),
    );
    await tick();
    const switchItem = [...uiRoot.querySelectorAll('.it')].find((el) => el.textContent.includes('切换账号'));
    assert.ok(switchItem);
    switchItem.click();
    await tick();

    const listCall = calls.find((call) => call.url.endsWith('/1.1/account/multi/list.json'));
    assert.equal(listCall.init.headers.authorization.startsWith('Bearer '), true);
    assert.equal(listCall.init.headers['x-csrf-token'], 'csrf-token');
    assert.match(uiRoot.textContent, /当前账号/);
    assert.match(uiRoot.textContent, /添加已有账号/);
    assert.equal(uiRoot.querySelector('.it.still .who b').textContent, 'Alice');

    const other = [...uiRoot.querySelectorAll('.it')].find((el) => el.textContent.includes('Other'));
    other.click();
    await tick();
    const switchCall = calls.find((call) => call.url.endsWith('/1.1/account/multi/switch.json'));
    assert.equal(switchCall.init.method, 'POST');
    assert.equal(switchCall.init.body, 'user_id=222');
  } finally {
    close();
  }
});

test('X Minimal Reading Mode restores the classic display cookie when disabled and prompts reload explicitly', async () => {
  for (const original of [null, '0']) {
    const navigation = [];
    const virtualConsole = new VirtualConsole();
    virtualConsole.on('jsdomError', (error) => navigation.push(error.message));
    const { w, shadowRoots, close } = bootMinimal(undefined, {
      virtualConsole,
      prepare(win) {
        win.document.body.style.backgroundColor = 'rgb(255, 255, 255)';
        if (original !== null) {
          win.document.cookie = `night_mode=${original}; domain=.x.com; path=/; secure`;
        }
      },
    });
    try {
      await tick();
      assert.match(w.document.cookie, /night_mode=2/);
      assert.equal(w.document.documentElement.getAttribute('data-theme'), 'dark');
      assert.equal(navigation.length, 0);
      w.document.body.style.backgroundColor = 'rgb(0, 0, 0)';
      w.dispatchEvent(new w.CustomEvent('x-minimal:toggle'));
      await tick();
      assert.equal(w.document.cookie.match(/night_mode=([^;]*)/)?.[1] ?? null, original);
      assert.equal(w.localStorage.getItem('rx:classic-ground'), null);
      assert.equal(w.sessionStorage.getItem('rx:classic-ground'), null);
      assert.equal(w.document.documentElement.hasAttribute('data-rx'), false);
      assert.equal(navigation.length, 0);

      const uiHost = await waitFor(() => w.document.querySelector('x-minimal-ui'));
      const uiRoot = shadowRoots.get(uiHost);
      const toast = uiRoot.querySelector('.toast');
      assert.equal(toast.hidden, false);
      const reloadBtn = toast.querySelector('[data-toast-action]');
      assert.equal(reloadBtn?.textContent, '立即刷新');
      reloadBtn.click();
      await tick();
      assert.equal(navigation.length, 1);
    } finally {
      close();
    }
  }
});

test('Element.prototype.setAttribute hook skips [data-rx-ignore] subtrees while stamping normal X elements', async () => {
  const { w, close } = bootMinimal();
  try {
    await tick();
    const rawAlias = w.document.documentElement.getAttribute('data-rx-alias');
    assert.ok(rawAlias, 'expected data-rx-alias to be populated');
    const parsedAlias = JSON.parse(rawAlias);
    const primaryAlias = parsedAlias.exact['data-testid=primaryColumn'];
    assert.ok(primaryAlias, 'expected alias for data-testid=primaryColumn');

    const normalEl = w.document.createElement('div');
    w.document.body.appendChild(normalEl);
    normalEl.setAttribute('data-testid', 'primaryColumn');
    assert.equal(normalEl.hasAttribute(primaryAlias), true);

    const ignoredHost = w.document.createElement('div');
    ignoredHost.setAttribute('data-rx-ignore', '1');
    const ignoredChild = w.document.createElement('div');
    ignoredHost.appendChild(ignoredChild);
    w.document.body.appendChild(ignoredHost);
    ignoredChild.setAttribute('data-testid', 'primaryColumn');
    assert.equal(ignoredChild.hasAttribute(primaryAlias), false);
  } finally {
    close();
  }
});

test('x-minimal defers auto-translation when X Grok Translator Patch is present', async () => {
  const articleHtml = `
    <main>
      <article>
        <div data-testid="tweetText" lang="ja">これはテスト投稿です。十分な長さの日本語テキストを書いています。</div>
        <button type="button"><span>Show translation</span></button>
        <div role="group"><div data-rx-right></div></div>
      </article>
    </main>
  `;
  const { w, close } = bootMinimal(articleHtml, { grokReady: true, autoIntersect: true });
  try {
    let clicked = 0;
    const btn = w.document.querySelector('article button');
    btn.addEventListener('click', () => {
      clicked += 1;
    });
    await tick(60);
    assert.equal(clicked, 0);
    assert.equal(w.document.querySelector('article [data-rx-tr]'), null);
  } finally {
    close();
  }
});

test('Ctrl+K palette shortcut does not open while X Image Waterfall gallery is open', async () => {
  const { w, shadowRoots, close } = bootMinimal();
  try {
    w.document.body.appendChild(w.document.createElement('article'));
    const uiHost = await waitFor(() => w.document.querySelector('x-minimal-ui'));
    const uiRoot = shadowRoots.get(uiHost);
    assert.ok(uiRoot);
    const scrim = uiRoot.querySelector('.scrim');
    assert.equal(scrim.hidden, true);

    w.document.documentElement.dataset.xWaterfallOpen = '1';
    w.dispatchEvent(
      new w.KeyboardEvent('keydown', { ctrlKey: true, key: 'k', bubbles: true, cancelable: true }),
    );
    await tick();
    assert.equal(scrim.hidden, true);

    delete w.document.documentElement.dataset.xWaterfallOpen;
    w.dispatchEvent(
      new w.KeyboardEvent('keydown', { ctrlKey: true, key: 'k', bubbles: true, cancelable: true }),
    );
    await tick();
    assert.equal(scrim.hidden, false);
  } finally {
    close();
  }
});

test('Coexistence smoke test: Minimal Reading Mode + Suite + Waterfall run together without errors', async () => {
  const html = `
    <main>
      <div data-testid="primaryColumn">
        <article id="bob">
          <a href="/bob/status/22222"><time datetime="2026-01-01T00:00:00Z">Jan 1</time></a>
          <a href="/bob/status/22222/photo/1">
            <div data-testid="tweetPhoto">
              <img src="https://pbs.twimg.com/media/COEXIST?format=jpg&name=small" />
            </div>
          </a>
          <div role="group"></div>
        </article>
      </div>
    </main>
  `;
  const { w, shadowRoots, menus, close } = bootMinimal(html, { withSuiteAndWaterfall: true });
  try {
    await tick(40);
    const doc = w.document;
    assert.equal(doc.documentElement.dataset.xMinimalActive, '1');
    assert.ok(doc.querySelector('#x-suite-style'));
    assert.ok(doc.querySelector('.tm-screenshot-btn'));
    assert.ok(doc.querySelector('.jy-tg-btn'));

    // Toggle minimal mode off and back on via Suite menu bridge
    menus.get('📖 切换极简阅读模式 (Alt+Shift+R)')();
    await tick();
    assert.equal(doc.documentElement.dataset.xMinimalActive, undefined);
    menus.get('📖 切换极简阅读模式 (Alt+Shift+R)')();
    await tick();
    assert.equal(doc.documentElement.dataset.xMinimalActive, '1');

    // Open and close Waterfall inside Shadow DOM
    const wfHost = doc.querySelector('#minis-x-waterfall-host');
    assert.ok(wfHost);
    const wfRoot = shadowRoots.get(wfHost);
    assert.ok(wfRoot);
    wfRoot.querySelector('#minis-x-waterfall-button').click();
    assert.equal(doc.documentElement.dataset.xWaterfallOpen, '1');
    assert.equal(wfRoot.querySelectorAll('.minis-x-waterfall-card').length, 1);

    wfRoot.querySelector('#minis-x-waterfall-bar .close').click();
    assert.equal(doc.documentElement.dataset.xWaterfallOpen, undefined);
  } finally {
    close();
  }
});

test('X Minimal Reading Mode keeps equal-width active labels and out-of-flow active dots', () => {
  assert.match(minimalSource, /\[data-testid='unretweet'\]\s*\{\s*--rx-label:\s*'转帖';\s*\}/);
  assert.match(minimalSource, /\[data-testid='unlike'\]\s*\{\s*--rx-label:\s*'喜欢';\s*\}/);
  assert.match(minimalSource, /\[data-testid='removeBookmark'\]\s*\{\s*--rx-label:\s*'书签';\s*\}/);
  assert.match(minimalSource, /html\[data-rx-keep\][\s\S]*?\[data-testid='removeBookmark'\]\s*\{\s*--rx-label:\s*'收藏';\s*\}/);
  assert.match(minimalSource, /\[data-testid='unlike'\]\s*>\s*div:first-child::after\s*\{\s*content:\s*'喜欢';/);
  assert.doesNotMatch(minimalSource, /--rx-label:\s*'(?:已转帖|已喜欢|已加书签|已收藏)'/);
  assert.match(minimalSource, /:is\(\[data-testid='unlike'\],\s*\[data-testid='unretweet'\],\s*\[data-testid='removeBookmark'\]\)\s*>\s*div:first-child\s*\{[\s\S]*position:\s*relative\s*!important;/);
  assert.match(minimalSource, /\[data-testid='unlike'\]\s*>\s*div:first-child::before,[\s\S]*\[data-testid='unretweet'\]\s*>\s*div:first-child::after\s*\{[\s\S]*position:\s*absolute\s*!important;[\s\S]*inset-inline-start:\s*-10px;/);
  assert.match(minimalSource, /\[data-testid='removeBookmark'\]\s*>\s*div:first-child::after\s*\{[\s\S]*position:\s*absolute\s*!important;[\s\S]*inset-inline-start:\s*-10px;/);
});

test('X Minimal Reading Mode gates full scan() and scoped sweepMarks on incremental article/row mutations', async () => {
  const makeArticle = (i) => {
    const id = String(1800000000000000000n + BigInt(i));
    return `
      <div data-testid="cellInnerDiv">
        <article id="post-${i}">
          <div data-testid="User-Name">
            <a href="/user${i}"><span>User ${i}</span></a>
            <a href="/user${i}"><span>@user${i}</span></a>
          </div>
          <a href="/user${i}/status/${id}"><time datetime="2026-01-01T00:00:00Z">Jan 1</time></a>
          <div data-testid="tweetText" lang="en">Sample post #${i}</div>
          <div role="group" aria-label="2 replies, 1 repost, 10 likes, 0 bookmarks, 100 views">
            <button data-testid="reply"><span data-testid="app-text-transition-container">2</span></button>
            <button data-testid="retweet"><span data-testid="app-text-transition-container">1</span></button>
            <button data-testid="like"><span data-testid="app-text-transition-container">10</span></button>
            <button data-testid="bookmark"><span data-testid="app-text-transition-container">0</span></button>
          </div>
        </article>
      </div>
    `;
  };
  const html = `
    <header role="banner"><a data-testid="AppTabBar_Profile_Link" href="/alice">Profile</a></header>
    <main>
      <div data-testid="primaryColumn">
        <div data-testid="timeline">${makeArticle(0)}${makeArticle(1)}${makeArticle(2)}</div>
      </div>
    </main>
    <div id="layers"></div>
  `;
  const { w, close } = bootMinimal(html);
  try {
    await waitFor(() => w.document.documentElement.hasAttribute('data-rx-ready'));
    await tick(250);

    let fullScanCalls = 0;
    let sweepBodyCalls = 0;
    const origDocQSA = w.Document.prototype.querySelectorAll;
    w.Document.prototype.querySelectorAll = function (sel) {
      if (this === w.document && sel === 'main article') fullScanCalls += 1;
      return origDocQSA.call(this, sel);
    };
    const origElQSA = w.Element.prototype.querySelectorAll;
    w.Element.prototype.querySelectorAll = function (sel) {
      if (this === w.document.body && typeof sel === 'string' && sel.includes('[data-rx-')) {
        sweepBodyCalls += 1;
      }
      return origElQSA.call(this, sel);
    };

    // 1. Single-node mutation inside a mounted article runs incremental passes without scheduling scan()
    const art0 = w.document.getElementById('post-0');
    const codeSpan = w.document.createElement('span');
    codeSpan.textContent = ' `const x = 1;`';
    art0.querySelector('[data-testid="tweetText"]').appendChild(codeSpan);
    await tick(200);
    assert.ok(art0.querySelector('[data-rx-codecopy]'), 'expected incremental codeText pass to run');
    assert.equal(fullScanCalls, 0, 'incremental article mutation must not trigger full scan()');
    assert.equal(sweepBodyCalls, 0, 'incremental article mutation must not trigger sweepMarks(document.body)');

    // 2. Mutation inside [role="group"] updates ledger incrementally without scheduling scan()
    const art1 = w.document.getElementById('post-1');
    const group1 = art1.querySelector('[role="group"]');
    const likeBtn = group1.querySelector('[data-testid="like"]');
    likeBtn.setAttribute('data-testid', 'unlike');
    const countSpan = w.document.createElement('span');
    countSpan.textContent = '11';
    const counter = likeBtn.querySelector('[data-testid="app-text-transition-container"]');
    counter.textContent = '';
    counter.appendChild(countSpan);
    await tick(200);
    assert.equal(group1.dataset.rxState, 'liked');
    assert.match(group1.dataset.rxLedger ?? '', /11 likes/);
    assert.equal(fullScanCalls, 0, '[role="group"] row mutation must not trigger full scan()');
    assert.equal(sweepBodyCalls, 0, '[role="group"] row mutation must not trigger sweepMarks(document.body)');

    // 3. Structural mutation in #layers (menu/modal) still triggers scan() and marks menu attributes
    const layers = w.document.getElementById('layers');
    const menu = w.document.createElement('div');
    menu.setAttribute('role', 'menu');
    const item = w.document.createElement('div');
    item.setAttribute('role', 'menuitem');
    item.textContent = 'Delete';
    menu.appendChild(item);
    layers.appendChild(menu);
    await tick(250);
    assert.ok(fullScanCalls > 0, '#layers mutation must trigger full scan()');
    assert.equal(menu.hasAttribute('data-rx-menu'), true);
    assert.equal(item.hasAttribute('data-rx-danger'), true);

    // 4. Route transition still triggers scan() and scoped sweepMarks(document.body)
    fullScanCalls = 0;
    sweepBodyCalls = 0;
    w.history.pushState({}, '', '/alice');
    await tick(550);
    assert.ok(fullScanCalls > 0, 'route transition must trigger full scan()');
    assert.ok(sweepBodyCalls > 0, 'route transition must run sweepMarks(document.body)');

    // 5. x-minimal:toggle off and back on still triggers scan() via kick()
    fullScanCalls = 0;
    w.dispatchEvent(new w.CustomEvent('x-minimal:toggle'));
    await tick(80);
    assert.equal(w.document.documentElement.dataset.xMinimalActive, undefined);
    w.dispatchEvent(new w.CustomEvent('x-minimal:toggle'));
    await tick(200);
    assert.equal(w.document.documentElement.dataset.xMinimalActive, '1');
    assert.ok(fullScanCalls > 0, 're-enabling via x-minimal:toggle must trigger full scan()');
  } finally {
    close();
  }
});

test('X Minimal Reading Mode columnWidth control supports live preview, arrow keys, reset, and cleanup on disable', async () => {
  const { w, shadowRoots, close } = bootMinimal();
  try {
    w.document.body.appendChild(w.document.createElement('article'));
    const uiHost = await waitFor(() => w.document.querySelector('x-minimal-ui'));
    const uiRoot = shadowRoots.get(uiHost);
    const html = w.document.documentElement;

    // Default column width is 640px
    assert.equal(html.style.getPropertyValue('--rx-column-width'), '640px');

    // Open tune settings palette via rail link
    uiRoot.querySelector('a[data-act="tune"]').click();
    await tick();
    const scrim = uiRoot.querySelector('.scrim');
    assert.equal(scrim.hidden, false);
    assert.equal(scrim.classList.contains('peek'), false);

    // Find column width control in appearance section
    const widthItem = [...uiRoot.querySelectorAll('.it')].find((el) => el.textContent.includes('阅读栏宽'));
    assert.ok(widthItem, 'expected 阅读栏宽 control in palette');
    const opts = [...widthItem.querySelectorAll('[data-opt]')].map((el) => el.dataset.opt);
    assert.deepEqual(opts, ['600', '640', '700', '760', '840']);
    assert.equal(widthItem.querySelector('[data-opt="640"]').classList.contains('on'), true);

    // Click 840 preset -> updates CSS var immediately, activates peek, persists to rx:settings
    widthItem.querySelector('[data-opt="840"]').click();
    await tick();
    assert.equal(html.style.getPropertyValue('--rx-column-width'), '840px');
    assert.equal(scrim.classList.contains('peek'), true);
    assert.equal(JSON.parse(w.localStorage.getItem('rx:settings')).columnWidth, '840');
    assert.equal(JSON.parse(w.localStorage.getItem('rx:us:rx:settings')).columnWidth, '840');

    // ArrowLeft on selected item steps from 840 -> 760, ArrowRight steps back to 840
    const updatedItem = [...uiRoot.querySelectorAll('.it')].find((el) => el.textContent.includes('阅读栏宽'));
    updatedItem.dispatchEvent(new w.MouseEvent('mousemove', { bubbles: true }));
    const input = uiRoot.querySelector('input');
    input.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
    await tick();
    assert.equal(html.style.getPropertyValue('--rx-column-width'), '760px');

    input.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    await tick();
    assert.equal(html.style.getPropertyValue('--rx-column-width'), '840px');

    // Click item reset -> restores 640px
    const resetBtn = [...uiRoot.querySelectorAll('.it')]
      .find((el) => el.textContent.includes('阅读栏宽'))
      .querySelector('[data-reset]');
    assert.ok(resetBtn, 'expected reset button when columnWidth differs from default');
    resetBtn.click();
    await tick();
    assert.equal(html.style.getPropertyValue('--rx-column-width'), '640px');
    assert.equal(JSON.parse(w.localStorage.getItem('rx:settings')).columnWidth, '640');

    // Change to 700, then disable Minimal Reading Mode -> removes --rx-column-width cleanly
    [...uiRoot.querySelectorAll('.it')]
      .find((el) => el.textContent.includes('阅读栏宽'))
      .querySelector('[data-opt="700"]')
      .click();
    await tick();
    assert.equal(html.style.getPropertyValue('--rx-column-width'), '700px');

    w.dispatchEvent(new w.CustomEvent('x-minimal:toggle'));
    await tick();
    assert.equal(html.style.getPropertyValue('--rx-column-width'), '');
  } finally {
    close();
  }
});

test('X Minimal Reading Mode restores saved columnWidth on reload and sanitizes invalid values', async () => {
  const validBoot = bootMinimal(undefined, {
    prepare(win) {
      const saved = JSON.stringify({ v: 10, enabled: true, columnWidth: '760' });
      win.localStorage.setItem('rx:settings', saved);
      win.localStorage.setItem('rx:us:rx:settings', saved);
    },
  });
  try {
    // Applied synchronously on boot before first paint
    assert.equal(validBoot.w.document.documentElement.style.getPropertyValue('--rx-column-width'), '760px');
    await tick();
    assert.equal(validBoot.w.document.documentElement.style.getPropertyValue('--rx-column-width'), '760px');
  } finally {
    validBoot.close();
  }

  const invalidBoot = bootMinimal(undefined, {
    prepare(win) {
      const saved = JSON.stringify({ v: 10, enabled: true, columnWidth: '9999' });
      win.localStorage.setItem('rx:settings', saved);
      win.localStorage.setItem('rx:us:rx:settings', saved);
    },
  });
  try {
    assert.equal(invalidBoot.w.document.documentElement.style.getPropertyValue('--rx-column-width'), '640px');
    await tick();
    assert.equal(invalidBoot.w.document.documentElement.style.getPropertyValue('--rx-column-width'), '640px');
  } finally {
    invalidBoot.close();
  }
});

test('X Minimal Reading Mode uses --rx-column-width across classic, next, wide routes, and dialogs', () => {
  assert.match(minimalSource, /--x-timeline-max-width:\s*var\(--rx-column-width,\s*640px\);/);
  assert.match(minimalSource, /main\[role='main'\]\s*>\s*div\s*\{\s*width:\s*min\(var\(--rx-column-width,\s*640px\),\s*100%\)\s*!important;/);
  assert.match(minimalSource, /\[data-testid='primaryColumn'\]\s*\{\s*width:\s*100%\s*!important;\s*max-width:\s*min\(var\(--rx-column-width,\s*640px\),\s*100%\)\s*!important;/);
  assert.match(minimalSource, /margin-left:\s*max\(0px,\s*calc\(var\(--rx-chat-w\)\s*-\s*var\(--rx-column-width,\s*640px\)\)\)\s*!important;/);
  assert.match(minimalSource, /margin-left:\s*max\(0px,\s*calc\(var\(--rx-settings-w\)\s*-\s*var\(--rx-column-width,\s*640px\)\)\)\s*!important;/);
  assert.match(minimalSource, /margin-left:\s*max\(0px,\s*calc\(var\(--rx-an-w\)\s*-\s*var\(--rx-column-width,\s*640px\)\)\)\s*!important;/);
  assert.match(minimalSource, /html\[data-rx-compose\]:not\(#rx\) #layers \[aria-modal='true'\]\[role='dialog'\]\s*\{\s*width:\s*min\(var\(--rx-column-width,\s*640px\),\s*100vw - 32px\)\s*!important;\s*min-width:\s*0\s*!important;\s*max-width:\s*min\(var\(--rx-column-width,\s*640px\),\s*100vw - 32px\)\s*!important;/);
  assert.match(minimalSource, /html\[data-rx-app='next'\]:not\(\[data-rx-route='chat'\]\) main \{\\nmax-width: min\(var\(--rx-column-width, 640px\), 100%\) !important;/);
});

test('X Minimal Reading Mode replaces auto-translate toggle with Grok settings handoff when Grok Translator is active', async () => {
  const { w, shadowRoots, close } = bootMinimal(undefined, {
    grokReady: true,
    prepare(win) {
      // Pre-populate non-default translate=false to verify delegated row is excluded from modified badges and reset-all
      const saved = JSON.stringify({ v: 10, enabled: true, translate: false });
      win.localStorage.setItem('rx:settings', saved);
      win.localStorage.setItem('rx:us:rx:settings', saved);
    },
  });
  try {
    w.document.body.appendChild(w.document.createElement('article'));
    const uiHost = await waitFor(() => w.document.querySelector('x-minimal-ui'));
    const uiRoot = shadowRoots.get(uiHost);

    let openSettingsEvents = 0;
    w.addEventListener('x-grok-translator:open-settings', () => {
      openSettingsEvents += 1;
    });

    // Open tune settings palette
    uiRoot.querySelector('a[data-act="tune"]').click();
    await tick();
    const scrim = uiRoot.querySelector('.scrim');
    assert.equal(scrim.hidden, false);

    // Only translate differs from default, so reset-all must not appear while delegated
    assert.equal(uiRoot.querySelector('[data-resetall]'), null);

    // Find the 自动翻译 row: no .seg buttons, no .rs reset, no .dot modified badge, shows zh-CN hint & Grok note
    const findTranslateRow = () =>
      [...uiRoot.querySelectorAll('.it')].find((el) => el.querySelector('.nm')?.textContent.includes('自动翻译'));
    const trRow = findTranslateRow();
    assert.ok(trRow, 'expected 自动翻译 row to remain visible in palette');
    assert.equal(trRow.querySelector('.seg'), null, 'delegated row must not render segmented toggle');
    assert.equal(trRow.querySelector('[data-reset]'), null, 'delegated row must not render per-item reset');
    assert.equal(trRow.querySelector('.dot'), null, 'delegated row must not render modified dot');
    assert.match(trRow.querySelector('.hint')?.textContent ?? '', /Grok/);
    assert.match(trRow.querySelector('small')?.textContent ?? '', /Grok 翻译/);

    // ArrowLeft and ArrowRight on the delegated row do not modify s.translate or throw
    trRow.dispatchEvent(new w.MouseEvent('mousemove', { bubbles: true }));
    const input = uiRoot.querySelector('input');
    input.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
    input.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    await tick();
    assert.equal(JSON.parse(w.localStorage.getItem('rx:settings')).translate, false);
    assert.equal(openSettingsEvents, 0);

    // Pressing Enter on the delegated row closes the palette and dispatches x-grok-translator:open-settings
    input.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await tick();
    assert.equal(scrim.hidden, true);
    assert.equal(openSettingsEvents, 1);

    // Re-open palette and click the delegated row -> closes palette and dispatches event again
    uiRoot.querySelector('a[data-act="tune"]').click();
    await tick();
    assert.equal(scrim.hidden, false);
    findTranslateRow().click();
    await tick();
    assert.equal(scrim.hidden, true);
    assert.equal(openSettingsEvents, 2);

    // Modify another setting (columnWidth -> 840) and verify reset-all counts only 1 item and leaves s.translate untouched
    uiRoot.querySelector('a[data-act="tune"]').click();
    await tick();
    [...uiRoot.querySelectorAll('.it')]
      .find((el) => el.textContent.includes('阅读栏宽'))
      .querySelector('[data-opt="840"]')
      .click();
    await tick();
    const resetAll1 = uiRoot.querySelector('[data-resetall]');
    assert.ok(resetAll1);
    resetAll1.click();
    await tick();
    const resetAllConfirm = uiRoot.querySelector('[data-resetall]');
    assert.equal(resetAllConfirm.textContent, '确认重置 1 项设置？');
    resetAllConfirm.click();
    await tick();
    assert.equal(JSON.parse(w.localStorage.getItem('rx:settings')).columnWidth, '640');
    assert.equal(JSON.parse(w.localStorage.getItem('rx:settings')).translate, false);
    assert.equal(uiRoot.querySelector('[data-resetall]'), null);

    // Load X Grok Visible Translator Patch and verify clicking the delegated row opens #grok-tl-picker-overlay
    w.eval(grokTranslatorSource);
    await tick();
    findTranslateRow().click();
    await tick();
    assert.equal(scrim.hidden, true);
    assert.ok(w.document.getElementById('grok-tl-picker-overlay'), 'expected Grok Translator settings modal to open');
  } finally {
    close();
  }
});

test('X Minimal Reading Mode keeps working auto-translate toggle when Grok Translator is absent', async () => {
  const { w, shadowRoots, close } = bootMinimal();
  try {
    w.document.body.appendChild(w.document.createElement('article'));
    const uiHost = await waitFor(() => w.document.querySelector('x-minimal-ui'));
    const uiRoot = shadowRoots.get(uiHost);

    assert.equal(w.document.documentElement.dataset.xGrokTranslatorReady, undefined);

    uiRoot.querySelector('a[data-act="tune"]').click();
    await tick();

    const findTranslateRow = () =>
      [...uiRoot.querySelectorAll('.it')].find((el) => el.querySelector('.nm')?.textContent.includes('自动翻译'));
    const trRow = findTranslateRow();
    assert.ok(trRow, 'expected 自动翻译 row in standalone mode');
    const opts = [...trRow.querySelectorAll('[data-opt]')].map((el) => el.dataset.opt);
    assert.deepEqual(opts, ['on', 'off']);
    assert.equal(trRow.querySelector('[data-opt="on"]').classList.contains('on'), true);

    // Toggle off -> updates s.translate to false and shows modified indicator + reset-all
    trRow.querySelector('[data-opt="off"]').click();
    await tick();
    assert.equal(JSON.parse(w.localStorage.getItem('rx:settings')).translate, false);
    assert.equal(findTranslateRow().querySelector('[data-opt="off"]').classList.contains('on'), true);
    assert.ok(findTranslateRow().querySelector('.dot'), 'expected modified dot in standalone mode');

    // Reset all restores s.translate to true
    uiRoot.querySelector('[data-resetall]').click();
    await tick();
    assert.equal(uiRoot.querySelector('[data-resetall]').textContent, '确认重置 1 项设置？');
    uiRoot.querySelector('[data-resetall]').click();
    await tick();
    assert.equal(JSON.parse(w.localStorage.getItem('rx:settings')).translate, true);
    assert.equal(findTranslateRow().querySelector('[data-opt="on"]').classList.contains('on'), true);
  } finally {
    close();
  }
});

test('Changing ground on classic X keeps palette in peek mode, previews theme, and prompts reload without auto-reloading', async () => {
  const navigation = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (error) => navigation.push(error.message));
  const { w, shadowRoots, close } = bootMinimal(undefined, {
    virtualConsole,
    prepare(win) {
      win.document.body.style.backgroundColor = 'rgb(0, 0, 0)';
      win.document.cookie = 'night_mode=2; domain=.x.com; path=/; secure';
    },
  });
  try {
    w.document.body.appendChild(w.document.createElement('article'));
    const uiHost = await waitFor(() => w.document.querySelector('x-minimal-ui'));
    const uiRoot = shadowRoots.get(uiHost);
    const html = w.document.documentElement;
    assert.equal(html.getAttribute('data-theme'), 'dark');

    uiRoot.querySelector('a[data-act="tune"]').click();
    await tick();
    const scrim = uiRoot.querySelector('.scrim');
    assert.equal(scrim.hidden, false);

    const groundRow = () => [...uiRoot.querySelectorAll('.it')].find((el) => el.textContent.includes('主题'));
    assert.ok(groundRow(), 'expected 主题 control in palette');

    // Switch ink -> paper: stays in peek mode, updates cookie & preview data-theme, shows 立即刷新 toast, zero auto reloads
    groundRow().querySelector('[data-opt="paper"]').click();
    await tick();
    assert.equal(scrim.hidden, false);
    assert.equal(scrim.classList.contains('peek'), true);
    assert.equal(html.getAttribute('data-theme'), 'light');
    assert.match(w.document.cookie, /night_mode=0/);
    assert.equal(navigation.length, 0);

    const toast = uiRoot.querySelector('.toast');
    assert.equal(toast.hidden, false);
    assert.equal(toast.querySelector('[data-toast-action]')?.textContent, '立即刷新');
    assert.equal(toast.querySelector('[data-toast-dismiss]')?.textContent, '关闭');

    // Dismiss button hides toast without reloading
    toast.querySelector('[data-toast-dismiss]').click();
    assert.equal(toast.hidden, true);
    assert.equal(navigation.length, 0);

    // Switch back to ink -> restores cookie and dark preview without reloading
    groundRow().querySelector('[data-opt="ink"]').click();
    await tick();
    assert.equal(html.getAttribute('data-theme'), 'dark');
    assert.match(w.document.cookie, /night_mode=2/);
    assert.equal(navigation.length, 0);

    // Switch to auto (matchMedia mock returns prefers-color-scheme: dark -> dark preview, no reload)
    groundRow().querySelector('[data-opt="auto"]').click();
    await tick();
    assert.equal(scrim.hidden, false);
    assert.equal(scrim.classList.contains('peek'), true);
    assert.equal(html.getAttribute('data-theme'), 'dark');
    assert.equal(navigation.length, 0);

    // Switch to paper again and click 立即刷新 -> triggers location.reload()
    groundRow().querySelector('[data-opt="paper"]').click();
    await tick();
    assert.equal(toast.hidden, false);
    toast.querySelector('[data-toast-action]').click();
    await tick();
    assert.equal(navigation.length, 1);
  } finally {
    close();
  }
});

test('Alt+Shift+R is ignored inside editable targets and while companion overlays are open', async () => {
  const { w, close } = bootMinimal(
    `
      <main>
        <div data-testid="primaryColumn">
          <input id="inp" type="text" />
          <textarea id="ta"></textarea>
          <select id="sel"><option>a</option></select>
          <div id="ce" contenteditable="true"><span id="ce-child">draft</span></div>
        </div>
      </main>
    `,
  );
  try {
    await tick();
    const html = w.document.documentElement;
    assert.equal(html.dataset.xMinimalActive, '1');

    const fireAltShiftR = (target) => {
      target.dispatchEvent(
        new w.KeyboardEvent('keydown', { altKey: true, shiftKey: true, code: 'KeyR', bubbles: true, cancelable: true }),
      );
    };

    // Editable elements must not toggle minimal mode
    for (const id of ['inp', 'ta', 'sel', 'ce', 'ce-child']) {
      fireAltShiftR(w.document.getElementById(id));
      await tick();
      assert.equal(html.dataset.xMinimalActive, '1', `Alt+Shift+R should be ignored on #${id}`);
    }

    // Companion overlays must not toggle minimal mode
    html.dataset.xWaterfallOpen = '1';
    fireAltShiftR(w.document.body);
    await tick();
    assert.equal(html.dataset.xMinimalActive, '1', 'Alt+Shift+R should be ignored while waterfall is open');
    delete html.dataset.xWaterfallOpen;

    for (const overlayId of ['x-suite-settings-overlay', 'x-suite-preview-overlay', 'grok-tl-picker-overlay']) {
      const overlay = w.document.createElement('div');
      overlay.id = overlayId;
      w.document.body.appendChild(overlay);
      fireAltShiftR(w.document.body);
      await tick();
      assert.equal(html.dataset.xMinimalActive, '1', `Alt+Shift+R should be ignored while #${overlayId} is open`);
      overlay.remove();
    }

    // Outside editable elements and overlays, Alt+Shift+R still toggles normally
    fireAltShiftR(w.document.body);
    await tick();
    assert.equal(html.dataset.xMinimalActive, undefined);
  } finally {
    close();
  }
});

test('Account list failures show plain-language retryable row in place without closing palette', async () => {
  let attempt = 0;
  const responses = [
    async () => ({ ok: false, status: 401 }),
    async () => ({ ok: false, status: 429 }),
    async () => {
      throw new Error('Failed to fetch');
    },
    async () => ({
      ok: true,
      status: 200,
      async json() {
        return {
          users: [
            { user_id: '111', screen_name: 'alice', name: 'Alice', avatar_image_url: 'https://pbs.twimg.com/alice.jpg', is_verified: true },
            { user_id: '222', screen_name: 'bob', name: 'Bob', avatar_image_url: 'https://pbs.twimg.com/bob.jpg', is_verified: false },
          ],
        };
      },
    }),
  ];
  const { w, shadowRoots, close } = bootMinimal(
    '<header role="banner"><a data-testid="AppTabBar_Profile_Link" href="/alice">个人资料</a></header><main><div data-testid="primaryColumn"></div></main>',
    {
      prepare(win) {
        win.document.cookie = 'ct0=csrf-token; domain=.x.com; path=/; secure';
        win.fetch = async (url) => {
          if (String(url).endsWith('/1.1/account/multi/list.json')) {
            const fn = responses[Math.min(attempt, responses.length - 1)];
            attempt += 1;
            return fn();
          }
          return { ok: true, status: 200, async json() { return {}; } };
        };
      },
    },
  );
  try {
    w.document.body.appendChild(w.document.createElement('article'));
    const uiHost = await waitFor(() => w.document.querySelector('x-minimal-ui'));
    const uiRoot = shadowRoots.get(uiHost);
    const scrim = uiRoot.querySelector('.scrim');

    w.dispatchEvent(new w.KeyboardEvent('keydown', { ctrlKey: true, key: 'k', bubbles: true, cancelable: true }));
    await tick();
    const switchItem = [...uiRoot.querySelectorAll('.it')].find((el) => el.textContent.includes('切换账号'));
    switchItem.click();
    await tick();

    // 1. 401 -> plain-language session expired message, interactive retry row (not .still)
    let retryRow = [...uiRoot.querySelectorAll('.it')].find((el) => el.textContent.includes('无法获取账号列表'));
    assert.ok(retryRow);
    assert.equal(retryRow.classList.contains('still'), false);
    assert.match(retryRow.textContent, /登录状态已失效/);
    assert.doesNotMatch(retryRow.textContent, /X 返回状态/);
    assert.equal(scrim.hidden, false);

    // Click retries in place without closing palette -> 429 rate-limit message
    retryRow.click();
    await tick();
    assert.equal(scrim.hidden, false);
    retryRow = [...uiRoot.querySelectorAll('.it')].find((el) => el.textContent.includes('无法获取账号列表'));
    assert.match(retryRow.textContent, /请求过于频繁/);

    // Enter key also retries in place without closing palette -> network error message
    const input = uiRoot.querySelector('input');
    input.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await tick();
    assert.equal(scrim.hidden, false);
    retryRow = [...uiRoot.querySelectorAll('.it')].find((el) => el.textContent.includes('无法获取账号列表'));
    assert.match(retryRow.textContent, /网络连接失败/);

    // Next retry succeeds and populates accounts while keeping palette open
    retryRow.click();
    await tick();
    assert.equal(scrim.hidden, false);
    assert.equal(attempt, 4);
    assert.match(uiRoot.textContent, /Alice/);
    assert.match(uiRoot.textContent, /Bob/);
  } finally {
    close();
  }
});

test('Account switch failure shows plain-language toast with working retry button', async () => {
  let switchCalls = 0;
  const navigation = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (error) => navigation.push(error.message));
  const { w, shadowRoots, close } = bootMinimal(
    '<header role="banner"><a data-testid="AppTabBar_Profile_Link" href="/alice">个人资料</a></header><main><div data-testid="primaryColumn"></div></main>',
    {
      virtualConsole,
      prepare(win) {
        win.document.cookie = 'ct0=csrf-token; domain=.x.com; path=/; secure';
        win.fetch = async (url) => {
          if (String(url).endsWith('/1.1/account/multi/list.json')) {
            return {
              ok: true,
              status: 200,
              async json() {
                return {
                  users: [
                    { user_id: '111', screen_name: 'alice', name: 'Alice', avatar_image_url: 'https://pbs.twimg.com/alice.jpg', is_verified: true },
                    { user_id: '222', screen_name: 'bob', name: 'Bob', avatar_image_url: 'https://pbs.twimg.com/bob.jpg', is_verified: false },
                  ],
                };
              },
            };
          }
          switchCalls += 1;
          if (switchCalls === 1) return { ok: false, status: 503 };
          return { ok: true, status: 200, async json() { return {}; } };
        };
      },
    },
  );
  try {
    w.document.body.appendChild(w.document.createElement('article'));
    const uiHost = await waitFor(() => w.document.querySelector('x-minimal-ui'));
    const uiRoot = shadowRoots.get(uiHost);

    w.dispatchEvent(new w.KeyboardEvent('keydown', { ctrlKey: true, key: 'k', bubbles: true, cancelable: true }));
    await tick();
    [...uiRoot.querySelectorAll('.it')].find((el) => el.textContent.includes('切换账号')).click();
    await tick();

    // Verify native /account/switch entry remains accessible
    assert.ok([...uiRoot.querySelectorAll('.it')].some((el) => el.textContent.includes('管理账号')));

    // First switch attempt fails with 503 -> plain-language toast with 重试 button
    [...uiRoot.querySelectorAll('.it')].find((el) => el.textContent.includes('Bob')).click();
    await tick();
    assert.equal(switchCalls, 1);

    const toast = uiRoot.querySelector('.toast');
    assert.equal(toast.hidden, false);
    assert.match(toast.textContent, /X 服务暂时不可用/);
    assert.doesNotMatch(toast.textContent, /X 返回状态/);
    const retryBtn = toast.querySelector('[data-toast-action]');
    assert.equal(retryBtn?.textContent, '重试');

    // Click 重试 -> retries switchAccount('222') and succeeds
    retryBtn.click();
    await tick();
    assert.equal(switchCalls, 2);
  } finally {
    close();
  }
});
