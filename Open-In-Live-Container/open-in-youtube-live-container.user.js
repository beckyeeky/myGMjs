// ==UserScript==
// @name         Open in Youtube Live Container (Improved)
// @version      1.2.0
// @author       nathandaven (improved by beckyeeky)
// @match        *://*.youtube.com/*
// @match        *://youtu.be/*
// @run-at       document-start
// @downloadURL  https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Open-In-Live-Container/open-in-youtube-live-container.user.js
// @updateURL    https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Open-In-Live-Container/open-in-youtube-live-container.user.js
// @homepageURL  https://github.com/beckyeeky/myGMjs/tree/main/Open-In-Live-Container
// @supportURL   https://github.com/beckyeeky/myGMjs/issues
// ==/UserScript==

/**
 * 改进内容 (v1.1.0 – v1.2.0):
 * 1. 使用 TextEncoder 替代已弃用的 unescape()
 * 2. 添加错误处理和 try-catch
 * 3. 添加 SPA 路由监听
 * 4. 优化路径构建
 * 5. v1.2.0: 支持 youtu.be 短链与 UTF-8 查询，跳过 Music/Studio/登录页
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
    console.error('[OpenInYoutube] Base64 encoding failed:', e);
    return null;
  }
}

function openInYoutube() {
  try {
    // 排除 iframe
    if (window.self !== window.top) return;

    const host = window.location.hostname.toLowerCase();
    // 排除非主站子域 (YouTube Music / Studio / 账号登录)
    if (
      host === "music.youtube.com" ||
      host === "studio.youtube.com" ||
      host === "accounts.youtube.com"
    ) {
      return;
    }

    const pathname = window.location.pathname;
    // 排除重定向页面、应用内打开及登录/账号页 (防止循环)
    if (
      pathname === "/redirect" ||
      pathname === "/app" ||
      pathname.startsWith("/signin") ||
      pathname.startsWith("/account")
    ) {
      return;
    }

    const search = window.location.search;
    const hash = window.location.hash;
    let youtubeUri;

    if (host === "youtu.be") {
      const videoId = pathname.slice(1).split("/")[0];
      if (videoId) {
        const params = new URLSearchParams(search);
        params.set("v", videoId);
        youtubeUri = `youtube://watch?${params.toString()}${hash}`;
      } else {
        youtubeUri = "youtube://";
      }
    } else {
      // 构建 youtube URI
      const path = pathname.slice(1);
      youtubeUri = `youtube://${path}${search}${hash}`;
    }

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
