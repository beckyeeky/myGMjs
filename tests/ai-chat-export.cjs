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
  const logs = [];
  const errors = [];

  w.console.log = (...args) => logs.push(args.join(' '));
  w.console.warn = (...args) => logs.push(args.join(' '));
  w.console.error = (...args) => errors.push(args.join(' '));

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
    getClipboard: () => clipboardText,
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
    assert.equal(bar.querySelectorAll('.gcc-bar-panel button').length, 6);
    assert.equal(bar.querySelectorAll('button').length, 7);
    assert.equal(bar.querySelectorAll('button svg').length, 7, 'all 7 buttons should have SVG icons');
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
    assert.equal(bar.querySelectorAll('.gxc-bar-panel button').length, 6);
    assert.equal(bar.querySelectorAll('button').length, 7);
    assert.equal(bar.querySelectorAll('button svg').length, 7);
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
