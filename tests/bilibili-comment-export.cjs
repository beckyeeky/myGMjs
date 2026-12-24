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

    await waitFor(() => btn.dataset.bceState === 'fetching');
    assert.equal(btn.disabled, false, '#bce-button must stay enabled during fetching so tapping aborts');
    assert.equal(btn.dataset.bceState, 'fetching');
    assert.equal(btn.querySelector('.bce-label').textContent, '停止导出');
    assert.ok(btn.querySelector('svg.bce-icon'), 'SVG icon must stay intact while exporting');

    resolveReply();
    await waitFor(() => btn.dataset.bceState === 'idle');

    assert.equal(btn.disabled, false);
    assert.equal(btn.dataset.bceState, 'idle');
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

function makeReply(rpid, uname, message, { rcount = 0, replies = [] } = {}) {
  return {
    rpid,
    ctime: 1700000000 + rpid,
    like: 2,
    rcount,
    member: { uname },
    content: { message },
    replies,
  };
}

async function readFileText(w, file) {
  if (typeof file.text === 'function') return file.text();
  if (Array.isArray(file.parts)) return file.parts.join('');
  return new Promise((resolve, reject) => {
    const reader = new w.FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('FileReader failed'));
    reader.readAsText(file);
  });
}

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

    const md = await readFileText(f.w, f.createdFiles[0]);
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

test('retries HTTP 429 (honoring Retry-After), HTTP 503, network error, and Bilibili -412/-509/-799 with progress bar status', async () => {
  const seenRetryTexts = [];
  const requestedTimeouts = [];
  let page1Calls = 0;
  let page2Calls = 0;

  const page1Replies = Array.from({ length: 20 }, (_, i) => makeReply(100 + i, `用户${i}`, `主评论${i}`));
  const page2Replies = [makeReply(200, '末页用户', '第二页主评论')];

  const f = createFixture({
    html: buildToolbarHtml({ withRight: true }),
    initialState: { aid: 999, bvid: 'BV1xx411c7mD' },
    fetchImpl: async (url) => {
      const u = new URL(String(url));
      const next = Number(u.searchParams.get('next'));
      const bar = f.doc.querySelector('#bce-progress-bar .bce-progress-sub');
      if (bar && bar.textContent) seenRetryTexts.push(bar.textContent);

      if (u.pathname === '/x/v2/reply/main' && next === 0) {
        page1Calls += 1;
        if (page1Calls === 1) {
          return {
            ok: false,
            status: 429,
            headers: { get: (k) => (k.toLowerCase() === 'retry-after' ? '7' : null) },
          };
        }
        if (page1Calls === 2) {
          return { ok: true, json: async () => ({ code: -412, message: '请求被拦截' }) };
        }
        if (page1Calls === 3) {
          return { ok: false, status: 503, headers: { get: () => null } };
        }
        return { ok: true, json: async () => ({ code: 0, data: { cursor: { is_end: false, next: 20 }, replies: page1Replies } }) };
      }

      if (u.pathname === '/x/v2/reply/main' && next === 20) {
        page2Calls += 1;
        if (page2Calls === 1) {
          return { ok: true, json: async () => ({ code: -509, message: '请求过于频繁' }) };
        }
        if (page2Calls === 2) {
          return { ok: true, json: async () => ({ code: -799, message: '限流' }) };
        }
        if (page2Calls === 3) {
          throw new TypeError('Failed to fetch');
        }
        return { ok: true, json: async () => ({ code: 0, data: { cursor: { is_end: true, next: 0 }, replies: page2Replies } }) };
      }

      throw new Error(`Unexpected url: ${url}`);
    },
  });

  // Wrap setTimeout to observe the requested Retry-After delay while keeping execution fast.
  const wrappedSetTimeout = f.w.setTimeout;
  f.w.setTimeout = (fn, ms, ...args) => {
    requestedTimeouts.push(Number(ms));
    const sub = f.doc.querySelector('#bce-progress-bar .bce-progress-sub');
    if (sub && sub.classList.contains('is-retry')) {
      seenRetryTexts.push(sub.textContent);
    }
    return wrappedSetTimeout(fn, ms, ...args);
  };

  try {
    const btn = f.doc.querySelector('#bce-button');
    btn.click();

    await waitFor(() => f.clickedDownloads.length === 1, 3000);
    assert.equal(page1Calls, 4, 'page 1 should succeed on 4th attempt after 429, -412, 503');
    assert.equal(page2Calls, 4, 'page 2 should succeed on 4th attempt after -509, -799, network error');
    assert.ok(requestedTimeouts.includes(7000), 'Retry-After: 7 header must request a 7000ms wait');
    assert.ok(
      seenRetryTexts.some(t => t.includes('HTTP 429') && t.includes('7 秒后重试 (1/5)')),
      `expected retry countdown for HTTP 429 in progress bar, got: ${JSON.stringify(seenRetryTexts)}`
    );
    assert.ok(
      seenRetryTexts.some(t => t.includes('-412') && t.includes('(2/5)')),
      `expected retry status for Bilibili -412, got: ${JSON.stringify(seenRetryTexts)}`
    );
    assert.equal(f.doc.querySelector('#bce-progress-bar'), null, 'progress bar must hide after completion');
    assert.equal(f.doc.querySelector('#bce-recovery-backdrop'), null, 'recovery sheet must not open on success');

    const md = await readFileText(f.w, f.createdFiles[0]);
    assert.match(md, /- 评论总数：21 条（主评论 \+ 楼中楼）/);
    assert.doesNotMatch(md, /导出状态：部分导出/);
  } finally {
    f.dom.window.close();
  }
});

test('opens recovery sheet when retries exhaust and resumes from failed sub-reply root without re-fetching earlier pages', async () => {
  const mainCalls = [];
  const subCalls = [];
  let failRoot2 = true;

  const mainPage1 = [
    makeReply(1001, '一楼', '第一条主评论', { rcount: 2 }),
    makeReply(1002, '二楼', '第二条主评论', { rcount: 2 }),
  ];

  const f = createFixture({
    html: buildToolbarHtml({ withRight: true }),
    initialState: { aid: 777, bvid: 'BV1xx411c7mD' },
    fetchImpl: async (url) => {
      const u = new URL(String(url));
      if (u.pathname === '/x/v2/reply/main') {
        mainCalls.push(Number(u.searchParams.get('next')));
        return { ok: true, json: async () => ({ code: 0, data: { cursor: { is_end: true, next: 0 }, replies: mainPage1 } }) };
      }
      if (u.pathname === '/x/v2/reply/reply') {
        const root = Number(u.searchParams.get('root'));
        const pn = Number(u.searchParams.get('pn'));
        subCalls.push({ root, pn });
        if (root === 1001) {
          return {
            ok: true,
            json: async () => ({
              code: 0,
              data: {
                replies: [
                  makeReply(2001, '楼中楼A', '回复一楼A'),
                  makeReply(2002, '楼中楼B', '回复一楼B'),
                ],
              },
            }),
          };
        }
        if (root === 1002) {
          if (failRoot2) {
            return { ok: false, status: 429, headers: { get: () => null } };
          }
          return {
            ok: true,
            json: async () => ({
              code: 0,
              data: {
                replies: [
                  makeReply(3001, '楼中楼C', '回复二楼C'),
                  makeReply(3002, '楼中楼D', '回复二楼D'),
                ],
              },
            }),
          };
        }
      }
      throw new Error(`Unexpected url: ${url}`);
    },
  });

  try {
    const btn = f.doc.querySelector('#bce-button');
    btn.click();

    const sheet = await waitFor(() => f.doc.querySelector('#bce-recovery-sheet'), 3000);
    assert.ok(sheet, 'recovery sheet should open after 5 retries exhaust');
    assert.equal(mainCalls.length, 1, 'main page 1 should have been fetched once');
    assert.equal(subCalls.filter(c => c.root === 1001).length, 1, 'root 1001 fetched once');
    assert.equal(subCalls.filter(c => c.root === 1002).length, 6, 'root 1002 should have 1 initial + 5 retries');

    assert.equal(sheet.querySelector('.bce-sheet-counts').textContent, '已获取 2 条主评论 · 2 条楼中楼');
    assert.match(sheet.querySelector('.bce-sheet-reason').textContent, /第 2 条楼中楼.*HTTP 429.*重试 5 次后暂停/);

    // Now allow root 1002 to succeed and click "重试当前页"
    failRoot2 = false;
    sheet.querySelector('[data-bce-action="retry-page"]').click();

    await waitFor(() => f.clickedDownloads.length === 1, 3000);
    assert.equal(f.doc.querySelector('#bce-recovery-sheet'), null, 'sheet closes after retry completes');
    assert.equal(mainCalls.length, 1, 'must NOT re-fetch main replies on retry');
    assert.equal(subCalls.filter(c => c.root === 1001).length, 1, 'must NOT re-fetch earlier root 1001');
    assert.equal(subCalls.filter(c => c.root === 1002).length, 7, 'resumes directly at failed root 1002');
    assert.equal(btn.disabled, false, 'export button re-enabled after completion');

    const md = await readFileText(f.w, f.createdFiles[0]);
    assert.match(md, /- 评论总数：6 条（主评论 \+ 楼中楼）/);
    assert.match(md, /回复二楼D/);
  } finally {
    f.dom.window.close();
  }
});

test('Cancel aborts in-flight fetch within 100ms, opens recovery sheet, and Export partial Markdown invokes navigator.share synchronously', async () => {
  let abortedAt = 0;
  let page2FetchStarted = false;
  let shareCalledSynchronously = false;
  let inClickHandler = false;
  const sharedPayloads = [];

  const mainPage1 = Array.from({ length: 20 }, (_, i) => makeReply(500 + i, `用户${i}`, `评论内容${i}`));

  const f = createFixture({
    html: buildToolbarHtml({ withRight: true }),
    initialState: { aid: 888, bvid: 'BV1xx411c7mD' },
    fetchImpl: (url, opts = {}) => {
      const u = new URL(String(url));
      const next = Number(u.searchParams.get('next'));
      if (u.pathname === '/x/v2/reply/main' && next === 0) {
        return Promise.resolve({ ok: true, json: async () => ({ code: 0, data: { cursor: { is_end: false, next: 20 }, replies: mainPage1 } }) });
      }
      // Page 2 hangs until aborted via signal
      page2FetchStarted = true;
      return new Promise((_, reject) => {
        const onAbort = () => {
          abortedAt = Date.now();
          const err = new Error('Aborted');
          err.name = 'AbortError';
          reject(err);
        };
        if (opts.signal?.aborted) onAbort();
        else opts.signal?.addEventListener('abort', onAbort, { once: true });
      });
    },
  });

  f.w.navigator.canShare = () => true;
  f.w.navigator.share = async (payload) => {
    if (inClickHandler) shareCalledSynchronously = true;
    sharedPayloads.push(payload);
  };

  try {
    const btn = f.doc.querySelector('#bce-button');
    btn.click();

    const cancelBtn = await waitFor(() => {
      if (page2FetchStarted) {
        return f.doc.querySelector('#bce-cancel-btn');
      }
      return null;
    }, 2000);
    assert.ok(cancelBtn, 'expected enabled Cancel button in progress bar');
    assert.equal(cancelBtn.disabled, false);

    const cancelClickTime = Date.now();
    cancelBtn.click();

    const sheet = await waitFor(() => f.doc.querySelector('#bce-recovery-sheet'), 1000);
    assert.ok(sheet, 'recovery sheet should open after cancelling with collected comments');
    assert.ok(abortedAt > 0, 'in-flight fetch must receive abort signal');
    assert.ok(abortedAt - cancelClickTime < 100, `abort took ${abortedAt - cancelClickTime}ms, expected < 100ms`);
    assert.equal(sheet.querySelector('.bce-sheet-counts').textContent, '已获取 20 条主评论 · 0 条楼中楼');
    assert.match(sheet.querySelector('.bce-sheet-reason').textContent, /用户手动取消/);

    const exportBtn = sheet.querySelector('[data-bce-action="export-partial"]');
    inClickHandler = true;
    exportBtn.click();
    inClickHandler = false;

    await waitFor(() => sharedPayloads.length === 1, 1000);
    assert.equal(shareCalledSynchronously, true, 'navigator.share must be invoked synchronously inside click handler for iOS Safari user gesture');
    assert.equal(f.doc.querySelector('#bce-recovery-sheet'), null, 'sheet should close after partial export');
    assert.equal(btn.disabled, false, 'export button should reset after partial export');

    const sharedFile = sharedPayloads[0].files[0];
    assert.match(sharedFile.name, /_部分导出_.*\.md$/);
    const md = await readFileText(f.w, sharedFile);
    assert.match(md, /- 导出状态：部分导出（用户手动取消导出）/);
    assert.match(md, /- 评论总数：20 条（主评论 20 条 \+ 楼中楼 0 条）/);
    assert.match(md, /评论内容0/);
    assert.match(md, /评论内容19/);
  } finally {
    f.dom.window.close();
  }
});

test('Discard closes recovery sheet and resets exporting so a new export can run cleanly', async () => {
  let runCount = 0;
  const f = createFixture({
    html: buildToolbarHtml({ withRight: true }),
    initialState: { aid: 555, bvid: 'BV1xx411c7mD' },
    fetchImpl: async (url) => {
      const u = new URL(String(url));
      const next = Number(u.searchParams.get('next'));
      if (runCount === 0) {
        if (u.pathname === '/x/v2/reply/main' && next === 0) {
          return {
            ok: true,
            json: async () => ({
              code: 0,
              data: {
                cursor: { is_end: false, next: 20 },
                replies: Array.from({ length: 20 }, (_, i) => makeReply(10 + i, `U${i}`, `M${i}`)),
              },
            }),
          };
        }
        return { ok: false, status: 403, headers: { get: () => null } };
      }
      return {
        ok: true,
        json: async () => ({
          code: 0,
          data: {
            cursor: { is_end: true, next: 0 },
            replies: [makeReply(900, '新用户', '第二次导出成功')],
          },
        }),
      };
    },
  });

  try {
    const btn = f.doc.querySelector('#bce-button');
    btn.click();

    const sheet = await waitFor(() => f.doc.querySelector('#bce-recovery-sheet'), 2000);
    assert.ok(sheet);
    assert.equal(btn.dataset.bceState, 'ready');
    assert.equal(btn.disabled, false);

    sheet.querySelector('[data-bce-action="discard"]').click();
    assert.equal(f.doc.querySelector('#bce-recovery-sheet'), null, 'recovery sheet should close on Discard');
    assert.equal(btn.dataset.bceState, 'idle', 'button state should reset to idle after Discard');
    assert.equal(btn.disabled, false, 'export button should remain enabled after Discard');

    // Start a fresh export
    runCount = 1;
    btn.click();
    await waitFor(() => f.clickedDownloads.length === 1, 2000);
    const md = await readFileText(f.w, f.createdFiles[0]);
    assert.match(md, /第二次导出成功/);
    assert.doesNotMatch(md, /M0/);
  } finally {
    f.dom.window.close();
  }
});

test('does not open recovery sheet when zero comments were collected and shows error toast instead', async () => {
  const f = createFixture({
    html: buildToolbarHtml({ withRight: true }),
    initialState: { aid: 404, bvid: 'BV1xx411c7mD' },
    fetchImpl: async () => ({ ok: false, status: 403, headers: { get: () => null } }),
  });

  try {
    const btn = f.doc.querySelector('#bce-button');
    btn.click();

    await waitFor(() => btn.disabled === false && f.doc.querySelector('#bce-toast')?.classList.contains('show'), 2000);
    assert.equal(f.doc.querySelector('#bce-recovery-sheet'), null, 'must NOT open recovery sheet when 0 comments collected');
    const toastEl = f.doc.querySelector('#bce-toast');
    assert.ok(toastEl.classList.contains('show'));
    assert.match(toastEl.textContent, /导出失败.*HTTP 403/);
  } finally {
    f.dom.window.close();
  }
});

test('skips idle 180ms DELAY sleeps for inline-only top-level comments (fused from PR #13)', async () => {
  const sleepDelays = [];
  const mains = Array.from({ length: 10 }, (_, i) => ({
    ...makeReply(100 + i, `User${i}`, `Main${i}`),
    rcount: 1,
    replies: [makeReply(200 + i, `Sub${i}`, `InlineReply${i}`)],
  }));
  const f = createFixture({
    html: buildToolbarHtml({ withRight: true }),
    initialState: { aid: 777, bvid: 'BV1xx411c7mD' },
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        code: 0,
        data: { replies: mains, cursor: { is_end: true, next: 0 } },
      }),
    }),
  });
  const origSetTimeout = f.w.setTimeout.bind(f.w);
  f.w.setTimeout = (fn, delay, ...args) => {
    if (delay === 180) sleepDelays.push(delay);
    return origSetTimeout(fn, delay, ...args);
  };

  try {
    f.doc.querySelector('#bce-button').click();
    await waitFor(() => f.clickedDownloads.length === 1, 2000);
    assert.equal(sleepDelays.length, 0, 'inline-only comments must trigger zero 180ms sleeps');
    const md = await readFileText(f.w, f.createdFiles[0]);
    for (let i = 0; i < 10; i += 1) {
      assert.match(md, new RegExp(`InlineReply${i}`));
    }
  } finally {
    f.dom.window.close();
  }
});

test('navigator.share success completes export without download fallback and resets button to idle', async () => {
  const sharedPayloads = [];
  const f = createFixture({
    html: buildToolbarHtml({ withRight: true }),
    initialState: { aid: 123, bvid: 'BV1xx411c7mD' },
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        code: 0,
        data: {
          cursor: { is_end: true, next: 0 },
          replies: [
            {
              ...makeReply(10, '分享用户', '原生分享成功'),
              reply_control: { location: 'IP属地：浙江' },
            },
          ],
        },
      }),
    }),
  });
  f.w.navigator.canShare = () => true;
  f.w.navigator.share = async (payload) => {
    sharedPayloads.push(payload);
  };

  try {
    const btn = f.doc.querySelector('#bce-button');
    btn.click();
    await waitFor(() => sharedPayloads.length === 1 && btn.dataset.bceState === 'idle', 2000);

    assert.equal(f.clickedDownloads.length, 0, 'must not trigger anchor download fallback when navigator.share succeeds');
    const toastEl = f.doc.querySelector('#bce-toast');
    assert.ok(toastEl?.classList.contains('show'));
    assert.match(toastEl.textContent, /导出完成：1 条评论/);
    const md = await readFileText(f.w, sharedPayloads[0].files[0]);
    assert.match(md, /\*\*分享用户\*\* → IP属地：浙江/);
  } finally {
    f.dom.window.close();
  }
});

test('navigator.share AbortError shows cancelled notice, keeps ready state, and retries share synchronously without re-crawling', async () => {
  let fetchCalls = 0;
  let shareAttempts = 0;
  let inClickHandler = false;
  let secondShareSync = false;
  const sharedPayloads = [];

  const f = createFixture({
    html: buildToolbarHtml({ withRight: true }),
    initialState: { aid: 321, bvid: 'BV1xx411c7mD' },
    fetchImpl: async () => {
      fetchCalls += 1;
      return {
        ok: true,
        json: async () => ({
          code: 0,
          data: {
            cursor: { is_end: true, next: 0 },
            replies: [makeReply(21, '取消分享用户', '保留缓存的评论')],
          },
        }),
      };
    },
  });
  f.w.navigator.canShare = () => true;
  f.w.navigator.share = (payload) => {
    shareAttempts += 1;
    if (shareAttempts === 1) {
      const err = new Error('Share cancelled');
      err.name = 'AbortError';
      return Promise.reject(err);
    }
    if (inClickHandler) secondShareSync = true;
    sharedPayloads.push(payload);
    return Promise.resolve();
  };

  try {
    const btn = f.doc.querySelector('#bce-button');
    btn.click();
    await waitFor(() => shareAttempts === 1 && btn.dataset.bceState === 'ready', 2000);

    assert.equal(f.clickedDownloads.length, 0, 'AbortError must not trigger download fallback');
    const toastEl = f.doc.querySelector('#bce-toast');
    assert.ok(toastEl?.classList.contains('show'));
    assert.match(toastEl.textContent, /已取消分享/);
    assert.doesNotMatch(toastEl.textContent, /导出完成/);
    assert.equal(btn.querySelector('.bce-label').textContent, '点击分享');

    inClickHandler = true;
    btn.click();
    inClickHandler = false;

    await waitFor(() => btn.dataset.bceState === 'idle' && sharedPayloads.length === 1, 2000);
    assert.equal(secondShareSync, true, 'retry tap in ready state must invoke navigator.share synchronously');
    assert.equal(fetchCalls, 1, 'retry tap must reuse cached Markdown without re-crawling');
    assert.match(f.doc.querySelector('#bce-toast').textContent, /导出完成：1 条评论/);
  } finally {
    f.dom.window.close();
  }
});

test('navigator.share NotAllowedError transitions button to ready and next tap invokes navigator.share synchronously', async () => {
  let fetchCalls = 0;
  let shareAttempts = 0;
  let inClickHandler = false;
  let syncOnReadyTap = false;
  const sharedPayloads = [];

  const f = createFixture({
    html: buildToolbarHtml({ withRight: true }),
    initialState: { aid: 654, bvid: 'BV1xx411c7mD' },
    fetchImpl: async () => {
      fetchCalls += 1;
      return {
        ok: true,
        json: async () => ({
          code: 0,
          data: {
            cursor: { is_end: true, next: 0 },
            replies: [makeReply(31, '长线程用户', '激活过期后重试分享')],
          },
        }),
      };
    },
  });
  f.w.navigator.canShare = () => true;
  f.w.navigator.share = (payload) => {
    shareAttempts += 1;
    if (shareAttempts === 1) {
      const err = new Error('User activation expired');
      err.name = 'NotAllowedError';
      return Promise.reject(err);
    }
    if (inClickHandler) syncOnReadyTap = true;
    sharedPayloads.push(payload);
    return Promise.resolve();
  };

  try {
    const btn = f.doc.querySelector('#bce-button');
    btn.click();
    await waitFor(() => shareAttempts === 1 && btn.dataset.bceState === 'ready', 2000);

    assert.equal(f.clickedDownloads.length, 0, 'NotAllowedError must transition to ready instead of anchor download fallback');
    assert.equal(btn.disabled, false);
    assert.equal(btn.querySelector('.bce-label').textContent, '点击分享');
    assert.match(f.doc.querySelector('#bce-toast').textContent, /请再次点击按钮分享/);

    inClickHandler = true;
    btn.click();
    inClickHandler = false;

    await waitFor(() => btn.dataset.bceState === 'idle' && sharedPayloads.length === 1, 2000);
    assert.equal(syncOnReadyTap, true, 'tapping #bce-button in ready state must invoke navigator.share synchronously');
    assert.equal(fetchCalls, 1, 'must not re-fetch comments when sharing from ready state');
    const md = await readFileText(f.w, sharedPayloads[0].files[0]);
    assert.match(md, /激活过期后重试分享/);
  } finally {
    f.dom.window.close();
  }
});

test('tapping #bce-button during fetching aborts crawl, keeps partial comments in ready state, and shares synchronously on next tap', async () => {
  let page2Started = false;
  let aborted = false;
  let inClickHandler = false;
  let sharedSync = false;
  const sharedPayloads = [];

  const f = createFixture({
    html: buildToolbarHtml({ withRight: true }),
    initialState: { aid: 789, bvid: 'BV1xx411c7mD' },
    fetchImpl: (url, opts = {}) => {
      const u = new URL(String(url));
      const next = Number(u.searchParams.get('next'));
      if (next === 0) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            code: 0,
            data: {
              cursor: { is_end: false, next: 20 },
              replies: [makeReply(41, '停止测试用户', '第一页已保留')],
            },
          }),
        });
      }
      page2Started = true;
      return new Promise((_, reject) => {
        const onAbort = () => {
          aborted = true;
          const err = new Error('Aborted');
          err.name = 'AbortError';
          reject(err);
        };
        if (opts.signal?.aborted) onAbort();
        else opts.signal?.addEventListener('abort', onAbort, { once: true });
      });
    },
  });
  f.w.navigator.canShare = () => true;
  f.w.navigator.share = (payload) => {
    if (inClickHandler) sharedSync = true;
    sharedPayloads.push(payload);
    return Promise.resolve();
  };

  try {
    const btn = f.doc.querySelector('#bce-button');
    btn.click();

    await waitFor(() => page2Started && btn.dataset.bceState === 'fetching', 2000);
    assert.equal(btn.disabled, false);
    assert.equal(btn.querySelector('.bce-label').textContent, '停止导出');

    // Tap #bce-button directly to cancel active crawl
    btn.click();
    await waitFor(() => aborted && btn.dataset.bceState === 'ready', 2000);
    assert.equal(btn.querySelector('.bce-label').textContent, '分享部分评论');

    // Tap #bce-button in ready state to share partial Markdown synchronously
    inClickHandler = true;
    btn.click();
    inClickHandler = false;

    await waitFor(() => btn.dataset.bceState === 'idle' && sharedPayloads.length === 1, 2000);
    assert.equal(sharedSync, true);
    const md = await readFileText(f.w, sharedPayloads[0].files[0]);
    assert.match(md, /导出状态：部分导出/);
    assert.match(md, /第一页已保留/);
  } finally {
    f.dom.window.close();
  }
});

test('API error after partial progress surfaces error toast and lets #bce-button share collected comments', async () => {
  const sharedPayloads = [];
  const f = createFixture({
    html: buildToolbarHtml({ withRight: true }),
    initialState: { aid: 890, bvid: 'BV1xx411c7mD' },
    fetchImpl: async (url) => {
      const u = new URL(String(url));
      const next = Number(u.searchParams.get('next'));
      if (next === 0) {
        return {
          ok: true,
          json: async () => ({
            code: 0,
            data: {
              cursor: { is_end: false, next: 20 },
              replies: [makeReply(51, '部分错误用户', '错误前已抓取的评论')],
            },
          }),
        };
      }
      return { ok: true, json: async () => ({ code: -400, message: '请求参数异常' }) };
    },
  });
  f.w.navigator.canShare = () => true;
  f.w.navigator.share = async (payload) => {
    sharedPayloads.push(payload);
  };

  try {
    const btn = f.doc.querySelector('#bce-button');
    btn.click();

    await waitFor(() => btn.dataset.bceState === 'ready', 2000);
    const toastEl = f.doc.querySelector('#bce-toast');
    assert.ok(toastEl?.classList.contains('show'));
    assert.match(toastEl.textContent, /请求参数异常/);

    btn.click();
    await waitFor(() => sharedPayloads.length === 1 && btn.dataset.bceState === 'idle', 2000);
    const md = await readFileText(f.w, sharedPayloads[0].files[0]);
    assert.match(md, /错误前已抓取的评论/);
    assert.match(md, /请求参数异常/);
  } finally {
    f.dom.window.close();
  }
});

test('navigating to a different video clears cached Markdown and resets ready button to idle', async () => {
  let shareCalls = 0;
  const fetchedUrls = [];
  const f = createFixture({
    html: buildToolbarHtml({ withRight: true }),
    url: 'https://www.bilibili.com/list/watchlater?bvid=BV1FIRSTVIDEO',
    fetchImpl: async (url) => {
      const u = String(url);
      fetchedUrls.push(u);
      if (u.includes('bvid=BV1FIRSTVIDEO')) {
        return { ok: true, json: async () => ({ code: 0, data: { aid: 111 } }) };
      }
      if (u.includes('bvid=BV1SECONDVIDEO')) {
        return { ok: true, json: async () => ({ code: 0, data: { aid: 222 } }) };
      }
      if (u.includes('oid=111')) {
        return {
          ok: true,
          json: async () => ({
            code: 0,
            data: { cursor: { is_end: true, next: 0 }, replies: [makeReply(61, '视频1用户', '视频1评论')] },
          }),
        };
      }
      if (u.includes('oid=222')) {
        return {
          ok: true,
          json: async () => ({
            code: 0,
            data: { cursor: { is_end: true, next: 0 }, replies: [makeReply(62, '视频2用户', '视频2评论')] },
          }),
        };
      }
      throw new Error(`Unexpected fetch: ${u}`);
    },
  });
  f.w.navigator.canShare = () => true;
  f.w.navigator.share = () => {
    shareCalls += 1;
    if (shareCalls === 1) {
      const err = new Error('Activation expired');
      err.name = 'NotAllowedError';
      return Promise.reject(err);
    }
    return Promise.resolve();
  };

  try {
    const btn = f.doc.querySelector('#bce-button');
    btn.click();
    await waitFor(() => btn.dataset.bceState === 'ready', 2000);

    // Simulate SPA navigation to a different video in the playlist
    f.w.history.pushState({}, '', '/list/watchlater?bvid=BV1SECONDVIDEO');
    f.w.dispatchEvent(new f.w.PopStateEvent('popstate'));

    assert.equal(btn.dataset.bceState, 'idle', 'video change must clear cache and reset button to idle');

    btn.click();
    await waitFor(() => fetchedUrls.some(u => u.includes('bvid=BV1SECONDVIDEO')) && btn.dataset.bceState === 'idle', 2000);
    assert.ok(fetchedUrls.some(u => u.includes('oid=222')), 'next tap must crawl the new video');
  } finally {
    f.dom.window.close();
  }
});

test('overlay CSS uses env(safe-area-inset-bottom) with separated vertical offsets and 44x44px .bce-close touch target', () => {
  const f = createFixture({ html: buildToolbarHtml({ withRight: true }) });
  try {
    const css = f.doc.querySelector('#bce-style')?.textContent || '';
    const toastRule = css.match(/#bce-toast\{([^}]+)\}/)?.[1] || '';
    const hintRule = css.match(/#bce-desktop-hint\{([^}]+)\}/)?.[1] || '';
    const closeRule = css.match(/\.bce-close\{([^}]+)\}/)?.[1] || '';

    assert.ok(toastRule.includes('env(safe-area-inset-bottom)'), '#bce-toast must use env(safe-area-inset-bottom)');
    assert.ok(hintRule.includes('env(safe-area-inset-bottom)'), '#bce-desktop-hint must use env(safe-area-inset-bottom)');

    const toastOffset = Number(toastRule.match(/env\(safe-area-inset-bottom\)\s*\+\s*(\d+)px/)?.[1] || 0);
    const hintOffset = Number(hintRule.match(/env\(safe-area-inset-bottom\)\s*\+\s*(\d+)px/)?.[1] || 0);
    assert.ok(
      toastOffset >= hintOffset + 120,
      `expected #bce-toast offset (${toastOffset}px) to clear #bce-desktop-hint (${hintOffset}px) without overlap`
    );

    const minWidth = Number(closeRule.match(/min-width:\s*(\d+)px/)?.[1] || 0);
    const minHeight = Number(closeRule.match(/min-height:\s*(\d+)px/)?.[1] || 0);
    assert.ok(minWidth >= 44, `expected .bce-close min-width >= 44px, got ${minWidth}`);
    assert.ok(minHeight >= 44, `expected .bce-close min-height >= 44px, got ${minHeight}`);
  } finally {
    f.dom.window.close();
  }
});
