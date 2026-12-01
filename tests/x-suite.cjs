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
  if (configOverride) store.set('x_suite_config_v1', configOverride);

  w.GM_getValue = (k, fallback) => (store.has(k) ? store.get(k) : fallback);
  w.GM_setValue = (k, v) => store.set(k, v);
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

  w.eval(suiteSource);
  return { dom, w, store };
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
