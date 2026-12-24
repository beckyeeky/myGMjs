// ==UserScript==
// @name         Open in Spotify Live Container (Improved)
// @version      1.2.0
// @author       aazz18 + nathandaven (improved by beckyeeky)
// @match        *://*.spotify.com/*
// @run-at       document-start
// @downloadURL  https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Open-In-Live-Container/open-in-spotify-live-container.user.js
// @updateURL    https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Open-In-Live-Container/open-in-spotify-live-container.user.js
// @homepageURL  https://github.com/beckyeeky/myGMjs/tree/main/Open-In-Live-Container
// @supportURL   https://github.com/beckyeeky/myGMjs/issues
// ==/UserScript==

/**
 * 改进内容 (v1.1.0 – v1.2.0):
 * 1. 使用 TextEncoder 替代已弃用的 unescape()
 * 2. 添加错误处理和 try-catch
 * 3. 添加 SPA 路由监听
 * 4. 优化路径构建
 * 5. v1.2.0: 排除 iframe 与非播放器子域名，剥离 /intl-xx/ 语言前缀
 */

// 编码字符串为 base64 (标准 UTF-8 转二进制字符串，兼容非 ASCII 字符)
function utf8_to_b64(str) {
  try {
    if (!str) return null;
    const bytes = new TextEncoder().encode(str);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return window.btoa(binary);
  } catch (e) {
    console.error('[OpenInSpotify] Base64 encoding failed:', e);
    return null;
  }
}

function openInSpotify() {
  try {
    // 排除 iframe
    if (window.self !== window.top) return;

    // 仅处理播放/内容子域，排除 accounts/support/artists 等页面
    const host = window.location.hostname.toLowerCase();
    if (host !== "open.spotify.com" && host !== "play.spotify.com") return;

    // 排除重定向页面
    if (window.location.pathname === "/redirect") return;

    // 构建 spotify URI (去除 /intl-xx/ 语言前缀)
    const path = window.location.pathname
      .replace(/^\/intl-[a-z0-9-]+(?=\/|$)/i, "")
      .replace(/^\//, "");
    const search = window.location.search;
    const hash = window.location.hash;
    
    const spotifyUri = `spotify://${path}${search}${hash}`;
    const encoded = utf8_to_b64(spotifyUri);
    
    if (encoded) {
      window.location.href = `livecontainer://open-web-page?url=${encoded}`;
      console.log('[OpenInSpotify] Redirecting to:', spotifyUri);
    }
  } catch (e) {
    console.error('[OpenInSpotify] Error:', e);
  }
}

// 初始执行
openInSpotify();

// 监听 SPA 路由变化
let lastUrl = location.href;
new MutationObserver(() => {
  if (location.href !== lastUrl) {
    lastUrl = location.href;
    console.log('[OpenInSpotify] URL changed:', lastUrl);
    setTimeout(openInSpotify, 100);
  }
}).observe(document, { subtree: true, childList: true });
