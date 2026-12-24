// ==UserScript==
// @name         X 图片瀑布流画廊（稳定布局 + 自动加载）
// @namespace    https://github.com/beckyeeky/myGMjs
// @author       beckyeeky
// @license      MIT
// @version      0.11.0
// @description  面向 Tampermonkey 的 X 图片瀑布流；同推文多图同行仿原生拼接，恢复按需 GraphQL Like，支持一键推送至 Telegram Bot，不拦截 X 启动请求。
// @homepageURL  https://github.com/beckyeeky/myGMjs
// @supportURL   https://github.com/beckyeeky/myGMjs/issues
// @downloadURL  https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Image%20Waterfall.user.js
// @updateURL    https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Image%20Waterfall.user.js
// @require      https://raw.githubusercontent.com/beckyeeky/myGMjs/main/dist/x-like-adapter.js
// @match        https://x.com/*
// @match        https://twitter.com/*
// @match        https://pro.x.com/*
// @match        https://pro.twitter.com/*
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
  const groups = new Map();
  const sentTweetIds = new Set();
  const likedTweetIds = new Set();
  const collectedImages = new WeakSet();
  const collectedImageSrc = new WeakMap();
  let rows = [];
  let opened = false, auto = false, autoTimer = null, mutationTimer = null, resizeTimer = null, autoBusy = false;
  let previousCount = 0, idleRounds = 0, photoSeq = 0, lastGridWidth = 0, tgReqSeq = 0, toastTimer = null;

  const ICON_TG_PLANE = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" aria-hidden="true"><path d="M20.665 3.717L2.935 10.554c-1.21.486-1.203 1.161-.222 1.462l4.552 1.42 10.532-6.645c.498-.303.953-.14.579.192l-8.533 7.701-.314 4.692c.46 0 .663-.211.921-.46l2.211-2.15 4.599 3.397c.848.467 1.457.227 1.668-.785l3.019-14.228c.309-1.239-.473-1.8-1.282-1.434z" fill="currentColor"/></svg>';
  const ICON_TG_LOADING = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true"><path d="M12 2.5a9.5 9.5 0 1 0 9.5 9.5h-2.4A7.1 7.1 0 1 1 12 4.9V2.5z" fill="currentColor"/></svg>';
  const ICON_TG_DONE = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true"><path d="M9.55 18.2l-5.1-4.7 1.5-1.6 3.55 3.25 8.15-9.55 1.65 1.4-9.75 11.2z" fill="currentColor"/></svg>';
  const ICON_PREV = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" aria-hidden="true"><path d="M7.414 13l5.043 5.04-1.414 1.42L3.586 12l7.457-7.46 1.414 1.42L7.414 11H21v2H7.414z" fill="currentColor"/></svg>';
  const ICON_NEXT = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" aria-hidden="true"><path d="M12.957 4.54L20.414 12l-7.457 7.46-1.414-1.42L16.586 13H3v-2h13.586l-5.043-5.04 1.414-1.42z" fill="currentColor"/></svg>';
  const ICON_CHEVRON_LEFT = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" aria-hidden="true"><path d="M15.41 7.41L14 6l-6 6 6 6 1.41-1.41L10.83 12z" fill="currentColor"/></svg>';
  const ICON_CHEVRON_RIGHT = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" aria-hidden="true"><path d="M8.59 16.59L10 18l6-6-6-6-1.41 1.41L13.17 12z" fill="currentColor"/></svg>';
  const ICON_ZOOM_IN = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" aria-hidden="true"><path d="M15.5 14h-.79l-.28-.27A6.471 6.471 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14zm2.5-4h-2v2H9v-2H7V9h2V7h1v2h2v1z" fill="currentColor"/></svg>';
  const ICON_ZOOM_OUT = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" aria-hidden="true"><path d="M15.5 14h-.79l-.28-.27A6.471 6.471 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14zM7 9h5v1H7V9z" fill="currentColor"/></svg>';
  const ICON_HEART_OUTLINE = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" aria-hidden="true"><path d="M16.5 3c-1.74 0-3.41.81-4.5 2.09C10.91 3.81 9.24 3 7.5 3 4.42 3 2 5.42 2 8.5c0 3.78 3.4 6.86 8.55 11.54L12 21.35l1.45-1.32C18.6 15.36 22 12.28 22 8.5 22 5.42 19.58 3 16.5 3zm-4.4 15.55-.1.1-.1-.1C7.14 14.24 4 11.39 4 8.5 4 6.5 5.5 5 7.5 5c1.54 0 3.04.99 3.57 2.36h1.87C13.46 5.99 14.96 5 16.5 5c2 0 3.5 1.5 3.5 3.5 0 2.89-3.14 5.74-7.9 10.05z" fill="currentColor"/></svg>';
  const ICON_HEART_FILLED = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" aria-hidden="true"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" fill="currentColor"/></svg>';
  const ICON_OPEN_EXTERNAL = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true"><path d="M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z" fill="currentColor"/></svg>';

  let lockStyle = document.getElementById(ID + '-lock-style');
  if (!lockStyle) {
    lockStyle = document.createElement('style');
    lockStyle.id = ID + '-lock-style';
    lockStyle.textContent = `html.${ID}-locked,body.${ID}-locked{overscroll-behavior:none!important}`;
    document.head.append(lockStyle);
  }

  const host = document.createElement('div');
  host.id = ID + '-host';
  host.setAttribute('data-rx-ignore', '1');
  host.style.cssText = 'all:initial!important;position:fixed!important;inset:0!important;z-index:2147483645!important;pointer-events:none!important;';
  const shadowRoot = host.attachShadow({mode: 'open'});

  const style = document.createElement('style');
  style.textContent = `
#${ID}-button{position:fixed;right:20px;bottom:88px;z-index:2147483646;pointer-events:auto;border:0;border-radius:999px;padding:11px 16px;background:#1d9bf0;color:#fff;font:600 14px system-ui,-apple-system,sans-serif;box-shadow:0 3px 14px #0008;cursor:pointer}
:host(.open) #${ID}-button{display:none}
#${ID}-panel{position:fixed;inset:0;z-index:2147483645;display:none;overflow:hidden;isolation:isolate;background:#000;color:#e7e9ea;box-sizing:border-box;pointer-events:auto;touch-action:none}#${ID}-panel.open{display:flex;flex-direction:column}
#${ID}-bar{position:sticky;top:0;flex:0 0 54px;width:100%;z-index:10;display:flex;align-items:center;gap:10px;padding:0 14px;box-sizing:border-box;background:#16181c;color:#e7e9ea;font:14px system-ui,-apple-system,sans-serif;border-bottom:1px solid #2f3336;box-shadow:0 2px 8px #0008}#${ID}-bar strong{white-space:nowrap}#${ID}-bar .auto{margin-left:auto;background:#1d9bf0;color:#fff}#${ID}-bar .close{background:#2f3336;color:#e7e9ea}#${ID}-bar button{border:0;border-radius:18px;padding:7px 10px;font-weight:700;cursor:pointer}#${ID}-bar button:active{transform:scale(.96)}
#${ID}-viewport{position:relative;flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;touch-action:pan-y;background:#000;padding:10px 14px 30px;box-sizing:border-box}
#${ID}-grid{display:flex;flex-direction:column;gap:12px;width:100%;max-width:1600px;margin:auto}
.${ID}-row{display:flex;align-items:stretch;justify-content:flex-start;gap:12px;width:100%}
.${ID}-card{position:relative;display:block;min-width:0;height:100%;overflow:hidden;border-radius:12px;border:1px solid #2f3336;background:#000;line-height:0;box-sizing:border-box;box-shadow:0 1px 3px #0005}
.${ID}-strip{display:flex;align-items:stretch;gap:2px;width:100%;height:100%;overflow:hidden}
.${ID}-tile{position:relative;flex:1 1 0;min-width:0;height:100%;overflow:hidden;border-radius:2px;border:0;background:#16181c;box-sizing:border-box;cursor:pointer;outline:none}
.${ID}-tile:focus-visible{box-shadow:inset 0 0 0 2px #1d9bf0}
.${ID}-tile img{display:block;width:100%;height:100%;object-fit:cover;transition:transform .16s ease;pointer-events:none;user-select:none;-webkit-user-drag:none}
.${ID}-tile:hover img{transform:scale(1.018)}
.${ID}-card.is-carousel{border:0;background:transparent;box-shadow:none}
.${ID}-card.is-carousel .${ID}-strip{gap:4px;overflow-x:auto;overflow-y:hidden;scroll-snap-type:x mandatory;overscroll-behavior-x:contain;touch-action:pan-x pan-y;scrollbar-width:none}
.${ID}-card.is-carousel .${ID}-strip::-webkit-scrollbar{display:none}
.${ID}-card.is-carousel .${ID}-tile{flex:0 0 auto;border-radius:12px;border:1px solid #2f3336;scroll-snap-align:start}
.${ID}-nav,.${ID}-badge{display:none}
.${ID}-card.is-carousel .${ID}-nav{position:absolute;top:50%;z-index:4;transform:translateY(-50%);display:flex;align-items:center;justify-content:center;width:34px;height:34px;padding:0;border:1px solid rgba(255,255,255,.14);border-radius:999px;background:rgba(15,20,25,.78);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);color:#fff;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.45);transition:opacity .16s ease,background .16s ease,transform .16s ease}
.${ID}-card.is-carousel .${ID}-nav:hover:not(:disabled){background:rgba(29,155,240,.85);transform:translateY(-50%) scale(1.06)}
.${ID}-card.is-carousel .${ID}-nav:disabled{opacity:0;pointer-events:none}
.${ID}-nav-prev{left:8px}.${ID}-nav-next{right:8px}
.${ID}-card.is-carousel .${ID}-badge{position:absolute;top:8px;right:8px;z-index:4;display:block;padding:3px 8px;border:1px solid rgba(255,255,255,.14);border-radius:999px;background:rgba(15,20,25,.78);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);color:#e7e9ea;font:600 12px/1.2 system-ui,-apple-system,sans-serif;pointer-events:none}
.${ID}-actions{position:absolute;right:6px;bottom:6px;z-index:3;display:flex;align-items:center;gap:5px}
.${ID}-like,.${ID}-tg,.${ID}-tag{display:flex;align-items:center;justify-content:center;width:34px;height:34px;padding:0;border:1px solid rgba(255,255,255,.14);border-radius:999px;background:rgba(15,20,25,.78);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);color:#fff;line-height:1;text-decoration:none;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;box-shadow:0 2px 8px rgba(0,0,0,.45);transition:transform .16s ease,background .18s ease,border-color .18s ease,color .18s ease,box-shadow .18s ease}
.${ID}-like{position:absolute;left:6px;bottom:6px;z-index:3;font-size:17px}.${ID}-like:hover:not(:disabled){background:rgba(249,24,128,.2);border-color:rgba(249,24,128,.5);transform:scale(1.05)}.${ID}-like.active{color:#f91880;border-color:rgba(249,24,128,.55);background:rgba(249,24,128,.22);transform:scale(1.04)}.${ID}-like.pending{opacity:.85}.${ID}-like.error{color:#ffd400;border-color:rgba(255,212,0,.55)}.${ID}-like:disabled,.${ID}-tg:disabled{cursor:wait}
.${ID}-tag{font-size:14px}.${ID}-tag:hover{background:rgba(255,255,255,.22);border-color:rgba(255,255,255,.32);transform:translateY(-1px) scale(1.05)}
.${ID}-tg{color:#38bdf8;border-color:rgba(56,189,248,.34)}.${ID}-tg svg{display:block;width:16px;height:16px;transform:translate(-0.5px,0.5px)}.${ID}-tg:hover:not(:disabled){background:linear-gradient(135deg,#2aabee,#229ed9);color:#fff;border-color:rgba(255,255,255,.28);transform:translateY(-1px) scale(1.05);box-shadow:0 4px 14px rgba(42,171,238,.45)}.${ID}-tg:active,.${ID}-tag:active,.${ID}-like:active{transform:scale(.94)}
.${ID}-tg.pending{color:#38bdf8;cursor:wait;opacity:.9}.${ID}-tg.pending svg{transform:none;animation:${ID}-spin .85s linear infinite}
.${ID}-tg.done{background:rgba(0,186,124,.26);border-color:rgba(0,186,124,.6);color:#34d399}.${ID}-tg.done svg{transform:none}
.${ID}-tg.error{background:rgba(244,33,46,.26);border-color:rgba(244,33,46,.6);color:#fb7185}
.${ID}-card.is-compact .${ID}-like,.${ID}-card.is-compact .${ID}-tg,.${ID}-card.is-compact .${ID}-tag,.${ID}-card.is-narrow .${ID}-like,.${ID}-card.is-narrow .${ID}-tg,.${ID}-card.is-narrow .${ID}-tag{width:28px;height:28px}
.${ID}-card.is-compact .${ID}-like{left:5px;bottom:5px;font-size:14px}
.${ID}-card.is-compact .${ID}-tag,.${ID}-card.is-narrow .${ID}-tag{font-size:12px}
.${ID}-card.is-compact .${ID}-tg svg,.${ID}-card.is-narrow .${ID}-tg svg{width:14px;height:14px}
.${ID}-card.is-compact .${ID}-actions{right:5px;bottom:5px;gap:4px}
.${ID}-card.is-narrow .${ID}-like{left:4px;bottom:4px;font-size:14px}
.${ID}-card.is-narrow .${ID}-actions{right:4px;bottom:4px;flex-direction:column;gap:4px}
@keyframes ${ID}-spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
#${ID}-lightbox{position:fixed;inset:0;z-index:2147483647;display:none;flex-direction:column;align-items:center;justify-content:center;background:rgba(14,14,14,.88);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);color:#e2e2e2;font-family:system-ui,-apple-system,sans-serif;pointer-events:auto;outline:none;user-select:none;-webkit-user-select:none;box-sizing:border-box}
#${ID}-lightbox.open{display:flex}
.${ID}-lb-topbar{position:fixed;top:16px;right:16px;z-index:4;display:flex;align-items:center;gap:8px}
.${ID}-lb-counter{display:inline-flex;align-items:center;gap:6px;padding:7px 14px;border-radius:999px;background:rgba(14,14,14,.76);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border:1px solid rgba(226,226,226,.16);color:#e2e2e2;font:600 13px/1.2 system-ui,-apple-system,sans-serif;letter-spacing:.01em;white-space:nowrap}
.${ID}-lb-counter-sep,.${ID}-lb-counter-total{color:#bfc7d3;font-weight:500}
.${ID}-lb-icon-btn{display:flex;align-items:center;justify-content:center;width:40px;height:40px;padding:0;border-radius:999px;background:rgba(14,14,14,.76);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border:1px solid rgba(226,226,226,.16);color:#e2e2e2;font:700 15px/1 system-ui,-apple-system,sans-serif;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;transition:background .16s ease,border-color .16s ease,transform .16s ease,opacity .16s ease}
.${ID}-lb-icon-btn:hover:not(:disabled){background:rgba(42,42,42,.88);border-color:rgba(226,226,226,.3)}
.${ID}-lb-icon-btn:active:not(:disabled){transform:scale(.94)}
.${ID}-lb-icon-btn[aria-pressed="true"]{background:rgba(29,155,240,.28);border-color:rgba(153,203,255,.55);color:#99cbff}
.${ID}-lb-nav{position:fixed;top:50%;transform:translateY(-50%);z-index:4;width:44px;height:44px}
.${ID}-lb-nav:active:not(:disabled){transform:translateY(-50%) scale(.94)}
.${ID}-lb-nav:disabled{opacity:.25;cursor:default;pointer-events:none}
.${ID}-lb-prev{left:16px}
.${ID}-lb-next{right:16px}
.${ID}-lb-stage{position:relative;width:100%;height:100%;display:flex;align-items:center;justify-content:center;padding:64px 72px 78px;box-sizing:border-box;overflow:hidden;touch-action:pan-y}
#${ID}-lightbox.is-zoomed .${ID}-lb-stage{overflow:auto;align-items:safe center;justify-content:safe center;padding:56px 24px 74px;touch-action:pan-x pan-y}
.${ID}-lb-img{display:block;max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain;border-radius:12px;border:1px solid rgba(63,72,81,.45);box-shadow:0 24px 64px rgba(0,0,0,.65);cursor:zoom-in;background:#131313;transition:transform .16s ease}
#${ID}-lightbox.is-zoomed .${ID}-lb-img{max-width:none;max-height:none;cursor:zoom-out;border-radius:6px}
.${ID}-lb-bar{position:fixed;bottom:16px;left:50%;transform:translateX(-50%);z-index:4;display:flex;align-items:center;gap:14px;padding:8px 16px;border-radius:999px;background:rgba(14,14,14,.78);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border:1px solid rgba(226,226,226,.16);box-shadow:0 8px 28px rgba(0,0,0,.5)}
.${ID}-lb-action{display:flex;align-items:center;justify-content:center;width:34px;height:34px;padding:0;border:0;border-radius:999px;background:transparent;color:#bfc7d3;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;transition:transform .16s ease,color .16s ease,background .16s ease}
.${ID}-lb-action:hover:not(:disabled){background:rgba(255,255,255,.1);color:#e2e2e2;transform:scale(1.08)}
.${ID}-lb-action:active:not(:disabled){transform:scale(.94)}
.${ID}-lb-action:disabled{cursor:wait;opacity:.8}
.${ID}-lb-action.${ID}-lb-like.active,.${ID}-lb-action.${ID}-lb-like.active:hover{color:#ff4a8f}
.${ID}-lb-action.${ID}-lb-like.error{color:#ffd400}
.${ID}-lb-action.${ID}-lb-tg{color:#7bd0ff}
.${ID}-lb-action.${ID}-lb-tg:hover:not(:disabled){color:#99cbff}
.${ID}-lb-action.${ID}-lb-tg.pending svg{animation:${ID}-spin .85s linear infinite}
.${ID}-lb-action.${ID}-lb-tg.done,.${ID}-lb-action.${ID}-lb-tg.done:hover{color:#34d399}
.${ID}-lb-action.${ID}-lb-tg.error{color:#fb7185}
.${ID}-lb-divider{width:1px;height:16px;background:rgba(226,226,226,.16);flex:0 0 auto}
.${ID}-lb-hint{font:500 12px/1.3 system-ui,-apple-system,sans-serif;color:#bfc7d3;white-space:nowrap}
#${ID}-toast{position:fixed;left:50%;bottom:22px;z-index:2147483647;transform:translate(-50%,12px);max-width:min(90vw,420px);padding:9px 16px;border-radius:999px;background:rgba(22,24,28,.94);border:1px solid rgba(255,255,255,.14);color:#e7e9ea;font:600 13px/1.35 system-ui,-apple-system,sans-serif;text-align:center;box-shadow:0 6px 22px rgba(0,0,0,.55);opacity:0;pointer-events:none;transition:opacity .18s ease,transform .18s ease}#${ID}-toast.show{opacity:1;transform:translate(-50%,0)}#${ID}-toast.ok{border-color:rgba(0,186,124,.55);color:#6ee7b7}#${ID}-toast.err{border-color:rgba(244,33,46,.55);color:#fda4af}
#${ID}-lightbox.open ~ #${ID}-toast{bottom:76px}
@media (max-width:600px){#${ID}-bar{flex-basis:52px;padding:0 10px;gap:7px}#${ID}-viewport{padding:8px 8px 20px}#${ID}-grid,.${ID}-row{gap:8px}#${ID}-count{font-size:12px}#${ID}-bar button{padding:7px 9px}.${ID}-like,.${ID}-tg,.${ID}-tag{width:32px;height:32px}.${ID}-card.is-compact .${ID}-like,.${ID}-card.is-compact .${ID}-tg,.${ID}-card.is-compact .${ID}-tag,.${ID}-card.is-narrow .${ID}-like,.${ID}-card.is-narrow .${ID}-tg,.${ID}-card.is-narrow .${ID}-tag{width:26px;height:26px}.${ID}-actions{gap:4px}.${ID}-lb-topbar{top:12px;right:12px;gap:6px}.${ID}-lb-stage{padding:58px 12px 74px}.${ID}-lb-nav{width:38px;height:38px}.${ID}-lb-prev{left:8px}.${ID}-lb-next{right:8px}.${ID}-lb-bar{bottom:12px;gap:10px;padding:7px 14px}.${ID}-lb-divider,.${ID}-lb-hint{display:none}}
`;

  const launch = document.createElement('button'); launch.id = ID + '-button'; launch.textContent = '图片瀑布流';
  const panel = document.createElement('section'); panel.id = ID + '-panel';
  panel.innerHTML = `<div id="${ID}-bar"><strong>图片瀑布流</strong><span id="${ID}-count">0 张</span><button class="auto" type="button">自动加载</button><button class="close" type="button">关闭</button></div><div id="${ID}-viewport"><main id="${ID}-grid"></main></div>`;
  const lightbox = document.createElement('div');
  lightbox.id = ID + '-lightbox';
  lightbox.setAttribute('role', 'dialog');
  lightbox.setAttribute('aria-modal', 'true');
  lightbox.setAttribute('aria-label', '图片全屏灯箱');
  lightbox.setAttribute('aria-hidden', 'true');
  lightbox.tabIndex = -1;
  lightbox.innerHTML = `<div class="${ID}-lb-topbar"><div class="${ID}-lb-counter"><span class="${ID}-lb-counter-tweet">1 / 1</span><span class="${ID}-lb-counter-sep" aria-hidden="true">·</span><span class="${ID}-lb-counter-total">1 / 1</span></div><button class="${ID}-lb-icon-btn ${ID}-lb-zoom" type="button" title="缩放 (Z / Space)" aria-label="缩放" aria-pressed="false">${ICON_ZOOM_IN}</button><button class="${ID}-lb-icon-btn ${ID}-lb-close" type="button" title="关闭 (Esc)" aria-label="关闭灯箱">✕</button></div><button class="${ID}-lb-icon-btn ${ID}-lb-nav ${ID}-lb-prev" type="button" title="上一张 (←)" aria-label="上一张">${ICON_CHEVRON_LEFT}</button><div class="${ID}-lb-stage"><img class="${ID}-lb-img" alt="全屏预览图片" draggable="false"></div><button class="${ID}-lb-icon-btn ${ID}-lb-nav ${ID}-lb-next" type="button" title="下一张 (→)" aria-label="下一张">${ICON_CHEVRON_RIGHT}</button><div class="${ID}-lb-bar"><button class="${ID}-lb-action ${ID}-lb-like" type="button" title="喜欢 (L)" aria-label="喜欢">${ICON_HEART_OUTLINE}</button><button class="${ID}-lb-action ${ID}-lb-tg" type="button" title="发送到 Telegram Bot" aria-label="发送到 Telegram Bot">${ICON_TG_PLANE}</button><button class="${ID}-lb-action ${ID}-lb-open" type="button" title="打开原图链接 (O)" aria-label="打开原图链接">${ICON_OPEN_EXTERNAL}</button><div class="${ID}-lb-divider" aria-hidden="true"></div><span class="${ID}-lb-hint">← → 切换 · Z 缩放 · Esc 关闭</span></div>`;
  const toastEl = document.createElement('div');
  toastEl.id = ID + '-toast';
  toastEl.setAttribute('role', 'status');
  toastEl.setAttribute('aria-live', 'polite');
  shadowRoot.append(style, launch, panel, lightbox, toastEl);
  document.body.append(host);
  const grid = panel.querySelector('#' + ID + '-grid');
  const counter = panel.querySelector('#' + ID + '-count');
  const autoButton = panel.querySelector('.auto');
  const lbStage = lightbox.querySelector('.' + ID + '-lb-stage');
  const lbImg = lightbox.querySelector('.' + ID + '-lb-img');
  const lbTweetCounter = lightbox.querySelector('.' + ID + '-lb-counter-tweet');
  const lbTotalCounter = lightbox.querySelector('.' + ID + '-lb-counter-total');
  const lbZoomBtn = lightbox.querySelector('.' + ID + '-lb-zoom');
  const lbCloseBtn = lightbox.querySelector('.' + ID + '-lb-close');
  const lbPrevBtn = lightbox.querySelector('.' + ID + '-lb-prev');
  const lbNextBtn = lightbox.querySelector('.' + ID + '-lb-next');
  const lbLikeBtn = lightbox.querySelector('.' + ID + '-lb-like');
  const lbTgBtn = lightbox.querySelector('.' + ID + '-lb-tg');
  const lbOpenBtn = lightbox.querySelector('.' + ID + '-lb-open');

  const mediaURL = url => url.replace(/([?&])name=[^&]*/i, '$1name=large');
  const origMediaURL = url => {
    if (/([?&])name=[^&]*/i.test(url)) return url.replace(/([?&])name=[^&]*/i, '$1name=orig');
    return /^https:\/\/pbs\.twimg\.com\/media\//.test(url) ? `${url}${url.includes('?') ? '&' : '?'}name=orig` : url;
  };
  function containerWidth() {
    if (grid.clientWidth > 100) return grid.clientWidth;
    const vw = window.innerWidth || 1024;
    const pad = vw <= 600 ? 16 : 28;
    return Math.max(280, Math.min(1600, vw - pad));
  }
  function metricsForWidth(width) {
    if (width >= 1350) return {targetH: 340, minH: 255, maxH: 430, cardGap: 12, tileGap: 2};
    if (width >= 1000) return {targetH: 310, minH: 235, maxH: 400, cardGap: 12, tileGap: 2};
    if (width >= 650) return {targetH: 265, minH: 200, maxH: 345, cardGap: 10, tileGap: 2};
    return {targetH: 210, minH: 165, maxH: 280, cardGap: 8, tileGap: 2};
  }
  function setCount() {
    const countText = `${items.size}/${maxItems} 张`, launchText = `图片瀑布流 (${items.size})`;
    if (counter.textContent !== countText) counter.textContent = countText;
    if (launch.textContent !== launchText) launch.textContent = launchText;
  }
  function parseAspectRatio(raw) {
    if (!raw) return 0;
    const match = String(raw).match(/^\s*([\d.]+)(?:\s*\/\s*([\d.]+))?\s*$/);
    if (!match) return 0;
    const w = Number(match[1]);
    const h = match[2] ? Number(match[2]) : 1;
    return w > 0 && h > 0 && Number.isFinite(w / h) ? w / h : 0;
  }
  function detectImageRatio(image, article) {
    if (image.naturalWidth && image.naturalHeight) return image.naturalWidth / image.naturalHeight;
    let node = image.parentElement;
    for (let depth = 0; depth < 8 && node && node !== article; depth++, node = node.parentElement) {
      const inlineRatio = node.style && parseAspectRatio(node.style.aspectRatio);
      if (inlineRatio > 0) return inlineRatio;
      const attr = node.getAttribute && node.getAttribute('style');
      if (attr) {
        const m = attr.match(/aspect-ratio\s*:\s*([^;]+)/i);
        if (m) {
          const parsed = parseAspectRatio(m[1]);
          if (parsed > 0) return parsed;
        }
      }
      if (node.dataset && node.dataset.testid === 'ScrollSnap-List') break;
    }
    return 0;
  }
  function clampedRatio(photo, isMulti) {
    const r = Number(photo.ratio);
    if (!(r > 0)) return 1;
    return Math.max(0.35, Math.min(isMulti ? 2.6 : 3.0, r));
  }
  function groupSumRatio(group) {
    const isMulti = group.photos.length > 1;
    let sum = 0;
    for (const p of group.photos) sum += clampedRatio(p, isMulti);
    return sum;
  }
  function statusInfo(href) {
    try {
      const url = new URL(href, location.href);
      if (url.protocol !== 'https:' || !/^(?:(?:www|pro)\.)?(?:x\.com|twitter\.com)$/.test(url.hostname)) return null;
      const match = url.pathname.match(/^\/(?:[^/]+|i\/web)\/status\/(\d{5,25})(?:\/photo\/(\d+))?\/?$/);
      return match ? {id: match[1], href: url.href, photo: !!match[2], photoIndex: match[2] ? Number(match[2]) : 0} : null;
    } catch (_) { return null; }
  }
  function inQuote(node, article) {
    for (let parent = node.parentElement; parent && parent !== article; parent = parent.parentElement) {
      if (parent.matches('[role="link"], article, [data-navigation-stop]')) return true;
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
    if (main) return main;
    // X new x-web frontend omits <time> and places the tweet permalink on an outer [data-href*="/status/"] wrapper.
    const host = article.closest('[data-href*="/status/"]');
    const navStop = article.closest('[data-navigation-stop]');
    if (host && (!navStop || navStop.contains(host))) {
      const status = statusInfo(host.getAttribute('data-href') || '');
      if (status && !status.photo) return status;
    }
    return null;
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
  function currentLikeButton(id) {
    for (const article of document.querySelectorAll('article')) {
      if (mainStatus(article)?.id !== id) continue;
      const button = [...article.querySelectorAll('[data-testid="like"], [data-engagement-action="like"]')].find(btn =>
        btn.closest('article') === article && !inQuote(btn, article));
      if (button) return button;
    }
    return null;
  }
  let lightboxOpen = false;
  let lightboxActivePhoto = null;
  let lightboxActiveGroup = null;
  let lightboxTriggerEl = null;
  let lightboxZoomed = false;
  let touchStartX = 0, touchStartY = 0, touchTracking = false;

  function applyCardLikeState(btn, state) {
    if (!btn) return;
    btn.classList.remove('pending', 'error');
    if (state === 'pending') {
      btn.disabled = true; btn.classList.add('pending'); btn.textContent = '…'; btn.title = '正在喜欢';
    } else if (state === 'active') {
      btn.disabled = false; btn.classList.add('active'); btn.textContent = '♥'; btn.title = '已喜欢';
    } else if (state === 'error') {
      btn.disabled = false; btn.classList.add('error'); btn.textContent = '♡'; btn.title = '未能同步喜欢，点按重试';
      setTimeout(() => btn.classList.remove('error'), 1600);
    } else {
      btn.disabled = false; btn.classList.remove('active'); btn.textContent = '♡'; btn.title = '喜欢';
    }
  }
  function applyLightboxLikeState(state) {
    lbLikeBtn.classList.remove('pending', 'error');
    if (state === 'pending') {
      lbLikeBtn.disabled = true; lbLikeBtn.classList.add('pending'); lbLikeBtn.title = '正在喜欢';
    } else if (state === 'active') {
      lbLikeBtn.disabled = false; lbLikeBtn.classList.add('active'); lbLikeBtn.innerHTML = ICON_HEART_FILLED; lbLikeBtn.title = '已喜欢';
    } else if (state === 'error') {
      lbLikeBtn.disabled = false; lbLikeBtn.classList.remove('active'); lbLikeBtn.classList.add('error'); lbLikeBtn.innerHTML = ICON_HEART_OUTLINE; lbLikeBtn.title = '未能同步喜欢，点按重试';
      setTimeout(() => lbLikeBtn.classList.remove('error'), 1600);
    } else {
      lbLikeBtn.disabled = false; lbLikeBtn.classList.remove('active'); lbLikeBtn.innerHTML = ICON_HEART_OUTLINE; lbLikeBtn.title = '喜欢 (L)';
    }
  }
  function syncLikeButtons(id, state, fallbackBtn) {
    const group = groups.get(id);
    if (group && group.likeBtn) applyCardLikeState(group.likeBtn, state);
    else if (fallbackBtn && fallbackBtn !== lbLikeBtn) applyCardLikeState(fallbackBtn, state);
    if (lightboxOpen && lightboxActiveGroup && lightboxActiveGroup.id === id) {
      applyLightboxLikeState(state);
    }
  }
  async function like(entry, likeButton, event) {
    if (event) { event.preventDefault(); event.stopPropagation(); }
    const id = entry?.id || statusInfo(entry?.href)?.id;
    if (!id) return;
    if ((likeButton && (likeButton.disabled || likeButton.classList.contains('active'))) || likedTweetIds.has(id)) return;
    syncLikeButtons(id, 'pending', likeButton);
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
    if (synced) {
      likedTweetIds.add(id);
      syncLikeButtons(id, 'active', likeButton);
    } else {
      syncLikeButtons(id, 'error', likeButton);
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
      if (url.protocol !== 'https:' || !/^(?:(?:www|pro)\.)?(?:x\.com|twitter\.com)$/.test(url.hostname)) return null;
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
  function applyTgIdle(tgButton) {
    tgButton.classList.remove('pending', 'error', 'done');
    tgButton.innerHTML = ICON_TG_PLANE;
    tgButton.title = '发送到 Telegram Bot';
  }
  function applyTgPending(tgButton, tweetUrl) {
    tgButton.disabled = true;
    tgButton.classList.remove('error');
    tgButton.classList.add('pending');
    tgButton.innerHTML = ICON_TG_LOADING;
    tgButton.title = `正在推送 ${tweetUrl} 到 Telegram Bot...`;
  }
  function applyTgError(tgButton, msg) {
    tgButton.classList.remove('pending');
    tgButton.classList.add('error');
    tgButton.innerHTML = ICON_TG_PLANE;
    tgButton.title = `发送失败：${msg}`;
    setTimeout(() => tgButton.classList.remove('error'), 2200);
  }
  function collectTgButtons(id, fallbackBtn) {
    const btns = new Set();
    if (id) {
      for (const btn of grid.querySelectorAll(`.${ID}-tg`)) {
        if (btn.dataset.tweetId === id) btns.add(btn);
      }
      if (lightboxOpen && lightboxActiveGroup && lightboxActiveGroup.id === id) btns.add(lbTgBtn);
    }
    if (fallbackBtn) btns.add(fallbackBtn);
    return [...btns];
  }
  async function sendToTelegram(entry, tgButton, event) {
    if (event) { event.preventDefault(); event.stopPropagation(); }
    if (tgButton && (tgButton.disabled || tgButton.classList.contains('pending'))) return;
    const info = statusInfo(entry.href);
    const tweetUrl = canonicalTweetUrl(entry.href);
    if (!tweetUrl) { showToast('未能提取推文链接', 'err'); return; }
    const id = info?.id || entry?.id || '';
    const targets = collectTgButtons(id, tgButton);
    for (const btn of targets) applyTgPending(btn, tweetUrl);
    try {
      const bridged = trySuiteTelegramBridge(tweetUrl);
      await (bridged || sendToBotStandalone(tweetUrl));
      if (id) sentTweetIds.add(id);
      for (const btn of collectTgButtons(id, tgButton)) applyTgDone(btn, tweetUrl);
      showToast('已推送至 Telegram Bot', 'ok');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      for (const btn of collectTgButtons(id, tgButton)) {
        if (id && sentTweetIds.has(id)) applyTgDone(btn, tweetUrl);
        else applyTgError(btn, msg);
      }
      showToast(`发送失败：${msg}`, 'err');
    } finally {
      for (const btn of collectTgButtons(id, tgButton)) btn.disabled = false;
    }
  }
  function needsCarousel(group, width, m) {
    if (group.photos.length <= 1) return false;
    const internalGap = (group.photos.length - 1) * m.tileGap;
    const sum = groupSumRatio(group);
    if (!(sum > 0)) return false;
    const aloneH = (width - internalGap) / sum;
    return aloneH < m.minH || (group.photos.length >= 5 && aloneH < m.targetH * 0.85);
  }
  function rowFillHeight(groupList, width, m) {
    let sumR = 0, internalGaps = 0;
    for (const g of groupList) {
      sumR += groupSumRatio(g);
      internalGaps += (g.photos.length - 1) * m.tileGap;
    }
    const externalGaps = Math.max(0, groupList.length - 1) * m.cardGap;
    const availW = width - internalGaps - externalGaps;
    return sumR > 0 ? availW / sumR : m.targetH;
  }
  function createRow() {
    const el = document.createElement('div');
    el.className = ID + '-row';
    return {el, groups: [], finalized: false};
  }
  function updateCarouselControls(group) {
    if (!group.cardEl || !group.stripEl) return;
    if (!group.cardEl.classList.contains('is-carousel')) return;
    const strip = group.stripEl;
    const maxScroll = Math.max(0, strip.scrollWidth - strip.clientWidth);
    group.prevBtn.disabled = strip.scrollLeft <= 2;
    group.nextBtn.disabled = maxScroll <= 2 || strip.scrollLeft >= maxScroll - 2;
    let activeIdx = 0;
    if (strip.clientWidth > 0 && strip.scrollLeft > 2) {
      let bestDist = Infinity;
      group.photos.forEach((p, idx) => {
        const dist = Math.abs((p.tileEl?.offsetLeft || 0) - strip.scrollLeft);
        if (dist < bestDist) { bestDist = dist; activeIdx = idx; }
      });
    }
    group.activePhotoIdx = activeIdx;
    group.badgeEl.textContent = `${activeIdx + 1} / ${group.photos.length}`;
  }
  function layoutRow(row) {
    if (!row || !row.groups.length) return;
    const W = containerWidth();
    const m = metricsForWidth(W);
    if (row.groups.length === 1 && needsCarousel(row.groups[0], W, m)) {
      const g = row.groups[0];
      const firstRatio = clampedRatio(g.photos[0], true);
      const carouselH = Math.max(m.minH, Math.min(m.maxH, Math.min(Math.round(m.targetH * 1.15), Math.floor((W * 0.86) / firstRatio) || m.targetH)));
      row.el.style.height = carouselH + 'px';
      g.cardEl.classList.add('is-carousel');
      g.cardEl.classList.remove('is-compact', 'is-narrow');
      g.cardEl.style.flex = '1 1 auto';
      g.cardEl.style.width = '100%';
      for (const p of g.photos) {
        if (!p.tileEl) continue;
        p.tileEl.style.flex = '0 0 auto';
        p.tileEl.style.width = Math.min(W, Math.round(carouselH * clampedRatio(p, true))) + 'px';
      }
      updateCarouselControls(g);
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => updateCarouselControls(g));
      }
      return;
    }
    const fillH = rowFillHeight(row.groups, W, m);
    const fixedUnfilled = (!row.finalized && fillH > m.targetH * 1.15) || fillH > m.maxH;
    if (fixedUnfilled) {
      const rowH = !row.finalized
        ? Math.max(m.minH, Math.min(m.maxH, m.targetH))
        : Math.min(m.maxH, Math.round(m.targetH * 1.15));
      row.el.style.height = rowH + 'px';
      for (const g of row.groups) {
        const isMulti = g.photos.length > 1;
        const internalGap = (g.photos.length - 1) * m.tileGap;
        const estW = Math.min(W, Math.round(rowH * groupSumRatio(g) + internalGap));
        g.cardEl.classList.remove('is-carousel');
        g.cardEl.classList.toggle('is-compact', estW < 155);
        g.cardEl.classList.toggle('is-narrow', estW < 112);
        g.cardEl.style.flex = '0 0 auto';
        g.cardEl.style.width = estW + 'px';
        for (const p of g.photos) {
          if (!p.tileEl) continue;
          p.tileEl.style.flex = isMulti ? `${Math.max(1, Math.round(clampedRatio(p, true) * 1000))} 1 0px` : '1 1 0px';
          p.tileEl.style.width = '';
        }
      }
      return;
    }
    const minRowH = row.groups.length === 1 ? 90 : m.minH;
    const rowH = Math.max(minRowH, Math.min(m.maxH, Math.round(fillH)));
    row.el.style.height = rowH + 'px';
    for (const g of row.groups) {
      const isMulti = g.photos.length > 1;
      const internalGap = (g.photos.length - 1) * m.tileGap;
      const estW = Math.min(W, Math.round(rowH * groupSumRatio(g) + internalGap));
      g.cardEl.classList.remove('is-carousel');
      g.cardEl.classList.toggle('is-compact', estW < 155);
      g.cardEl.classList.toggle('is-narrow', estW < 112);
      g.cardEl.style.flex = `${Math.max(1, Math.round(groupSumRatio(g) * 1000))} 1 ${internalGap}px`;
      g.cardEl.style.width = '';
      for (const p of g.photos) {
        if (!p.tileEl) continue;
        p.tileEl.style.flex = isMulti ? `${Math.max(1, Math.round(clampedRatio(p, true) * 1000))} 1 0px` : '1 1 0px';
        p.tileEl.style.width = '';
      }
    }
  }
  function getOrderedPhotos() {
    const ordered = [];
    const seen = new Set();
    const collectGroup = group => {
      if (!group || seen.has(group.id)) return;
      seen.add(group.id);
      const total = group.photos.length;
      group.photos.forEach((photo, idx) => {
        ordered.push({group, photo, photoPos: idx + 1, groupSize: total});
      });
    };
    for (const row of rows) {
      for (const group of row.groups) collectGroup(group);
    }
    for (const group of groups.values()) collectGroup(group);
    return ordered;
  }
  function setLightboxZoom(next) {
    lightboxZoomed = Boolean(next);
    lightbox.classList.toggle('is-zoomed', lightboxZoomed);
    lbZoomBtn.setAttribute('aria-pressed', lightboxZoomed ? 'true' : 'false');
    lbZoomBtn.innerHTML = lightboxZoomed ? ICON_ZOOM_OUT : ICON_ZOOM_IN;
    lbZoomBtn.title = lightboxZoomed ? '适应屏幕 (Z / Space)' : '缩放 (Z / Space)';
    if (lightboxZoomed) {
      const stageW = lbStage.clientWidth || 0;
      const stageH = lbStage.clientHeight || 0;
      const natW = lbImg.naturalWidth || 0;
      const natH = lbImg.naturalHeight || 0;
      if (natW > stageW || natH > stageH) {
        lbImg.style.width = '';
        lbImg.style.height = '';
      } else {
        const baseW = lbImg.clientWidth || natW;
        lbImg.style.width = baseW ? `${Math.round(baseW * 1.5)}px` : '150%';
        lbImg.style.height = 'auto';
      }
    } else {
      lbImg.style.width = '';
      lbImg.style.height = '';
      lbStage.scrollTop = 0;
      lbStage.scrollLeft = 0;
    }
  }
  function renderLightboxEntry(entry, idx, total) {
    lightboxActivePhoto = entry.photo;
    lightboxActiveGroup = entry.group;
    setLightboxZoom(false);
    const primarySrc = entry.photo.origSrc || origMediaURL(entry.photo.src);
    lbImg.dataset.fallbackSrc = entry.photo.src;
    lbImg.dataset.usedFallback = primarySrc === entry.photo.src ? '1' : '0';
    lbImg.src = primarySrc;
    lbImg.alt = `第 ${entry.photoPos} / ${entry.groupSize} 张图片`;
    lbTweetCounter.textContent = `${entry.photoPos} / ${entry.groupSize}`;
    lbTotalCounter.textContent = `${idx + 1} / ${total}`;
    lbPrevBtn.disabled = idx <= 0;
    lbNextBtn.disabled = idx >= total - 1;
    lbOpenBtn.dataset.href = entry.photo.href || entry.group.href || '';
    if (likedTweetIds.has(entry.group.id)) applyLightboxLikeState('active');
    else applyLightboxLikeState('idle');
    lbTgBtn.disabled = false;
    if (sentTweetIds.has(entry.group.id)) applyTgDone(lbTgBtn, canonicalTweetUrl(entry.group.href));
    else applyTgIdle(lbTgBtn);
  }
  function refreshLightboxMeta() {
    if (!lightboxOpen || !lightboxActivePhoto) return;
    const list = getOrderedPhotos();
    const idx = list.findIndex(item => item.photo === lightboxActivePhoto || item.photo.key === lightboxActivePhoto.key);
    if (idx === -1) return;
    const entry = list[idx];
    lbTweetCounter.textContent = `${entry.photoPos} / ${entry.groupSize}`;
    lbTotalCounter.textContent = `${idx + 1} / ${list.length}`;
    lbPrevBtn.disabled = idx <= 0;
    lbNextBtn.disabled = idx >= list.length - 1;
  }
  function openLightbox(photo, triggerEl) {
    const list = getOrderedPhotos();
    const idx = list.findIndex(item => item.photo === photo || item.photo.key === photo.key);
    if (idx === -1) return;
    lightboxTriggerEl = triggerEl || photo.tileEl || null;
    lightboxOpen = true;
    lightbox.classList.add('open');
    lightbox.setAttribute('aria-hidden', 'false');
    renderLightboxEntry(list[idx], idx, list.length);
    if (typeof lightbox.focus === 'function') lightbox.focus({preventScroll: true});
  }
  function closeLightbox({restoreFocus = true} = {}) {
    if (!lightboxOpen) return;
    const trigger = lightboxTriggerEl;
    const activeTile = lightboxActivePhoto?.tileEl || null;
    lightboxOpen = false;
    lightbox.classList.remove('open');
    lightbox.setAttribute('aria-hidden', 'true');
    setLightboxZoom(false);
    lightboxActivePhoto = null;
    lightboxActiveGroup = null;
    lightboxTriggerEl = null;
    if (restoreFocus) {
      const target = (trigger && trigger.isConnected) ? trigger : (activeTile && activeTile.isConnected ? activeTile : null);
      if (target && typeof target.focus === 'function') target.focus({preventScroll: true});
    }
  }
  function stepLightbox(delta) {
    if (!lightboxOpen || !lightboxActivePhoto) return;
    const list = getOrderedPhotos();
    const idx = list.findIndex(item => item.photo === lightboxActivePhoto || item.photo.key === lightboxActivePhoto.key);
    if (idx === -1) return;
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= list.length) return;
    renderLightboxEntry(list[nextIdx], nextIdx, list.length);
  }
  function openActiveLightboxLink(event) {
    if (event) { event.preventDefault(); event.stopPropagation(); }
    if (!lightboxOpen || !lightboxActivePhoto) return;
    const href = lightboxActivePhoto.href || lightboxActiveGroup?.href;
    if (href) GM_openInTab(href, {active: true, setParent: true});
  }

  lbImg.addEventListener('error', () => {
    const fallback = lbImg.dataset.fallbackSrc;
    if (lbImg.dataset.usedFallback === '1' || !fallback || lbImg.src === fallback) return;
    lbImg.dataset.usedFallback = '1';
    lbImg.src = fallback;
  });
  lbImg.addEventListener('click', event => {
    event.preventDefault(); event.stopPropagation();
    setLightboxZoom(!lightboxZoomed);
  });
  lbStage.addEventListener('click', event => {
    if (event.target === lbStage) closeLightbox();
  });
  lbStage.addEventListener('touchstart', event => {
    if (!lightboxOpen || lightboxZoomed || event.touches.length !== 1) { touchTracking = false; return; }
    touchTracking = true;
    touchStartX = event.touches[0].clientX;
    touchStartY = event.touches[0].clientY;
  }, {passive: true});
  lbStage.addEventListener('touchend', event => {
    if (!touchTracking || !lightboxOpen || lightboxZoomed || !event.changedTouches.length) { touchTracking = false; return; }
    touchTracking = false;
    const dx = event.changedTouches[0].clientX - touchStartX;
    const dy = event.changedTouches[0].clientY - touchStartY;
    if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      stepLightbox(dx < 0 ? 1 : -1);
    }
  }, {passive: true});
  lbZoomBtn.addEventListener('click', event => {
    event.preventDefault(); event.stopPropagation();
    setLightboxZoom(!lightboxZoomed);
  });
  lbCloseBtn.addEventListener('click', event => {
    event.preventDefault(); event.stopPropagation();
    closeLightbox();
  });
  lbPrevBtn.addEventListener('click', event => {
    event.preventDefault(); event.stopPropagation();
    stepLightbox(-1);
  });
  lbNextBtn.addEventListener('click', event => {
    event.preventDefault(); event.stopPropagation();
    stepLightbox(1);
  });
  lbLikeBtn.addEventListener('click', event => {
    if (!lightboxActiveGroup) return;
    like(lightboxActiveGroup, lbLikeBtn, event);
  });
  lbTgBtn.addEventListener('click', event => {
    if (!lightboxActiveGroup) return;
    sendToTelegram(lightboxActiveGroup, lbTgBtn, event);
  });
  lbOpenBtn.addEventListener('click', openActiveLightboxLink);

  function createPhotoTile(group, photo) {
    const tile = document.createElement('div');
    tile.className = ID + '-tile';
    tile.tabIndex = 0;
    tile.setAttribute('role', 'button');
    tile.setAttribute('aria-label', '查看大图');
    const image = new Image();
    image.loading = 'lazy';
    image.src = photo.src;
    image.alt = '时间线图片';
    image.onload = () => {
      if (!image.naturalWidth || !image.naturalHeight) return;
      const next = image.naturalWidth / image.naturalHeight;
      const prev = Number(photo.ratio);
      if (prev > 0 && Math.abs(next - prev) <= 0.02) return;
      photo.ratio = next;
      if (group.row) reconcileRow(group.row);
    };
    tile.addEventListener('click', event => {
      event.preventDefault(); event.stopPropagation();
      openLightbox(photo, tile);
    });
    tile.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ' || event.code === 'Space') {
        event.preventDefault(); event.stopPropagation();
        openLightbox(photo, tile);
      }
    });
    tile.append(image);
    photo.tileEl = tile;
    return tile;
  }
  function syncGroupTiles(group) {
    if (!group.stripEl) return;
    for (const p of group.photos) {
      if (!p.tileEl) createPhotoTile(group, p);
    }
    const children = group.stripEl.children;
    let inOrder = children.length === group.photos.length;
    if (inOrder) {
      for (let i = 0; i < group.photos.length; i++) {
        if (children[i] !== group.photos[i].tileEl) { inOrder = false; break; }
      }
    }
    if (!inOrder) {
      group.stripEl.replaceChildren(...group.photos.map(p => p.tileEl));
    }
    group.dirty = false;
  }
  function createCard(group) {
    const card = document.createElement('div');
    card.className = ID + '-card';
    card.dataset.tweetId = group.id;

    const strip = document.createElement('div');
    strip.className = ID + '-strip';
    strip.addEventListener('scroll', () => updateCarouselControls(group), {passive: true});

    const prevBtn = document.createElement('button');
    prevBtn.className = `${ID}-nav ${ID}-nav-prev`;
    prevBtn.type = 'button';
    prevBtn.setAttribute('aria-label', '上一张');
    prevBtn.innerHTML = ICON_PREV;
    prevBtn.addEventListener('click', event => {
      event.preventDefault(); event.stopPropagation();
      const step = Math.max(160, Math.round((strip.clientWidth || 300) * 0.78));
      strip.scrollBy({left: -step, behavior: 'smooth'});
    });

    const nextBtn = document.createElement('button');
    nextBtn.className = `${ID}-nav ${ID}-nav-next`;
    nextBtn.type = 'button';
    nextBtn.setAttribute('aria-label', '下一张');
    nextBtn.innerHTML = ICON_NEXT;
    nextBtn.addEventListener('click', event => {
      event.preventDefault(); event.stopPropagation();
      const step = Math.max(160, Math.round((strip.clientWidth || 300) * 0.78));
      strip.scrollBy({left: step, behavior: 'smooth'});
    });

    const badge = document.createElement('span');
    badge.className = ID + '-badge';

    const likeButton = document.createElement('button');
    likeButton.className = ID + '-like';
    likeButton.type = 'button';
    if (likedTweetIds.has(group.id)) {
      likeButton.classList.add('active');
      likeButton.textContent = '♥';
      likeButton.title = '已喜欢';
    } else {
      likeButton.textContent = '♡';
      likeButton.title = '喜欢';
    }
    likeButton.addEventListener('click', event => like(group, likeButton, event));

    const tgButton = document.createElement('button');
    tgButton.className = ID + '-tg';
    tgButton.type = 'button';
    tgButton.dataset.tweetId = group.id;
    tgButton.setAttribute('aria-label', '发送到 Telegram Bot');
    if (sentTweetIds.has(group.id)) applyTgDone(tgButton, canonicalTweetUrl(group.href));
    else { tgButton.innerHTML = ICON_TG_PLANE; tgButton.title = '发送到 Telegram Bot'; }
    tgButton.addEventListener('click', event => sendToTelegram(group, tgButton, event));

    const tag = document.createElement('button');
    tag.className = ID + '-tag';
    tag.type = 'button';
    tag.textContent = '🔗';
    tag.title = '打开原推文';
    tag.setAttribute('aria-label', '打开原推文');
    tag.addEventListener('click', event => {
      event.preventDefault(); event.stopPropagation();
      const activePhoto = group.photos[group.activePhotoIdx || 0] || group.photos[0];
      GM_openInTab((activePhoto && activePhoto.href) || group.href, {active: true, setParent: true});
    });

    const actions = document.createElement('div');
    actions.className = ID + '-actions';
    actions.append(tgButton, tag);

    card.append(strip, prevBtn, nextBtn, badge, likeButton, actions);
    group.cardEl = card;
    group.stripEl = strip;
    group.prevBtn = prevBtn;
    group.nextBtn = nextBtn;
    group.badgeEl = badge;
    group.likeBtn = likeButton;
    group.tgBtn = tgButton;
    syncGroupTiles(group);
    return card;
  }
  function packGroupsIntoRow(row, group, W, m) {
    if (needsCarousel(group, W, m)) return false;
    if (row.groups.length === 0) return true;
    const curFillH = rowFillHeight(row.groups, W, m);
    const nextFillH = rowFillHeight([...row.groups, group], W, m);
    return nextFillH >= m.minH && (curFillH > m.targetH * 1.25 || Math.abs(nextFillH - m.targetH) <= Math.abs(curFillH - m.targetH));
  }
  function reconcileRow(row) {
    if (!row || !row.groups.length) return;
    const W = containerWidth();
    const m = metricsForWidth(W);
    if (row.groups.length === 1) {
      layoutRow(row);
      return;
    }
    const overcrowded = rowFillHeight(row.groups, W, m) < m.minH;
    const hasCarousel = row.groups.some(g => needsCarousel(g, W, m));
    if (!overcrowded && !hasCarousel) {
      layoutRow(row);
      return;
    }
    const rowIdx = rows.indexOf(row);
    if (rowIdx === -1) return;
    const wasFinalized = row.finalized;
    const allGroups = [...row.groups];
    const subRows = [];
    let current = createRow();
    for (const g of allGroups) {
      if (needsCarousel(g, W, m)) {
        if (current.groups.length) {
          current.finalized = true;
          subRows.push(current);
          current = createRow();
        }
        const cRow = createRow();
        cRow.finalized = true;
        cRow.groups.push(g);
        subRows.push(cRow);
        continue;
      }
      if (!packGroupsIntoRow(current, g, W, m)) {
        current.finalized = true;
        subRows.push(current);
        current = createRow();
      }
      current.groups.push(g);
    }
    if (current.groups.length) {
      current.finalized = wasFinalized;
      subRows.push(current);
    }
    const first = subRows[0];
    first.el = row.el;
    first.el.replaceChildren(...first.groups.map(g => g.cardEl));
    for (const g of first.groups) g.row = first;
    let anchor = first.el;
    for (let i = 1; i < subRows.length; i++) {
      const sr = subRows[i];
      sr.el.replaceChildren(...sr.groups.map(g => g.cardEl));
      for (const g of sr.groups) g.row = sr;
      anchor.after(sr.el);
      anchor = sr.el;
    }
    rows.splice(rowIdx, 1, ...subRows);
    for (const sr of subRows) layoutRow(sr);
  }
  function syncMountedGroups() {
    const affectedRows = new Set();
    for (const group of groups.values()) {
      if (!group.mounted || !group.dirty) continue;
      syncGroupTiles(group);
      if (group.row) affectedRows.add(group.row);
    }
    for (const row of affectedRows) reconcileRow(row);
  }
  function mountNew() {
    const W = containerWidth();
    const m = metricsForWidth(W);
    lastGridWidth = W;
    let current = null;
    for (let i = rows.length - 1; i >= 0; i--) {
      if (!rows[i].finalized) { current = rows[i]; break; }
    }
    const touchedRows = new Set();
    for (const group of groups.values()) {
      if (group.mounted) continue;
      const card = createCard(group);
      if (needsCarousel(group, W, m)) {
        if (current && current.groups.length && rowFillHeight(current.groups, W, m) <= m.maxH) {
          current.finalized = true;
          touchedRows.add(current);
          current = null;
        }
        const cRow = createRow();
        cRow.finalized = true;
        cRow.groups.push(group);
        cRow.el.append(card);
        grid.append(cRow.el);
        rows.push(cRow);
        group.row = cRow;
        group.mounted = true;
        touchedRows.add(cRow);
        continue;
      }
      if (!current) {
        current = createRow();
        grid.append(current.el);
        rows.push(current);
      } else if (!packGroupsIntoRow(current, group, W, m)) {
        current.finalized = true;
        touchedRows.add(current);
        current = createRow();
        grid.append(current.el);
        rows.push(current);
      }
      current.groups.push(group);
      current.el.append(card);
      group.row = current;
      group.mounted = true;
      touchedRows.add(current);
    }
    for (const row of touchedRows) layoutRow(row);
  }
  function rebuildLayout() {
    grid.replaceChildren();
    rows = [];
    for (const group of groups.values()) {
      group.mounted = false;
      group.dirty = false;
      group.row = null;
      group.cardEl = null;
      group.stripEl = null;
      group.prevBtn = null;
      group.nextBtn = null;
      group.badgeEl = null;
      group.likeBtn = null;
      group.tgBtn = null;
      for (const p of group.photos) p.tileEl = null;
    }
    mountNew();
  }
  function scan() {
    if (items.size >= maxItems) return 0;
    let added = 0;
    for (const article of document.querySelectorAll('article')) {
      if (items.size >= maxItems) break;
      for (const image of article.querySelectorAll('img')) {
        if (items.size >= maxItems) break;
        const src = image.currentSrc || image.src || '';
        if (collectedImages.has(image) && collectedImageSrc.get(image) === src) continue;
        if (!/^https:\/\/pbs\.twimg\.com\/media\//.test(src)) continue;
        const key = src.replace(/([?&])name=[^&]*/i, '');
        if (items.has(key)) {
          collectedImages.add(image);
          collectedImageSrc.set(image, src);
          continue;
        }
        const source = imageStatus(image, article);
        if (!source) continue;
        const href = source.href;
        const ratio = detectImageRatio(image, article);
        const origAttr = image.getAttribute('data-x-orig-image-url')
          || image.closest('[data-x-orig-image-url]')?.getAttribute('data-x-orig-image-url')
          || '';
        const origSrc = origAttr && /^https:\/\//.test(origAttr) ? origAttr : origMediaURL(src);
        const photo = {key, src: mediaURL(src), origSrc, href, id: source.id, photoIndex: source.photoIndex, seq: ++photoSeq, ratio, tileEl: null};
        items.set(key, photo);
        collectedImages.add(image);
        collectedImageSrc.set(image, src);
        let group = groups.get(source.id);
        if (group) {
          group.photos.push(photo);
          group.photos.sort((a, b) => (a.photoIndex || 99) - (b.photoIndex || 99) || a.seq - b.seq);
          group.href = group.photos[0].href;
          group.dirty = true;
        } else {
          group = {
            id: source.id,
            href,
            activePhotoIdx: 0,
            photos: [photo],
            mounted: false,
            dirty: false,
            row: null,
            cardEl: null,
            stripEl: null,
            prevBtn: null,
            nextBtn: null,
            badgeEl: null,
            likeBtn: null,
            tgBtn: null
          };
          groups.set(source.id, group);
        }
        added++;
      }
    }
    if (opened && added) {
      syncMountedGroups();
      mountNew();
      refreshLightboxMeta();
    }
    setCount();
    return added;
  }
  function lockBackground() {
    document.documentElement.dataset.xWaterfallOpen = '1';
    document.documentElement.classList.add(ID + '-locked');
    document.body.classList.add(ID + '-locked');
  }
  function unlockBackground() {
    delete document.documentElement.dataset.xWaterfallOpen;
    document.documentElement.classList.remove(ID + '-locked');
    document.body.classList.remove(ID + '-locked');
  }
  const timelineRoot = document.body;
  const timelineObserverOptions = {childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'srcset']};
  const timelineObserver = new MutationObserver(records => {
    if (!opened || items.size >= maxItems) return;
    if (records.every(r => r.target === host || host.contains(r.target) || panel.contains(r.target))) return;
    clearTimeout(mutationTimer);
    mutationTimer = setTimeout(scan, 180);
  });
  // 捕获懒加载图片只更新 currentSrc/src 的情况，MutationObserver 不一定收到属性变化。
  function onMediaLoad(event) {
    if (!opened || items.size >= maxItems) return;
    const image = event.target;
    if (image !== host && image && image.tagName === 'IMG' && !host.contains(image) && !panel.contains(image) && /^https:\/\/pbs\.twimg\.com\/media\//.test(image.currentSrc || image.src || '')) {
      clearTimeout(mutationTimer);
      mutationTimer = setTimeout(scan, 60);
    }
  }
  function connectObservers() {
    timelineObserver.observe(timelineRoot, timelineObserverOptions);
    document.addEventListener('load', onMediaLoad, true);
  }
  function disconnectObservers() {
    timelineObserver.disconnect();
    document.removeEventListener('load', onMediaLoad, true);
    clearTimeout(mutationTimer);
    mutationTimer = null;
  }
  function openGallery(value) {
    const next = value ?? !opened;
    if (next === opened) return;
    opened = next;
    host.classList.toggle('open', opened);
    panel.classList.toggle('open', opened);
    launch.style.display = opened ? 'none' : '';
    if (opened) { lockBackground(); connectObservers(); scan(); rebuildLayout(); setCount(); }
    else { closeLightbox({restoreFocus: false}); disconnectObservers(); stopAuto(); unlockBackground(); }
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
    if (opened) scan();
  });
  function isEditableTarget(event) {
    const target = (typeof event.composedPath === 'function' && event.composedPath()[0]) || event.target;
    if (!target || target.nodeType !== 1) return false;
    if (target.isContentEditable) return true;
    return /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
  }
  launch.onclick = () => openGallery(); panel.querySelector('.close').onclick = () => openGallery(false); autoButton.onclick = toggleAuto;
  addEventListener('keydown', e => {
    if (!opened || isEditableTarget(e)) return;
    if (lightboxOpen) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key;
      if (key === 'Escape') {
        e.preventDefault(); e.stopPropagation();
        closeLightbox();
      } else if (key === 'ArrowLeft') {
        e.preventDefault(); e.stopPropagation();
        stepLightbox(-1);
      } else if (key === 'ArrowRight') {
        e.preventDefault(); e.stopPropagation();
        stepLightbox(1);
      } else if (key === ' ' || e.code === 'Space' || key === 'z' || key === 'Z') {
        e.preventDefault(); e.stopPropagation();
        setLightboxZoom(!lightboxZoomed);
      } else if (key === 'l' || key === 'L') {
        e.preventDefault(); e.stopPropagation();
        if (lightboxActiveGroup) like(lightboxActiveGroup, lbLikeBtn, null);
      } else if (key === 'o' || key === 'O') {
        openActiveLightboxLink(e);
      }
      return;
    }
    if (e.key === 'Escape') openGallery(false);
  }, true);
  addEventListener('resize', () => {
    if (!opened) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (opened && Math.abs(containerWidth() - lastGridWidth) >= 20) rebuildLayout();
    }, 100);
  });
  }
})();
