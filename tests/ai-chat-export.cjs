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
    assert.equal(bar.querySelectorAll('button').length, 5);
    assert.equal(bar.querySelectorAll('button svg').length, 5, 'all 5 buttons should have SVG icons');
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
    assert.equal(bar.querySelectorAll('button').length, 5);
    assert.equal(bar.querySelectorAll('button svg').length, 5);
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
