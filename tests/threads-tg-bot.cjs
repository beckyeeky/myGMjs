'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const scriptSource = fs.readFileSync(
  path.join(__dirname, '..', 'Threads Jingyu Telegram Bot.user.js'),
  'utf8',
);

const tick = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms));

function buildSampleCarouselPostHtml() {
  return `
    <div data-pressable-container="true" id="sample-post">
      <div>
        <div>
          <div role="button" tabindex="0">
            <img height="36" width="36" alt="gelukkig_ly的头像" src="https://scontent-hkg1-1.cdninstagram.com/v/t51.82787-19/542453048_17925567462101856_1491917774589892502_n.jpg?stp=dst-jpg_s150x150_tt6">
            <div role="button" tabindex="0"><svg viewBox="0 0 24 24" width="10" height="10" role="img" title="关注"><title>关注</title></svg></div>
          </div>
        </div>
        <div>
          <a href="/@gelukkig_ly" role="link"><span>gelukkig_ly</span></a>
          <a href="/@gelukkig_ly/post/DgrZbz4k62a" role="link"><time datetime="2026-12-08T06:48:54.000Z"><abbr>18小时</abbr></time></a>
          <div aria-expanded="false" aria-haspopup="menu" role="button"><svg viewBox="0 0 24 24" width="20" height="20" role="img" title="更多"><title>更多</title></svg></div>
        </div>
        <div>
          <div lang="zh-TW"><div><span dir="auto"><span>上一篇流量好差 重新發一遍嘿嘿</span></span></div></div>
          <div>
            <div>
              <div role="button" tabindex="0">
                <picture>
                  <img height="4032" width="3024" alt="Photo 1"
                    srcset="https://scontent-hkg4-1.cdninstagram.com/p1_3024.jpg?a=1 3024w,https://scontent-hkg4-1.cdninstagram.com/p1_1080.jpg?a=1 1080w,https://scontent-hkg4-1.cdninstagram.com/p1_240.jpg?a=1 240w"
                    src="https://scontent-hkg4-1.cdninstagram.com/p1_fallback.jpg">
                </picture>
              </div>
              <div role="button" tabindex="0">
                <picture>
                  <img height="4032" width="3024" alt="Photo 2"
                    srcset="https://scontent-hkg4-1.cdninstagram.com/p2_720.jpg 720w,https://scontent-hkg4-1.cdninstagram.com/p2_3024.jpg 3024w"
                    src="https://scontent-hkg4-1.cdninstagram.com/p2_fallback.jpg">
                </picture>
              </div>
              <div role="button" tabindex="0">
                <picture>
                  <img height="4032" width="3024" alt="Photo 3"
                    srcset="https://scontent-hkg1-1.cdninstagram.com/p3_3024.jpg 3024w,https://scontent-hkg1-1.cdninstagram.com/p3_640.jpg 640w"
                    src="https://scontent-hkg1-1.cdninstagram.com/p3_fallback.jpg">
                </picture>
              </div>
            </div>
          </div>
          <div class="action-bar-row">
            <div><div role="button" tabindex="0"><svg viewBox="0 0 24 24" title="表示心动"><title>表示心动</title></svg><span>525</span></div></div>
            <div><div role="button" tabindex="0"><svg viewBox="0 0 24 24" title="回复"><title>回复</title></svg><span>9</span></div></div>
            <div><div role="button" tabindex="0"><svg viewBox="0 0 24 24" title="转发"><title>转发</title></svg><span>3</span></div></div>
            <div><div role="button" tabindex="0"><svg viewBox="0 0 24 24" title="分享"><title>分享</title></svg><span>24</span></div></div>
          </div>
        </div>
      </div>
    </div>
  `;
}

function bootThreads(html, options = {}) {
  const {
    url = 'https://www.threads.com/',
    configOverride = null,
    gmCookieList = null,
    docCookie = '',
  } = options;

  const dom = new JSDOM(`<!doctype html><html><head></head><body>${html}</body></html>`, {
    url,
    runScripts: 'outside-only',
  });
  const w = dom.window;
  const store = new Map();
  const menus = new Map();
  const xhrCalls = [];

  if (configOverride) {
    store.set('threads_jy_tg_config_v1', configOverride);
  }
  if (docCookie) {
    for (const part of docCookie.split(';')) {
      const trimmed = part.trim();
      if (trimmed) w.document.cookie = trimmed;
    }
  }

  w.GM_getValue = (k, fallback) => (store.has(k) ? store.get(k) : fallback);
  w.GM_setValue = (k, v) => store.set(k, v);
  w.GM_registerMenuCommand = (title, fn) => menus.set(title, fn);
  if (gmCookieList) {
    w.GM_cookie = { list: gmCookieList };
  }
  w.GM_xmlhttpRequest = (opts) => {
    xhrCalls.push(opts);
  };

  w.eval(scriptSource);
  return { dom, w, store, menus, xhrCalls };
}

test('Threads carousel post injects TG button, isolates clicks, extracts 3024w media & pushes to Bot', async () => {
  const { dom, w, xhrCalls } = bootThreads(buildSampleCarouselPostHtml(), {
    configOverride: {
      botBaseUrl: 'https://bot.example/',
      botToken: 'mi_tag_test',
      threadsCookie: 'sessionid=sess123; csrftoken=csrf456',
      autoRefreshCookie: false,
      requireCookie: true,
      includeMediaPayload: true,
      onlyWithPhoto: false,
    },
  });

  try {
    const post = w.document.getElementById('sample-post');
    const buttons = post.querySelectorAll('.jy-threads-tg-btn');
    assert.equal(buttons.length, 1);

    let containerClicks = 0;
    post.addEventListener('click', () => {
      containerClicks += 1;
    });

    w.GM_xmlhttpRequest = (opts) => {
      xhrCalls.push(opts);
      opts.onload({ status: 200, responseText: '{"ok":true}' });
    };

    buttons[0].click();
    await tick();

    assert.equal(containerClicks, 0, 'Click must not bubble to data-pressable-container');
    assert.equal(xhrCalls.length, 1);
    assert.equal(xhrCalls[0].method, 'POST');
    assert.equal(xhrCalls[0].url, 'https://bot.example/v1/threads-push');
    assert.equal(xhrCalls[0].headers.Authorization, 'Bearer mi_tag_test');

    const body = JSON.parse(xhrCalls[0].data);
    assert.equal(body.source, 'threads');
    assert.equal(body.url, 'https://www.threads.com/@gelukkig_ly/post/DgrZbz4k62a');
    assert.equal(body.cookie, 'sessionid=sess123; csrftoken=csrf456');
    assert.equal(body.text, '上一篇流量好差 重新發一遍嘿嘿');
    assert.deepEqual(body.mediaUrls, [
      'https://scontent-hkg4-1.cdninstagram.com/p1_3024.jpg?a=1',
      'https://scontent-hkg4-1.cdninstagram.com/p2_3024.jpg',
      'https://scontent-hkg1-1.cdninstagram.com/p3_3024.jpg',
    ]);
    assert.equal(buttons[0].dataset.state, 'done');

    // Verify 401 transitions button state to error with helpful title
    w.GM_xmlhttpRequest = (opts) => {
      xhrCalls.push(opts);
      opts.onload({ status: 401, responseText: 'unauthorized' });
    };
    buttons[0].click();
    await tick();

    assert.equal(xhrCalls.length, 2);
    assert.equal(buttons[0].dataset.state, 'error');
    assert.match(buttons[0].title, /401/);
  } finally {
    dom.window.close();
  }
});

test('supports English SVG labels and untitled structural fallback action bars', () => {
  const html = `
    <div data-pressable-container="true" id="en-post">
      <a href="/@alice/post/En123"><time>1h</time></a>
      <div class="en-actions">
        <div><div role="button"><svg viewBox="0 0 24 24" aria-label="Like"></svg></div></div>
        <div><div role="button"><svg viewBox="0 0 24 24" aria-label="Reply"></svg></div></div>
        <div><div role="button"><svg viewBox="0 0 24 24" aria-label="Repost"></svg></div></div>
        <div><div role="button"><svg viewBox="0 0 24 24" aria-label="Share"></svg></div></div>
      </div>
    </div>
    <div data-pressable-container="true" id="fallback-post">
      <a href="/@bob/post/Fb456"><time>2h</time></a>
      <div class="fallback-actions">
        <div><div role="button"><svg viewBox="0 0 24 24"></svg></div></div>
        <div><div role="button"><svg viewBox="0 0 24 24"></svg></div></div>
        <div><div role="button"><svg viewBox="0 0 24 24"></svg></div></div>
        <div><div role="button"><svg viewBox="0 0 24 24"></svg></div></div>
      </div>
    </div>
  `;

  const { dom, w } = bootThreads(html);
  try {
    assert.equal(w.document.querySelectorAll('#en-post .en-actions > .jy-threads-tg-wrap').length, 1);
    assert.equal(
      w.document.querySelectorAll('#fallback-post .fallback-actions > .jy-threads-tg-wrap').length,
      1,
    );
  } finally {
    dom.window.close();
  }
});

test('nested quoted post isolates outer post URL and media from inner quoted post', async () => {
  const html = `
    <div data-pressable-container="true" id="outer-post">
      <a href="/@outer_user/post/Outer999"><time>3h</time></a>
      <div lang="en">Outer post caption</div>
      <picture>
        <img width="1080" height="1080" src="https://scontent-hkg1-1.cdninstagram.com/outer.jpg" srcset="https://scontent-hkg1-1.cdninstagram.com/outer_2048.jpg 2048w">
      </picture>
      <div data-pressable-container="true" id="inner-quote">
        <a href="/@inner_user/post/Inner111"><time>5h</time></a>
        <div lang="en">Inner quoted text</div>
        <picture>
          <img width="1080" height="1080" src="https://scontent-hkg1-1.cdninstagram.com/inner.jpg">
        </picture>
      </div>
      <div class="outer-actions">
        <div><div role="button"><svg viewBox="0 0 24 24" title="Like"><title>Like</title></svg></div></div>
        <div><div role="button"><svg viewBox="0 0 24 24" title="Reply"><title>Reply</title></svg></div></div>
        <div><div role="button"><svg viewBox="0 0 24 24" title="Repost"><title>Repost</title></svg></div></div>
        <div><div role="button"><svg viewBox="0 0 24 24" title="Share"><title>Share</title></svg></div></div>
      </div>
    </div>
  `;

  const { dom, w, xhrCalls } = bootThreads(html, {
    configOverride: {
      botBaseUrl: 'https://bot.example',
      botToken: 'tok',
      threadsCookie: 'sessionid=s1',
      autoRefreshCookie: false,
      requireCookie: true,
      includeMediaPayload: true,
    },
  });

  try {
    w.GM_xmlhttpRequest = (opts) => {
      xhrCalls.push(opts);
      opts.onload({ status: 200, responseText: 'ok' });
    };

    const btn = w.document.querySelector('#outer-post .outer-actions .jy-threads-tg-btn');
    assert.ok(btn);
    btn.click();
    await tick();

    assert.equal(xhrCalls.length, 1);
    const body = JSON.parse(xhrCalls[0].data);
    assert.equal(body.url, 'https://www.threads.com/@outer_user/post/Outer999');
    assert.equal(body.text, 'Outer post caption');
    assert.deepEqual(body.mediaUrls, ['https://scontent-hkg1-1.cdninstagram.com/outer_2048.jpg']);
  } finally {
    dom.window.close();
  }
});

test('onlyWithPhoto skips text-only posts and dynamically updates when toggled in settings modal', () => {
  const html = `
    <div data-pressable-container="true" id="text-only-post">
      <a href="/@textuser/post/Text1"><time>1h</time></a>
      <div lang="en">Just text</div>
      <div class="actions">
        <div><div role="button"><svg viewBox="0 0 24 24" aria-label="Like"></svg></div></div>
        <div><div role="button"><svg viewBox="0 0 24 24" aria-label="Reply"></svg></div></div>
        <div><div role="button"><svg viewBox="0 0 24 24" aria-label="Share"></svg></div></div>
      </div>
    </div>
    ${buildSampleCarouselPostHtml()}
  `;

  const { dom, w, menus, store } = bootThreads(html, {
    configOverride: {
      botBaseUrl: 'https://bot.example',
      botToken: 'tok',
      onlyWithPhoto: true,
    },
  });

  try {
    assert.equal(w.document.querySelectorAll('#text-only-post .jy-threads-tg-btn').length, 0);
    assert.equal(w.document.querySelectorAll('#sample-post .jy-threads-tg-btn').length, 1);

    const openSettings = menus.get('⚙️ 配置 Threads 镜屿 TG Bot 与 Cookie');
    assert.equal(typeof openSettings, 'function');
    openSettings();

    const checkbox = w.document.querySelector('#jy-threads-tg-dialog input[data-key="onlyWithPhoto"]');
    assert.equal(checkbox.checked, true);
    checkbox.checked = false;
    w.document.querySelector('#jy-threads-tg-dialog button[data-action="save"]').click();

    assert.equal(store.get('threads_jy_tg_config_v1').onlyWithPhoto, false);
    assert.equal(w.document.querySelectorAll('#text-only-post .jy-threads-tg-btn').length, 1);
    assert.equal(w.document.querySelectorAll('#sample-post .jy-threads-tg-btn').length, 1);
  } finally {
    dom.window.close();
  }
});

test('normalizes Cookie header, JSON, and cookies.txt formats; reads GM_cookie and falls back to document.cookie', async () => {
  // 1. GM_cookie.list callback mode + manual normalization formats
  {
    const { dom, w, menus, store, xhrCalls } = bootThreads(buildSampleCarouselPostHtml(), {
      configOverride: {
        botBaseUrl: 'https://bot.example',
        botToken: 'tok',
        threadsCookie: '',
        autoRefreshCookie: true,
        requireCookie: true,
      },
      gmCookieList: (_details, cb) => {
        cb([
          { name: 'csrftoken', value: 'gm_csrf' },
          { name: 'sessionid', value: 'gm_sess_http_only' },
        ]);
      },
    });

    try {
      const openSettings = menus.get('⚙️ 配置 Threads 镜屿 TG Bot 与 Cookie');
      openSettings();

      const area = w.document.querySelector('#jy-threads-tg-dialog textarea[data-key="threadsCookie"]');
      const status = w.document.querySelector('#jy-threads-tg-dialog [data-cookie-status]');
      const normBtn = w.document.querySelector('#jy-threads-tg-dialog button[data-action="normalize-cookie"]');

      // Header with prefix & duplicate key
      area.value = 'Cookie: csrftoken=old; sessionid=abc%3D1; csrftoken=new';
      normBtn.click();
      assert.equal(area.value, 'csrftoken=new; sessionid=abc%3D1');
      assert.equal(status.dataset.ok, '1');

      // Cookie-Editor JSON array
      area.value = JSON.stringify([
        { name: 'ds_user_id', value: '9988' },
        { name: 'sessionid', value: 'json_sess' },
      ]);
      normBtn.click();
      assert.equal(area.value, 'ds_user_id=9988; sessionid=json_sess');
      assert.equal(status.dataset.ok, '1');

      // Netscape cookies.txt
      area.value = [
        '# Netscape HTTP Cookie File',
        '.threads.com\tTRUE\t/\tTRUE\t1893456000\tcsrftoken\tnet_csrf',
        '.threads.com\tTRUE\t/\tTRUE\t1893456000\tsessionid\tnet_sess',
      ].join('\n');
      normBtn.click();
      assert.equal(area.value, 'csrftoken=net_csrf; sessionid=net_sess');
      assert.equal(status.dataset.ok, '1');

      // Auto-read from GM_cookie button
      w.document.querySelector('#jy-threads-tg-dialog button[data-action="read-cookie"]').click();
      await tick();
      assert.equal(area.value, 'csrftoken=gm_csrf; sessionid=gm_sess_http_only');
      assert.equal(status.dataset.ok, '1');
      assert.match(status.textContent, /GM_cookie/);

      // Clear and test auto-refresh on push
      w.document.querySelector('#jy-threads-tg-dialog button[data-action="clear-cookie"]').click();
      w.document.querySelector('#jy-threads-tg-dialog button[data-action="save"]').click();

      w.GM_xmlhttpRequest = (opts) => {
        xhrCalls.push(opts);
        opts.onload({ status: 200, responseText: 'ok' });
      };
      w.document.querySelector('.jy-threads-tg-btn').click();
      await tick();

      assert.equal(xhrCalls.length, 1);
      assert.equal(JSON.parse(xhrCalls[0].data).cookie, 'csrftoken=gm_csrf; sessionid=gm_sess_http_only');
      assert.equal(
        store.get('threads_jy_tg_config_v1').threadsCookie,
        'csrftoken=gm_csrf; sessionid=gm_sess_http_only',
      );
    } finally {
      dom.window.close();
    }
  }

  // 2. Fallback to document.cookie when GM_cookie is unavailable -> warns about missing sessionid
  {
    const { dom, w, menus, xhrCalls } = bootThreads(buildSampleCarouselPostHtml(), {
      docCookie: 'csrftoken=doc_csrf; ig_did=device_1',
      configOverride: {
        botBaseUrl: 'https://bot.example',
        botToken: 'tok',
        autoRefreshCookie: true,
        requireCookie: true,
      },
    });

    try {
      menus.get('⚙️ 配置 Threads 镜屿 TG Bot 与 Cookie')();
      w.document.querySelector('#jy-threads-tg-dialog button[data-action="read-cookie"]').click();
      await tick();

      const area = w.document.querySelector('#jy-threads-tg-dialog textarea[data-key="threadsCookie"]');
      const status = w.document.querySelector('#jy-threads-tg-dialog [data-cookie-status]');
      assert.match(area.value, /csrftoken=doc_csrf/);
      assert.equal(status.dataset.ok, '0');
      assert.equal(status.dataset.warn, '1');
      assert.match(status.textContent, /sessionid/);

      // Manual paste of sessionid is preserved on push
      area.value = 'csrftoken=doc_csrf; sessionid=manual_sess';
      w.document.querySelector('#jy-threads-tg-dialog button[data-action="save"]').click();

      w.GM_xmlhttpRequest = (opts) => {
        xhrCalls.push(opts);
        opts.onload({ status: 200, responseText: 'ok' });
      };
      w.document.querySelector('.jy-threads-tg-btn').click();
      await tick();

      assert.equal(xhrCalls.length, 1);
      assert.equal(JSON.parse(xhrCalls[0].data).cookie, 'csrftoken=doc_csrf; sessionid=manual_sess');
    } finally {
      dom.window.close();
    }
  }
});

test('missing config or missing required cookie opens settings modal; Shift+Click opens modal; custom endpointPath & includeMediaPayload=false work', async () => {
  // Missing config opens modal without sending XHR
  {
    const { dom, w, xhrCalls } = bootThreads(buildSampleCarouselPostHtml());
    try {
      w.document.querySelector('.jy-threads-tg-btn').click();
      await tick();

      assert.equal(xhrCalls.length, 0);
      const dialog = w.document.getElementById('jy-threads-tg-dialog');
      assert.ok(dialog);
      assert.match(dialog.querySelector('[data-notice]').textContent, /Bot Worker/);
      w.document.querySelector('#jy-threads-tg-dialog button[data-action="close"]').click();
      assert.equal(w.document.getElementById('jy-threads-tg-dialog'), null);
    } finally {
      dom.window.close();
    }
  }

  // Missing cookie with requireCookie=true opens modal without sending XHR
  {
    const { dom, w, xhrCalls } = bootThreads(buildSampleCarouselPostHtml(), {
      configOverride: {
        botBaseUrl: 'https://bot.example',
        botToken: 'tok',
        threadsCookie: '',
        autoRefreshCookie: false,
        requireCookie: true,
      },
    });
    try {
      w.document.querySelector('.jy-threads-tg-btn').click();
      await tick();

      assert.equal(xhrCalls.length, 0);
      const dialog = w.document.getElementById('jy-threads-tg-dialog');
      assert.ok(dialog);
      assert.match(dialog.querySelector('[data-notice]').textContent, /Cookie/);
      w.document.querySelector('#jy-threads-tg-dialog button[data-action="close"]').click();
    } finally {
      dom.window.close();
    }
  }

  // Shift+Click opens modal; custom endpointPath & includeMediaPayload=false respected
  {
    const { dom, w, xhrCalls } = bootThreads(buildSampleCarouselPostHtml(), {
      configOverride: {
        botBaseUrl: 'https://bot.example',
        botToken: 'tok',
        endpointPath: '/v1/x-push',
        threadsCookie: '',
        autoRefreshCookie: false,
        requireCookie: false,
        includeMediaPayload: false,
      },
    });
    try {
      const btn = w.document.querySelector('.jy-threads-tg-btn');
      btn.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: true }));
      await tick();
      assert.ok(w.document.getElementById('jy-threads-tg-dialog'));
      w.document.querySelector('#jy-threads-tg-dialog button[data-action="close"]').click();

      w.GM_xmlhttpRequest = (opts) => {
        xhrCalls.push(opts);
        opts.onload({ status: 200, responseText: 'ok' });
      };
      btn.click();
      await tick();

      assert.equal(xhrCalls.length, 1);
      assert.equal(xhrCalls[0].url, 'https://bot.example/v1/x-push');
      const body = JSON.parse(xhrCalls[0].data);
      assert.deepEqual(body, {
        source: 'threads',
        url: 'https://www.threads.com/@gelukkig_ly/post/DgrZbz4k62a',
      });
    } finally {
      dom.window.close();
    }
  }
});

test('MutationObserver injects button on dynamically appended posts without duplicating existing ones', async () => {
  const { dom, w } = bootThreads(buildSampleCarouselPostHtml());
  try {
    assert.equal(w.document.querySelectorAll('.jy-threads-tg-btn').length, 1);

    const latePost = w.document.createElement('div');
    latePost.setAttribute('data-pressable-container', 'true');
    latePost.id = 'late-post';
    latePost.innerHTML = `
      <a href="/@late_user/post/Late777"><time>just now</time></a>
      <div class="late-actions">
        <div><div role="button"><svg viewBox="0 0 24 24" aria-label="Like"></svg></div></div>
        <div><div role="button"><svg viewBox="0 0 24 24" aria-label="Reply"></svg></div></div>
        <div><div role="button"><svg viewBox="0 0 24 24" aria-label="Repost"></svg></div></div>
        <div><div role="button"><svg viewBox="0 0 24 24" aria-label="Share"></svg></div></div>
      </div>
    `;
    w.document.body.appendChild(latePost);
    await tick(40);

    assert.equal(w.document.querySelectorAll('#sample-post .jy-threads-tg-btn').length, 1);
    assert.equal(w.document.querySelectorAll('#late-post .jy-threads-tg-btn').length, 1);
  } finally {
    dom.window.close();
  }
});

test('unrelated DOM insertions and custom UI nodes trigger zero full-document post scans while late posts still inject', async () => {
  const html = `
    ${buildSampleCarouselPostHtml()}
    <div data-pressable-container="true" id="non-post-card">
      <div><div><span>Navigation card</span></div></div>
    </div>
  `;
  const { dom, w, menus } = bootThreads(html);

  try {
    assert.equal(w.document.querySelectorAll('#sample-post .jy-threads-tg-btn').length, 1);

    let docPressableScans = 0;
    const origDocQsa = w.document.querySelectorAll.bind(w.document);
    w.document.querySelectorAll = (selector) => {
      if (selector === '[data-pressable-container="true"]') {
        docPressableScans += 1;
      }
      return origDocQsa(selector);
    };

    // Unrelated <span> insertions should not scan document for pressable containers
    for (let i = 0; i < 5; i += 1) {
      const span = w.document.createElement('span');
      span.textContent = `tick-${i}`;
      w.document.body.appendChild(span);
    }
    await tick(40);
    assert.equal(docPressableScans, 0, 'Unrelated <span> insertions must not trigger full-document scans');

    // Opening settings modal and showing toast should be ignored as custom UI
    menus.get('⚙️ 配置 Threads 镜屿 TG Bot 与 Cookie')();
    await tick(40);
    assert.equal(
      w.document.getElementById('jy-threads-tg-overlay').dataset.jyThreadsCustomUi,
      '1',
    );
    assert.equal(docPressableScans, 0, 'Opening settings modal must not trigger full-document scans');
    w.document.querySelector('#jy-threads-tg-dialog button[data-action="close"]').click();

    // Late-appended post still gets injected without full-document scan
    const lateWrapper = w.document.createElement('div');
    lateWrapper.innerHTML = `
      <div data-pressable-container="true" id="late-scoped-post">
        <a href="/@scoped/post/Scoped1"><time>1m</time></a>
        <div class="actions">
          <div><div role="button"><svg viewBox="0 0 24 24" aria-label="Like"></svg></div></div>
          <div><div role="button"><svg viewBox="0 0 24 24" aria-label="Reply"></svg></div></div>
          <div><div role="button"><svg viewBox="0 0 24 24" aria-label="Share"></svg></div></div>
        </div>
      </div>
    `;
    w.document.body.appendChild(lateWrapper);
    await tick(40);

    assert.equal(origDocQsa('#late-scoped-post .jy-threads-tg-btn').length, 1);
    assert.equal(docPressableScans, 0, 'Late-appended post should be scoped without full-document scan');
  } finally {
    dom.window.close();
  }
});

test('hydrated action bars and React-replaced action bars are injected and re-injected properly', async () => {
  const html = `
    <div data-pressable-container="true" id="hydrating-post">
      <a href="/@hydrate/post/Hydrate1"><time>1m</time></a>
      <div lang="en">Hydrating post</div>
    </div>
    ${buildSampleCarouselPostHtml()}
  `;
  const { dom, w } = bootThreads(html);

  try {
    assert.equal(w.document.querySelectorAll('#hydrating-post .jy-threads-tg-btn').length, 0);
    assert.equal(w.document.querySelectorAll('#sample-post .jy-threads-tg-btn').length, 1);

    // 1. Hydrate action bar into an already-mounted uninjected post container
    const hydratedBar = w.document.createElement('div');
    hydratedBar.className = 'hydrated-actions';
    hydratedBar.innerHTML = `
      <div><div role="button"><svg viewBox="0 0 24 24" aria-label="Like"></svg></div></div>
      <div><div role="button"><svg viewBox="0 0 24 24" aria-label="Reply"></svg></div></div>
      <div><div role="button"><svg viewBox="0 0 24 24" aria-label="Share"></svg></div></div>
    `;
    w.document.getElementById('hydrating-post').appendChild(hydratedBar);
    await tick(40);
    assert.equal(w.document.querySelectorAll('#hydrating-post .jy-threads-tg-btn').length, 1);

    // 2. Replace action bar on an already-injected post (detaching old wrapper)
    const oldActionBar = w.document.querySelector('#sample-post .action-bar-row');
    const newActionBar = w.document.createElement('div');
    newActionBar.className = 'action-bar-row-replaced';
    newActionBar.innerHTML = `
      <div><div role="button"><svg viewBox="0 0 24 24" aria-label="Like"></svg></div></div>
      <div><div role="button"><svg viewBox="0 0 24 24" aria-label="Reply"></svg></div></div>
      <div><div role="button"><svg viewBox="0 0 24 24" aria-label="Repost"></svg></div></div>
      <div><div role="button"><svg viewBox="0 0 24 24" aria-label="Share"></svg></div></div>
    `;
    oldActionBar.replaceWith(newActionBar);
    await tick(40);
    assert.equal(
      w.document.querySelectorAll('#sample-post .action-bar-row-replaced .jy-threads-tg-btn').length,
      1,
    );
  } finally {
    dom.window.close();
  }
});

test('error toast is persistent, interactive, XSS-safe, and wires Retry, Open Settings, and Dismiss', async () => {
  const { dom, w, xhrCalls } = bootThreads(buildSampleCarouselPostHtml(), {
    configOverride: {
      botBaseUrl: 'https://bot.example',
      botToken: 'mi_tag_test',
      threadsCookie: 'sessionid=sess123',
      autoRefreshCookie: false,
      requireCookie: true,
    },
  });

  try {
    // Track setTimeout delays to verify actionable error toast does NOT schedule 3600ms auto-dismiss
    const scheduledDelays = [];
    const origSetTimeout = w.setTimeout.bind(w);
    w.setTimeout = (fn, delay, ...args) => {
      scheduledDelays.push(delay);
      return origSetTimeout(fn, delay, ...args);
    };

    const styleEl = w.document.getElementById('jy-threads-tg-style');
    assert.ok(styleEl);
    assert.match(styleEl.textContent, /#jy-threads-tg-toast\[data-interactive="1"\][\s\S]*pointer-events:\s*auto/);

    const btn = w.document.querySelector('.jy-threads-tg-btn');
    assert.ok(btn);

    // 1. Trigger push failure with HTML/XSS-like server response
    w.GM_xmlhttpRequest = (opts) => {
      xhrCalls.push(opts);
      opts.onload({ status: 500, responseText: '<img src=x onerror=alert(1)>' });
    };
    btn.click();
    await tick();

    const toast = w.document.getElementById('jy-threads-tg-toast');
    assert.ok(toast, 'Error toast must be rendered');
    assert.equal(toast.dataset.type, 'error');
    assert.equal(toast.dataset.interactive, '1');
    assert.equal(toast.getAttribute('role'), 'alert');
    assert.equal(toast.querySelector('img'), null, 'Toast must render message with textContent, not innerHTML');
    assert.match(toast.querySelector('.jy-ttg-toast-msg').textContent, /<img src=x onerror=alert\(1\)>/);
    assert.equal(
      scheduledDelays.includes(3600),
      false,
      'Actionable error toast must not auto-dismiss after 3600ms',
    );

    const retryBtn = toast.querySelector('button[data-toast-action="retry"]');
    const settingsBtn = toast.querySelector('button[data-toast-action="open-settings"]');
    const dismissBtn = toast.querySelector('button[data-toast-action="dismiss"]');
    assert.ok(retryBtn && settingsBtn && dismissBtn);

    // 2. Clicking Dismiss removes the error toast
    dismissBtn.click();
    assert.equal(w.document.getElementById('jy-threads-tg-toast'), null);

    // 3. Trigger 401 failure and click Open Settings -> closes toast and opens modal with error notice
    w.GM_xmlhttpRequest = (opts) => {
      xhrCalls.push(opts);
      opts.onload({ status: 401, responseText: 'unauthorized' });
    };
    btn.click();
    await tick();

    const toast2 = w.document.getElementById('jy-threads-tg-toast');
    assert.ok(toast2);
    toast2.querySelector('button[data-toast-action="open-settings"]').click();
    assert.equal(w.document.getElementById('jy-threads-tg-toast'), null);

    const dialog = w.document.getElementById('jy-threads-tg-dialog');
    assert.ok(dialog);
    const notice = dialog.querySelector('[data-notice]');
    assert.equal(notice.style.display, 'block');
    assert.match(notice.textContent, /发送失败：.*401/);
    dialog.querySelector('button[data-action="close"]').click();

    // 4. Trigger network failure and click Retry -> closes toast, re-runs push, succeeds with auto-dismiss info toast
    w.GM_xmlhttpRequest = (opts) => {
      xhrCalls.push(opts);
      opts.onerror();
    };
    btn.click();
    await tick();

    const toast3 = w.document.getElementById('jy-threads-tg-toast');
    assert.ok(toast3);
    assert.equal(btn.dataset.state, 'error');

    w.GM_xmlhttpRequest = (opts) => {
      xhrCalls.push(opts);
      opts.onload({ status: 200, responseText: '{"ok":true}' });
    };
    toast3.querySelector('button[data-toast-action="retry"]').click();
    await tick();

    assert.equal(xhrCalls.length, 4);
    assert.equal(btn.dataset.state, 'done');
    const infoToast = w.document.getElementById('jy-threads-tg-toast');
    assert.ok(infoToast);
    assert.equal(infoToast.dataset.type, 'info');
    assert.equal(infoToast.dataset.interactive, undefined);
    assert.equal(scheduledDelays.includes(3600), true, 'Info toast should auto-dismiss at 3600ms');
  } finally {
    dom.window.close();
  }
});

test('settings modal Test Connection validates inputs, reports probe states, blocks duplicates, and guards mid-probe close', async () => {
  const { dom, w, menus, xhrCalls } = bootThreads(buildSampleCarouselPostHtml(), {
    configOverride: {
      botBaseUrl: '',
      botToken: '',
      endpointPath: '/v1/threads-push',
    },
  });

  try {
    const openSettings = menus.get('⚙️ 配置 Threads 镜屿 TG Bot 与 Cookie');
    openSettings();

    const dialog = w.document.getElementById('jy-threads-tg-dialog');
    const baseUrlInput = dialog.querySelector('input[data-key="botBaseUrl"]');
    const tokenInput = dialog.querySelector('input[data-key="botToken"]');
    const endpointInput = dialog.querySelector('input[data-key="endpointPath"]');
    const testBtn = dialog.querySelector('button[data-action="test-connection"]');
    const connStatus = dialog.querySelector('[data-connection-status]');

    assert.ok(testBtn && connStatus);
    assert.equal(connStatus.style.display, 'none');

    // Validation: missing URL
    testBtn.click();
    await tick();
    assert.equal(xhrCalls.length, 0);
    assert.equal(connStatus.dataset.error, '1');
    assert.match(connStatus.textContent, /Bot Worker 地址/);

    // Validation: invalid protocol
    baseUrlInput.value = 'bot.example';
    testBtn.click();
    await tick();
    assert.equal(xhrCalls.length, 0);
    assert.equal(connStatus.dataset.error, '1');
    assert.match(connStatus.textContent, /http:\/\/|https:\/\//);

    // Validation: missing token
    baseUrlInput.value = 'https://probe.example///';
    endpointInput.value = 'v1/custom-push';
    testBtn.click();
    await tick();
    assert.equal(xhrCalls.length, 0);
    assert.equal(connStatus.dataset.error, '1');
    assert.match(connStatus.textContent, /Bot Token/);

    // Valid unsaved form values: verify URL/endpoint normalization, header, 10s timeout, and no post URL
    tokenInput.value = 'mi_tag_probe';

    const runProbeCase = async (handler) => {
      w.GM_xmlhttpRequest = (opts) => {
        xhrCalls.push(opts);
        handler(opts);
      };
      testBtn.click();
      await tick();
    };

    // 200 OK
    await runProbeCase((opts) => opts.onload({ status: 200, responseText: '{"ok":true}' }));
    const probeReq = xhrCalls[xhrCalls.length - 1];
    assert.equal(probeReq.url, 'https://probe.example/v1/custom-push');
    assert.equal(probeReq.headers.Authorization, 'Bearer mi_tag_probe');
    assert.equal(probeReq.timeout, 10000);
    assert.equal(JSON.parse(probeReq.data).url, undefined, 'Probe must not push a real post URL');
    assert.equal(connStatus.dataset.ok, '1');
    assert.equal(connStatus.dataset.error, '0');
    assert.match(connStatus.textContent, /200/);

    // 400 dry-run reachable (distinct from 401)
    await runProbeCase((opts) => opts.onload({ status: 400, responseText: '{"error":"missing url"}' }));
    assert.equal(connStatus.dataset.ok, '1');
    assert.equal(connStatus.dataset.error, '0');
    assert.match(connStatus.textContent, /400/);

    // 405 dry-run reachable (distinct from 401)
    await runProbeCase((opts) => opts.onload({ status: 405, responseText: 'Method Not Allowed' }));
    assert.equal(connStatus.dataset.ok, '1');
    assert.equal(connStatus.dataset.error, '0');
    assert.match(connStatus.textContent, /405/);

    // 401 auth error
    await runProbeCase((opts) => opts.onload({ status: 401, responseText: 'unauthorized' }));
    assert.equal(connStatus.dataset.ok, '0');
    assert.equal(connStatus.dataset.error, '1');
    assert.match(connStatus.textContent, /401/);

    // 404 path error
    await runProbeCase((opts) => opts.onload({ status: 404, responseText: 'not found' }));
    assert.equal(connStatus.dataset.error, '1');
    assert.match(connStatus.textContent, /404/);

    // Network failure
    await runProbeCase((opts) => opts.onerror());
    assert.equal(connStatus.dataset.error, '1');
    assert.match(connStatus.textContent, /网络连接失败/);

    // Timeout
    await runProbeCase((opts) => opts.ontimeout());
    assert.equal(connStatus.dataset.error, '1');
    assert.match(connStatus.textContent, /超时/);

    // In-flight duplicate click prevention + mid-probe modal close guard
    let pendingOpts = null;
    const countBefore = xhrCalls.length;
    w.GM_xmlhttpRequest = (opts) => {
      xhrCalls.push(opts);
      pendingOpts = opts;
    };
    testBtn.click();
    assert.equal(testBtn.disabled, true);
    testBtn.click();
    assert.equal(xhrCalls.length, countBefore + 1, 'Duplicate clicks while in flight must be blocked');

    // Close modal before probe finishes, then resolve probe -> should not throw or mutate detached UI
    dialog.querySelector('button[data-action="close"]').click();
    assert.equal(w.document.getElementById('jy-threads-tg-dialog'), null);
    pendingOpts.onload({ status: 200, responseText: 'ok' });
    await tick();
    assert.equal(w.document.getElementById('jy-threads-tg-dialog'), null);
  } finally {
    dom.window.close();
  }
});

test('settings modal Reset to Defaults requires two-step confirmation, disarms after 4s, and clears timer on close', async () => {
  const { dom, w, menus, store } = bootThreads(buildSampleCarouselPostHtml(), {
    configOverride: {
      botBaseUrl: 'https://keep-me.example',
      botToken: 'mi_tag_secret',
      threadsCookie: 'sessionid=keep_sess',
      endpointPath: '/v1/custom',
    },
  });

  try {
    let resetTimerCallback = null;
    let resetTimerCleared = false;
    const origSetTimeout = w.setTimeout.bind(w);
    const origClearTimeout = w.clearTimeout.bind(w);

    w.setTimeout = (fn, delay, ...args) => {
      if (delay === 4000) {
        resetTimerCallback = fn;
        resetTimerCleared = false;
        return 999001;
      }
      return origSetTimeout(fn, delay, ...args);
    };
    w.clearTimeout = (id) => {
      if (id === 999001) {
        resetTimerCleared = true;
        return;
      }
      return origClearTimeout(id);
    };

    const openSettings = menus.get('⚙️ 配置 Threads 镜屿 TG Bot 与 Cookie');
    openSettings();

    const dialog = w.document.getElementById('jy-threads-tg-dialog');
    const resetBtn = dialog.querySelector('button[data-action="reset"]');
    assert.equal(resetBtn.textContent, '恢复默认');

    // 1. First click arms confirmation without wiping credentials
    resetBtn.click();
    assert.equal(resetBtn.dataset.confirmArmed, '1');
    assert.equal(resetBtn.textContent, '再次点击确认重置');
    assert.equal(store.get('threads_jy_tg_config_v1').botToken, 'mi_tag_secret');
    assert.equal(dialog.querySelector('input[data-key="botBaseUrl"]').value, 'https://keep-me.example');
    assert.equal(typeof resetTimerCallback, 'function');

    // 2. When 4s window expires, button disarms without wiping credentials
    resetTimerCallback();
    assert.equal(resetBtn.dataset.confirmArmed, undefined);
    assert.equal(resetBtn.textContent, '恢复默认');
    assert.equal(store.get('threads_jy_tg_config_v1').botToken, 'mi_tag_secret');

    // 3. Closing modal while armed clears the confirmation timer
    resetBtn.click();
    assert.equal(resetBtn.dataset.confirmArmed, '1');
    dialog.querySelector('button[data-action="close"]').click();
    assert.equal(resetTimerCleared, true, 'Closing modal must clear pending reset confirmation timer');

    // 4. Re-open modal and click Reset twice within window -> resets saved config & inputs
    openSettings();
    const dialog2 = w.document.getElementById('jy-threads-tg-dialog');
    const resetBtn2 = dialog2.querySelector('button[data-action="reset"]');
    resetBtn2.click();
    assert.equal(resetBtn2.dataset.confirmArmed, '1');
    resetBtn2.click();

    assert.equal(resetBtn2.dataset.confirmArmed, undefined);
    assert.equal(resetBtn2.textContent, '恢复默认');
    assert.equal(store.get('threads_jy_tg_config_v1').botBaseUrl, '');
    assert.equal(store.get('threads_jy_tg_config_v1').botToken, '');
    assert.equal(store.get('threads_jy_tg_config_v1').threadsCookie, '');
    assert.equal(dialog2.querySelector('input[data-key="botBaseUrl"]').value, '');
    assert.equal(dialog2.querySelector('input[data-key="botToken"]').value, '');
  } finally {
    dom.window.close();
  }
});
