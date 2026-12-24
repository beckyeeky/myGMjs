'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');
const { JSDOM } = require('jsdom');

const ROOT_DIR = path.resolve(__dirname, '..');
const tick = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms));

let server;
let baseUrl;

function request(urlPath, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.get(`${baseUrl}${urlPath}`, { headers }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: Buffer.concat(chunks).toString('utf8'),
        });
      });
    });
    req.on('error', reject);
  });
}

function readVersionFromDisk(relPath) {
  const src = fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
  const m = src.match(/\/\/\s*@version\s+([^\r\n]+)/);
  return m ? m[1].trim() : '';
}

function setupXDom(url) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><main></main></body></html>', {
    url,
    runScripts: 'outside-only',
  });
  const w = dom.window;
  const store = new Map();
  w.GM_getValue = (k, fallback) => (store.has(k) ? store.get(k) : fallback);
  w.GM_setValue = (k, v) => store.set(k, v);
  w.GM_registerMenuCommand = () => {};
  w.GM_openInTab = () => {};
  w.GM_xmlhttpRequest = () => {};
  w.Image = class MockImage {
    set src(val) {
      this._src = val;
      if (typeof this.onload === 'function') this.onload();
    }
    get src() {
      return this._src;
    }
  };
  w.matchMedia = () => ({ matches: false, addEventListener: () => {} });
  w.fetch = () => Promise.resolve({ ok: true, json: async () => ({}) });
  return { dom, w };
}

before(async () => {
  const mod = await import(pathToFileURL(path.join(ROOT_DIR, 'scripts', 'dev-server.mjs')).href);
  server = mod.createDevServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('dashboard / renders Bundle Builder controls and script checkboxes', async () => {
  const res = await request('/');
  assert.equal(res.status, 200);
  assert.match(res.headers['cache-control'], /no-store/);
  assert.match(res.body, /Bundle Builder/);
  assert.match(res.body, /id="install-bundle-btn"/);
  assert.match(res.body, /class="script-check"/);
  assert.match(res.body, /mygmjs\(\)/);
});

test('/bundle/<slug>.dev.user.js merges metadata, inlines dist deps, and avoids @exclude leak', async () => {
  const query =
    's=X%20Enhancement%20Suite.user.js' +
    '&s=X%20Image%20Waterfall.user.js' +
    '&s=Twitter%20X%20Original%20Image%20Links.user.js';
  const res = await request(`/bundle/x-suite.dev.user.js?${query}&name=X%20Suite`);
  assert.equal(res.status, 200);
  assert.match(res.body, /@name\s+\[DEV Bundle\] X Suite/);
  assert.match(res.body, /@namespace\s+mygmjs-dev\/bundle\/x-suite/);
  assert.match(res.body, /@match\s+https:\/\/x\.com\/\*/);
  assert.match(res.body, /@match\s+https:\/\/pbs\.twimg\.com\/media\/\*/);
  assert.match(res.body, /@grant\s+GM_getValue/);
  assert.match(res.body, /@grant\s+unsafeWindow/);
  assert.match(res.body, /@run-at\s+document-start/);
  assert.doesNotMatch(res.body, /@exclude\s+https:\/\/x\.com\/settings\*/);
  assert.doesNotMatch(res.body, /\/raw\/dist\/x-like-adapter\.js/);

  const requireLines = res.body
    .split(/\r?\n/)
    .filter((line) => line.startsWith('// @require'));
  assert.equal(
    requireLines.filter((line) => line.includes('/bundle.js?')).length,
    1,
    'Expected exactly one local @require pointing to /bundle.js',
  );
  assert.equal(
    requireLines.filter((line) => line.includes('html2canvas')).length,
    1,
    'Expected deduplicated external @require',
  );
});

test('/bundle/<slug>.dev.user.js preserves @grant none when all selected scripts use @grant none', async () => {
  const res = await request(
    '/bundle/grok.dev.user.js?s=X%20Grok%20Visible%20Translator%20Patch.user.js',
  );
  assert.equal(res.status, 200);
  assert.match(res.body, /@grant\s+none/);
  assert.doesNotMatch(res.body, /unsafeWindow/);
});

test('/bundle.js and /raw/* return ETag + Cache-Control: no-cache and honor If-None-Match 304', async () => {
  const bundlePath =
    '/bundle.js?s=X%20Enhancement%20Suite.user.js&s=X%20Image%20Waterfall.user.js&mode=bundle&bundle=x-suite';
  const firstBundle = await request(bundlePath);
  assert.equal(firstBundle.status, 200);
  assert.equal(firstBundle.headers['cache-control'], 'no-cache');
  assert.ok(firstBundle.headers.etag, 'Expected ETag header on /bundle.js');

  const secondBundle = await request(bundlePath, {
    'If-None-Match': firstBundle.headers.etag,
  });
  assert.equal(secondBundle.status, 304);
  assert.equal(secondBundle.body, '');

  const rawPath = '/raw/X%20Enhancement%20Suite.user.js';
  const firstRaw = await request(rawPath);
  assert.equal(firstRaw.status, 200);
  assert.equal(firstRaw.headers['cache-control'], 'no-cache');
  assert.ok(firstRaw.headers.etag, 'Expected ETag header on /raw/*');

  const secondRaw = await request(rawPath, {
    'If-None-Match': firstRaw.headers.etag,
  });
  assert.equal(secondRaw.status, 304);
  assert.equal(secondRaw.body, '');
});

test('path traversal and ignored directories are rejected with 400/403', async () => {
  const emptyRes = await request('/bundle.js');
  assert.equal(emptyRes.status, 400);

  const traversalRes = await request('/bundle.js?s=../package.json');
  assert.equal(traversalRes.status, 403);

  const archiveRes = await request('/bundle/x.dev.user.js?s=archive/X%20Force%20Left.user.js');
  assert.equal(archiveRes.status, 403);
});

test('full bundle payload of all discovered scripts is syntactically valid JavaScript', async () => {
  const dash = await request('/');
  const matches = [...dash.body.matchAll(/class="script-check" value="([^"]+)"/g)].map(
    (m) => m[1],
  );
  assert.ok(matches.length >= 8, 'Expected at least 8 discovered userscripts');
  const query = matches.map((s) => `s=${encodeURIComponent(s)}`).join('&');
  const payloadRes = await request(`/bundle.js?${query}&mode=bundle&bundle=all`);
  assert.equal(payloadRes.status, 200);
  assert.doesNotThrow(() => new vm.Script(payloadRes.body));
});

test('bundle payload executes in jsdom on x.com/home and x.com/settings with mygmjs() console API', async () => {
  const query =
    's=X%20Enhancement%20Suite.user.js' +
    '&s=X%20Image%20Waterfall.user.js' +
    '&s=Twitter%20X%20Original%20Image%20Links.user.js';
  const payloadRes = await request(`/bundle.js?${query}&mode=bundle&bundle=x-suite`);
  assert.equal(payloadRes.status, 200);

  const suiteVer = readVersionFromDisk('X Enhancement Suite.user.js');
  const waterfallVer = readVersionFromDisk('X Image Waterfall.user.js');
  const origVer = readVersionFromDisk('Twitter X Original Image Links.user.js');

  // 1. x.com/home: all 3 should load and report exact disk versions
  {
    const { dom, w } = setupXDom('https://x.com/home');
    try {
      w.eval(payloadRes.body);
      await tick(40);

      assert.equal(typeof w.mygmjs, 'function');
      const rows = w.mygmjs();
      assert.equal(rows.length, 3);
      const byFile = new Map(rows.map((r) => [r.file, r]));

      assert.equal(byFile.get('X Enhancement Suite.user.js').status, 'loaded');
      assert.equal(byFile.get('X Enhancement Suite.user.js').version, suiteVer);
      assert.equal(byFile.get('X Image Waterfall.user.js').status, 'loaded');
      assert.equal(byFile.get('X Image Waterfall.user.js').version, waterfallVer);
      assert.equal(byFile.get('Twitter X Original Image Links.user.js').status, 'loaded');
      assert.equal(byFile.get('Twitter X Original Image Links.user.js').version, origVer);
      assert.equal(typeof w.__X_IMAGE_WATERFALL_ACTION__, 'object');

      const versions = w.mygmjs.versions();
      assert.equal(versions['X Enhancement Suite.user.js'], suiteVer);
      assert.equal(versions['X Image Waterfall.user.js'], waterfallVer);
      assert.equal(versions['Twitter X Original Image Links.user.js'], origVer);
      assert.match(w.mygmjs.help(), /mygmjs\.versions\(\)/);
    } finally {
      dom.window.close();
    }
  }

  // 2. x.com/settings: Orig Image Links should be skipped by runtime @exclude
  {
    const { dom, w } = setupXDom('https://x.com/settings');
    try {
      w.eval(payloadRes.body);
      await tick(40);

      const active = w.mygmjs();
      assert.equal(active.length, 2);
      assert.ok(active.every((r) => r.status === 'loaded'));

      const all = w.mygmjs.all();
      assert.equal(all.length, 3);
      const orig = all.find((r) => r.file === 'Twitter X Original Image Links.user.js');
      assert.equal(orig.status, 'skipped');
    } finally {
      dom.window.close();
    }
  }
});

test('sandboxed bundle (Xray exportFunction/cloneInto) and @grant none script share mygmjs() registry', async () => {
  const bundleRes = await request(
    '/bundle.js?s=X%20Enhancement%20Suite.user.js&mode=bundle&bundle=x-suite',
  );
  const grokRes = await request(
    '/bundle.js?s=X%20Grok%20Visible%20Translator%20Patch.user.js&mode=single',
  );
  assert.equal(bundleRes.status, 200);
  assert.equal(grokRes.status, 200);

  const { dom, w } = setupXDom('https://x.com/home');
  try {
    // Simulate Firefox sandbox compartment with unsafeWindow + exportFunction + cloneInto
    let exportCalls = 0;
    const sandbox = vm.createContext({
      window: {},
      unsafeWindow: w,
      location: w.location,
      document: w.document,
      navigator: w.navigator,
      console: w.console,
      performance: w.performance,
      URL: w.URL,
      setTimeout: w.setTimeout.bind(w),
      clearTimeout: w.clearTimeout.bind(w),
      MutationObserver: w.MutationObserver,
      HTMLElement: w.HTMLElement,
      Element: w.Element,
      Node: w.Node,
      Image: w.Image,
      GM_getValue: w.GM_getValue,
      GM_setValue: w.GM_setValue,
      GM_registerMenuCommand: w.GM_registerMenuCommand,
      GM_xmlhttpRequest: w.GM_xmlhttpRequest,
      cloneInto: (obj) => JSON.parse(JSON.stringify(obj)),
      exportFunction: (fn, targetObj, opts) => {
        exportCalls += 1;
        targetObj[opts.defineAs] = fn;
        return fn;
      },
    });
    sandbox.window = sandbox;

    vm.runInContext(bundleRes.body, sandbox);
    assert.ok(exportCalls >= 5, 'Expected exportFunction to expose mygmjs API onto unsafeWindow');

    // Now run @grant none script directly in page window
    w.eval(grokRes.body);
    await tick(30);

    const rows = w.mygmjs();
    const byFile = new Map(rows.map((r) => [r.file, r]));
    assert.equal(byFile.get('X Enhancement Suite.user.js').status, 'loaded');
    assert.equal(byFile.get('X Grok Visible Translator Patch.user.js').status, 'loaded');
  } finally {
    dom.window.close();
  }
});

test('dev-server serves /raw/dist/ai-chat-export-core.js and inlines it for Gemini and Grok wrappers', async () => {
  const rawCore = await request('/raw/dist/ai-chat-export-core.js');
  assert.equal(rawCore.status, 200);
  assert.equal(rawCore.headers['cache-control'], 'no-cache');
  assert.ok(rawCore.headers.etag, 'Expected ETag header on /raw/dist/ai-chat-export-core.js');
  assert.match(rawCore.body, /__AI_CHAT_EXPORT_CORE__/);

  for (const relPath of [
    'AI-Chat-Export/gemini-chat-copier.user.js',
    'AI-Chat-Export/grok-chat-copier.user.js',
  ]) {
    const encoded = relPath.split('/').map(encodeURIComponent).join('/');
    const devWrapper = await request(`/dev/${encoded}.dev.user.js`);
    assert.equal(devWrapper.status, 200);
    assert.doesNotMatch(
      devWrapper.body,
      /raw\.githubusercontent\.com\/beckyeeky\/myGMjs\/main\/dist\/ai-chat-export-core\.js/,
      `Expected dev wrapper for ${relPath} to rewrite local dist @require`,
    );

    const payload = await request(`/bundle.js?s=${encodeURIComponent(relPath)}&mode=single`);
    assert.equal(payload.status, 200);
    assert.match(payload.body, /dependency: dist\/ai-chat-export-core\.js/);
    assert.doesNotThrow(() => new vm.Script(payload.body));
  }
});
