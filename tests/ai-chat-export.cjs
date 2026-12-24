const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.resolve(__dirname, '..');
const coreSrc = fs.readFileSync(path.join(root, 'dist', 'ai-chat-export-core.js'), 'utf8');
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

async function createFixture({ url, html, scriptSrc, title, gmSetClipboard, clipboardWriteText, evaluateTurndownRules = false, beforeEval, pretendToBeVisual = true }) {
  const dom = new JSDOM(html, { url, runScripts: 'outside-only', pretendToBeVisual });
  const w = dom.window;
  if (title) w.document.title = title;

  // Keep jsdom fast while preserving timer IDs and cleanup.
  const nativeSetTimeout = w.setTimeout.bind(w);
  const nativeSetInterval = w.setInterval.bind(w);
  const nativeClearInterval = w.clearInterval.bind(w);
  const intervals = new Set();
  const activeIntervals = new Set();
  w.setTimeout = (fn, ms, ...args) => nativeSetTimeout(fn, Math.min(Number(ms) || 0, 10), ...args);
  w.setInterval = (fn, ms, ...args) => {
    const id = nativeSetInterval(fn, Math.min(Number(ms) || 0, 40), ...args);
    intervals.add(id);
    activeIntervals.add(id);
    return id;
  };
  w.clearInterval = (id) => {
    activeIntervals.delete(id);
    return nativeClearInterval(id);
  };

  const store = new Map();
  let clipboardText = '';
  const logs = [];
  const errors = [];
  const downloads = [];
  const blobs = new Map();
  let blobSeq = 0;

  w.console.log = (...args) => logs.push(args.join(' '));
  w.console.warn = (...args) => logs.push(args.join(' '));
  w.console.error = (...args) => errors.push(args.join(' '));

  w.GM_getValue = (k) => store.has(k) ? store.get(k) : undefined;
  w.GM_setValue = (k, v) => { store.set(k, v); };
  if (gmSetClipboard === undefined) {
    w.GM_setClipboard = (text) => { clipboardText = text; };
  } else if (typeof gmSetClipboard === 'function') {
    w.GM_setClipboard = gmSetClipboard;
  }
  if (clipboardWriteText !== undefined) {
    Object.defineProperty(w.navigator, 'clipboard', {
      configurable: true,
      value: { writeText: clipboardWriteText },
    });
  }

  const NativeBlob = w.Blob;
  w.Blob = class MockBlob extends NativeBlob {
    constructor(parts = [], opts) {
      super(parts, opts);
      this._text = Array.isArray(parts) ? parts.map(p => String(p)).join('') : '';
    }
  };
  w.URL.createObjectURL = (blob) => {
    const id = `blob:mock-${++blobSeq}`;
    blobs.set(id, blob);
    return id;
  };
  w.URL.revokeObjectURL = () => {};
  w.HTMLAnchorElement.prototype.click = function () {
    const blob = blobs.get(this.href) || null;
    const text = blob ? blob._text : '';
    downloads.push({
      filename: this.download,
      href: this.href,
      blob,
      text,
      type: blob ? blob.type : '',
      textPromise: Promise.resolve(text),
    });
  };

  const turndownRules = [];
  w.TurndownService = class {
    use() { return this; }
    addRule(name, rule) { turndownRules.push({ name, rule }); return this; }
    turndown(node) {
      assert.equal(typeof node, 'object');
      assert.ok(node && node.nodeType, 'TurndownService.turndown must receive a DOM node');
      if (!evaluateTurndownRules) return (node.textContent || '').trim();
      const render = (n) => {
        if (n.nodeType === 3) return n.nodeValue || '';
        if (n.nodeType !== 1) return '';
        for (const { rule } of turndownRules) {
          const matched = typeof rule.filter === 'function'
            ? rule.filter(n)
            : (typeof rule.filter === 'string' && n.tagName.toLowerCase() === rule.filter.toLowerCase());
          if (matched) return rule.replacement(n.textContent || '', n);
        }
        return Array.from(n.childNodes).map(render).join('');
      };
      return render(node).trim();
    }
  };
  w.TurndownPluginGfm = {};
  w.html2canvas = async () => ({ width: 800, height: 600, toDataURL: () => 'data:image/png;base64,AA==' });

  w.scrollTo = () => {};
  // jsdom has no layout-backed innerText.
  Object.defineProperty(w.HTMLElement.prototype, 'innerText', {
    configurable: true,
    get() { return this.textContent; },
  });

  const restoreTT = installStrictTrustedTypes(w);
  if (beforeEval) beforeEval(w);
  w.eval(coreSrc);
  w.eval(scriptSrc);
  await tick(40);

  return {
    dom,
    w,
    store,
    logs,
    errors,
    activeIntervals,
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

// =========================================================================
//  Segmented PNG Capture Tests (Gemini & Grok)
// =========================================================================
function setBoxMetrics(el, { top = 0, width = 1000, height = 100, scrollHeight = height, clientHeight = height, scrollWidth = width, clientWidth = width }) {
  el.getBoundingClientRect = () => ({
    top,
    bottom: top + height,
    left: 0,
    right: width,
    width,
    height,
    x: 0,
    y: top,
  });
  Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => scrollHeight });
  Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => clientHeight });
  Object.defineProperty(el, 'scrollWidth', { configurable: true, get: () => scrollWidth });
  Object.defineProperty(el, 'clientWidth', { configurable: true, get: () => clientWidth });
}

function captureDownloads(w) {
  const downloads = [];
  const origClick = w.HTMLAnchorElement.prototype.click;
  w.HTMLAnchorElement.prototype.click = function () {
    downloads.push({ download: this.download, href: this.href });
  };
  return {
    downloads,
    restore() { w.HTMLAnchorElement.prototype.click = origClick; },
  };
}

const SCREENSHOT_PLATFORMS = [
  {
    name: 'Gemini',
    prefix: 'gcc',
    url: 'https://gemini.google.com/app/ss-test',
    title: 'Long Chat - Google Gemini',
    scriptSrc: geminiSrc,
    buildHtml(turnSpecs, extraBody = '') {
      const turnsHtml = turnSpecs.map((t, i) => `
        <div class="conversation-container" data-turn="${i}">
          <user-query><div class="query-text">User ${i}</div></user-query>
          <model-response><message-content><div class="markdown markdown-main-panel">
            <p>Model ${i}</p>${t.extraHtml || ''}
          </div></message-content></model-response>
        </div>`).join('');
      return `<!doctype html><html><head></head><body>
        <main><chat-window><infinite-scroller style="overflow:auto; max-height:600px;">
          ${turnsHtml}
        </infinite-scroller></chat-window></main>${extraBody}
      </body></html>`;
    },
    getTarget: (doc) => doc.querySelector('chat-window'),
    getScroller: (doc) => doc.querySelector('infinite-scroller'),
    getTurnNodes: (doc) => Array.from(doc.querySelectorAll('.conversation-container')),
  },
  {
    name: 'Grok',
    prefix: 'gxc',
    url: 'https://grok.com/c/ss-test',
    title: 'Long Chat - Grok',
    scriptSrc: grokSrc,
    buildHtml(turnSpecs, extraBody = '') {
      const turnsHtml = turnSpecs.map((t, i) => `
        <div id="response-${i * 2 + 1}" class="message-row items-end" data-message-author-role="user" data-turn-u="${i}">
          <div class="message-bubble">User ${i}</div>
        </div>
        <div id="response-${i * 2 + 2}" class="message-row items-start" data-message-author-role="assistant" data-turn-m="${i}">
          <div class="response-content-markdown"><p>Grok ${i}</p>${t.extraHtml || ''}</div>
        </div>`).join('');
      return `<!doctype html><html><head></head><body>
        <main style="overflow:auto; max-height:600px;">
          ${turnsHtml}
        </main>${extraBody}
      </body></html>`;
    },
    getTarget: (doc) => doc.querySelector('main'),
    getScroller: (doc) => doc.querySelector('main'),
    getTurnNodes: (doc) => {
      const out = [];
      for (let i = 0; ; i++) {
        const u = doc.querySelector(`[data-turn-u="${i}"]`);
        const m = doc.querySelector(`[data-turn-m="${i}"]`);
        if (!u && !m) break;
        out.push({ u, m });
      }
      return out;
    },
  },
];

function applyTurnBoxes(platform, doc, turnSpecs) {
  const nodes = platform.getTurnNodes(doc);
  turnSpecs.forEach((spec, i) => {
    const n = nodes[i];
    if (platform.name === 'Gemini') {
      setBoxMetrics(n, { top: spec.top, width: 1000, height: spec.bottom - spec.top });
    } else {
      const mid = spec.top + Math.floor((spec.bottom - spec.top) * 0.3);
      setBoxMetrics(n.u, { top: spec.top, width: 1000, height: mid - spec.top });
      setBoxMetrics(n.m, { top: mid, width: 1000, height: spec.bottom - mid });
    }
  });
}

function isProgressHidden(doc, prefix) {
  const el = doc.querySelector(`.${prefix}-progress`);
  return !el || el.style.display === 'none';
}

test('Gemini and Grok short chats download a single PNG and restore scroll container state', async () => {
  for (const p of SCREENSHOT_PLATFORMS) {
    const turnSpecs = [
      { top: 0, bottom: 400 },
      { top: 420, bottom: 900 },
    ];
    const f = await createFixture({
      url: p.url,
      title: p.title,
      scriptSrc: p.scriptSrc,
      html: p.buildHtml(turnSpecs),
    });
    const dl = captureDownloads(f.w);
    try {
      const doc = f.w.document;
      const target = p.getTarget(doc);
      const scroller = p.getScroller(doc);

      Object.defineProperty(f.w, 'devicePixelRatio', { configurable: true, value: 2 });
      setBoxMetrics(target, { top: 0, width: 1000, height: 900, scrollHeight: 900, clientHeight: 500 });
      if (scroller !== target) {
        setBoxMetrics(scroller, { top: 0, width: 1000, height: 500, scrollHeight: 900, clientHeight: 500 });
      }
      applyTurnBoxes(p, doc, turnSpecs);

      scroller.style.overflow = 'auto';
      scroller.style.maxHeight = '500px';
      scroller.scrollTop = 250;

      let sawScrollTopZero = false;
      let currentScrollTop = 250;
      Object.defineProperty(scroller, 'scrollTop', {
        configurable: true,
        get: () => currentScrollTop,
        set: (v) => {
          currentScrollTop = v;
          if (v === 0) sawScrollTopZero = true;
        },
      });

      const calls = [];
      f.w.html2canvas = async (_el, opts) => {
        calls.push(opts);
        return { width: 2000, height: 1800, toDataURL: () => 'data:image/png;base64,iVBORw0KGgo=' };
      };

      const ssBtn = doc.querySelector(`.${p.prefix}-bar button[title="截图保存为 PNG"]`);
      assert.ok(ssBtn, `${p.name} screenshot button must exist`);
      ssBtn.click();

      await waitFor(() => dl.downloads.length === 1 && isProgressHidden(doc, p.prefix), 3000);
      assert.equal(sawScrollTopZero, true, `${p.name} autoScroll should scroll to top before capture`);
      assert.equal(calls.length, 1, `${p.name} short chat should call html2canvas once`);
      assert.equal(calls[0].y, undefined, `${p.name} single-part capture should capture full target`);
      assert.equal(dl.downloads.length, 1);
      assert.match(dl.downloads[0].download, /^\d{4}-\d{2}-\d{2}_Long_Chat\.png$/);
      assert.doesNotMatch(dl.downloads[0].download, /_part\d+\.png$/);

      // Scroll container styles and scrollTop restored
      assert.equal(scroller.style.overflow, 'auto');
      assert.equal(scroller.style.maxHeight, '500px');
      assert.equal(scroller.scrollTop, 250);
      assert.equal(isProgressHidden(doc, p.prefix), true);
      assert.equal(f.errors.length, 0);
    } finally {
      dl.restore();
      f.cleanup();
    }
  }
});

test('Gemini and Grok long chats split at turn boundaries and download sequential numbered PNGs', async () => {
  for (const p of SCREENSHOT_PLATFORMS) {
    // At width=1000 and dpr=2, maxPartCssHeight = 16000 / 2 = 8000.
    // Turns: [0..3500], [3600..7200], [7300..13000], [13100..19500]
    // Expected parts:
    //   Part 1: turns 0+1 -> y=0, height=7200
    //   Part 2: turn 2    -> y=7300, height=5700
    //   Part 3: turn 3    -> y=13100, height=6400
    const turnSpecs = [
      { top: 0, bottom: 3500 },
      { top: 3600, bottom: 7200 },
      { top: 7300, bottom: 13000 },
      { top: 13100, bottom: 19500 },
    ];
    const f = await createFixture({
      url: p.url,
      title: p.title,
      scriptSrc: p.scriptSrc,
      html: p.buildHtml(turnSpecs),
    });
    const dl = captureDownloads(f.w);
    try {
      const doc = f.w.document;
      const target = p.getTarget(doc);
      const scroller = p.getScroller(doc);

      Object.defineProperty(f.w, 'devicePixelRatio', { configurable: true, value: 2 });
      setBoxMetrics(target, { top: 0, width: 1000, height: 19500, scrollHeight: 19500, clientHeight: 600 });
      if (scroller !== target) {
        setBoxMetrics(scroller, { top: 0, width: 1000, height: 600, scrollHeight: 19500, clientHeight: 600 });
      }
      applyTurnBoxes(p, doc, turnSpecs);

      const calls = [];
      const progressSnapshots = [];
      f.w.html2canvas = async (_el, opts) => {
        calls.push({ x: opts.x, y: opts.y, width: opts.width, height: opts.height, scale: opts.scale });
        const prog = doc.querySelector(`.${p.prefix}-progress`);
        if (prog) progressSnapshots.push(prog.textContent);
        return {
          width: Math.round((opts.width || 1000) * opts.scale),
          height: Math.round((opts.height || 1000) * opts.scale),
          toDataURL: () => 'data:image/png;base64,iVBORw0KGgo=',
        };
      };

      doc.querySelector(`.${p.prefix}-bar button[title="截图保存为 PNG"]`).click();
      await waitFor(() => dl.downloads.length === 3 && isProgressHidden(doc, p.prefix), 4000);

      assert.equal(calls.length, 3, `${p.name} should split 4 tall turns into 3 parts`);
      assert.deepEqual(calls.map(c => [c.y, c.height]), [
        [0, 7200],
        [7300, 5700],
        [13100, 6400],
      ], `${p.name} parts must split cleanly at turn boundaries`);

      for (const c of calls) {
        assert.ok(c.height * c.scale <= 16000, `${p.name} output height must stay <= 16000px`);
      }

      assert.deepEqual(
        dl.downloads.map(d => d.download.replace(/^\d{4}-\d{2}-\d{2}_/, '')),
        ['Long_Chat_part1.png', 'Long_Chat_part2.png', 'Long_Chat_part3.png'],
        `${p.name} should download sequential numbered PNG files`
      );
      assert.ok(progressSnapshots.some(t => t.includes('(1/3)')));
      assert.ok(progressSnapshots.some(t => t.includes('(3/3)')));
      assert.equal(isProgressHidden(doc, p.prefix), true);
      assert.equal(f.errors.length, 0);
    } finally {
      dl.restore();
      f.cleanup();
    }
  }
});

test('Gemini and Grok slice a single oversized turn into bounded sub-parts', async () => {
  for (const p of SCREENSHOT_PLATFORMS) {
    // One turn of height 18500 at dpr=2 (maxPartCssHeight=8000) -> 3 slices: 8000, 8000, 2500
    const turnSpecs = [{ top: 0, bottom: 18500 }];
    const f = await createFixture({
      url: p.url,
      title: p.title,
      scriptSrc: p.scriptSrc,
      html: p.buildHtml(turnSpecs),
    });
    const dl = captureDownloads(f.w);
    try {
      const doc = f.w.document;
      const target = p.getTarget(doc);
      const scroller = p.getScroller(doc);

      Object.defineProperty(f.w, 'devicePixelRatio', { configurable: true, value: 2 });
      setBoxMetrics(target, { top: 0, width: 1000, height: 18500, scrollHeight: 18500, clientHeight: 600 });
      if (scroller !== target) {
        setBoxMetrics(scroller, { top: 0, width: 1000, height: 600, scrollHeight: 18500, clientHeight: 600 });
      }
      applyTurnBoxes(p, doc, turnSpecs);

      const slices = [];
      f.w.html2canvas = async (_el, opts) => {
        slices.push([opts.y, opts.height]);
        return { width: 2000, height: opts.height * 2, toDataURL: () => 'data:image/png;base64,iVBORw0KGgo=' };
      };

      doc.querySelector(`.${p.prefix}-bar button[title="截图保存为 PNG"]`).click();
      await waitFor(() => dl.downloads.length === 3 && isProgressHidden(doc, p.prefix), 4000);

      assert.deepEqual(slices, [
        [0, 8000],
        [8000, 8000],
        [16000, 2500],
      ], `${p.name} oversized turn must be sliced into bounded sub-parts`);
      assert.equal(f.errors.length, 0);
    } finally {
      dl.restore();
      f.cleanup();
    }
  }
});

test('Gemini and Grok restore scroll styles, scrollTop, progress banner, and busyCount when html2canvas throws', async () => {
  for (const p of SCREENSHOT_PLATFORMS) {
    const turnSpecs = [{ top: 0, bottom: 800 }];
    const f = await createFixture({
      url: p.url,
      title: p.title,
      scriptSrc: p.scriptSrc,
      html: p.buildHtml(turnSpecs),
    });
    const dl = captureDownloads(f.w);
    try {
      const doc = f.w.document;
      const target = p.getTarget(doc);
      const scroller = p.getScroller(doc);
      const bar = doc.querySelector(`.${p.prefix}-bar`);

      setBoxMetrics(target, { top: 0, width: 1000, height: 800, scrollHeight: 800, clientHeight: 400 });
      if (scroller !== target) {
        setBoxMetrics(scroller, { top: 0, width: 1000, height: 400, scrollHeight: 800, clientHeight: 400 });
      }
      applyTurnBoxes(p, doc, turnSpecs);

      scroller.style.overflow = 'scroll';
      scroller.style.maxHeight = '420px';
      scroller.scrollTop = 310;

      f.w.html2canvas = async () => {
        throw new Error('simulated canvas failure');
      };

      doc.querySelector(`.${p.prefix}-bar button[title="截图保存为 PNG"]`).click();
      const toast = await waitFor(() => doc.querySelector(`.${p.prefix}-toast.error`), 3000);

      assert.ok(toast, `${p.name} should show error toast on failure`);
      assert.match(toast.textContent, /simulated canvas failure/);
      assert.equal(dl.downloads.length, 0);
      assert.equal(scroller.style.overflow, 'scroll', `${p.name} must restore overflow in finally`);
      assert.equal(scroller.style.maxHeight, '420px', `${p.name} must restore maxHeight in finally`);
      assert.equal(scroller.scrollTop, 310, `${p.name} must restore scrollTop in finally`);
      assert.equal(isProgressHidden(doc, p.prefix), true, `${p.name} must hide progress banner in finally`);

      // Verify busyCount was reset (toolbar auto-hides back to expanded=false)
      await waitFor(() => bar.dataset.expanded === 'false', 1500);
      assert.equal(bar.dataset.expanded, 'false', `${p.name} busyCount must be reset so auto-hide works`);

      // Verify subsequent capture is not stuck and rejects 0x0 canvas cleanly
      f.w.html2canvas = async () => ({ width: 0, height: 0, toDataURL: () => 'data:,' });
      doc.querySelector(`.${p.prefix}-bar button[title="截图保存为 PNG"]`).click();
      const invalidToast = await waitFor(() => {
        const t = doc.querySelector(`.${p.prefix}-toast.error`);
        return t && t.textContent.includes('0×0') ? t : null;
      }, 3000);
      assert.ok(invalidToast, `${p.name} must reject 0x0 canvas with clear error toast`);
      assert.equal(dl.downloads.length, 0);
      assert.equal(f.errors.length, 0);
    } finally {
      dl.restore();
      f.cleanup();
    }
  }
});

test('Gemini and Grok replace CORS-blocked images with placeholders in onclone without mutating live DOM', async () => {
  for (const p of SCREENSHOT_PLATFORMS) {
    const sameOriginUrl = new URL('/assets/ok.png', p.url).href;
    const blockedUrl = 'https://blocked-cors.example.com/chart.png';
    const turnSpecs = [
      {
        top: 0,
        bottom: 600,
        extraHtml: `<img class="ok-img" src="${sameOriginUrl}" alt="Safe"><img class="cors-img" src="${blockedUrl}" alt="Blocked Chart" width="240" height="120">`,
      },
    ];
    const f = await createFixture({
      url: p.url,
      title: p.title,
      scriptSrc: p.scriptSrc,
      html: p.buildHtml(turnSpecs),
    });
    const dl = captureDownloads(f.w);
    try {
      const doc = f.w.document;
      const target = p.getTarget(doc);
      const scroller = p.getScroller(doc);

      setBoxMetrics(target, { top: 0, width: 1000, height: 600, scrollHeight: 600, clientHeight: 400 });
      if (scroller !== target) {
        setBoxMetrics(scroller, { top: 0, width: 1000, height: 400, scrollHeight: 600, clientHeight: 400 });
      }
      applyTurnBoxes(p, doc, turnSpecs);

      // Mark same-origin image as loaded
      const okImg = doc.querySelector('img.ok-img');
      Object.defineProperty(okImg, 'complete', { configurable: true, get: () => true });
      Object.defineProperty(okImg, 'naturalWidth', { configurable: true, get: () => 200 });

      // Simulate CORS error when probing blockedUrl
      f.w.Image = class MockImage {
        set src(val) {
          this._src = val;
          setTimeout(() => {
            if (val.includes('blocked-cors.example.com')) this.onerror?.();
            else this.onload?.();
          }, 0);
        }
      };

      let clonedBlockedImgsRemaining = -1;
      let clonedOkImgsRemaining = -1;
      let placeholderText = '';

      f.w.html2canvas = async (el, opts) => {
        const clonedDoc = doc.implementation.createHTMLDocument('clone');
        const clonedTarget = clonedDoc.importNode(el, true);
        clonedDoc.body.appendChild(clonedTarget);
        if (typeof opts.onclone === 'function') {
          opts.onclone(clonedDoc, clonedTarget);
        }
        clonedBlockedImgsRemaining = clonedTarget.querySelectorAll('img.cors-img').length;
        clonedOkImgsRemaining = clonedTarget.querySelectorAll('img.ok-img').length;
        const ph = clonedTarget.querySelector(`.${p.prefix}-img-placeholder`);
        placeholderText = ph ? ph.textContent : '';
        return { width: 1000, height: 600, toDataURL: () => 'data:image/png;base64,iVBORw0KGgo=' };
      };

      doc.querySelector(`.${p.prefix}-bar button[title="截图保存为 PNG"]`).click();
      await waitFor(() => dl.downloads.length === 1 && isProgressHidden(doc, p.prefix), 3000);

      assert.equal(clonedBlockedImgsRemaining, 0, `${p.name} blocked cross-origin img must be replaced in clone`);
      assert.equal(clonedOkImgsRemaining, 1, `${p.name} same-origin loaded img must be preserved in clone`);
      assert.match(placeholderText, /Blocked Chart/, `${p.name} placeholder should include alt text`);

      // Live page DOM must remain untouched (no placeholder or removed img)
      assert.equal(doc.querySelectorAll('img.cors-img').length, 1, `${p.name} live DOM img must not be mutated`);
      assert.equal(doc.querySelector(`.${p.prefix}-img-placeholder`), null, `${p.name} must not leave placeholder in live DOM`);
      assert.equal(dl.downloads.length, 1);
      assert.equal(f.errors.length, 0);
    } finally {
      dl.restore();
      f.cleanup();
    }
  }
});

test('Gemini Chat Copier extracts luminous aria-hidden query-text-line prompts and registers turndownPluginGfm.gfm', async () => {
  const f = await createFixture({
    url: 'https://gemini.google.com/app/luminous-prompt',
    title: 'Techno Religion - Google Gemini',
    scriptSrc: geminiSrc,
    html: `<!doctype html><html><head></head><body>
      <main>
        <div class="conversation-container message-actions-hover-boundary turn-content-visibility ng-star-inserted" id="c1a66593d2fe4113">
          <user-query>
            <span class="user-query-container">
              <user-query-content class="user-query-container enable-luminous-prompt-bubble">
                <div class="user-query-container">
                  <div class="query-content ng-star-inserted" id="user-query-content-0">
                    <div class="query-bubble-anchor ng-star-inserted">
                      <span class="user-query-bubble-with-background ng-star-inserted">
                        <span class="horizontal-container ng-star-inserted">
                          <div class="query-text gds-body-l" dir="ltr">
                            <h5 class="cdk-visually-hidden screen-reader-user-query-label">你说 你觉得ai有没有可能变成一种类似宗教体系的存在\n一种技术宗教</h5>
                            <p dir="auto" class="query-text-line ng-star-inserted" aria-hidden="true"><span class="ng-star-inserted">你觉得ai有没有可能变成一种类似宗教体系的存在</span></p>
                            <p dir="auto" class="query-text-line ng-star-inserted" aria-hidden="true"><span class="ng-star-inserted">一种技术宗教</span></p>
                          </div>
                        </span>
                      </span>
                    </div>
                  </div>
                </div>
              </user-query-content>
            </span>
          </user-query>
          <model-response>
            <response-container>
              <div class="response-content">
                <model-response-content>
                  <structured-content-container>
                    <div class="container">
                      <message-content>
                        <div class="markdown markdown-main-panel md-content" id="model-response-message-contentr_c1a66593d2fe4113">
                          <p>不仅有可能，而且在社会学结构上，AI 已经具备了演变为“技术宗教”的几乎全部前置条件。</p>
                        </div>
                      </message-content>
                    </div>
                  </structured-content-container>
                </model-response-content>
              </div>
            </response-container>
          </model-response>
        </div>
        <div class="conversation-container" id="fallback-aria-hidden">
          <user-query>
            <div class="query-text">
              <h5 class="cdk-visually-hidden screen-reader-user-query-label">你说 第一段 第二段</h5>
              <div aria-hidden="true"><p>第一段</p><p>第二段</p></div>
            </div>
          </user-query>
          <model-response>
            <message-content>
              <div class="markdown markdown-main-panel"><p>Fallback answer</p></div>
            </message-content>
          </model-response>
        </div>
      </main>
    </body></html>`,
  });

  try {
    const doc = f.w.document;
    const copyBtn = doc.querySelector('.gcc-btn-primary');
    copyBtn.click();
    const copied = await waitFor(() => f.getClipboard());

    assert.match(copied, /## 🧑 Q:\n\n你觉得ai有没有可能变成一种类似宗教体系的存在\n一种技术宗教/);
    assert.doesNotMatch(copied, /你说\s+你觉得/);
    assert.match(copied, /## 🤖 A:\n\n不仅有可能，而且在社会学结构上/);
    assert.match(copied, /## 🧑 Q:\n\n第一段\n第二段/);
    assert.match(copied, /## 🤖 A:\n\nFallback answer/);
    assert.equal(f.errors.length, 0);
  } finally {
    f.cleanup();
  }

  // Verify turndownPluginGfm.gfm is passed to td.use when available (and plain {} is ignored)
  const usedPlugins = [];
  const gfmFn = function gfmPlugin() {};
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://gemini.google.com/app/gfm', runScripts: 'outside-only' });
  const w = dom.window;
  w.GM_getValue = () => undefined;
  w.GM_setValue = () => {};
  w.GM_setClipboard = () => {};
  w.TurndownService = class {
    use(plugin) {
      assert.equal(typeof plugin, 'function', 'td.use must only receive a plugin function');
      usedPlugins.push(plugin);
      return this;
    }
    addRule() { return this; }
    turndown(n) { return (n.textContent || '').trim(); }
  };
  w.turndownPluginGfm = { gfm: gfmFn };
  w.TurndownPluginGfm = {};
  w.html2canvas = async () => ({ toDataURL: () => '' });
  const nativeSetTimeout = w.setTimeout.bind(w);
  const nativeSetInterval = w.setInterval.bind(w);
  const intervals = new Set();
  w.setTimeout = (fn, ms, ...args) => nativeSetTimeout(fn, Math.min(Number(ms) || 0, 10), ...args);
  w.setInterval = (fn, ms, ...args) => {
    const id = nativeSetInterval(fn, Math.min(Number(ms) || 0, 40), ...args);
    intervals.add(id);
    return id;
  };
  try {
    w.eval(coreSrc);
    w.eval(geminiSrc);
    await tick(40);
    assert.deepEqual(usedPlugins, [gfmFn], 'turndownPluginGfm.gfm should be registered with TurndownService');
  } finally {
    for (const id of intervals) w.clearInterval(id);
    w.close();
  }
});

test('Gemini Chat Copier v3.3.0 supports /u/*/app, /gem/*, /share/*, query-text-line, model-thoughts filtering, code-block & math-block', async () => {
  for (const pat of [
    /\/\/\s*@match\s+https:\/\/gemini\.google\.com\/u\/\*\/app\b/,
    /\/\/\s*@match\s+https:\/\/gemini\.google\.com\/u\/\*\/app\/\*/,
    /\/\/\s*@match\s+https:\/\/gemini\.google\.com\/gem\/\*/,
    /\/\/\s*@match\s+https:\/\/gemini\.google\.com\/u\/\*\/gem\/\*/,
    /\/\/\s*@match\s+https:\/\/gemini\.google\.com\/share\/\*/,
    /\/\/\s*@match\s+https:\/\/gemini\.google\.com\/u\/\*\/share\/\*/,
  ]) {
    assert.match(geminiSrc, pat);
  }

  const f = await createFixture({
    url: 'https://gemini.google.com/u/1/gem/abc123/chat456',
    title: 'Google Gemini',
    scriptSrc: geminiSrc,
    evaluateTurndownRules: true,
    html: `<!doctype html><html><head></head><body>
      <div class="conversation-title">Quantum Notes</div>
      <main>
        <div class="conversation-container">
          <user-query>
            <div class="query-text">
              <p class="query-text-line">First paragraph</p>
              <p class="query-text-line">Second paragraph</p>
            </div>
          </user-query>
          <model-response>
            <model-thoughts><div class="markdown"><p>Hidden chain of thought</p></div></model-thoughts>
            <message-content>
              <div class="markdown markdown-main-panel">
                <p>Result: <span class="math-inline" data-math="E=mc^2">E=mc2</span></p>
                <div class="math-block" data-math="\\int_0^1 x\\,dx = \\frac{1}{2}">integral</div>
                <code-block>
                  <div class="code-block-decoration"><span>c++</span><button>Copy code</button></div>
                  <pre><code>int main() { return 0; }</code></pre>
                </code-block>
                <model-response-disclaimers>Disclaimer text</model-response-disclaimers>
              </div>
            </message-content>
          </model-response>
        </div>
      </main>
    </body></html>`,
  });

  try {
    const doc = f.w.document;
    const copyBtn = doc.querySelector('.gcc-btn-primary');
    copyBtn.click();
    const copied = await waitFor(() => f.getClipboard());

    assert.match(copied, /title: "Quantum Notes"/);
    assert.match(copied, /First paragraph\nSecond paragraph/);
    assert.match(copied, /<details>\n<summary>Thinking<\/summary>\n\nHidden chain of thought\n\n<\/details>/);
    assert.equal((copied.match(/Hidden chain of thought/g) || []).length, 1, 'model-thoughts must not duplicate into main answer');
    assert.doesNotMatch(copied, /Disclaimer text/);
    assert.match(copied, /\$E=mc\^2\$/);
    assert.match(copied, /\$\$\\int_0\^1 x\\,dx = \\frac\{1\}\{2\}\$\$/);
    assert.match(copied, /```c\+\+\nint main\(\) \{ return 0; \}\n```/);

    // When includeThinking is disabled, model-thoughts is filtered out completely
    doc.querySelector('.gcc-bar button[title="设置"]').click();
    doc.querySelector('#gcc-thinking').checked = false;
    doc.querySelector('#gcc-save').click();
    f.clearClipboard();
    copyBtn.click();
    const copiedNoThinking = await waitFor(() => f.getClipboard());
    assert.doesNotMatch(copiedNoThinking, /Hidden chain of thought/);
    assert.equal(f.errors.length, 0);
  } finally {
    f.cleanup();
  }
});

test('Gemini and Grok fall back to navigator.clipboard.writeText and return false on failure without execCommand', async () => {
  assert.doesNotMatch(geminiSrc, /execCommand/, 'gemini-chat-copier.user.js must not reference execCommand');
  assert.doesNotMatch(grokSrc, /execCommand/, 'grok-chat-copier.user.js must not reference execCommand');
  assert.doesNotMatch(coreSrc, /execCommand/, 'dist/ai-chat-export-core.js must not reference execCommand');

  const configs = [
    {
      name: 'Gemini',
      url: 'https://gemini.google.com/app/clipboard-fallback',
      scriptSrc: geminiSrc,
      prefix: 'gcc',
      html: `<!doctype html><html><head></head><body><main><div class="conversation-container">
        <user-query><div class="query-text">Prompt text</div></user-query>
        <model-response><message-content><div class="markdown markdown-main-panel"><p>Answer text</p></div></message-content></model-response>
      </div></main></body></html>`,
    },
    {
      name: 'Grok',
      url: 'https://grok.com/c/clipboard-fallback',
      scriptSrc: grokSrc,
      prefix: 'gxc',
      html: `<!doctype html><html><head></head><body><main>
        <div id="response-1" class="message-row items-end" data-message-author-role="user"><div class="message-bubble">Prompt text</div></div>
        <div id="response-2" class="message-row items-start" data-message-author-role="assistant"><div class="response-content-markdown"><p>Answer text</p></div></div>
      </main></body></html>`,
    },
  ];

  const modes = [
    { label: 'GM_setClipboard absent', gmSetClipboard: null },
    { label: 'GM_setClipboard throws', gmSetClipboard: () => { throw new Error('GM clipboard blocked'); } },
  ];

  for (const cfg of configs) {
    for (const mode of modes) {
      // 1) navigator.clipboard.writeText fallback succeeds
      {
        let fallbackCopied = '';
        const f = await createFixture({
          url: cfg.url,
          scriptSrc: cfg.scriptSrc,
          html: cfg.html,
          gmSetClipboard: mode.gmSetClipboard,
          clipboardWriteText: async (text) => { fallbackCopied = text; },
        });
        try {
          const doc = f.w.document;
          const appendedTags = [];
          const toasts = [];
          const origAppend = doc.body.appendChild.bind(doc.body);
          doc.body.appendChild = (node) => {
            if (node?.tagName) appendedTags.push(node.tagName.toLowerCase());
            if (node?.classList?.contains(`${cfg.prefix}-toast`)) {
              toasts.push({ className: node.className, text: node.textContent });
            }
            return origAppend(node);
          };

          doc.querySelector(`.${cfg.prefix}-btn-primary`).click();
          const copied = await waitFor(() => fallbackCopied);
          assert.match(copied, /Prompt text/, `${cfg.name} (${mode.label}) should copy prompt via navigator.clipboard.writeText`);
          assert.match(copied, /Answer text/, `${cfg.name} (${mode.label}) should copy answer via navigator.clipboard.writeText`);
          assert.ok(toasts.some(t => t.className.includes('success')), `${cfg.name} (${mode.label}) should show success toast`);
          assert.equal(appendedTags.includes('textarea'), false, `${cfg.name} (${mode.label}) must not append textarea`);
          assert.equal(f.errors.length, 0);
        } finally {
          f.cleanup();
        }
      }

      // 2) navigator.clipboard.writeText also fails -> returns false and shows error toast
      {
        let writeAttempted = false;
        const f = await createFixture({
          url: cfg.url,
          scriptSrc: cfg.scriptSrc,
          html: cfg.html,
          gmSetClipboard: mode.gmSetClipboard,
          clipboardWriteText: async () => {
            writeAttempted = true;
            throw new Error('Clipboard API denied');
          },
        });
        try {
          const doc = f.w.document;
          const appendedTags = [];
          const toasts = [];
          const origAppend = doc.body.appendChild.bind(doc.body);
          doc.body.appendChild = (node) => {
            if (node?.tagName) appendedTags.push(node.tagName.toLowerCase());
            if (node?.classList?.contains(`${cfg.prefix}-toast`)) {
              toasts.push({ className: node.className, text: node.textContent });
            }
            return origAppend(node);
          };

          doc.querySelector(`.${cfg.prefix}-btn-primary`).click();
          const errToast = await waitFor(() => toasts.find(t => t.className.includes('error')));
          assert.equal(writeAttempted, true, `${cfg.name} (${mode.label}) should attempt navigator.clipboard.writeText`);
          assert.ok(errToast, `${cfg.name} (${mode.label}) should show error toast when copyToClipboard returns false`);
          assert.match(errToast.text, /复制失败/);
          assert.equal(appendedTags.includes('textarea'), false, `${cfg.name} (${mode.label}) must not append textarea on failure`);
          assert.equal(f.errors.length, 0);
        } finally {
          f.cleanup();
        }
      }
    }
  }
});

test('Grok Chat Copier v1.3.0 supports live StyleX DOM, data-no-copy/data-copy-skip stripping, code-card, and data-desktop-ui theme', async () => {
  const f = await createFixture({
    url: 'https://grok.com/c/stylex-chat',
    title: 'StyleX Chat - Grok',
    scriptSrc: grokSrc,
    evaluateTurndownRules: true,
    html: `<!doctype html><html data-desktop-ui="dark"><head></head><body>
      <main>
        <div id="response-hidden" hidden>
          <div data-message-bubble="" data-testid="user-message">Should be skipped</div>
        </div>
        <div id="response-u1" data-user-message-row="" class="grok-78zum5 grok-dt5ytf">
          <div role="article" data-testid="user-message" data-message-bubble="" class="grok-bubble">
            <h2 id="turn-heading-u1" data-no-copy="true">You</h2>
            <div>Explain quicksort</div>
          </div>
          <div data-testid="user-message-actions"><button>Edit</button></div>
        </div>
        <div id="response-a1" class="grok-78zum5 grok-dt5ytf">
          <div role="article" data-testid="assistant-message" data-message-bubble="" class="grok-bubble">
            <h2 id="turn-heading-a1" data-no-copy="true">Grok</h2>
            <p>Quicksort is fast.<a data-copy-skip="" data-no-copy="" href="https://example.com">example.com</a></p>
            <div data-markdown-code="" data-code-card="" dir="ltr">
              <div><span>python</span><div><button>Copy code</button></div></div>
              <pre><code>def qs(a): return a</code></pre>
            </div>
            <div data-streamdown="code-block" data-language="bash">
              <div data-streamdown="code-block-header"><span>bash</span></div>
              <pre><code>echo hi</code></pre>
            </div>
          </div>
          <div data-testid="response-footer-actions"><button>Regenerate</button></div>
        </div>
      </main>
    </body></html>`,
  });

  try {
    const doc = f.w.document;
    const bar = doc.querySelector('.gxc-bar');
    assert.ok(bar);
    assert.equal(bar.dataset.theme, 'dark', 'data-desktop-ui="dark" should be detected');
    assert.equal(bar.getAttribute('data-rx-ignore'), '1', 'toolbar should opt out of X Minimal Reading Mode');

    const copyBtn = bar.querySelector('.gxc-btn-primary');
    copyBtn.click();
    const copied = await waitFor(() => f.getClipboard());

    assert.doesNotMatch(copied, /Should be skipped/);
    assert.match(copied, /## 🧑 Q:\n\nExplain quicksort/);
    assert.match(copied, /## 🤖 A:\n\nQuicksort is fast\./);
    assert.doesNotMatch(copied, /\bYou\b/);
    assert.doesNotMatch(copied, /example\.com/);
    assert.doesNotMatch(copied, /Regenerate/);
    assert.match(copied, /```python\ndef qs\(a\): return a\n```/);
    assert.match(copied, /```bash\necho hi\n```/);
    assert.equal(f.errors.length, 0);
  } finally {
    f.cleanup();
  }
});

test('Grok Chat Copier unmounts on x.com SPA navigation away from /i/grok and remounts on return', async () => {
  const f = await createFixture({
    url: 'https://x.com/i/grok?conversation=999',
    title: 'Grok / X',
    scriptSrc: grokSrc,
    html: `<!doctype html><html><head></head><body><main>
      <div id="response-1" data-user-message-row=""><div data-message-bubble="" data-testid="user-message">Hi</div></div>
      <div id="response-2"><div data-message-bubble="" data-testid="assistant-message">Hello from X Grok</div></div>
    </main></body></html>`,
  });

  try {
    const doc = f.w.document;
    assert.ok(doc.querySelector('.gxc-bar'), 'toolbar should mount on x.com/i/grok');

    // Open settings modal then navigate away to /home
    doc.querySelector('.gxc-bar button[title="设置"]').click();
    const overlay = doc.querySelector('.gxc-overlay');
    assert.ok(overlay);
    assert.equal(overlay.getAttribute('data-rx-ignore'), '1');

    f.w.history.pushState({}, '', '/home');
    f.w.dispatchEvent(new f.w.PopStateEvent('popstate'));
    await waitFor(() => !doc.querySelector('.gxc-bar'));
    assert.equal(doc.querySelector('.gxc-bar'), null, 'toolbar must unmount on x.com/home');
    assert.equal(doc.querySelector('.gxc-overlay'), null, 'overlay must close on x.com/home');

    // Keep-alive must NOT remount on /home
    await tick(60);
    assert.equal(doc.querySelector('.gxc-bar'), null);

    // Navigating back to /i/grok remounts cleanly
    f.w.history.pushState({}, '', '/i/grok');
    f.w.dispatchEvent(new f.w.PopStateEvent('popstate'));
    const remounted = await waitFor(() => doc.querySelector('.gxc-bar'));
    assert.ok(remounted, 'toolbar should remount when returning to /i/grok');
    assert.equal(f.errors.length, 0);
  } finally {
    f.cleanup();
  }
});

function instrumentExtraction(w) {
  const stats = {
    deepClones: 0,
    clonedNodes: [],
    turndownCalls: 0,
    reset() {
      this.deepClones = 0;
      this.clonedNodes.length = 0;
      this.turndownCalls = 0;
    },
  };

  const origCloneNode = w.Node.prototype.cloneNode;
  w.Node.prototype.cloneNode = function (deep) {
    if (deep) {
      stats.deepClones++;
      stats.clonedNodes.push(this);
    }
    return origCloneNode.call(this, deep);
  };

  const origTurndown = w.TurndownService.prototype.turndown;
  w.TurndownService.prototype.turndown = function (node) {
    stats.turndownCalls++;
    return origTurndown.call(this, node);
  };

  return stats;
}

test('Gemini Chat Copier uses single-clone format-aware extraction for Markdown, HTML, JSON, and TXT', async () => {
  const turnsHtml = Array.from({ length: 4 }, (_, i) => `
    <div class="conversation-container">
      <user-query>
        <div class="query-text">Prompt ${i + 1}<br>Line B</div>
      </user-query>
      <model-response>
        ${i === 3
          ? `<div class="plain-fallback">Plain fallback ${i + 1}<span class="visually-hidden">secret</span></div>`
          : `<message-content>
              <div class="markdown markdown-main-panel">
                <p>Answer ${i + 1} [cite: ${i + 1}]</p>
                <div class="action-bar"><button>Copy</button></div>
              </div>
            </message-content>`}
      </model-response>
    </div>
  `).join('');

  const f = await createFixture({
    url: 'https://gemini.google.com/app/single-clone-test',
    title: 'Perf Test - Google Gemini',
    scriptSrc: geminiSrc,
    html: `<!doctype html><html><head></head><body><main>${turnsHtml}</main></body></html>`,
  });

  try {
    const doc = f.w.document;
    const stats = instrumentExtraction(f.w);
    const select = doc.querySelector('.gcc-select');
    const copyBtn = doc.querySelector('.gcc-btn-primary');
    const dlBtn = doc.querySelector('button[title="下载对话文件 (Ctrl+Shift+S)"]');

    // 1. Markdown download: 4 user + 4 model = 8 deep clones, 3 turndown calls (4th turn is plain-text fallback)
    stats.reset();
    dlBtn.click();
    const mdDl = await waitFor(() => f.downloads[0]);
    const mdText = mdDl.text;
    assert.equal(stats.deepClones, 8, 'Gemini MD should clone each user and model turn once (8 total)');
    assert.equal(stats.turndownCalls, 3, 'Gemini MD should call turndown once per markdown panel');
    assert.match(mdText, /Prompt 1\nLine B/);
    assert.match(mdText, /Answer 1/);
    assert.doesNotMatch(mdText, /\[cite: 1\]/, 'stripCitations must remain active');
    assert.match(mdText, /Plain fallback 4/);
    assert.doesNotMatch(mdText, /secret/);

    // 2. HTML download: 4 user + 4 model = 8 deep clones, 0 turndown calls, preserves both HTML and plain fallback
    select.value = 'html';
    select.dispatchEvent(new f.w.Event('change', { bubbles: true }));
    stats.reset();
    dlBtn.click();
    const htmlDl = await waitFor(() => f.downloads[1]);
    const htmlText = htmlDl.text;
    assert.equal(stats.deepClones, 8, 'Gemini HTML should clone each user and model turn once (8 total)');
    assert.equal(stats.turndownCalls, 0, 'Gemini HTML export must skip Turndown completely');
    assert.match(htmlText, /<p>Answer 1 \[cite: 1\]<\/p>/);
    assert.doesNotMatch(htmlText, /action-bar/);
    assert.match(htmlText, /Plain fallback 4/);
    assert.doesNotMatch(htmlText, /secret/);

    // 3. JSON copy: 8 deep clones, 3 turndown calls
    select.value = 'json';
    select.dispatchEvent(new f.w.Event('change', { bubbles: true }));
    f.clearClipboard();
    stats.reset();
    copyBtn.click();
    const jsonText = await waitFor(() => f.getClipboard());
    assert.equal(stats.deepClones, 8, 'Gemini JSON should clone each turn once');
    assert.equal(stats.turndownCalls, 3);
    const parsed = JSON.parse(jsonText);
    assert.equal(parsed.messageCount, 8);
    assert.equal(parsed.messages[7].content, 'Plain fallback 4');

    // 4. TXT copy: 8 deep clones, 3 turndown calls
    select.value = 'txt';
    select.dispatchEvent(new f.w.Event('change', { bubbles: true }));
    f.clearClipboard();
    stats.reset();
    copyBtn.click();
    const txtText = await waitFor(() => f.getClipboard());
    assert.equal(stats.deepClones, 8, 'Gemini TXT should clone each turn once');
    assert.equal(stats.turndownCalls, 3);
    assert.match(txtText, /Answer 2/);
    assert.match(txtText, /Plain fallback 4/);

    assert.equal(f.errors.length, 0);
  } finally {
    f.cleanup();
  }
});

test('Grok Chat Copier uses single-clone extraction and single-pass fallback title resolution', async () => {
  const turnsHtml = Array.from({ length: 4 }, (_, i) => `
    <div id="response-${i * 2 + 1}" class="message-row items-end" data-message-author-role="user">
      <div class="message-bubble">First topic ${i + 1}<br>Detail line</div>
    </div>
    <div id="response-${i * 2 + 2}" class="message-row items-start" data-message-author-role="assistant">
      <div class="response-content-markdown"><p>Grok reply ${i + 1} [cite: ${i + 1}]</p><button>Copy</button></div>
    </div>
  `).join('');

  const f = await createFixture({
    url: 'https://grok.com/c/fallback-title-test',
    title: 'Grok',
    scriptSrc: grokSrc,
    html: `<!doctype html><html><head></head><body><main>${turnsHtml}</main></body></html>`,
  });

  try {
    const doc = f.w.document;
    const stats = instrumentExtraction(f.w);
    const select = doc.querySelector('.gxc-select');
    const dlBtn = doc.querySelector('button[title="下载对话文件 (Ctrl+Shift+S)"]');
    const previewBtn = doc.querySelector('button[title="预览导出内容"]');
    const shotBtn = doc.querySelector('button[title="截图保存为 PNG"]');

    // 1. Markdown download on generic "Grok" title: 4 user + 4 assistant = 8 clones, 4 turndown calls
    stats.reset();
    dlBtn.click();
    const mdDl = await waitFor(() => f.downloads[0]);
    const mdText = mdDl.text;
    assert.equal(stats.deepClones, 8, 'Grok MD fallback download must clone each turn once (8 total, not 36)');
    assert.equal(stats.turndownCalls, 4, 'Grok MD fallback download must run turndown once per assistant turn');
    assert.match(mdDl.filename, /First_topic_1_Detail_line\.md$/);
    assert.match(mdText, /# First topic 1 Detail line/);
    assert.match(mdText, /First topic 1\nDetail line/);
    assert.match(mdText, /Grok reply 1/);
    assert.doesNotMatch(mdText, /\[cite: 1\]/);

    // 2. HTML download on generic "Grok" title: 8 clones, 0 turndown calls
    select.value = 'html';
    select.dispatchEvent(new f.w.Event('change', { bubbles: true }));
    stats.reset();
    dlBtn.click();
    const htmlDl = await waitFor(() => f.downloads[1]);
    const htmlText = htmlDl.text;
    assert.equal(stats.deepClones, 8, 'Grok HTML fallback download must clone each turn once');
    assert.equal(stats.turndownCalls, 0, 'Grok HTML fallback download must execute 0 turndown calls');
    assert.match(htmlDl.filename, /First_topic_1_Detail_line\.html$/);
    assert.match(htmlText, /<title>First topic 1 Detail line<\/title>/);
    assert.match(htmlText, /<p>Grok reply 1 \[cite: 1\]<\/p>/);
    assert.doesNotMatch(htmlText, /<button>/);

    // 3. Preview modal download reuses resolved title without re-extracting
    stats.reset();
    previewBtn.click();
    const pvDlBtn = await waitFor(() => doc.querySelector('#gxc-pv-dl'));
    assert.equal(stats.deepClones, 8, 'Grok preview should clone each turn once');
    assert.equal(stats.turndownCalls, 0, 'Grok HTML preview should execute 0 turndown calls');
    pvDlBtn.click();
    const pvDl = await waitFor(() => f.downloads[2]);
    assert.equal(stats.deepClones, 8, 'Clicking download in preview modal must reuse resolved title with 0 extra clones');
    assert.match(pvDl.filename, /First_topic_1_Detail_line\.html$/);

    // 4. PNG screenshot on generic "Grok" title: 0 assistant clones, 1 user clone, 0 turndown calls
    stats.reset();
    shotBtn.click();
    const pngDl = await waitFor(() => f.downloads[3]);
    assert.match(pngDl.filename, /First_topic_1_Detail_line\.png$/);
    assert.equal(stats.turndownCalls, 0, 'Grok PNG screenshot must execute 0 turndown calls');
    assert.equal(stats.deepClones, 1, 'Grok PNG screenshot fallback title should clone only the first user node');
    assert.equal(
      stats.clonedNodes.some(n => n.closest?.('[data-message-author-role="assistant"]')),
      false,
      'Grok PNG screenshot must execute 0 assistant clones',
    );

    assert.equal(f.errors.length, 0);
  } finally {
    f.cleanup();
  }
});

test('Gemini and Grok avoid whole-document MutationObserver and fire 0 streaming route callbacks', async () => {
  // Shared core injectStyles() must guard disabled route / existing stylesheet before defining CSS literal
  const injectStylesMatch = coreSrc.match(/const injectStyles = \(\) => \{\s*([^\n]+)/);
  assert.ok(injectStylesMatch, 'core injectStyles definition should be present');
  assert.equal(
    injectStylesMatch[1].trim(),
    'if (isDisabledRoute() || document.getElementById(styleId)) return;',
    'core injectStyles must return on the first line before defining the CSS string',
  );

  // Neither core nor adapters should attach a whole-document subtree MutationObserver
  assert.doesNotMatch(coreSrc, /\.observe\(document\.documentElement,\s*\{[^}]*childList\s*:\s*true[^}]*subtree\s*:\s*true/);
  assert.doesNotMatch(geminiSrc, /\.observe\(document\.documentElement,\s*\{[^}]*childList\s*:\s*true[^}]*subtree\s*:\s*true/);
  assert.doesNotMatch(grokSrc, /\.observe\(document\.documentElement,\s*\{[^}]*childList\s*:\s*true[^}]*subtree\s*:\s*true/);

  const configs = [
    {
      name: 'Gemini',
      url: 'https://gemini.google.com/app/stream-test',
      scriptSrc: geminiSrc,
      streamTarget: '.markdown-main-panel',
      html: `<!doctype html><html><head></head><body><main><div class="conversation-container">
        <user-query><div class="query-text">Stream me</div></user-query>
        <model-response><message-content><div class="markdown markdown-main-panel"></div></message-content></model-response>
      </div></main></body></html>`,
    },
    {
      name: 'Grok',
      url: 'https://grok.com/c/stream-test',
      scriptSrc: grokSrc,
      streamTarget: '.response-content-markdown',
      html: `<!doctype html><html><head></head><body><main>
        <div id="response-1" class="message-row items-end" data-message-author-role="user"><div class="message-bubble">Stream me</div></div>
        <div id="response-2" class="message-row items-start" data-message-author-role="assistant"><div class="response-content-markdown"></div></div>
      </main></body></html>`,
    },
  ];

  for (const cfg of configs) {
    let wholeDocSubtreeObservers = 0;
    let observerCallbacks = 0;
    const f = await createFixture({
      url: cfg.url,
      scriptSrc: cfg.scriptSrc,
      html: cfg.html,
      beforeEval(w) {
        const NativeMO = w.MutationObserver;
        w.MutationObserver = class InstrumentedMutationObserver extends NativeMO {
          constructor(cb) {
            super((...args) => {
              observerCallbacks++;
              return cb(...args);
            });
          }
          observe(target, opts = {}) {
            if (target === w.document.documentElement && (opts.childList || opts.subtree)) {
              wholeDocSubtreeObservers++;
            }
            return super.observe(target, opts);
          }
        };
      },
    });

    try {
      assert.equal(wholeDocSubtreeObservers, 0, `${cfg.name} must not attach childList/subtree observer on documentElement`);
      observerCallbacks = 0;
      const container = f.w.document.querySelector(cfg.streamTarget);
      assert.ok(container);
      for (let i = 0; i < 200; i++) {
        const span = f.w.document.createElement('span');
        span.textContent = `tok${i} `;
        container.appendChild(span);
      }
      await tick(30);
      assert.equal(observerCallbacks, 0, `${cfg.name} must fire 0 observer callbacks during 200 streamed token appends`);
      assert.equal(f.errors.length, 0);
    } finally {
      f.cleanup();
    }
  }
});
test('Gemini and Grok pause keep-alive in hidden tabs and resume with immediate sync on visibilitychange', async () => {
  const configs = [
    {
      name: 'Gemini',
      url: 'https://gemini.google.com/app/vis-test',
      scriptSrc: geminiSrc,
      barSel: '.gcc-bar',
      styleId: 'gcc-styles',
      setDark: (doc) => { doc.body.className = 'dark-theme'; },
      html: `<!doctype html><html><head></head><body class="light-theme"><main><div class="conversation-container">
        <user-query><div class="query-text">Q</div></user-query>
        <model-response><message-content><div class="markdown markdown-main-panel"><p>A</p></div></message-content></model-response>
      </div></main></body></html>`,
    },
    {
      name: 'Grok',
      url: 'https://grok.com/c/vis-test',
      scriptSrc: grokSrc,
      barSel: '.gxc-bar',
      styleId: 'gxc-styles',
      setDark: (doc) => { doc.documentElement.className = 'dark'; },
      html: `<!doctype html><html class="light"><head></head><body style="background-color: rgb(255, 255, 255);"><main>
        <div id="response-1" class="message-row items-end" data-message-author-role="user"><div class="message-bubble">Q</div></div>
        <div id="response-2" class="message-row items-start" data-message-author-role="assistant"><div class="response-content-markdown"><p>A</p></div></div>
      </main></body></html>`,
    },
  ];

  for (const cfg of configs) {
    let isHidden = false;
    let computedStyleCalls = 0;
    const f = await createFixture({
      url: cfg.url,
      scriptSrc: cfg.scriptSrc,
      html: cfg.html,
      beforeEval(w) {
        Object.defineProperty(w.document, 'hidden', {
          configurable: true,
          get: () => isHidden,
        });
        const origGCS = w.getComputedStyle.bind(w);
        w.getComputedStyle = (...args) => {
          computedStyleCalls++;
          return origGCS(...args);
        };
      },
    });

    try {
      const doc = f.w.document;
      assert.equal(f.activeIntervals.size, 1, `${cfg.name} should have 1 active keep-alive interval while visible`);

      // Visible keep-alive ticks should NOT unconditionally run applyTheme() / getComputedStyle()
      computedStyleCalls = 0;
      await tick(140);
      assert.equal(computedStyleCalls, 0, `${cfg.name} visible keep-alive ticks should not call getComputedStyle()`);

      // Hide tab -> interval cleared immediately, 0 wakeups and 0 getComputedStyle/injectStyles calls
      isHidden = true;
      doc.dispatchEvent(new f.w.Event('visibilitychange'));
      assert.equal(f.activeIntervals.size, 0, `${cfg.name} keep-alive interval must be cleared when hidden`);

      computedStyleCalls = 0;
      doc.querySelector(cfg.barSel)?.remove();
      doc.getElementById(cfg.styleId)?.remove();
      await tick(200);
      assert.equal(computedStyleCalls, 0, `${cfg.name} must run 0 getComputedStyle() calls while hidden`);
      assert.equal(doc.querySelector(cfg.barSel), null, `${cfg.name} must not remount toolbar while hidden`);
      assert.equal(doc.getElementById(cfg.styleId), null, `${cfg.name} must not inject styles while hidden`);
      assert.equal(f.activeIntervals.size, 0, `${cfg.name} keep-alive must stay cleared while hidden`);

      // Return to visible -> immediate route/style/toolbar/theme sync and keep-alive restart
      cfg.setDark(doc);
      isHidden = false;
      doc.dispatchEvent(new f.w.Event('visibilitychange'));
      const restoredBar = doc.querySelector(cfg.barSel);
      assert.ok(restoredBar, `${cfg.name} toolbar must be restored immediately on returning visible`);
      assert.ok(doc.getElementById(cfg.styleId), `${cfg.name} styles must be restored immediately on returning visible`);
      assert.equal(restoredBar.dataset.theme, 'dark', `${cfg.name} theme must sync immediately on returning visible`);
      assert.equal(f.activeIntervals.size, 1, `${cfg.name} keep-alive interval must restart on returning visible`);
      assert.equal(f.errors.length, 0);
    } finally {
      f.cleanup();
    }

    // Starting in a hidden tab must not start the keep-alive interval until visibilitychange reveals it
    let startHidden = true;
    const fHidden = await createFixture({
      url: cfg.url,
      scriptSrc: cfg.scriptSrc,
      html: cfg.html,
      pretendToBeVisual: false,
      beforeEval(w) {
        Object.defineProperty(w.document, 'hidden', {
          configurable: true,
          get: () => startHidden,
        });
      },
    });
    try {
      assert.equal(fHidden.activeIntervals.size, 0, `${cfg.name} must not start keep-alive when initialized hidden`);
      startHidden = false;
      fHidden.w.document.dispatchEvent(new fHidden.w.Event('visibilitychange'));
      assert.equal(fHidden.activeIntervals.size, 1, `${cfg.name} must start keep-alive once hidden tab becomes visible`);
      assert.equal(fHidden.errors.length, 0);
    } finally {
      fHidden.cleanup();
    }
  }
});

test('Gemini and Grok detect pushState/replaceState navigation without popstate and handle read-only history safely', async () => {
  // 1. Gemini pushState/replaceState without manual popstate
  const fGemini = await createFixture({
    url: 'https://gemini.google.com/app/history-test',
    title: 'Gemini History Test',
    scriptSrc: geminiSrc,
    html: `<!doctype html><html><head></head><body><main><div class="conversation-container">
      <user-query><div class="query-text">Hi</div></user-query>
      <model-response><message-content><div class="markdown markdown-main-panel"><p>Hello</p></div></message-content></model-response>
    </div></main></body></html>`,
  });
  try {
    const doc = fGemini.w.document;
    assert.ok(doc.querySelector('.gcc-bar'));
    doc.querySelector('.gcc-bar button[title="设置"]').click();
    assert.ok(doc.querySelector('.gcc-overlay'));

    fGemini.w.history.pushState({}, '', '/agent');
    assert.equal(doc.querySelector('.gcc-bar'), null, 'pushState to /agent must unmount toolbar without popstate');
    assert.equal(doc.querySelector('.gcc-overlay'), null, 'pushState to /agent must close overlay without popstate');

    fGemini.w.history.replaceState({}, '', '/app/history-test');
    assert.ok(doc.querySelector('.gcc-bar'), 'replaceState back to /app must remount toolbar without popstate');
    assert.equal(fGemini.errors.length, 0);
  } finally {
    fGemini.cleanup();
  }

  // 2. Grok pushState/replaceState without manual popstate
  const fGrok = await createFixture({
    url: 'https://grok.com/c/history-1',
    title: 'Grok History Test',
    scriptSrc: grokSrc,
    html: `<!doctype html><html><head></head><body><main>
      <div id="response-1" class="message-row items-end" data-message-author-role="user"><div class="message-bubble">Hi</div></div>
      <div id="response-2" class="message-row items-start" data-message-author-role="assistant"><div class="response-content-markdown"><p>Hello</p></div></div>
    </main></body></html>`,
  });
  try {
    const doc = fGrok.w.document;
    const bar = doc.querySelector('.gxc-bar');
    assert.ok(bar);
    bar.remove();
    assert.equal(doc.querySelector('.gxc-bar'), null);

    fGrok.w.history.pushState({}, '', '/c/history-2');
    assert.ok(doc.querySelector('.gxc-bar'), 'Grok pushState must restore detached toolbar immediately without popstate');
    assert.equal(fGrok.errors.length, 0);
  } finally {
    fGrok.cleanup();
  }

  // 3. Read-only history.pushState / replaceState fails safely without breaking init
  for (const [url, scriptSrc, barSel] of [
    ['https://gemini.google.com/app/ro-history', geminiSrc, '.gcc-bar'],
    ['https://grok.com/c/ro-history', grokSrc, '.gxc-bar'],
  ]) {
    const fRO = await createFixture({
      url,
      scriptSrc,
      html: `<!doctype html><html><head></head><body><main></main></body></html>`,
      beforeEval(w) {
        for (const m of ['pushState', 'replaceState']) {
          const orig = w.history[m].bind(w.history);
          Object.defineProperty(w.history, m, { value: orig, writable: false, configurable: false });
        }
      },
    });
    try {
      assert.equal(fRO.errors.length, 0, 'read-only history must not cause init errors');
      assert.ok(fRO.w.document.querySelector(barSel), 'toolbar must still mount with read-only history');
    } finally {
      fRO.cleanup();
    }
  }

  // 4. unsafeWindow history is hooked when unsafeWindow is present
  const fUW = await createFixture({
    url: 'https://gemini.google.com/app/uw-test',
    scriptSrc: geminiSrc,
    html: `<!doctype html><html><head></head><body><main></main></body></html>`,
    beforeEval(w) {
      w.unsafeWindow = {
        addEventListener: w.addEventListener.bind(w),
        history: {
          pushState: (...args) => w.history.pushState(...args),
          replaceState: (...args) => w.history.replaceState(...args),
        },
      };
    },
  });
  try {
    const doc = fUW.w.document;
    assert.ok(doc.querySelector('.gcc-bar'));
    fUW.w.unsafeWindow.history.pushState({}, '', '/agent');
    assert.equal(doc.querySelector('.gcc-bar'), null, 'unsafeWindow.history.pushState must trigger route unmount');
    assert.equal(fUW.errors.length, 0);
  } finally {
    fUW.cleanup();
  }
});

test('Gemini Chat Copier exports thinking blocks across formats and respects includeThinking toggle', async () => {
  const html = `<!doctype html><html><head></head><body>
    <main>
      <div class="conversation-container">
        <user-query><div class="query-text">Solve 2 + 2</div></user-query>
        <model-response>
          <model-thoughts>
            <button class="thoughts-header-button">Thought for 12s</button>
            <div class="thoughts-content">
              <div class="markdown"><p>Step 1: Add 2 and 2 to get 4.</p></div>
            </div>
          </model-thoughts>
          <message-content>
            <div class="markdown markdown-main-panel"><p>The answer is 4.</p></div>
          </message-content>
        </model-response>
      </div>
    </main>
  </body></html>`;

  const f = await createFixture({
    url: 'https://gemini.google.com/app/thinking-test',
    title: 'Thinking Test - Google Gemini',
    scriptSrc: geminiSrc,
    html,
  });

  try {
    const doc = f.w.document;
    const bar = doc.querySelector('.gcc-bar');
    const select = bar.querySelector('.gcc-select');
    const copyBtn = bar.querySelector('.gcc-btn-primary');

    const copyFormat = async (fmt) => {
      select.value = fmt;
      select.dispatchEvent(new f.w.Event('change', { bubbles: true }));
      const prev = f.getClipboard();
      f.clearClipboard();
      copyBtn.click();
      const out = await waitFor(() => f.getClipboard());
      assert.ok(out && out !== prev, `expected non-empty output for ${fmt}`);
      return out;
    };

    // 1. Default includeThinking=true exports across all 4 formats
    const md = await copyFormat('md');
    assert.match(md, /<details>\n<summary>Thought for 12s<\/summary>\n\nStep 1: Add 2 and 2 to get 4\.\n\n<\/details>\n\nThe answer is 4\./);
    assert.equal((md.match(/Step 1: Add 2 and 2 to get 4\./g) || []).length, 1, 'reasoning should not be duplicated');

    const htmlOut = await copyFormat('html');
    assert.match(htmlOut, /<details class="thinking-block"><summary>Thought for 12s<\/summary><div class="thinking-body markdown-body">\s*<div class="markdown"><p>Step 1: Add 2 and 2 to get 4\.<\/p><\/div>\s*<\/div><\/details>/);
    assert.match(htmlOut, /details\.thinking-block \{[^}]*var\(--border\)/);
    assert.match(htmlOut, /The answer is 4\./);

    const jsonOut = JSON.parse(await copyFormat('json'));
    assert.equal(jsonOut.messages.length, 2);
    assert.equal('thinking' in jsonOut.messages[0], false);
    assert.equal(jsonOut.messages[1].role, 'assistant');
    assert.equal(jsonOut.messages[1].content, 'The answer is 4.');
    assert.equal(jsonOut.messages[1].thinking, 'Step 1: Add 2 and 2 to get 4.');

    const txtOut = await copyFormat('txt');
    assert.match(txtOut, /Gemini:\n\[Thinking\] \(Thought for 12s\)\nStep 1: Add 2 and 2 to get 4\.\n\nThe answer is 4\./);

    // 1b. Selective export via Outline modal (extractAllTurns('all')) preserves thinking in md & html
    select.value = 'md';
    select.dispatchEvent(new f.w.Event('change', { bubbles: true }));
    bar.querySelector('.gcc-btn-outline').click();
    let ov = await waitFor(() => doc.querySelector('.gcc-outline-overlay'));
    f.clearClipboard();
    ov.querySelector('#gcc-outline-copy').click();
    const outlineMd = await waitFor(() => f.getClipboard());
    assert.match(outlineMd, /<summary>Thought for 12s<\/summary>/);
    assert.match(outlineMd, /Step 1: Add 2 and 2 to get 4\./);

    // 2. Settings toggle persists false and omits thinking across all formats
    bar.querySelector('button[title="设置"]').click();
    const toggle = doc.querySelector('#gcc-thinking');
    assert.ok(toggle, '#gcc-thinking toggle should exist in Settings');
    assert.equal(toggle.checked, true);
    toggle.checked = false;
    doc.querySelector('#gcc-save').click();
    assert.equal(JSON.parse(f.store.get('gcc_includeThinking')), false);

    const mdOff = await copyFormat('md');
    assert.doesNotMatch(mdOff, /<details>/);
    assert.doesNotMatch(mdOff, /Step 1: Add 2 and 2/);
    assert.match(mdOff, /The answer is 4\./);

    const htmlOff = await copyFormat('html');
    assert.doesNotMatch(htmlOff, /thinking-block/);
    assert.doesNotMatch(htmlOff, /Step 1: Add 2 and 2/);

    const jsonOff = JSON.parse(await copyFormat('json'));
    assert.equal('thinking' in jsonOff.messages[1], false);
    assert.equal(jsonOff.messages[1].content, 'The answer is 4.');

    const txtOff = await copyFormat('txt');
    assert.doesNotMatch(txtOff, /\[Thinking\]/);
    assert.doesNotMatch(txtOff, /Step 1: Add 2 and 2/);

    // 3. Reset restores includeThinking to true
    bar.querySelector('button[title="设置"]').click();
    doc.querySelector('#gcc-reset').click();
    assert.equal(JSON.parse(f.store.get('gcc_includeThinking')), true);
    assert.equal(f.errors.length, 0);
  } finally {
    f.cleanup();
  }
});

test('Grok Chat Copier exports Think Mode blocks across formats without leaking into primary response', async () => {
  const html = `<!doctype html><html><head></head><body>
    <main>
      <div id="response-1" class="message-row items-end" data-message-author-role="user">
        <div class="message-bubble">Why is the sky blue?</div>
      </div>
      <div id="response-2" class="message-row items-start" data-message-author-role="assistant">
        <div class="thinking-container">
          <button>Thought for 8s</button>
          <div class="thinking-content">
            <div class="response-content-markdown"><p>Consider Rayleigh scattering of short wavelengths.</p></div>
          </div>
        </div>
        <div class="response-content-markdown"><p>Because of Rayleigh scattering.</p></div>
      </div>
    </main>
  </body></html>`;

  const f = await createFixture({
    url: 'https://grok.com/c/think-mode',
    title: 'Rayleigh - Grok',
    scriptSrc: grokSrc,
    html,
  });

  try {
    const doc = f.w.document;
    const bar = doc.querySelector('.gxc-bar');
    const select = bar.querySelector('.gxc-select');
    const copyBtn = bar.querySelector('.gxc-btn-primary');

    const copyFormat = async (fmt) => {
      select.value = fmt;
      select.dispatchEvent(new f.w.Event('change', { bubbles: true }));
      f.clearClipboard();
      copyBtn.click();
      return waitFor(() => f.getClipboard());
    };

    const md = await copyFormat('md');
    assert.match(md, /<details>\n<summary>Thought for 8s<\/summary>\n\nConsider Rayleigh scattering of short wavelengths\.\n\n<\/details>\n\nBecause of Rayleigh scattering\./);
    assert.equal((md.match(/Consider Rayleigh scattering/g) || []).length, 1);

    const htmlOut = await copyFormat('html');
    assert.match(htmlOut, /<details class="thinking-block"><summary>Thought for 8s<\/summary>/);
    assert.match(htmlOut, /Consider Rayleigh scattering of short wavelengths\./);
    assert.match(htmlOut, /Because of Rayleigh scattering\./);

    const jsonOut = JSON.parse(await copyFormat('json'));
    assert.equal(jsonOut.messages[1].content, 'Because of Rayleigh scattering.');
    assert.equal(jsonOut.messages[1].thinking, 'Consider Rayleigh scattering of short wavelengths.');

    const txtOut = await copyFormat('txt');
    assert.match(txtOut, /Grok:\n\[Thinking\] \(Thought for 8s\)\nConsider Rayleigh scattering of short wavelengths\.\n\nBecause of Rayleigh scattering\./);

    // Disable thinking in Settings and verify omission + Reset restoration
    bar.querySelector('button[title="设置"]').click();
    const toggle = doc.querySelector('#gxc-thinking');
    assert.ok(toggle);
    assert.equal(toggle.checked, true);
    toggle.checked = false;
    doc.querySelector('#gxc-save').click();
    assert.equal(JSON.parse(f.store.get('gxc_includeThinking')), false);

    const jsonOff = JSON.parse(await copyFormat('json'));
    assert.equal('thinking' in jsonOff.messages[1], false);
    assert.equal(jsonOff.messages[1].content, 'Because of Rayleigh scattering.');

    bar.querySelector('button[title="设置"]').click();
    doc.querySelector('#gxc-reset').click();
    assert.equal(JSON.parse(f.store.get('gxc_includeThinking')), true);
    assert.equal(f.errors.length, 0);
  } finally {
    f.cleanup();
  }
});

test('Collapsed empty reasoning panels and standard chats skip thinking cleanly without DOM mutation', async () => {
  const cases = [
    {
      name: 'Gemini collapsed empty thinking',
      url: 'https://gemini.google.com/app/collapsed',
      scriptSrc: geminiSrc,
      prefix: 'gcc',
      html: `<!doctype html><html><head></head><body><main><div class="conversation-container">
        <user-query><div class="query-text">Hi</div></user-query>
        <model-response>
          <model-thoughts>
            <button class="thoughts-header-button">Thought for 5s</button>
            <div class="thoughts-content"></div>
          </model-thoughts>
          <message-content><div class="markdown markdown-main-panel"><p>Plain answer</p></div></message-content>
        </model-response>
      </div></main></body></html>`,
    },
    {
      name: 'Grok collapsed empty thinking',
      url: 'https://grok.com/c/collapsed',
      scriptSrc: grokSrc,
      prefix: 'gxc',
      html: `<!doctype html><html><head></head><body><main>
        <div id="response-1" class="message-row items-end" data-message-author-role="user"><div class="message-bubble">Hi</div></div>
        <div id="response-2" class="message-row items-start" data-message-author-role="assistant">
          <div class="thinking-container"><button>Thought for 5s</button><div class="thinking-content"></div></div>
          <div class="response-content-markdown"><p>Plain answer</p></div>
        </div>
      </main></body></html>`,
    },
  ];

  for (const c of cases) {
    const f = await createFixture({ url: c.url, scriptSrc: c.scriptSrc, html: c.html });
    try {
      const doc = f.w.document;
      let clicked = false;
      const toggleBtn = doc.querySelector('main button');
      toggleBtn.addEventListener('click', () => { clicked = true; });

      const bar = doc.querySelector(`.${c.prefix}-bar`);
      const select = bar.querySelector(`.${c.prefix}-select`);
      const copyBtn = bar.querySelector(`.${c.prefix}-btn-primary`);

      select.value = 'json';
      select.dispatchEvent(new f.w.Event('change', { bubbles: true }));
      copyBtn.click();
      const rawJson = await waitFor(() => f.getClipboard());
      const parsed = JSON.parse(rawJson);

      assert.equal(clicked, false, `${c.name}: must not click page controls`);
      assert.equal('thinking' in parsed.messages[1], false, `${c.name}: must omit empty thinking field`);
      assert.equal(parsed.messages[1].content, 'Plain answer');
      assert.ok(f.logs.some(l => /no rendered content/i.test(l)), `${c.name}: should log warning for empty collapsed thinking`);
      assert.equal(f.errors.length, 0);
    } finally {
      f.cleanup();
    }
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

test('Gemini and Grok cancel running autoScroll via Cancel button, Escape key, and route unmount', async () => {
  const configs = [
    {
      name: 'Gemini',
      url: 'https://gemini.google.com/app/cancel-test',
      scriptSrc: geminiSrc,
      prefix: 'gcc',
      disabledPath: '/agent',
      html: `<!doctype html><html><head></head><body><main>
        <infinite-scroller id="scroller" style="overflow-y: auto; max-height: 500px;">
          <div class="conversation-container">
            <user-query><div class="query-text">Prompt</div></user-query>
            <model-response><message-content><div class="markdown markdown-main-panel"><p>Answer</p></div></message-content></model-response>
          </div>
        </infinite-scroller>
      </main></body></html>`,
      scrollSel: '#scroller',
    },
    {
      name: 'Grok',
      url: 'https://x.com/i/grok?conversation=cancel-test',
      scriptSrc: grokSrc,
      prefix: 'gxc',
      disabledPath: '/home',
      html: `<!doctype html><html><head></head><body><main id="scroller" style="overflow-y: auto; max-height: 500px;">
        <div id="response-1" class="message-row items-end" data-message-author-role="user"><div class="message-bubble">Prompt</div></div>
        <div id="response-2" class="message-row items-start" data-message-author-role="assistant"><div class="response-content-markdown"><p>Answer</p></div></div>
      </main></body></html>`,
      scrollSel: '#scroller',
    },
  ];

  for (const cfg of configs) {
    const f = await createFixture({ url: cfg.url, scriptSrc: cfg.scriptSrc, html: cfg.html });
    try {
      const doc = f.w.document;
      const p = cfg.prefix;
      const styleText = doc.getElementById(`${p}-styles`).textContent;
      assert.match(styleText, new RegExp(`\\.${p}-progress\\s*\\{[\\s\\S]*?pointer-events:\\s*auto`), `${cfg.name} progress pill must set pointer-events: auto`);

      const scroller = doc.querySelector(cfg.scrollSel);
      let heightTick = 0;
      Object.defineProperty(scroller, 'clientHeight', { configurable: true, get: () => 400 });
      Object.defineProperty(scroller, 'scrollHeight', { configurable: true, get: () => 1200 + (++heightTick) * 50 });

      const toasts = [];
      const origAppend = doc.body.appendChild.bind(doc.body);
      doc.body.appendChild = (node) => {
        if (node?.classList?.contains(`${p}-toast`)) {
          toasts.push({ className: node.className, text: node.textContent });
        }
        return origAppend(node);
      };

      const copyBtn = doc.querySelector(`.${p}-btn-primary`);
      const dlBtn = doc.querySelector('button[title="下载对话文件 (Ctrl+Shift+S)"]');
      const ssBtn = doc.querySelector('button[title="截图保存为 PNG"]');
      const pvBtn = doc.querySelector('button[title="预览导出内容"]');

      // 1) Cancel via interactive progress pill Cancel button
      scroller.scrollTop = 375;
      toasts.length = 0;
      f.clearClipboard();
      copyBtn.click();

      const cancelBtn = await waitFor(() => {
        const el = doc.querySelector(`.${p}-progress`);
        return el && el.style.display !== 'none' ? doc.querySelector(`.${p}-progress-cancel`) : null;
      });
      assert.ok(cancelBtn, `${cfg.name} should render interactive Cancel button inside progress pill`);
      assert.equal(copyBtn.disabled, true);
      assert.equal(dlBtn.disabled, true);
      assert.equal(ssBtn.disabled, true);
      assert.equal(pvBtn.disabled, true);

      cancelBtn.click();
      await waitFor(() => !copyBtn.disabled);

      assert.equal(doc.querySelector(`.${p}-progress`).style.display, 'none', `${cfg.name} progress pill must hide on cancel`);
      assert.equal(scroller.scrollTop, 375, `${cfg.name} must restore original scrollTop on cancel`);
      assert.equal(f.getClipboard(), '', `${cfg.name} must skip clipboard output on cancel`);
      assert.equal(dlBtn.disabled, false);
      assert.equal(ssBtn.disabled, false);
      assert.equal(pvBtn.disabled, false);
      assert.ok(toasts.some(t => t.className.includes('info') && t.text.includes('取消')), `${cfg.name} should show neutral canceled toast`);
      assert.equal(toasts.some(t => t.className.includes('error')), false, `${cfg.name} cancel must not show error toast`);

      // 2) Cancel via Escape key when no modal is open
      scroller.scrollTop = 240;
      toasts.length = 0;
      dlBtn.click();
      await waitFor(() => {
        const el = doc.querySelector(`.${p}-progress`);
        return el && el.style.display !== 'none';
      });
      doc.dispatchEvent(new f.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await waitFor(() => !dlBtn.disabled);

      assert.equal(doc.querySelector(`.${p}-progress`).style.display, 'none');
      assert.equal(scroller.scrollTop, 240, `${cfg.name} must restore scrollTop on Escape cancel`);
      assert.equal(f.downloads.length, 0, `${cfg.name} must skip file download on Escape cancel`);
      assert.ok(toasts.some(t => t.className.includes('info') && t.text.includes('取消')));
      assert.equal(toasts.some(t => t.className.includes('error')), false);

      // 3) Route change unmount cancels active export silently
      toasts.length = 0;
      copyBtn.click();
      await waitFor(() => {
        const el = doc.querySelector(`.${p}-progress`);
        return el && el.style.display !== 'none';
      });
      f.w.history.pushState({}, '', cfg.disabledPath);
      await tick(40);
      assert.equal(doc.querySelector(`.${p}-bar`), null);
      assert.equal(doc.querySelector(`.${p}-progress`), null);
      assert.equal(f.getClipboard(), '', `${cfg.name} must skip output when canceled by route unmount`);
      assert.equal(toasts.some(t => t.className.includes('error')), false);
      assert.equal(f.errors.length, 0);
    } finally {
      f.cleanup();
    }
  }
});

test('Gemini and Grok enforce mutual exclusion across buttons and keyboard shortcuts', async () => {
  const configs = [
    {
      name: 'Gemini',
      url: 'https://gemini.google.com/app/mutex-test',
      scriptSrc: geminiSrc,
      prefix: 'gcc',
      html: `<!doctype html><html><head></head><body><main>
        <infinite-scroller id="scroller" style="overflow-y: auto; max-height: 500px;">
          <div class="conversation-container">
            <user-query><div class="query-text">Prompt</div></user-query>
            <model-response><message-content><div class="markdown markdown-main-panel"><p>Answer</p></div></message-content></model-response>
          </div>
        </infinite-scroller>
      </main></body></html>`,
      scrollSel: '#scroller',
    },
    {
      name: 'Grok',
      url: 'https://grok.com/c/mutex-test',
      scriptSrc: grokSrc,
      prefix: 'gxc',
      html: `<!doctype html><html><head></head><body><main id="scroller" style="overflow-y: auto; max-height: 500px;">
        <div id="response-1" class="message-row items-end" data-message-author-role="user"><div class="message-bubble">Prompt</div></div>
        <div id="response-2" class="message-row items-start" data-message-author-role="assistant"><div class="response-content-markdown"><p>Answer</p></div></div>
      </main></body></html>`,
      scrollSel: '#scroller',
    },
  ];

  for (const cfg of configs) {
    const f = await createFixture({ url: cfg.url, scriptSrc: cfg.scriptSrc, html: cfg.html });
    try {
      const doc = f.w.document;
      const p = cfg.prefix;
      const scroller = doc.querySelector(cfg.scrollSel);
      let keepGrowing = true;
      let heightTick = 0;
      Object.defineProperty(scroller, 'clientHeight', { configurable: true, get: () => 400 });
      Object.defineProperty(scroller, 'scrollHeight', {
        configurable: true,
        get: () => (keepGrowing ? 1200 + (++heightTick) * 50 : 1200),
      });

      const toasts = [];
      const origAppend = doc.body.appendChild.bind(doc.body);
      doc.body.appendChild = (node) => {
        if (node?.classList?.contains(`${p}-toast`)) {
          toasts.push({ className: node.className, text: node.textContent });
        }
        return origAppend(node);
      };

      let copyCalls = 0;
      f.w.GM_setClipboard = (text) => {
        copyCalls++;
        f._lastCopied = text;
      };

      const copyBtn = doc.querySelector(`.${p}-btn-primary`);
      const dlBtn = doc.querySelector('button[title="下载对话文件 (Ctrl+Shift+S)"]');
      const ssBtn = doc.querySelector('button[title="截图保存为 PNG"]');
      const pvBtn = doc.querySelector('button[title="预览导出内容"]');

      copyBtn.click();
      await waitFor(() => copyBtn.disabled);

      assert.equal(dlBtn.disabled, true, `${cfg.name} dlBtn must be disabled while busy`);
      assert.equal(ssBtn.disabled, true, `${cfg.name} ssBtn must be disabled while busy`);
      assert.equal(pvBtn.disabled, true, `${cfg.name} pvBtn must be disabled while busy`);

      // Trigger overlapping shortcuts while active
      doc.dispatchEvent(new f.w.KeyboardEvent('keydown', { key: 'C', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));
      doc.dispatchEvent(new f.w.KeyboardEvent('keydown', { key: 'S', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));
      await tick(30);

      assert.ok(toasts.some(t => t.className.includes('info') && t.text.includes('正在进行')), `${cfg.name} should inform user an export is already running`);
      assert.equal(f.downloads.length, 0, `${cfg.name} overlapping Ctrl+Shift+S must not download`);

      // Let first job finish cleanly
      keepGrowing = false;
      await waitFor(() => !copyBtn.disabled);

      assert.equal(copyCalls, 1, `${cfg.name} should execute only one copy job`);
      assert.equal(f.downloads.length, 0);
      assert.equal(dlBtn.disabled, false);
      assert.equal(ssBtn.disabled, false);
      assert.equal(pvBtn.disabled, false);
      assert.equal(f.errors.length, 0);
    } finally {
      f.cleanup();
    }
  }
});

test('Gemini and Grok restore scroll container styles in finally when html2canvas throws and clean up download/preview errors', async () => {
  const configs = [
    {
      name: 'Gemini',
      url: 'https://gemini.google.com/app/error-recovery',
      scriptSrc: geminiSrc,
      prefix: 'gcc',
      html: `<!doctype html><html><head></head><body><main>
        <infinite-scroller id="scroller" style="overflow: auto; max-height: 600px;"></infinite-scroller>
      </main></body></html>`,
      scrollSel: '#scroller',
    },
    {
      name: 'Grok',
      url: 'https://grok.com/c/error-recovery',
      scriptSrc: grokSrc,
      prefix: 'gxc',
      html: `<!doctype html><html><head></head><body><main id="scroller" style="overflow: auto; max-height: 600px;"></main></body></html>`,
      scrollSel: '#scroller',
    },
  ];

  for (const cfg of configs) {
    const f = await createFixture({ url: cfg.url, scriptSrc: cfg.scriptSrc, html: cfg.html });
    try {
      const doc = f.w.document;
      const p = cfg.prefix;
      const scroller = doc.querySelector(cfg.scrollSel);
      Object.defineProperty(scroller, 'clientHeight', { configurable: true, get: () => 400 });
      Object.defineProperty(scroller, 'scrollHeight', { configurable: true, get: () => 1200 });

      const toasts = [];
      const origAppend = doc.body.appendChild.bind(doc.body);
      doc.body.appendChild = (node) => {
        if (node?.classList?.contains(`${p}-toast`)) {
          toasts.push({ className: node.className, text: node.textContent });
        }
        return origAppend(node);
      };

      const bar = doc.querySelector(`.${p}-bar`);
      const copyBtn = doc.querySelector(`.${p}-btn-primary`);
      const dlBtn = doc.querySelector('button[title="下载对话文件 (Ctrl+Shift+S)"]');
      const ssBtn = doc.querySelector('button[title="截图保存为 PNG"]');
      const pvBtn = doc.querySelector('button[title="预览导出内容"]');

      // 1) html2canvas throws -> scroll styles restored, progress hidden, buttons re-enabled
      f.w.html2canvas = async () => {
        assert.equal(scroller.style.overflow, 'visible');
        assert.equal(scroller.style.maxHeight, 'none');
        throw new Error('Canvas tainted');
      };
      ssBtn.click();
      await waitFor(() => toasts.some(t => t.className.includes('error') && t.text.includes('Canvas tainted')));
      await waitFor(() => !ssBtn.disabled);

      assert.equal(scroller.style.overflow, 'auto', `${cfg.name} must restore scrollEl.style.overflow in finally`);
      assert.equal(scroller.style.maxHeight, '600px', `${cfg.name} must restore scrollEl.style.maxHeight in finally`);
      assert.equal(doc.querySelector(`.${p}-progress`).style.display, 'none', `${cfg.name} must hide progress after screenshot error`);
      assert.equal(copyBtn.disabled, false);
      assert.equal(dlBtn.disabled, false);
      assert.equal(ssBtn.disabled, false);
      assert.equal(pvBtn.disabled, false);
      assert.ok(ssBtn.querySelector('svg'), `${cfg.name} ssBtn icon must be restored`);

      // 2) handleDownload error (no conversation turns) -> hides progress and resets busy state
      toasts.length = 0;
      dlBtn.click();
      await waitFor(() => toasts.some(t => t.className.includes('error')));
      await waitFor(() => !dlBtn.disabled);
      assert.equal(doc.querySelector(`.${p}-progress`).style.display, 'none');
      assert.equal(bar.dataset.expanded, 'false', `${cfg.name} toolbar busy state must reset after download error`);
      assert.ok(dlBtn.querySelector('svg'));

      // 3) handlePreview error (no conversation turns) -> hides progress and resets busy state
      toasts.length = 0;
      pvBtn.click();
      await waitFor(() => toasts.some(t => t.className.includes('error')));
      await waitFor(() => !pvBtn.disabled);
      assert.equal(doc.querySelector(`.${p}-progress`).style.display, 'none');
      assert.equal(bar.dataset.expanded, 'false', `${cfg.name} toolbar busy state must reset after preview error`);
      assert.ok(pvBtn.querySelector('svg'));
      assert.equal(f.errors.length, 0);
    } finally {
      f.cleanup();
    }
  }
});

test('Gemini and Grok preview downloads pass exact MIME types and modals close on Escape with listener cleanup', async () => {
  const configs = [
    {
      name: 'Gemini',
      url: 'https://gemini.google.com/app/mime-escape-test',
      scriptSrc: geminiSrc,
      prefix: 'gcc',
      html: `<!doctype html><html><head></head><body><main><div class="conversation-container">
        <user-query><div class="query-text">Hello</div></user-query>
        <model-response><message-content><div class="markdown markdown-main-panel"><p>World response content</p></div></message-content></model-response>
      </div></main></body></html>`,
    },
    {
      name: 'Grok',
      url: 'https://grok.com/c/mime-escape-test',
      scriptSrc: grokSrc,
      prefix: 'gxc',
      html: `<!doctype html><html><head></head><body><main>
        <div id="response-1" class="message-row items-end" data-message-author-role="user"><div class="message-bubble">Hello</div></div>
        <div id="response-2" class="message-row items-start" data-message-author-role="assistant"><div class="response-content-markdown"><p>World response content</p></div></div>
      </main></body></html>`,
    },
  ];

  const expectedFormats = [
    { fmt: 'md', ext: 'md', mime: 'text/markdown;charset=utf-8' },
    { fmt: 'html', ext: 'html', mime: 'text/html;charset=utf-8' },
    { fmt: 'json', ext: 'json', mime: 'application/json;charset=utf-8' },
    { fmt: 'txt', ext: 'txt', mime: 'text/plain;charset=utf-8' },
  ];

  for (const cfg of configs) {
    const f = await createFixture({ url: cfg.url, scriptSrc: cfg.scriptSrc, html: cfg.html });
    try {
      const doc = f.w.document;
      const p = cfg.prefix;
      const select = doc.querySelector(`.${p}-select`);
      const pvBtn = doc.querySelector('button[title="预览导出内容"]');
      const setBtn = doc.querySelector('button[title="设置"]');

      // 1) Preview download uses exact MIME type for all 4 formats
      for (const spec of expectedFormats) {
        const beforeCount = f.downloads.length;
        select.value = spec.fmt;
        select.dispatchEvent(new f.w.Event('change', { bubbles: true }));
        pvBtn.click();
        const pvDlBtn = await waitFor(() => doc.querySelector(`#${p}-pv-dl`));
        assert.ok(pvDlBtn, `${cfg.name} preview modal should open for ${spec.fmt}`);
        pvDlBtn.click();
        const dl = await waitFor(() => f.downloads[beforeCount]);
        assert.match(dl.filename, new RegExp(`\\.${spec.ext}$`));
        assert.equal(dl.type, spec.mime, `${cfg.name} preview download for ${spec.fmt} must use ${spec.mime}`);
        assert.equal(doc.querySelector(`.${p}-overlay`), null);
      }

      // Track document keydown add/remove balance for modals
      let addedKeydown = 0;
      let removedKeydown = 0;
      const origAdd = doc.addEventListener.bind(doc);
      const origRemove = doc.removeEventListener.bind(doc);
      doc.addEventListener = (type, fn, opts) => {
        if (type === 'keydown') addedKeydown++;
        return origAdd(type, fn, opts);
      };
      doc.removeEventListener = (type, fn, opts) => {
        if (type === 'keydown') removedKeydown++;
        return origRemove(type, fn, opts);
      };

      // 2) Settings modal closes on Escape and detaches keydown listener
      setBtn.click();
      assert.ok(doc.querySelector(`.${p}-overlay`), `${cfg.name} settings modal should open`);
      assert.equal(addedKeydown, 1);
      doc.dispatchEvent(new f.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      assert.equal(doc.querySelector(`.${p}-overlay`), null, `${cfg.name} settings modal must close on Escape`);
      assert.equal(removedKeydown, 1, `${cfg.name} settings modal must remove keydown listener on close`);

      // 3) Preview modal closes on Escape and detaches keydown listener
      pvBtn.click();
      await waitFor(() => doc.querySelector(`.${p}-overlay .${p}-preview`));
      assert.equal(addedKeydown, 2);
      doc.dispatchEvent(new f.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      assert.equal(doc.querySelector(`.${p}-overlay`), null, `${cfg.name} preview modal must close on Escape`);
      assert.equal(removedKeydown, 2, `${cfg.name} preview modal must remove keydown listener on close`);

      // 4) Unrelated host Escape event is not prevented when no modal or active job exists
      const hostEsc = new f.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      doc.dispatchEvent(hostEsc);
      assert.equal(hostEsc.defaultPrevented, false, `${cfg.name} must not intercept unrelated host Escape events`);
      assert.equal(f.errors.length, 0);
    } finally {
      f.cleanup();
    }
  }
});

test('Gemini and Grok share toolbar UX, accessibility, reversible pin, and narrow-viewport parity', async () => {
  const configs = [
    {
      name: 'Gemini',
      url: 'https://gemini.google.com/app/parity-ux',
      title: 'Parity UX - Google Gemini',
      scriptSrc: geminiSrc,
      prefix: 'gcc',
      settingsTitle: '⚙️ 导出设置 · Gemini',
      html: `<!doctype html><html><head></head><body><main><div class="conversation-container">
        <user-query><div class="query-text">Hello</div></user-query>
        <model-response><message-content><div class="markdown markdown-main-panel"><p>World</p></div></message-content></model-response>
      </div></main></body></html>`,
    },
    {
      name: 'Grok',
      url: 'https://grok.com/c/parity-ux',
      title: 'Parity UX - Grok',
      scriptSrc: grokSrc,
      prefix: 'gxc',
      settingsTitle: '⚙️ 导出设置 · Grok',
      html: `<!doctype html><html><head></head><body><main>
        <div id="response-1" class="message-row items-end" data-message-author-role="user"><div class="message-bubble">Hello</div></div>
        <div id="response-2" class="message-row items-start" data-message-author-role="assistant"><div class="response-content-markdown"><p>World</p></div></div>
      </main></body></html>`,
    },
  ];

  const hasAccessibleName = (el) => {
    const ariaLabel = (el.getAttribute('aria-label') || '').trim();
    if (ariaLabel) return true;
    const text = (el.textContent || '').trim();
    if (text) return true;
    if (el.tagName === 'INPUT' && el.closest('label') && (el.closest('label').textContent || '').trim()) return true;
    return false;
  };

  for (const cfg of configs) {
    const f = await createFixture({
      url: cfg.url,
      title: cfg.title,
      scriptSrc: cfg.scriptSrc,
      html: cfg.html,
    });
    try {
      const doc = f.w.document;
      const p = cfg.prefix;
      const styleText = doc.getElementById(`${p}-styles`).textContent;
      const bar = doc.querySelector(`.${p}-bar`);
      const handle = doc.querySelector(`.${p}-handle`);
      const handleLabel = handle.querySelector(`.${p}-handle-label`);
      const toggle = doc.querySelector(`.${p}-btn-collapse`);

      // 1. Auto-hide handle discoverability: >= 28px height, visible Export label, elevated opacity
      const autoHideHandleMatch = styleText.match(new RegExp(`\\.${p}-bar\\[data-mode="auto-hide"\\]\\s+\\.${p}-handle\\s*\\{([^}]*)\\}`));
      assert.ok(autoHideHandleMatch, `${cfg.name} auto-hide handle rule must exist`);
      const heightMatch = autoHideHandleMatch[1].match(/height:\s*(\d+)px/);
      assert.ok(heightMatch && Number(heightMatch[1]) >= 28, `${cfg.name} auto-hide handle height must be >= 28px`);
      const opacityMatch = autoHideHandleMatch[1].match(/opacity:\s*([0-9.]+)/);
      assert.ok(opacityMatch && Number(opacityMatch[1]) >= 0.8, `${cfg.name} auto-hide handle resting opacity must be >= 0.8`);
      assert.doesNotMatch(styleText, new RegExp(`\\.${p}-bar\\[data-mode="auto-hide"\\]\\s+\\.${p}-handle-label\\s*\\{[^}]*display\\s*:\\s*none`), `${cfg.name} must not hide Export handle label in auto-hide mode`);
      assert.equal(handleLabel.textContent, 'Export');

      // Expands on keyboard focus and click in auto-hide mode
      assert.equal(bar.dataset.expanded, 'false');
      handle.dispatchEvent(new f.w.FocusEvent('focusin', { bubbles: true }));
      assert.equal(bar.dataset.expanded, 'true', `${cfg.name} toolbar should expand on handle keyboard focus`);
      handle.dispatchEvent(new f.w.FocusEvent('focusout', { bubbles: true }));
      await waitFor(() => bar.dataset.expanded === 'false');
      assert.equal(bar.dataset.expanded, 'false');

      handle.click();
      assert.equal(bar.dataset.expanded, 'true', `${cfg.name} toolbar should expand on handle click`);

      // 2. Reversible pin cycle directly from toolbar (auto-hide -> pinned -> collapsed -> expand -> auto-hide)
      assert.equal(toggle.dataset.action, 'pin');
      toggle.click();
      assert.equal(bar.dataset.mode, 'collapsible');
      assert.equal(bar.dataset.expanded, 'true');
      assert.equal(toggle.dataset.action, 'collapse');

      toggle.click();
      assert.equal(bar.dataset.mode, 'collapsible');
      assert.equal(bar.dataset.expanded, 'false');

      handle.click();
      assert.equal(bar.dataset.mode, 'collapsible');
      assert.equal(bar.dataset.expanded, 'true');
      assert.equal(toggle.dataset.action, 'auto-hide');
      assert.equal(toggle.getAttribute('aria-label'), '恢复自动隐藏');

      toggle.click();
      assert.equal(bar.dataset.mode, 'auto-hide', `${cfg.name} toggle must restore auto-hide without opening settings`);
      assert.equal(bar.dataset.expanded, 'false');
      assert.equal(JSON.parse(f.store.get(`${p}_toolbarMode`)), 'auto-hide');

      // 3. :focus-visible rules for handle, buttons, select, and modal close
      for (const sel of [`.${p}-handle:focus-visible`, `.${p}-btn:focus-visible`, `.${p}-select:focus-visible`, `.${p}-modal-close:focus-visible`]) {
        assert.ok(styleText.includes(sel), `${cfg.name} stylesheet must define ${sel}`);
      }

      // 4. Narrow-viewport wrapping rules on toolbar panel
      const panelRuleMatch = styleText.match(new RegExp(`\\.${p}-bar-panel\\s*\\{([^}]*)\\}`));
      assert.ok(panelRuleMatch, `${cfg.name} bar-panel rule must exist`);
      assert.match(panelRuleMatch[1], /flex-wrap:\s*wrap/);
      assert.match(panelRuleMatch[1], /justify-content:\s*center/);
      assert.match(panelRuleMatch[1], /max-width:\s*calc\(100vw/);

      // 5. Save button tooltip includes (Ctrl+Shift+S)
      const dlBtn = bar.querySelector(`.${p}-btn-secondary`);
      assert.match(dlBtn.title, /\(Ctrl\+Shift\+S\)/, `${cfg.name} Save tooltip must include (Ctrl+Shift+S)`);

      // 6. Accessible names on all toolbar controls (including Outline button from PR #37)
      const toolbarControls = bar.querySelectorAll('button, select');
      assert.equal(toolbarControls.length, 9);
      for (const ctrl of toolbarControls) {
        assert.ok(hasAccessibleName(ctrl), `${cfg.name} toolbar control ${ctrl.className} must have an accessible name`);
      }
      assert.ok(bar.querySelector(`.${p}-select`).getAttribute('aria-label'));
      assert.ok(bar.querySelector('button[title="截图保存为 PNG"]').getAttribute('aria-label'));
      assert.ok(bar.querySelector('button[title="预览导出内容"]').getAttribute('aria-label'));
      assert.ok(bar.querySelector('button[title="设置"]').getAttribute('aria-label'));

      // 7. Settings modal title & accessible names on all interactive controls
      bar.querySelector('button[title="设置"]').click();
      const settingsOverlay = doc.querySelector(`.${p}-overlay`);
      assert.ok(settingsOverlay);
      assert.equal(settingsOverlay.querySelector(`.${p}-modal-header span`).textContent, cfg.settingsTitle);
      assert.ok(settingsOverlay.querySelector(`.${p}-modal-close`).getAttribute('aria-label'));
      for (const ctrl of settingsOverlay.querySelectorAll('button, input, select, [role="button"]')) {
        assert.ok(hasAccessibleName(ctrl), `${cfg.name} settings control ${ctrl.tagName}#${ctrl.id || ctrl.className} must have an accessible name`);
      }
      settingsOverlay.querySelector(`.${p}-modal-close`).click();
      assert.equal(doc.querySelector(`.${p}-overlay`), null);

      // 8. Preview modal close button & controls have accessible names
      bar.querySelector('button[title="预览导出内容"]').click();
      const previewOverlay = await waitFor(() => doc.querySelector(`.${p}-overlay`));
      assert.ok(previewOverlay);
      assert.ok(previewOverlay.querySelector(`.${p}-modal-close`).getAttribute('aria-label'));
      for (const ctrl of previewOverlay.querySelectorAll('button')) {
        assert.ok(hasAccessibleName(ctrl), `${cfg.name} preview button ${ctrl.className} must have an accessible name`);
      }
      previewOverlay.querySelector(`.${p}-modal-close`).click();

      assert.equal(f.errors.length, 0);
    } finally {
      f.cleanup();
    }
  }
});

test('Gemini and Grok share export metadata and auto theme HTML/CSS baseline parity', async () => {
  // 1. Gemini exports include Gemini platform metadata in Markdown, JSON, and Text + light auto HTML fallback
  const fGemini = await createFixture({
    url: 'https://gemini.google.com/app/meta-parity',
    title: 'Meta Parity - Google Gemini',
    scriptSrc: geminiSrc,
    html: `<!doctype html><html><head></head><body><main><div class="conversation-container">
      <user-query><div class="query-text">Question</div></user-query>
      <model-response><message-content><div class="markdown markdown-main-panel"><p>Answer</p></div></message-content></model-response>
    </div></main></body></html>`,
  });
  try {
    const doc = fGemini.w.document;
    const select = doc.querySelector('.gcc-select');
    const copyBtn = doc.querySelector('.gcc-btn-primary');

    // Markdown
    copyBtn.click();
    const md = await waitFor(() => fGemini.getClipboard());
    assert.match(md, /^platform:\s*Gemini$/m, 'Gemini Markdown YAML front matter must include platform: Gemini');
    assert.match(md, />\s*\*\*平台\*\*:\s*Gemini/, 'Gemini Markdown metadata header must include 平台: Gemini');

    // JSON
    select.value = 'json';
    select.dispatchEvent(new fGemini.w.Event('change', { bubbles: true }));
    fGemini.clearClipboard();
    copyBtn.click();
    const jsonRaw = await waitFor(() => fGemini.getClipboard());
    const parsed = JSON.parse(jsonRaw);
    assert.equal(parsed.platform, 'Gemini', 'Gemini JSON export must include platform: "Gemini"');

    // Text
    select.value = 'txt';
    select.dispatchEvent(new fGemini.w.Event('change', { bubbles: true }));
    fGemini.clearClipboard();
    copyBtn.click();
    const txt = await waitFor(() => fGemini.getClipboard());
    assert.match(txt, /^平台:\s*Gemini$/m, 'Gemini Text export must include 平台: Gemini');

    // HTML auto theme uses light fallback + prefers-color-scheme: dark override
    select.value = 'html';
    select.dispatchEvent(new fGemini.w.Event('change', { bubbles: true }));
    fGemini.clearClipboard();
    copyBtn.click();
    const html = await waitFor(() => fGemini.getClipboard());
    assert.match(html, /:root \{ --bg:#fff;[\s\S]*@media \(prefers-color-scheme: dark\) \{ :root \{ --bg:#1a1a1a;/);
    assert.equal(fGemini.errors.length, 0);
  } finally {
    fGemini.cleanup();
  }

  // 2. Grok HTML auto theme and CSS baseline match Gemini (light fallback + dark media query override)
  const fGrok = await createFixture({
    url: 'https://grok.com/c/theme-parity',
    title: 'Theme Parity - Grok',
    scriptSrc: grokSrc,
    html: `<!doctype html><html><head></head><body><main>
      <div id="response-1" class="message-row items-end" data-message-author-role="user"><div class="message-bubble">Question</div></div>
      <div id="response-2" class="message-row items-start" data-message-author-role="assistant"><div class="response-content-markdown"><p>Answer</p></div></div>
    </main></body></html>`,
  });
  try {
    const doc = fGrok.w.document;
    const styleText = doc.getElementById('gxc-styles').textContent;
    assert.match(styleText, /\.gxc-bar,\s*\.gxc-toast,\s*\.gxc-progress,\s*\.gxc-overlay,\s*\.gxc-bar\[data-theme="light"\]/, 'Grok CSS baseline must default to light');

    const select = doc.querySelector('.gxc-select');
    const copyBtn = doc.querySelector('.gxc-btn-primary');
    select.value = 'html';
    select.dispatchEvent(new fGrok.w.Event('change', { bubbles: true }));
    copyBtn.click();
    const html = await waitFor(() => fGrok.getClipboard());
    assert.match(html, /:root \{ --bg:#fff;[\s\S]*@media \(prefers-color-scheme: dark\) \{ :root \{ --bg:#0a0a0a;/, 'Grok HTML auto theme must use light fallback with dark media-query override');
    assert.equal(fGrok.errors.length, 0);
  } finally {
    fGrok.cleanup();
  }
});

test('Grok Chat Copier removes all UI artifacts and ignores shortcuts on non-Grok X routes', async () => {
  const f = await createFixture({
    url: 'https://x.com/i/grok',
    title: 'Grok / X',
    scriptSrc: grokSrc,
    html: `<!doctype html><html><head></head><body><main>
      <div id="response-1" data-user-message-row=""><div data-message-bubble="" data-testid="user-message">Hi</div></div>
      <div id="response-2"><div data-message-bubble="" data-testid="assistant-message">Hello</div></div>
    </main></body></html>`,
  });

  try {
    const doc = f.w.document;
    assert.ok(doc.querySelector('.gxc-bar'));

    // Create overlay, toast, and progress elements on /i/grok
    doc.querySelector('.gxc-bar button[title="设置"]').click();
    const toast = doc.createElement('div');
    toast.className = 'gxc-toast info';
    doc.body.appendChild(toast);
    const progress = doc.createElement('div');
    progress.className = 'gxc-progress';
    doc.body.appendChild(progress);

    assert.ok(doc.querySelector('.gxc-overlay'));
    assert.ok(doc.querySelector('.gxc-toast'));
    assert.ok(doc.querySelector('.gxc-progress'));

    // Navigate to x.com/home -> all UI elements must unmount
    f.w.history.pushState({}, '', '/home');
    f.w.dispatchEvent(new f.w.PopStateEvent('popstate'));
    await waitFor(() => !doc.querySelector('.gxc-bar'));
    assert.equal(doc.querySelector('.gxc-bar'), null);
    assert.equal(doc.querySelector('.gxc-overlay'), null);
    assert.equal(doc.querySelector('.gxc-toast'), null);
    assert.equal(doc.querySelector('.gxc-progress'), null);

    // Ctrl+Shift+C and Ctrl+Shift+S must be ignored on x.com/home
    doc.dispatchEvent(new f.w.KeyboardEvent('keydown', { key: 'C', ctrlKey: true, shiftKey: true, bubbles: true }));
    doc.dispatchEvent(new f.w.KeyboardEvent('keydown', { key: 'S', ctrlKey: true, shiftKey: true, bubbles: true }));
    await tick(40);
    assert.equal(f.getClipboard(), '', 'Ctrl+Shift+C must be ignored on x.com/home');
    assert.equal(f.downloads.length, 0, 'Ctrl+Shift+S must be ignored on x.com/home');
    assert.equal(f.errors.length, 0);
  } finally {
    f.cleanup();
  }

  // Non-Grok host and twitter.com/home must not mount UI
  for (const blockedUrl of ['https://twitter.com/home', 'https://example.com/i/grok']) {
    const fBlocked = await createFixture({
      url: blockedUrl,
      scriptSrc: grokSrc,
      html: `<!doctype html><html><head></head><body><main></main></body></html>`,
    });
    try {
      await tick(50);
      assert.equal(fBlocked.w.document.querySelector('.gxc-bar'), null, `Grok toolbar must not mount on ${blockedUrl}`);
      assert.equal(fBlocked.errors.length, 0);
    } finally {
      fBlocked.cleanup();
    }
  }
});

test('Shared core @require header and idempotency guard', async () => {
  const coreUrlRe = /\/\/\s*@require\s+https:\/\/raw\.githubusercontent\.com\/beckyeeky\/myGMjs\/main\/dist\/ai-chat-export-core\.js\b/;
  assert.match(geminiSrc, coreUrlRe, 'Gemini userscript must @require dist/ai-chat-export-core.js');
  assert.match(grokSrc, coreUrlRe, 'Grok userscript must @require dist/ai-chat-export-core.js');

  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://gemini.google.com/app/idempotency',
    runScripts: 'outside-only',
  });
  try {
    dom.window.eval(coreSrc);
    const firstRef = dom.window.__AI_CHAT_EXPORT_CORE__;
    assert.ok(firstRef && typeof firstRef.mount === 'function', 'Core factory should mount on globalThis');
    dom.window.eval(coreSrc);
    assert.strictEqual(dom.window.__AI_CHAT_EXPORT_CORE__, firstRef, 'Core factory must be idempotent');
  } finally {
    dom.window.close();
  }
});
