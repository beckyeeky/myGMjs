// ==UserScript==
// @name         Eorzea Collection 装备中文化
// @namespace    https://github.com/beckyeeky/myGMjs
// @author       beckyeeky
// @license      MIT
// @updateURL    https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Replace%20na.finalfantasyxiv.com%20with%20jp.finalfantasyxiv.com.user.js
// @downloadURL  https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Replace%20na.finalfantasyxiv.com%20with%20jp.finalfantasyxiv.com.user.js
// @version      2.1
// @description  显示国服装备名和悬浮资料，点击装备打开灰机 Wiki
// @match        https://ffxiv.eorzeacollection.com/*
// @grant        GM_xmlhttpRequest
// @connect      xivapi-v2.xivcdn.com
// @connect      ff14.huijiwiki.com
// ==/UserScript==

(function() {
    'use strict';

    const wiki = 'https://ff14.huijiwiki.com';
    const root = document.body;
    const lodestoneLinks = 'a[href^="https://na.finalfantasyxiv.com/"], a[href^="https://jp.finalfantasyxiv.com/"]';
    const tooltipId = 'mygm-ec-item-tooltip';
    const matches = new Map();
    const wikiDetails = new Map();
    const translations = new WeakMap();
    const plainItems = new WeakMap();
    const pending = [];
    let inFlight = 0;
    let activeLink;
    let activeItem;
    let tooltip;
    let hoveredLink;
    let focusedLink;

    // This set is verified against the original links and Huiji Wiki's Praemagitek item data.
    const praemagitek = new Map([
        ['dd0f04d7dbc', ['面罩', '头部防具']],
        ['af3b1fe7eb3', ['胸甲', '身体防具']],
        ['b5c81c30588', ['手铠', '手部防具']],
        ['846fac3f632', ['衬裤', '腿部防具']],
        ['47b783417f2', ['铠靴', '脚部防具']],
        ['67c3ae78a5e', ['耳坠', '耳饰']],
        ['8c11e918ae1', ['项链', '项链']],
        ['b252efb22df', ['手镯', '手镯']],
        ['0bad32a1fcb', ['指环', '戒指']],
    ]);

    function runQueue() {
        while (inFlight < 4 && pending.length) {
            const { url, resolve, reject } = pending.shift();
            const finish = (callback, value) => {
                inFlight--;
                callback(value);
                runQueue();
            };
            const fail = () => finish(reject, new Error('装备资料暂时无法读取'));
            inFlight++;
            try {
                GM_xmlhttpRequest({
                    method: 'GET',
                    url,
                    anonymous: true,
                    timeout: 8000,
                    onload(response) {
                        if (response.status !== 200) {
                            fail();
                            return;
                        }
                        let data;
                        try {
                            data = JSON.parse(response.responseText);
                        } catch {
                            fail();
                            return;
                        }
                        finish(resolve, data);
                    },
                    onerror: fail,
                    ontimeout: fail,
                    onabort: fail,
                });
            } catch {
                fail();
            }
        }
    }

    function requestJSON(url) {
        return new Promise((resolve, reject) => {
            pending.push({ url, resolve, reject });
            runQueue();
        });
    }

    function itemName(link) {
        return (link.textContent.trim() || link.querySelector('img[alt]:not([alt=""])')?.alt ||
            link.getAttribute('aria-label') || link.title).replace(/\s+/g, ' ').trim();
    }

    function lookup(hash, english) {
        const known = praemagitek.get(hash);
        if (known) {
            return Promise.resolve({
                name: '前魔导御敌' + known[0],
                category: known[1],
                equipLevel: 100,
                itemLevel: 765,
                acquisition: '军工要地克吕提俄斯魔导工厂掉落。100 级四人副本，入场平均品级 ≥ 750，支持剧情辅助器。',
                stats: hash === 'af3b1fe7eb3' ? '物理 / 魔法防御 1659 / 1659 · 力量 +711 · 耐力 +777 · 信念 +404 · 坚韧 +283' : '',
            });
        }
        if (!english) return Promise.resolve(null);
        const key = english.toLowerCase();
        if (!matches.has(key)) {
            const params = new URLSearchParams({
                sheets: 'Item',
                language: 'en',
                query: `Name=${JSON.stringify(english)}`,
                fields: 'Name,Name@lang(chs),ItemUICategory.Name@lang(chs),LevelEquip,LevelItem@as(raw)',
                limit: '2',
            });
            const request = requestJSON('https://xivapi-v2.xivcdn.com/api/search?' + params).then(data => {
                const [row] = data.results || [];
                if (data.next || data.results?.length !== 1 || row.fields?.Name?.toLowerCase() !== key) return null;
                const name = row.fields['Name@lang(chs)']?.trim();
                if (!name || name.toLowerCase() === key) return null;
                return {
                    name,
                    id: row.row_id,
                    category: row.fields.ItemUICategory?.fields?.['Name@lang(chs)'],
                    equipLevel: row.fields.LevelEquip,
                    itemLevel: row.fields['LevelItem@as(raw)'],
                };
            }).catch(() => {
                matches.delete(key);
                return null;
            });
            matches.set(key, request);
        }
        return matches.get(key);
    }

    function loadWikiDetails(item, hash) {
        const key = hash || item.id;
        if (!wikiDetails.has(key)) {
            const params = new URLSearchParams({
                action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main',
                format: 'json', formatversion: '2', titles: `Data:Item/${item.id}.json`,
            });
            const details = requestJSON(wiki + '/api.php?' + params).then(response => {
                const raw = response.query?.pages?.[0]?.revisions?.[0]?.slots?.main?.content;
                const data = raw && JSON.parse(raw);
                if (!data || (hash ? data.LodestoneID !== hash :
                    data.ID !== item.id || data.中文名 !== (item.wikiName || item.name))) return null;
                return data;
            }).catch(() => null);
            wikiDetails.set(key, details);
        }
        return wikiDetails.get(key);
    }

    function applyTranslation(link, state, item) {
        const { english } = state;
        state.item = item;
        translations.set(link, state);
        const text = document.createTreeWalker(link, NodeFilter.SHOW_TEXT);
        while (text.nextNode()) {
            const node = text.currentNode;
            if (english && node.data.replace(/\s+/g, ' ').trim() === english) {
                node.data = node.data.replace(/\S(?:[\s\S]*\S)?/, item.name);
            }
        }
        for (const img of link.querySelectorAll('img[alt]')) {
            if (english && img.alt.trim() === english) img.alt = item.name;
        }
        link.setAttribute('aria-label', item.name);
        link.removeAttribute('title');
        link.classList.remove('eorzeadb_link');
        link.href = wiki + '/wiki/物品:' + encodeURIComponent(item.wikiName || item.name);
        if (hoveredLink === link || focusedLink === link) show(link);
    }

    function translateLink(link) {
        const url = new URL(link.href);
        if (url.protocol !== 'https:' || !['na.finalfantasyxiv.com', 'jp.finalfantasyxiv.com'].includes(url.hostname)) return;
        if (url.hostname === 'na.finalfantasyxiv.com') {
            url.hostname = 'jp.finalfantasyxiv.com';
            link.href = url.href;
        }
        const hash = /^\/lodestone\/playguide\/db\/item\/([0-9a-f]{11})\/?$/i.exec(url.pathname)?.[1]?.toLowerCase();
        if (!hash) return;
        const english = itemName(link);
        const previous = translations.get(link);
        if (previous?.hash === hash && previous.english === english) return;
        const state = { hash, english };
        translations.set(link, state);
        lookup(hash, english).then(item => {
            if (!item || translations.get(link) !== state || !link.isConnected ||
                link.href !== url.href || itemName(link) !== english) return;
            applyTranslation(link, state, item);
        });
    }

    function translatePlainItem(row) {
        const title = row.querySelector('.list-item-title > span[class*="has-text-rarity-"]');
        const icon = row.querySelector('.list-item-image > .gear-icon');
        const image = icon?.querySelector('.gear-icon-image[alt]');
        const english = title?.textContent.trim();
        if (!english || image?.alt.trim() !== english || plainItems.get(title) === english) return;
        plainItems.set(title, english);
        const face = Boolean(icon.querySelector('.gear-icon-slot[src$="/slots/face.png"]'));
        const searchName = face ? 'The Faces We Wear - ' + english : english;
        lookup(null, searchName).then(result => {
            if (!result || !title.isConnected || title.textContent.trim() !== english ||
                title.closest('a') || icon.closest('a') || !row.contains(icon) || image.alt.trim() !== english) return;
            const onlineStore = row.querySelector('.list-item-description img[alt="Mogstation exclusive"]');
            const item = face ? {
                ...result,
                name: result.name.replace(/^面部配饰[：:]\s*/, ''),
                wikiName: result.name,
                category: '面部配饰',
                equipLevel: null,
                itemLevel: null,
            } : {
                ...result,
                acquisition: onlineStore ? '获取方式：官方商城限定。' : result.acquisition,
            };
            for (const element of [title, icon]) {
                const link = document.createElement('a');
                link.target = '_blank';
                link.rel = 'noopener';
                element.replaceWith(link);
                link.append(element);
                applyTranslation(link, { english }, item);
            }
        });
    }

    function show(link) {
        const state = translations.get(link);
        const item = state?.item;
        if (!item || activeLink === link && activeItem === item) return;
        hide();
        if (!tooltip) {
            const style = document.createElement('style');
            style.textContent = `
                #${tooltipId} { position: fixed; z-index: 2147483647; pointer-events: none;
                    box-sizing: border-box; width: max-content; max-width: min(360px, calc(100vw - 20px));
                    padding: 12px 14px; border-radius: 9px; border: 1px solid #87a995;
                    background: #20312a; color: #f0f5ef; box-shadow: 0 8px 24px #0009;
                    font: 14px/1.6 system-ui, sans-serif; overflow-wrap: anywhere; text-align: left; }
                #${tooltipId} strong { color: #cbf5d7; font-size: 16px; }
                #${tooltipId} .ec-levels { color: #f3d293; margin: 4px 0; }
                #${tooltipId}[hidden] { display: none; }
            `;
            tooltip = document.createElement('div');
            tooltip.id = tooltipId;
            tooltip.setAttribute('role', 'tooltip');
            tooltip.hidden = true;
            document.body.append(style, tooltip);
        }
        activeLink = link;
        activeItem = item;
        const title = document.createElement('strong');
        const levels = document.createElement('div');
        const acquisition = document.createElement('div');
        title.textContent = item.name;
        levels.className = 'ec-levels';
        levels.textContent = [
            item.category,
            item.equipLevel > 0 && `装备等级 ${item.equipLevel}`,
            item.itemLevel > 0 && `品级 ${item.itemLevel}`,
        ].filter(Boolean).join(' · ');
        acquisition.textContent = item.acquisition || '点击装备查看灰机 Wiki 的获取方式。';
        tooltip.replaceChildren(title, levels);
        if (item.stats) {
            const stats = document.createElement('div');
            stats.textContent = item.stats;
            tooltip.append(stats);
        }
        tooltip.append(acquisition);
        tooltip.hidden = false;
        link.setAttribute('aria-describedby', [link.getAttribute('aria-describedby'), tooltipId].filter(Boolean).join(' '));
        positionTooltip();
        if (item.id && !item.acquisition) {
            loadWikiDetails(item, state.hash).then(data => {
                if (activeLink !== link || !acquisition.isConnected || !data?.来源) return;
                const source = data.来源;
                const drops = Array.isArray(source.副本) ? source.副本 : [];
                const dungeons = [...new Set(drops.map(entry => entry?.中文名).filter(Boolean))];
                const labels = [
                    dungeons.length && '副本掉落：' + dungeons.slice(0, 3).join('、'),
                    source.制作?.length && '制作',
                    source.商店?.length && '商店',
                    source.任务?.length && '任务奖励',
                    source.物品箱?.length && '装备箱',
                ].filter(Boolean);
                if (labels.length) acquisition.textContent = labels.join(' · ');
                positionTooltip();
            });
        }
    }

    function positionTooltip() {
        if (!activeLink) return;
        const rect = activeLink.getBoundingClientRect();
        const above = rect.top - tooltip.offsetHeight - 8;
        tooltip.style.left = Math.max(10, Math.min(rect.left, innerWidth - tooltip.offsetWidth - 10)) + 'px';
        tooltip.style.top = Math.max(0, above >= 0 ? above :
            Math.min(rect.bottom + 8, innerHeight - tooltip.offsetHeight)) + 'px';
    }

    function hide() {
        if (!activeLink) return;
        const ids = activeLink.getAttribute('aria-describedby')?.split(/\s+/).filter(id => id !== tooltipId);
        if (ids?.length) activeLink.setAttribute('aria-describedby', ids.join(' '));
        else activeLink.removeAttribute('aria-describedby');
        tooltip.hidden = true;
        activeLink = activeItem = null;
    }

    function eventLink(event) {
        return event.target instanceof Element ? event.target.closest('a') : null;
    }

    document.addEventListener('pointerover', event => {
        if (event.pointerType === 'touch') return;
        hoveredLink = eventLink(event);
        if (hoveredLink) show(hoveredLink);
    });
    document.addEventListener('pointerout', event => {
        if (!hoveredLink || (event.relatedTarget instanceof Node && hoveredLink.contains(event.relatedTarget))) return;
        if (activeLink === hoveredLink && focusedLink !== hoveredLink) hide();
        hoveredLink = null;
    });
    document.addEventListener('focusin', event => {
        focusedLink = eventLink(event);
        if (focusedLink) show(focusedLink);
    });
    document.addEventListener('focusout', event => {
        if (activeLink === focusedLink && activeLink !== hoveredLink) hide();
        focusedLink = null;
    });
    document.addEventListener('keydown', event => { if (event.key === 'Escape') hide(); });
    window.addEventListener('resize', positionTooltip);
    window.addEventListener('scroll', hide, { passive: true, capture: true });

    function scan() {
        if (activeLink && !activeLink.isConnected) hide();
        root.querySelectorAll(lodestoneLinks).forEach(translateLink);
        root.querySelectorAll('.list-item').forEach(translatePlainItem);
    }

    scan();
    new MutationObserver(records => {
        if (records.some(record => !tooltip?.contains(record.target))) scan();
    }).observe(root, {
        childList: true, subtree: true, characterData: true,
        attributes: true, attributeFilter: ['href', 'alt'],
    });
})();
