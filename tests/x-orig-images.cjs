'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'Twitter X Original Image Links.user.js'), 'utf8');
const scriptSource = source;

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
    assert.equal(probed.length, 0, 'passive insertion must not emit HEAD requests');
    const link = w.document.getElementById('webp-link');
    link.dispatchEvent(new w.Event('pointerenter'));
    await tick(30);
    assert.equal(
      link.getAttribute('data-x-orig-image-url'),
      'https://pbs.twimg.com/media/WEBP123?format=png&name=4096x4096',
    );
    assert.equal(probed.length, 2);
  } finally {
    dom.window.close();
  }
});

function makeTweetPhotoHtml(mediaId, format, tweetId = 1000, photoIndex = 1) {
  const query = format ? `?format=${format}&name=small` : '?name=small';
  return `
    <article data-testid="tweet">
      <a href="/alice/status/${tweetId}/photo/${photoIndex}">
        <div data-testid="tweetPhoto">
          <div style="background-image: url('https://pbs.twimg.com/media/${mediaId}${query}')"></div>
          <img src="https://pbs.twimg.com/media/${mediaId}${query}" />
        </div>
      </a>
    </article>
  `;
}

function bootScript({ url = 'https://x.com/home', html = '<main></main>', fetchImpl } = {}) {
  const dom = new JSDOM(`<!doctype html><html><head></head><body>${html}</body></html>`, {
    url,
    runScripts: 'outside-only',
  });
  const w = dom.window;
  const requests = [];
  let inFlight = 0;
  let peakInFlight = 0;

  w.fetch = async (input, init = {}) => {
    const href = String(input);
    const method = (init && init.method) || 'GET';
    requests.push({ href, method, init });
    inFlight += 1;
    if (inFlight > peakInFlight) peakInFlight = inFlight;
    try {
      if (fetchImpl) {
        return await fetchImpl(href, init);
      }
      return { ok: href.includes('format=jpg') };
    } finally {
      inFlight -= 1;
    }
  };

  const opened = [];
  w.open = (...args) => {
    opened.push(args);
    return null;
  };

  w.eval(scriptSource);
  return {
    dom,
    w,
    requests,
    opened,
    getPeakInFlight: () => peakInFlight,
  };
}

test('passive DOM insertion of 50 and 100 WebP photos + 10 native JPG photos emits 0 HEAD requests while uncropping and setting fallback URLs', async () => {
  for (const webpCount of [50, 100]) {
    const { dom, w, requests } = bootScript();
    try {
      const main = w.document.querySelector('main');
      for (let i = 0; i < webpCount; i += 1) {
        const wrapper = w.document.createElement('div');
        wrapper.innerHTML = makeTweetPhotoHtml(`WEBP_${i}`, 'webp', 1000 + i);
        main.appendChild(wrapper.firstElementChild);
      }
      for (let i = 0; i < 10; i += 1) {
        const wrapper = w.document.createElement('div');
        wrapper.innerHTML = makeTweetPhotoHtml(`JPG_${i}`, 'jpg', 2000 + i);
        main.appendChild(wrapper.firstElementChild);
      }
      await tick(30);

      assert.equal(requests.length, 0, `Expected 0 HEAD requests on passive insertion of ${webpCount} WebP photos`);

      const links = Array.from(w.document.querySelectorAll('a[data-x-orig-image]'));
      assert.equal(links.length, webpCount + 10);
      assert.equal(
        links[0].getAttribute('data-x-orig-image-url'),
        'https://pbs.twimg.com/media/WEBP_0?format=jpg&name=4096x4096',
      );
      const firstImg = links[0].querySelector('img');
      assert.equal(firstImg.style.getPropertyValue('object-fit'), 'contain');
      const firstBg = links[0].querySelector('div[style*="background-image"]');
      assert.equal(firstBg.style.getPropertyValue('background-size'), 'contain');
    } finally {
      dom.window.close();
    }
  }
});

test('pointerenter and focusin probe sequentially (jpg only for JPG-native, jpg->png for PNG-native) and upgrade data-x-orig-image-url', async () => {
  const html = `
    <main>
      ${makeTweetPhotoHtml('NATIVE_JPG', 'webp', 3001)}
      ${makeTweetPhotoHtml('NATIVE_PNG', 'webp', 3002)}
      ${makeTweetPhotoHtml('FOCUS_PNG', '', 3003)}
    </main>
  `;
  const { dom, w, requests } = bootScript({
    html,
    fetchImpl: async (href) => {
      if (href.includes('NATIVE_JPG')) return { ok: href.includes('format=jpg') };
      return { ok: href.includes('format=png') };
    },
  });

  try {
    assert.equal(requests.length, 0);

    const [jpgLink, pngLink, focusLink] = Array.from(w.document.querySelectorAll('a[data-x-orig-image]'));

    // Hover JPG-native WebP: should stop after 1 HEAD (jpg) and never probe png.
    jpgLink.dispatchEvent(new w.Event('pointerenter'));
    await tick(25);
    const jpgReqs = requests.filter((r) => r.href.includes('NATIVE_JPG'));
    assert.equal(jpgReqs.length, 1);
    assert.match(jpgReqs[0].href, /format=jpg&name=4096x4096/);
    assert.equal(
      jpgLink.getAttribute('data-x-orig-image-url'),
      'https://pbs.twimg.com/media/NATIVE_JPG?format=jpg&name=4096x4096',
    );

    // Hover PNG-native WebP: should probe jpg (404) then png (200) and upgrade attribute.
    pngLink.dispatchEvent(new w.Event('pointerenter'));
    await tick(25);
    const pngReqs = requests.filter((r) => r.href.includes('NATIVE_PNG'));
    assert.equal(pngReqs.length, 2);
    assert.match(pngReqs[0].href, /format=jpg/);
    assert.match(pngReqs[1].href, /format=png/);
    assert.equal(
      pngLink.getAttribute('data-x-orig-image-url'),
      'https://pbs.twimg.com/media/NATIVE_PNG?format=png&name=4096x4096',
    );

    // Keyboard focus (focusin) on format-less URL: should also probe and upgrade.
    focusLink.dispatchEvent(new w.Event('focusin', { bubbles: true }));
    await tick(25);
    const focusTarget = new URL(focusLink.getAttribute('data-x-orig-image-url'));
    assert.equal(focusTarget.pathname, '/media/FOCUS_PNG');
    assert.equal(focusTarget.searchParams.get('format'), 'png');
    assert.equal(focusTarget.searchParams.get('name'), '4096x4096');
  } finally {
    dom.window.close();
  }
});

test('rapid pointerenter sweep across 50 unique WebP images bounds concurrency to <= 4 and reuses LRU cache on repeated hovers', async () => {
  const { dom, w, requests, getPeakInFlight } = bootScript({
    fetchImpl: async (href) => {
      await tick(5);
      // Even IDs are native PNG, odd IDs are native JPG
      const match = href.match(/SWEEP_(\d+)/);
      const idx = match ? Number(match[1]) : 0;
      const isPng = idx % 2 === 0;
      return { ok: isPng ? href.includes('format=png') : href.includes('format=jpg') };
    },
  });

  try {
    const main = w.document.querySelector('main');
    for (let i = 0; i < 50; i += 1) {
      const wrapper = w.document.createElement('div');
      wrapper.innerHTML = makeTweetPhotoHtml(`SWEEP_${i}`, 'webp', 4000 + i);
      main.appendChild(wrapper.firstElementChild);
    }
    await tick(20);
    assert.equal(requests.length, 0);

    const links = Array.from(w.document.querySelectorAll('a[data-x-orig-image]'));
    for (const link of links) {
      link.dispatchEvent(new w.Event('pointerenter'));
    }

    // Wait for all 50 queued probes to drain (at concurrency 4, ~75 HEADs * 5ms / 4 ≈ 100ms).
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const allPngUpgraded = links.every((link, i) => {
        const expected = i % 2 === 0 ? 'format=png' : 'format=jpg';
        return (link.getAttribute('data-x-orig-image-url') || '').includes(expected);
      });
      if (allPngUpgraded && requests.length >= 75) break;
      await tick(25);
    }

    assert.ok(
      getPeakInFlight() <= 4,
      `Expected peak concurrent HEAD requests <= 4, got ${getPeakInFlight()}`,
    );
    assert.ok(getPeakInFlight() >= 2, `Expected concurrent probing to use queue slots, got ${getPeakInFlight()}`);
    // 25 JPG-native (1 HEAD each) + 25 PNG-native (2 HEADs each) = 75 HEAD requests total
    assert.equal(requests.length, 75);

    for (let i = 0; i < links.length; i += 1) {
      const expectedFormat = i % 2 === 0 ? 'png' : 'jpg';
      assert.equal(
        links[i].getAttribute('data-x-orig-image-url'),
        `https://pbs.twimg.com/media/SWEEP_${i}?format=${expectedFormat}&name=4096x4096`,
      );
    }

    // Repeated hovers on already-resolved links and newly inserted duplicate media IDs should emit 0 extra HEADs.
    const countBeforeRepeat = requests.length;
    for (const link of links) {
      link.dispatchEvent(new w.Event('pointerenter'));
    }
    const dupWrapper = w.document.createElement('div');
    dupWrapper.innerHTML = makeTweetPhotoHtml('SWEEP_0', 'webp', 9999);
    main.appendChild(dupWrapper.firstElementChild);
    await tick(30);

    const dupLink = main.lastElementChild.querySelector('a[data-x-orig-image]');
    assert.equal(
      dupLink.getAttribute('data-x-orig-image-url'),
      'https://pbs.twimg.com/media/SWEEP_0?format=png&name=4096x4096',
    );
    dupLink.dispatchEvent(new w.Event('pointerenter'));
    await tick(20);

    assert.equal(requests.length, countBeforeRepeat, 'Expected 0 extra HEAD requests on cached media IDs');
  } finally {
    dom.window.close();
  }
});

test('LRU cache evicts least-recently-used entry once capacity (500) is exceeded', async () => {
  const { dom, w, requests } = bootScript({
    fetchImpl: async (href) => ({ ok: href.includes('format=jpg') }),
  });

  try {
    const main = w.document.querySelector('main');
    const frag = w.document.createDocumentFragment();
    for (let i = 0; i < 501; i += 1) {
      const wrapper = w.document.createElement('div');
      wrapper.innerHTML = makeTweetPhotoHtml(`LRU_${i}`, 'webp', 6000 + i);
      frag.appendChild(wrapper.firstElementChild);
    }
    main.appendChild(frag);
    await tick(20);

    const links = Array.from(w.document.querySelectorAll('a[data-x-orig-image]'));
    // Probe 0..499 to fill cache to 500
    for (let i = 0; i < 500; i += 1) {
      links[i].dispatchEvent(new w.Event('pointerenter'));
    }
    for (let attempt = 0; attempt < 30 && requests.length < 500; attempt += 1) {
      await tick(10);
    }
    assert.equal(requests.length, 500);

    // Touch LRU_0 by inserting a duplicate so LRU_0 becomes most-recently-used and LRU_1 is oldest
    const touchWrapper = w.document.createElement('div');
    touchWrapper.innerHTML = makeTweetPhotoHtml('LRU_0', 'webp', 7000);
    main.appendChild(touchWrapper.firstElementChild);
    await tick(10);
    assert.equal(requests.length, 500);

    // Probe LRU_500 -> should evict LRU_1 (not LRU_0)
    links[500].dispatchEvent(new w.Event('pointerenter'));
    await tick(20);
    assert.equal(requests.length, 501);

    // Insert a fresh element for LRU_0 (still cached -> 0 probes on hover) and LRU_1 (evicted -> 1 probe on hover)
    const check0 = w.document.createElement('div');
    check0.innerHTML = makeTweetPhotoHtml('LRU_0', 'webp', 7001);
    const check1 = w.document.createElement('div');
    check1.innerHTML = makeTweetPhotoHtml('LRU_1', 'webp', 7002);
    main.appendChild(check0.firstElementChild);
    main.appendChild(check1.firstElementChild);
    await tick(10);

    const linksAfter = Array.from(w.document.querySelectorAll('a[data-x-orig-image]'));
    const fresh0 = linksAfter[linksAfter.length - 2];
    const fresh1 = linksAfter[linksAfter.length - 1];

    fresh0.dispatchEvent(new w.Event('pointerenter'));
    await tick(15);
    assert.equal(requests.length, 501, 'LRU_0 should remain cached after recency refresh');

    fresh1.dispatchEvent(new w.Event('pointerenter'));
    await tick(15);
    assert.equal(requests.length, 502, 'LRU_1 should have been evicted and re-probed');
  } finally {
    dom.window.close();
  }
});

test('synchronous auxclick middle-click opens data-x-orig-image-url in a new tab', async () => {
  const { dom, w, opened } = bootScript({
    html: `<main>${makeTweetPhotoHtml('CLICK_IMG', 'webp', 8001)}</main>`,
  });

  try {
    const img = w.document.querySelector('img');
    const event = new w.MouseEvent('auxclick', { button: 1, bubbles: true, cancelable: true });
    img.dispatchEvent(event);

    assert.equal(event.defaultPrevented, true);
    assert.equal(opened.length, 1);
    assert.deepEqual(opened[0], [
      'https://pbs.twimg.com/media/CLICK_IMG?format=jpg&name=4096x4096',
      '_blank',
      'noopener,noreferrer',
    ]);
  } finally {
    dom.window.close();
  }
});

test('runOnDirectImage probes webp direct media URLs and redirects to native format', async () => {
  const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
    url: 'https://pbs.twimg.com/media/DIRECT_PNG?format=webp&name=small',
    runScripts: 'outside-only',
  });
  const w = dom.window;
  const requests = [];
  let replacedUrl = null;

  w.fetch = async (input, init) => {
    const href = String(input);
    requests.push({ href, method: init?.method });
    return { ok: href.includes('format=png') };
  };

  // Override location.replace in jsdom via script wrapper or property check
  const originalLocation = w.location;
  const locationProxy = {
    get href() {
      return originalLocation.href;
    },
    get hostname() {
      return originalLocation.hostname;
    },
    get pathname() {
      return originalLocation.pathname;
    },
    replace(target) {
      replacedUrl = target;
    },
  };

  try {
    const wrapped = `(function(location) {\n${scriptSource}\n})`;
    const fn = w.eval(wrapped);
    fn(locationProxy);
    await tick(30);

    assert.equal(requests.length, 2);
    assert.match(requests[0].href, /format=jpg&name=4096x4096/);
    assert.match(requests[1].href, /format=png&name=4096x4096/);
    assert.equal(
      replacedUrl,
      'https://pbs.twimg.com/media/DIRECT_PNG?format=png&name=4096x4096',
    );
  } finally {
    dom.window.close();
  }
});
