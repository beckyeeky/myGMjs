// ==UserScript==
// @name         X 图片瀑布流画廊（稳定布局 + 自动加载）
// @namespace    https://github.com/beckyeeky/myGMjs
// @author       beckyeeky
// @license      MIT
// @version      0.12.0
// @description  面向 Tampermonkey 的 X 图片瀑布流；同推文多图同行仿原生拼接，内置原图灯箱、原图下载、快捷键，恢复按需 GraphQL Like，支持一键推送至 Telegram Bot，不拦截 X 启动请求。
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
  let collectedImages = new WeakSet();
  let collectedImageSrc = new WeakMap();
  let rows = [];
  let opened = false, auto = false, autoTimer = null, mutationTimer = null, resizeTimer = null, autoBusy = false;
  let previousCount = 0, idleRounds = 0, photoSeq = 0, lastGridWidth = 0, tgReqSeq = 0, toastTimer = null;
  let lightboxOpen = false, lightboxPhotoKey = null, lightboxZoomed = false, lightboxRenderSeq = 0, lightboxTriggerEl = null;
  let touchStartX = 0, touchStartY = 0, touchTracking = false;
  const resolvedFormats = new Map();

  const MEDIA_HOST = 'pbs.twimg.com';
  const MEDIA_PATH = '/media/';
  const ORIGINAL_NAME = '4096x4096';
  const NATIVE_FORMATS = new Set(['jpg', 'jpeg', 'png']);
  const PROBE_ORDER = ['jpg', 'png'];

  const ICON_TG_PLANE = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" aria-hidden="true"><path d="M20.665 3.717L2.935 10.554c-1.21.486-1.203 1.161-.222 1.462l4.552 1.42 10.532-6.645c.498-.303.953-.14.579.192l-8.533 7.701-.314 4.692c.46 0 .663-.211.921-.46l2.211-2.15 4.599 3.397c.848.467 1.457.227 1.668-.785l3.019-14.228c.309-1.239-.473-1.8-1.282-1.434z" fill="currentColor"/></svg>';
  const ICON_TG_LOADING = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true"><path d="M12 2.5a9.5 9.5 0 1 0 9.5 9.5h-2.4A7.1 7.1 0 1 1 12 4.9V2.5z" fill="currentColor"/></svg>';
  const ICON_TG_DONE = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true"><path d="M9.55 18.2l-5.1-4.7 1.5-1.6 3.55 3.25 8.15-9.55 1.65 1.4-9.75 11.2z" fill="currentColor"/></svg>';
  const ICON_PREV = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" aria-hidden="true"><path d="M7.414 13l5.043 5.04-1.414 1.42L3.586 12l7.457-7.46 1.414 1.42L7.414 11H21v2H7.414z" fill="currentColor"/></svg>';
  const ICON_NEXT = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" aria-hidden="true"><path d="M12.957 4.54L20.414 12l-7.457 7.46-1.414-1.42L16.586 13H3v-2h13.586l-5.043-5.04 1.414-1.42z" fill="currentColor"/></svg>';
  const ICON_DOWNLOAD = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true"><path d="M12 3v10.17l3.59-3.58L17 11l-5 5-5-5 1.41-1.41L11 13.17V3h1zm-7 15h14v2H5v-2z" fill="currentColor"/></svg>';
  const ICON_HEART_OUTLINE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true"><path d="M16.5 3.5c-1.86 0-3.54.96-4.5 2.42C11.04 4.46 9.36 3.5 7.5 3.5 4.42 3.5 2 5.92 2 9c0 3.78 3.4 6.86 8.55 11.54L12 21.85l1.45-1.32C18.6 15.86 22 12.78 22 9c0-3.08-2.42-5.5-5.5-5.5zm-4.4 15.55-.1.1-.1-.1C7.14 14.74 4 11.89 4 9c0-2 1.5-3.5 3.5-3.5 1.54 0 3.04.99 3.57 2.36h1.87C13.46 6.49 14.96 5.5 16.5 5.5 18.5 5.5 20 7 20 9c0 2.89-3.14 5.74-7.9 10.05z" fill="currentColor"/></svg>';
  const ICON_HEART_FILLED = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" fill="currentColor"/></svg>';
  const ICON_CLOSE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true"><path d="M18.3 5.71a1 1 0 0 0-1.41 0L12 10.59 7.11 5.7A1 1 0 0 0 5.7 7.11L10.59 12 5.7 16.89a1 1 0 1 0 1.41 1.41L12 13.41l4.89 4.89a1 1 0 0 0 1.41-1.41L13.41 12l4.89-4.89a1 1 0 0 0 0-1.4z" fill="currentColor"/></svg>';
  const ICON_CHEVRON_LEFT = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" aria-hidden="true"><path d="M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z" fill="currentColor"/></svg>';
  const ICON_CHEVRON_RIGHT = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" aria-hidden="true"><path d="M8.59 16.59 10 18l6-6-6-6-1.41 1.41L13.17 12z" fill="currentColor"/></svg>';
  const ICON_OPEN_EXTERNAL = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" aria-hidden="true"><path d="M14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7zm5 16H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7h-2v7z" fill="currentColor"/></svg>';
  const ICON_ZOOM_IN = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" aria-hidden="true"><path d="M15.5 14h-.79l-.28-.27A6.471 6.471 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14zm2.5-4h-2v2H9v-2H7V9h2V7h1v2h2v1z" fill="currentColor"/></svg>';
  const ICON_ZOOM_OUT = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" aria-hidden="true"><path d="M15.5 14h-.79l-.28-.27A6.471 6.471 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14zM7 9h5v1H7V9z" fill="currentColor"/></svg>';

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
#${ID}-bar{position:sticky;top:0;flex:0 0 54px;width:100%;z-index:10;display:flex;align-items:center;gap:10px;padding:0 14px;box-sizing:border-box;background:#16181c;color:#e7e9ea;font:14px system-ui,-apple-system,sans-serif;border-bottom:1px solid #2f3336;box-shadow:0 2px 8px #0008}#${ID}-bar strong{white-space:nowrap}#${ID}-bar .auto{margin-left:auto;background:#1d9bf0;color:#fff}#${ID}-bar .auto.running{background:#f4212e;color:#fff}#${ID}-bar .clear,#${ID}-bar .close{background:#2f3336;color:#e7e9ea}#${ID}-bar .clear:hover,#${ID}-bar .close:hover{background:#3e4347}#${ID}-bar button{border:0;border-radius:18px;padding:7px 10px;font-weight:700;cursor:pointer}#${ID}-bar button:active{transform:scale(.96)}
#${ID}-viewport{position:relative;flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;touch-action:pan-y;background:#000;padding:10px 14px 30px;box-sizing:border-box}
#${ID}-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;min-height:calc(100% - 20px);max-width:440px;margin:0 auto;padding:36px 20px;box-sizing:border-box;text-align:center;color:#e7e9ea;font:14px/1.55 system-ui,-apple-system,sans-serif}#${ID}-empty[hidden]{display:none}#${ID}-empty h2{margin:0;font-size:18px;font-weight:700;color:#e7e9ea}#${ID}-empty p{margin:0;color:#8b98a5;font-size:13px}#${ID}-empty .${ID}-empty-actions{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:10px;margin-top:4px}#${ID}-empty button{border:1px solid #2f3336;border-radius:999px;padding:8px 16px;font:600 13px/1.2 system-ui,-apple-system,sans-serif;cursor:pointer;background:#16181c;color:#e7e9ea}#${ID}-empty button:hover{background:#22262b}#${ID}-empty button.empty-auto{border-color:#1d9bf0;background:#1d9bf0;color:#fff}#${ID}-empty button.empty-auto:hover{background:#1a8cd8}
#${ID}-grid{display:flex;flex-direction:column;gap:12px;width:100%;max-width:1600px;margin:auto}#${ID}-grid[hidden]{display:none}
.${ID}-row{display:flex;align-items:stretch;justify-content:flex-start;gap:12px;width:100%}
.${ID}-card{position:relative;display:block;min-width:0;height:100%;overflow:hidden;border-radius:12px;border:1px solid #2f3336;background:#000;line-height:0;box-sizing:border-box;box-shadow:0 1px 3px #0005}
.${ID}-strip{display:flex;align-items:stretch;gap:2px;width:100%;height:100%;overflow:hidden}
.${ID}-tile{position:relative;flex:1 1 0;min-width:0;height:100%;overflow:hidden;border-radius:2px;border:0;background:#16181c;box-sizing:border-box;cursor:zoom-in;outline:none}
.${ID}-tile:focus-visible{box-shadow:inset 0 0 0 2px #1d9bf0}
.${ID}-tile img{display:block;width:100%;height:100%;object-fit:cover;transition:transform .16s ease;user-select:none;-webkit-user-drag:none}
.${ID}-tile:hover img{transform:scale(1.018)}
.${ID}-tile.is-error img{opacity:0;visibility:hidden}
.${ID}-tile-error{position:absolute;inset:0;z-index:2;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:12px 10px 44px;box-sizing:border-box;background:#16181c;color:#8b98a5;font:12px/1.35 system-ui,-apple-system,sans-serif;text-align:center}.${ID}-tile-error[hidden]{display:none}.${ID}-tile-error-msg{color:#e7e9ea;font-weight:600}.${ID}-tile-error-actions{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:6px}.${ID}-tile-retry,.${ID}-tile-open{border:1px solid #2f3336;border-radius:999px;padding:5px 10px;background:#202327;color:#e7e9ea;font:600 12px/1.2 system-ui,-apple-system,sans-serif;cursor:pointer}.${ID}-tile-retry{border-color:rgba(29,155,240,.55);background:rgba(29,155,240,.18);color:#7dd3fc}.${ID}-tile-retry:hover{background:rgba(29,155,240,.32)}.${ID}-tile-open:hover{background:#2f3336}
.${ID}-card.is-compact .${ID}-tile-error,.${ID}-card.is-narrow .${ID}-tile-error{gap:5px;padding:8px 6px 38px;font-size:11px}.${ID}-card.is-compact .${ID}-tile-retry,.${ID}-card.is-compact .${ID}-tile-open,.${ID}-card.is-narrow .${ID}-tile-retry,.${ID}-card.is-narrow .${ID}-tile-open{padding:4px 8px;font-size:11px}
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
.${ID}-like,.${ID}-dl,.${ID}-tg,.${ID}-tag{display:flex;align-items:center;justify-content:center;width:34px;height:34px;padding:0;border:1px solid rgba(255,255,255,.14);border-radius:999px;background:rgba(15,20,25,.78);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);color:#fff;line-height:1;text-decoration:none;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;box-shadow:0 2px 8px rgba(0,0,0,.45);transition:transform .16s ease,background .18s ease,border-color .18s ease,color .18s ease,box-shadow .18s ease}
.${ID}-like{position:absolute;left:6px;bottom:6px;z-index:3;font-size:17px}.${ID}-like:hover:not(:disabled){background:rgba(249,24,128,.2);border-color:rgba(249,24,128,.5);transform:scale(1.05)}.${ID}-like.active{color:#f91880;border-color:rgba(249,24,128,.55);background:rgba(249,24,128,.22);transform:scale(1.04)}.${ID}-like.pending{opacity:.85}.${ID}-like.error{color:#ffd400;border-color:rgba(255,212,0,.55)}.${ID}-like:disabled,.${ID}-dl:disabled,.${ID}-tg:disabled{cursor:wait}
.${ID}-dl{color:#99cbff;border-color:rgba(29,155,240,.38)}.${ID}-dl svg{display:block;width:16px;height:16px}.${ID}-dl:hover:not(:disabled){background:rgba(29,155,240,.28);color:#fff;border-color:rgba(29,155,240,.65);transform:translateY(-1px) scale(1.05);box-shadow:0 4px 14px rgba(29,155,240,.35)}.${ID}-dl:active{transform:scale(.94)}
.${ID}-dl.pending{color:#99cbff;cursor:wait;opacity:.9}.${ID}-dl.pending svg{animation:${ID}-spin .85s linear infinite}
.${ID}-dl.done{background:rgba(0,186,124,.26);border-color:rgba(0,186,124,.6);color:#34d399}
.${ID}-dl.error{background:rgba(244,33,46,.26);border-color:rgba(244,33,46,.6);color:#fb7185}
.${ID}-tag{font-size:14px}.${ID}-tag:hover{background:rgba(255,255,255,.22);border-color:rgba(255,255,255,.32);transform:translateY(-1px) scale(1.05)}
.${ID}-tg{color:#38bdf8;border-color:rgba(56,189,248,.34)}.${ID}-tg svg{display:block;width:16px;height:16px;transform:translate(-0.5px,0.5px)}.${ID}-tg:hover:not(:disabled){background:linear-gradient(135deg,#2aabee,#229ed9);color:#fff;border-color:rgba(255,255,255,.28);transform:translateY(-1px) scale(1.05);box-shadow:0 4px 14px rgba(42,171,238,.45)}.${ID}-tg:active,.${ID}-tag:active,.${ID}-like:active{transform:scale(.94)}
.${ID}-tg.pending{color:#38bdf8;cursor:wait;opacity:.9}.${ID}-tg.pending svg{transform:none;animation:${ID}-spin .85s linear infinite}
.${ID}-tg.done{background:rgba(0,186,124,.26);border-color:rgba(0,186,124,.6);color:#34d399}.${ID}-tg.done svg{transform:none}
.${ID}-tg.error{background:rgba(244,33,46,.26);border-color:rgba(244,33,46,.6);color:#fb7185}
.${ID}-card.is-compact .${ID}-like,.${ID}-card.is-compact .${ID}-dl,.${ID}-card.is-compact .${ID}-tg,.${ID}-card.is-compact .${ID}-tag,.${ID}-card.is-narrow .${ID}-like,.${ID}-card.is-narrow .${ID}-dl,.${ID}-card.is-narrow .${ID}-tg,.${ID}-card.is-narrow .${ID}-tag{width:28px;height:28px}
.${ID}-card.is-compact .${ID}-like{left:5px;bottom:5px;font-size:14px}
.${ID}-card.is-compact .${ID}-tag,.${ID}-card.is-narrow .${ID}-tag{font-size:12px}
.${ID}-card.is-compact .${ID}-dl svg,.${ID}-card.is-narrow .${ID}-dl svg,.${ID}-card.is-compact .${ID}-tg svg,.${ID}-card.is-narrow .${ID}-tg svg{width:14px;height:14px}
.${ID}-card.is-compact .${ID}-actions{right:5px;bottom:5px;gap:4px}
.${ID}-card.is-narrow .${ID}-like{left:4px;bottom:4px;font-size:14px}
.${ID}-card.is-narrow .${ID}-actions{right:4px;bottom:4px;flex-direction:column;gap:4px}
@keyframes ${ID}-spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
#${ID}-lightbox{position:fixed;inset:0;z-index:30;display:none;flex-direction:column;align-items:center;justify-content:center;padding:68px 24px 112px;box-sizing:border-box;background:rgba(14,14,14,.92);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);color:#e5e2e1;font-family:Inter,system-ui,-apple-system,sans-serif;user-select:none}
#${ID}-lightbox.open{display:flex}
#${ID}-lb-pill{position:fixed;top:20px;left:20px;z-index:32;display:flex;align-items:center;gap:10px;padding:8px 14px;border-radius:999px;background:rgba(28,27,27,.86);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border:1px solid rgba(63,72,81,.45);font-size:12px;line-height:16px}
#${ID}-lb-counter{font-weight:600;color:#e5e2e1;letter-spacing:.01em}
#${ID}-lb-sep{width:1px;height:12px;background:rgba(63,72,81,.7)}
#${ID}-lb-res{font-size:11px;font-weight:500;color:#bfc7d3;letter-spacing:.02em}
#${ID}-lb-close{position:fixed;top:20px;right:20px;z-index:32;display:flex;align-items:center;gap:8px;padding:8px 10px 8px 12px;border-radius:999px;background:rgba(28,27,27,.86);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border:1px solid rgba(63,72,81,.45);color:#e5e2e1;cursor:pointer;transition:color .15s ease,border-color .15s ease,transform .15s ease}
#${ID}-lb-close:hover{color:#7bd0ff;border-color:rgba(123,208,255,.45)}#${ID}-lb-close:active{transform:scale(.95)}
#${ID}-lb-close .${ID}-lb-hint{font-size:11px;font-weight:500;color:#bfc7d3}
.${ID}-lb-nav{position:fixed;top:50%;z-index:32;transform:translateY(-50%);width:44px;height:44px;padding:0;border-radius:999px;background:rgba(28,27,27,.86);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border:1px solid rgba(63,72,81,.45);display:flex;align-items:center;justify-content:center;color:#e5e2e1;cursor:pointer;transition:color .15s ease,border-color .15s ease,opacity .15s ease,transform .15s ease}
.${ID}-lb-nav:hover:not(:disabled){color:#7bd0ff;border-color:rgba(123,208,255,.45)}
.${ID}-lb-nav:active:not(:disabled){transform:translateY(-50%) scale(.95)}
.${ID}-lb-nav:disabled{opacity:.28;cursor:default;pointer-events:none}
#${ID}-lb-prev{left:20px}#${ID}-lb-next{right:20px}
#${ID}-lb-stage{display:flex;align-items:center;justify-content:center;max-width:82vw;max-height:calc(100vh - 188px);overflow:hidden;touch-action:pan-y}
#${ID}-lb-img{display:block;max-width:82vw;max-height:calc(100vh - 188px);width:auto;height:auto;object-fit:contain;border-radius:8px;border:1px solid rgba(63,72,81,.32);background:#0e0e0e;cursor:zoom-in;transition:transform .16s ease}
#${ID}-lightbox.is-zoomed #${ID}-lb-stage{max-width:96vw;max-height:calc(100vh - 130px);overflow:auto;align-items:flex-start;justify-content:flex-start;padding:4px;touch-action:pan-x pan-y}
#${ID}-lightbox.is-zoomed #${ID}-lb-img{max-width:none;max-height:none;cursor:zoom-out;border-radius:4px}
#${ID}-lb-bottom{position:fixed;bottom:20px;left:50%;transform:translateX(-50%);z-index:32;display:flex;flex-direction:column;align-items:center;gap:10px;max-width:94vw}
#${ID}-lb-bar{display:flex;align-items:center;gap:8px;padding:8px 12px;border-radius:999px;background:rgba(28,27,27,.88);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border:1px solid rgba(63,72,81,.45);box-shadow:0 8px 28px rgba(0,0,0,.5)}
.${ID}-lb-btn{display:flex;align-items:center;justify-content:center;gap:6px;height:40px;min-width:40px;padding:0;border-radius:999px;border:1px solid transparent;background:transparent;color:#e5e2e1;cursor:pointer;font:600 12px/1 Inter,system-ui,-apple-system,sans-serif;transition:background .15s ease,border-color .15s ease,color .15s ease,transform .15s ease}
.${ID}-lb-btn:hover:not(:disabled){background:rgba(42,42,42,.95)}
.${ID}-lb-btn:active:not(:disabled){transform:scale(.95)}
.${ID}-lb-btn:disabled{cursor:wait;opacity:.8}
#${ID}-lb-like{width:40px;color:#bfc7d3}
#${ID}-lb-like:hover:not(:disabled){color:#ff5693;background:rgba(255,86,147,.14)}
#${ID}-lb-like.active{color:#ff5693;background:rgba(255,86,147,.16);border-color:rgba(255,86,147,.38)}
#${ID}-lb-like.error{color:#ffd400;border-color:rgba(255,212,0,.5)}
#${ID}-lb-dl{padding:0 14px;background:rgba(29,155,240,.16);border-color:rgba(29,155,240,.42);color:#1d9bf0}
#${ID}-lb-dl:hover:not(:disabled){background:rgba(29,155,240,.28);color:#99cbff}
#${ID}-lb-dl .${ID}-lb-key{color:#99cbff;font-size:11px;font-weight:500}
#${ID}-lb-dl.pending svg{animation:${ID}-spin .85s linear infinite}
#${ID}-lb-dl.done{background:rgba(0,186,124,.22);border-color:rgba(0,186,124,.55);color:#34d399}
#${ID}-lb-dl.error{background:rgba(244,33,46,.22);border-color:rgba(244,33,46,.55);color:#fb7185}
#${ID}-lb-tg{width:40px;color:#7bd0ff}
#${ID}-lb-tg.pending svg{animation:${ID}-spin .85s linear infinite}
#${ID}-lb-tg.done{background:rgba(0,186,124,.22);border-color:rgba(0,186,124,.55);color:#34d399}
#${ID}-lb-tg.error{background:rgba(244,33,46,.22);border-color:rgba(244,33,46,.55);color:#fb7185}
#${ID}-lb-open{padding:0 14px;color:#e5e2e1}
#${ID}-lb-open:hover{color:#7bd0ff}
#${ID}-lb-open .${ID}-lb-key{color:#bfc7d3;font-size:11px;font-weight:500}
#${ID}-lb-zoom{width:40px;color:#bfc7d3}
#${ID}-lb-zoom[aria-pressed="true"]{background:rgba(29,155,240,.28);border-color:rgba(153,203,255,.55);color:#99cbff}
#${ID}-lb-legend{margin:0;font-size:11px;line-height:14px;font-weight:500;color:rgba(191,199,211,.8);letter-spacing:.02em;text-align:center;white-space:nowrap}
#${ID}-toast{position:absolute;left:50%;bottom:22px;z-index:40;transform:translate(-50%,12px);max-width:min(90vw,420px);padding:9px 16px;border-radius:999px;background:rgba(22,24,28,.94);border:1px solid rgba(255,255,255,.14);color:#e7e9ea;font:600 13px/1.35 system-ui,-apple-system,sans-serif;text-align:center;box-shadow:0 6px 22px rgba(0,0,0,.55);opacity:0;pointer-events:none;transition:opacity .18s ease,transform .18s ease}#${ID}-toast.show{opacity:1;transform:translate(-50%,0)}#${ID}-toast.ok{border-color:rgba(0,186,124,.55);color:#6ee7b7}#${ID}-toast.err{border-color:rgba(244,33,46,.55);color:#fda4af}
@media (max-width:600px){#${ID}-bar{flex-basis:52px;padding:0 10px;gap:7px}#${ID}-viewport{padding:8px 8px 20px}#${ID}-grid,.${ID}-row{gap:8px}#${ID}-count{font-size:12px}#${ID}-bar button{padding:7px 9px}.${ID}-like,.${ID}-dl,.${ID}-tg,.${ID}-tag{width:32px;height:32px}.${ID}-card.is-compact .${ID}-like,.${ID}-card.is-compact .${ID}-dl,.${ID}-card.is-compact .${ID}-tg,.${ID}-card.is-compact .${ID}-tag,.${ID}-card.is-narrow .${ID}-like,.${ID}-card.is-narrow .${ID}-dl,.${ID}-card.is-narrow .${ID}-tg,.${ID}-card.is-narrow .${ID}-tag{width:26px;height:26px}.${ID}-actions{gap:4px}#${ID}-lb-pill{top:12px;left:12px;padding:6px 10px}#${ID}-lb-close{top:12px;right:12px}.${ID}-lb-nav{width:36px;height:36px}#${ID}-lb-prev{left:10px}#${ID}-lb-next{right:10px}#${ID}-lb-stage,#${ID}-lb-img{max-width:92vw}#${ID}-lb-legend{display:none}}
`;

  const launch = document.createElement('button'); launch.id = ID + '-button'; launch.textContent = '图片瀑布流';
  const panel = document.createElement('section'); panel.id = ID + '-panel';
  panel.innerHTML = `<div id="${ID}-bar"><strong>图片瀑布流</strong><span id="${ID}-count">0 张</span><button class="auto" type="button">自动加载</button><button class="clear" type="button">清空</button><button class="close" type="button">关闭</button></div><div id="${ID}-viewport"><div id="${ID}-empty" hidden><h2>暂未收集到图片</h2><p>当前页面尚未加载包含图片的推文，可重新扫描当前时间线或启动自动加载。</p><div class="${ID}-empty-actions"><button class="rescan" type="button">重新扫描</button><button class="empty-auto" type="button">开始自动加载</button></div></div><main id="${ID}-grid"></main></div><div id="${ID}-lightbox" role="dialog" aria-modal="true" aria-label="原图预览" aria-hidden="true" tabindex="-1"><div id="${ID}-lb-pill"><span id="${ID}-lb-counter">0 / 0</span><span id="${ID}-lb-sep" aria-hidden="true"></span><span id="${ID}-lb-res">原图</span></div><button id="${ID}-lb-close" type="button" aria-label="关闭"><span class="${ID}-lb-hint">Esc</span>${ICON_CLOSE}</button><button id="${ID}-lb-prev" class="${ID}-lb-nav" type="button" aria-label="上一张">${ICON_CHEVRON_LEFT}</button><button id="${ID}-lb-next" class="${ID}-lb-nav" type="button" aria-label="下一张">${ICON_CHEVRON_RIGHT}</button><div id="${ID}-lb-stage"><img id="${ID}-lb-img" alt="原图预览"></div><div id="${ID}-lb-bottom"><div id="${ID}-lb-bar"><button id="${ID}-lb-like" class="${ID}-lb-btn" type="button" aria-label="喜欢" title="喜欢 (L)">${ICON_HEART_OUTLINE}</button><button id="${ID}-lb-dl" class="${ID}-lb-btn" type="button" aria-label="下载原图" title="下载原图 (D)">${ICON_DOWNLOAD}<span class="${ID}-lb-key">D</span></button><button id="${ID}-lb-tg" class="${ID}-lb-btn" type="button" aria-label="推送到 Telegram" title="推送到 Telegram">${ICON_TG_PLANE}</button><button id="${ID}-lb-zoom" class="${ID}-lb-btn" type="button" aria-label="缩放" aria-pressed="false" title="缩放 (Z / Space)">${ICON_ZOOM_IN}</button><button id="${ID}-lb-open" class="${ID}-lb-btn" type="button" aria-label="打开原推文" title="打开原推文 (O)">${ICON_OPEN_EXTERNAL}<span class="${ID}-lb-key">O</span></button></div><p id="${ID}-lb-legend">← → 切换 · Z 缩放 · D 下载原图 · L 喜欢 · O 原推文 · Esc 关闭</p></div></div><div id="${ID}-toast" role="status" aria-live="polite"></div>`;
  shadowRoot.append(style, launch, panel);
  document.body.append(host);
  const grid = panel.querySelector('#' + ID + '-grid');
  const emptyEl = panel.querySelector('#' + ID + '-empty');
  const rescanButton = panel.querySelector('#' + ID + '-empty .rescan');
  const emptyAutoButton = panel.querySelector('#' + ID + '-empty .empty-auto');
  const counter = panel.querySelector('#' + ID + '-count');
  const autoButton = panel.querySelector('.auto');
  const clearButton = panel.querySelector('.clear');
  const toastEl = panel.querySelector('#' + ID + '-toast');
  const lightboxEl = panel.querySelector('#' + ID + '-lightbox');
  const lbCounterEl = panel.querySelector('#' + ID + '-lb-counter');
  const lbResEl = panel.querySelector('#' + ID + '-lb-res');
  const lbCloseBtn = panel.querySelector('#' + ID + '-lb-close');
  const lbPrevBtn = panel.querySelector('#' + ID + '-lb-prev');
  const lbNextBtn = panel.querySelector('#' + ID + '-lb-next');
  const lbStageEl = panel.querySelector('#' + ID + '-lb-stage');
  const lbImgEl = panel.querySelector('#' + ID + '-lb-img');
  const lbLikeBtn = panel.querySelector('#' + ID + '-lb-like');
  const lbDlBtn = panel.querySelector('#' + ID + '-lb-dl');
  const lbTgBtn = panel.querySelector('#' + ID + '-lb-tg');
  const lbZoomBtn = panel.querySelector('#' + ID + '-lb-zoom');
  const lbOpenBtn = panel.querySelector('#' + ID + '-lb-open');
  lbLikeBtn.dataset.iconMode = 'svg';

  const mediaURL = url => url.replace(/([?&])name=[^&]*/i, '$1name=large');
  function parseMediaUrl(value) {
    if (!value) return null;
    try {
      const url = new URL(value, location.href);
      if (url.hostname !== MEDIA_HOST || !url.pathname.startsWith(MEDIA_PATH)) return null;
      return url;
    } catch (_) { return null; }
  }
  function mediaId(url) {
    const id = url.pathname.slice(MEDIA_PATH.length).split('.')[0];
    return id || null;
  }
  function declaredMediaFormat(url) {
    const param = (url.searchParams.get('format') || '').toLowerCase();
    if (param) return param;
    const extMatch = url.pathname.match(/\.([a-z0-9]+)$/i);
    return extMatch ? extMatch[1].toLowerCase() : '';
  }
  function buildOriginalMediaUrl(url, format) {
    const next = new URL(url.href);
    next.searchParams.set('format', format);
    next.searchParams.set('name', ORIGINAL_NAME);
    return next.href;
  }
  function probeHeadOk(url) {
    if (typeof GM_xmlhttpRequest === 'function') {
      return new Promise(resolve => {
        try {
          GM_xmlhttpRequest({
            method: 'HEAD',
            url,
            timeout: 8000,
            onload(res) { resolve(res.status >= 200 && res.status < 300); },
            onerror() { resolve(false); },
            ontimeout() { resolve(false); },
          });
        } catch (_) { resolve(false); }
      });
    }
    if (typeof fetch === 'function') {
      return fetch(url, {method: 'HEAD', mode: 'cors', credentials: 'omit'})
        .then(res => !!res.ok)
        .catch(() => false);
    }
    return Promise.resolve(false);
  }
  function probeOriginalFormat(id) {
    if (!resolvedFormats.has(id)) {
      const promise = Promise.all(
        PROBE_ORDER.map(format => {
          const probe = new URL(`https://${MEDIA_HOST}${MEDIA_PATH}${id}`);
          probe.searchParams.set('format', format);
          probe.searchParams.set('name', ORIGINAL_NAME);
          return probeHeadOk(probe.href).then(ok => (ok ? format : null));
        })
      ).then(results => {
        const found = results.find(Boolean) || 'jpg';
        resolvedFormats.set(id, found);
        return found;
      });
      resolvedFormats.set(id, promise);
    }
    return Promise.resolve(resolvedFormats.get(id));
  }
  async function resolveOriginalUrl(photo) {
    if (photo.resolvedOrigUrl) return photo.resolvedOrigUrl;
    if (photo.origUrl) {
      const parsedOrig = parseMediaUrl(photo.origUrl);
      if (parsedOrig) {
        const fmt = declaredMediaFormat(parsedOrig);
        if (NATIVE_FORMATS.has(fmt)) {
          photo.resolvedOrigUrl = photo.origUrl;
          return photo.resolvedOrigUrl;
        }
      }
    }
    const baseUrl = parseMediaUrl(photo.rawSrc || photo.src);
    if (!baseUrl) return photo.src;
    const id = mediaId(baseUrl);
    if (!id) return photo.src;
    const declared = declaredMediaFormat(baseUrl);
    if (NATIVE_FORMATS.has(declared)) {
      photo.resolvedOrigUrl = buildOriginalMediaUrl(baseUrl, declared === 'jpeg' ? 'jpg' : declared);
      return photo.resolvedOrigUrl;
    }
    const format = await probeOriginalFormat(id);
    photo.resolvedOrigUrl = buildOriginalMediaUrl(baseUrl, format || 'jpg');
    return photo.resolvedOrigUrl;
  }
  function extractHandle(href) {
    try {
      const url = new URL(href, location.href);
      const match = url.pathname.match(/^\/([^/]+)\/status\/\d+/);
      if (!match || match[1] === 'i') return 'x';
      return match[1].replace(/[^a-zA-Z0-9_-]/g, '') || 'x';
    } catch (_) { return 'x'; }
  }
  function extensionFromUrlOrMime(url, mimeType) {
    const parsed = parseMediaUrl(url);
    if (parsed) {
      const fmt = declaredMediaFormat(parsed);
      if (fmt === 'jpeg') return 'jpg';
      if (fmt) return fmt;
    }
    if (mimeType) {
      const m = String(mimeType).toLowerCase();
      if (m.includes('png')) return 'png';
      if (m.includes('webp')) return 'webp';
      if (m.includes('gif')) return 'gif';
      if (m.includes('jpeg') || m.includes('jpg')) return 'jpg';
    }
    return 'jpg';
  }
  function buildDownloadFilename(group, photo, indexInGroup, resolvedUrl, mimeType) {
    const handle = photo.handle || group.handle || extractHandle(photo.href || group.href);
    const tweetId = group.id || photo.id || 'media';
    const index = photo.photoIndex > 0 ? photo.photoIndex : (indexInGroup + 1);
    const ext = extensionFromUrlOrMime(resolvedUrl, mimeType);
    return `${handle}_${tweetId}_${index}.${ext}`;
  }
  function fetchOriginalBlob(url) {
    return new Promise((resolve, reject) => {
      if (typeof GM_xmlhttpRequest !== 'function') {
        reject(new Error('GM_xmlhttpRequest 不可用'));
        return;
      }
      GM_xmlhttpRequest({
        method: 'GET',
        url,
        responseType: 'blob',
        timeout: 30000,
        onload(res) {
          if (res.status >= 200 && res.status < 300) {
            const payload = res.response;
            if (payload instanceof Blob) resolve(payload);
            else if (payload != null) resolve(new Blob([payload]));
            else reject(new Error('原图响应为空'));
          } else {
            reject(new Error(`HTTP ${res.status}`));
          }
        },
        onerror() { reject(new Error('原图下载网络失败')); },
        ontimeout() { reject(new Error('原图下载超时（30s）')); },
      });
    });
  }
  function triggerBlobDownload(blob, filename) {
    const urlApi = typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' ? URL : pageWindow.URL;
    if (!urlApi || typeof urlApi.createObjectURL !== 'function') {
      throw new Error('URL.createObjectURL 不可用');
    }
    const objectUrl = urlApi.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    link.style.display = 'none';
    panel.append(link);
    link.click();
    link.remove();
    setTimeout(() => {
      try { urlApi.revokeObjectURL(objectUrl); } catch (_) {}
    }, 10000);
  }
  async function downloadSinglePhoto(group, photo, indexInGroup) {
    const origUrl = await resolveOriginalUrl(photo);
    const blob = await fetchOriginalBlob(origUrl);
    const filename = buildDownloadFilename(group, photo, indexInGroup, origUrl, blob.type);
    triggerBlobDownload(blob, filename);
    return filename;
  }
  async function downloadGroup(group, dlButton, event) {
    if (event) { event.preventDefault(); event.stopPropagation(); }
    if (!group || !group.photos.length) return;
    if (dlButton && (dlButton.disabled || dlButton.classList.contains('pending'))) return;
    const total = group.photos.length;
    if (dlButton) {
      dlButton.disabled = true;
      dlButton.classList.remove('error', 'done');
      dlButton.classList.add('pending');
      dlButton.innerHTML = ICON_TG_LOADING;
      dlButton.title = total > 1 ? `正在下载原图 (0/${total})...` : '正在下载原图...';
    }
    try {
      let lastFilename = '';
      for (let i = 0; i < total; i++) {
        if (total > 1) {
          showToast(`正在下载原图 (${i + 1}/${total})…`);
          if (dlButton) dlButton.title = `正在下载原图 (${i + 1}/${total})...`;
        } else {
          showToast('正在下载原图…');
        }
        lastFilename = await downloadSinglePhoto(group, group.photos[i], i);
      }
      if (dlButton) {
        dlButton.classList.remove('pending');
        dlButton.classList.add('done');
        dlButton.innerHTML = ICON_TG_DONE;
        dlButton.title = total > 1 ? `已下载 ${total} 张原图` : `已下载 ${lastFilename}`;
        setTimeout(() => {
          dlButton.classList.remove('done');
          dlButton.innerHTML = ICON_DOWNLOAD;
          dlButton.title = total > 1 ? `下载全部原图 (${total} 张)` : '下载原图';
        }, 2000);
      }
      showToast(total > 1 ? `已下载 ${total} 张原图` : `已下载 ${lastFilename}`, 'ok');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (dlButton) {
        dlButton.classList.remove('pending');
        dlButton.classList.add('error');
        dlButton.innerHTML = ICON_DOWNLOAD;
        dlButton.title = `下载失败：${msg}`;
        setTimeout(() => dlButton.classList.remove('error'), 2200);
      }
      showToast(`下载失败：${msg}`, 'err');
    } finally {
      if (dlButton) dlButton.disabled = false;
    }
  }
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
  function syncEmptyState() {
    const isEmpty = groups.size === 0;
    emptyEl.hidden = !isEmpty;
    grid.hidden = isEmpty;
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
      const match = url.pathname.match(/^\/(i\/web|[^/]+)\/status\/(\d{5,25})(?:\/photo\/(\d+))?\/?$/);
      if (!match) return null;
      const handle = match[1] === 'i/web' ? 'x' : (match[1].replace(/[^a-zA-Z0-9_-]/g, '') || 'x');
      return {id: match[2], handle, href: url.href, photo: !!match[3], photoIndex: match[3] ? Number(match[3]) : 0};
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
  function currentArticle(id) {
    for (const article of document.querySelectorAll('article')) {
      if (mainStatus(article)?.id === id) return article;
    }
    return null;
  }
  function isArticleLiked(article) {
    return !!(article && [...article.querySelectorAll('[data-testid="unlike"], [data-engagement-action="like"] button[aria-pressed="true"]')].some(button =>
      button.closest('article') === article && !inQuote(button, article)));
  }
  function isTweetLikedInDom(id) {
    return isArticleLiked(currentArticle(id));
  }
  function applyLikeButtonState(btn, isLiked) {
    if (!btn) return;
    btn.classList.remove('pending', 'error');
    btn.classList.toggle('active', !!isLiked);
    if (btn.dataset.iconMode === 'svg') {
      btn.innerHTML = isLiked ? ICON_HEART_FILLED : ICON_HEART_OUTLINE;
      btn.title = isLiked ? '已喜欢' : '喜欢 (L)';
    } else {
      btn.textContent = isLiked ? '♥' : '♡';
      btn.title = isLiked ? '已喜欢' : '喜欢';
    }
  }
  function syncLikeState(id) {
    const isLiked = likedTweetIds.has(id);
    const group = groups.get(id);
    if (group && group.likeBtn) applyLikeButtonState(group.likeBtn, isLiked);
    for (const btn of grid.querySelectorAll(`.${ID}-like`)) {
      if (btn.dataset.tweetId === id) applyLikeButtonState(btn, isLiked);
    }
    if (lightboxOpen) {
      const active = activeLightboxItem();
      if (active && active.group.id === id) applyLikeButtonState(lbLikeBtn, isLiked);
    }
  }
  async function like(entry, likeButton, event) {
    if (event) { event.preventDefault(); event.stopPropagation(); }
    if (!entry || !likeButton) return;
    if (likeButton.disabled || likeButton.classList.contains('active')) return;
    const id = statusInfo(entry.href)?.id;
    if (!id) return;
    if (likedTweetIds.has(id)) { syncLikeState(id); return; }
    likeButton.disabled = true; likeButton.classList.remove('error'); likeButton.classList.add('pending');
    if (likeButton.dataset.iconMode === 'svg') likeButton.innerHTML = ICON_TG_LOADING;
    else likeButton.textContent = '…';
    likeButton.title = '正在喜欢';
    let synced = false;
    let lastError = '';
    try {
      const action = pageWindow.__X_IMAGE_WATERFALL_ACTION__;
      if (!action || typeof action.like !== 'function') throw new Error('Like adapter unavailable');
      const result = await action.like(id);
      synced = !!(result && result.ok);
      if (!synced) lastError = result && result.error ? String(result.error) : '喜欢请求未成功';
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
    if (!synced) {
      const button = currentLikeButton(id);
      if (button) { button.click(); synced = true; }
      else if (isTweetLikedInDom(id)) { synced = true; }
    }
    likeButton.classList.remove('pending'); likeButton.disabled = false;
    if (synced) {
      likedTweetIds.add(id);
      syncLikeState(id);
    } else {
      const reason = lastError || '未能同步喜欢';
      likeButton.classList.add('error');
      if (likeButton.dataset.iconMode === 'svg') likeButton.innerHTML = ICON_HEART_OUTLINE;
      else likeButton.textContent = '♡';
      likeButton.title = `喜欢失败：${reason}`;
      showToast(`喜欢失败：${reason}`, 'err');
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
  function applyTgIdle(tgButton) {
    tgButton.classList.remove('pending', 'error', 'done');
    tgButton.innerHTML = ICON_TG_PLANE;
    tgButton.title = '发送到 Telegram Bot';
  }
  function applyTgDone(tgButton, tweetUrl) {
    tgButton.classList.remove('pending', 'error');
    tgButton.classList.add('done');
    tgButton.innerHTML = ICON_TG_DONE;
    tgButton.title = tweetUrl ? `已推送至 Telegram Bot：${tweetUrl}` : '已推送至 Telegram Bot';
  }
  function syncTgState(id, tweetUrl) {
    const isSent = sentTweetIds.has(id);
    for (const btn of grid.querySelectorAll(`.${ID}-tg`)) {
      if (btn.dataset.tweetId === id) {
        if (isSent) applyTgDone(btn, tweetUrl);
        else applyTgIdle(btn);
      }
    }
    if (lightboxOpen) {
      const active = activeLightboxItem();
      if (active && active.group.id === id) {
        if (isSent) applyTgDone(lbTgBtn, tweetUrl);
        else applyTgIdle(lbTgBtn);
      }
    }
  }
  async function sendToTelegram(entry, tgButton, event) {
    if (event) { event.preventDefault(); event.stopPropagation(); }
    if (!entry || !tgButton) return;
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
      if (info) {
        sentTweetIds.add(info.id);
        syncTgState(info.id, tweetUrl);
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
  function retryMediaURL(src, attempt) {
    try {
      const url = new URL(src, location.href);
      url.searchParams.set('_wf_retry', String(attempt));
      return url.href;
    } catch (_) {
      return src;
    }
  }
  function orderedGalleryPhotos() {
    const list = [];
    const seen = new Set();
    for (const row of rows) {
      for (const group of row.groups) {
        group.photos.forEach((photo, idxInGroup) => {
          if (seen.has(photo.key)) return;
          seen.add(photo.key);
          list.push({group, photo, idxInGroup});
        });
      }
    }
    if (!list.length) {
      for (const group of groups.values()) {
        group.photos.forEach((photo, idxInGroup) => {
          if (seen.has(photo.key)) return;
          seen.add(photo.key);
          list.push({group, photo, idxInGroup});
        });
      }
    }
    return list;
  }
  function activeLightboxItem() {
    if (!lightboxOpen || !lightboxPhotoKey) return null;
    const list = orderedGalleryPhotos();
    const index = list.findIndex(item => item.photo.key === lightboxPhotoKey);
    if (index === -1) return null;
    return {...list[index], index, total: list.length, list};
  }
  function setLightboxZoom(next) {
    lightboxZoomed = !!next;
    lightboxEl.classList.toggle('is-zoomed', lightboxZoomed);
    lbZoomBtn.setAttribute('aria-pressed', lightboxZoomed ? 'true' : 'false');
    lbZoomBtn.innerHTML = lightboxZoomed ? ICON_ZOOM_OUT : ICON_ZOOM_IN;
    lbZoomBtn.title = lightboxZoomed ? '适应屏幕 (Z / Space)' : '缩放 (Z / Space)';
    if (lightboxZoomed) {
      const stageW = lbStageEl.clientWidth || 0;
      const stageH = lbStageEl.clientHeight || 0;
      const natW = lbImgEl.naturalWidth || 0;
      const natH = lbImgEl.naturalHeight || 0;
      if (natW > stageW || natH > stageH) {
        lbImgEl.style.width = '';
        lbImgEl.style.height = '';
      } else {
        const baseW = lbImgEl.clientWidth || natW;
        lbImgEl.style.width = baseW ? `${Math.round(baseW * 1.5)}px` : '150%';
        lbImgEl.style.height = 'auto';
      }
    } else {
      lbImgEl.style.width = '';
      lbImgEl.style.height = '';
      lbStageEl.scrollTop = 0;
      lbStageEl.scrollLeft = 0;
    }
  }
  function renderLightboxItem(item) {
    if (!item) { closeLightbox(); return; }
    const {group, photo, index, total} = item;
    const seq = ++lightboxRenderSeq;
    lightboxPhotoKey = photo.key;
    setLightboxZoom(false);
    lbCounterEl.textContent = `${index + 1} / ${total}`;
    lbResEl.textContent = '原图加载中…';
    lbPrevBtn.disabled = index <= 0;
    lbNextBtn.disabled = index >= total - 1;
    applyLikeButtonState(lbLikeBtn, likedTweetIds.has(group.id));
    if (sentTweetIds.has(group.id)) applyTgDone(lbTgBtn, canonicalTweetUrl(group.href));
    else applyTgIdle(lbTgBtn);
    lbDlBtn.disabled = false;
    lbDlBtn.classList.remove('pending', 'done', 'error');
    lbDlBtn.innerHTML = `${ICON_DOWNLOAD}<span class="${ID}-lb-key">D</span>`;
    lbDlBtn.title = '下载原图 (D)';

    lbImgEl.onload = () => {
      if (seq !== lightboxRenderSeq) return;
      if (lbImgEl.naturalWidth && lbImgEl.naturalHeight) {
        lbResEl.textContent = `原图 ${lbImgEl.naturalWidth}×${lbImgEl.naturalHeight}`;
      } else {
        lbResEl.textContent = '原图';
      }
    };
    lbImgEl.onerror = () => {
      if (seq !== lightboxRenderSeq) return;
      if (lbImgEl.src !== photo.src) {
        lbImgEl.src = photo.src;
        lbResEl.textContent = '预览图';
      }
    };
    lbImgEl.src = photo.resolvedOrigUrl || photo.origUrl || photo.src;

    resolveOriginalUrl(photo).then(origUrl => {
      if (seq !== lightboxRenderSeq || !lightboxOpen) return;
      if (origUrl && lbImgEl.src !== origUrl) {
        lbImgEl.src = origUrl;
      } else if (lbImgEl.complete && lbImgEl.naturalWidth && lbImgEl.naturalHeight) {
        lbResEl.textContent = `原图 ${lbImgEl.naturalWidth}×${lbImgEl.naturalHeight}`;
      } else {
        lbResEl.textContent = '原图';
      }
    });
  }
  function openLightboxByPhoto(photo, triggerEl) {
    if (!photo) return;
    const list = orderedGalleryPhotos();
    const index = list.findIndex(item => item.photo.key === photo.key);
    if (index === -1) return;
    lightboxTriggerEl = triggerEl || photo.tileEl || null;
    lightboxOpen = true;
    lightboxEl.classList.add('open');
    lightboxEl.setAttribute('aria-hidden', 'false');
    renderLightboxItem({...list[index], index, total: list.length, list});
    if (typeof lightboxEl.focus === 'function') lightboxEl.focus({preventScroll: true});
  }
  function closeLightbox({restoreFocus = true} = {}) {
    if (!lightboxOpen) return;
    const trigger = lightboxTriggerEl;
    const activeTile = activeLightboxItem()?.photo?.tileEl || null;
    lightboxOpen = false;
    lightboxPhotoKey = null;
    lightboxTriggerEl = null;
    lightboxRenderSeq++;
    setLightboxZoom(false);
    lightboxEl.classList.remove('open');
    lightboxEl.setAttribute('aria-hidden', 'true');
    lbImgEl.onload = null;
    lbImgEl.onerror = null;
    lbImgEl.removeAttribute('src');
    if (restoreFocus) {
      const target = (trigger && trigger.isConnected) ? trigger : (activeTile && activeTile.isConnected ? activeTile : null);
      if (target && typeof target.focus === 'function') target.focus({preventScroll: true});
    }
  }
  function stepLightbox(delta) {
    const current = activeLightboxItem();
    if (!current) return;
    const nextIndex = current.index + delta;
    if (nextIndex < 0 || nextIndex >= current.total) return;
    renderLightboxItem({...current.list[nextIndex], index: nextIndex, total: current.total, list: current.list});
  }
  async function downloadActiveLightboxPhoto(event) {
    if (event) { event.preventDefault(); event.stopPropagation(); }
    const current = activeLightboxItem();
    if (!current) return;
    if (lbDlBtn.disabled || lbDlBtn.classList.contains('pending')) return;
    lbDlBtn.disabled = true;
    lbDlBtn.classList.remove('error', 'done');
    lbDlBtn.classList.add('pending');
    lbDlBtn.innerHTML = `${ICON_TG_LOADING}<span class="${ID}-lb-key">D</span>`;
    showToast('正在下载原图…');
    try {
      const filename = await downloadSinglePhoto(current.group, current.photo, current.idxInGroup);
      lbDlBtn.classList.remove('pending');
      lbDlBtn.classList.add('done');
      lbDlBtn.innerHTML = `${ICON_TG_DONE}<span class="${ID}-lb-key">D</span>`;
      showToast(`已下载 ${filename}`, 'ok');
      setTimeout(() => {
        lbDlBtn.classList.remove('done');
        lbDlBtn.innerHTML = `${ICON_DOWNLOAD}<span class="${ID}-lb-key">D</span>`;
      }, 2000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      lbDlBtn.classList.remove('pending');
      lbDlBtn.classList.add('error');
      lbDlBtn.innerHTML = `${ICON_DOWNLOAD}<span class="${ID}-lb-key">D</span>`;
      setTimeout(() => lbDlBtn.classList.remove('error'), 2200);
      showToast(`下载失败：${msg}`, 'err');
    } finally {
      lbDlBtn.disabled = false;
    }
  }

  lbCloseBtn.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); closeLightbox(); });
  lbPrevBtn.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); stepLightbox(-1); });
  lbNextBtn.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); stepLightbox(1); });
  lbZoomBtn.addEventListener('click', event => {
    event.preventDefault(); event.stopPropagation();
    setLightboxZoom(!lightboxZoomed);
  });
  lbImgEl.addEventListener('click', event => {
    event.preventDefault(); event.stopPropagation();
    setLightboxZoom(!lightboxZoomed);
  });
  lightboxEl.addEventListener('click', event => {
    if (event.target === lightboxEl || event.target === lbStageEl) closeLightbox();
  });
  lbStageEl.addEventListener('touchstart', event => {
    if (!lightboxOpen || lightboxZoomed || event.touches.length !== 1) { touchTracking = false; return; }
    touchTracking = true;
    touchStartX = event.touches[0].clientX;
    touchStartY = event.touches[0].clientY;
  }, {passive: true});
  lbStageEl.addEventListener('touchend', event => {
    if (!touchTracking || !lightboxOpen || lightboxZoomed || !event.changedTouches.length) { touchTracking = false; return; }
    touchTracking = false;
    const dx = event.changedTouches[0].clientX - touchStartX;
    const dy = event.changedTouches[0].clientY - touchStartY;
    if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      stepLightbox(dx < 0 ? 1 : -1);
    }
  }, {passive: true});
  lbLikeBtn.addEventListener('click', event => {
    const current = activeLightboxItem();
    if (current) like(current.group, lbLikeBtn, event);
  });
  lbDlBtn.addEventListener('click', event => downloadActiveLightboxPhoto(event));
  lbTgBtn.addEventListener('click', event => {
    const current = activeLightboxItem();
    if (current) sendToTelegram(current.group, lbTgBtn, event);
  });
  lbOpenBtn.addEventListener('click', event => {
    event.preventDefault(); event.stopPropagation();
    const current = activeLightboxItem();
    if (current) GM_openInTab(current.photo.href || current.group.href, {active: true, setParent: true});
  });
  function createPhotoTile(group, photo) {
    const tile = document.createElement('div');
    tile.className = ID + '-tile';
    tile.tabIndex = 0;
    tile.setAttribute('role', 'button');
    tile.setAttribute('aria-label', '查看大图');
    let retryCount = 0;
    const image = new Image();
    image.loading = 'lazy';
    image.src = photo.src;
    image.alt = '时间线图片';

    const errorBox = document.createElement('div');
    errorBox.className = ID + '-tile-error';
    errorBox.hidden = true;
    const errorMsg = document.createElement('span');
    errorMsg.className = ID + '-tile-error-msg';
    errorMsg.textContent = '图片加载失败';
    const errorActions = document.createElement('div');
    errorActions.className = ID + '-tile-error-actions';
    const retryBtn = document.createElement('button');
    retryBtn.className = ID + '-tile-retry';
    retryBtn.type = 'button';
    retryBtn.textContent = '重试';
    retryBtn.addEventListener('click', event => {
      event.preventDefault(); event.stopPropagation();
      tile.classList.remove('is-error');
      errorBox.hidden = true;
      retryCount += 1;
      image.src = retryMediaURL(photo.src, retryCount);
    });
    const openBtn = document.createElement('button');
    openBtn.className = ID + '-tile-open';
    openBtn.type = 'button';
    openBtn.textContent = '打开原推文';
    openBtn.addEventListener('click', event => {
      event.preventDefault(); event.stopPropagation();
      GM_openInTab(photo.href || group.href, {active: true, setParent: true});
    });
    errorActions.append(retryBtn, openBtn);
    errorBox.append(errorMsg, errorActions);

    image.onload = () => {
      tile.classList.remove('is-error');
      errorBox.hidden = true;
      if (!image.naturalWidth || !image.naturalHeight) return;
      const next = image.naturalWidth / image.naturalHeight;
      const prev = Number(photo.ratio);
      if (prev > 0 && Math.abs(next - prev) <= 0.02) return;
      photo.ratio = next;
      if (group.row) reconcileRow(group.row);
    };
    image.onerror = () => {
      tile.classList.add('is-error');
      errorBox.hidden = false;
    };
    tile.addEventListener('click', event => {
      if (tile.classList.contains('is-error') || (event.target && event.target.closest && event.target.closest('.' + ID + '-tile-error'))) return;
      event.preventDefault(); event.stopPropagation();
      openLightboxByPhoto(photo, tile);
    });
    tile.addEventListener('keydown', event => {
      if (event.key !== 'Enter' && event.key !== ' ' && event.code !== 'Space') return;
      if (tile.classList.contains('is-error') || (event.target && event.target.closest && event.target.closest('.' + ID + '-tile-error'))) return;
      event.preventDefault(); event.stopPropagation();
      openLightboxByPhoto(photo, tile);
    });
    tile.append(image, errorBox);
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
    likeButton.dataset.tweetId = group.id;
    applyLikeButtonState(likeButton, likedTweetIds.has(group.id));
    likeButton.addEventListener('click', event => like(group, likeButton, event));

    const dlButton = document.createElement('button');
    dlButton.className = ID + '-dl';
    dlButton.type = 'button';
    dlButton.dataset.tweetId = group.id;
    dlButton.setAttribute('aria-label', '下载原图');
    dlButton.innerHTML = ICON_DOWNLOAD;
    dlButton.title = group.photos.length > 1 ? `下载全部原图 (${group.photos.length} 张)` : '下载原图';
    dlButton.addEventListener('click', event => downloadGroup(group, dlButton, event));

    const tgButton = document.createElement('button');
    tgButton.className = ID + '-tg';
    tgButton.type = 'button';
    tgButton.dataset.tweetId = group.id;
    tgButton.setAttribute('aria-label', '发送到 Telegram Bot');
    if (sentTweetIds.has(group.id)) applyTgDone(tgButton, canonicalTweetUrl(group.href));
    else applyTgIdle(tgButton);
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
    actions.append(dlButton, tgButton, tag);

    card.append(strip, prevBtn, nextBtn, badge, likeButton, actions);
    group.cardEl = card;
    group.stripEl = strip;
    group.prevBtn = prevBtn;
    group.nextBtn = nextBtn;
    group.badgeEl = badge;
    group.likeBtn = likeButton;
    group.dlBtn = dlButton;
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
    syncEmptyState();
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
      group.dlBtn = null;
      group.tgBtn = null;
      for (const p of group.photos) p.tileEl = null;
    }
    mountNew();
    syncEmptyState();
  }
  function clearCollection() {
    closeLightbox({restoreFocus: false});
    stopAuto();
    items.clear();
    groups.clear();
    collectedImages = new WeakSet();
    collectedImageSrc = new WeakMap();
    rows = [];
    previousCount = 0;
    idleRounds = 0;
    grid.replaceChildren();
    syncEmptyState();
    setCount();
    const added = scan();
    showToast(added > 0 ? `已清空并重新扫描到 ${added} 张图片` : '已清空当前收集的图片', 'info');
  }
  function readAnchorOrigUrl(image, src) {
    const link = image.closest('a[data-x-orig-image-url]');
    if (!link) return null;
    const orig = link.getAttribute('data-x-orig-image-url');
    const parsedOrig = parseMediaUrl(orig);
    const parsedSrc = parseMediaUrl(src);
    if (!parsedOrig || !parsedSrc) return null;
    return mediaId(parsedOrig) === mediaId(parsedSrc) ? parsedOrig.href : null;
  }
  function scan() {
    if (items.size >= maxItems) return 0;
    let added = 0;
    for (const article of document.querySelectorAll('article')) {
      if (isArticleLiked(article)) {
        const main = mainStatus(article);
        if (main) {
          likedTweetIds.add(main.id);
          const existingGroup = groups.get(main.id);
          if (existingGroup && existingGroup.likeBtn && !existingGroup.likeBtn.classList.contains('active')) {
            applyLikeButtonState(existingGroup.likeBtn, true);
          }
        }
      }
      if (items.size >= maxItems) break;
      for (const image of article.querySelectorAll('img')) {
        if (items.size >= maxItems) break;
        const src = image.currentSrc || image.src || '';
        if (collectedImages.has(image) && collectedImageSrc.get(image) === src) continue;
        if (!/^https:\/\/pbs\.twimg\.com\/media\//.test(src)) continue;
        const key = src.replace(/([?&])name=[^&]*/i, '');
        if (items.has(key)) {
          const existing = items.get(key);
          if (existing && !existing.origUrl) {
            const origUrl = readAnchorOrigUrl(image, src);
            if (origUrl) existing.origUrl = origUrl;
          }
          collectedImages.add(image);
          collectedImageSrc.set(image, src);
          continue;
        }
        const source = imageStatus(image, article);
        if (!source) continue;
        const href = source.href;
        const origUrl = readAnchorOrigUrl(image, src);
        const ratio = detectImageRatio(image, article);
        const photo = {
          key,
          src: mediaURL(src),
          rawSrc: src,
          origUrl,
          resolvedOrigUrl: null,
          href,
          id: source.id,
          handle: source.handle,
          photoIndex: source.photoIndex,
          seq: ++photoSeq,
          ratio,
          tileEl: null
        };
        items.set(key, photo);
        collectedImages.add(image);
        collectedImageSrc.set(image, src);
        let group = groups.get(source.id);
        if (group) {
          group.photos.push(photo);
          group.photos.sort((a, b) => (a.photoIndex || 99) - (b.photoIndex || 99) || a.seq - b.seq);
          group.href = group.photos[0].href;
          group.handle = group.handle || source.handle;
          group.dirty = true;
          if (group.dlBtn && !group.dlBtn.classList.contains('pending')) {
            group.dlBtn.title = `下载全部原图 (${group.photos.length} 张)`;
          }
        } else {
          group = {
            id: source.id,
            handle: source.handle,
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
            dlBtn: null,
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
      if (lightboxOpen) {
        const active = activeLightboxItem();
        if (active) {
          lbCounterEl.textContent = `${active.index + 1} / ${active.total}`;
          lbPrevBtn.disabled = active.index <= 0;
          lbNextBtn.disabled = active.index >= active.total - 1;
        }
      }
    }
    syncEmptyState();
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
    if (last && typeof last.scrollIntoView === 'function') last.scrollIntoView({block: 'end', behavior: 'smooth'});
    else if (typeof window.scrollBy === 'function') window.scrollBy({top: Math.round(innerHeight * .8), behavior: 'smooth'});
    updateAutoLabel();
  }
  async function autoStep() {
    if (!auto || autoBusy) return;
    autoBusy = true; scrollTimeline();
    await new Promise(resolve => setTimeout(resolve, 650));
    scan();
    autoBusy = false;
    if (!auto) return;
    idleRounds = items.size === previousCount ? idleRounds + 1 : 0;
    previousCount = items.size;
    if (items.size >= maxItems) {
      stopAuto();
      showToast(`已达到图片上限（${maxItems} 张），自动加载已停止`, 'ok');
    } else if (idleRounds >= 14) {
      stopAuto();
      showToast('连续 14 轮未发现新图片，自动加载已停止', 'info');
    }
  }
  function updateAutoLabel() {
    autoButton.textContent = auto ? '停止加载' : '自动加载';
    autoButton.classList.toggle('running', auto);
    autoButton.setAttribute('aria-pressed', String(auto));
  }
  function stopAuto() { auto = false; autoBusy = false; clearInterval(autoTimer); autoTimer = null; updateAutoLabel(); }
  function toggleAuto() {
    if (auto) return stopAuto();
    if (items.size >= maxItems) {
      setCount();
      showToast(`已达到收集上限（${maxItems} 张），请先清空后再自动加载`, 'info');
      return;
    }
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
  launch.onclick = () => openGallery();
  panel.querySelector('.close').onclick = () => openGallery(false);
  autoButton.onclick = toggleAuto;
  clearButton.onclick = clearCollection;
  rescanButton.onclick = () => {
    const added = scan();
    if (groups.size === 0) showToast('当前页面暂未发现包含图片的推文', 'info');
    else if (added > 0) showToast(`已扫描到 ${added} 张图片`, 'ok');
  };
  emptyAutoButton.onclick = () => { if (!auto) toggleAuto(); };
  function isEditableElement(el) {
    if (!el || !(el instanceof Element)) return false;
    const tag = el.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (el.isContentEditable) return true;
    const attr = el.getAttribute('contenteditable');
    return attr === '' || attr === 'true' || attr === 'plaintext-only';
  }
  function isEditableEvent(e) {
    const path = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
    if (isEditableElement(path[0]) || isEditableElement(e.target)) return true;
    const active = document.activeElement === host ? shadowRoot.activeElement : document.activeElement;
    return isEditableElement(active);
  }
  addEventListener('keydown', e => {
    if (!opened) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (isEditableEvent(e)) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (lightboxOpen) closeLightbox();
      else openGallery(false);
      return;
    }
    if (!lightboxOpen) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      stepLightbox(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      stepLightbox(1);
    } else if (e.key === ' ' || e.code === 'Space' || e.key === 'z' || e.key === 'Z') {
      e.preventDefault();
      setLightboxZoom(!lightboxZoomed);
    } else if (e.key === 'd' || e.key === 'D') {
      e.preventDefault();
      downloadActiveLightboxPhoto();
    } else if (e.key === 'l' || e.key === 'L') {
      e.preventDefault();
      const current = activeLightboxItem();
      if (current) like(current.group, lbLikeBtn);
    } else if (e.key === 'o' || e.key === 'O') {
      e.preventDefault();
      const current = activeLightboxItem();
      if (current) GM_openInTab(current.photo.href || current.group.href, {active: true, setParent: true});
    }
  });
  addEventListener('resize', () => {
    if (!opened) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (opened && Math.abs(containerWidth() - lastGridWidth) >= 20) rebuildLayout();
    }, 100);
  });
  }
})();
