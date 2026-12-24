const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.resolve(__dirname, '..');
const scriptSrc = fs.readFileSync(path.join(root, 'bilibili-comment-export-markdown-ios.user.js'), 'utf8');

const tick = (ms = 30) => new Promise(resolve => setTimeout(resolve, ms));

async function waitFor(predicate, timeoutMs = 1500) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const val = predicate();
    if (val) return val;
    await tick(15);
  }
  return predicate();
}

function buildToolbarHtml({ withRight = true } = {}) {
  return `
    <div id="app">
      <h1>测试视频标题_哔哩哔哩_bilibili</h1>
      <div id="arc_toolbar_report" class="video-toolbar-container">
        <div class="video-toolbar-left">
          <div class="video-toolbar-left-main">
            <div class="toolbar-left-item-wrap">
              <div class="video-like video-toolbar-left-item">点赞</div>
            </div>
            <div class="toolbar-left-item-wrap">
              <div class="video-coin video-toolbar-left-item">投币</div>
            </div>
          </div>
        </div>
        ${withRight ? `
        <div class="video-toolbar-right">
          <div class="video-complaint video-toolbar-right-item toolbar-right-complaint">稿件举报</div>
          <div class="video-note video-toolbar-right-item toolbar-right-note">记笔记</div>
          <div class="video-tool-more video-toolbar-right-item">更多</div>
        </div>` : ''}
      </div>
    </div>
  `;
}

function createFixture({ html, url = 'https://www.bilibili.com/video/BV1xx411c7mD/', fetchImpl, initialState, hydrated = true } = {}) {
  const dom = new JSDOM(`<!DOCTYPE html><html><head></head><body>${html || ''}</body></html>`, {
    url,
    runScripts: 'outside-only',
  });
  const w = dom.window;

  // Keep timers fast in jsdom while preserving debounce/fallback ordering.
  const nativeSetTimeout = w.setTimeout.bind(w);
  w.setTimeout = (fn, ms, ...args) => nativeSetTimeout(fn, Math.min(Number(ms) || 0, 25), ...args);

  if (initialState) {
    w.__INITIAL_STATE__ = initialState;
    if (hydrated) {
      const app = w.document.querySelector('#app');
      if (app) app.__vue__ = {};
    }
  }

  const createdFiles = [];
  const clickedDownloads = [];

  if (!w.File) {
    w.File = class File {
      constructor(parts, name, opts = {}) {
        this.parts = parts;
        this.name = name;
        this.type = opts.type || '';
      }
    };
  }
  w.URL.createObjectURL = (file) => {
    createdFiles.push(file);
    return `blob:mock/${createdFiles.length}`;
  };
  w.URL.revokeObjectURL = () => {};
  w.HTMLAnchorElement.prototype.click = function () {
    clickedDownloads.push({ href: this.href, download: this.download });
  };

  if (fetchImpl) {
    w.fetch = fetchImpl;
  }

  w.eval(scriptSrc);

  return {
    dom,
    w,
    doc: w.document,
    createdFiles,
    clickedDownloads,
  };
}

test('embeds natively in #arc_toolbar_report .video-toolbar-right before .video-tool-more', async () => {
  const f = createFixture({ html: buildToolbarHtml({ withRight: true }) });
  try {
    const doc = f.doc;
    assert.equal(doc.querySelectorAll('#bce-style').length, 1);

    const btn = doc.querySelector('#bce-button');
    assert.ok(btn, 'expected #bce-button to mount');

    const right = doc.querySelector('.video-toolbar-right');
    const more = doc.querySelector('.video-tool-more');
    assert.equal(btn.parentElement, right);
    assert.equal(btn.nextElementSibling, more);
    assert.ok(btn.classList.contains('video-toolbar-right-item'));
    assert.ok(btn.classList.contains('bce-inline'));
    assert.equal(btn.dataset.bceMode, 'toolbar-right');

    const icon = btn.querySelector('svg.video-toolbar-item-icon.bce-icon');
    assert.ok(icon, 'expected SVG icon inside #bce-button');
    assert.equal(icon.querySelectorAll('path').length, 3);

    const label = btn.querySelector('span.video-toolbar-item-text.bce-label');
    assert.ok(label, 'expected .bce-label span inside #bce-button');
    assert.equal(label.textContent, '导出评论');
  } finally {
    f.dom.window.close();
  }
});

test('preserves SVG icon during and after export', async () => {
  let resolveReply;
  const replyPromise = new Promise(resolve => { resolveReply = resolve; });

  const f = createFixture({
    html: buildToolbarHtml({ withRight: true }),
    initialState: { aid: 123456, bvid: 'BV1xx411c7mD' },
    fetchImpl: async (url) => {
      const u = String(url);
      if (u.includes('/x/v2/reply/main?')) {
        await replyPromise;
        return {
          ok: true,
          json: async () => ({
            code: 0,
            data: {
              cursor: { is_end: true, next: 0 },
              replies: [
                {
                  rpid: 101,
                  ctime: 1700000000,
                  like: 5,
                  rcount: 0,
                  member: { uname: '测试用户' },
                  content: { message: '第一条评论' },
                  reply_control: { location: 'IP属地：北京' },
                  replies: [],
                },
              ],
            },
          }),
        };
      }
      throw new Error(`Unexpected fetch: ${u}`);
    },
  });

  try {
    const btn = f.doc.querySelector('#bce-button');
    btn.click();

    await waitFor(() => btn.disabled === true);
    assert.equal(btn.disabled, true);
    assert.equal(btn.querySelector('.bce-label').textContent, '导出中…');
    assert.ok(btn.querySelector('svg.bce-icon'), 'SVG icon must stay intact while exporting');

    resolveReply();
    await waitFor(() => btn.disabled === false);

    assert.equal(btn.disabled, false);
    assert.equal(btn.querySelector('.bce-label').textContent, '导出评论');
    assert.ok(btn.querySelector('svg.bce-icon'), 'SVG icon must stay intact after export');
    assert.equal(f.clickedDownloads.length, 1);
    assert.match(f.clickedDownloads[0].download, /^测试视频标题_评论_.*\.md$/);
    assert.equal(f.createdFiles.length, 1);
  } finally {
    f.dom.window.close();
  }
});

test('re-mounts cleanly after Vue replaces #arc_toolbar_report', async () => {
  const f = createFixture({ html: buildToolbarHtml({ withRight: true }) });
  try {
    const doc = f.doc;
    const oldToolbar = doc.querySelector('#arc_toolbar_report');
    oldToolbar.remove();

    const wrapper = doc.createElement('div');
    wrapper.innerHTML = buildToolbarHtml({ withRight: true });
    const newToolbar = wrapper.querySelector('#arc_toolbar_report');
    doc.querySelector('#app').appendChild(newToolbar);

    const remounted = await waitFor(() => {
      const b = doc.querySelector('#bce-button');
      return b && newToolbar.contains(b) ? b : null;
    });

    assert.ok(remounted, 'expected #bce-button to re-mount into new toolbar');
    assert.equal(doc.querySelectorAll('#bce-button').length, 1);
    assert.equal(remounted.parentElement, newToolbar.querySelector('.video-toolbar-right'));
    assert.equal(remounted.nextElementSibling, newToolbar.querySelector('.video-tool-more'));
  } finally {
    f.dom.window.close();
  }
});

test('falls back to .video-toolbar-left-main when .video-toolbar-right is absent', async () => {
  const f = createFixture({ html: buildToolbarHtml({ withRight: false }) });
  try {
    const btn = f.doc.querySelector('#bce-button');
    const leftMain = f.doc.querySelector('.video-toolbar-left-main');
    assert.ok(btn);
    assert.equal(btn.parentElement, leftMain);
    assert.equal(btn.dataset.bceMode, 'toolbar-left');
    assert.ok(btn.classList.contains('video-toolbar-left-item'));
    assert.ok(btn.classList.contains('bce-inline'));
    assert.ok(btn.classList.contains('bce-in-left'));
    assert.equal(btn.querySelector('.bce-label').textContent, '导出评论');
  } finally {
    f.dom.window.close();
  }
});

test('falls back to floating button when toolbar is missing, then upgrades to inline when toolbar arrives', async () => {
  const f = createFixture({ html: '<div id="app"></div>' });
  try {
    const doc = f.doc;
    const floatingBtn = await waitFor(() => {
      const b = doc.querySelector('#bce-button');
      return b && b.classList.contains('bce-floating') ? b : null;
    });

    assert.ok(floatingBtn, 'expected floating fallback button when toolbar is missing');
    assert.equal(floatingBtn.parentElement, doc.body);
    assert.equal(floatingBtn.dataset.bceMode, 'floating');
    assert.equal(floatingBtn.querySelector('.bce-label').textContent, '导出 Markdown');

    const holder = doc.createElement('div');
    holder.innerHTML = buildToolbarHtml({ withRight: true });
    doc.querySelector('#app').appendChild(holder.querySelector('#arc_toolbar_report'));

    const inlineBtn = await waitFor(() => {
      const b = doc.querySelector('#bce-button');
      return b && b.classList.contains('bce-inline') ? b : null;
    });

    assert.ok(inlineBtn, 'expected floating button to upgrade to inline once toolbar arrives');
    assert.equal(doc.querySelectorAll('#bce-button').length, 1);
    assert.equal(inlineBtn.parentElement, doc.querySelector('.video-toolbar-right'));
    assert.equal(inlineBtn.nextElementSibling, doc.querySelector('.video-tool-more'));
    assert.equal(inlineBtn.querySelector('.bce-label').textContent, '导出评论');
  } finally {
    f.dom.window.close();
  }
});

test('defers injection while #app[data-server-rendered="true"] is unhydrated, then mounts inline once Vue hydrates', async () => {
  const ssrHtml = buildToolbarHtml({ withRight: true }).replace('<div id="app">', '<div id="app" data-server-rendered="true">');
  const f = createFixture({
    html: ssrHtml,
    initialState: { aid: 123456, bvid: 'BV1xx411c7mD' },
    hydrated: false,
  });
  try {
    const doc = f.doc;
    await tick(60);
    assert.equal(doc.querySelector('#bce-button'), null, 'must not inject or show floating button before SSR hydration completes');

    const app = doc.querySelector('#app');
    const toolbar = doc.querySelector('#arc_toolbar_report');
    app.removeAttribute('data-server-rendered');
    toolbar.__vue__ = {};

    const btn = await waitFor(() => doc.querySelector('#bce-button'));
    assert.ok(btn, 'expected #bce-button to mount once Vue hydrates');
    assert.equal(btn.parentElement, doc.querySelector('.video-toolbar-right'));
    assert.equal(btn.nextElementSibling, doc.querySelector('.video-tool-more'));
    assert.ok(btn.classList.contains('bce-inline'));
  } finally {
    f.dom.window.close();
  }
});

test('defers injection when window.__INITIAL_STATE__ exists without Vue instance, then mounts via poller once __vue__ attaches', async () => {
  const f = createFixture({
    html: buildToolbarHtml({ withRight: true }),
    initialState: { aid: 123456, bvid: 'BV1xx411c7mD' },
    hydrated: false,
  });
  try {
    const doc = f.doc;
    await tick(60);
    assert.equal(doc.querySelector('#bce-button'), null, 'must defer injection while __INITIAL_STATE__ is present without Vue instance');

    doc.querySelector('#app').__vue__ = {};

    const btn = await waitFor(() => doc.querySelector('#bce-button'));
    assert.ok(btn, 'expected poller to mount #bce-button once __vue__ attaches');
    assert.equal(btn.parentElement, doc.querySelector('.video-toolbar-right'));
    assert.equal(btn.nextElementSibling, doc.querySelector('.video-tool-more'));
    assert.ok(btn.classList.contains('bce-inline'));
  } finally {
    f.dom.window.close();
  }
});

test('paginates /x/v2/reply/main via cursor.next, deduplicates rpids, and formats reply_control.location', async () => {
  const seenUrls = [];
  const f = createFixture({
    html: buildToolbarHtml({ withRight: true }),
    url: 'https://www.bilibili.com/list/watchlater?bvid=BV12PUCzuE8C',
    fetchImpl: async (url) => {
      const u = String(url);
      seenUrls.push(u);
      if (u.includes('/x/web-interface/view?bvid=BV12PUCzuE8C')) {
        return { ok: true, json: async () => ({ code: 0, data: { aid: 999888 } }) };
      }
      if (u.includes('/x/v2/reply/main?') && u.includes('next=0')) {
        return {
          ok: true,
          json: async () => ({
            code: 0,
            data: {
              cursor: { is_end: false, next: 42 },
              replies: [
                {
                  rpid: 1,
                  ctime: 1700000000,
                  like: 10,
                  rcount: 0,
                  member: { uname: '用户A' },
                  content: { message: '第一页评论' },
                  reply_control: { location: 'IP属地：上海' },
                  replies: [],
                },
              ],
            },
          }),
        };
      }
      if (u.includes('/x/v2/reply/main?') && u.includes('next=42')) {
        return {
          ok: true,
          json: async () => ({
            code: 0,
            data: {
              cursor: { is_end: true, next: 0 },
              replies: [
                {
                  rpid: 1,
                  ctime: 1700000000,
                  like: 10,
                  rcount: 0,
                  member: { uname: '用户A' },
                  content: { message: '重复评论' },
                  replies: [],
                },
                {
                  rpid: 2,
                  ctime: 1700000100,
                  like: 2,
                  rcount: 0,
                  member: { uname: '用户B' },
                  content: { message: '第二页评论' },
                  reply_control: { location: 'IP属地：广东' },
                  replies: [],
                },
              ],
            },
          }),
        };
      }
      throw new Error(`Unexpected fetch: ${u}`);
    },
  });

  try {
    const btn = f.doc.querySelector('#bce-button');
    btn.click();
    await waitFor(() => f.createdFiles.length === 1);

    assert.ok(seenUrls.some(u => u.includes('/x/web-interface/view?bvid=BV12PUCzuE8C')));
    assert.ok(seenUrls.some(u => u.includes('/x/v2/reply/main?') && u.includes('oid=999888') && u.includes('next=0')));
    assert.ok(seenUrls.some(u => u.includes('/x/v2/reply/main?') && u.includes('oid=999888') && u.includes('next=42')));

    const file = f.createdFiles[0];
    const md = file.parts
      ? file.parts.join('')
      : await new Promise((resolve, reject) => {
          const reader = new f.w.FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(reader.error);
          reader.readAsText(file);
        });
    assert.match(md, /评论总数：2 条/);
    assert.match(md, /\*\*用户A\*\* → IP属地：上海/);
    assert.match(md, /\*\*用户B\*\* → IP属地：广东/);
    assert.ok(!md.includes('重复评论'), 'duplicate rpid across cursor pages must be deduplicated');
  } finally {
    f.dom.window.close();
  }
});

test('reads aid/bvid from mobile m.bilibili.com __INITIAL_STATE__.video.viewInfo', async () => {
  const seenUrls = [];
  const f = createFixture({
    html: '<div id="app"><div class="m-navbar"></div><h1>移动端视频</h1></div>',
    url: 'https://m.bilibili.com/video/BV12PUCzuE8C',
    initialState: { video: { viewInfo: { aid: 777666, bvid: 'BV12PUCzuE8C' } } },
    fetchImpl: async (url) => {
      const u = String(url);
      seenUrls.push(u);
      if (u.includes('/x/v2/reply/main?') && u.includes('oid=777666')) {
        return {
          ok: true,
          json: async () => ({
            code: 0,
            data: { cursor: { is_end: true, next: 0 }, replies: [] },
          }),
        };
      }
      throw new Error(`Unexpected fetch: ${u}`);
    },
  });

  try {
    const btn = await waitFor(() => f.doc.querySelector('#bce-button'));
    assert.ok(btn, 'expected floating button on mobile page');
    btn.click();
    await waitFor(() => f.createdFiles.length === 1);
    assert.ok(seenUrls.some(u => u.includes('oid=777666')));
  } finally {
    f.dom.window.close();
  }
});
