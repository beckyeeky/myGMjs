// ==UserScript==
// @name         Open in Youtube Live Container (Improved)
// @version      1.1.1
// @author       nathandaven (improved by beckyeeky)
// @match        *://*.youtube.com/*
// @run-at       document-start
// @downloadURL  https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Open-In-Live-Container/open-in-youtube-live-container.user.js
// @updateURL    https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Open-In-Live-Container/open-in-youtube-live-container.user.js
// @homepageURL  https://github.com/beckyeeky/myGMjs/tree/main/Open-In-Live-Container
// @supportURL   https://github.com/beckyeeky/myGMjs/issues
// ==/UserScript==

/**
 * 改进内容 (v1.1.0):
 * 1. 使用 TextEncoder 替代已弃用的 unescape()
 * 2. 添加错误处理和 try-catch
 * 3. 添加 SPA 路由监听
 * 4. 优化路径构建
 */

// 编码字符串为 base64 (修复: 使用标准 API)
function utf8_to_b64(str) {
  try {
    const bytes = new TextEncoder().encode(str);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return window.btoa(binary);
  } catch (e) {
    console.error('[OpenInYoutube] Base64 encoding failed:', e);
    return null;
  }
}

function openInYoutube() {
  try {
    // 排除 iframe
    if (window.self !== window.top) return;
    
    // 排除重定向页面
    if (window.location.pathname === "/redirect") return;
    
    // 排除 YouTube 应用内打开 (防止循环)
    if (window.location.pathname === "/app") return;

    // 构建 youtube URI
    const path = window.location.pathname.slice(1);
    const search = window.location.search;
    const hash = window.location.hash;
    
    const youtubeUri = `youtube://${path}${search}${hash}`;
    const encoded = utf8_to_b64(youtubeUri);
    
    if (encoded) {
      window.location.href = `livecontainer://open-web-page?url=${encoded}`;
      console.log('[OpenInYoutube] Redirecting to:', youtubeUri);
    }
  } catch (e) {
    console.error('[OpenInYoutube] Error:', e);
  }
}

// 初始执行
openInYoutube();

// 监听 SPA 路由变化 (YouTube 是重度 SPA)
let lastUrl = location.href;
new MutationObserver(() => {
  if (location.href !== lastUrl) {
    lastUrl = location.href;
    console.log('[OpenInYoutube] URL changed:', lastUrl);
    setTimeout(openInYoutube, 100);
  }
}).observe(document, { subtree: true, childList: true });
