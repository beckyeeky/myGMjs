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

async function createFixture({ url, html, scriptSrc, title, beforeEval, pretendToBeVisual = true }) {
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
  if (beforeEval) beforeEval(w);
  w.eval(scriptSrc);
  await tick(40);

  return {
    dom,
    w,
    store,
    logs,
    errors,
    activeIntervals,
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

test('Gemini and Grok avoid whole-document MutationObserver and fire 0 streaming route callbacks', async () => {
  // Gemini injectStyles() must guard disabled route / existing stylesheet before defining CSS literal
  const injectStylesMatch = geminiSrc.match(/const injectStyles = \(\) => \{\s*([^\n]+)/);
  assert.ok(injectStylesMatch, 'gemini injectStyles definition should be present');
  assert.equal(
    injectStylesMatch[1].trim(),
    "if (isDisabledRoute() || document.getElementById('gcc-styles')) return;",
    'gemini injectStyles must return on the first line before defining the CSS string',
  );

  // Neither script should attach a whole-document subtree MutationObserver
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
