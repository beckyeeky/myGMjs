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
      f.w.GM_setClipboard('');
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
      f.w.GM_setClipboard('');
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
