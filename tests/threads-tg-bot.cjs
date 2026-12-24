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

  w.eval(botClientSource);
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
      assert.match(status.textContent, /Connected/);
      assert.doesNotMatch(status.textContent, /GM_cookie|document\.cookie|HttpOnly|sessionid/);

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
      assert.match(status.textContent, /Incomplete login/);
      assert.doesNotMatch(status.textContent, /GM_cookie|document\.cookie|HttpOnly|sessionid/);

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
      assert.match(dialog.querySelector('[data-notice]').textContent, /Bot Address/i);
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
      assert.match(dialog.querySelector('[data-notice]').textContent, /Threads login/i);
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
    assert.equal(
      w.document.getElementById('jy-threads-tg-fab').dataset.jyThreadsCustomUi,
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

test('progressive settings modal collapses advanced fields and removes developer jargon from visible text', () => {
  const { dom, w } = bootThreads(buildSampleCarouselPostHtml(), {
    configOverride: {
      botBaseUrl: 'https://bot.example.workers.dev',
      botToken: 'secret_tok',
      threadsCookie: 'sessionid=abc',
    },
  });

  try {
    const fab = w.document.getElementById('jy-threads-tg-fab');
    assert.ok(fab, 'Floating Bot Settings button should be injected');
    fab.click();

    const dialog = w.document.getElementById('jy-threads-tg-dialog');
    assert.ok(dialog);

    const essential = dialog.querySelector('.jy-ttg-essential');
    assert.ok(essential.querySelector('input[data-key="botBaseUrl"]'));
    assert.ok(essential.querySelector('input[data-key="botToken"]'));
    assert.ok(essential.querySelector('[data-cookie-status]'));
    assert.ok(essential.querySelector('button[data-action="read-cookie"]'));

    // Advanced panel is collapsed by default and holds endpointPath, manual cookie textarea, and 4 checkboxes
    const advBtn = dialog.querySelector('button[data-action="toggle-advanced"]');
    const advPanel = dialog.querySelector('[data-advanced-panel]');
    assert.equal(advBtn.getAttribute('aria-expanded'), 'false');
    assert.equal(advPanel.hidden, true);
    assert.ok(advPanel.querySelector('input[data-key="endpointPath"]'));
    assert.ok(advPanel.querySelector('textarea[data-key="threadsCookie"]'));
    assert.equal(advPanel.querySelectorAll('input[type="checkbox"]').length, 4);

    // No forbidden developer jargon in visible text
    const forbidden = /GM_cookie|document\.cookie|HttpOnly|sessionid|mediaUrls\s*\/\s*text/i;
    assert.doesNotMatch(dialog.textContent, forbidden);

    // Expanding accordion reveals Advanced Settings
    advBtn.click();
    assert.equal(advBtn.getAttribute('aria-expanded'), 'true');
    assert.equal(advPanel.hidden, false);

    // Token visibility toggle works
    const tokenInput = dialog.querySelector('input[data-key="botToken"]');
    const toggleBtn = dialog.querySelector('button[data-action="toggle-token"]');
    assert.equal(tokenInput.type, 'password');
    assert.equal(toggleBtn.textContent, 'Show');
    toggleBtn.click();
    assert.equal(tokenInput.type, 'text');
    assert.equal(toggleBtn.textContent, 'Hide');
  } finally {
    dom.window.close();
  }
});

test('inline URL validation blocks invalid Bot Address and Test Connection reports clear feedback', async () => {
  const { dom, w, store, xhrCalls } = bootThreads(buildSampleCarouselPostHtml(), {
    configOverride: {
      botBaseUrl: 'https://valid.example.workers.dev',
      botToken: 'tok_123',
      threadsCookie: 'sessionid=s1',
    },
  });

  try {
    w.document.getElementById('jy-threads-tg-fab').click();
    const dialog = w.document.getElementById('jy-threads-tg-dialog');
    const urlInput = dialog.querySelector('input[data-key="botBaseUrl"]');
    const urlHint = dialog.querySelector('[data-url-hint]');
    const saveBtn = dialog.querySelector('button[data-action="save"]');
    const testBtn = dialog.querySelector('button[data-action="test-connection"]');
    const testStatus = dialog.querySelector('[data-test-status]');

    // Valid initial URL
    assert.equal(urlHint.dataset.state, 'valid');
    assert.equal(urlHint.textContent, 'Valid URL');

    // Invalid URL blocks save
    urlInput.value = 'not-a-valid-url';
    urlInput.dispatchEvent(new w.Event('input', { bubbles: true }));
    assert.equal(urlHint.dataset.state, 'error');
    assert.equal(urlInput.getAttribute('aria-invalid'), 'true');

    saveBtn.click();
    assert.ok(w.document.getElementById('jy-threads-tg-dialog'), 'Modal must stay open on invalid URL');
    assert.equal(
      store.get('threads_jy_tg_config_v1').botBaseUrl,
      'https://valid.example.workers.dev',
      'Invalid URL must not overwrite saved config',
    );

    // Fix URL and test connection (401 -> auth error, 400 -> reachable & authorized)
    urlInput.value = 'https://newbot.example.workers.dev';
    urlInput.dispatchEvent(new w.Event('input', { bubbles: true }));
    assert.equal(urlHint.dataset.state, 'valid');

    w.GM_xmlhttpRequest = (opts) => {
      xhrCalls.push(opts);
      opts.onload({ status: 401, responseText: 'unauthorized' });
    };
    testBtn.click();
    await tick();
    assert.equal(xhrCalls.length, 1);
    assert.deepEqual(JSON.parse(xhrCalls[0].data), { dryRun: true });
    assert.equal(testStatus.dataset.state, 'error');
    assert.match(testStatus.textContent, /Bot Token was rejected/i);

    w.GM_xmlhttpRequest = (opts) => {
      xhrCalls.push(opts);
      opts.onload({ status: 400, responseText: '{"error":"url required"}' });
    };
    testBtn.click();
    await tick();
    assert.equal(xhrCalls.length, 2);
    assert.equal(testStatus.dataset.state, 'ok');
    assert.match(testStatus.textContent, /Connection succeeded/i);
  } finally {
    dom.window.close();
  }
});

test('blocked post send is preserved and automatically resumed after saving valid settings', async () => {
  const { dom, w, xhrCalls } = bootThreads(buildSampleCarouselPostHtml(), {
    gmCookieList: (_details, cb) => {
      cb([{ name: 'sessionid', value: 'auto_sess_1' }]);
    },
  });

  try {
    const postBtn = w.document.querySelector('.jy-threads-tg-btn');
    postBtn.click();
    await tick();

    assert.equal(xhrCalls.length, 0);
    const dialog = w.document.getElementById('jy-threads-tg-dialog');
    assert.ok(dialog);
    assert.match(dialog.querySelector('[data-notice]').textContent, /1 post waiting to send/i);
    assert.equal(dialog.querySelector('button[data-action="save"]').textContent, 'Save & Send Post');

    // Fill essential fields and auto-detect login
    dialog.querySelector('input[data-key="botBaseUrl"]').value = 'https://bot.example.workers.dev';
    dialog.querySelector('input[data-key="botToken"]').value = 'tok_resume';
    dialog.querySelector('button[data-action="read-cookie"]').click();
    await tick();

    w.GM_xmlhttpRequest = (opts) => {
      xhrCalls.push(opts);
      opts.onload({ status: 200, responseText: '{"ok":true}' });
    };

    dialog.querySelector('button[data-action="save"]').click();
    await tick();

    assert.equal(w.document.getElementById('jy-threads-tg-dialog'), null);
    assert.equal(xhrCalls.length, 1, 'Pending post should resume and send automatically');
    assert.equal(xhrCalls[0].url, 'https://bot.example.workers.dev/v1/threads-push');
    assert.equal(xhrCalls[0].headers.Authorization, 'Bearer tok_resume');
    const body = JSON.parse(xhrCalls[0].data);
    assert.equal(body.url, 'https://www.threads.com/@gelukkig_ly/post/DgrZbz4k62a');
    assert.equal(body.cookie, 'sessionid=auto_sess_1');
    assert.equal(postBtn.dataset.state, 'done');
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

test('Reset Defaults requires two-step inline confirmation before clearing saved credentials', () => {
  const { dom, w, store } = bootThreads(buildSampleCarouselPostHtml(), {
    configOverride: {
      botBaseUrl: 'https://keepme.example.workers.dev',
      botToken: 'keep_token',
      threadsCookie: 'sessionid=keep_sess',
    },
  });

  try {
    w.document.getElementById('jy-threads-tg-fab').click();
    const dialog = w.document.getElementById('jy-threads-tg-dialog');
    const resetBtn = dialog.querySelector('button[data-action="reset"]');

    // First click arms confirmation without clearing credentials
    resetBtn.click();
    assert.equal(resetBtn.dataset.confirmReset, '1');
    assert.equal(resetBtn.textContent, 'Confirm Reset?');
    assert.equal(store.get('threads_jy_tg_config_v1').botBaseUrl, 'https://keepme.example.workers.dev');
    assert.equal(store.get('threads_jy_tg_config_v1').botToken, 'keep_token');

    // Second click confirms and resets
    resetBtn.click();
    assert.equal(resetBtn.dataset.confirmReset, undefined);
    assert.equal(resetBtn.textContent, 'Reset Defaults');
    assert.equal(store.get('threads_jy_tg_config_v1').botBaseUrl, '');
    assert.equal(store.get('threads_jy_tg_config_v1').botToken, '');
    assert.equal(store.get('threads_jy_tg_config_v1').threadsCookie, '');
  } finally {
    dom.window.close();
  }
});

test('touch long-press opens settings modal and host theme adapts light/dark mode', async () => {
  const { dom, w } = bootThreads(buildSampleCarouselPostHtml());

  try {
    // Light mode by default
    const fab = w.document.getElementById('jy-threads-tg-fab');
    assert.equal(fab.dataset.theme, 'light');

    // Switch host to Threads dark mode
    w.document.documentElement.classList.add('__fb-dark-mode');
    await tick(20);
    assert.equal(fab.dataset.theme, 'dark');

    // Simulate touch long-press on post send button
    const postBtn = w.document.querySelector('.jy-threads-tg-btn');
    postBtn.dispatchEvent(new w.Event('touchstart', { bubbles: true }));
    await tick(600);
    postBtn.dispatchEvent(new w.Event('touchend', { bubbles: true }));

    const dialog = w.document.getElementById('jy-threads-tg-dialog');
    const overlay = w.document.getElementById('jy-threads-tg-overlay');
    assert.ok(dialog, 'Touch long-press should open settings modal');
    assert.equal(dialog.dataset.theme, 'dark');
    assert.equal(overlay.dataset.theme, 'dark');

    // Switch back to light mode dynamically
    w.document.documentElement.classList.remove('__fb-dark-mode');
    w.document.documentElement.classList.add('__fb-light-mode');
    await tick(20);
    assert.equal(dialog.dataset.theme, 'light');
    assert.equal(fab.dataset.theme, 'light');
  } finally {
    dom.window.close();
  }
});

test('failed send renders interactive persistent error toast with XSS-safe text, Retry, Open Settings, and Dismiss (fused from PR #27)', async () => {
  const { dom, w, xhrCalls } = bootThreads(buildSampleCarouselPostHtml(), {
    configOverride: {
      botBaseUrl: 'https://bot.example.workers.dev',
      botToken: 'tok_fail',
      threadsCookie: 'sessionid=s1',
    },
  });

  try {
    let attempt = 0;
    w.GM_xmlhttpRequest = (opts) => {
      xhrCalls.push(opts);
      attempt += 1;
      if (attempt === 1) {
        opts.onload({ status: 500, responseText: '{"error":"<img src=x onerror=alert(1)>"}' });
      } else {
        opts.onload({ status: 200, responseText: '{"ok":true}' });
      }
    };

    const postBtn = w.document.querySelector('.jy-threads-tg-btn');
    postBtn.click();
    await tick();

    const toast = w.document.getElementById('jy-threads-tg-toast');
    assert.ok(toast);
    assert.equal(toast.dataset.type, 'error');
    assert.equal(toast.dataset.interactive, '1');
    assert.equal(toast.getAttribute('role'), 'alert');
    assert.equal(toast.querySelector('img'), null, 'Error message must be rendered via textContent only');
    assert.match(toast.textContent, /<img src=x onerror=alert\(1\)>/);

    // Retry succeeds and clears toast
    const retryBtn = toast.querySelector('[data-toast-action="retry"]');
    assert.ok(retryBtn);
    retryBtn.click();
    await tick();
    assert.equal(xhrCalls.length, 2);
    assert.equal(postBtn.dataset.state, 'done');

    // Trigger another error and test Open Settings + Dismiss
    attempt = 0;
    postBtn.click();
    await tick();
    const errToast = w.document.getElementById('jy-threads-tg-toast');
    assert.ok(errToast);
    errToast.querySelector('[data-toast-action="open-settings"]').click();
    const dialog = w.document.getElementById('jy-threads-tg-dialog');
    assert.ok(dialog);
    assert.match(dialog.querySelector('[data-notice]').textContent, /Send failed/i);
    assert.equal(w.document.getElementById('jy-threads-tg-toast'), null);

    dialog.querySelector('button[data-action="close"]').click();
    attempt = 0;
    postBtn.click();
    await tick();
    w.document.querySelector('#jy-threads-tg-toast [data-toast-action="dismiss"]').click();
    assert.equal(w.document.getElementById('jy-threads-tg-toast'), null);
  } finally {
    dom.window.close();
  }
});

test('Test Connection guards against duplicate clicks and ignores late callbacks after modal closes (fused from PR #27)', async () => {
  const { dom, w, xhrCalls } = bootThreads(buildSampleCarouselPostHtml(), {
    configOverride: {
      botBaseUrl: 'https://bot.example.workers.dev',
      botToken: 'tok_guard',
      threadsCookie: 'sessionid=s1',
    },
  });

  try {
    let pendingOnload = null;
    w.GM_xmlhttpRequest = (opts) => {
      xhrCalls.push(opts);
      pendingOnload = opts.onload;
    };

    w.document.getElementById('jy-threads-tg-fab').click();
    const dialog = w.document.getElementById('jy-threads-tg-dialog');
    const testBtn = dialog.querySelector('button[data-action="test-connection"]');
    const statusEl = dialog.querySelector('[data-test-status]');

    // Double click while in flight sends only one request
    testBtn.click();
    testBtn.click();
    assert.equal(xhrCalls.length, 1);
    assert.equal(testBtn.disabled, true);
    assert.deepEqual(JSON.parse(xhrCalls[0].data), { dryRun: true });

    // Close modal before callback fires -> late callback must be ignored cleanly
    dialog.querySelector('button[data-action="close"]').click();
    assert.equal(w.document.getElementById('jy-threads-tg-dialog'), null);
    pendingOnload({ status: 200, responseText: 'ok' });
    await tick();
    assert.equal(statusEl.dataset.state, 'info');
    assert.doesNotMatch(statusEl.textContent, /Connection succeeded/i);
  } finally {
    dom.window.close();
  }
});
