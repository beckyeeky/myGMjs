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
      if (u.includes('/x/v2/reply?')) {
        await replyPromise;
        return {
          ok: true,
          json: async () => ({
            code: 0,
            data: {
              replies: [
                {
                  rpid: 101,
                  ctime: 1700000000,
                  like: 5,
                  rcount: 0,
                  member: { uname: '测试用户' },
                  content: { message: '第一条评论' },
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

async function readExportedFile(w, file) {
  if (typeof file.text === 'function') return file.text();
  if (Array.isArray(file.parts)) return file.parts.join('');
  if (w && typeof w.FileReader === 'function') {
    return new Promise((resolve, reject) => {
      const reader = new w.FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error || new Error('FileReader error'));
      reader.readAsText(file);
    });
  }
  throw new Error('Unable to read exported File content');
}

function makeComment(rpid, uname, message, { ctime = 1700000000, like = 0, rcount = 0, replies = [] } = {}) {
  return {
    rpid,
    ctime,
    like,
    rcount,
    member: { uname },
    content: { message },
    replies,
  };
}

test('skips idle sleeps and sub-reply requests for inline-only top-level comments', async () => {
  const subRequests = [];
  const delaySleeps = [];

  const f = createFixture({
    html: buildToolbarHtml({ withRight: true }),
    initialState: { aid: 123456, bvid: 'BV1xx411c7mD' },
    fetchImpl: async (url) => {
      const u = String(url);
      if (u.includes('/x/v2/reply/reply')) {
        subRequests.push(u);
        throw new Error(`Unexpected sub-reply fetch: ${u}`);
      }
      if (u.includes('/x/v2/reply?')) {
        return {
          ok: true,
          json: async () => ({
            code: 0,
            data: {
              replies: [
                makeComment(101, '甲', '无楼中楼评论', { rcount: 0, replies: [] }),
                makeComment(102, '乙', '内联楼中楼评论', {
                  rcount: 2,
                  replies: [
                    makeComment(1021, '乙回复1', '第一条内联回复'),
                    makeComment(1022, '乙回复2', '第二条内联回复'),
                  ],
                }),
                makeComment(103, '丙', '另一条无楼中楼评论', { rcount: 0, replies: [] }),
              ],
            },
          }),
        };
      }
      throw new Error(`Unexpected fetch: ${u}`);
    },
  });

  try {
    const wrappedSetTimeout = f.w.setTimeout;
    f.w.setTimeout = (fn, ms, ...args) => {
      if (Number(ms) === 180) delaySleeps.push(Number(ms));
      return wrappedSetTimeout(fn, ms, ...args);
    };

    const btn = f.doc.querySelector('#bce-button');
    btn.click();

    await waitFor(() => f.createdFiles.length === 1 && btn.disabled === false);

    assert.equal(subRequests.length, 0, 'must not call /x/v2/reply/reply for inline-only roots');
    assert.equal(delaySleeps.length, 0, 'must not call sleep(DELAY) for inline-only roots');

    const md = await readExportedFile(f.w, f.createdFiles[0]);
    assert.match(md, /- 主评论：3 条/);
    assert.match(md, /- 评论总数：5 条（主评论 \+ 楼中楼）/);
    assert.match(md, /## 1F[\s\S]*无楼中楼评论[\s\S]*## 2F[\s\S]*### 2-1F[\s\S]*第一条内联回复[\s\S]*### 2-2F[\s\S]*第二条内联回复[\s\S]*## 3F[\s\S]*另一条无楼中楼评论/);
  } finally {
    f.dom.window.close();
  }
});

test('fetches missing sub-replies concurrently with bounded worker pool (2 to 4)', async () => {
  let inFlight = 0;
  let peakInFlight = 0;
  const fetchedRoots = [];

  const mainList = Array.from({ length: 10 }, (_, idx) => {
    const id = 200 + idx;
    if (idx === 2 || idx === 7) {
      return makeComment(id, `内联用户${idx}`, `内联主评${idx}`, { rcount: 0, replies: [] });
    }
    return makeComment(id, `用户${idx}`, `主评${idx}`, { rcount: 2, replies: [] });
  });

  const f = createFixture({
    html: buildToolbarHtml({ withRight: true }),
    initialState: { aid: 123456, bvid: 'BV1xx411c7mD' },
    fetchImpl: async (url) => {
      const u = new URL(String(url));
      if (u.pathname === '/x/v2/reply') {
        return { ok: true, json: async () => ({ code: 0, data: { replies: mainList } }) };
      }
      if (u.pathname === '/x/v2/reply/reply') {
        const rootId = Number(u.searchParams.get('root'));
        fetchedRoots.push(rootId);
        inFlight++;
        if (inFlight > peakInFlight) peakInFlight = inFlight;
        await tick(25);
        inFlight--;
        return {
          ok: true,
          json: async () => ({
            code: 0,
            data: {
              replies: [
                makeComment(rootId * 10 + 1, `子用户A_${rootId}`, `回复A_${rootId}`),
                makeComment(rootId * 10 + 2, `子用户B_${rootId}`, `回复B_${rootId}`),
              ],
            },
          }),
        };
      }
      throw new Error(`Unexpected fetch: ${url}`);
    },
  });

  try {
    const btn = f.doc.querySelector('#bce-button');
    btn.click();

    await waitFor(() => f.createdFiles.length === 1 && btn.disabled === false, 3000);

    assert.equal(fetchedRoots.length, 8, 'only roots with rcount > inline.length should fetch sub-replies');
    assert.ok(peakInFlight >= 2 && peakInFlight <= 4, `expected peak concurrency in [2, 4], got ${peakInFlight}`);
    assert.equal(peakInFlight, 4, 'expected worker pool to reach SUB_REPLY_CONCURRENCY=4');

    const md = await readExportedFile(f.w, f.createdFiles[0]);
    assert.match(md, /- 主评论：10 条/);
    assert.match(md, /- 评论总数：26 条（主评论 \+ 楼中楼）/);
  } finally {
    f.dom.window.close();
  }
});

test('preserves exact Markdown order and deduplication when sub-reply responses resolve out of order', async () => {
  const resolvers = new Map();

  const mainList = [
    makeComment(301, '楼1', '主评1', { rcount: 2, replies: [] }),
    makeComment(302, '楼2', '主评2_内联', {
      rcount: 1,
      replies: [makeComment(3021, '楼2子1', '内联子评2-1')],
    }),
    makeComment(303, '楼3', '主评3', { rcount: 1, replies: [] }),
    makeComment(304, '楼4', '主评4', { rcount: 2, replies: [] }),
    makeComment(305, '楼5', '主评5', { rcount: 1, replies: [] }),
  ];

  const subData = {
    301: [
      makeComment(3011, '楼1子1', '子评1-1'),
      makeComment(3012, '楼1子2', '子评1-2'),
    ],
    303: [
      makeComment(3031, '楼3子1', '子评3-1'),
    ],
    304: [
      makeComment(3041, '楼4子1', '子评4-1'),
      makeComment(3041, '楼4子1重复', '重复rpid应被去重'),
      makeComment(3042, '楼4子2', '子评4-2'),
    ],
    305: [
      makeComment(3051, '楼5子1', '子评5-1'),
    ],
  };

  const f = createFixture({
    html: buildToolbarHtml({ withRight: true }),
    initialState: { aid: 123456, bvid: 'BV1xx411c7mD' },
    fetchImpl: async (url) => {
      const u = new URL(String(url));
      if (u.pathname === '/x/v2/reply') {
        return { ok: true, json: async () => ({ code: 0, data: { replies: mainList } }) };
      }
      if (u.pathname === '/x/v2/reply/reply') {
        const rootId = Number(u.searchParams.get('root'));
        return new Promise((resolve) => {
          resolvers.set(rootId, () => resolve({
            ok: true,
            json: async () => ({ code: 0, data: { replies: subData[rootId] } }),
          }));
        });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    },
  });

  try {
    const btn = f.doc.querySelector('#bce-button');
    btn.click();

    // Wait for all 4 concurrent sub-reply requests to be in flight.
    await waitFor(() => resolvers.size === 4);

    // Resolve in reverse order: 305, 304, 303, 301.
    resolvers.get(305)();
    await tick(10);
    resolvers.get(304)();
    await tick(10);
    resolvers.get(303)();
    await tick(10);
    resolvers.get(301)();

    await waitFor(() => f.createdFiles.length === 1 && btn.disabled === false);

    const md = await readExportedFile(f.w, f.createdFiles[0]);
    const headings = md.split('\n').filter(l => l.startsWith('##'));
    assert.deepEqual(headings, [
      '## 1F',
      '### 1-1F',
      '### 1-2F',
      '## 2F',
      '### 2-1F',
      '## 3F',
      '### 3-1F',
      '## 4F',
      '### 4-1F',
      '### 4-2F',
      '## 5F',
      '### 5-1F',
    ]);
    assert.match(md, /- 主评论：5 条/);
    assert.match(md, /- 评论总数：12 条（主评论 \+ 楼中楼）/);
    assert.doesNotMatch(md, /重复rpid应被去重/);
  } finally {
    f.dom.window.close();
  }
});

test('stops claiming queued roots and resets button cleanly on sub-reply fetch error', async () => {
  const requestedRoots = [];
  const mainList = Array.from({ length: 10 }, (_, idx) =>
    makeComment(400 + idx, `用户${idx}`, `主评${idx}`, { rcount: 2, replies: [] })
  );

  const f = createFixture({
    html: buildToolbarHtml({ withRight: true }),
    initialState: { aid: 123456, bvid: 'BV1xx411c7mD' },
    fetchImpl: async (url) => {
      const u = new URL(String(url));
      if (u.pathname === '/x/v2/reply') {
        return { ok: true, json: async () => ({ code: 0, data: { replies: mainList } }) };
      }
      if (u.pathname === '/x/v2/reply/reply') {
        const rootId = Number(u.searchParams.get('root'));
        requestedRoots.push(rootId);
        if (rootId === 401) {
          await tick(5);
          return { ok: false, status: 412, json: async () => ({}) };
        }
        await tick(30);
        return {
          ok: true,
          json: async () => ({
            code: 0,
            data: { replies: [makeComment(rootId * 10 + 1, '子用户', '子回复')] },
          }),
        };
      }
      throw new Error(`Unexpected fetch: ${url}`);
    },
  });

  try {
    const origConsoleError = f.w.console.error;
    f.w.console.error = () => {};
    try {
      const btn = f.doc.querySelector('#bce-button');
      btn.click();

      await waitFor(() => btn.disabled === false && f.doc.querySelector('#bce-toast')?.textContent.includes('导出失败'));
      // Allow any in-flight sibling workers to settle and confirm they do not claim more items or overwrite toast.
      await tick(80);

      assert.equal(btn.disabled, false, 'button must be re-enabled after error');
      assert.equal(btn.querySelector('.bce-label').textContent, '导出评论');
      assert.ok(btn.querySelector('svg.bce-icon'), 'SVG icon must stay intact after error');
      assert.equal(f.createdFiles.length, 0, 'must not export partial file on error');
      assert.ok(requestedRoots.length <= 4, `workers must stop claiming queued roots on error, got ${requestedRoots.length} requests`);
      const toastEl = f.doc.querySelector('#bce-toast');
      assert.ok(toastEl, 'error toast should be shown');
      assert.match(toastEl.textContent, /导出失败：网络请求失败（HTTP 412）/);
    } finally {
      f.w.console.error = origConsoleError;
    }
  } finally {
    f.dom.window.close();
  }
});
