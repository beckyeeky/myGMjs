// Node >=18; dependency: jsdom (NODE_PATH may point to an external install).
// --baseline reads production scripts from git 8a3d840, without changing the tree.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const { JSDOM } = require('jsdom');
const root = path.resolve(__dirname, '..');
const baseline = process.argv.includes('--baseline');
function source(name) {
    return baseline ? execFileSync('git', ['show', `8a3d840:${name}`], { cwd: root, encoding: 'utf8' })
        : fs.readFileSync(path.join(root, name), 'utf8');
}
const ff = source('FF14 Equipment Term Translator.user.js');
const grok = source(baseline ? 'grok-auto-translate-lang.user.js' : 'X Grok Visible Translator Patch.user.js');
const tick = () => new Promise(resolve => setTimeout(resolve, 15));
async function fixture(html, late = false, terms) {
    const dom = new JSDOM(html, { url: 'https://ff14-fc.com/', runScripts: 'outside-only' });
    const w = dom.window;
    await new Promise(resolve => w.addEventListener('load', resolve, { once: true }));
    // jsdom has no layout-backed innerText. Plain visible fixture text is sufficient
    // for the old script's matching; this does NOT emulate browser layout.
    Object.defineProperty(w.HTMLElement.prototype, 'innerText', { get() { return this.textContent; } });
    w.console.log = () => {};
    if (terms) w.localStorage.setItem('ff14Terms', JSON.stringify(terms));
    let rounds = 0;
    const Native = w.MutationObserver;
    w.MutationObserver = class extends Native {
        constructor(cb) {
            super((mutations, observer) => {
                // Safety cap only prevents baseline starvation; hitting it fails assertions.
                if (++rounds >= 12) { observer.disconnect(); return; }
                cb(mutations, observer);
            });
        }
    };
    if (!late) Object.defineProperty(w.document, 'readyState', { value: 'loading', configurable: true });
    w.eval(ff);
    if (!late) w.dispatchEvent(new w.Event('load'));
    return { dom, w, rounds: () => rounds };
}
const modal = text => `<div class="c-modal-content right"><label class="sf-label-checkbox">${text}</label></div>`;
test('FF14 unchanged 足甲 does not create an observer loop', async () => {
    const f = await fixture(modal('<input type="checkbox">足甲'));
    try {
        f.w.document.querySelector('label').appendChild(f.w.document.createComment('external update'));
        await tick();
        assert.ok(f.rounds() < 12, `observer callback safety cap reached: ${f.rounds()}`);
        const settled = f.rounds();
        await tick();
        assert.equal(f.rounds(), settled);
    } finally { f.dom.window.close(); }
});
test('FF14 translates text without replacing input, attributes, listeners or hidden text', async () => {
    const f = await fixture(modal('<input type="checkbox" value="ブーツ">足甲 <span title="ブーツ">ブーツ</span><span hidden>ブーツ</span><span style="display:none">ブーツ</span><script>ブーツ</script>'), false);
    try {
        const doc = f.w.document;
        // A new dynamic label lets us retain its input before translation.
        const label = doc.createElement('label');
        label.className = 'sf-label-checkbox';
        label.innerHTML = '<input type="checkbox" value="ブーツ">ブーツ';
        const input = label.querySelector('input');
        input.checked = true;
        let changes = 0;
        input.addEventListener('change', () => changes++);
        doc.querySelector('.right').appendChild(label);
        await tick();
        assert.equal(label.querySelector('input'), input);
        assert.equal(input.checked, true);
        assert.equal(input.value, 'ブーツ');
        input.dispatchEvent(new f.w.Event('change'));
        assert.equal(changes, 1);
        assert.equal(label.lastChild.nodeValue, '靴子');
        assert.equal(doc.querySelector('span[title]').textContent, '靴子');
        assert.equal(doc.querySelector('span[title]').title, 'ブーツ');
        assert.equal(doc.querySelector('[hidden]').textContent, 'ブーツ');
        assert.equal(doc.querySelector('span[style]').textContent, 'ブーツ');
        assert.equal(doc.querySelector('script').textContent, 'ブーツ');
    } finally { f.dom.window.close(); }
});
test('FF14 works after load and observes late/replaced containers and character data', async () => {
    const f = await fixture('<main></main>', true);
    try {
        const main = f.w.document.querySelector('main');
        main.innerHTML = modal('ブーツ');
        await tick();
        assert.equal(main.querySelector('label').textContent, '靴子');
        main.innerHTML = modal('ブーツ');
        await tick();
        const text = main.querySelector('label').firstChild;
        assert.equal(text.nodeValue, '靴子');
        text.nodeValue = 'スカート';
        await tick();
        assert.equal(text.nodeValue, '裙子');
    } finally { f.dom.window.close(); }
});
test('FF14 treats custom dictionary keys literally and skips same-value writes', async () => {
    const f = await fixture(modal('a.b axb 足甲'), false, { 'a.b': 'literal', '足甲': '足甲' });
    try {
        assert.equal(f.w.document.querySelector('label').textContent, 'literal axb 足甲');
        f.w.document.querySelector('label').appendChild(f.w.document.createComment('update'));
        await tick();
        assert.ok(f.rounds() < 12);
    } finally { f.dom.window.close(); }
});

test('FF14 default outputs are not retranslated on later mutations', async () => {
    const f = await fixture(modal(''), true);
    try {
        const label = f.w.document.querySelector('label');
        label.textContent = '耳 角 笠 三角帽 メインクエスト';
        await tick();
        assert.equal(label.textContent, '耳饰 角饰 斗笠 三角帽 主线任务');
        assert.ok(f.rounds() < 12, 'observer must settle without safety cutoff');
        label.appendChild(f.w.document.createComment('unrelated update'));
        await tick();
        assert.equal(label.textContent, '耳饰 角饰 斗笠 三角帽 主线任务');
        const settled = f.rounds();
        await tick();
        assert.equal(f.rounds(), settled);
        label.firstChild.nodeValue = '耳';
        await tick();
        assert.equal(label.textContent, '耳饰');
    } finally { f.dom.window.close(); }
});

test('FF14 translates Dawntrail/7.x terms and preserves longest-match precedence for Eureka', async () => {
    const f = await fixture(modal('AF6 クレセントアイル コスモエクスプローラー エウレカウェポン エウレカ ボズヤ ニット帽 ヴァイパー ピクトマンサー'), false);
    try {
        assert.equal(
            f.w.document.querySelector('label').textContent,
            'AF6 新月岛 宇宙探索 Eureka 武器 优雷卡 博兹雅 针织帽 蝰蛇剑士 绘灵法师'
        );
    } finally { f.dom.window.close(); }
});

const url = 'https://x.com/i/api/2/grok/translation.json';
const SETTINGS_KEY = 'x-grok-visible-translate-settings-v1';
function harness(fetchImpl, lang = 'ja', storage) {
    function XHR() {}
    XHR.prototype.open = XHR.prototype.send = XHR.prototype.setRequestHeader = function () {};
    const calls = [];
    const win = { fetch: function (input, init) {
        calls.push({ input, init, receiver: this });
        return fetchImpl ? fetchImpl(input, init) : Promise.resolve({ ok: true });
    } };
    const context = {
        window: win, Request, XMLHttpRequest: XHR,
        console: { log() {}, warn() {} }
    };
    if (baseline) {
        context.GM_getValue = () => lang;
        context.GM_registerMenuCommand = () => {};
    } else if (storage !== null) {
        context.localStorage = storage ?? {
            getItem(key) {
                return key === SETTINGS_KEY && lang != null
                    ? JSON.stringify({ targetLang: lang })
                    : null;
            },
            setItem() {}
        };
    }
    vm.runInNewContext(grok, context);
    return { win, calls };
}
function request(body = '{"dst_lang":"en","text":"hello"}', extra = {}) {
    return new Request(url, { method: 'POST', body, headers: { 'Content-Type': 'application/json', 'X-Test': 'kept' }, ...extra });
}
test('Grok fetch(Request) translates cloned body and preserves native request options', async () => {
    const h = harness();
    const controller = new AbortController();
    const req = request(undefined, { credentials: 'include', cache: 'no-store', redirect: 'manual', mode: 'cors',
        referrer: 'https://x.com/', referrerPolicy: 'origin', integrity: 'sha256-abc', keepalive: true, signal: controller.signal });
    await h.win.fetch(req);
    assert.equal(h.calls.length, 1);
    const call = h.calls[0];
    const effective = new Request(call.input, call.init);
    assert.equal(JSON.parse(await effective.text()).dst_lang, 'ja');
    for (const key of ['url', 'method', 'credentials', 'cache', 'redirect', 'mode', 'referrer', 'referrerPolicy', 'integrity', 'keepalive']) {
        assert.equal(effective[key], req[key], key);
    }
    assert.deepEqual([...effective.headers], [...req.headers]);
    assert.equal(call.receiver, h.win);
    assert.equal(req.bodyUsed, false);
    assert.equal(JSON.parse(await req.text()).dst_lang, 'en');
    controller.abort();
    assert.equal(effective.signal.aborted, true);
});
test('Grok Request init overrides, including headers and signal, survive translation', async () => {
    const h = harness();
    const req = request();
    const controller = new AbortController();
    const init = { method: 'PUT', headers: { 'X-Override': 'yes' }, credentials: 'omit', signal: controller.signal, body: null };
    await h.win.fetch(req, init);
    const call = h.calls[0];
    const effective = new Request(call.input, call.init);
    assert.equal(effective.method, 'PUT');
    assert.equal(effective.headers.get('X-Override'), 'yes');
    assert.equal(effective.headers.has('X-Test'), false);
    assert.equal(effective.credentials, 'omit');
    assert.equal(JSON.parse(await effective.text()).dst_lang, 'ja');
    assert.equal(init.body, null);
    assert.equal(req.bodyUsed, false);
    controller.abort();
    assert.equal(effective.signal.aborted, true);
});
test('Grok existing URL/init and Request/init string bodies still translate', async () => {
    const h = harness();
    const init = { method: 'POST', body: '{"dst_lang":"en","text":"override"}' };
    await h.win.fetch(url, init);
    const req = request();
    await h.win.fetch(req, init);
    assert.equal(h.calls.length, 2);
    for (const call of h.calls) {
        assert.equal(JSON.parse(call.init.body).dst_lang, 'ja');
        assert.equal(JSON.parse(call.init.body).text, 'override');
    }
    assert.equal(req.bodyUsed, false);
    assert.equal(JSON.parse(init.body).dst_lang, 'en');
});
test('Grok parse/read/clone failures and unrelated requests keep original argument identities', async () => {
    const h = harness();
    const malformed = request('{dst_lang invalid');
    const noField = request('{"text":"dst_lang appears only in a value"}');
    const array = request('[{"dst_lang":"en"}]');
    const readError = request();
    readError.clone = () => ({ text: () => Promise.reject(new Error('read failed')) });
    const cloneError = request();
    cloneError.clone = () => { throw new Error('clone failed'); };
    const used = request();
    await used.text();
    const unrelated = new Request('https://x.com/other', { method: 'POST', body: '{"dst_lang":"en"}' });
    for (const input of [malformed, noField, array, readError, cloneError, used, unrelated]) {
        const init = { credentials: 'include' };
        await h.win.fetch(input, init);
        const call = h.calls.at(-1);
        assert.equal(call.input, input);
        assert.equal(call.init, init);
    }
    assert.equal(h.calls.length, 7);
    assert.equal(malformed.bodyUsed, false);
    const req = request();
    const init = { body: new URLSearchParams('dst_lang=en') };
    await h.win.fetch(req, init);
    assert.equal(h.calls.at(-1).init, init);
});
test('Grok original fetch rejection is returned once, never retried', async () => {
    const failure = new Error('network failed');
    const h = harness(() => Promise.reject(failure));
    await assert.rejects(h.win.fetch(request()), error => error === failure);
    assert.equal(h.calls.length, 1);
});

test('Grok auto mode passes through translation requests untouched', async () => {
    const h = harness(undefined, 'auto');
    const req = request('{"dst_lang":"en","text":"hello"}');
    await h.win.fetch(req);
    assert.equal(h.calls.length, 1);
    assert.equal(h.calls[0].input, req);
    assert.equal(JSON.parse(await req.text()).dst_lang, 'en');
});

test('Grok missing, unavailable, throwing, or malformed localStorage falls back to auto', { skip: baseline }, async () => {
    const cases = [
        harness(undefined, null),
        harness(undefined, undefined, null),
        harness(undefined, undefined, { getItem: () => '', setItem() {} }),
        harness(undefined, undefined, { getItem: () => '{invalid json', setItem() {} }),
        harness(undefined, undefined, { getItem: () => '"ja"', setItem() {} }),
        harness(undefined, undefined, { getItem: () => { throw new Error('storage blocked'); }, setItem() {} }),
    ];
    for (const h of cases) {
        const req = request('{"dst_lang":"en","text":"hello"}');
        await h.win.fetch(req);
        assert.equal(h.calls.length, 1);
        assert.equal(h.calls[0].input, req);
        assert.equal(JSON.parse(await req.text()).dst_lang, 'en');
    }
});

test('Grok x-web DOM scans article div[lang], extracts data-href ID, captures x.com/i/api headers, and does not bounce Show original', async () => {
    if (baseline) return;
    assert.match(grok, /\/\/ @grant\s+none/);
    assert.match(grok, /\/\/ @author\s+llpgf \(original\); beckyeeky \(fork\)/);
    assert.match(grok, /\/\/ @match\s+https:\/\/pro\.x\.com\/\*/);

    const dom = new JSDOM(
        `<!doctype html><html lang="zh-CN"><head></head><body>
          <main>
            <div role="link" data-href="/alice/status/9876543210">
              <article id="xweb-post">
                <div lang="en">Hello from the new x-web frontend</div>
              </article>
            </div>
            <div role="link" data-href="/bob/status/1234567890">
              <article id="native-original">
                <div lang="en">Already natively translated and toggled back to original</div>
                <button type="button">Show translation</button>
              </article>
            </div>
          </main>
        </body></html>`,
        { url: 'https://x.com/home', runScripts: 'outside-only', pretendToBeVisual: true }
    );
    const w = dom.window;
    try {
        const fetchCalls = [];
        w.fetch = async (input, init) => {
            const u = typeof input === 'string' ? input : input.url;
            fetchCalls.push({ url: u, init });
            if (u.includes('/2/grok/translation.json')) {
                return { ok: true, status: 200, text: async () => JSON.stringify({ result: { text: '来自新 x-web 前端的问候' } }) };
            }
            return { ok: true, status: 200, text: async () => '{}' };
        };
        let nativeShowClicks = 0;
        w.document.querySelector('#native-original button').addEventListener('click', () => { nativeShowClicks++; });
        w.IntersectionObserver = class MockIO {
            constructor(cb) { this._cb = cb; }
            observe(target) { this._cb([{ target, isIntersecting: true }]); }
            unobserve() {}
            disconnect() {}
        };
        w.eval(grok);

        // Verify x.com/i/api header capture works in addition to api.x.com.
        await w.fetch('https://x.com/i/api/graphql/abc/HomeTimeline', {
            headers: { 'x-csrf-token': 'captured-x-csrf', authorization: 'Bearer custom-token' }
        });

        await new Promise(resolve => setTimeout(resolve, 60));

        const xwebText = w.document.querySelector('#xweb-post div[lang]');
        assert.equal(xwebText.dataset.xGrokTweetId, '9876543210');
        assert.equal(xwebText.dataset.xGrokState, 'done');
        assert.equal(xwebText.textContent, '来自新 x-web 前端的问候');

        const tlCall = fetchCalls.find(c => c.url.includes('/2/grok/translation.json'));
        assert.ok(tlCall);
        assert.equal(JSON.parse(tlCall.init.body).id, '9876543210');

        // Native post showing "Show translation" after user clicked "Show original" must NOT be re-clicked or overwritten.
        assert.equal(nativeShowClicks, 0);
        assert.equal(w.document.querySelector('#native-original div[lang]').dataset.xGrokState, 'skip');
    } finally {
        dom.window.close();
    }
});
