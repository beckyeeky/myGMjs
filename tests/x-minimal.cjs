'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.resolve(__dirname, '..');
const minimalSource = fs.readFileSync(path.join(root, 'X Minimal Reading Mode.user.js'), 'utf8');
const suiteSource = fs.readFileSync(path.join(root, 'X Enhancement Suite.user.js'), 'utf8');
const waterfallSource = fs.readFileSync(path.join(root, 'X Image Waterfall.user.js'), 'utf8');

const tick = (ms = 25) => new Promise((resolve) => setTimeout(resolve, ms));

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

test('X Minimal Reading Mode restores the classic display cookie when it is disabled', async () => {
  for (const original of [null, '0']) {
    const navigation = [];
    const virtualConsole = new VirtualConsole();
    virtualConsole.on('jsdomError', (error) => navigation.push(error.message));
    const { w, close } = bootMinimal(undefined, {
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
      assert.equal(navigation.length, 1);
      w.document.body.style.backgroundColor = 'rgb(0, 0, 0)';
      w.dispatchEvent(new w.CustomEvent('x-minimal:toggle'));
      await tick();
      assert.equal(w.document.cookie.match(/night_mode=([^;]*)/)?.[1] ?? null, original);
      assert.equal(w.sessionStorage.getItem('rx:classic-ground'), null);
      assert.equal(w.document.documentElement.hasAttribute('data-rx'), false);
      assert.equal(navigation.length, 2);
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
    await tick(180);
    const uiHost = w.document.querySelector('x-minimal-ui');
    assert.ok(uiHost);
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
