'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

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

test('X Enhancement Suite falls back to iframe-free SVG foreignObject when html2canvas throws SecurityError', async () => {
  const dom = new JSDOM(
    `<!doctype html><html><head></head><body style="background-color: rgb(21, 32, 43)">
      <article style="background-color: transparent">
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
  let downloadedHref = null;
  let downloadedName = null;
  let blobMime = null;
  let blobQuality = null;
  const fetchedUrls = [];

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
  const gradStops = [];
  w.HTMLCanvasElement.prototype.getContext = () => ({
    save() {},
    restore() {},
    beginPath() {},
    rect() {},
    roundRect() {},
    clip() {},
    fill() {},
    stroke() {},
    scale() {},
    fillRect() {},
    createLinearGradient() {
      return {
        addColorStop(stop, color) {
          gradStops.push([stop, color]);
        },
      };
    },
    drawImage(src) {
      if (src && typeof src.src === 'string' && src.src.startsWith('data:image/svg+xml')) {
        downloadedHref = src.src;
      }
    },
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    shadowColor: '',
    shadowBlur: 0,
    shadowOffsetY: 0,
  });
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
    w.eval(suiteSource);
    w.document.querySelector('.tm-screenshot-btn').click();
    await new Promise((resolve) => setTimeout(resolve, 40));

    assert.equal(alerted, null);
    assert.deepEqual(fetchedUrls, ['https://pbs.twimg.com/media/SAMPLE?format=jpg&name=small']);
    assert.equal(blobMime, 'image/jpeg');
    assert.equal(blobQuality, 0.9);
    assert.match(downloadedName || '', /^tweet-\d+\.jpg$/);
    assert.deepEqual(gradStops, [
      [0, '#0f233c'],
      [0.52, '#1b365d'],
      [1, '#234e70'],
    ]);
    assert.ok(downloadedHref && downloadedHref.startsWith('data:image/svg+xml;charset=utf-8,'));
    const decodedSvg = decodeURIComponent(downloadedHref.split(',')[1]);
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
  let svgData = null;
  const gradStops = [];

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
  w.HTMLCanvasElement.prototype.getContext = () => ({
    save() {},
    restore() {},
    beginPath() {},
    rect() {},
    roundRect() {},
    clip() {},
    fill() {},
    stroke() {},
    scale() {},
    fillRect() {},
    createLinearGradient() {
      return {
        addColorStop(stop, color) {
          gradStops.push([stop, color]);
        },
      };
    },
    drawImage(src) {
      if (src && typeof src.src === 'string' && src.src.startsWith('data:image/svg+xml')) {
        svgData = decodeURIComponent(src.src.split(',')[1]);
      }
    },
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    shadowColor: '',
    shadowBlur: 0,
    shadowOffsetY: 0,
  });
  w.HTMLCanvasElement.prototype.toBlob = (cb, mime) => cb(new w.Blob(['ok'], { type: mime }));
  w.HTMLAnchorElement.prototype.click = () => {};
  w.html2canvas = async () => {
    throw new w.DOMException('The operation is insecure.', 'SecurityError');
  };

  try {
    w.eval(suiteSource);
    w.document.querySelector('.tm-screenshot-btn').click();
    await new Promise((resolve) => setTimeout(resolve, 40));

    assert.ok(svgData);
    assert.match(svgData, new RegExp(`background:\\s*${expectedCardBg.replace(/[()]/g, '\\$&')}`));
    assert.doesNotMatch(svgData, /0\.03/);
    assert.equal(gradStops[0]?.[1], expectedFirstStop);
  } finally {
    dom.window.close();
  }
}

test('X Enhancement Suite ignores light-mode hover tint rgba(0, 0, 0, 0.03) and uses light backdrop', async () => {
  await runHoverTintScreenshotCase(
    'rgb(255, 255, 255)',
    'rgba(0, 0, 0, 0.03)',
    'rgb(255, 255, 255)',
    '#e8f4fd',
  );
});

test('X Enhancement Suite ignores dark-mode hover tint rgba(255, 255, 255, 0.03) and uses dark backdrop', async () => {
  await runHoverTintScreenshotCase(
    'rgb(0, 0, 0)',
    'rgba(255, 255, 255, 0.03)',
    'rgb(0, 0, 0)',
    '#0f233c',
  );
});

test('X Enhancement Suite hides bottom-right floating drawer buttons by default and respects toggle', () => {
  const defaultBoot = bootSuite('<div id="layers"><div data-testid="GrokDrawer"></div><div data-testid="chat-drawer-root"></div><div data-testid="BottomBar"></div></div>');
  try {
    const css = defaultBoot.w.document.querySelector('#x-suite-style').textContent;
    const ruleMatches = css.match(
      /\[data-testid="GrokDrawer"\],\s*\[data-testid="chat-drawer-root"\],\s*\[data-testid="DMDrawer"\]\s*\{\s*display:\s*none !important;\s*\}/g,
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
