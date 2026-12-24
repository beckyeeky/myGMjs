'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'Twitter X Original Image Links.user.js'), 'utf8');

const tick = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));

function bootOrigImages(html, { url = 'https://x.com/home', fetchImpl = null } = {}) {
  const dom = new JSDOM(`<!doctype html><html><head></head><body>${html}</body></html>`, {
    url,
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  });
  const w = dom.window;
  const opened = [];
  w.open = (target, name, features) => {
    opened.push({ target, name, features });
    return null;
  };
  w.fetch =
    fetchImpl ||
    (async () => ({
      ok: false,
      status: 404,
    }));
  w.eval(source);
  return { dom, w, opened };
}

test('Twitter X Original Image Links preserves AGPL metadata, @grant none, and pro.x.com matches', () => {
  assert.match(source, /\/\/ @license\s+AGPL-3\.0-or-later/);
  assert.match(source, /\/\/ @author\s+marp; beckyeeky compatibility update/);
  assert.match(source, /\/\/ @source\s+https:\/\/greasyfork\.org\/scripts\/376120/);
  assert.match(source, /\/\/ @grant\s+none/);
  assert.match(source, /\/\/ @match\s+https:\/\/x\.com\/\*/);
  assert.match(source, /\/\/ @match\s+https:\/\/pro\.x\.com\/\*/);
  assert.match(source, /\/\/ @match\s+https:\/\/pro\.twitter\.com\/\*/);
  assert.match(source, /\/\/ @match\s+https:\/\/pbs\.twimg\.com\/media\/\*/);
});

test('processes both classic tweetPhoto and x-web photo links without tweetPhoto', () => {
  const { dom, w, opened } = bootOrigImages(`
    <article id="classic">
      <a id="classic-link" href="/alice/status/11111/photo/1">
        <div data-testid="tweetPhoto">
          <div id="classic-bg" style="background-image: url('https://pbs.twimg.com/media/CLASSIC?format=jpg&name=small')"></div>
          <img id="classic-img" src="https://pbs.twimg.com/media/CLASSIC?format=jpg&name=small" />
        </div>
      </a>
    </article>
    <div role="link" data-href="/bob/status/22222">
      <article id="xweb">
        <a id="xweb-link" data-engagement-action="media" href="/bob/status/22222/photo/1">
          <img id="xweb-img" src="https://pbs.twimg.com/media/XWEBIMG?format=png&name=large" />
        </a>
        <a id="card-link" href="https://example.com/article">
          <img id="card-img" src="https://pbs.twimg.com/media/CARDART?format=jpg&name=small" />
        </a>
        <a id="avatar-link" href="/bob">
          <img id="avatar-img" src="https://pbs.twimg.com/profile_images/1/avatar_normal.jpg" />
        </a>
      </article>
    </div>
  `);
  try {
    const classicLink = w.document.getElementById('classic-link');
    const xwebLink = w.document.getElementById('xweb-link');
    const cardLink = w.document.getElementById('card-link');
    const avatarLink = w.document.getElementById('avatar-link');

    assert.equal(
      classicLink.getAttribute('data-x-orig-image-url'),
      'https://pbs.twimg.com/media/CLASSIC?format=jpg&name=4096x4096',
    );
    assert.equal(w.document.getElementById('classic-img').style.getPropertyValue('object-fit'), 'contain');
    assert.equal(w.document.getElementById('classic-bg').style.getPropertyValue('background-size'), 'contain');

    assert.equal(
      xwebLink.getAttribute('data-x-orig-image-url'),
      'https://pbs.twimg.com/media/XWEBIMG?format=png&name=4096x4096',
    );
    assert.equal(w.document.getElementById('xweb-img').style.getPropertyValue('object-fit'), 'contain');

    // Non-photo card artwork and avatars remain untouched.
    assert.equal(cardLink.hasAttribute('data-x-orig-image-url'), false);
    assert.equal(avatarLink.hasAttribute('data-x-orig-image-url'), false);

    // Middle-click (auxclick button=1) opens original image in a new tab.
    w.document.getElementById('xweb-img').dispatchEvent(new w.MouseEvent('auxclick', { bubbles: true, button: 1 }));
    assert.equal(opened.length, 1);
    assert.equal(opened[0].target, 'https://pbs.twimg.com/media/XWEBIMG?format=png&name=4096x4096');
  } finally {
    dom.window.close();
  }
});

test('probes webp media on x-web and upgrades data-x-orig-image-url to native png', async () => {
  const probed = [];
  const { dom, w } = bootOrigImages(
    `
      <article>
        <a id="webp-link" data-engagement-action="media" href="/carol/status/33333/photo/1">
          <img src="https://pbs.twimg.com/media/WEBP123?format=webp&name=medium" />
        </a>
      </article>
    `,
    {
      fetchImpl: async (href) => {
        probed.push(href);
        return { ok: href.includes('format=png'), status: href.includes('format=png') ? 200 : 404 };
      },
    },
  );
  try {
    await tick(30);
    const link = w.document.getElementById('webp-link');
    assert.equal(
      link.getAttribute('data-x-orig-image-url'),
      'https://pbs.twimg.com/media/WEBP123?format=png&name=4096x4096',
    );
    assert.equal(probed.length, 2);
  } finally {
    dom.window.close();
  }
});
