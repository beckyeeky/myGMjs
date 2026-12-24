// ==UserScript==
// @name         B站评论导出 Markdown（iOS Safari）
// @namespace    https://github.com/beckyeeky/myGMjs
// @author       beckyeeky
// @license      MIT
// @homepageURL  https://github.com/beckyeeky/myGMjs
// @supportURL   https://github.com/beckyeeky/myGMjs/issues
// @updateURL    https://raw.githubusercontent.com/beckyeeky/myGMjs/main/bilibili-comment-export-markdown-ios.user.js
// @downloadURL  https://raw.githubusercontent.com/beckyeeky/myGMjs/main/bilibili-comment-export-markdown-ios.user.js
// @version      1.4.0
// @description  导出当前 B 站视频全部评论及楼中楼为 Markdown；原生嵌入视频工具栏（移动端/无工具栏时自动回退悬浮按钮），针对 iPhone/iPad Safari 优化并优先调出系统分享/存储。
// @match        https://www.bilibili.com/video/*
// @match        https://www.bilibili.com/list/*
// @match        https://m.bilibili.com/video/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(() => {
  'use strict';
  const DELAY = 180;
  const MAX_RETRIES = 5;
  const BASE_BACKOFF_MS = 1200;
  const MAX_BACKOFF_MS = 30000;
  const JITTER_MAX_MS = 500;
  const RETRYABLE_BILI_CODES = new Set([-412, -509, -799]);
  const STYLE_ID = 'bce-style';
  const BTN_ID = 'bce-button';
  const PROGRESS_ID = 'bce-progress-bar';
  const RECOVERY_ID = 'bce-recovery-backdrop';
  const INLINE_LABEL = '导出评论';
  const FLOATING_LABEL = '导出 Markdown';
  const STOP_LABEL = '停止导出';
  const READY_LABEL = '点击分享';
  const READY_PARTIAL_LABEL = '分享部分评论';
  const FALLBACK_DELAY = 1500;
  const HYDRATION_POLL_MS = 250;
  const HYDRATION_MAX_WAIT_MS = 8000;
  let buttonState = 'idle'; // 'idle' | 'fetching' | 'ready'
  let cachedExport = null;
  let sharing = false;
  let activeQueue = null;
  let activeSession = null;
  let fallbackTimer = null;
  let syncTimer = null;
  let hydrationTimer = null;
  let hydrationWaitStart = 0;
  const $ = (s, root = document) => root.querySelector(s);

  function createAbortError(message = '导出已取消') {
    const err = new Error(message);
    err.name = 'AbortError';
    return err;
  }
  function isAbortError(err) {
    return Boolean(err && err.name === 'AbortError');
  }
  function sleep(ms, signal) {
    if (signal?.aborted) return Promise.reject(createAbortError());
    return new Promise((resolve, reject) => {
      const onAbort = () => {
        clearTimeout(timer);
        reject(createAbortError());
      };
      const timer = setTimeout(() => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      }, ms);
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }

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
  function bvid() {
    const fromPath = location.pathname.match(/\/video\/(BV[\w]+)/i)?.[1];
    if (fromPath) return fromPath;
    const fromQuery = new URLSearchParams(location.search).get('bvid');
    if (fromQuery && /^BV[\w]+$/i.test(fromQuery)) return fromQuery;
    const state = window.__INITIAL_STATE__ || {};
    const fromState = state.bvid || state.videoData?.bvid || state.video?.viewInfo?.bvid || state.video?.bvid;
    if (fromState && /^BV[\w]+$/i.test(fromState)) return fromState;
    const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '';
    const fromCanonical = canonical.match(/\/video\/(BV[\w]+)/i)?.[1];
    return fromCanonical || undefined;
  }
  function getCurrentVideoKey() {
    const bv = bvid();
    if (bv) return bv;
    const state = window.__INITIAL_STATE__ || {};
    const aid = state.aid || state.videoData?.aid || state.videoData?.stat?.aid || state.video?.viewInfo?.aid || state.video?.avid;
    if (aid) return `av${aid}`;
    return `${location.pathname}${location.search}`;
  }
  function clearCachedExport() {
    cachedExport = null;
  }
  function setButtonState(nextState) {
    buttonState = nextState;
    syncButtonState($('#' + BTN_ID));
  }
  function cacheExportResult(session, { partial = false, reason = '' } = {}) {
    const { total } = countSessionComments(session);
    const filename = buildFilename(partial);
    const markdown = buildMarkdown(session, { partial, reason });
    cachedExport = {
      filename,
      markdown,
      count: total,
      videoId: session.videoKey || getCurrentVideoKey(),
      partial: Boolean(partial),
      reason: reason || '',
    };
    return cachedExport;
  }
  function syncVideoContext() {
    if (!cachedExport) return;
    const currentKey = getCurrentVideoKey();
    if (cachedExport.videoId && currentKey && cachedExport.videoId !== currentKey) {
      clearCachedExport();
      if (buttonState === 'ready') {
        closeRecoverySheet();
        activeSession = null;
        setButtonState('idle');
      }
    }
  }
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

  function parseRetryAfterMs(headers) {
    if (!headers || typeof headers.get !== 'function') return null;
    const raw = headers.get('Retry-After');
    if (!raw) return null;
    const trimmed = String(raw).trim();
    if (/^\d+(\.\d+)?$/.test(trimmed)) {
      return Math.max(0, Math.round(Number(trimmed) * 1000));
    }
    const ts = Date.parse(trimmed);
    if (!Number.isNaN(ts)) {
      return Math.max(0, ts - Date.now());
    }
    return null;
  }

  function createRequestError(message, { retryable = false, retryAfterMs = null, shortReason = '' } = {}) {
    const err = new Error(message);
    err.retryable = retryable;
    err.retryAfterMs = retryAfterMs;
    err.shortReason = shortReason || message;
    return err;
  }

  function createRequestQueue({ maxRetries = MAX_RETRIES, onStatus = null } = {}) {
    let tail = Promise.resolve();
    let stopped = false;
    const controller = new AbortController();

    function computeBackoffMs(attempt, retryAfterMs) {
      if (typeof retryAfterMs === 'number' && Number.isFinite(retryAfterMs) && retryAfterMs >= 0) {
        return retryAfterMs;
      }
      const exp = Math.min(BASE_BACKOFF_MS * (2 ** (attempt - 1)), MAX_BACKOFF_MS);
      const jitter = Math.floor(Math.random() * JITTER_MAX_MS);
      return exp + jitter;
    }

    async function runWithRetry(taskFn, { signal, context = '' } = {}) {
      const activeSignal = signal || controller.signal;
      let attempt = 0;
      for (;;) {
        if (stopped || activeSignal?.aborted) throw createAbortError();
        try {
          const result = await taskFn(activeSignal);
          if (stopped || activeSignal?.aborted) throw createAbortError();
          return result;
        } catch (err) {
          if (stopped || activeSignal?.aborted || isAbortError(err)) {
            throw createAbortError();
          }
          const isNetworkErr = !Object.prototype.hasOwnProperty.call(err || {}, 'retryable');
          const retryable = isNetworkErr || Boolean(err.retryable);
          const shortReason = err?.shortReason || (isNetworkErr ? '网络请求异常' : (err?.message || String(err)));

          if (!retryable || attempt >= maxRetries) {
            if (retryable && attempt >= maxRetries) {
              const exhausted = new Error(`${context ? `${context}` : ''}${shortReason}，重试 ${maxRetries} 次后暂停`);
              exhausted.retryExhausted = true;
              exhausted.shortReason = shortReason;
              throw exhausted;
            }
            const fatal = new Error(context ? `${context}${shortReason}` : shortReason);
            fatal.shortReason = shortReason;
            throw fatal;
          }

          attempt += 1;
          const waitMs = computeBackoffMs(attempt, err?.retryAfterMs ?? null);
          let remainingSec = Math.max(1, Math.ceil(waitMs / 1000));
          const emitRetry = () => {
            onStatus?.({
              state: 'retrying',
              attempt,
              maxRetries,
              waitMs,
              remainingSec,
              reason: shortReason,
              context,
            });
          };
          emitRetry();
          const countdownTimer = setInterval(() => {
            if (remainingSec > 1) {
              remainingSec -= 1;
              emitRetry();
            }
          }, 1000);
          try {
            await sleep(waitMs, activeSignal);
          } finally {
            clearInterval(countdownTimer);
          }
          onStatus?.({ state: 'running', context });
        }
      }
    }

    return {
      signal: controller.signal,
      stop() {
        if (stopped) return;
        stopped = true;
        controller.abort();
      },
      enqueue(taskFn, opts = {}) {
        const run = () => runWithRetry(taskFn, opts);
        const p = tail.then(run, run);
        tail = p.catch(() => {});
        return p;
      },
    };
  }

  async function fetchBiliJson(url, signal) {
    if (signal?.aborted) throw createAbortError();
    const r = await fetch(url, { credentials: 'include', signal });
    if (signal?.aborted) throw createAbortError();
    if (!r.ok) {
      const retryAfterMs = parseRetryAfterMs(r.headers);
      if (r.status === 429) {
        throw createRequestError(`触发限流 (HTTP 429)`, {
          retryable: true,
          retryAfterMs,
          shortReason: '触发限流 (HTTP 429)',
        });
      }
      if (r.status >= 500 && r.status < 600) {
        throw createRequestError(`服务器错误 (HTTP ${r.status})`, {
          retryable: true,
          retryAfterMs,
          shortReason: `服务器错误 (HTTP ${r.status})`,
        });
      }
      throw createRequestError(`网络请求失败 (HTTP ${r.status})`, {
        retryable: false,
        shortReason: `网络请求失败 (HTTP ${r.status})`,
      });
    }
    const j = await r.json();
    if (signal?.aborted) throw createAbortError();
    if (j.code !== 0) {
      if (RETRYABLE_BILI_CODES.has(j.code)) {
        throw createRequestError(`触发限流 (B站错误 ${j.code})`, {
          retryable: true,
          shortReason: `触发限流 (B站错误 ${j.code})`,
        });
      }
      throw createRequestError(j.message || `B站 API 错误 ${j.code}`, {
        retryable: false,
        shortReason: j.message || `B站 API 错误 ${j.code}`,
      });
    }
    return j.data || {};
  }

  async function api(url, { queue = activeQueue, signal, context = '' } = {}) {
    if (queue) {
      return queue.enqueue(s => fetchBiliJson(url, s), { signal: signal || queue.signal, context });
    }
    return fetchBiliJson(url, signal);
  }

  async function meta(queue, signal) {
    const state = window.__INITIAL_STATE__ || {};
    const bv = bvid();
    const stateBv = state.bvid || state.videoData?.bvid || state.video?.viewInfo?.bvid || state.video?.bvid;
    const aid = state.aid || state.videoData?.aid || state.videoData?.stat?.aid || state.video?.viewInfo?.aid || state.video?.avid;
    if (aid && (!bv || !stateBv || stateBv === bv)) return Number(aid);
    if (!bv) throw new Error('未识别到视频 BV 号');
    return Number((await api(`https://api.bilibili.com/x/web-interface/view?bvid=${encodeURIComponent(bv)}`, {
      queue,
      signal,
      context: '获取视频信息失败：',
    })).aid);
  }
  function countSessionComments(session) {
    const mainCount = session ? session.mains.length : 0;
    let subCount = 0;
    if (session) {
      for (const list of session.subMap.values()) subCount += list.length;
    }
    return { mainCount, subCount, total: mainCount + subCount };
  }

  async function mainReplies(session, queue, signal) {
    for (;;) {
      if (signal?.aborted) throw createAbortError();
      const counts = countSessionComments(session);
      session.lastContext = `主评论第 ${session.mainPn} 页`;
      updateProgressBar({
        title: `正在读取主评论：${counts.mainCount} 条…`,
        sub: `第 ${session.mainPn} 页`,
        isRetry: false,
      });
      const u = new URL('https://api.bilibili.com/x/v2/reply/main');
      Object.entries({ type: 1, oid: session.oid, mode: 2, next: session.mainNext, ps: 20 })
        .forEach(([k, v]) => u.searchParams.set(k, v));
      const d = await api(u, { queue, signal, context: session.lastContext });
      const a = d.replies || [];
      for (const item of a) {
        if (item?.rpid) {
          if (session.mainSeen.has(item.rpid)) continue;
          session.mainSeen.add(item.rpid);
        }
        session.mains.push(item);
      }
      updateProgressBar({
        title: `正在读取主评论：${session.mains.length} 条…`,
        sub: `已完成第 ${session.mainPn} 页`,
        isRetry: false,
      });
      const cursor = d.cursor || {};
      if (cursor.is_end || !a.length || cursor.next == null || cursor.next === session.mainNext) break;
      session.mainNext = cursor.next;
      session.mainPn += 1;
      await sleep(DELAY, signal);
    }
    return session.mains;
  }

  async function subReplies(session, root, expected, queue, signal) {
    for (;;) {
      if (signal?.aborted) throw createAbortError();
      const u = new URL('https://api.bilibili.com/x/v2/reply/reply');
      Object.entries({ type: 1, oid: session.oid, root: root.rpid, pn: session.subPn, ps: 20 })
        .forEach(([k, v]) => u.searchParams.set(k, v));
      const a = (await api(u, { queue, signal, context: session.lastContext })).replies || [];
      for (const x of a) {
        if (x?.rpid && !session.subSeen.has(x.rpid)) {
          session.subSeen.add(x.rpid);
          session.subOut.push(x);
        }
      }
      if (session.subOut.length) {
        session.subMap.set(root.rpid, session.subOut.slice());
      }
      if (!a.length || a.length < 20 || session.subOut.length >= expected) break;
      session.subPn += 1;
      await sleep(DELAY, signal);
    }
    return session.subOut.slice();
  }

  function line(r, prefix = '') {
    const user = esc(r.member?.uname || r.member?.name || '匿名用户');
    const text = esc(r.content?.message || '');
    const info = [date(r.ctime), r.like ? `👍 ${r.like}` : ''].filter(Boolean).join(' · ');
    const target = clean(r.reply_control?.location || '');
    return `${prefix}**${user}**${target ? ` → ${esc(target)}` : ''}${info ? `  \n${prefix}> ${info}` : ''}  \n${prefix}${text}`;
  }

  function buildFilename(partial = false) {
    const ts = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '');
    return `${title()}_评论${partial ? '_部分导出' : ''}_${ts}.md`;
  }

  function buildMarkdown(session, { partial = false, reason = '' } = {}) {
    const { mainCount, subCount, total } = countSessionComments(session);
    const rows = [
      `# ${esc(title())}：评论导出`,
      '',
      `- 视频：${location.href}`,
      `- 导出时间：${new Date().toLocaleString('zh-CN', { hour12: false })}`,
    ];
    if (partial) {
      rows.push(`- 导出状态：部分导出（${reason || '导出已中断'}）`);
      rows.push(`- 评论总数：${total} 条（主评论 ${mainCount} 条 + 楼中楼 ${subCount} 条）`);
      rows.push(`- 主评论：${mainCount} 条`);
      rows.push(`- 楼中楼：已获取 ${subCount} 条（因导出中断，部分楼中楼可能未完整获取）`);
    } else {
      rows.push(`- 评论总数：${total} 条（主评论 + 楼中楼）`);
      rows.push(`- 主评论：${mainCount} 条`);
      rows.push('- 已包含全部可获取的楼中楼回复');
    }
    rows.push('');

    for (let i = 0; i < session.mains.length; i++) {
      const root = session.mains[i];
      rows.push(`## ${i + 1}F`, '', line(root), '');
      const children = session.subMap.get(root.rpid) || [];
      children.forEach((r, n) => rows.push(`### ${i + 1}-${n + 1}F`, '', line(r), ''));
    }
    return rows.join('\n');
  }

  function ensureProgressBar() {
    let bar = $('#' + PROGRESS_ID);
    if (bar) return bar;
    bar = document.createElement('aside');
    bar.id = PROGRESS_ID;
    bar.setAttribute('role', 'status');
    bar.setAttribute('aria-live', 'polite');

    const info = document.createElement('div');
    info.className = 'bce-progress-info';
    const titleEl = document.createElement('div');
    titleEl.className = 'bce-progress-title';
    const subEl = document.createElement('div');
    subEl.className = 'bce-progress-sub';
    info.append(titleEl, subEl);

    const cancelBtn = document.createElement('button');
    cancelBtn.id = 'bce-cancel-btn';
    cancelBtn.type = 'button';
    cancelBtn.textContent = '取消';
    cancelBtn.setAttribute('aria-label', '取消导出');
    cancelBtn.addEventListener('click', () => {
      if (activeSession) {
        activeSession.lastKind = 'cancel';
        activeSession.lastReason = '用户手动取消导出';
      }
      activeQueue?.stop();
    });

    bar.append(info, cancelBtn);
    (document.body || document.documentElement).append(bar);
    return bar;
  }

  function updateProgressBar({ title: titleText, sub = '', isRetry = false }) {
    const bar = ensureProgressBar();
    const titleEl = $('.bce-progress-title', bar);
    const subEl = $('.bce-progress-sub', bar);
    if (titleEl && titleText !== undefined) titleEl.textContent = titleText;
    if (subEl) {
      subEl.textContent = sub;
      subEl.classList.toggle('is-retry', Boolean(isRetry));
      subEl.style.display = sub ? '' : 'none';
    }
  }

  function hideProgressBar() {
    $('#' + PROGRESS_ID)?.remove();
  }

  function createWarningIcon() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '24');
    svg.setAttribute('height', '24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'bce-sheet-warn-icon');
    for (const d of [
      'M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z',
      'M12 9v4',
      'M12 17h.01',
    ]) {
      const p = document.createElementNS(ns, 'path');
      p.setAttribute('d', d);
      svg.appendChild(p);
    }
    return svg;
  }

  function closeRecoverySheet() {
    $('#' + RECOVERY_ID)?.remove();
  }

  function discardActiveSession() {
    closeRecoverySheet();
    hideProgressBar();
    clearCachedExport();
    activeQueue = null;
    activeSession = null;
    setButtonState('idle');
  }

  function openRecoverySheet(session) {
    closeRecoverySheet();
    hideProgressBar();

    const { mainCount, subCount, total } = countSessionComments(session);
    const backdrop = document.createElement('div');
    backdrop.id = RECOVERY_ID;

    const sheet = document.createElement('section');
    sheet.id = 'bce-recovery-sheet';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-label', '导出中断恢复面板');

    const handle = document.createElement('div');
    handle.className = 'bce-sheet-handle';
    handle.setAttribute('aria-hidden', 'true');

    const header = document.createElement('div');
    header.className = 'bce-sheet-header';
    const titleWrap = document.createElement('div');
    titleWrap.className = 'bce-sheet-title-wrap';
    const heading = document.createElement('h2');
    heading.className = 'bce-sheet-title';
    heading.textContent = '导出已中断';
    titleWrap.append(createWarningIcon(), heading);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'bce-sheet-close';
    closeBtn.setAttribute('aria-label', '关闭');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', discardActiveSession);
    header.append(titleWrap, closeBtn);

    const summary = document.createElement('div');
    summary.className = 'bce-sheet-summary';
    const countsEl = document.createElement('p');
    countsEl.className = 'bce-sheet-counts';
    countsEl.textContent = `已获取 ${mainCount} 条主评论 · ${subCount} 条楼中楼`;
    const reasonEl = document.createElement('p');
    reasonEl.className = 'bce-sheet-reason';
    reasonEl.textContent = session.lastReason || '导出已暂停';
    summary.append(countsEl, reasonEl);

    const actions = document.createElement('div');
    actions.className = 'bce-sheet-actions';

    const exportBtn = document.createElement('button');
    exportBtn.type = 'button';
    exportBtn.className = 'bce-sheet-btn bce-sheet-btn-primary';
    exportBtn.dataset.bceAction = 'export-partial';
    exportBtn.textContent = '导出已获取评论 (Markdown)';
    exportBtn.addEventListener('click', () => {
      const payload = cachedExport || cacheExportResult(session, { partial: true, reason: session.lastReason });
      const savePromise = shareCachedPayload(payload, { closeSheetImmediately: true });
      if (!savePromise) return;
    });

    const retryBtn = document.createElement('button');
    retryBtn.type = 'button';
    retryBtn.className = 'bce-sheet-btn bce-sheet-btn-secondary';
    retryBtn.dataset.bceAction = 'retry-page';
    retryBtn.textContent = '重试当前页';
    retryBtn.addEventListener('click', () => {
      closeRecoverySheet();
      clearCachedExport();
      setButtonState('fetching');
      runExportSession(session);
    });

    const discardBtn = document.createElement('button');
    discardBtn.type = 'button';
    discardBtn.className = 'bce-sheet-btn bce-sheet-btn-discard';
    discardBtn.dataset.bceAction = 'discard';
    discardBtn.textContent = '放弃本次导出';
    discardBtn.addEventListener('click', discardActiveSession);

    actions.append(exportBtn, retryBtn, discardBtn);
    sheet.append(handle, header, summary, actions);
    backdrop.append(sheet);

    backdrop.addEventListener('click', e => {
      if (e.target === backdrop) discardActiveSession();
    });

    (document.body || document.documentElement).append(backdrop);
  }

  function createExportSession() {
    return {
      oid: null,
      videoKey: getCurrentVideoKey(),
      phase: 'meta',
      mains: [],
      mainSeen: new Set(),
      mainPn: 1,
      mainNext: 0,
      subIndex: 0,
      subPn: 1,
      subOut: [],
      subSeen: new Set(),
      subMap: new Map(),
      lastContext: '',
      lastReason: '',
      lastKind: '',
    };
  }

  async function runExportSession(session) {
    const queue = createRequestQueue({
      maxRetries: MAX_RETRIES,
      onStatus(info) {
        if (!info) return;
        const counts = countSessionComments(session);
        if (info.state === 'retrying') {
          updateProgressBar({
            title: `已获取 ${counts.mainCount} 条主评论 · ${counts.subCount} 条楼中楼`,
            sub: `${info.reason}，${info.remainingSec} 秒后重试 (${info.attempt}/${info.maxRetries})…`,
            isRetry: true,
          });
        } else if (info.state === 'running') {
          updateProgressBar({
            title: session.phase === 'sub'
              ? `正在读取楼中楼：${Math.min(session.subIndex + 1, session.mains.length)}/${session.mains.length} · 共 ${counts.total} 条`
              : `正在读取主评论：${counts.mainCount} 条…`,
            sub: info.context || '',
            isRetry: false,
          });
        }
      },
    });
    activeQueue = queue;
    const signal = queue.signal;

    try {
      if (session.phase === 'meta') {
        updateProgressBar({ title: '正在读取视频信息…', sub: '', isRetry: false });
        session.oid = await meta(queue, signal);
        session.phase = 'main';
      }

      if (session.phase === 'main') {
        await mainReplies(session, queue, signal);
        session.phase = 'sub';
      }

      if (session.phase === 'sub') {
        while (session.subIndex < session.mains.length) {
          if (signal.aborted) throw createAbortError();
          const i = session.subIndex;
          const root = session.mains[i];
          const counts = countSessionComments(session);
          session.lastContext = `第 ${i + 1} 条楼中楼`;
          updateProgressBar({
            title: `正在读取楼中楼：${i + 1}/${session.mains.length} · 共 ${counts.total} 条`,
            sub: session.subPn > 1 ? `第 ${session.subPn} 页` : '',
            isRetry: false,
          });

          const inline = root.replies || [];
          let fetchedRemote = false;
          if (root.rcount > inline.length) {
            const children = await subReplies(session, root, Number(root.rcount), queue, signal);
            const uniq = [...new Map(children.filter(x => x?.rpid).map(x => [x.rpid, x])).values()];
            session.subMap.set(root.rpid, uniq);
            fetchedRemote = true;
          } else {
            const uniq = [...new Map(inline.filter(x => x?.rpid).map(x => [x.rpid, x])).values()];
            session.subMap.set(root.rpid, uniq);
          }

          session.subIndex += 1;
          session.subPn = 1;
          session.subOut = [];
          session.subSeen = new Set();

          const hasMoreRemoteSub = fetchedRemote && session.mains.slice(session.subIndex)
            .some(r => r.rcount > (r.replies || []).length);
          if (hasMoreRemoteSub) {
            await sleep(DELAY, signal);
          }
        }
        session.phase = 'done';
      }

      const payload = cacheExportResult(session, { partial: false });
      hideProgressBar();
      const status = await save(payload.filename, payload.markdown);
      activeQueue = null;
      activeSession = null;
      if (status === 'shared' || status === 'downloaded') {
        clearCachedExport();
        setButtonState('idle');
        toast(`导出完成：${payload.count} 条评论`);
      } else if (status === 'activation_expired') {
        setButtonState('ready');
        toast(`已获取 ${payload.count} 条评论，请再次点击按钮分享`);
      } else if (status === 'cancelled') {
        setButtonState('ready');
        toast('已取消分享，可点击按钮重新分享');
      }
    } catch (e) {
      hideProgressBar();
      activeQueue = null;
      const aborted = isAbortError(e);
      if (aborted) {
        session.lastKind = 'cancel';
        session.lastReason = '用户手动取消导出';
      } else {
        console.error(e);
        session.lastKind = 'error';
        session.lastReason = e?.message || String(e);
      }

      if (session.mains.length > 0) {
        const payload = cacheExportResult(session, { partial: true, reason: session.lastReason });
        setButtonState('ready');
        if (aborted) {
          toast(`已停止导出，已保留 ${payload.count} 条评论，可点击按钮分享`);
        } else {
          toast(`导出中断：${session.lastReason}（已保留 ${payload.count} 条评论，可点击按钮分享）`, true);
        }
        openRecoverySheet(session);
      } else {
        clearCachedExport();
        activeSession = null;
        setButtonState('idle');
        if (aborted) toast('已取消导出');
        else toast(`导出失败：${session.lastReason}`, true);
      }
    }
  }

  function shareCachedPayload(payload, { closeSheetImmediately = false } = {}) {
    if (!payload || sharing) return null;
    sharing = true;
    const savePromise = save(payload.filename, payload.markdown);
    if (closeSheetImmediately) closeRecoverySheet();
    savePromise
      .then((status) => {
        if (status === 'shared' || status === 'downloaded') {
          closeRecoverySheet();
          clearCachedExport();
          activeSession = null;
          setButtonState('idle');
          toast(payload.partial ? `已导出部分评论：${payload.count} 条` : `导出完成：${payload.count} 条评论`);
        } else if (status === 'cancelled') {
          setButtonState('ready');
          toast('已取消分享，可点击按钮重新分享');
        } else if (status === 'activation_expired') {
          setButtonState('ready');
          toast('请再次点击按钮以调出系统分享');
        }
      })
      .catch((e) => {
        console.error(e);
        toast(`导出失败：${e?.message || e}`, true);
      })
      .finally(() => {
        sharing = false;
      });
    return savePromise;
  }

  function handleButtonClick() {
    syncVideoContext();
    if (buttonState === 'fetching') {
      if (activeSession) {
        activeSession.lastKind = 'cancel';
        activeSession.lastReason = '用户手动取消导出';
      }
      activeQueue?.stop();
      return;
    }
    if (buttonState === 'ready') {
      if (cachedExport) {
        shareCachedPayload(cachedExport, { closeSheetImmediately: true });
        return;
      }
      setButtonState('idle');
    }
    exportMarkdown();
  }

  async function exportMarkdown() {
    if (buttonState !== 'idle') return;
    clearCachedExport();
    setButtonState('fetching');
    activeSession = createExportSession();
    await runExportSession(activeSession);
  }

  function triggerDownload(file, name) {
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
    return 'downloaded';
  }

  function save(name, text) {
    const file = new File([text], name, { type: 'text/markdown;charset=utf-8' });
    if (navigator.share && navigator.canShare?.({ files: [file] })) {
      try {
        return Promise.resolve(navigator.share({ title: name, files: [file] })).then(
          () => 'shared',
          (e) => {
            if (e?.name === 'AbortError') return 'cancelled';
            if (e?.name === 'NotAllowedError') return 'activation_expired';
            return triggerDownload(file, name);
          },
        );
      } catch (e) {
        if (e?.name === 'AbortError') return Promise.resolve('cancelled');
        if (e?.name === 'NotAllowedError') return Promise.resolve('activation_expired');
        return Promise.resolve(triggerDownload(file, name));
      }
    }
    return Promise.resolve(triggerDownload(file, name));
  }
  function ensureStyle() {
    if ($('#' + STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
#${BTN_ID}.bce-inline{appearance:none;-webkit-appearance:none;display:inline-flex;align-items:center;justify-content:center;gap:4px;border:0;background:transparent;padding:4px 6px;margin:0 8px 0 4px;border-radius:6px;color:var(--text2,#61666d);font:400 13px/1.2 -apple-system,BlinkMacSystemFont,"PingFang SC","Helvetica Neue",Arial,sans-serif;cursor:pointer;white-space:nowrap;flex-shrink:0;transition:color .2s,opacity .2s}
#${BTN_ID}.bce-inline:hover:not(:disabled){color:var(--brand_blue,#00aeec)}
#${BTN_ID}.bce-inline:focus-visible{outline:2px solid var(--brand_blue,#00aeec);outline-offset:2px}
#${BTN_ID}.bce-inline[data-bce-state="fetching"]{color:#d94b4b}
#${BTN_ID}.bce-inline[data-bce-state="ready"]{color:#00a870;font-weight:600}
#${BTN_ID}.bce-inline .bce-icon{width:24px;height:24px;flex-shrink:0;display:block}
#${BTN_ID}.bce-inline.bce-in-left{margin:0 0 0 12px;font-size:14px}
#${BTN_ID}.bce-inline.bce-in-left .bce-icon{width:28px;height:28px}
#${BTN_ID}.bce-floating{position:fixed;right:max(16px,env(safe-area-inset-right));bottom:max(24px,env(safe-area-inset-bottom));z-index:2147483646;display:inline-flex;align-items:center;gap:6px;border:0;border-radius:24px;background:#00aeec;color:#fff;padding:13px 17px;font:600 15px -apple-system,BlinkMacSystemFont,sans-serif;box-shadow:0 5px 18px #0004;cursor:pointer}
#${BTN_ID}.bce-floating[data-bce-state="fetching"]{background:#d94b4b}
#${BTN_ID}.bce-floating[data-bce-state="ready"]{background:#00a870}
#${BTN_ID}.bce-floating .bce-icon{width:18px;height:18px;flex-shrink:0;display:block}
#bce-toast{position:fixed;z-index:2147483647;left:50%;bottom:max(236px,calc(env(safe-area-inset-bottom) + 224px));transform:translate(-50%,20px);width:min(330px,calc(100vw - 32px));padding:11px 14px;border-radius:11px;color:white;font:14px -apple-system,BlinkMacSystemFont,sans-serif;text-align:center;opacity:0;pointer-events:none;transition:.2s}
#bce-toast.show{opacity:1;transform:translate(-50%,0)}
#bce-desktop-hint{position:fixed;z-index:2147483646;left:16px;right:16px;bottom:max(88px,calc(env(safe-area-inset-bottom) + 76px));padding:14px 48px 12px 14px;border-radius:13px;background:#fff8e6;color:#5a4300;font:14px/1.45 -apple-system,BlinkMacSystemFont,sans-serif;box-shadow:0 5px 20px #0003}
#bce-desktop-hint strong{font-size:15px}
#bce-desktop-hint p{margin:5px 0 0}
.bce-close{position:absolute;right:2px;top:2px;min-width:44px;min-height:44px;width:44px;height:44px;padding:0;display:inline-flex;align-items:center;justify-content:center;border:0;background:transparent;color:#765;font-size:24px;line-height:1;cursor:pointer;-webkit-tap-highlight-color:transparent}
#${PROGRESS_ID}{position:fixed;z-index:2147483647;left:12px;right:12px;bottom:max(14px,env(safe-area-inset-bottom));max-width:420px;margin:0 auto;padding:12px 14px 12px 16px;border-radius:18px;background:#ffffff;color:#191c1e;box-shadow:0 8px 28px rgba(24,25,28,.16),0 1px 3px rgba(24,25,28,.08);display:flex;align-items:center;justify-content:space-between;gap:12px;box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","SF Pro Text","Helvetica Neue",Arial,sans-serif}
#${PROGRESS_ID} .bce-progress-info{min-width:0;flex:1;display:flex;flex-direction:column;gap:2px}
#${PROGRESS_ID} .bce-progress-title{font-size:14px;line-height:19px;font-weight:600;color:#191c1e;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#${PROGRESS_ID} .bce-progress-sub{font-size:12px;line-height:17px;color:#6e7881;font-variant-numeric:tabular-nums}
#${PROGRESS_ID} .bce-progress-sub.is-retry{color:#ae3115;font-weight:500}
#bce-cancel-btn{flex-shrink:0;min-height:36px;padding:0 14px;border:0;border-radius:9999px;background:#edeef0;color:#191c1e;font:600 13px/1 -apple-system,BlinkMacSystemFont,"PingFang SC","SF Pro Text",sans-serif;cursor:pointer;-webkit-tap-highlight-color:transparent}
#bce-cancel-btn:active{transform:scale(.97)}
#${RECOVERY_ID}{position:fixed;inset:0;z-index:2147483647;background:rgba(25,28,30,.45);display:flex;align-items:flex-end;justify-content:center;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","SF Pro Text","Helvetica Neue",Arial,sans-serif}
#bce-recovery-sheet{width:100%;max-width:480px;background:#ffffff;border-radius:24px 24px 0 0;padding:12px 20px calc(24px + env(safe-area-inset-bottom));box-shadow:0 -8px 32px rgba(24,25,28,.12);box-sizing:border-box;color:#191c1e}
.bce-sheet-handle{width:36px;height:4px;border-radius:9999px;background:rgba(110,120,129,.35);margin:0 auto 16px}
.bce-sheet-header{display:flex;align-items:center;justify-content:space-between;margin-bottom:16px}
.bce-sheet-title-wrap{display:flex;align-items:center;gap:10px}
.bce-sheet-warn-icon{width:24px;height:24px;color:#ae3115;flex-shrink:0;display:block}
.bce-sheet-title{margin:0;font-size:17px;line-height:22px;font-weight:700;color:#191c1e}
.bce-sheet-close{width:32px;height:32px;border:0;border-radius:9999px;background:transparent;color:#6e7881;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;font-size:22px;line-height:1;padding:0;-webkit-tap-highlight-color:transparent}
.bce-sheet-close:active{background:#f3f4f6}
.bce-sheet-summary{background:#f3f4f6;border-radius:16px;padding:16px;margin-bottom:20px;display:flex;flex-direction:column;gap:6px}
.bce-sheet-counts{margin:0;font-size:15px;line-height:20px;font-weight:600;color:#191c1e;font-variant-numeric:tabular-nums}
.bce-sheet-reason{margin:0;font-size:13px;line-height:18px;color:#6e7881}
.bce-sheet-actions{display:flex;flex-direction:column;gap:12px}
.bce-sheet-btn{width:100%;min-height:44px;padding:12px 20px;border:0;border-radius:9999px;font-family:inherit;font-size:15px;line-height:20px;display:flex;align-items:center;justify-content:center;cursor:pointer;box-sizing:border-box;-webkit-tap-highlight-color:transparent}
.bce-sheet-btn:active{transform:scale(.98)}
.bce-sheet-btn-primary{background:#00aeec;color:#ffffff;font-weight:600}
.bce-sheet-btn-secondary{background:#edeef0;color:#191c1e;font-weight:500}
.bce-sheet-btn-discard{background:transparent;color:#6e7881;font-size:13px;line-height:18px;font-weight:500;padding:10px 16px}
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
    b.addEventListener('click', handleButtonClick);
    return b;
  }
  function syncButtonState(btn) {
    if (!btn) return;
    btn.disabled = false;
    btn.dataset.bceState = buttonState;
    btn.setAttribute('aria-busy', buttonState === 'fetching' ? 'true' : 'false');
    if (buttonState === 'fetching') {
      btn.title = '点击停止导出并保留已获取评论';
      btn.setAttribute('aria-label', '点击停止导出并保留已获取评论');
    } else if (buttonState === 'ready') {
      const readyDesc = cachedExport?.partial ? '点击分享已获取的部分评论 Markdown' : '点击分享已准备好的评论 Markdown';
      btn.title = readyDesc;
      btn.setAttribute('aria-label', readyDesc);
    } else {
      btn.title = '导出当前视频全部评论为 Markdown';
      btn.setAttribute('aria-label', '导出当前视频全部评论为 Markdown');
    }
    const label = $('.bce-label', btn);
    if (label) {
      if (buttonState === 'fetching') {
        label.textContent = STOP_LABEL;
      } else if (buttonState === 'ready') {
        label.textContent = cachedExport?.partial ? READY_PARTIAL_LABEL : READY_LABEL;
      } else {
        label.textContent = btn.dataset.bceMode === 'floating' ? FLOATING_LABEL : INLINE_LABEL;
      }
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
    syncVideoContext();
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
        syncVideoContext();
        const btn = document.getElementById(BTN_ID);
        if (btn && btn.isConnected && btn.dataset.bceMode && btn.dataset.bceMode !== 'floating') return;
        clearTimeout(syncTimer);
        syncTimer = setTimeout(() => syncMount(!fallbackTimer), 150);
      });
      observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-server-rendered'] });
    }
    window.addEventListener('popstate', syncVideoContext);
    window.addEventListener('hashchange', syncVideoContext);
    showDesktopHint();
  }
  initMount();
})();
