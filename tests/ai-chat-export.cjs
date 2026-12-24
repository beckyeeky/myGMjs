const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.resolve(__dirname, '..');
const geminiSrc = fs.readFileSync(path.join(root, 'AI-Chat-Export', 'gemini-chat-copier.user.js'), 'utf8');
const grokSrc = fs.readFileSync(path.join(root, 'AI-Chat-Export', 'grok-chat-copier.user.js'), 'utf8');

const tick = (ms = 30) => new Promise(resolve => setTimeout(resolve, ms));

async function waitFor(predicate, timeoutMs = 1500) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const val = predicate();
    if (val) return val;
    await tick(20);
  }
  return predicate();
}

function installStrictTrustedTypes(w) {
  const throwTT = (sink) => {
    throw new w.TypeError(`This document requires 'TrustedHTML' assignment (${sink}).`);
  };
  const saved = [];

  for (const Proto of [w.Element.prototype, w.HTMLElement.prototype]) {
    const innerDesc = Object.getOwnPropertyDescriptor(Proto, 'innerHTML');
    if (innerDesc && innerDesc.get) {
      saved.push([Proto, 'innerHTML', innerDesc]);
      Object.defineProperty(Proto, 'innerHTML', {
        configurable: true,
        enumerable: innerDesc.enumerable,
        get: innerDesc.get,
        set() { throwTT('innerHTML'); },
      });
    }
    const outerDesc = Object.getOwnPropertyDescriptor(Proto, 'outerHTML');
    if (outerDesc && outerDesc.get) {
      saved.push([Proto, 'outerHTML', outerDesc]);
      Object.defineProperty(Proto, 'outerHTML', {
        configurable: true,
        enumerable: outerDesc.enumerable,
        get: outerDesc.get,
        set() { throwTT('outerHTML'); },
      });
    }
  }

  w.Element.prototype.insertAdjacentHTML = function () { throwTT('insertAdjacentHTML'); };
  w.Document.prototype.write = function () { throwTT('document.write'); };
  w.Document.prototype.writeln = function () { throwTT('document.writeln'); };
  if (w.DOMParser) {
    w.DOMParser.prototype.parseFromString = function () { throwTT('DOMParser.parseFromString'); };
  }

  return () => {
    for (const [Proto, prop, desc] of saved) {
      Object.defineProperty(Proto, prop, desc);
    }
  };
}

async function createFixture({ url, html, scriptSrc, title }) {
  const dom = new JSDOM(html, { url, runScripts: 'outside-only' });
  const w = dom.window;
  if (title) w.document.title = title;

  // Keep jsdom fast while preserving timer IDs and cleanup.
  const nativeSetTimeout = w.setTimeout.bind(w);
  const nativeSetInterval = w.setInterval.bind(w);
  const intervals = new Set();
  w.setTimeout = (fn, ms, ...args) => nativeSetTimeout(fn, Math.min(Number(ms) || 0, 10), ...args);
  w.setInterval = (fn, ms, ...args) => {
    const id = nativeSetInterval(fn, Math.min(Number(ms) || 0, 40), ...args);
    intervals.add(id);
    return id;
  };

  const store = new Map();
  let clipboardText = '';
  const downloads = [];
  const logs = [];
  const errors = [];

  w.console.log = (...args) => logs.push(args.join(' '));
  w.console.warn = (...args) => logs.push(args.join(' '));
  w.console.error = (...args) => errors.push(args.join(' '));

  const blobMap = new Map();
  let blobSeq = 0;
  const NativeBlob = w.Blob;
  w.Blob = class MockBlob extends NativeBlob {
    constructor(parts, opts) {
      super(parts, opts);
      this._mockText = Array.isArray(parts) ? parts.map(p => String(p)).join('') : '';
    }
  };
  w.URL.createObjectURL = (blob) => {
    const id = `blob:mock-${++blobSeq}`;
    blobMap.set(id, blob);
    return id;
  };
  w.URL.revokeObjectURL = () => {};
  w.HTMLAnchorElement.prototype.click = function () {
    const blob = blobMap.get(this.href);
    downloads.push({
      filename: this.download,
      href: this.href,
      blob,
      textPromise: Promise.resolve(blob?._mockText || ''),
    });
  };

  w.GM_getValue = (k) => store.has(k) ? store.get(k) : undefined;
  w.GM_setValue = (k, v) => { store.set(k, v); };
  w.GM_setClipboard = (text) => { clipboardText = text; };

  w.TurndownService = class {
    use() { return this; }
    addRule() { return this; }
    turndown(node) {
      assert.equal(typeof node, 'object');
      assert.ok(node && node.nodeType, 'TurndownService.turndown must receive a DOM node');
      return (node.textContent || '').trim();
    }
  };
  w.TurndownPluginGfm = {};
  w.html2canvas = async () => ({ toDataURL: () => 'data:image/png;base64,AA==' });

  w.scrollTo = () => {};
  // jsdom has no layout-backed innerText.
  Object.defineProperty(w.HTMLElement.prototype, 'innerText', {
    configurable: true,
    get() { return this.textContent; },
  });

  const restoreTT = installStrictTrustedTypes(w);
  w.eval(scriptSrc);
  await tick(40);

  return {
    dom,
    w,
    store,
    logs,
    errors,
    downloads,
    getClipboard: () => clipboardText,
    clearClipboard: () => { clipboardText = ''; },
    cleanup() {
      for (const id of intervals) w.clearInterval(id);
      restoreTT();
      w.close();
    },
  };
}

test('Gemini Chat Copier mounts toolbar and works under strict Trusted Types', async () => {
  const f = await createFixture({
    url: 'https://gemini.google.com/app/045744179f1958b2',
    title: 'Test Chat - Google Gemini',
    scriptSrc: geminiSrc,
    html: `<!doctype html><html><head></head><body>
      <main>
        <div class="conversation-container">
          <user-query>
            <div class="query-text">Line 1<br>Line 2<span class="visually-hidden">ignored</span></div>
          </user-query>
          <model-response>
            <message-content>
              <div class="markdown markdown-main-panel">
                <p>Hello from Gemini</p>
                <div class="action-bar"><button>Copy</button></div>
              </div>
            </message-content>
          </model-response>
        </div>
      </main>
    </body></html>`,
  });

  try {
    const doc = f.w.document;
    assert.equal(f.errors.length, 0);
    assert.ok(doc.getElementById('gcc-styles'), 'stylesheet #gcc-styles should be injected');

    const bar = doc.querySelector('.gcc-bar');
    assert.ok(bar, '.gcc-bar toolbar should be mounted');
    assert.equal(bar.querySelectorAll('.gcc-bar-panel button').length, 7);
    assert.equal(bar.querySelectorAll('button').length, 8);
    assert.equal(bar.querySelectorAll('button svg').length, 8, 'all 8 buttons should have SVG icons');
    assert.ok(f.logs.some(l => l.includes('Ready ✓')), 'Ready log should be emitted');

    // Copy action extracts multiline <br> user prompt + model response and restores button content
    const copyBtn = bar.querySelector('.gcc-btn-primary');
    copyBtn.click();
    const copied = await waitFor(() => f.getClipboard());
    assert.match(copied, /Line 1\nLine 2/);
    assert.doesNotMatch(copied, /ignored/);
    assert.match(copied, /Hello from Gemini/);
    assert.ok(copyBtn.querySelector('svg'), 'Copy button icon should be restored after click');
    assert.equal(copyBtn.querySelector('span')?.textContent, 'Copy');
    assert.equal(copyBtn.disabled, false);

    // Preview modal opens and closes cleanly without innerHTML
    const previewBtn = bar.querySelector('button[title="预览导出内容"]');
    previewBtn.click();
    const previewModal = await waitFor(() => doc.querySelector('.gcc-overlay .gcc-preview'));
    assert.ok(previewModal, 'Preview modal should render');
    assert.match(previewModal.textContent, /Hello from Gemini/);
    doc.querySelector('.gcc-modal-close').click();
    assert.equal(doc.querySelector('.gcc-overlay'), null);

    // Settings modal variable insertion, save, and reset
    const settingsBtn = bar.querySelector('button[title="设置"]');
    settingsBtn.click();
    const filenameInput = doc.querySelector('#gcc-filename');
    assert.ok(filenameInput);
    doc.querySelector('.gcc-var[data-insert="title"]').click();
    assert.equal(filenameInput.value, '{date}_{title}{title}');
    doc.querySelector('input[name="gcc-fmt"][value="json"]').checked = true;
    doc.querySelector('#gcc-save').click();
    assert.equal(doc.querySelector('.gcc-overlay'), null);
    assert.equal(doc.querySelector('.gcc-select').value, 'json');

    settingsBtn.click();
    doc.querySelector('#gcc-reset').click();
    assert.equal(doc.querySelector('.gcc-select').value, 'md');

    // SPA route change / keep-alive restores toolbar if removed
    bar.remove();
    assert.equal(doc.querySelector('.gcc-bar'), null);
    const restoredBar = await waitFor(() => doc.querySelector('.gcc-bar'));
    assert.ok(restoredBar, 'keep-alive should restore detached toolbar');
  } finally {
    f.cleanup();
  }
});

test('Grok Chat Copier mounts toolbar and works under strict Trusted Types', async () => {
  const f = await createFixture({
    url: 'https://grok.com/c/12345',
    title: 'Grok Test - Grok',
    scriptSrc: grokSrc,
    html: `<!doctype html><html><head></head><body>
      <main>
        <div id="response-1" class="message-row items-end" data-message-author-role="user">
          <div class="message-bubble">User prompt<br>Second line</div>
        </div>
        <div id="response-2" class="message-row items-start" data-message-author-role="assistant">
          <div class="response-content-markdown"><p>Grok answer</p></div>
        </div>
      </main>
    </body></html>`,
  });

  try {
    const doc = f.w.document;
    assert.equal(f.errors.length, 0);
    assert.ok(doc.getElementById('gxc-styles'), 'stylesheet #gxc-styles should be injected');

    const bar = doc.querySelector('.gxc-bar');
    assert.ok(bar, '.gxc-bar toolbar should be mounted');
    assert.equal(bar.querySelectorAll('.gxc-bar-panel button').length, 7);
    assert.equal(bar.querySelectorAll('button').length, 8);
    assert.equal(bar.querySelectorAll('button svg').length, 8);
    assert.ok(f.logs.some(l => l.includes('Ready ✓')));

    const copyBtn = bar.querySelector('.gxc-btn-primary');
    copyBtn.click();
    const copied = await waitFor(() => f.getClipboard());
    assert.match(copied, /User prompt\nSecond line/);
    assert.match(copied, /Grok answer/);
    assert.ok(copyBtn.querySelector('svg'));
    assert.equal(copyBtn.querySelector('span')?.textContent, 'Copy');
    assert.equal(copyBtn.disabled, false);

    // Settings & Preview modals work without TrustedHTML violations
    bar.querySelector('button[title="预览导出内容"]').click();
    const previewBox = await waitFor(() => doc.querySelector('.gxc-overlay .gxc-preview'));
    assert.ok(previewBox);
    doc.querySelector('.gxc-modal-close').click();
    assert.equal(doc.querySelector('.gxc-overlay'), null);

    bar.querySelector('button[title="设置"]').click();
    assert.ok(doc.querySelector('#gxc-filename'));
    doc.querySelector('#gxc-save').click();
    assert.equal(doc.querySelector('.gxc-overlay'), null);
  } finally {
    f.cleanup();
  }
});

test('Gemini Chat Copier adapts to page dark/light theme and manual overrides', async () => {
  const f = await createFixture({
    url: 'https://gemini.google.com/app/theme-test',
    title: 'Theme Test - Google Gemini',
    scriptSrc: geminiSrc,
    html: `<!doctype html><html><head></head><body class="dark-theme">
      <main>
        <div class="conversation-container">
          <user-query><div class="query-text">Hello</div></user-query>
          <model-response><message-content><div class="markdown markdown-main-panel"><p>World</p></div></message-content></model-response>
        </div>
      </main>
    </body></html>`,
  });

  try {
    const doc = f.w.document;
    const styleText = doc.getElementById('gcc-styles').textContent;
    assert.match(styleText, /\[data-theme="dark"\]/);
    assert.match(styleText, /\[data-theme="light"\]/);

    const bar = doc.querySelector('.gcc-bar');
    assert.equal(bar.dataset.theme, 'dark');

    // Open settings and watch live page class toggle update both bar and overlay
    bar.querySelector('button[title="设置"]').click();
    const overlay = doc.querySelector('.gcc-overlay');
    assert.equal(overlay.dataset.theme, 'dark');

    doc.body.className = 'light-theme';
    await waitFor(() => bar.dataset.theme === 'light');
    assert.equal(bar.dataset.theme, 'light');
    assert.equal(overlay.dataset.theme, 'light');

    // Manual override to dark sticks even when page is light
    doc.querySelector('input[name="gcc-theme"][value="dark"]').checked = true;
    doc.querySelector('#gcc-save').click();
    assert.equal(bar.dataset.theme, 'dark');

    // Reset restores auto (following light-theme page)
    bar.querySelector('button[title="设置"]').click();
    doc.querySelector('#gcc-reset').click();
    assert.equal(bar.dataset.theme, 'light');

    // Fallback to computed dark backgroundColor when no class/attribute is present
    doc.body.className = '';
    doc.body.style.backgroundColor = 'rgb(19, 19, 20)';
    await waitFor(() => bar.dataset.theme === 'dark');
    assert.equal(bar.dataset.theme, 'dark');
  } finally {
    f.cleanup();
  }
});

test('Grok Chat Copier adapts to page light/dark theme and manual overrides', async () => {
  const f = await createFixture({
    url: 'https://grok.com/c/theme-test',
    title: 'Grok Theme Test',
    scriptSrc: grokSrc,
    html: `<!doctype html><html class="light"><head></head><body style="background-color: rgb(255, 255, 255);">
      <main>
        <div id="response-1" class="message-row items-end" data-message-author-role="user">
          <div class="message-bubble">Hi</div>
        </div>
        <div id="response-2" class="message-row items-start" data-message-author-role="assistant">
          <div class="response-content-markdown"><p>Hello</p></div>
        </div>
      </main>
    </body></html>`,
  });

  try {
    const doc = f.w.document;
    const styleText = doc.getElementById('gxc-styles').textContent;
    assert.match(styleText, /\[data-theme="dark"\]/);
    assert.match(styleText, /\[data-theme="light"\]/);

    const bar = doc.querySelector('.gxc-bar');
    assert.equal(bar.dataset.theme, 'light');

    // Live switch to dark via html class
    doc.documentElement.className = 'dark';
    await waitFor(() => bar.dataset.theme === 'dark');
    assert.equal(bar.dataset.theme, 'dark');

    // Manual override to light
    bar.querySelector('button[title="设置"]').click();
    assert.equal(doc.querySelector('.gxc-overlay').dataset.theme, 'dark');
    doc.querySelector('input[name="gxc-theme"][value="light"]').checked = true;
    doc.querySelector('#gxc-save').click();
    assert.equal(bar.dataset.theme, 'light');

    // Reset restores auto (following dark html class)
    bar.querySelector('button[title="设置"]').click();
    doc.querySelector('#gxc-reset').click();
    assert.equal(bar.dataset.theme, 'dark');
  } finally {
    f.cleanup();
  }
});

test('Gemini and Grok toolbars support auto-hide and manual collapse dual modes', async () => {
  const configs = [
    {
      name: 'Gemini',
      url: 'https://gemini.google.com/app/dual-mode',
      scriptSrc: geminiSrc,
      prefix: 'gcc',
      html: `<!doctype html><html><head></head><body><main><div class="conversation-container">
        <user-query><div class="query-text">Q</div></user-query>
        <model-response><message-content><div class="markdown markdown-main-panel"><p>A</p></div></message-content></model-response>
      </div></main></body></html>`,
    },
    {
      name: 'Grok',
      url: 'https://grok.com/c/dual-mode',
      scriptSrc: grokSrc,
      prefix: 'gxc',
      html: `<!doctype html><html><head></head><body><main>
        <div id="response-1" class="message-row items-end" data-message-author-role="user"><div class="message-bubble">Q</div></div>
        <div id="response-2" class="message-row items-start" data-message-author-role="assistant"><div class="response-content-markdown"><p>A</p></div></div>
      </main></body></html>`,
    },
  ];

  for (const cfg of configs) {
    const f = await createFixture({ url: cfg.url, scriptSrc: cfg.scriptSrc, html: cfg.html });
    try {
      const doc = f.w.document;
      const p = cfg.prefix;
      const bar = doc.querySelector(`.${p}-bar`);
      const handle = doc.querySelector(`.${p}-handle`);
      const toggle = doc.querySelector(`.${p}-btn-collapse`);

      assert.ok(bar && handle && toggle, `${cfg.name} toolbar handle and toggle must exist`);
      assert.equal(bar.dataset.mode, 'auto-hide');
      assert.equal(bar.dataset.expanded, 'false');

      // Hovering handle expands toolbar; leaving bar collapses it back
      handle.dispatchEvent(new f.w.MouseEvent('mouseenter', { bubbles: false }));
      assert.equal(bar.dataset.expanded, 'true');

      bar.dispatchEvent(new f.w.MouseEvent('mouseleave', { bubbles: false }));
      await waitFor(() => bar.dataset.expanded === 'false');
      assert.equal(bar.dataset.expanded, 'false');

      // Pinning in auto-hide switches to collapsible expanded mode
      handle.dispatchEvent(new f.w.MouseEvent('mouseenter', { bubbles: false }));
      assert.equal(bar.dataset.expanded, 'true');
      toggle.click();
      assert.equal(bar.dataset.mode, 'collapsible');
      assert.equal(bar.dataset.expanded, 'true');
      assert.equal(JSON.parse(f.store.get(`${p}_toolbarMode`)), 'collapsible');

      // Clicking collapse folds toolbar and persists toolbarCollapsed
      toggle.click();
      assert.equal(bar.dataset.expanded, 'false');
      assert.equal(JSON.parse(f.store.get(`${p}_toolbarCollapsed`)), true);

      // Clicking handle re-expands in collapsible mode
      handle.click();
      assert.equal(bar.dataset.expanded, 'true');
      assert.equal(JSON.parse(f.store.get(`${p}_toolbarCollapsed`)), false);

      // Settings modal switches to always-expanded and Reset restores auto-hide
      doc.querySelector(`.${p}-bar button[title="设置"]`).click();
      const alwaysRadio = doc.querySelector(`input[name="${p}-toolbar-mode"][value="always"]`);
      assert.ok(alwaysRadio);
      alwaysRadio.checked = true;
      doc.querySelector(`#${p}-save`).click();
      assert.equal(bar.dataset.mode, 'always');
      assert.equal(bar.dataset.expanded, 'true');

      doc.querySelector(`.${p}-bar button[title="设置"]`).click();
      doc.querySelector(`#${p}-reset`).click();
      assert.equal(bar.dataset.mode, 'auto-hide');
      assert.equal(bar.dataset.expanded, 'false');
      assert.equal(f.errors.length, 0);
    } finally {
      f.cleanup();
    }
  }
});

test('Gemini Chat Copier is disabled on /agent subpages (direct load and SPA navigation)', async () => {
  assert.match(geminiSrc, /\/\/\s*@exclude\s+https:\/\/gemini\.google\.com\/agent\b/);
  assert.match(geminiSrc, /\/\/\s*@exclude\s+https:\/\/gemini\.google\.com\/agent\/\*/);
  assert.match(geminiSrc, /\/\/\s*@exclude\s+https:\/\/gemini\.google\.com\/u\/\*\/agent\b/);
  assert.match(geminiSrc, /\/\/\s*@exclude\s+https:\/\/gemini\.google\.com\/u\/\*\/agent\/\*/);

  for (const agentUrl of [
    'https://gemini.google.com/agent',
    'https://gemini.google.com/u/0/agent/task-123',
  ]) {
    const f = await createFixture({
      url: agentUrl,
      title: 'Gemini Agent',
      scriptSrc: geminiSrc,
      html: `<!doctype html><html><head></head><body><main><div class="conversation-container">
        <user-query><div class="query-text">Should not copy</div></user-query>
        <model-response><message-content><div class="markdown markdown-main-panel"><p>Agent output</p></div></message-content></model-response>
      </div></main></body></html>`,
    });
    try {
      const doc = f.w.document;
      await tick(60);
      assert.equal(doc.querySelector('.gcc-bar'), null, `toolbar should not mount on ${agentUrl}`);
      assert.equal(doc.getElementById('gcc-styles'), null, `styles should not inject on ${agentUrl}`);

      doc.dispatchEvent(new f.w.KeyboardEvent('keydown', { key: 'C', ctrlKey: true, shiftKey: true, bubbles: true }));
      await tick(40);
      assert.equal(f.getClipboard(), '', `Ctrl+Shift+C should be disabled on ${agentUrl}`);
      assert.equal(f.errors.length, 0);
    } finally {
      f.cleanup();
    }
  }

  // SPA navigation from /app -> /agent unmounts toolbar and overlays, and /agent -> /app remounts
  const f = await createFixture({
    url: 'https://gemini.google.com/app/test-chat',
    title: 'Gemini Chat',
    scriptSrc: geminiSrc,
    html: `<!doctype html><html><head></head><body><main><div class="conversation-container">
      <user-query><div class="query-text">Hi</div></user-query>
      <model-response><message-content><div class="markdown markdown-main-panel"><p>Hello</p></div></message-content></model-response>
    </div></main></body></html>`,
  });

  try {
    const doc = f.w.document;
    assert.ok(doc.querySelector('.gcc-bar'), 'toolbar should mount on /app');

    // Open settings modal, then navigate to /agent
    doc.querySelector('.gcc-bar button[title="设置"]').click();
    assert.ok(doc.querySelector('.gcc-overlay'));

    f.w.history.pushState({}, '', '/agent');
    f.w.dispatchEvent(new f.w.PopStateEvent('popstate'));
    await waitFor(() => !doc.querySelector('.gcc-bar'));
    assert.equal(doc.querySelector('.gcc-bar'), null, 'toolbar must unmount on SPA navigation to /agent');
    assert.equal(doc.querySelector('.gcc-overlay'), null, 'overlay must close on SPA navigation to /agent');

    // Keep-alive tick must NOT remount on /agent
    await tick(60);
    assert.equal(doc.querySelector('.gcc-bar'), null);

    // Navigating back to /app remounts cleanly
    f.w.history.pushState({}, '', '/app/test-chat');
    f.w.dispatchEvent(new f.w.PopStateEvent('popstate'));
    const remounted = await waitFor(() => doc.querySelector('.gcc-bar'));
    assert.ok(remounted, 'toolbar should remount when navigating back to /app');
    assert.equal(f.errors.length, 0);
  } finally {
    f.cleanup();
  }
});

test('Gemini and Grok searchable outline modal supports filtering, bulk actions, jump, selective export across all formats, and auto-hide restore', async () => {
  const configs = [
    {
      name: 'Gemini',
      url: 'https://gemini.google.com/app/outline-test',
      title: 'SQLite WAL Notes - Google Gemini',
      scriptSrc: geminiSrc,
      prefix: 'gcc',
      html: `<!doctype html><html><head></head><body><main>
        <div class="conversation-container" id="turn-1">
          <user-query><div class="query-text">Compare SQLite WAL mode vs PostgreSQL</div></user-query>
          <model-response><message-content><div class="markdown markdown-main-panel"><p>SQLite WAL mode excels for local storage.</p></div></message-content></model-response>
        </div>
        <div class="conversation-container" id="turn-2">
          <user-query><div class="query-text">Show a benchmark script in Python</div></user-query>
          <model-response><message-content><div class="markdown markdown-main-panel"><p>Here is a Python benchmark snippet.</p></div></message-content></model-response>
        </div>
        <div class="conversation-container" id="turn-3">
          <user-query><div class="query-text">How to handle concurrent WAL writers?</div></user-query>
          <model-response><message-content><div class="markdown markdown-main-panel"><p>Configure busy_timeout for SQLite writers.</p></div></message-content></model-response>
        </div>
        <div class="conversation-container" id="turn-4">
          <user-query><div class="query-text">What backup strategy avoids locking?</div></user-query>
          <model-response><message-content><div class="markdown markdown-main-panel"><p>Use VACUUM INTO for safe backups.</p></div></message-content></model-response>
        </div>
      </main></body></html>`,
    },
    {
      name: 'Grok',
      url: 'https://grok.com/c/outline-test',
      title: 'SQLite WAL Notes - Grok',
      scriptSrc: grokSrc,
      prefix: 'gxc',
      html: `<!doctype html><html><head></head><body><main>
        <div id="response-1" class="message-row items-end" data-message-author-role="user"><div class="message-bubble">Compare SQLite WAL mode vs PostgreSQL</div></div>
        <div id="response-2" class="message-row items-start" data-message-author-role="assistant"><div class="response-content-markdown"><p>SQLite WAL mode excels for local storage.</p></div></div>
        <div id="response-3" class="message-row items-end" data-message-author-role="user"><div class="message-bubble">Show a benchmark script in Python</div></div>
        <div id="response-4" class="message-row items-start" data-message-author-role="assistant"><div class="response-content-markdown"><p>Here is a Python benchmark snippet.</p></div></div>
        <div id="response-5" class="message-row items-end" data-message-author-role="user"><div class="message-bubble">How to handle concurrent WAL writers?</div></div>
        <div id="response-6" class="message-row items-start" data-message-author-role="assistant"><div class="response-content-markdown"><p>Configure busy_timeout for SQLite writers.</p></div></div>
        <div id="response-7" class="message-row items-end" data-message-author-role="user"><div class="message-bubble">What backup strategy avoids locking?</div></div>
        <div id="response-8" class="message-row items-start" data-message-author-role="assistant"><div class="response-content-markdown"><p>Use VACUUM INTO for safe backups.</p></div></div>
      </main></body></html>`,
    },
  ];

  for (const cfg of configs) {
    const f = await createFixture({ url: cfg.url, title: cfg.title, scriptSrc: cfg.scriptSrc, html: cfg.html });
    try {
      const doc = f.w.document;
      const p = cfg.prefix;
      const bar = doc.querySelector(`.${p}-bar`);
      const outlineBtn = bar.querySelector(`.${p}-btn-outline`);
      const formatSelect = bar.querySelector(`.${p}-select`);
      assert.ok(outlineBtn, `${cfg.name} outline button should exist`);

      // Track scrollIntoView calls on host DOM nodes without mutating them
      const scrolled = [];
      const hostNodes = cfg.name === 'Gemini'
        ? Array.from(doc.querySelectorAll('user-query'))
        : [doc.getElementById('response-1'), doc.getElementById('response-3'), doc.getElementById('response-5'), doc.getElementById('response-7')];
      hostNodes.forEach((node, idx) => {
        node.scrollIntoView = (opts) => scrolled.push({ idx, opts });
      });

      // Open outline modal
      outlineBtn.click();
      const overlay = await waitFor(() => doc.querySelector(`.${p}-outline-overlay`));
      assert.ok(overlay, `${cfg.name} outline modal should open`);
      assert.ok(outlineBtn.classList.contains('is-active'), 'outline button should show active state');
      assert.equal(bar.dataset.expanded, 'true', 'toolbar stays expanded while modal is open');

      const rows = Array.from(overlay.querySelectorAll(`.${p}-outline-row`));
      assert.equal(rows.length, 4, 'should list all 4 turns');
      assert.equal(overlay.querySelector(`#${p}-outline-count`).textContent, '4 / 4 selected');

      // Jump action scrolls host node without toggling checkbox
      const jump2 = rows[1].querySelector(`.${p}-outline-jump`);
      jump2.click();
      assert.equal(scrolled.length, 1);
      assert.equal(scrolled[0].idx, 1);
      assert.equal(rows[1].querySelector('input[type="checkbox"]').checked, true, 'Jump must not toggle checkbox');

      // Filter by keyword "wal" (case-insensitive) -> matches turns 1 and 3
      const searchInput = overlay.querySelector(`#${p}-outline-search`);
      searchInput.value = 'WAL';
      searchInput.dispatchEvent(new f.w.Event('input', { bubbles: true }));
      assert.equal(rows[0].style.display, 'flex');
      assert.equal(rows[1].style.display, 'none');
      assert.equal(rows[2].style.display, 'flex');
      assert.equal(rows[3].style.display, 'none');

      // Clear only clears currently visible rows (1 and 3); hidden rows (2 and 4) keep checked state!
      overlay.querySelector(`#${p}-outline-clear`).click();
      assert.equal(overlay.querySelector(`#${p}-outline-count`).textContent, '2 / 4 selected');
      assert.equal(rows[0].querySelector('input').checked, false);
      assert.equal(rows[1].querySelector('input').checked, true);
      assert.equal(rows[2].querySelector('input').checked, false);
      assert.equal(rows[3].querySelector('input').checked, true);

      // Invert on visible rows -> checks 1 and 3 again (now 4 / 4)
      overlay.querySelector(`#${p}-outline-invert`).click();
      assert.equal(overlay.querySelector(`#${p}-outline-count`).textContent, '4 / 4 selected');

      // Clear search to view all rows, then clear all -> blocks export buttons
      searchInput.value = '';
      searchInput.dispatchEvent(new f.w.Event('input', { bubbles: true }));
      overlay.querySelector(`#${p}-outline-clear`).click();
      assert.match(overlay.querySelector(`#${p}-outline-count`).textContent, /^0 \/ 4 selected/);
      assert.equal(overlay.querySelector(`#${p}-outline-copy`).disabled, true);
      assert.equal(overlay.querySelector(`#${p}-outline-save`).disabled, true);
      assert.equal(overlay.querySelector(`#${p}-outline-preview`).disabled, true);

      // Select turns 1 and 4 (indices 0 and 3)
      const cb0 = rows[0].querySelector('input');
      const cb3 = rows[3].querySelector('input');
      cb0.checked = true;
      cb0.dispatchEvent(new f.w.Event('change', { bubbles: true }));
      cb3.checked = true;
      cb3.dispatchEvent(new f.w.Event('change', { bubbles: true }));
      assert.equal(overlay.querySelector(`#${p}-outline-count`).textContent, '2 / 4 selected');
      assert.equal(overlay.querySelector(`#${p}-outline-copy`).textContent, 'Copy Selected (2)');
      assert.equal(overlay.querySelector(`#${p}-outline-copy`).disabled, false);

      // Copy Selected in Markdown
      f.clearClipboard();
      overlay.querySelector(`#${p}-outline-copy`).click();
      const copiedMd = await waitFor(() => f.getClipboard());
      assert.match(copiedMd, /messages: 2/);
      assert.match(copiedMd, /2 组对话/);
      assert.match(copiedMd, /Compare SQLite WAL mode vs PostgreSQL/);
      assert.match(copiedMd, /VACUUM INTO/);
      assert.doesNotMatch(copiedMd, /benchmark script in Python/);
      assert.doesNotMatch(copiedMd, /busy_timeout/);
      assert.equal(doc.querySelector(`.${p}-outline-overlay`), null, 'modal should close after copy');
      assert.equal(outlineBtn.classList.contains('is-active'), false);

      // Test JSON, HTML, and Text selective exports via Save Selected
      for (const fmt of ['json', 'html', 'txt']) {
        formatSelect.value = fmt;
        formatSelect.dispatchEvent(new f.w.Event('change', { bubbles: true }));
        outlineBtn.click();
        const ov = await waitFor(() => doc.querySelector(`.${p}-outline-overlay`));
        const r = Array.from(ov.querySelectorAll(`.${p}-outline-row`));
        ov.querySelector(`#${p}-outline-clear`).click();
        // Check turn 2 only (index 1)
        const cb1 = r[1].querySelector('input');
        cb1.checked = true;
        cb1.dispatchEvent(new f.w.Event('change', { bubbles: true }));
        assert.equal(ov.querySelector(`#${p}-outline-save`).textContent, `Save Selected (.${fmt})`);

        const prevDlLen = f.downloads.length;
        ov.querySelector(`#${p}-outline-save`).click();
        await waitFor(() => f.downloads.length > prevDlLen);
        const dl = f.downloads[f.downloads.length - 1];
        assert.ok(dl.filename.endsWith(`.${fmt}`), `expected .${fmt} filename, got ${dl.filename}`);
        const text = await dl.textPromise;
        assert.match(text, /benchmark script in Python/);
        assert.doesNotMatch(text, /VACUUM INTO/);
        if (fmt === 'json') {
          const parsed = JSON.parse(text);
          assert.equal(parsed.messageCount, 2);
          assert.equal(parsed.messages.length, 2);
        } else if (fmt === 'html') {
          assert.match(text, /1 组对话/);
        } else if (fmt === 'txt') {
          assert.match(text, /消息数: 1 组对话/);
        }
      }

      // Reset format back to md and test Preview Selected button
      formatSelect.value = 'md';
      formatSelect.dispatchEvent(new f.w.Event('change', { bubbles: true }));
      outlineBtn.click();
      let ov = await waitFor(() => doc.querySelector(`.${p}-outline-overlay`));
      ov.querySelector(`#${p}-outline-clear`).click();
      const firstCb = ov.querySelector(`.${p}-outline-checkbox`);
      firstCb.checked = true;
      firstCb.dispatchEvent(new f.w.Event('change', { bubbles: true }));
      ov.querySelector(`#${p}-outline-preview`).click();
      const pvBox = await waitFor(() => doc.querySelector(`.${p}-overlay .${p}-preview`));
      assert.ok(pvBox, 'Preview Selected should open preview modal');
      assert.match(pvBox.textContent, /messages: 1/);
      assert.match(pvBox.textContent, /Compare SQLite WAL mode vs PostgreSQL/);
      assert.doesNotMatch(pvBox.textContent, /VACUUM INTO/);
      doc.querySelector(`.${p}-modal-close`).click();

      // Test Escape key closes outline modal and restores auto-hide
      outlineBtn.click();
      ov = await waitFor(() => doc.querySelector(`.${p}-outline-overlay`));
      assert.ok(ov);
      doc.dispatchEvent(new f.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      assert.equal(doc.querySelector(`.${p}-outline-overlay`), null, 'Escape should close outline modal');
      await waitFor(() => bar.dataset.expanded === 'false');
      assert.equal(bar.dataset.expanded, 'false', 'auto-hide should restore after Escape');

      // Test backdrop click closes outline modal
      outlineBtn.click();
      ov = await waitFor(() => doc.querySelector(`.${p}-outline-overlay`));
      ov.dispatchEvent(new f.w.MouseEvent('click', { bubbles: true }));
      assert.equal(doc.querySelector(`.${p}-outline-overlay`), null, 'backdrop click should close outline modal');

      // Top-bar Copy still exports full conversation (all 4 turns)
      f.clearClipboard();
      bar.querySelector(`.${p}-btn-primary`).click();
      const fullCopy = await waitFor(() => f.getClipboard());
      assert.match(fullCopy, /messages: 4/);
      assert.match(fullCopy, /Compare SQLite WAL mode vs PostgreSQL/);
      assert.match(fullCopy, /VACUUM INTO/);

      assert.equal(f.errors.length, 0, `${cfg.name} should have zero console/Trusted Types errors`);
    } finally {
      f.cleanup();
    }
  }
});
