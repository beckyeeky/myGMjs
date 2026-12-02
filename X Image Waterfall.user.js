// ==UserScript==
// @name         X 图片瀑布流画廊（稳定布局 + 自动加载）
// @namespace    https://github.com/beckyeeky/myGMjs
// @author       beckyeeky
// @license      MIT
// @version      0.8.0
// @description  面向 Tampermonkey 的 X 图片瀑布流；恢复按需 GraphQL Like，支持一键推送至 Telegram Bot，不拦截 X 启动请求。
// @downloadURL  https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Image%20Waterfall.user.js
// @updateURL    https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Image%20Waterfall.user.js
// @require      https://raw.githubusercontent.com/beckyeeky/myGMjs/main/dist/x-like-adapter.js
// @match        https://x.com/*
// @match        https://twitter.com/*
// @grant        GM_openInTab
// @grant        GM_registerMenuCommand
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @connect      *
// @run-at       document-idle
// ==/UserScript==
(() => {
  'use strict';
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, {once: true});
  } else init();
  function init() {
  const ID = 'minis-x-waterfall';
  let maxItems = Math.max(50, Math.min(1000, Number(GM_getValue('maxItems', 500)) || 500));
  const pageWindow = typeof unsafeWindow === 'object' && unsafeWindow ? unsafeWindow : window;
  const items = new Map();
  const sentTweetIds = new Set();
  let opened = false, auto = false, autoTimer = null, mutationTimer = null, autoBusy = false;
  let previousCount = 0, idleRounds = 0, columnCount = 0, tgReqSeq = 0, toastTimer = null;

  const ICON_TG_PLANE = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" aria-hidden="true"><path d="M20.665 3.717L2.935 10.554c-1.21.486-1.203 1.161-.222 1.462l4.552 1.42 10.532-6.645c.498-.303.953-.14.579.192l-8.533 7.701-.314 4.692c.46 0 .663-.211.921-.46l2.211-2.15 4.599 3.397c.848.467 1.457.227 1.668-.785l3.019-14.228c.309-1.239-.473-1.8-1.282-1.434z" fill="currentColor"/></svg>';
  const ICON_TG_LOADING = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true"><path d="M12 2.5a9.5 9.5 0 1 0 9.5 9.5h-2.4A7.1 7.1 0 1 1 12 4.9V2.5z" fill="currentColor"/></svg>';
  const ICON_TG_DONE = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true"><path d="M9.55 18.2l-5.1-4.7 1.5-1.6 3.55 3.25 8.15-9.55 1.65 1.4-9.75 11.2z" fill="currentColor"/></svg>';

  const style = document.createElement('style');
  style.textContent = `
#${ID}-button{position:fixed;right:20px;bottom:88px;z-index:2147483646;border:0;border-radius:999px;padding:11px 16px;background:#1d9bf0;color:#fff;font:600 14px system-ui,-apple-system,sans-serif;box-shadow:0 3px 14px #0008;cursor:pointer}
html.${ID}-locked,body.${ID}-locked{overscroll-behavior:none!important}
#${ID}-panel{position:fixed;inset:0;z-index:2147483645;display:none;overflow:hidden;isolation:isolate;background:#000;color:#e7e9ea;box-sizing:border-box;pointer-events:auto;touch-action:none}#${ID}-panel.open{display:flex;flex-direction:column}
#${ID}-bar{position:sticky;top:0;flex:0 0 54px;width:100%;z-index:10;display:flex;align-items:center;gap:10px;padding:0 14px;box-sizing:border-box;background:#16181c;color:#e7e9ea;font:14px system-ui,-apple-system,sans-serif;border-bottom:1px solid #2f3336;box-shadow:0 2px 8px #0008}#${ID}-bar strong{white-space:nowrap}#${ID}-bar .auto{margin-left:auto;background:#1d9bf0;color:#fff}#${ID}-bar .close{background:#2f3336;color:#e7e9ea}#${ID}-bar button{border:0;border-radius:18px;padding:7px 10px;font-weight:700;cursor:pointer}#${ID}-bar button:active{transform:scale(.96)}
#${ID}-viewport{position:relative;flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;touch-action:pan-y;background:#000;padding:10px 14px 30px;box-sizing:border-box}
#${ID}-grid{display:flex;align-items:flex-start;gap:10px;width:100%;max-width:1600px;margin:auto}.${ID}-column{display:flex;flex:1 1 0;min-width:0;flex-direction:column;gap:10px}
.${ID}-card{display:block;position:relative;width:100%;overflow:hidden;border-radius:12px;background:#16181c;line-height:0;box-shadow:0 1px 3px #0005}.${ID}-card img{display:block;width:100%;height:auto;transition:transform .16s ease;pointer-events:none;user-select:none;-webkit-user-drag:none}.${ID}-card:hover img{transform:scale(1.018)}
.${ID}-actions{position:absolute;right:6px;bottom:6px;z-index:3;display:flex;align-items:center;gap:6px}
.${ID}-like,.${ID}-tg,.${ID}-tag{display:flex;align-items:center;justify-content:center;width:42px;height:42px;padding:0;border:1px solid rgba(255,255,255,.14);border-radius:999px;background:rgba(15,20,25,.78);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);color:#fff;line-height:1;text-decoration:none;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;box-shadow:0 2px 8px rgba(0,0,0,.45);transition:transform .16s ease,background .18s ease,border-color .18s ease,color .18s ease,box-shadow .18s ease}
.${ID}-like{position:absolute;left:6px;bottom:6px;z-index:3;font-size:20px}.${ID}-like:hover:not(:disabled){background:rgba(249,24,128,.2);border-color:rgba(249,24,128,.5);transform:scale(1.05)}.${ID}-like.active{color:#f91880;border-color:rgba(249,24,128,.55);background:rgba(249,24,128,.22);transform:scale(1.04)}.${ID}-like.pending{opacity:.85}.${ID}-like.error{color:#ffd400;border-color:rgba(255,212,0,.55)}.${ID}-like:disabled,.${ID}-tg:disabled{cursor:wait}
.${ID}-tag{font-size:16px}.${ID}-tag:hover{background:rgba(255,255,255,.22);border-color:rgba(255,255,255,.32);transform:translateY(-1px) scale(1.05)}
.${ID}-tg{color:#38bdf8;border-color:rgba(56,189,248,.34)}.${ID}-tg svg{display:block;transform:translate(-0.5px,0.5px)}.${ID}-tg:hover:not(:disabled){background:linear-gradient(135deg,#2aabee,#229ed9);color:#fff;border-color:rgba(255,255,255,.28);transform:translateY(-1px) scale(1.05);box-shadow:0 4px 14px rgba(42,171,238,.45)}.${ID}-tg:active,.${ID}-tag:active,.${ID}-like:active{transform:scale(.94)}
.${ID}-tg.pending{color:#38bdf8;cursor:wait;opacity:.9}.${ID}-tg.pending svg{transform:none;animation:${ID}-spin .85s linear infinite}
.${ID}-tg.done{background:rgba(0,186,124,.26);border-color:rgba(0,186,124,.6);color:#34d399}.${ID}-tg.done svg{transform:none}
.${ID}-tg.error{background:rgba(244,33,46,.26);border-color:rgba(244,33,46,.6);color:#fb7185}
@keyframes ${ID}-spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
#${ID}-toast{position:absolute;left:50%;bottom:22px;z-index:20;transform:translate(-50%,12px);max-width:min(90vw,420px);padding:9px 16px;border-radius:999px;background:rgba(22,24,28,.94);border:1px solid rgba(255,255,255,.14);color:#e7e9ea;font:600 13px/1.35 system-ui,-apple-system,sans-serif;text-align:center;box-shadow:0 6px 22px rgba(0,0,0,.55);opacity:0;pointer-events:none;transition:opacity .18s ease,transform .18s ease}#${ID}-toast.show{opacity:1;transform:translate(-50%,0)}#${ID}-toast.ok{border-color:rgba(0,186,124,.55);color:#6ee7b7}#${ID}-toast.err{border-color:rgba(244,33,46,.55);color:#fda4af}
@media (max-width:600px){#${ID}-bar{flex-basis:52px;padding:0 10px;gap:7px}#${ID}-viewport{padding:8px 8px 20px}#${ID}-count{font-size:12px}#${ID}-bar button{padding:7px 9px}.${ID}-like,.${ID}-tg,.${ID}-tag{width:38px;height:38px}.${ID}-actions{gap:5px}}
`;
  document.head.append(style);

  const launch = document.createElement('button'); launch.id = ID + '-button'; launch.textContent = '图片瀑布流';
  const panel = document.createElement('section'); panel.id = ID + '-panel';
  panel.innerHTML = `<div id="${ID}-bar"><strong>图片瀑布流</strong><span id="${ID}-count">0 张</span><button class="auto" type="button">自动加载</button><button class="close" type="button">关闭</button></div><div id="${ID}-viewport"><main id="${ID}-grid"></main></div><div id="${ID}-toast" role="status" aria-live="polite"></div>`;
  document.body.append(launch, panel);
  const grid = panel.querySelector('#' + ID + '-grid');
  const counter = panel.querySelector('#' + ID + '-count');
  const autoButton = panel.querySelector('.auto');
  const toastEl = panel.querySelector('#' + ID + '-toast');

  const mediaURL = url => url.replace(/([?&])name=[^&]*/i, '$1name=large');
  const columnsForWidth = () => innerWidth >= 1450 ? 5 : innerWidth >= 1100 ? 4 : innerWidth >= 700 ? 3 : 2;
  function setCount() {
    const countText = `${items.size}/${maxItems} 张`, launchText = `图片瀑布流 (${items.size})`;
    if (counter.textContent !== countText) counter.textContent = countText;
    if (launch.textContent !== launchText) launch.textContent = launchText;
  }
  function ensureColumns(force = false) {
    const needed = columnsForWidth();
    if (!force && grid.children.length === needed) return;
    columnCount = needed;
    grid.replaceChildren(...Array.from({length: needed}, () => {
      const column = document.createElement('div'); column.className = ID + '-column'; column.load = 0; column.cards = 0; return column;
    }));
    for (const entry of items.values()) entry.mounted = false;
  }
  function shortestColumn() {
    return [...grid.children].reduce((best, col) => col.load < best.load ? col : best);
  }
  function estimatedHeight(entry) {
    const ratio = Number(entry.ratio);
    // 以统一列宽 1000 归一化高度；未知尺寸先按接近方图估算。
    return ratio > 0 ? Math.max(350, Math.min(2400, 1000 / ratio)) : 1000;
  }
  function statusInfo(href) {
    try {
      const url = new URL(href, location.href);
      if (url.protocol !== 'https:' || !/^(?:www\.)?(?:x\.com|twitter\.com)$/.test(url.hostname)) return null;
      const match = url.pathname.match(/^\/(?:[^/]+|i\/web)\/status\/(\d{5,25})(\/photo\/\d+)?\/?$/);
      return match ? {id: match[1], href: url.href, photo: !!match[2]} : null;
    } catch (_) { return null; }
  }
  function inQuote(node, article) {
    for (let parent = node.parentElement; parent && parent !== article; parent = parent.parentElement) {
      if (parent.matches('[role="link"], article')) return true;
    }
    return false;
  }
  function mainStatus(article) {
    let main = null;
    for (const time of article.querySelectorAll('a[href] time')) {
      const link = time.closest('a[href]');
      if (link.closest('article') !== article || inQuote(link, article)) continue;
      const status = statusInfo(link.href);
      if (!status || status.photo) continue;
      if (main && main.id !== status.id) return null;
      main = status;
    }
    return main;
  }
  function imageStatus(image, article) {
    if (image.closest('article') !== article) return null;
    // Photo permalinks identify quoted media independently of the outer tweet.
    for (let node = image.parentElement; node && node !== article; node = node.parentElement) {
      if (node.matches('a[href]')) {
        const status = statusInfo(node.href);
        if (status && status.photo) return status;
      }
    }
    return inQuote(image, article) ? null : mainStatus(article);
  }
  function currentArticle(id) {
    for (const article of document.querySelectorAll('article')) {
      if (mainStatus(article)?.id === id) return article;
    }
    return null;
  }
  function currentLikeButton(id) {
    const article = currentArticle(id);
    return article && [...article.querySelectorAll('[data-testid="like"]')].find(button =>
      button.closest('article') === article && !inQuote(button, article));
  }
  async function like(entry, likeButton, event) {
    event.preventDefault(); event.stopPropagation();
    if (likeButton.disabled || likeButton.classList.contains('active')) return;
    const id = statusInfo(entry.href)?.id;
    if (!id) return;
    likeButton.disabled = true; likeButton.classList.remove('error'); likeButton.classList.add('pending');
    likeButton.textContent = '…'; likeButton.title = '正在喜欢';
    let synced = false;
    try {
      const action = pageWindow.__X_IMAGE_WATERFALL_ACTION__;
      if (!action || typeof action.like !== 'function') throw new Error('Like adapter unavailable');
      const result = await action.like(id);
      synced = !!(result && result.ok);
    } catch (_) {}
    if (!synced) {
      const button = currentLikeButton(id);
      if (button) { button.click(); synced = true; }
    }
    likeButton.classList.remove('pending'); likeButton.disabled = false;
    if (synced) {
      likeButton.classList.add('active'); likeButton.textContent = '♥'; likeButton.title = '已喜欢';
    } else {
      likeButton.classList.add('error'); likeButton.textContent = '♡'; likeButton.title = '未能同步喜欢，点按重试';
      setTimeout(() => likeButton.classList.remove('error'), 1600);
    }
  }
  function showToast(message, kind = 'info') {
    toastEl.textContent = message;
    toastEl.className = 'show' + (kind === 'ok' ? ' ok' : kind === 'err' ? ' err' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.className = ''; }, kind === 'err' ? 3200 : 2200);
  }
  function canonicalTweetUrl(href) {
    try {
      const url = new URL(href, location.href);
      if (url.protocol !== 'https:' || !/^(?:www\.)?(?:x\.com|twitter\.com)$/.test(url.hostname)) return null;
      const match = url.pathname.match(/^\/(i\/web|[^/]+)\/status\/(\d{5,25})(?:\/photo\/\d+)?\/?$/);
      return match ? `https://x.com/${match[1]}/status/${match[2]}` : null;
    } catch (_) { return null; }
  }
  function getBotConfig() {
    return {
      botBaseUrl: String(GM_getValue('botBaseUrl', '') || '').trim().replace(/\/+$/, ''),
      botToken: String(GM_getValue('botToken', '') || '').trim(),
    };
  }
  function promptBotConfig() {
    const current = getBotConfig();
    const botBaseUrl = prompt('1/2 请输入 Bot Worker 地址（例如 https://jingyu-telegram-bot.xxx.workers.dev）：', current.botBaseUrl);
    if (botBaseUrl === null) return false;
    const botToken = prompt('2/2 请输入在 TG 私聊 Bot 发送 /tagrule token 获取的凭据（mi_tag_...）：', current.botToken);
    if (botToken === null) return false;
    GM_setValue('botBaseUrl', botBaseUrl.trim().replace(/\/+$/, ''));
    GM_setValue('botToken', botToken.trim());
    return true;
  }
  function sendToBotStandalone(tweetUrl) {
    return new Promise((resolve, reject) => {
      let botCfg = getBotConfig();
      if (!botCfg.botBaseUrl || !botCfg.botToken) {
        if (!promptBotConfig()) { reject(new Error('已取消配置')); return; }
        botCfg = getBotConfig();
      }
      if (!botCfg.botBaseUrl || !botCfg.botToken) {
        reject(new Error('Bot 配置不完整，请在油猴菜单中重新设置'));
        return;
      }
      if (typeof GM_xmlhttpRequest !== 'function') {
        reject(new Error('GM_xmlhttpRequest 不可用'));
        return;
      }
      GM_xmlhttpRequest({
        method: 'POST',
        url: `${botCfg.botBaseUrl}/v1/x-push`,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${botCfg.botToken}`,
        },
        data: JSON.stringify({url: tweetUrl}),
        timeout: 25000,
        onload(res) {
          if (res.status >= 200 && res.status < 300) resolve();
          else if (res.status === 401) reject(new Error('凭据无效或已过期/撤销 (401)，请在 TG 私聊发送 /tagrule token 获取新凭据并在油猴菜单更新'));
          else reject(new Error(`HTTP ${res.status}: ${res.responseText || res.statusText}`));
        },
        onerror() { reject(new Error('网络请求失败，请检查 Worker 地址是否正确')); },
        ontimeout() { reject(new Error('请求超时（25s）')); },
      });
    });
  }
  function trySuiteTelegramBridge(tweetUrl) {
    const requestId = `wf-tg-${Date.now()}-${++tgReqSeq}`;
    let acked = false;
    let done = false;
    let timer = null;
    let onAck, onResult;
    const cleanup = () => {
      clearTimeout(timer);
      document.removeEventListener('x-suite:tg-push-ack', onAck);
      document.removeEventListener('x-suite:tg-push-result', onResult);
    };
    const promise = new Promise((resolve, reject) => {
      onAck = event => {
        if (String(event?.detail || '') === requestId) acked = true;
      };
      onResult = event => {
        let payload;
        try { payload = JSON.parse(String(event?.detail || '')); } catch (_) { return; }
        if (!payload || String(payload.requestId || '') !== requestId) return;
        done = true;
        cleanup();
        if (payload.ok) resolve();
        else reject(new Error(payload.error || '推送失败'));
      };
      document.addEventListener('x-suite:tg-push-ack', onAck);
      document.addEventListener('x-suite:tg-push-result', onResult);
      timer = setTimeout(() => {
        if (done) return;
        cleanup();
        reject(new Error('推送超时（30s）'));
      }, 30000);
      document.dispatchEvent(new CustomEvent('x-suite:tg-push', {
        detail: JSON.stringify({requestId, url: tweetUrl}),
      }));
    });
    if (!acked) {
      cleanup();
      return null;
    }
    return promise;
  }
  function applyTgDone(tgButton, tweetUrl) {
    tgButton.classList.remove('pending', 'error');
    tgButton.classList.add('done');
    tgButton.innerHTML = ICON_TG_DONE;
    tgButton.title = tweetUrl ? `已推送至 Telegram Bot：${tweetUrl}` : '已推送至 Telegram Bot';
  }
  async function sendToTelegram(entry, tgButton, event) {
    event.preventDefault(); event.stopPropagation();
    if (tgButton.disabled || tgButton.classList.contains('pending')) return;
    const info = statusInfo(entry.href);
    const tweetUrl = canonicalTweetUrl(entry.href);
    if (!tweetUrl) { showToast('未能提取推文链接', 'err'); return; }
    tgButton.disabled = true;
    tgButton.classList.remove('error');
    tgButton.classList.add('pending');
    tgButton.innerHTML = ICON_TG_LOADING;
    tgButton.title = `正在推送 ${tweetUrl} 到 Telegram Bot...`;
    try {
      const bridged = trySuiteTelegramBridge(tweetUrl);
      await (bridged || sendToBotStandalone(tweetUrl));
      if (info) sentTweetIds.add(info.id);
      if (info) {
        for (const btn of grid.querySelectorAll(`.${ID}-tg`)) {
          if (btn.dataset.tweetId === info.id) applyTgDone(btn, tweetUrl);
        }
      } else {
        applyTgDone(tgButton, tweetUrl);
      }
      showToast('已推送至 Telegram Bot', 'ok');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      tgButton.classList.remove('pending');
      if (info && sentTweetIds.has(info.id)) {
        applyTgDone(tgButton, tweetUrl);
      } else {
        tgButton.classList.add('error');
        tgButton.innerHTML = ICON_TG_PLANE;
        tgButton.title = `发送失败：${msg}`;
        setTimeout(() => tgButton.classList.remove('error'), 2200);
      }
      showToast(`发送失败：${msg}`, 'err');
    } finally {
      tgButton.disabled = false;
    }
  }
  function mountNew() {
    ensureColumns();
    for (const entry of items.values()) {
      if (entry.mounted) continue;
      const card = document.createElement('div'); card.className = ID + '-card';
      const image = new Image(); image.loading = 'lazy'; image.src = entry.src; image.alt = '时间线图片';
      const likeButton = document.createElement('button'); likeButton.className = ID + '-like'; likeButton.type = 'button'; likeButton.textContent = '♡'; likeButton.title = '喜欢';
      likeButton.addEventListener('click', event => like(entry, likeButton, event));
      const info = statusInfo(entry.href);
      const tgButton = document.createElement('button'); tgButton.className = ID + '-tg'; tgButton.type = 'button'; tgButton.dataset.tweetId = info?.id || ''; tgButton.setAttribute('aria-label', '发送到 Telegram Bot');
      if (info && sentTweetIds.has(info.id)) applyTgDone(tgButton, canonicalTweetUrl(entry.href));
      else { tgButton.innerHTML = ICON_TG_PLANE; tgButton.title = '发送到 Telegram Bot'; }
      tgButton.addEventListener('click', event => sendToTelegram(entry, tgButton, event));
      const tag = document.createElement('button'); tag.className = ID + '-tag'; tag.type = 'button'; tag.textContent = '🔗'; tag.title = '打开原推文'; tag.setAttribute('aria-label', '打开原推文');
      tag.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); GM_openInTab(entry.href, {active: true, setParent: true}); });
      const actions = document.createElement('div'); actions.className = ID + '-actions';
      actions.append(tgButton, tag);
      card.append(image, likeButton, actions);
      const column = shortestColumn();
      const estimate = estimatedHeight(entry);
      column.load += estimate; column.cards++; column.append(card);
      image.onload = () => {
        const actual = image.naturalWidth ? Math.max(350, Math.min(2400, 1000 * image.naturalHeight / image.naturalWidth)) : estimate;
        column.load += actual - estimate;
      };
      entry.mounted = true;
    }
  }
  function scan() {
    let added = 0;
    document.querySelectorAll('article').forEach(article => {
      if (items.size >= maxItems) return;
      article.querySelectorAll('img').forEach(image => {
        const src = image.currentSrc || image.src || '';
        if (!/^https:\/\/pbs\.twimg\.com\/media\//.test(src)) return;
        const source = imageStatus(image, article);
        if (!source) return;
        const href = source.href;
        const key = src.replace(/([?&])name=[^&]*/i, '');
        if (items.size < maxItems && !items.has(key)) {
          const ratio = image.naturalWidth && image.naturalHeight ? image.naturalWidth / image.naturalHeight : 0;
          items.set(key, {src: mediaURL(src), href, article, ratio, mounted: false}); added++;
        }
      });
    });
    if (opened && added) mountNew();
    setCount();
    return added;
  }
  let pageScrollY = 0;
  function lockBackground() {
    pageScrollY = window.scrollY || window.pageYOffset || 0;
    document.documentElement.classList.add(ID + '-locked');
    document.body.classList.add(ID + '-locked');
  }
  function unlockBackground() {
    document.documentElement.classList.remove(ID + '-locked');
    document.body.classList.remove(ID + '-locked');
  }
  function openGallery(value) {
    const next = value ?? !opened;
    if (next === opened) return;
    opened = next;
    panel.classList.toggle('open', opened);
    if (opened) { lockBackground(); ensureColumns(true); scan(); mountNew(); setCount(); }
    else { stopAuto(); unlockBackground(); }
  }
  function scrollTimeline() {
    const articles = document.querySelectorAll('article');
    const last = articles[articles.length - 1];
    if (last) last.scrollIntoView({block: 'end', behavior: 'smooth'});
    else window.scrollBy({top: Math.round(innerHeight * .8), behavior: 'smooth'});
    autoButton.textContent = '滚动加载中…';
  }
  async function autoStep() {
    if (!auto || autoBusy) return;
    autoBusy = true; scrollTimeline();
    await new Promise(resolve => setTimeout(resolve, 650));
    scan();
    autoBusy = false;
    idleRounds = items.size === previousCount ? idleRounds + 1 : 0;
    previousCount = items.size;
    if (items.size >= maxItems || idleRounds >= 14) stopAuto();
  }
  function updateAutoLabel() { autoButton.textContent = auto ? '停止加载' : '自动加载'; }
  function stopAuto() { auto = false; autoBusy = false; clearInterval(autoTimer); autoTimer = null; updateAutoLabel(); }
  function toggleAuto() {
    if (auto) return stopAuto();
    if (items.size >= maxItems) { setCount(); return; }
    auto = true; idleRounds = 0; previousCount = items.size; updateAutoLabel();
    autoStep();
    autoTimer = setInterval(autoStep, 1400);
  }
  // The full-screen panel itself is the interaction barrier. Do not capture-stop events:
  // that would also stop Like/link handlers and X's own programmatic timeline refresh.
  GM_registerMenuCommand('打开 / 关闭图片瀑布流', () => openGallery());
  GM_registerMenuCommand('启动 / 停止自动加载', () => { if (!opened) openGallery(true); toggleAuto(); });
  GM_registerMenuCommand('✈️ 配置 Telegram Bot 参数', promptBotConfig);
  GM_registerMenuCommand(`设置图片上限（当前 ${maxItems}）`, () => {
    const input = prompt('图片收集上限（50–1000，刷新页面后完全生效）', String(maxItems));
    if (input === null || input.trim() === '') return;
    const value = Number(input);
    if (!Number.isFinite(value)) return;
    maxItems = Math.max(50, Math.min(1000, Math.round(value)));
    GM_setValue('maxItems', maxItems); setCount();
  });
  launch.onclick = () => openGallery(); panel.querySelector('.close').onclick = () => openGallery(false); autoButton.onclick = toggleAuto;
  addEventListener('keydown', e => { if (e.key === 'Escape') openGallery(false); });
  addEventListener('resize', () => { if (opened && columnsForWidth() !== columnCount) { ensureColumns(true); mountNew(); } });
  const timelineRoot = document.body;
  new MutationObserver(() => { clearTimeout(mutationTimer); mutationTimer = setTimeout(scan, 180); }).observe(timelineRoot, {childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'srcset']});
  // 捕获懒加载图片只更新 currentSrc/src 的情况，MutationObserver 不一定收到属性变化。
  document.addEventListener('load', event => {
    const image = event.target;
    if (image && image.tagName === 'IMG' && /^https:\/\/pbs\.twimg\.com\/media\//.test(image.currentSrc || image.src || '')) {
      clearTimeout(mutationTimer); mutationTimer = setTimeout(scan, 60);
    }
  }, true);
  scan();
  }
})();
