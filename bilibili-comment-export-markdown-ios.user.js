// ==UserScript==
// @name         B站评论导出 Markdown（iOS Safari）
// @namespace    https://github.com/beckyeeky/myGMjs
// @author       beckyeeky
// @license      MIT
// @updateURL    https://raw.githubusercontent.com/beckyeeky/myGMjs/main/bilibili-comment-export-markdown-ios.user.js
// @downloadURL  https://raw.githubusercontent.com/beckyeeky/myGMjs/main/bilibili-comment-export-markdown-ios.user.js
// @version      1.1.2
// @description  导出当前 B 站视频全部评论及楼中楼为 Markdown；原生嵌入视频工具栏（移动端/无工具栏时自动回退悬浮按钮），针对 iPhone/iPad Safari 优化并优先调出系统分享/存储。
// @match        https://www.bilibili.com/video/*
// @match        https://www.bilibili.com/list/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(() => {
  'use strict';
  const DELAY = 180;
  const SUB_REPLY_CONCURRENCY = 4;
  const STYLE_ID = 'bce-style';
  const BTN_ID = 'bce-button';
  const INLINE_LABEL = '导出评论';
  const FLOATING_LABEL = '导出 Markdown';
  const BUSY_LABEL = '导出中…';
  const FALLBACK_DELAY = 1500;
  const HYDRATION_POLL_MS = 250;
  const HYDRATION_MAX_WAIT_MS = 8000;
  let exporting = false;
  let fallbackTimer = null;
  let syncTimer = null;
  let hydrationTimer = null;
  let hydrationWaitStart = 0;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const $ = (s, root = document) => root.querySelector(s);

  function toast(text, error = false) {
    let el = $('#bce-toast');
    if (!el) { el = document.createElement('div'); el.id = 'bce-toast'; document.body.append(el); }
    el.textContent = text; el.style.background = error ? '#d94b4b' : '#00aeec'; el.classList.add('show');
    clearTimeout(el._timer); el._timer = setTimeout(() => el.classList.remove('show'), 3600);
  }
  function title() {
    return (document.querySelector('h1')?.textContent || document.title || 'B站视频')
      .replace(/_哔哩哔哩_bilibili$/i, '').replace(/[\\/:*?"<>|]+/g, '_').trim().slice(0, 100) || 'B站视频';
  }
  function bvid() { return location.pathname.match(/\/video\/(BV[\w]+)/i)?.[1]; }
  function clean(v) { return String(v || '').replace(/\s+/g, ' ').trim(); }
  function esc(v) { return clean(v).replace(/([\\`*_{}\[\]<>])/g, '\\$1'); }
  function date(ts) { return ts ? new Date(ts * 1000).toLocaleString('zh-CN', { hour12: false }) : ''; }
  function isMobilePage() {
    const uaMobile = /iPhone|iPod|Android.*Mobile/i.test(navigator.userAgent);
    const narrow = Math.min(window.innerWidth, screen.width) < 700;
    const mobileDom = Boolean(document.querySelector('.m-header, .m-navbar, #app .m-container'));
    return uaMobile || (narrow && mobileDom);
  }
  function showDesktopHint() {
    if (!isMobilePage() || sessionStorage.getItem('bce-desktop-hint')) return;
    const box = document.createElement('section'); box.id = 'bce-desktop-hint';
    box.innerHTML = '<button class="bce-close" type="button" aria-label="关闭提示">×</button><strong>建议切换为桌面网站</strong><p>当前似乎是移动版页面。导出仍可尝试，但桌面版通常更稳定。</p><p><b>Safari：</b>点地址栏左侧的 <b>「aA」</b> → <b>「请求桌面网站」</b>，页面刷新后再导出。</p>';
    box.querySelector('.bce-close').onclick = () => { box.remove(); sessionStorage.setItem('bce-desktop-hint', '1'); };
    document.body.append(box);
  }

  async function api(url) {
    const r = await fetch(url, { credentials: 'include' });
    if (!r.ok) throw new Error(`网络请求失败（HTTP ${r.status}）`);
    const j = await r.json();
    if (j.code !== 0) throw new Error(j.message || `B站 API 错误 ${j.code}`);
    return j.data || {};
  }
  async function meta() {
    const state = window.__INITIAL_STATE__ || {};
    const bv = bvid();
    const stateBv = state.bvid || state.videoData?.bvid;
    const aid = state.aid || state.videoData?.aid || state.videoData?.stat?.aid;
    if (aid && (!bv || !stateBv || stateBv === bv)) return Number(aid);
    if (!bv) throw new Error('未识别到视频 BV 号');
    return Number((await api(`https://api.bilibili.com/x/web-interface/view?bvid=${encodeURIComponent(bv)}`)).aid);
  }
  async function mainReplies(oid) {
    const out = []; let pn = 1;
    for (;;) {
      toast(`正在读取主评论：${out.length} 条…`);
      const u = new URL('https://api.bilibili.com/x/v2/reply');
      Object.entries({ type: 1, oid, pn, ps: 20, sort: 0, nohot: 1 }).forEach(([k,v]) => u.searchParams.set(k,v));
      const a = (await api(u)).replies || [];
      if (!a.length) break; out.push(...a);
      if (a.length < 20) break; pn++; await sleep(DELAY);
    }
    return out;
  }
  async function subReplies(oid, root, expected) {
    const out = [], seen = new Set(); let pn = 1;
    for (;;) {
      const u = new URL('https://api.bilibili.com/x/v2/reply/reply');
      Object.entries({ type: 1, oid, root, pn, ps: 20 }).forEach(([k,v]) => u.searchParams.set(k,v));
      const a = (await api(u)).replies || [];
      for (const x of a) if (x.rpid && !seen.has(x.rpid)) { seen.add(x.rpid); out.push(x); }
      if (!a.length || a.length < 20 || out.length >= expected) break;
      pn++; await sleep(DELAY);
    }
    return out;
  }
  function line(r, prefix = '') {
    const user = esc(r.member?.uname || r.member?.name || '匿名用户');
    const text = esc(r.content?.message || '');
    const info = [date(r.ctime), r.like ? `👍 ${r.like}` : ''].filter(Boolean).join(' · ');
    const target = clean(r.reply_control?.reply_control?.location || '');
    return `${prefix}**${user}**${target ? ` → ${esc(target)}` : ''}${info ? `  \n${prefix}> ${info}` : ''}  \n${prefix}${text}`;
  }
  async function exportMarkdown() {
    if (exporting) return;
    exporting = true;
    syncButtonState($('#' + BTN_ID));
    try {
      const oid = await meta(); const mains = await mainReplies(oid);
      const rows = [`# ${esc(title())}：评论导出`, '', `- 视频：${location.href}`, `- 导出时间：${new Date().toLocaleString('zh-CN', {hour12:false})}`, `- 主评论：${mains.length} 条`, '- 已包含全部可获取的楼中楼回复', ''];
      let total = mains.length;
      const childrenByIndex = new Array(mains.length);
      const queue = [];
      for (let i = 0; i < mains.length; i++) {
        const root = mains[i];
        const inline = root.replies || [];
        if (root.rcount > inline.length) queue.push({ index: i, root });
        else childrenByIndex[i] = inline;
      }
      if (queue.length) {
        let next = 0, completed = 0, aborted = false;
        const workerCount = Math.min(SUB_REPLY_CONCURRENCY, queue.length);
        toast(`正在读取楼中楼：0/${queue.length}…`);
        const worker = async () => {
          let fetched = false;
          while (!aborted) {
            const current = next++;
            if (current >= queue.length) break;
            if (fetched) {
              await sleep(DELAY);
              if (aborted) break;
            }
            const { index, root } = queue[current];
            try {
              childrenByIndex[index] = await subReplies(oid, root.rpid, Number(root.rcount));
            } catch (err) {
              aborted = true;
              throw err;
            }
            fetched = true;
            if (aborted) break;
            completed++;
            toast(`正在读取楼中楼：${completed}/${queue.length}…`);
          }
        };
        await Promise.all(Array.from({ length: workerCount }, worker));
      }
      for (let i = 0; i < mains.length; i++) {
        const root = mains[i];
        rows.push(`## ${i + 1}F`, '', line(root), '');
        const children = childrenByIndex[i] || [];
        const uniq = [...new Map(children.filter(x => x?.rpid).map(x => [x.rpid, x])).values()]; total += uniq.length;
        uniq.forEach((r, n) => rows.push(`### ${i + 1}-${n + 1}F`, '', line(r), ''));
      }
      rows.splice(4, 0, `- 评论总数：${total} 条（主评论 + 楼中楼）`);
      await save(`${title()}_评论_${new Date().toISOString().slice(0,19).replace(/[:T]/g,'')}.md`, rows.join('\n'));
      toast(`导出完成：${total} 条评论`);
    } catch (e) { console.error(e); toast(`导出失败：${e.message || e}`, true); }
    finally { exporting = false; syncButtonState($('#' + BTN_ID)); }
  }
  async function save(name, text) {
    const file = new File([text], name, { type: 'text/markdown;charset=utf-8' });
    if (navigator.share && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ title: name, files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const url = URL.createObjectURL(file), a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 3000);
  }
  function ensureStyle() {
    if ($('#' + STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
#${BTN_ID}.bce-inline{appearance:none;-webkit-appearance:none;display:inline-flex;align-items:center;justify-content:center;gap:4px;border:0;background:transparent;padding:4px 6px;margin:0 8px 0 4px;border-radius:6px;color:var(--text2,#61666d);font:400 13px/1.2 -apple-system,BlinkMacSystemFont,"PingFang SC","Helvetica Neue",Arial,sans-serif;cursor:pointer;white-space:nowrap;flex-shrink:0;transition:color .2s,opacity .2s}
#${BTN_ID}.bce-inline:hover:not(:disabled){color:var(--brand_blue,#00aeec)}
#${BTN_ID}.bce-inline:focus-visible{outline:2px solid var(--brand_blue,#00aeec);outline-offset:2px}
#${BTN_ID}.bce-inline:disabled{opacity:.65;cursor:progress;color:var(--brand_blue,#00aeec)}
#${BTN_ID}.bce-inline .bce-icon{width:24px;height:24px;flex-shrink:0;display:block}
#${BTN_ID}.bce-inline.bce-in-left{margin:0 0 0 12px;font-size:14px}
#${BTN_ID}.bce-inline.bce-in-left .bce-icon{width:28px;height:28px}
#${BTN_ID}.bce-floating{position:fixed;right:max(16px,env(safe-area-inset-right));bottom:max(24px,env(safe-area-inset-bottom));z-index:2147483646;display:inline-flex;align-items:center;gap:6px;border:0;border-radius:24px;background:#00aeec;color:#fff;padding:13px 17px;font:600 15px -apple-system,BlinkMacSystemFont,sans-serif;box-shadow:0 5px 18px #0004;cursor:pointer}
#${BTN_ID}.bce-floating:disabled{opacity:.65}
#${BTN_ID}.bce-floating .bce-icon{width:18px;height:18px;flex-shrink:0;display:block}
#bce-toast{position:fixed;z-index:2147483647;left:50%;bottom:82px;transform:translate(-50%,20px);width:min(330px,calc(100vw - 32px));padding:11px 14px;border-radius:11px;color:white;font:14px -apple-system,BlinkMacSystemFont,sans-serif;text-align:center;opacity:0;pointer-events:none;transition:.2s}
#bce-toast.show{opacity:1;transform:translate(-50%,0)}
#bce-desktop-hint{position:fixed;z-index:2147483646;left:16px;right:16px;bottom:max(90px,calc(env(safe-area-inset-bottom) + 66px));padding:14px 38px 12px 14px;border-radius:13px;background:#fff8e6;color:#5a4300;font:14px/1.45 -apple-system,BlinkMacSystemFont,sans-serif;box-shadow:0 5px 20px #0003}
#bce-desktop-hint strong{font-size:15px}
#bce-desktop-hint p{margin:5px 0 0}
.bce-close{position:absolute;right:9px;top:7px;border:0;background:transparent;color:#765;font-size:24px;line-height:24px}
`;
    (document.head || document.documentElement).append(style);
  }
  function createIcon() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '24');
    svg.setAttribute('height', '24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'video-toolbar-item-icon bce-icon');
    for (const d of [
      'M4.5 5.5A2.5 2.5 0 0 1 7 3h10a2.5 2.5 0 0 1 2.5 2.5v9A2.5 2.5 0 0 1 17 17h-4.6L8.5 20.5V17H7a2.5 2.5 0 0 1-2.5-2.5v-9Z',
      'M12 6.8v6.4',
      'M9.3 10.6 12 13.3l2.7-2.7'
    ]) {
      const p = document.createElementNS(ns, 'path');
      p.setAttribute('d', d);
      svg.appendChild(p);
    }
    return svg;
  }
  function createButton() {
    const b = document.createElement('button');
    b.id = BTN_ID;
    b.type = 'button';
    b.title = '导出当前视频全部评论为 Markdown';
    b.setAttribute('aria-label', '导出当前视频全部评论为 Markdown');
    b.appendChild(createIcon());
    const label = document.createElement('span');
    label.className = 'video-toolbar-item-text bce-label';
    b.appendChild(label);
    b.addEventListener('click', exportMarkdown);
    return b;
  }
  function syncButtonState(btn) {
    if (!btn) return;
    btn.disabled = exporting;
    const label = $('.bce-label', btn);
    if (label) {
      label.textContent = exporting ? BUSY_LABEL : (btn.dataset.bceMode === 'floating' ? FLOATING_LABEL : INLINE_LABEL);
    }
  }
  function applyButtonMode(btn, mode) {
    btn.dataset.bceMode = mode;
    if (mode === 'toolbar-right') btn.className = 'video-toolbar-right-item bce-inline';
    else if (mode === 'toolbar-left') btn.className = 'video-toolbar-left-item bce-inline bce-in-left';
    else btn.className = 'bce-floating';
    syncButtonState(btn);
  }
  function hasVueInstance(el) {
    return Boolean(el && (el.__vue__ || el.__vueParentComponent || el.__vue_app__));
  }
  function isToolbarHydrated(toolbar) {
    if (!toolbar) return false;
    const app = $('#app');
    if (toolbar.closest('[data-server-rendered="true"]') || app?.getAttribute('data-server-rendered') === 'true') {
      return false;
    }
    if (window.__INITIAL_STATE__ && !hasVueInstance(toolbar) && !hasVueInstance(app)) {
      if (!hydrationWaitStart) hydrationWaitStart = Date.now();
      if (Date.now() - hydrationWaitStart < HYDRATION_MAX_WAIT_MS) return false;
    }
    return true;
  }
  function findToolbarTarget() {
    const toolbar = $('#arc_toolbar_report') || $('.video-toolbar-container');
    if (!toolbar) return null;
    const right = $('.video-toolbar-right', toolbar);
    if (right) {
      const more = $('.video-tool-more', right);
      return { toolbar, mode: 'toolbar-right', parent: right, before: more && more.parentElement === right ? more : null };
    }
    const leftMain = $('.video-toolbar-left-main', toolbar);
    if (leftMain) return { toolbar, mode: 'toolbar-left', parent: leftMain, before: null };
    return { toolbar, mode: 'toolbar-right', parent: toolbar, before: null };
  }
  function syncMount(allowFloating = false) {
    if (typeof document === 'undefined' || !document) return false;
    ensureStyle();
    const target = findToolbarTarget();
    let btn = $('#' + BTN_ID);
    if (target) {
      if (fallbackTimer) { clearTimeout(fallbackTimer); fallbackTimer = null; }
      if (!isToolbarHydrated(target.toolbar)) {
        if (!hydrationWaitStart) hydrationWaitStart = Date.now();
        if (!hydrationTimer) {
          hydrationTimer = setTimeout(() => { hydrationTimer = null; syncMount(false); }, HYDRATION_POLL_MS);
        }
        return false;
      }
      if (hydrationTimer) { clearTimeout(hydrationTimer); hydrationTimer = null; }
      hydrationWaitStart = 0;
      if (!btn) btn = createButton();
      applyButtonMode(btn, target.mode);
      if (btn.parentElement !== target.parent || (target.before && btn.nextElementSibling !== target.before)) {
        target.parent.insertBefore(btn, target.before || null);
      }
      return true;
    }
    if (allowFloating && document.body) {
      if (!btn) btn = createButton();
      applyButtonMode(btn, 'floating');
      if (btn.parentElement !== document.body) document.body.appendChild(btn);
      return true;
    }
    return false;
  }
  function initMount() {
    ensureStyle();
    const mounted = syncMount(isMobilePage());
    if (!mounted && !findToolbarTarget()) {
      fallbackTimer = setTimeout(() => { fallbackTimer = null; syncMount(true); }, FALLBACK_DELAY);
    }
    const root = document.body || document.documentElement;
    if (root && typeof MutationObserver === 'function') {
      const observer = new MutationObserver(() => {
        if (typeof document === 'undefined' || !document) return;
        const btn = document.getElementById(BTN_ID);
        if (btn && btn.isConnected && btn.dataset.bceMode && btn.dataset.bceMode !== 'floating') return;
        clearTimeout(syncTimer);
        syncTimer = setTimeout(() => syncMount(!fallbackTimer), 150);
      });
      observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-server-rendered'] });
    }
    showDesktopHint();
  }
  initMount();
})();
