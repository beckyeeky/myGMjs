'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const botClientSource = fs.readFileSync(
  path.join(__dirname, '..', 'dist', 'jingyu-bot-client.js'),
  'utf8',
);
const suiteSource = fs.readFileSync(
  path.join(__dirname, '..', 'X Enhancement Suite.user.js'),
  'utf8',
);

const tick = () => new Promise((resolve) => setTimeout(resolve, 15));

function bootSuite(html, configOverride = null) {
  const dom = new JSDOM(`<!doctype html><html><head></head><body>${html}</body></html>`, {
    url: 'https://x.com/home',
    runScripts: 'outside-only',
  });
  const w = dom.window;
  const store = new Map();
  const menus = new Map();
  if (configOverride) store.set('x_suite_config_v1', configOverride);

  w.GM_getValue = (k, fallback) => (store.has(k) ? store.get(k) : fallback);
  w.GM_setValue = (k, v) => store.set(k, v);
  w.GM_registerMenuCommand = (title, fn) => menus.set(title, fn);
  w.GM_xmlhttpRequest = () => {};
  w.Image = class MockImage {
    set src(value) {
      this._src = value;
      if (typeof this.onload === 'function') this.onload();
    }
    get src() {
      return this._src;
    }
  };

  w.eval(botClientSource);
  w.eval(suiteSource);
  return { dom, w, store, menus };
}

test('X Enhancement Suite injects a single #x-suite-style covering enabled layout modules', () => {
  const { dom, w } = bootSuite('<main></main>', {
    widenTimeline: true,
    primaryColumnMaxWidth: '800px',
    forceLeft: true,
    forceLeftWidth: '960px',
    mediaFilterButtonStyle: true,
  });
  try {
    const styles = w.document.querySelectorAll('#x-suite-style');
    assert.equal(styles.length, 1);
    const css = styles[0].textContent;
    assert.match(css, /\[data-testid="primaryColumn"\]\s*\{\s*max-width:\s*800px !important;/);
    assert.match(css, /justify-content:\s*flex-start !important;/);
    assert.match(css, /max-width:\s*960px !important;/);
    assert.match(css, /nav\[role="navigation"\] > button:first-child/);
  } finally {
    dom.window.close();
  }
});

test('X Enhancement Suite shares one action-bar observer for screenshot and TG buttons without duplicates', async () => {
  const { dom, w } = bootSuite(
    '<article><div role="group"></div></article>',
    { screenshotButton: true, telegramBotButton: true, telegramOnlyWithPhoto: false },
  );
  try {
    assert.equal(w.document.querySelectorAll('.tm-screenshot-btn').length, 1);
    assert.equal(w.document.querySelectorAll('.jy-tg-btn').length, 1);

    const late = w.document.createElement('article');
    late.innerHTML = '<div role="group"></div>';
    w.document.body.appendChild(late);
    await tick();

    assert.equal(w.document.querySelectorAll('.tm-screenshot-btn').length, 2);
    assert.equal(w.document.querySelectorAll('.jy-tg-btn').length, 2);
    assert.equal(late.querySelectorAll('.tm-screenshot-btn').length, 1);
    assert.equal(late.querySelectorAll('.jy-tg-btn').length, 1);
  } finally {
    dom.window.close();
  }
});

test('X Enhancement Suite hover preview reuses data-x-orig-image-url and falls back to name=4096x4096', () => {
  const { dom, w } = bootSuite(
    `
      <article>
        <a id="linked" href="/alice/status/1/photo/1" data-x-orig-image-url="https://pbs.twimg.com/media/LINKED?format=png&name=4096x4096">
          <div data-testid="tweetPhoto">
            <img id="img-linked" src="https://pbs.twimg.com/media/LINKED?format=webp&name=small" />
          </div>
        </a>
        <a id="plain" href="/alice/status/1/photo/2">
          <div data-testid="tweetPhoto">
            <img id="img-plain" src="https://pbs.twimg.com/media/PLAIN?format=webp&name=small" />
          </div>
        </a>
      </article>
    `,
    { hoverPreview: true },
  );
  try {
    const linkedImg = w.document.getElementById('img-linked');
    linkedImg.dispatchEvent(new w.MouseEvent('mouseover', { bubbles: true }));
    const previewImg = w.document.getElementById('tm-hover-preview');
    assert.equal(
      previewImg.src,
      'https://pbs.twimg.com/media/LINKED?format=png&name=4096x4096',
    );

    const plainImg = w.document.getElementById('img-plain');
    plainImg.dispatchEvent(new w.MouseEvent('mouseover', { bubbles: true }));
    assert.equal(
      previewImg.src,
      'https://pbs.twimg.com/media/PLAIN?format=webp&name=4096x4096',
    );
    assert.doesNotMatch(previewImg.src, /name=orig/);
  } finally {
    dom.window.close();
  }
});

function createMockCanvasContext(tracker = {}) {
  const gradStops = tracker.gradStops || [];
  const radialGrads = tracker.radialGrads || [];
  const texts = tracker.texts || [];
  const stats = tracker.stats || { patterns: 0, arcs: 0, strokeRects: 0 };

  return {
    save() {},
    restore() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {
      stats.arcs += 1;
    },
    arcTo() {},
    rect() {},
    roundRect() {},
    strokeRect() {
      stats.strokeRects += 1;
    },
    clip() {},
    fill() {},
    stroke() {},
    scale() {},
    translate() {},
    fillRect() {},
    createImageData(w, h) {
      return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
    },
    putImageData() {},
    getImageData(x, y, w, h) {
      if (typeof tracker.getImageData === 'function') {
        return tracker.getImageData(x, y, w, h);
      }
      return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
    },
    createPattern() {
      stats.patterns += 1;
      return { mockPattern: true };
    },
    createLinearGradient() {
      const stops = [];
      gradStops.push(stops);
      return {
        addColorStop(stop, color) {
          stops.push([stop, color]);
        },
      };
    },
    createRadialGradient() {
      const stops = [];
      radialGrads.push(stops);
      return {
        addColorStop(stop, color) {
          stops.push([stop, color]);
        },
      };
    },
    fillText(text, x, y) {
      texts.push({ text: String(text), x, y });
    },
    drawImage(src) {
      if (src && typeof src.src === 'string' && src.src.startsWith('data:image/svg+xml')) {
        tracker.svgDataUrl = src.src;
      }
    },
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    shadowColor: '',
    shadowBlur: 0,
    shadowOffsetY: 0,
    globalAlpha: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
  };
}

test('X Enhancement Suite falls back to iframe-free SVG foreignObject when html2canvas throws SecurityError', async () => {
  const dom = new JSDOM(
    `<!doctype html><html><head></head><body style="background-color: rgb(21, 32, 43)">
      <article style="background-color: transparent">
        <div data-testid="User-Name"><span>Alice</span><span>@alice</span></div>
        <a href="/alice/status/1"><time datetime="2026-12-01T10:00:00.000Z">Dec 1</time></a>
        <div data-testid="tweetText">Hello Firefox</div>
        <img src="https://pbs.twimg.com/media/SAMPLE?format=jpg&name=small" />
        <div role="group">
          <button data-testid="reply"><span>42</span></button>
          <button data-testid="retweet"><span>128</span></button>
          <button data-testid="like"><span>1.5K</span></button>
          <a href="/alice/status/1/analytics"><span>89K</span></a>
        </div>
      </article>
    </body></html>`,
    { url: 'https://x.com/home', runScripts: 'outside-only' },
  );
  const w = dom.window;
  let alerted = null;
  let downloadedName = null;
  let blobMime = null;
  let blobQuality = null;
  const fetchedUrls = [];
  const tracker = { gradStops: [], radialGrads: [], texts: [], stats: { patterns: 0, arcs: 0, strokeRects: 0 }, svgDataUrl: null };

  w.alert = (msg) => {
    alerted = msg;
  };
  w.console.warn = () => {};
  w.console.error = () => {};
  w.GM_getValue = (_k, fallback) => fallback;
  w.GM_setValue = () => {};
  w.GM_registerMenuCommand = () => {};
  w.GM_xmlhttpRequest = (opts) => {
    fetchedUrls.push(opts.url);
    opts.onload({ status: 200, response: new w.Blob(['PNGDATA'], { type: 'image/png' }) });
  };
  w.FileReader = class MockFileReader {
    readAsDataURL() {
      this.result = 'data:image/png;base64,UE5HREFUQQ==';
      if (typeof this.onloadend === 'function') this.onloadend();
    }
  };
  w.Image = class MockImage {
    set src(value) {
      this._src = value;
      if (typeof this.onload === 'function') this.onload();
    }
    get src() {
      return this._src;
    }
  };
  w.URL.createObjectURL = () => 'blob:mock-screenshot';
  w.URL.revokeObjectURL = () => {};
  w.HTMLCanvasElement.prototype.getContext = () => createMockCanvasContext(tracker);
  w.HTMLCanvasElement.prototype.toBlob = (cb, mime, quality) => {
    blobMime = mime;
    blobQuality = quality;
    cb(new w.Blob(['ok'], { type: mime }));
  };
  w.HTMLAnchorElement.prototype.click = function () {
    downloadedName = this.download;
  };
  Object.defineProperty(w.HTMLImageElement.prototype, 'complete', { value: true });
  w.html2canvas = async () => {
    throw new w.DOMException('The operation is insecure.', 'SecurityError');
  };

  try {
    w.eval(botClientSource);
    w.eval(suiteSource);
    w.document.querySelector('.tm-screenshot-btn').click();
    await new Promise((resolve) => setTimeout(resolve, 40));

    assert.equal(alerted, null);
    assert.deepEqual(fetchedUrls, ['https://pbs.twimg.com/media/SAMPLE?format=jpg&name=4096x4096']);
    assert.equal(blobMime, 'image/jpeg');
    assert.equal(blobQuality, 0.9);
    assert.equal(downloadedName, null, 'capture should open preview modal instead of downloading immediately');

    const previewOverlay = w.document.querySelector('#x-suite-preview-overlay');
    assert.ok(previewOverlay, 'preview modal should open after capture');
    assert.equal(previewOverlay.getAttribute('data-rx-ignore'), '1');
    previewOverlay.querySelector('button[data-action="download"]').click();
    assert.equal(downloadedName, '@alice-1.jpg');
    assert.deepEqual(tracker.gradStops[0], [
      [0, '#050a18'],
      [0.52, '#091836'],
      [1, '#041c2c'],
    ]);
    assert.equal(tracker.radialGrads.length, 4);
    assert.ok(tracker.stats.patterns >= 1);
    assert.ok(tracker.texts.some((t) => t.text === '@alice'));
    assert.ok(tracker.texts.some((t) => /^\d{4}\.\d{2}\.\d{2}$/.test(t.text)));
    assert.ok(tracker.svgDataUrl && tracker.svgDataUrl.startsWith('data:image/svg+xml;charset=utf-8,'));
    const decodedSvg = decodeURIComponent(tracker.svgDataUrl.split(',')[1]);
    assert.match(decodedSvg, /<svg[^>]+width="1200"[^>]+height="800"[^>]+viewBox="0 0 600 400"/);
    assert.match(decodedSvg, /<foreignObject/);
    assert.match(decodedSvg, /background:\s*rgb\(21,\s*32,\s*43\)/);
    assert.match(decodedSvg, /data:image\/png;base64,UE5HREFUQQ==/);
    assert.match(decodedSvg, /role="group"/);
    assert.match(decodedSvg, />42</);
    assert.match(decodedSvg, />128</);
    assert.match(decodedSvg, />1\.5K</);
    assert.match(decodedSvg, />89K</);
    assert.doesNotMatch(decodedSvg, /tm-screenshot-btn|jy-tg-btn/);
  } finally {
    dom.window.close();
  }
});

async function runHoverTintScreenshotCase(bodyBg, articleHoverBg, expectedCardBg, expectedFirstStop) {
  const dom = new JSDOM(
    `<!doctype html><html><head></head><body style="background-color: ${bodyBg}">
      <article style="background-color: ${articleHoverBg}">
        <div data-testid="tweetText">Hover tint check</div>
        <div role="group">
          <button data-testid="reply"><span>42</span></button>
          <button data-testid="retweet"><span>128</span></button>
          <button data-testid="like"><span>1.5K</span></button>
          <a href="/alice/status/1/analytics"><span>89K</span></a>
        </div>
      </article>
    </body></html>`,
    { url: 'https://x.com/home', runScripts: 'outside-only' },
  );
  const w = dom.window;
  const tracker = { gradStops: [], radialGrads: [], texts: [], stats: { patterns: 0, arcs: 0, strokeRects: 0 }, svgDataUrl: null };

  w.alert = (msg) => {
    throw new Error(`Unexpected alert: ${msg}`);
  };
  w.console.warn = () => {};
  w.console.error = () => {};
  w.GM_getValue = (_k, fallback) => fallback;
  w.GM_setValue = () => {};
  w.GM_registerMenuCommand = () => {};
  w.GM_xmlhttpRequest = () => {};
  w.Image = class MockImage {
    set src(value) {
      this._src = value;
      if (typeof this.onload === 'function') this.onload();
    }
    get src() {
      return this._src;
    }
  };
  w.URL.createObjectURL = () => 'blob:mock';
  w.URL.revokeObjectURL = () => {};
  w.HTMLCanvasElement.prototype.getContext = () => createMockCanvasContext(tracker);
  w.HTMLCanvasElement.prototype.toBlob = (cb, mime) => cb(new w.Blob(['ok'], { type: mime }));
  w.HTMLAnchorElement.prototype.click = () => {};
  Object.defineProperty(w.HTMLImageElement.prototype, 'complete', { value: true, configurable: true });
  w.html2canvas = async () => {
    throw new w.DOMException('The operation is insecure.', 'SecurityError');
  };

  try {
    w.eval(botClientSource);
    w.eval(suiteSource);
    w.document.querySelector('.tm-screenshot-btn').click();
    await new Promise((resolve) => setTimeout(resolve, 40));

    assert.ok(tracker.svgDataUrl);
    const svgData = decodeURIComponent(tracker.svgDataUrl.split(',')[1]);
    assert.match(svgData, new RegExp(`background:\\s*${expectedCardBg.replace(/[()]/g, '\\$&')}`));
    assert.doesNotMatch(svgData, /0\.03/);
    assert.equal(tracker.gradStops[0]?.[0]?.[1], expectedFirstStop);
  } finally {
    dom.window.close();
  }
}

test('X Enhancement Suite ignores light-mode hover tint rgba(0, 0, 0, 0.03) and uses light backdrop', async () => {
  await runHoverTintScreenshotCase(
    'rgb(255, 255, 255)',
    'rgba(0, 0, 0, 0.03)',
    'rgb(255, 255, 255)',
    '#0c4a6e',
  );
});

test('X Enhancement Suite ignores dark-mode hover tint rgba(255, 255, 255, 0.03) and uses dark backdrop', async () => {
  await runHoverTintScreenshotCase(
    'rgb(0, 0, 0)',
    'rgba(255, 255, 255, 0.03)',
    'rgb(0, 0, 0)',
    '#050a18',
  );
});

async function runPresetRenderCase(configOverride, getImageDataOverride = null) {
  const dom = new JSDOM(
    `<!doctype html><html><head></head><body style="background-color: rgb(21, 32, 43)">
      <article style="background-color: transparent">
        <div data-testid="User-Name"><span>Bob</span><span>@bob_dev</span></div>
        <a href="/bob_dev/status/99"><time datetime="2026-12-01T08:00:00.000Z">Dec 1</time></a>
        <div data-testid="tweetText">Preset check</div>
        <div role="group"></div>
      </article>
    </body></html>`,
    { url: 'https://x.com/home', runScripts: 'outside-only' },
  );
  const w = dom.window;
  const tracker = {
    gradStops: [],
    radialGrads: [],
    texts: [],
    stats: { patterns: 0, arcs: 0, strokeRects: 0 },
    svgDataUrl: null,
    getImageData: getImageDataOverride,
  };

  w.alert = (msg) => {
    throw new Error(`Unexpected alert: ${msg}`);
  };
  w.console.warn = () => {};
  w.console.error = () => {};
  w.GM_getValue = (_k, fallback) => ({ ...fallback, ...configOverride });
  w.GM_setValue = () => {};
  w.GM_registerMenuCommand = () => {};
  w.GM_xmlhttpRequest = () => {};
  w.Image = class MockImage {
    set src(value) {
      this._src = value;
      if (typeof this.onload === 'function') this.onload();
    }
    get src() {
      return this._src;
    }
  };
  w.URL.createObjectURL = () => 'blob:mock';
  w.URL.revokeObjectURL = () => {};
  w.HTMLCanvasElement.prototype.getContext = () => createMockCanvasContext(tracker);
  w.HTMLCanvasElement.prototype.toBlob = (cb, mime) => cb(new w.Blob(['ok'], { type: mime }));
  w.HTMLAnchorElement.prototype.click = () => {};
  Object.defineProperty(w.HTMLImageElement.prototype, 'complete', { value: true, configurable: true });
  w.html2canvas = async () => {
    throw new w.DOMException('The operation is insecure.', 'SecurityError');
  };

  try {
    w.eval(botClientSource);
    w.eval(suiteSource);
    w.document.querySelector('.tm-screenshot-btn').click();
    await new Promise((resolve) => setTimeout(resolve, 40));
    return tracker;
  } finally {
    dom.window.close();
  }
}

test('X Enhancement Suite renders all 8 screenshot presets and respects footer toggle', async () => {
  for (const preset of ['x-gradient', 'adaptive', 'sunset', 'emerald', 'obsidian', 'editorial', 'minimal', 'none']) {
    const tracker = await runPresetRenderCase({ screenshotBackground: preset, screenshotFooter: true });
    if (preset === 'none') {
      assert.equal(tracker.texts.length, 0, 'none preset should omit footer');
    } else {
      assert.ok(tracker.texts.some((t) => t.text === '@bob_dev'), `${preset} should draw @bob_dev footer`);
    }
    if (preset === 'editorial') {
      assert.ok(tracker.stats.arcs > 0, 'editorial should draw dot-grid');
      assert.ok(tracker.stats.strokeRects > 0, 'editorial should draw gallery perimeter rule');
    }
    if (preset === 'sunset' || preset === 'emerald') {
      assert.equal(tracker.radialGrads.length, 4, `${preset} should draw 4 radial orbs`);
    }
  }

  const noFooterTracker = await runPresetRenderCase({
    screenshotBackground: 'obsidian',
    screenshotFooter: false,
  });
  assert.equal(noFooterTracker.texts.length, 0);
});

test('X Enhancement Suite adaptive preset extracts vibrant hues and falls back on monochrome or errors', async () => {
  const vibrantTracker = await runPresetRenderCase({ screenshotBackground: 'adaptive' }, (_x, _y, w, h) => {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 245;
      data[i + 1] = 88;
      data[i + 2] = 42;
      data[i + 3] = 255;
    }
    return { width: w, height: h, data };
  });
  assert.match(vibrantTracker.gradStops[0]?.[0]?.[1] || '', /^hsl\(/);
  assert.equal(vibrantTracker.radialGrads.length, 4);

  const monoTracker = await runPresetRenderCase({ screenshotBackground: 'adaptive' }, (_x, _y, w, h) => {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 21;
      data[i + 1] = 32;
      data[i + 2] = 43;
      data[i + 3] = 255;
    }
    return { width: w, height: h, data };
  });
  assert.equal(monoTracker.gradStops[0]?.[0]?.[1], '#090e1d');

  const errorTracker = await runPresetRenderCase({ screenshotBackground: 'adaptive' }, () => {
    throw new Error('tainted canvas');
  });
  assert.equal(errorTracker.gradStops[0]?.[0]?.[1], '#090e1d');
});

test('X Enhancement Suite upgrades screenshot media/avatar URLs with 404 fallback and renders high-DPI SVG at DPR=1', async () => {
  const dom = new JSDOM(
    `<!doctype html><html><head></head><body style="background-color: rgb(0, 0, 0)">
      <article style="background-color: transparent">
        <img id="avatar" src="https://pbs.twimg.com/profile_images/12345/avatar_normal.jpg" />
        <a href="/alice/status/1/photo/1" data-x-orig-image-url="https://pbs.twimg.com/media/LINKED?format=png&name=4096x4096">
          <img id="linked-media" src="https://pbs.twimg.com/media/LINKED?format=webp&name=small" />
        </a>
        <img id="fallback-media" src="https://pbs.twimg.com/media/FALLBACK?format=jpg&name=small" />
        <div role="group"></div>
      </article>
    </body></html>`,
    { url: 'https://x.com/home', runScripts: 'outside-only' },
  );
  const w = dom.window;
  Object.defineProperty(w, 'devicePixelRatio', { value: 1, configurable: true });
  const requestedUrls = [];
  const tracker = { gradStops: [], radialGrads: [], texts: [], stats: { patterns: 0, arcs: 0, strokeRects: 0 }, svgDataUrl: null };

  w.alert = (msg) => {
    throw new Error(`Unexpected alert: ${msg}`);
  };
  w.console.warn = () => {};
  w.console.error = () => {};
  w.GM_getValue = (_k, fallback) => ({ ...fallback, screenshotScale: 3 });
  w.GM_setValue = () => {};
  w.GM_registerMenuCommand = () => {};
  w.GM_xmlhttpRequest = (opts) => {
    requestedUrls.push(opts.url);
    if (opts.url.includes('FALLBACK') && opts.url.includes('4096x4096')) {
      opts.onload({ status: 404, response: null });
      return;
    }
    opts.onload({ status: 200, response: new w.Blob(['IMG'], { type: 'image/png' }) });
  };
  w.FileReader = class MockFileReader {
    readAsDataURL() {
      this.result = 'data:image/png;base64,SU1H';
      if (typeof this.onloadend === 'function') this.onloadend();
    }
  };
  w.Image = class MockImage {
    set src(value) {
      this._src = value;
      if (typeof this.onload === 'function') this.onload();
    }
    get src() {
      return this._src;
    }
  };
  w.URL.createObjectURL = () => 'blob:mock';
  w.URL.revokeObjectURL = () => {};
  w.HTMLCanvasElement.prototype.getContext = () => createMockCanvasContext(tracker);
  w.HTMLCanvasElement.prototype.toBlob = (cb, mime) => cb(new w.Blob(['ok'], { type: mime }));
  w.HTMLAnchorElement.prototype.click = () => {};
  Object.defineProperty(w.HTMLImageElement.prototype, 'complete', { value: true });
  w.html2canvas = async () => {
    throw new w.DOMException('The operation is insecure.', 'SecurityError');
  };

  try {
    w.eval(botClientSource);
    w.eval(suiteSource);
    w.document.querySelector('.tm-screenshot-btn').click();
    await new Promise((resolve) => setTimeout(resolve, 40));

    assert.ok(requestedUrls.includes('https://pbs.twimg.com/profile_images/12345/avatar_400x400.jpg'));
    assert.ok(requestedUrls.includes('https://pbs.twimg.com/media/LINKED?format=png&name=4096x4096'));
    assert.ok(requestedUrls.includes('https://pbs.twimg.com/media/FALLBACK?format=jpg&name=4096x4096'));
    assert.ok(requestedUrls.includes('https://pbs.twimg.com/media/FALLBACK?format=jpg&name=small'));

    assert.ok(tracker.svgDataUrl);
    const decodedSvg = decodeURIComponent(tracker.svgDataUrl.split(',')[1]);
    assert.match(decodedSvg, /<svg[^>]+width="1800"[^>]+height="1200"[^>]+viewBox="0 0 600 400"/);
  } finally {
    dom.window.close();
  }
});

test('X Enhancement Suite settings modal renders 8 theme swatches and persists screenshotBackground + screenshotFooter + screenshotScale', () => {
  const boot = bootSuite('<main></main>', {
    screenshotBackground: 'emerald',
    screenshotFooter: false,
    screenshotScale: 2,
  });
  try {
    const openSettings = boot.menus.get('⚙️ X 综合增强套件设置');
    openSettings();

    const radios = Array.from(
      boot.w.document.querySelectorAll('#x-suite-settings-dialog input[type="radio"][data-key="screenshotBackground"]'),
    );
    assert.equal(radios.length, 8);
    assert.equal(radios.find((r) => r.checked)?.value, 'emerald');

    const footerCb = boot.w.document.querySelector('#x-suite-settings-dialog input[data-key="screenshotFooter"]');
    assert.ok(footerCb);
    assert.equal(footerCb.checked, false);

    const scaleSelect = boot.w.document.querySelector('#x-suite-settings-dialog select[data-key="screenshotScale"]');
    assert.ok(scaleSelect);
    assert.equal(scaleSelect.value, '2');

    const obsidianRadio = radios.find((r) => r.value === 'obsidian');
    assert.ok(obsidianRadio);
    obsidianRadio.checked = true;
    footerCb.checked = true;
    scaleSelect.value = '3';

    boot.w.document.querySelector('#x-suite-settings-dialog button[data-action="save"]').click();
    assert.equal(boot.store.get('x_suite_config_v1').screenshotBackground, 'obsidian');
    assert.equal(boot.store.get('x_suite_config_v1').screenshotFooter, true);
    assert.equal(boot.store.get('x_suite_config_v1').screenshotScale, 3);
  } finally {
    boot.dom.window.close();
  }
});

async function runBalancedLayoutCase({
  liveWidth = 760,
  liveHeight = 680,
  mediaRect = null,
  naturalWidth = 0,
  naturalHeight = 0,
  hasPhoto = true,
  tweetText = 'ffxiv cm~',
}) {
  const mediaMarkup = hasPhoto
    ? `<div id="media-outer">
         <div id="media-inner">
           <div style="padding-bottom: 133%"></div>
           <div data-testid="tweetPhoto">
             <img src="data:image/png;base64,SU1H" />
           </div>
         </div>
       </div>`
    : '';
  const dom = new JSDOM(
    `<!doctype html><html><head></head><body style="background-color: rgb(255, 255, 255)">
      <article style="background-color: transparent">
        <div data-testid="User-Name"><span>TK</span><span>@tksnim_art</span></div>
        <div data-testid="tweetText">${tweetText}</div>
        ${mediaMarkup}
        <div role="group"></div>
      </article>
    </body></html>`,
    { url: 'https://x.com/home', runScripts: 'outside-only' },
  );
  const w = dom.window;
  Object.defineProperty(w, 'devicePixelRatio', { value: 2, configurable: true });
  const tracker = { gradStops: [], radialGrads: [], texts: [], stats: { patterns: 0, arcs: 0, strokeRects: 0 }, svgDataUrl: null };

  w.alert = (msg) => {
    throw new Error(`Unexpected alert: ${msg}`);
  };
  w.console.warn = () => {};
  w.console.error = () => {};
  w.GM_getValue = (_k, fallback) => fallback;
  w.GM_setValue = () => {};
  w.GM_registerMenuCommand = () => {};
  w.GM_xmlhttpRequest = () => {};
  w.Image = class MockImage {
    set src(value) {
      this._src = value;
      if (typeof this.onload === 'function') this.onload();
    }
    get src() {
      return this._src;
    }
  };
  w.URL.createObjectURL = () => 'blob:mock';
  w.URL.revokeObjectURL = () => {};
  w.HTMLCanvasElement.prototype.getContext = () => createMockCanvasContext(tracker);
  w.HTMLCanvasElement.prototype.toBlob = (cb, mime) => cb(new w.Blob(['ok'], { type: mime }));
  w.HTMLAnchorElement.prototype.click = () => {};
  Object.defineProperty(w.HTMLImageElement.prototype, 'complete', { value: true, configurable: true });
  w.html2canvas = async () => {
    throw new w.DOMException('The operation is insecure.', 'SecurityError');
  };

  const origGetRect = w.HTMLElement.prototype.getBoundingClientRect;
  w.HTMLElement.prototype.getBoundingClientRect = function () {
    if (this.tagName === 'ARTICLE') {
      const explicitW = Number.parseInt(this.style.width || '', 10);
      if (explicitW > 0) {
        return { left: 0, top: 0, width: explicitW, height: 760, right: explicitW, bottom: 760 };
      }
      return { left: 0, top: 0, width: liveWidth, height: liveHeight, right: liveWidth, bottom: liveHeight };
    }
    if (this.getAttribute('data-testid') === 'tweetPhoto' && mediaRect) {
      return {
        left: mediaRect.left,
        top: 80,
        width: mediaRect.width,
        height: mediaRect.height,
        right: mediaRect.left + mediaRect.width,
        bottom: 80 + mediaRect.height,
      };
    }
    return origGetRect.call(this);
  };

  if (hasPhoto && naturalWidth > 0 && naturalHeight > 0) {
    const imgEl = w.document.querySelector('[data-testid="tweetPhoto"] img');
    Object.defineProperty(w.HTMLImageElement.prototype, 'naturalWidth', { value: naturalWidth, configurable: true });
    Object.defineProperty(w.HTMLImageElement.prototype, 'naturalHeight', { value: naturalHeight, configurable: true });
    assert.equal(imgEl.naturalWidth, naturalWidth);
  }

  try {
    w.eval(botClientSource);
    w.eval(suiteSource);
    w.document.querySelector('.tm-screenshot-btn').click();
    await new Promise((resolve) => setTimeout(resolve, 40));
    assert.ok(tracker.svgDataUrl);
    return decodeURIComponent(tracker.svgDataUrl.split(',')[1]);
  } finally {
    dom.window.close();
  }
}

test('X Enhancement Suite compacts wide card and expands narrow portrait single photo proportionally', async () => {
  const decodedSvg = await runBalancedLayoutCase({
    liveWidth: 760,
    liveHeight: 680,
    mediaRect: { left: 16, width: 330, height: 510 },
    naturalWidth: 1200,
    naturalHeight: 1850,
  });
  assert.match(decodedSvg, /<svg[^>]+width="880"[^>]+height="1520"[^>]+viewBox="0 0 440 760"/);
  assert.match(decodedSvg, /data-testid="tweetPhoto"[^>]*style="[^"]*width:\s*408px/);
  assert.match(decodedSvg, /data-testid="tweetPhoto"[^>]*style="[^"]*height:\s*629px/);
});

test('X Enhancement Suite caps ultra-tall 9:20 portrait height and centers horizontally', async () => {
  const decodedSvg = await runBalancedLayoutCase({
    liveWidth: 760,
    liveHeight: 680,
    mediaRect: { left: 16, width: 230, height: 510 },
    naturalWidth: 900,
    naturalHeight: 2000,
  });
  assert.match(decodedSvg, /<svg[^>]+viewBox="0 0 440 760"/);
  assert.match(decodedSvg, /id="media-outer"[^>]*style="[^"]*justify-content:\s*center/);
  assert.match(decodedSvg, /data-testid="tweetPhoto"[^>]*style="[^"]*width:\s*303px/);
  assert.match(decodedSvg, /data-testid="tweetPhoto"[^>]*style="[^"]*height:\s*673px/);
});

test('X Enhancement Suite keeps full width for wide 16:9 landscape photo and compacts wide text-only tweet', async () => {
  const landscapeSvg = await runBalancedLayoutCase({
    liveWidth: 760,
    liveHeight: 560,
    mediaRect: { left: 16, width: 728, height: 410 },
    naturalWidth: 1920,
    naturalHeight: 1080,
  });
  assert.match(landscapeSvg, /<svg[^>]+viewBox="0 0 760 560"/);

  const textOnlySvg = await runBalancedLayoutCase({
    liveWidth: 760,
    liveHeight: 260,
    hasPhoto: false,
    tweetText: 'A text-only post in a widened 760px timeline column.',
  });
  assert.match(textOnlySvg, /<svg[^>]+viewBox="0 0 600 760"/);
});

test('X Enhancement Suite never injects action-bar buttons inside offscreen screenshot sandboxes', async () => {
  const { dom, w } = bootSuite('<main></main>', { screenshotButton: true, telegramBotButton: true });
  try {
    const sandbox = w.document.createElement('div');
    sandbox.className = 'tm-screenshot-capture';
    sandbox.innerHTML = '<article><div role="group"></div></article>';
    w.document.body.appendChild(sandbox);
    await tick();

    assert.equal(sandbox.querySelectorAll('.tm-screenshot-btn').length, 0);
    assert.equal(sandbox.querySelectorAll('.jy-tg-btn').length, 0);
  } finally {
    dom.window.close();
  }
});

test('X Enhancement Suite hides bottom-right floating drawer buttons by default and respects toggle', () => {
  const defaultBoot = bootSuite('<div id="layers"><div data-testid="GrokDrawer"></div><div data-testid="chat-drawer-root"></div><div data-testid="BottomBar"></div></div>');
  try {
    const css = defaultBoot.w.document.querySelector('#x-suite-style').textContent;
    const ruleMatches = css.match(
      /:root:not\(\[data-rx\]\):not\(\[data-x-minimal-active="1"\]\)\s+\[data-testid="GrokDrawer"\],\s*:root:not\(\[data-rx\]\):not\(\[data-x-minimal-active="1"\]\)\s+\[data-testid="chat-drawer-root"\],\s*:root:not\(\[data-rx\]\):not\(\[data-x-minimal-active="1"\]\)\s+\[data-testid="DMDrawer"\]\s*\{\s*display:\s*none !important;\s*\}/g,
    );
    assert.equal(ruleMatches?.length, 1);
    assert.doesNotMatch(css, /#layers\b/);
    assert.doesNotMatch(css, /BottomBar/);

    const openSettings = defaultBoot.menus.get('⚙️ X 综合增强套件设置');
    assert.equal(typeof openSettings, 'function');
    openSettings();

    const checkboxes = defaultBoot.w.document.querySelectorAll(
      '#x-suite-settings-dialog input[data-key="hideFloatingDrawers"]',
    );
    assert.equal(checkboxes.length, 1);
    assert.equal(checkboxes[0].checked, true);

    checkboxes[0].checked = false;
    defaultBoot.w.document.querySelector('#x-suite-settings-dialog button[data-action="save"]').click();

    assert.equal(defaultBoot.store.get('x_suite_config_v1').hideFloatingDrawers, false);
    const updatedCss = defaultBoot.w.document.querySelector('#x-suite-style').textContent;
    assert.doesNotMatch(updatedCss, /GrokDrawer/);
    assert.doesNotMatch(updatedCss, /chat-drawer-root/);
  } finally {
    defaultBoot.dom.window.close();
  }

  const disabledBoot = bootSuite('<main></main>', { hideFloatingDrawers: false });
  try {
    const css = disabledBoot.w.document.querySelector('#x-suite-style').textContent;
    assert.doesNotMatch(css, /GrokDrawer/);
    assert.doesNotMatch(css, /chat-drawer-root/);
  } finally {
    disabledBoot.dom.window.close();
  }
});

test('X Enhancement Suite bridges x-suite:tg-push CustomEvent to Jingyu Bot and rejects non-X URLs', async () => {
  const { dom, w, store } = bootSuite('<main></main>', { telegramBotButton: true });
  store.set('botBaseUrl', 'https://bot.example/');
  store.set('botToken', 'suite-tok');
  const xhrCalls = [];
  const ackIds = [];
  const results = [];
  w.GM_xmlhttpRequest = (opts) => {
    xhrCalls.push(opts);
    opts.onload({ status: 200, responseText: 'ok' });
  };
  w.document.addEventListener('x-suite:tg-push-ack', (e) => ackIds.push(e.detail));
  w.document.addEventListener('x-suite:tg-push-result', (e) => results.push(JSON.parse(e.detail)));

  try {
    w.document.dispatchEvent(
      new w.CustomEvent('x-suite:tg-push', {
        detail: JSON.stringify({ requestId: 'req-1', url: 'https://twitter.com/bob/status/22222/photo/1' }),
      }),
    );
    assert.deepEqual(ackIds, ['req-1']);
    await tick();

    assert.equal(xhrCalls.length, 1);
    assert.equal(xhrCalls[0].method, 'POST');
    assert.equal(xhrCalls[0].url, 'https://bot.example/v1/x-push');
    assert.equal(xhrCalls[0].headers.Authorization, 'Bearer suite-tok');
    assert.equal(JSON.parse(xhrCalls[0].data).url, 'https://x.com/bob/status/22222');
    assert.deepEqual(results, [{ requestId: 'req-1', ok: true }]);

    w.document.dispatchEvent(
      new w.CustomEvent('x-suite:tg-push', {
        detail: JSON.stringify({ requestId: 'req-2', url: 'https://evil.example/bob/status/22222' }),
      }),
    );
    assert.deepEqual(ackIds, ['req-1', 'req-2']);
    assert.equal(xhrCalls.length, 1);
    assert.deepEqual(results[1], { requestId: 'req-2', ok: false, error: '无效的推文链接' });
  } finally {
    dom.window.close();
  }
});

test('X Enhancement Suite gates layout rules behind non-minimal selector and marks custom UI with data-rx-ignore', () => {
  const { dom, w } = bootSuite('<article><div role="group"></div></article>', {
    widenTimeline: true,
    forceLeft: true,
    hideSidebar: true,
    hideBanner: true,
    hideFloatingDrawers: true,
    mediaFilterButtonStyle: true,
    hoverPreview: true,
    screenshotButton: true,
    telegramBotButton: true,
    telegramOnlyWithPhoto: false,
  });
  try {
    const css = w.document.querySelector('#x-suite-style').textContent;
    const prefix = ':root:not\\(\\[data-rx\\]\\):not\\(\\[data-x-minimal-active="1"\\]\\)';
    assert.match(css, new RegExp(`${prefix}\\s+\\[data-testid="primaryColumn"\\]`));
    assert.match(css, new RegExp(`${prefix}\\s+\\[data-testid="sidebarColumn"\\]`));
    assert.match(css, new RegExp(`${prefix}\\s+\\[role="banner"\\]`));
    assert.match(css, new RegExp(`${prefix}\\s+#react-root > div`));
    assert.match(css, new RegExp(`${prefix}\\s+nav\\[role="navigation"\\] > button:first-child`));
    assert.match(css, /:root:is\(\[data-rx\], \[data-x-minimal-active="1"\]\)\s+\.tm-screenshot-btn-container[\s\S]*height:\s*20px\s*!important/);
    assert.match(css, /:root:is\(\[data-rx\], \[data-x-minimal-active="1"\]\)\s+\.tm-screenshot-btn\s*\{[\s\S]*height:\s*20px\s*!important/);
    assert.match(css, /:root:is\(\[data-rx\], \[data-x-minimal-active="1"\]\)\s+\.tm-screenshot-btn\s+svg\s*\{\s*display:\s*none\s*!important;/);
    assert.match(css, /:root:is\(\[data-rx\], \[data-x-minimal-active="1"\]\)\s+\.tm-screenshot-btn::before\s*\{\s*content:\s*'截图';/);
    assert.match(css, /:root:is\(\[data-rx\], \[data-x-minimal-active="1"\]\)\s+\.jy-tg-btn-wrap[\s\S]*height:\s*20px\s*!important/);
    assert.match(css, /:root:is\(\[data-rx\], \[data-x-minimal-active="1"\]\)\s+\.jy-tg-btn\s*\{[\s\S]*height:\s*20px\s*!important/);
    assert.match(css, /:root:is\(\[data-rx\], \[data-x-minimal-active="1"\]\)\s+\.jy-tg-btn\s+svg\s*\{\s*display:\s*none\s*!important;/);
    assert.match(css, /:root:is\(\[data-rx\], \[data-x-minimal-active="1"\]\)\s+\.jy-tg-btn::before\s*\{\s*content:\s*'发到TG';/);
    assert.match(css, /#tm-preview-container[\s\S]*z-index:\s*2147483638/);
    assert.match(css, /#x-suite-settings-overlay[\s\S]*z-index:\s*2147483640/);
    assert.match(css, /#x-suite-toast[\s\S]*z-index:\s*2147483641/);

    const shotWrap = w.document.querySelector('.tm-screenshot-btn-container');
    const tgWrap = w.document.querySelector('.jy-tg-btn-wrap');
    assert.equal(shotWrap.dataset.rxIgnore, '1');
    assert.equal(shotWrap.dataset.xCustomUi, '1');
    assert.equal(tgWrap.dataset.rxIgnore, '1');
    assert.equal(tgWrap.dataset.xCustomUi, '1');
  } finally {
    dom.window.close();
  }
});

test('X Enhancement Suite switches layout ownership without losing pending settings', async () => {
  const { dom, w, menus } = bootSuite('<main></main>');
  try {
    const toggleMenu = menus.get('📖 切换极简阅读模式 (Alt+Shift+R)');
    const tuneMenu = menus.get('🎛️ 打开极简阅读设置 (Ctrl+K)');
    assert.equal(typeof toggleMenu, 'function');
    assert.equal(typeof tuneMenu, 'function');

    // Absent: shows toast without throwing
    toggleMenu();
    assert.match(w.document.querySelector('#x-suite-toast')?.textContent || '', /未检测到 X Minimal Reading Mode/);

    // Present: dispatches CustomEvents from both modal buttons and GM menus
    w.document.documentElement.dataset.xMinimalReady = '1';
    w.document.documentElement.dataset.xMinimalActive = '1';
    let toggleEvents = 0;
    let openSettingsEvents = 0;
    w.addEventListener('x-minimal:toggle', () => { toggleEvents += 1; });
    w.addEventListener('x-minimal:open-settings', () => { openSettingsEvents += 1; });

    toggleMenu();
    tuneMenu();
    assert.equal(toggleEvents, 1);
    assert.equal(openSettingsEvents, 1);

    menus.get('⚙️ X 综合增强套件设置')();
    const overlay = w.document.querySelector('#x-suite-settings-overlay');
    assert.equal(overlay.getAttribute('data-rx-ignore'), '1');
    const toggleBtn = overlay.querySelector('button[data-action="minimal-toggle"]');
    const layout = overlay.querySelector('.x-suite-layout');
    const width = layout.querySelector('[data-key="primaryColumnMaxWidth"]');
    const screenshot = overlay.querySelector('[data-key="screenshotButton"]');
    assert.equal(layout.disabled, true);
    assert.equal(screenshot.matches(':disabled'), false);
    assert.match(toggleBtn.textContent, /关闭极简阅读/);
    toggleBtn.click();
    assert.equal(toggleEvents, 2);
    delete w.document.documentElement.dataset.xMinimalActive;
    await Promise.resolve();
    assert.equal(layout.disabled, false);
    assert.match(toggleBtn.textContent, /开启极简阅读/);
    width.value = '820px';
    w.document.documentElement.setAttribute('data-rx', '');
    await Promise.resolve();
    assert.equal(layout.disabled, true);
    assert.equal(width.value, '820px');
    assert.equal(overlay.isConnected, true);
    w.document.documentElement.removeAttribute('data-rx');
    await Promise.resolve();
    assert.equal(layout.disabled, false);
    overlay.querySelector('[data-action="save"]').click();
    assert.match(w.document.querySelector('#x-suite-style').textContent, /max-width: 820px/);

    menus.get('⚙️ X 综合增强套件设置')();
    w.document.querySelector('#x-suite-settings-dialog button[data-action="minimal-tune"]').click();
    assert.equal(openSettingsEvents, 2);
  } finally {
    dom.window.close();
  }
});

test('X Enhancement Suite injects TG button on x-web photo tweets when telegramOnlyWithPhoto is enabled', () => {
  let sentPayload = null;
  const { dom, w, store } = bootSuite(
    `
      <li data-index="10">
        <div role="link" data-href="/nanamonaneco/status/2130784566428446787">
          <article>
            <div>reposted</div>
            <article>
              <a href="/nanamonaneco/status/2130784566428446787">4小时</a>
              <a data-engagement-action="media" href="/nanamonaneco/status/2130784566428446787/photo/1">
                <img src="https://pbs.twimg.com/media/HZHBzwhaIAA9-wF?format=jpg&name=large" />
              </a>
              <div role="group" data-rxr-group=""></div>
            </article>
          </article>
        </div>
      </li>
      <li data-index="11">
        <div role="link" data-href="/alice/status/999">
          <article>
            <span>text only post</span>
            <div role="group" data-rxr-group=""></div>
          </article>
        </div>
      </li>
    `,
    { screenshotButton: true, telegramBotButton: true, telegramOnlyWithPhoto: true },
  );
  try {
    store.set('botBaseUrl', 'https://bot.example.com');
    store.set('botToken', 'tok_test');
    w.GM_xmlhttpRequest = (opts) => {
      sentPayload = JSON.parse(opts.data);
      opts.onload({ status: 200, responseText: JSON.stringify({ ok: true }) });
    };

    const tgButtons = w.document.querySelectorAll('.jy-tg-btn');
    assert.equal(tgButtons.length, 1);
    tgButtons[0].click();
    assert.deepEqual(sentPayload, { url: 'https://x.com/nanamonaneco/status/2130784566428446787' });
  } finally {
    dom.window.close();
  }
});

test('X Enhancement Suite exports strictly 18 DEFAULT_CONFIG keys as x-suite-settings.json and excludes TG credentials', async () => {
  const { dom, w, store, menus } = bootSuite('<main></main>', {
    widenTimeline: false,
    primaryColumnMaxWidth: '840px',
    screenshotBackground: 'sunset',
    screenshotQuality: 85,
    obsoleteLegacyFlag: true,
  });
  store.set('botBaseUrl', 'https://secret-bot.example.workers.dev');
  store.set('botToken', 'mi_tag_super_secret_token');

  let capturedBlob = null;
  let downloadedName = null;
  w.URL.createObjectURL = (blob) => {
    capturedBlob = blob;
    return 'blob:mock-export';
  };
  w.URL.revokeObjectURL = () => {};
  w.HTMLAnchorElement.prototype.click = function () {
    downloadedName = this.download;
  };

  try {
    menus.get('⚙️ X 综合增强套件设置')();
    const exportBtn = w.document.querySelector('#x-suite-settings-dialog button[data-action="export-json"]');
    assert.ok(exportBtn);
    exportBtn.click();

    assert.equal(downloadedName, 'x-suite-settings.json');
    assert.ok(capturedBlob);
    const exportedText = await new Promise((resolve, reject) => {
      const reader = new w.FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsText(capturedBlob);
    });
    const exported = JSON.parse(exportedText);
    const keys = Object.keys(exported).sort();
    assert.equal(keys.length, 18);
    assert.equal(exported.widenTimeline, false);
    assert.equal(exported.primaryColumnMaxWidth, '840px');
    assert.equal(exported.screenshotBackground, 'sunset');
    assert.equal(exported.screenshotQuality, 85);
    assert.equal('obsoleteLegacyFlag' in exported, false);
    assert.equal('botBaseUrl' in exported, false);
    assert.equal('botToken' in exported, false);
    assert.doesNotMatch(exportedText, /mi_tag_super_secret_token|secret-bot\.example/);
    assert.match(w.document.querySelector('#x-suite-toast')?.textContent || '', /x-suite-settings\.json/);
  } finally {
    dom.window.close();
  }
});

test('X Enhancement Suite imports JSON with obsolete keys, clamps quality, validates CSS lengths, and syncs modal inputs', async () => {
  const { dom, w, store, menus } = bootSuite('<main></main>');
  try {
    menus.get('⚙️ X 综合增强套件设置')();
    const dialog = w.document.getElementById('x-suite-settings-dialog');
    const fileInput = dialog.querySelector('input[data-role="import-file"]');
    assert.ok(fileInput);

    const payload = {
      widenTimeline: true,
      primaryColumnMaxWidth: '880px',
      forceLeft: true,
      forceLeftWidth: 'not-a-css-length',
      hideSidebar: true,
      screenshotBackground: 'editorial',
      screenshotScale: 3,
      screenshotFormat: 'png',
      screenshotQuality: 140,
      telegramOnlyWithPhoto: true,
      legacyRemovedOption: 'ignore-me',
      anotherObsoleteKey: 123,
    };
    const mockFile = { text: async () => JSON.stringify(payload) };
    Object.defineProperty(fileInput, 'files', { value: [mockFile], configurable: true });
    fileInput.dispatchEvent(new w.Event('change', { bubbles: true }));
    await tick();

    const saved = store.get('x_suite_config_v1');
    assert.equal(saved.primaryColumnMaxWidth, '880px');
    assert.equal(saved.forceLeft, true);
    assert.equal(saved.forceLeftWidth, '950px'); // invalid CSS length skipped
    assert.equal(saved.hideSidebar, true);
    assert.equal(saved.screenshotBackground, 'editorial');
    assert.equal(saved.screenshotScale, 3);
    assert.equal(saved.screenshotFormat, 'png');
    assert.equal(saved.screenshotQuality, 100); // clamped from 140
    assert.equal(saved.telegramOnlyWithPhoto, true);
    assert.equal('legacyRemovedOption' in saved, false);
    assert.equal('anotherObsoleteKey' in saved, false);

    // Open modal inputs synced immediately
    assert.equal(dialog.querySelector('[data-key="primaryColumnMaxWidth"]').value, '880px');
    assert.equal(dialog.querySelector('[data-key="forceLeft"]').checked, true);
    assert.equal(dialog.querySelector('[data-key="screenshotQuality"]').value, '100');
    assert.equal(dialog.querySelector('[data-key="screenshotScale"]').value, '3');
    assert.equal(dialog.querySelector('[data-key="screenshotFormat"]').value, 'png');
    assert.equal(
      dialog.querySelector('input[type="radio"][data-key="screenshotBackground"][value="editorial"]').checked,
      true,
    );

    // Styles applied immediately
    const css = w.document.querySelector('#x-suite-style').textContent;
    assert.match(css, /max-width:\s*880px !important;/);

    // Toast reports imported (9) and skipped (3: 2 unknown + 1 invalid CSS length)
    const toast = w.document.querySelector('#x-suite-toast');
    assert.ok(toast);
    assert.match(toast.textContent, /已导入 9 项/);
    assert.match(toast.textContent, /已忽略 3 项/);
  } finally {
    dom.window.close();
  }
});

function bootScreenshotPreviewHarness({
  articleHtml,
  configOverride = {},
  canvasWidth = 1520,
  canvasHeight = 840,
  clipboardWrite = null,
  withHtml2Canvas = true,
  withGmXhr = false,
  html2CanvasImpl = null,
} = {}) {
  const html =
    articleHtml ||
    `<article style="background-color: transparent">
      <div data-testid="User-Name"><span>Alex Chen</span><span>@alexchen</span></div>
      <a href="/alexchen/status/1871234567890"><time datetime="2026-12-24T10:00:00.000Z">Dec 24</time></a>
      <div data-testid="tweetText">Fast, quiet tools win every time.</div>
      <div role="group"></div>
    </article>`;

  const dom = new JSDOM(
    `<!doctype html><html><head></head><body style="background-color: rgb(21, 32, 43)">${html}</body></html>`,
    { url: 'https://x.com/home', runScripts: 'outside-only' },
  );
  const w = dom.window;
  const alerts = [];
  const downloads = [];
  const toBlobCalls = [];
  const createdUrls = [];
  const revokedUrls = [];
  const clipboardItems = [];
  const tracker = { gradStops: [], radialGrads: [], texts: [], stats: { patterns: 0, arcs: 0, strokeRects: 0 } };

  w.alert = (msg) => alerts.push(msg);
  w.console.warn = () => {};
  w.console.error = () => {};
  w.GM_getValue = (_k, fallback) => ({ ...fallback, ...configOverride });
  w.GM_setValue = () => {};
  w.GM_registerMenuCommand = () => {};
  if (withGmXhr) {
    w.GM_xmlhttpRequest = () => {};
  }
  let urlSeq = 0;
  w.URL.createObjectURL = () => {
    urlSeq += 1;
    const u = `blob:preview-${urlSeq}`;
    createdUrls.push(u);
    return u;
  };
  w.URL.revokeObjectURL = (u) => {
    revokedUrls.push(u);
  };
  w.HTMLCanvasElement.prototype.getContext = () => createMockCanvasContext(tracker);
  w.HTMLCanvasElement.prototype.toBlob = (cb, mime, quality) => {
    toBlobCalls.push({ mime, quality });
    cb(new w.Blob([`mock:${mime}`], { type: mime }));
  };
  w.HTMLAnchorElement.prototype.click = function () {
    downloads.push(this.download);
  };
  Object.defineProperty(w.HTMLImageElement.prototype, 'complete', { value: true, configurable: true });

  w.ClipboardItem = class MockClipboardItem {
    constructor(items) {
      this.items = items;
    }
  };
  Object.defineProperty(w.navigator, 'clipboard', {
    configurable: true,
    value: {
      write: async (items) => {
        if (typeof clipboardWrite === 'function') return clipboardWrite(items);
        clipboardItems.push(...items);
      },
    },
  });

  if (withHtml2Canvas) {
    w.html2canvas =
      html2CanvasImpl ||
      (async () => {
        const c = w.document.createElement('canvas');
        c.width = canvasWidth;
        c.height = canvasHeight;
        return c;
      });
  }

  w.eval(botClientSource);
  w.eval(suiteSource);
  return { dom, w, alerts, downloads, toBlobCalls, createdUrls, revokedUrls, clipboardItems };
}

test('X Enhancement Suite preview modal displays image, dimensions, structured filename, copies PNG to clipboard, and downloads on click', async () => {
  const ctx = bootScreenshotPreviewHarness({
    configOverride: { screenshotFormat: 'jpeg', screenshotQuality: 85, screenshotBackground: 'none' },
    canvasWidth: 1520,
    canvasHeight: 840,
  });
  try {
    const { w, alerts, downloads, toBlobCalls, clipboardItems } = ctx;
    w.document.querySelector('.tm-screenshot-btn').click();
    await new Promise((resolve) => setTimeout(resolve, 40));

    assert.equal(alerts.length, 0);
    assert.equal(downloads.length, 0, 'no automatic download on screenshot click');

    const overlay = w.document.querySelector('#x-suite-preview-overlay');
    const dialog = w.document.querySelector('#x-suite-preview-dialog');
    assert.ok(overlay && dialog);
    assert.equal(overlay.getAttribute('data-rx-ignore'), '1');
    assert.equal(dialog.getAttribute('role'), 'dialog');

    const metaText = dialog.querySelector('.x-suite-preview-meta').textContent;
    assert.equal(metaText, '@alexchen-1871234567890.jpg · 1600 × 920 px');

    const img = dialog.querySelector('.x-suite-preview-img');
    assert.equal(img.src, 'blob:preview-1');
    assert.equal(img.alt, '@alexchen-1871234567890.jpg');

    // Copy Image must encode image/png even when screenshotFormat is jpeg
    dialog.querySelector('button[data-action="copy"]').click();
    await new Promise((resolve) => setTimeout(resolve, 25));

    assert.equal(clipboardItems.length, 1);
    assert.ok(clipboardItems[0].items['image/png'], 'ClipboardItem must contain image/png');
    assert.equal(clipboardItems[0].items['image/png'].type, 'image/png');
    assert.ok(toBlobCalls.some((c) => c.mime === 'image/jpeg' && c.quality === 0.85));
    assert.ok(toBlobCalls.some((c) => c.mime === 'image/png'));

    const copyToast = w.document.querySelector('#x-suite-toast');
    assert.ok(copyToast);
    assert.equal(copyToast.getAttribute('data-toast-type'), 'success');
    assert.match(copyToast.textContent, /Copied screenshot to clipboard/);

    // Download saves structured filename and shows success toast
    dialog.querySelector('button[data-action="download"]').click();
    assert.deepEqual(downloads, ['@alexchen-1871234567890.jpg']);
    const saveToast = w.document.querySelector('#x-suite-toast');
    assert.equal(saveToast.getAttribute('data-toast-type'), 'success');
    assert.match(saveToast.textContent, /@alexchen-1871234567890\.jpg/);
  } finally {
    ctx.dom.window.close();
  }
});

test('X Enhancement Suite preview modal falls back to tweet-<timestamp>.png when metadata is missing and handles clipboard errors without closing', async () => {
  const ctx = bootScreenshotPreviewHarness({
    articleHtml: `<article style="background-color: transparent"><div data-testid="tweetText">No links</div><div role="group"></div></article>`,
    configOverride: { screenshotFormat: 'png', screenshotBackground: 'none' },
    clipboardWrite: async () => {
      throw new Error('NotAllowedError');
    },
  });
  try {
    const { w, downloads, revokedUrls } = ctx;
    w.document.querySelector('.tm-screenshot-btn').click();
    await new Promise((resolve) => setTimeout(resolve, 40));

    const overlay = w.document.querySelector('#x-suite-preview-overlay');
    assert.ok(overlay);
    const metaText = overlay.querySelector('.x-suite-preview-meta').textContent;
    assert.match(metaText, /^tweet-\d+\.png · 1600 × 920 px$/);

    // Clipboard error keeps modal open and directs user to Download
    overlay.querySelector('button[data-action="copy"]').click();
    await new Promise((resolve) => setTimeout(resolve, 25));

    assert.ok(w.document.querySelector('#x-suite-preview-overlay'), 'modal stays open on clipboard failure');
    const errToast = w.document.querySelector('#x-suite-toast');
    assert.ok(errToast);
    assert.equal(errToast.getAttribute('data-toast-type'), 'error');
    assert.match(errToast.textContent, /Download/i);

    overlay.querySelector('button[data-action="download"]').click();
    assert.equal(downloads.length, 1);
    assert.match(downloads[0], /^tweet-\d+\.png$/);

    // Escape key closes modal and revokes preview object URL
    w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assert.equal(w.document.querySelector('#x-suite-preview-overlay'), null);
    assert.ok(revokedUrls.includes('blob:preview-1'), 'preview URL must be revoked on Escape');
  } finally {
    ctx.dom.window.close();
  }
});

test('X Enhancement Suite preview modal closes and revokes URL on backdrop click and Close button', async () => {
  const ctx = bootScreenshotPreviewHarness({ configOverride: { screenshotBackground: 'none' } });
  try {
    const { w, revokedUrls } = ctx;
    w.document.querySelector('.tm-screenshot-btn').click();
    await new Promise((resolve) => setTimeout(resolve, 40));

    let overlay = w.document.querySelector('#x-suite-preview-overlay');
    assert.ok(overlay);
    overlay.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    assert.equal(w.document.querySelector('#x-suite-preview-overlay'), null);
    assert.ok(revokedUrls.includes('blob:preview-1'));

    // Open again and close via Close button
    w.document.querySelector('.tm-screenshot-btn').click();
    await new Promise((resolve) => setTimeout(resolve, 40));
    overlay = w.document.querySelector('#x-suite-preview-overlay');
    assert.ok(overlay);
    overlay.querySelector('button.ghost[data-action="close"]').click();
    assert.equal(w.document.querySelector('#x-suite-preview-overlay'), null);
    assert.ok(revokedUrls.includes('blob:preview-2'));
  } finally {
    ctx.dom.window.close();
  }
});

test('X Enhancement Suite shows non-blocking error toast with Retry on missing renderer and capture failures without calling alert', async () => {
  // Case 1: Missing renderer (no html2canvas, no GM_xmlhttpRequest)
  const missingCtx = bootScreenshotPreviewHarness({ withHtml2Canvas: false, withGmXhr: false });
  try {
    const { w, alerts } = missingCtx;
    w.document.querySelector('.tm-screenshot-btn').click();
    await new Promise((resolve) => setTimeout(resolve, 25));

    assert.equal(alerts.length, 0, 'never call window.alert when renderer is missing');
    const toast = w.document.querySelector('#x-suite-toast');
    assert.ok(toast);
    assert.equal(toast.getAttribute('data-toast-type'), 'error');
    const retryBtn = toast.querySelector('.x-suite-toast-action');
    assert.ok(retryBtn);
    assert.equal(retryBtn.textContent, '重试');

    // Provide renderer and click Retry -> modal opens
    w.html2canvas = async () => {
      const c = w.document.createElement('canvas');
      c.width = 640;
      c.height = 360;
      return c;
    };
    retryBtn.click();
    await new Promise((resolve) => setTimeout(resolve, 40));
    assert.ok(w.document.querySelector('#x-suite-preview-overlay'), 'Retry should open preview modal once renderer is ready');
    assert.equal(alerts.length, 0);
  } finally {
    missingCtx.dom.window.close();
  }

  // Case 2: Render failure then Retry succeeds
  let attempts = 0;
  const failCtx = bootScreenshotPreviewHarness({
    withHtml2Canvas: true,
    withGmXhr: false,
    configOverride: { screenshotBackground: 'none' },
    html2CanvasImpl: async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('Simulated render error');
      const c = failCtx.w.document.createElement('canvas');
      c.width = 800;
      c.height = 450;
      return c;
    },
  });
  try {
    const { w, alerts } = failCtx;
    w.document.querySelector('.tm-screenshot-btn').click();
    await new Promise((resolve) => setTimeout(resolve, 30));

    assert.equal(alerts.length, 0, 'never call window.alert on capture failure');
    const toast = w.document.querySelector('#x-suite-toast');
    assert.ok(toast);
    assert.equal(toast.getAttribute('data-toast-type'), 'error');
    const retryBtn = toast.querySelector('.x-suite-toast-action');
    assert.ok(retryBtn);
    retryBtn.click();
    await new Promise((resolve) => setTimeout(resolve, 40));

    assert.equal(attempts, 2);
    assert.ok(w.document.querySelector('#x-suite-preview-overlay'), 'Retry should succeed on second attempt');
    assert.equal(alerts.length, 0);
  } finally {
    failCtx.dom.window.close();
  }
});

test('X Enhancement Suite matches pro.x.com and extracts x-web data-href handle in screenshot footer', async () => {
  assert.match(suiteSource, /\/\/ @match\s+https:\/\/pro\.x\.com\/\*/);
  const { dom, w } = bootSuite(
    `
      <div role="link" data-href="/xweb_artist/status/2130784566428446787">
        <article style="background-color: rgb(255, 255, 255);">
          <div lang="en">x-web screenshot test</div>
          <a data-engagement-action="media" href="/xweb_artist/status/2130784566428446787/photo/1">
            <img src="https://pbs.twimg.com/media/XWEBSHOT?format=jpg&name=large" />
          </a>
          <div role="group" data-rxr-group=""></div>
        </article>
      </div>
    `,
    { screenshotButton: true, screenshotFooter: true, telegramBotButton: false },
  );
  try {
    const tracker = {
      gradStops: [],
      radialGrads: [],
      texts: [],
      stats: { patterns: 0, arcs: 0, strokeRects: 0 },
      svgDataUrl: null,
      getImageData: null,
    };
    w.GM_xmlhttpRequest = (opts) => opts.onerror?.(new Error('offline'));
    w.Image = class MockImage {
      set src(value) {
        this._src = value;
        if (typeof this.onload === 'function') this.onload();
      }
      get src() {
        return this._src;
      }
    };
    Object.defineProperty(w.HTMLImageElement.prototype, 'complete', { value: true, configurable: true });
    w.HTMLCanvasElement.prototype.getContext = () => createMockCanvasContext(tracker);
    w.HTMLCanvasElement.prototype.toBlob = (cb, mime) => cb(new w.Blob(['ok'], { type: mime }));
    w.HTMLAnchorElement.prototype.click = () => {};
    w.URL.createObjectURL = () => 'blob:xweb-test';
    w.URL.revokeObjectURL = () => {};
    w.html2canvas = async () => {
      throw new w.DOMException('The operation is insecure.', 'SecurityError');
    };

    const btn = w.document.querySelector('.tm-screenshot-btn');
    assert.ok(btn);
    btn.click();
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.ok(tracker.texts.some((t) => t.text === '@xweb_artist'));
  } finally {
    dom.window.close();
  }
});

test('X Enhancement Suite rejects malformed JSON and files with no recognized keys without modifying saved settings', async () => {
  const initialConfig = { primaryColumnMaxWidth: '810px', screenshotQuality: 77 };
  const { dom, w, store, menus } = bootSuite('<main></main>', initialConfig);
  try {
    menus.get('⚙️ X 综合增强套件设置')();
    const dialog = w.document.getElementById('x-suite-settings-dialog');
    const fileInput = dialog.querySelector('input[data-role="import-file"]');

    // Malformed JSON
    Object.defineProperty(fileInput, 'files', {
      value: [{ text: async () => '{ bad json' }],
      configurable: true,
    });
    fileInput.dispatchEvent(new w.Event('change', { bubbles: true }));
    await tick();

    let toast = w.document.querySelector('#x-suite-toast');
    assert.ok(toast);
    assert.equal(toast.className, 'x-suite-toast-error');
    assert.match(toast.textContent, /JSON/);
    assert.deepEqual(store.get('x_suite_config_v1'), initialConfig);

    // Valid JSON but zero recognized keys
    Object.defineProperty(fileInput, 'files', {
      value: [{ text: async () => JSON.stringify({ unknownA: 1, unknownB: true }) }],
      configurable: true,
    });
    fileInput.dispatchEvent(new w.Event('change', { bubbles: true }));
    await tick();

    toast = w.document.querySelector('#x-suite-toast');
    assert.ok(toast);
    assert.equal(toast.className, 'x-suite-toast-error');
    assert.match(toast.textContent, /未找到/);
    assert.deepEqual(store.get('x_suite_config_v1'), initialConfig);
  } finally {
    dom.window.close();
  }
});

test('X Enhancement Suite skips custom-UI wrappers in MutationObserver without self-triggered rescans', async () => {
  const { dom, w } = bootSuite('<main id="feed"></main>', {
    screenshotButton: true,
    telegramBotButton: true,
    telegramOnlyWithPhoto: false,
  });
  try {
    let customUiRescans = 0;
    const origClosest = w.Element.prototype.closest;
    const origQSA = w.Element.prototype.querySelectorAll;
    w.Element.prototype.closest = function (selector) {
      if (this.getAttribute('data-x-custom-ui') === '1') customUiRescans += 1;
      return origClosest.call(this, selector);
    };
    w.Element.prototype.querySelectorAll = function (selector) {
      if (this.getAttribute('data-x-custom-ui') === '1') customUiRescans += 1;
      return origQSA.call(this, selector);
    };

    const article = w.document.createElement('article');
    article.innerHTML = '<div role="group"></div>';
    w.document.getElementById('feed').appendChild(article);
    await tick();

    assert.equal(article.querySelectorAll('.tm-screenshot-btn').length, 1);
    assert.equal(article.querySelectorAll('.jy-tg-btn').length, 1);
    assert.equal(customUiRescans, 0);
  } finally {
    dom.window.close();
  }
});

test('X Enhancement Suite guards reset behind inline confirmation without window.confirm and handles Escape key cleanly', () => {
  const initialConfig = { primaryColumnMaxWidth: '900px', hideSidebar: true, screenshotQuality: 65 };
  const { dom, w, store, menus } = bootSuite('<main></main>', initialConfig);

  let nativeDialogCalled = false;
  w.confirm = () => {
    nativeDialogCalled = true;
    return true;
  };
  w.alert = () => {
    nativeDialogCalled = true;
  };

  let setCount = 0;
  const origSet = w.GM_setValue;
  w.GM_setValue = (k, v) => {
    setCount += 1;
    origSet(k, v);
  };

  const addedKeydownListeners = [];
  const removedKeydownListeners = [];
  const origAdd = w.document.addEventListener.bind(w.document);
  const origRemove = w.document.removeEventListener.bind(w.document);
  w.document.addEventListener = (type, fn, opts) => {
    if (type === 'keydown') addedKeydownListeners.push(fn);
    return origAdd(type, fn, opts);
  };
  w.document.removeEventListener = (type, fn, opts) => {
    if (type === 'keydown') removedKeydownListeners.push(fn);
    return origRemove(type, fn, opts);
  };

  try {
    menus.get('⚙️ X 综合增强套件设置')();
    const dialog = w.document.getElementById('x-suite-settings-dialog');
    const resetBanner = dialog.querySelector('[data-role="reset-confirm"]');
    assert.ok(resetBanner);
    assert.equal(resetBanner.hidden, true);
    assert.equal(addedKeydownListeners.length, 1);

    // 1. Clicking Reset Defaults shows inline banner without writing GM_setValue
    dialog.querySelector('button[data-action="reset"]').click();
    assert.equal(resetBanner.hidden, false);
    assert.equal(setCount, 0);
    assert.equal(nativeDialogCalled, false);
    assert.equal(store.get('x_suite_config_v1').primaryColumnMaxWidth, '900px');

    // 2. Pressing Escape cancels inline confirmation first and keeps modal open
    w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    assert.equal(resetBanner.hidden, true);
    assert.ok(w.document.getElementById('x-suite-settings-overlay'));
    assert.equal(setCount, 0);

    // 3. Re-open confirmation and click Cancel
    dialog.querySelector('button[data-action="reset"]').click();
    assert.equal(resetBanner.hidden, false);
    dialog.querySelector('button[data-action="reset-cancel"]').click();
    assert.equal(resetBanner.hidden, true);
    assert.equal(setCount, 0);

    // 4. Pressing Escape when confirmation is hidden closes modal and removes keydown listener
    w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    assert.equal(w.document.getElementById('x-suite-settings-overlay'), null);
    assert.equal(removedKeydownListeners.length, 1);
    assert.equal(removedKeydownListeners[0], addedKeydownListeners[0]);

    // 5. Re-open modal, confirm reset via Confirm Reset button
    menus.get('⚙️ X 综合增强套件设置')();
    const dialog2 = w.document.getElementById('x-suite-settings-dialog');
    dialog2.querySelector('button[data-action="reset"]').click();
    dialog2.querySelector('button[data-action="reset-confirm"]').click();

    assert.equal(setCount, 1);
    assert.equal(store.get('x_suite_config_v1').primaryColumnMaxWidth, '760px');
    assert.equal(store.get('x_suite_config_v1').hideSidebar, false);
    assert.equal(store.get('x_suite_config_v1').screenshotQuality, 90);
    assert.equal(w.document.getElementById('x-suite-settings-overlay'), null);
    assert.equal(removedKeydownListeners.length, 2);
    assert.equal(nativeDialogCalled, false);
    assert.match(w.document.querySelector('#x-suite-toast')?.textContent || '', /已恢复默认设置/);
  } finally {
    dom.window.close();
  }
});

test('X Enhancement Suite skips photo and action-group queries on repeated child text updates inside enhanced tweets', async () => {
  const { dom, w } = bootSuite(
    '<article id="text-tweet"><div class="counters"></div><div role="group"></div></article>',
    {
      screenshotButton: true,
      telegramBotButton: true,
      telegramOnlyWithPhoto: true,
    },
  );
  try {
    const article = w.document.getElementById('text-tweet');
    const counters = article.querySelector('.counters');
    assert.equal(article.querySelectorAll('.tm-screenshot-btn').length, 1);
    assert.equal(article.querySelectorAll('.jy-tg-btn').length, 0);

    let photoQueries = 0;
    let actionGroupQueries = 0;
    const origQS = w.Element.prototype.querySelector;
    const origQSA = w.Element.prototype.querySelectorAll;
    w.Element.prototype.querySelector = function (selector) {
      if (selector.includes('tweetPhoto') || selector.includes('pbs.twimg.com')) photoQueries += 1;
      return origQS.call(this, selector);
    };
    w.Element.prototype.querySelectorAll = function (selector) {
      if (selector === '[role="group"]') actionGroupQueries += 1;
      return origQSA.call(this, selector);
    };

    for (let i = 0; i < 10; i++) {
      const span = w.document.createElement('span');
      span.textContent = `likes: ${i + 1}`;
      counters.appendChild(span);
    }
    await tick();

    assert.equal(photoQueries, 0);
    assert.equal(actionGroupQueries, 0);
    assert.equal(article.querySelectorAll('.jy-tg-btn').length, 0);
  } finally {
    dom.window.close();
  }
});

test('X Enhancement Suite injects TG button when a photo lazily hydrates into an already-enhanced text-only tweet', async () => {
  const { dom, w } = bootSuite(
    `
      <article id="classic-tweet"><div class="media-slot"></div><div role="group"></div></article>
      <article id="xweb-tweet"><div class="media-slot"></div><div role="group"></div></article>
    `,
    {
      screenshotButton: true,
      telegramBotButton: true,
      telegramOnlyWithPhoto: true,
    },
  );
  try {
    const classicTweet = w.document.getElementById('classic-tweet');
    const xwebTweet = w.document.getElementById('xweb-tweet');
    assert.equal(classicTweet.querySelectorAll('.jy-tg-btn').length, 0);
    assert.equal(xwebTweet.querySelectorAll('.jy-tg-btn').length, 0);

    const classicPhoto = w.document.createElement('div');
    classicPhoto.setAttribute('data-testid', 'tweetPhoto');
    classicPhoto.innerHTML = '<img src="https://pbs.twimg.com/media/LAZY1?format=jpg" />';
    classicTweet.querySelector('.media-slot').appendChild(classicPhoto);

    const xwebWrapper = w.document.createElement('div');
    xwebWrapper.innerHTML =
      '<a data-engagement-action="media" href="/alice/status/42/photo/1"><img src="https://pbs.twimg.com/media/LAZY2?format=jpg" /></a>';
    xwebTweet.querySelector('.media-slot').appendChild(xwebWrapper);

    await tick();

    assert.equal(classicTweet.querySelectorAll('.jy-tg-btn').length, 1);
    assert.equal(xwebTweet.querySelectorAll('.jy-tg-btn').length, 1);
    assert.equal(classicTweet.querySelectorAll('.tm-screenshot-btn').length, 1);
    assert.equal(xwebTweet.querySelectorAll('.tm-screenshot-btn').length, 1);
  } finally {
    dom.window.close();
  }
});

test('X Enhancement Suite invalidates WeakSet cache when toggling telegramOnlyWithPhoto via settings', () => {
  const { dom, w, menus } = bootSuite(
    `
      <article id="text-tweet"><span>text only</span><div role="group"></div></article>
      <article id="photo-tweet"><div data-testid="tweetPhoto"><img src="https://pbs.twimg.com/media/P1.jpg" /></div><div role="group"></div></article>
    `,
    {
      screenshotButton: true,
      telegramBotButton: true,
      telegramOnlyWithPhoto: true,
    },
  );
  try {
    const textTweet = w.document.getElementById('text-tweet');
    const photoTweet = w.document.getElementById('photo-tweet');
    assert.equal(textTweet.querySelectorAll('.jy-tg-btn').length, 0);
    assert.equal(photoTweet.querySelectorAll('.jy-tg-btn').length, 1);

    // Disable telegramOnlyWithPhoto via settings modal -> syncActionBarsWithConfig resets WeakSet
    menus.get('⚙️ X 综合增强套件设置')();
    const checkbox = w.document.querySelector('#x-suite-settings-dialog input[data-key="telegramOnlyWithPhoto"]');
    assert.equal(checkbox.checked, true);
    checkbox.checked = false;
    w.document.querySelector('#x-suite-settings-dialog button[data-action="save"]').click();

    assert.equal(textTweet.querySelectorAll('.jy-tg-btn').length, 1);
    assert.equal(photoTweet.querySelectorAll('.jy-tg-btn').length, 1);

    // Re-enable telegramOnlyWithPhoto -> removes TG button from text-only tweet
    menus.get('⚙️ X 综合增强套件设置')();
    const checkboxAgain = w.document.querySelector('#x-suite-settings-dialog input[data-key="telegramOnlyWithPhoto"]');
    checkboxAgain.checked = true;
    w.document.querySelector('#x-suite-settings-dialog button[data-action="save"]').click();

    assert.equal(textTweet.querySelectorAll('.jy-tg-btn').length, 0);
    assert.equal(photoTweet.querySelectorAll('.jy-tg-btn').length, 1);
  } finally {
    dom.window.close();
  }
});

test('X Enhancement Suite enhances articles whose action bar mounts late and coalesces flushes via rAF when visible', async () => {
  const { dom, w } = bootSuite('<main id="feed"></main>', {
    screenshotButton: true,
    telegramBotButton: true,
    telegramOnlyWithPhoto: false,
  });
  try {
    Object.defineProperty(w.document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    const rafCallbacks = [];
    w.requestAnimationFrame = (cb) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    };

    const feed = w.document.getElementById('feed');
    const article = w.document.createElement('article');
    article.innerHTML = '<span>shell without action bar</span>';
    feed.appendChild(article);

    // Allow MutationObserver microtask to enqueue the article and schedule a single rAF
    await Promise.resolve();
    assert.equal(rafCallbacks.length, 1);
    assert.equal(article.querySelectorAll('.tm-screenshot-btn').length, 0);

    // Flush rAF: findPrimaryActionGroup returns null, so article must NOT be marked complete
    rafCallbacks.shift()();
    assert.equal(article.querySelectorAll('.tm-screenshot-btn').length, 0);

    // Late-mount the action bar plus an extra sibling in the same turn -> single coalesced rAF
    const group = w.document.createElement('div');
    group.setAttribute('role', 'group');
    const extra = w.document.createElement('span');
    article.appendChild(group);
    article.appendChild(extra);

    await Promise.resolve();
    assert.equal(rafCallbacks.length, 1);

    rafCallbacks.shift()();
    assert.equal(article.querySelectorAll('.tm-screenshot-btn').length, 1);
    assert.equal(article.querySelectorAll('.jy-tg-btn').length, 1);
  } finally {
    dom.window.close();
  }
});

test('X Enhancement Suite settings modal uses plain Chinese labels without DOM or CSS jargon', () => {
  const { dom, w, menus } = bootSuite('<main></main>');
  try {
    menus.get('⚙️ X 综合增强套件设置')();
    const dialog = w.document.getElementById('x-suite-settings-dialog');
    assert.ok(dialog);
    const layoutText = dialog.querySelector('fieldset.x-suite-layout').textContent;
    for (const jargon of ['primaryColumn', 'Force Left', 'sidebarColumn', 'banner', 'tweetText']) {
      assert.equal(layoutText.includes(jargon), false, `Layout labels should not contain ${jargon}`);
    }
    assert.match(layoutText, /加宽时间线主列/);
    assert.match(layoutText, /时间线页面靠左显示/);
    assert.match(layoutText, /隐藏右侧栏/);
    assert.match(layoutText, /隐藏左侧导航栏/);
    assert.match(layoutText, /隐藏推文正文/);
  } finally {
    dom.window.close();
  }
});

test('X Enhancement Suite settings modal synchronizes dependent controls on open and change', () => {
  const { dom, w, menus } = bootSuite('<main></main>', {
    widenTimeline: false,
    forceLeft: false,
    screenshotButton: true,
    screenshotBackground: 'none',
    screenshotFormat: 'png',
    telegramBotButton: false,
  });
  try {
    menus.get('⚙️ X 综合增强套件设置')();
    const dialog = w.document.getElementById('x-suite-settings-dialog');
    const widenCb = dialog.querySelector('[data-key="widenTimeline"]');
    const primaryWidth = dialog.querySelector('[data-key="primaryColumnMaxWidth"]');
    const forceLeftCb = dialog.querySelector('[data-key="forceLeft"]');
    const forceLeftWidth = dialog.querySelector('[data-key="forceLeftWidth"]');
    const shotCb = dialog.querySelector('[data-key="screenshotButton"]');
    const bgRadios = Array.from(dialog.querySelectorAll('input[type="radio"][data-key="screenshotBackground"]'));
    const footerCb = dialog.querySelector('[data-key="screenshotFooter"]');
    const footerNote = dialog.querySelector('[data-helper-for="screenshotFooter"]');
    const scaleSelect = dialog.querySelector('[data-key="screenshotScale"]');
    const formatSelect = dialog.querySelector('[data-key="screenshotFormat"]');
    const qualityRange = dialog.querySelector('[data-key="screenshotQuality"]');
    const tgCb = dialog.querySelector('[data-key="telegramBotButton"]');
    const tgPhotoCb = dialog.querySelector('[data-key="telegramOnlyWithPhoto"]');

    // Initial state on open
    assert.equal(primaryWidth.disabled, true);
    assert.equal(forceLeftWidth.disabled, true);
    assert.equal(footerCb.disabled, true);
    assert.equal(footerNote.hidden, false);
    assert.equal(qualityRange.disabled, true);
    assert.equal(tgPhotoCb.disabled, true);

    // Enabling parent checkboxes enables child inputs
    widenCb.checked = true;
    widenCb.dispatchEvent(new w.Event('change', { bubbles: true }));
    assert.equal(primaryWidth.disabled, false);

    forceLeftCb.checked = true;
    forceLeftCb.dispatchEvent(new w.Event('change', { bubbles: true }));
    assert.equal(forceLeftWidth.disabled, false);

    tgCb.checked = true;
    tgCb.dispatchEvent(new w.Event('change', { bubbles: true }));
    assert.equal(tgPhotoCb.disabled, false);

    // Switching background from none to x-gradient enables footer and hides helper note
    const gradRadio = bgRadios.find((r) => r.value === 'x-gradient');
    gradRadio.checked = true;
    gradRadio.dispatchEvent(new w.Event('change', { bubbles: true }));
    assert.equal(footerCb.disabled, false);
    assert.equal(footerNote.hidden, true);

    // Switching format from png to jpeg enables quality slider
    formatSelect.value = 'jpeg';
    formatSelect.dispatchEvent(new w.Event('change', { bubbles: true }));
    assert.equal(qualityRange.disabled, false);

    // Disabling screenshotButton disables all screenshot child controls
    shotCb.checked = false;
    shotCb.dispatchEvent(new w.Event('change', { bubbles: true }));
    assert.equal(bgRadios.every((r) => r.disabled), true);
    assert.equal(footerCb.disabled, true);
    assert.equal(footerNote.hidden, true);
    assert.equal(scaleSelect.disabled, true);
    assert.equal(formatSelect.disabled, true);
    assert.equal(qualityRange.disabled, true);
  } finally {
    dom.window.close();
  }
});

test('X Enhancement Suite settings modal validates width units inline and blocks invalid save', () => {
  const { dom, w, store, menus } = bootSuite('<main></main>', {
    widenTimeline: true,
    primaryColumnMaxWidth: '760px',
    forceLeft: false,
    forceLeftWidth: 'invalid-while-disabled',
  });
  try {
    menus.get('⚙️ X 综合增强套件设置')();
    const dialog = w.document.getElementById('x-suite-settings-dialog');
    const primaryWidth = dialog.querySelector('[data-key="primaryColumnMaxWidth"]');
    const primaryErr = dialog.querySelector('[data-error-for="primaryColumnMaxWidth"]');
    const saveBtn = dialog.querySelector('button[data-action="save"]');

    assert.match(primaryWidth.getAttribute('placeholder') || '', /px/);

    // Invalid bare number blocks save
    primaryWidth.value = '800';
    primaryWidth.dispatchEvent(new w.Event('input', { bubbles: true }));
    assert.equal(primaryWidth.getAttribute('aria-invalid'), 'true');
    assert.equal(primaryErr.hidden, false);
    assert.match(primaryErr.textContent, /px/);
    assert.match(primaryErr.textContent, /vw/);

    saveBtn.click();
    assert.ok(w.document.getElementById('x-suite-settings-dialog'), 'Dialog should stay open on validation error');
    assert.equal(store.get('x_suite_config_v1').primaryColumnMaxWidth, '760px');

    // Fixing value clears error and allows save (inactive forceLeftWidth does not block)
    primaryWidth.value = '800px';
    primaryWidth.dispatchEvent(new w.Event('input', { bubbles: true }));
    assert.equal(primaryWidth.getAttribute('aria-invalid'), null);
    assert.equal(primaryErr.hidden, true);

    saveBtn.click();
    assert.equal(w.document.getElementById('x-suite-settings-dialog'), null);
    assert.equal(store.get('x_suite_config_v1').primaryColumnMaxWidth, '800px');
  } finally {
    dom.window.close();
  }
});

test('X Enhancement Suite contains zero window.alert or window.prompt calls', () => {
  assert.doesNotMatch(suiteSource, /\bwindow\.(?:alert|prompt)\s*\(/);
  assert.doesNotMatch(suiteSource, /\bpromptBotConfig\b/);
});

test('X Enhancement Suite embeds masked Telegram Bot credentials with HTTPS validation and focus routing', () => {
  const { dom, w, store, menus } = bootSuite('<main></main>');
  try {
    // Opening from Tampermonkey menu focuses Worker URL input
    const openBotMenu = menus.get('✈️ 配置镜屿 TG Bot 参数');
    assert.equal(typeof openBotMenu, 'function');
    openBotMenu();

    const overlay = w.document.querySelector('#x-suite-settings-overlay');
    const dialog = w.document.querySelector('#x-suite-settings-dialog');
    assert.ok(overlay);
    assert.ok(dialog);
    assert.equal(overlay.getAttribute('data-rx-ignore'), '1');
    assert.equal(overlay.getAttribute('data-screenshot-ignore'), '1');

    const urlInput = dialog.querySelector('[data-bot-key="botBaseUrl"]');
    const tokenInput = dialog.querySelector('[data-bot-key="botToken"]');
    const toggleBtn = dialog.querySelector('button[data-action="toggle-bot-token"]');
    const validationEl = dialog.querySelector('[data-bot-validation]');
    const saveBtn = dialog.querySelector('button[data-action="save"]');

    assert.equal(w.document.activeElement, urlInput);
    assert.equal(tokenInput.type, 'password');

    // Visibility toggle reveals and re-masks token
    toggleBtn.click();
    assert.equal(tokenInput.type, 'text');
    assert.equal(toggleBtn.getAttribute('aria-pressed'), 'true');
    toggleBtn.click();
    assert.equal(tokenInput.type, 'password');
    assert.equal(toggleBtn.getAttribute('aria-pressed'), 'false');

    // Rejects non-HTTPS Worker URL inline without closing dialog
    urlInput.value = 'http://insecure.example.com';
    tokenInput.value = 'mi_tag_secret';
    saveBtn.click();
    assert.equal(overlay.isConnected, true);
    assert.match(validationEl.textContent, /HTTPS/);
    assert.equal(urlInput.getAttribute('aria-invalid'), 'true');
    assert.equal(store.get('botBaseUrl'), undefined);

    // Rejects empty token inline without closing dialog
    urlInput.value = 'https://bot.example.workers.dev/';
    tokenInput.value = '   ';
    saveBtn.click();
    assert.equal(overlay.isConnected, true);
    assert.match(validationEl.textContent, /Token/);
    assert.equal(tokenInput.getAttribute('aria-invalid'), 'true');

    // Saves valid HTTPS URL (trimmed) and token, shows success toast
    tokenInput.value = 'mi_tag_valid_123';
    saveBtn.click();
    assert.equal(overlay.isConnected, false);
    assert.equal(store.get('botBaseUrl'), 'https://bot.example.workers.dev');
    assert.equal(store.get('botToken'), 'mi_tag_valid_123');

    const toast = w.document.querySelector('#x-suite-toast');
    assert.ok(toast);
    assert.equal(toast.dataset.type, 'success');
    assert.equal(toast.getAttribute('role'), 'status');
    assert.equal(toast.getAttribute('aria-live'), 'polite');
    assert.equal(toast.getAttribute('data-rx-ignore'), '1');
    assert.equal(toast.getAttribute('data-screenshot-ignore'), '1');

    // Clicking "配置 TG Bot 凭据" inside Settings dialog focuses credential section (token when URL is set)
    menus.get('⚙️ X 综合增强套件设置')();
    const reopenedDialog = w.document.querySelector('#x-suite-settings-dialog');
    reopenedDialog.querySelector('button[data-action="tg-cred"]').click();
    assert.equal(w.document.activeElement, reopenedDialog.querySelector('[data-bot-key="botToken"]'));
  } finally {
    dom.window.close();
  }
});

test('X Enhancement Suite settings modal uses range slider for screenshotQuality with live value label', () => {
  const { dom, w, store, menus } = bootSuite('<main></main>', {
    screenshotFormat: 'jpeg',
    screenshotQuality: 85,
  });
  try {
    menus.get('⚙️ X 综合增强套件设置')();
    const dialog = w.document.getElementById('x-suite-settings-dialog');
    const range = dialog.querySelector('[data-key="screenshotQuality"]');
    const valueLabel = dialog.querySelector('[data-quality-value]');

    assert.equal(range.type, 'range');
    assert.equal(range.min, '50');
    assert.equal(range.max, '100');
    assert.equal(range.value, '85');
    assert.equal(valueLabel.textContent, '85');

    range.value = '95';
    range.dispatchEvent(new w.Event('input', { bubbles: true }));
    assert.equal(valueLabel.textContent, '95');

    dialog.querySelector('button[data-action="save"]').click();
    assert.equal(store.get('x_suite_config_v1').screenshotQuality, 95);
  } finally {
    dom.window.close();
  }
});

test('X Enhancement Suite resets Telegram button to idle on setup cancel and sends tweet on save', async () => {
  const { dom, w, store } = bootSuite(
    `<article>
      <div data-testid="User-Name"><a href="/alice/status/123456"><time>1m</time></a></div>
      <div role="group"></div>
    </article>`,
    { screenshotButton: false, telegramBotButton: true, telegramOnlyWithPhoto: false },
  );
  const xhrCalls = [];
  w.GM_xmlhttpRequest = (opts) => {
    xhrCalls.push(opts);
    opts.onload({ status: 200, responseText: 'ok' });
  };
  try {
    const tgBtn = w.document.querySelector('.jy-tg-btn');
    assert.ok(tgBtn);

    // 1. Click while unconfigured -> opens settings dialog; closing resets to idle without error state or error toast
    tgBtn.click();
    await tick();
    assert.ok(w.document.querySelector('#x-suite-settings-dialog'));
    assert.equal(tgBtn.dataset.state, 'loading');

    w.document.querySelector('#x-suite-settings-dialog button[data-action="close"]').click();
    await tick();
    assert.equal(w.document.querySelector('#x-suite-settings-dialog'), null);
    assert.equal(tgBtn.dataset.state, undefined);
    assert.equal(w.document.querySelector('#x-suite-toast'), null);
    assert.equal(xhrCalls.length, 0);

    // 2. Click again -> save valid credentials -> sends tweet and transitions to done + success toast
    tgBtn.click();
    await tick();
    const dialog = w.document.querySelector('#x-suite-settings-dialog');
    assert.ok(dialog);
    dialog.querySelector('[data-bot-key="botBaseUrl"]').value = 'https://tg-worker.example.workers.dev';
    dialog.querySelector('[data-bot-key="botToken"]').value = 'mi_tag_fresh';
    dialog.querySelector('button[data-action="save"]').click();
    await tick();

    assert.equal(store.get('botBaseUrl'), 'https://tg-worker.example.workers.dev');
    assert.equal(store.get('botToken'), 'mi_tag_fresh');
    assert.equal(xhrCalls.length, 1);
    assert.equal(tgBtn.dataset.state, 'done');
    const toast = w.document.querySelector('#x-suite-toast');
    assert.ok(toast);
    assert.equal(toast.dataset.type, 'success');
    assert.match(toast.textContent, /已推送至 Telegram Bot/);
  } finally {
    dom.window.close();
  }
});

test('X Enhancement Suite settings modal requires two-step inline confirmation before resetting', () => {
  const { dom, w, store, menus } = bootSuite('<main></main>', {
    primaryColumnMaxWidth: '880px',
    hideSidebar: true,
  });
  try {
    menus.get('⚙️ X 综合增强套件设置')();
    const dialog = w.document.getElementById('x-suite-settings-dialog');
    const resetBtn = dialog.querySelector('button[data-action="reset"]');
    const confirmBar = dialog.querySelector('[data-reset-confirm]');
    const confirmBtn = dialog.querySelector('button[data-action="reset-confirm"]');
    const cancelBtn = dialog.querySelector('button[data-action="reset-cancel"]');

    assert.equal(confirmBar.hidden, true);

    // First click reveals inline confirmation without overwriting config
    resetBtn.click();
    assert.equal(confirmBar.hidden, false);
    assert.equal(store.get('x_suite_config_v1').primaryColumnMaxWidth, '880px');
    assert.equal(store.get('x_suite_config_v1').hideSidebar, true);

    // Cancel hides confirmation without resetting
    cancelBtn.click();
    assert.equal(confirmBar.hidden, true);
    assert.equal(store.get('x_suite_config_v1').primaryColumnMaxWidth, '880px');

    // Confirm resets config to defaults and closes dialog
    resetBtn.click();
    confirmBtn.click();
    assert.equal(w.document.getElementById('x-suite-settings-dialog'), null);
    assert.equal(store.get('x_suite_config_v1').primaryColumnMaxWidth, '760px');
    assert.equal(store.get('x_suite_config_v1').hideSidebar, false);
  } finally {
    dom.window.close();
  }
});

test('X Enhancement Suite shows actionable 401 Reconfigure toast that opens Bot credential inputs', async () => {
  const { dom, w, store } = bootSuite(
    `<article>
      <div data-testid="User-Name"><a href="/alice/status/777777"><time>1m</time></a></div>
      <div role="group"></div>
    </article>`,
    { screenshotButton: false, telegramBotButton: true, telegramOnlyWithPhoto: false },
  );
  store.set('botBaseUrl', 'https://tg-worker.example.workers.dev');
  store.set('botToken', 'expired_tok');
  w.console.error = () => {};
  w.GM_xmlhttpRequest = (opts) => {
    opts.onload({ status: 401, responseText: 'Unauthorized' });
  };
  try {
    const tgBtn = w.document.querySelector('.jy-tg-btn');
    tgBtn.click();
    await tick();

    assert.equal(tgBtn.dataset.state, 'error');
    const toast = w.document.querySelector('#x-suite-toast');
    assert.ok(toast);
    assert.equal(toast.dataset.type, 'error');
    assert.equal(toast.getAttribute('role'), 'status');
    assert.equal(toast.getAttribute('aria-live'), 'polite');
    assert.match(toast.textContent, /401/);

    const actionBtn = toast.querySelector('.x-suite-toast-action');
    assert.ok(actionBtn);
    assert.equal(actionBtn.textContent, '重新配置');

    actionBtn.click();
    const dialog = w.document.querySelector('#x-suite-settings-dialog');
    assert.ok(dialog);
    assert.equal(w.document.activeElement, dialog.querySelector('[data-bot-key="botToken"]'));
  } finally {
    dom.window.close();
  }
});

test('X Enhancement Suite transitions screenshot button through loading/done/error states with completion and Retry toasts', async () => {
  const dom = new JSDOM(
    `<!doctype html><html><head></head><body style="background-color: rgb(21, 32, 43)">
      <article style="background-color: transparent">
        <div data-testid="tweetText">Screenshot feedback test</div>
        <div role="group"></div>
      </article>
    </body></html>`,
    { url: 'https://x.com/home', runScripts: 'outside-only' },
  );
  const w = dom.window;
  let attempts = 0;
  let releasePending = null;
  let shouldFail = true;
  w.console.warn = () => {};
  w.console.error = () => {};
  w.GM_getValue = (_k, fallback) => fallback;
  w.GM_setValue = () => {};
  w.GM_registerMenuCommand = () => {};
  w.URL.createObjectURL = () => 'blob:mock';
  w.URL.revokeObjectURL = () => {};
  w.HTMLCanvasElement.prototype.getContext = () => createMockCanvasContext();
  w.HTMLCanvasElement.prototype.toBlob = (cb, mime) => cb(new w.Blob(['ok'], { type: mime }));
  w.HTMLAnchorElement.prototype.click = () => {};
  Object.defineProperty(w.HTMLImageElement.prototype, 'complete', { value: true, configurable: true });
  w.html2canvas = () => {
    attempts += 1;
    if (shouldFail) {
      return Promise.reject(new Error('Renderer temporarily unavailable'));
    }
    return new Promise((resolve) => {
      releasePending = () => resolve(w.document.createElement('canvas'));
    });
  };

  try {
    w.eval(botClientSource);
    w.eval(suiteSource);
    const shotBtn = w.document.querySelector('.tm-screenshot-btn');
    assert.ok(shotBtn);

    // 1. Failure shows error state and actionable Retry toast
    shotBtn.click();
    await tick();
    assert.equal(attempts, 1);
    assert.equal(shotBtn.dataset.state, 'error');
    const errToast = w.document.querySelector('#x-suite-toast');
    assert.ok(errToast);
    assert.equal(errToast.dataset.type, 'error');
    assert.match(errToast.textContent, /Renderer temporarily unavailable/);
    const retryBtn = errToast.querySelector('.x-suite-toast-action');
    assert.ok(retryBtn);
    assert.equal(retryBtn.textContent, '重试');

    // 2. Clicking Retry enters loading state, then done state + preview modal + Download completion toast
    shouldFail = false;
    retryBtn.click();
    await tick();
    assert.equal(attempts, 2);
    assert.equal(shotBtn.dataset.state, 'loading');
    assert.ok(typeof releasePending === 'function');

    releasePending();
    await tick();
    assert.equal(shotBtn.dataset.state, 'done');
    const previewOverlay = w.document.querySelector('#x-suite-preview-overlay');
    assert.ok(previewOverlay, 'Preview modal should open after Retry succeeds');
    previewOverlay.querySelector('button[data-action="download"]').click();
    const okToast = w.document.querySelector('#x-suite-toast');
    assert.ok(okToast);
    assert.equal(okToast.dataset.type, 'success');
    assert.match(okToast.textContent, /推文截图已保存/);
  } finally {
    dom.window.close();
  }
});

test('X Enhancement Suite defines Minimal Reading Mode ::before state labels for both screenshot and TG buttons', () => {
  const { dom, w } = bootSuite('<main></main>', {
    screenshotButton: true,
    telegramBotButton: true,
  });
  try {
    const css = w.document.querySelector('#x-suite-style').textContent;
    const min = ':root:is\\(\\[data-rx\\], \\[data-x-minimal-active="1"\\]\\)';
    assert.match(css, new RegExp(`${min}\\s+\\.tm-screenshot-btn\\[data-state="loading"\\]::before\\s*\\{\\s*content:\\s*'截图中\\.\\.\\.'`));
    assert.match(css, new RegExp(`${min}\\s+\\.tm-screenshot-btn\\[data-state="done"\\]::before\\s*\\{\\s*content:\\s*'已截图'`));
    assert.match(css, new RegExp(`${min}\\s+\\.tm-screenshot-btn\\[data-state="error"\\]::before\\s*\\{\\s*content:\\s*'截图失败'`));
    assert.match(css, new RegExp(`${min}\\s+\\.jy-tg-btn\\[data-state="loading"\\]::before\\s*\\{\\s*content:\\s*'推送中\\.\\.\\.'`));
    assert.match(css, new RegExp(`${min}\\s+\\.jy-tg-btn\\[data-state="done"\\]::before\\s*\\{\\s*content:\\s*'已发TG'`));
    assert.match(css, new RegExp(`${min}\\s+\\.jy-tg-btn\\[data-state="error"\\]::before\\s*\\{\\s*content:\\s*'发送失败'`));
  } finally {
    dom.window.close();
  }
});

test('X Enhancement Suite settings modal provides ARIA dialog semantics, focus trap, Escape close, and focus restoration', () => {
  const { dom, w, menus } = bootSuite('<main><button id="trigger-btn">Open</button></main>');
  try {
    const trigger = w.document.getElementById('trigger-btn');
    trigger.focus();
    assert.equal(w.document.activeElement, trigger);

    menus.get('⚙️ X 综合增强套件设置')();
    const dialog = w.document.getElementById('x-suite-settings-dialog');
    assert.equal(dialog.getAttribute('role'), 'dialog');
    assert.equal(dialog.getAttribute('aria-modal'), 'true');
    const titleId = dialog.getAttribute('aria-labelledby');
    assert.ok(titleId);
    assert.match(w.document.getElementById(titleId).textContent, /X Enhancement Suite 设置/);
    assert.equal(dialog.contains(w.document.activeElement), true);

    // Shift+Tab from first focusable wraps to last focusable
    const focusables = Array.from(
      dialog.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled)'),
    ).filter((el) => !el.hidden && !el.closest('[hidden]') && !el.closest('fieldset:disabled'));
    assert.ok(focusables.length >= 2);
    focusables[0].focus();
    w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
    assert.equal(w.document.activeElement, focusables[focusables.length - 1]);

    // Tab from last focusable wraps to first focusable
    w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    assert.equal(w.document.activeElement, focusables[0]);

    // Escape closes modal and restores focus to trigger
    w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    assert.equal(w.document.getElementById('x-suite-settings-dialog'), null);
    assert.equal(w.document.activeElement, trigger);
  } finally {
    dom.window.close();
  }
});

test('X Enhancement Suite settings modal adapts theme to light and dark page backgrounds', () => {
  const lightBoot = bootSuite('<main></main>');
  try {
    lightBoot.w.document.body.style.backgroundColor = 'rgb(255, 255, 255)';
    lightBoot.menus.get('⚙️ X 综合增强套件设置')();
    const lightDialog = lightBoot.w.document.getElementById('x-suite-settings-dialog');
    assert.equal(lightDialog.dataset.theme, 'light');
    const css = lightBoot.w.document.getElementById('x-suite-style').textContent;
    assert.match(css, /#x-suite-settings-dialog\[data-theme="light"\][\s\S]*--xs-bg:\s*#ffffff/);
    assert.match(css, /#x-suite-settings-dialog\[data-theme="light"\][\s\S]*--xs-text:\s*#0f1419/);
  } finally {
    lightBoot.dom.window.close();
  }

  const darkBoot = bootSuite('<main></main>');
  try {
    darkBoot.w.document.body.style.backgroundColor = 'rgb(21, 32, 43)';
    darkBoot.menus.get('⚙️ X 综合增强套件设置')();
    const darkDialog = darkBoot.w.document.getElementById('x-suite-settings-dialog');
    assert.equal(darkDialog.dataset.theme, 'dark');
  } finally {
    darkBoot.dom.window.close();
  }
});
