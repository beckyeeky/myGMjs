const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const script = fs.readFileSync(path.join(__dirname, '..', 'archive',
    'Replace na.finalfantasyxiv.com with jp.finalfantasyxiv.com.user.js'), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));

function itemRow(name, slot, description = '') {
    return `<div class="list-item">
        <div class="list-item-image"><div class="gear-icon">
            <img class="gear-icon-slot" src="/resources/v7/icons/ffxiv/slots/${slot}.png">
            <img class="gear-icon-image" alt="${name}">
        </div></div>
        <div class="list-item-content">
            <div class="list-item-title"><span class="has-text-rarity-basic">${name}</span></div>
            <div class="list-item-description">${description}</div>
        </div>
        <a class="button" href="/glamours/head/27853">Glamours using this piece</a>
    </div>`;
}

test('translates unlinked glamour gear and face accessories into Wiki links', async t => {
    const ribbon = 'Alternative Leather Ribbon';
    const glasses = 'Slim Frame Glasses';
    const catalog = 'The Faces We Wear - ' + glasses;
    const dom = new JSDOM(itemRow(ribbon, 'head', '<img alt="Mogstation exclusive"> Online Store Exclusive'),
        { url: 'https://ffxiv.eorzeacollection.com/glamour/361917/no-title', runScripts: 'outside-only' });
    t.after(() => dom.window.close());
    const { document, KeyboardEvent } = dom.window;
    const calls = [];
    const data = {
        [ribbon]: { id: 52413, name: '另类皮革缎带', category: '头部防具' },
        [catalog]: { id: 45006, name: '面部配饰：窄框眼镜', category: '杂货' },
    };
    dom.window.GM_xmlhttpRequest = options => {
        const url = new URL(options.url);
        calls.push(url);
        let body = {};
        if (url.pathname === '/api/search') {
            const english = JSON.parse(url.searchParams.get('query').slice('Name='.length));
            const item = data[english];
            body.results = item ? [{
                row_id: item.id,
                fields: {
                    Name: english, 'Name@lang(chs)': item.name, LevelEquip: 1, 'LevelItem@as(raw)': 1,
                    ItemUICategory: { fields: { 'Name@lang(chs)': item.category } },
                },
            }] : [];
        } else {
            const content = JSON.stringify({
                ID: 45006, 中文名: data[catalog].name, 来源: { 副本: [{ 中文名: '加加财富天坑' }] },
            });
            body = { query: { pages: [{ revisions: [{ slots: { main: { content } } }] }] } };
        }
        queueMicrotask(() => options.onload({ status: 200, responseText: JSON.stringify(body) }));
    };
    dom.window.eval(script);
    await settle();

    const ribbonLink = document.querySelector('.list-item-title a');
    assert.equal(ribbonLink.textContent, '另类皮革缎带');
    assert.match(decodeURIComponent(ribbonLink.href), /\/wiki\/物品:另类皮革缎带$/);
    assert.equal(document.querySelector('.list-item-image a img.gear-icon-image').alt, '另类皮革缎带');
    assert.equal(document.querySelector('a.button').getAttribute('href'), '/glamours/head/27853');
    ribbonLink.focus();
    assert.match(document.querySelector('[role=tooltip]').textContent, /官方商城限定/);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    assert.equal(document.querySelector('[role=tooltip]').hidden, true);

    document.body.insertAdjacentHTML('beforeend', itemRow(glasses, 'face') + itemRow('Unknown Gear', 'head'));
    await settle();
    const [, glassesLink] = document.querySelectorAll('.list-item-title a');
    assert.equal(glassesLink.textContent, '窄框眼镜');
    assert.match(decodeURIComponent(glassesLink.href), /\/wiki\/物品:面部配饰：窄框眼镜$/);
    glassesLink.focus();
    await settle();
    const tooltip = document.querySelector('[role=tooltip]').textContent;
    assert.match(tooltip, /面部配饰.*副本掉落：加加财富天坑/);
    assert.doesNotMatch(tooltip, /装备等级/);
    assert.equal(document.querySelectorAll('.list-item-title a').length, 2);
    assert.equal(document.querySelector('.list-item:last-child .list-item-title').textContent, 'Unknown Gear');
    assert.equal(calls.filter(url => url.pathname === '/api/search').length, 3);
});
