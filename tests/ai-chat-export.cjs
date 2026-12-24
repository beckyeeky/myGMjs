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

async function createFixture({ url, html, scriptSrc, title, gmSetClipboard, clipboardWriteText, evaluateTurndownRules = false }) {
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
    assert.doesNotMatch(copied, /Hidden chain of thought/);
    assert.doesNotMatch(copied, /Disclaimer text/);
    assert.match(copied, /\$E=mc\^2\$/);
    assert.match(copied, /\$\$\\int_0\^1 x\\,dx = \\frac\{1\}\{2\}\$\$/);
    assert.match(copied, /```c\+\+\nint main\(\) \{ return 0; \}\n```/);
    assert.equal(f.errors.length, 0);
  } finally {
    f.cleanup();
  }
});

test('Gemini and Grok fall back to navigator.clipboard.writeText and return false on failure without execCommand', async () => {
  assert.doesNotMatch(geminiSrc, /execCommand/, 'gemini-chat-copier.user.js must not reference execCommand');
  assert.doesNotMatch(grokSrc, /execCommand/, 'grok-chat-copier.user.js must not reference execCommand');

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
