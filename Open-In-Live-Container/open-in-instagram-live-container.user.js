// ==UserScript==
// @name         Open in Instagram Live Container (Improved)
// @version      1.1.1
// @author       nathandaven (improved by beckyeeky)
// @match        *://*.instagram.com/*
// @run-at       document-start
// @downloadURL  https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Open-In-Live-Container/open-in-instagram-live-container.user.js
// @updateURL    https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Open-In-Live-Container/open-in-instagram-live-container.user.js
// @homepageURL  https://github.com/beckyeeky/myGMjs/tree/main/Open-In-Live-Container
// @supportURL   https://github.com/beckyeeky/myGMjs/issues
// ==/UserScript==

/**
 * 改进内容 (v1.1.0 – v1.1.1):
 * 1. 使用 TextEncoder 替代已弃用的 unescape()
 * 2. 添加错误处理和 try-catch
 * 3. 添加元标签缺失的降级处理
 * 4. 添加 SPA 路由监听
 * 5. v1.1.1: 跳过登录与验证页，避免循环跳转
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
    console.error('[OpenInInstagram] Base64 encoding failed:', e);
    return null;
  }
}

function openInInstagram() {
  try {
    const pathname = window.location.pathname;
    // 排除登录与验证页，避免循环跳转
    if (pathname.startsWith("/accounts/") || pathname.startsWith("/challenge/")) {
      return;
    }

    // 获取 meta 标签中的 iOS URL
    const metaTag = document.querySelector('[property="al:ios:url"]');
    let iosUrl = metaTag?.getAttribute("content");
    
    // 降级: 如果没有 meta 标签，从当前路径构建
    if (!iosUrl) {
      const path = window.location.pathname.slice(1);
      if (path) {
        iosUrl = `instagram://${path}`;
      } else {
        iosUrl = "instagram://";
      }
    }

    const encoded = utf8_to_b64(iosUrl);
    if (encoded) {
      window.location.href = `livecontainer://open-web-page?url=${encoded}`;
      console.log('[OpenInInstagram] Redirecting to:', iosUrl);
    }
  } catch (e) {
    console.error('[OpenInInstagram] Error:', e);
  }
}

// 初始执行 (延迟确保 meta 标签加载)
setTimeout(openInInstagram, 500);

// 监听 SPA 路由变化
let lastUrl = location.href;
new MutationObserver(() => {
  if (location.href !== lastUrl) {
    lastUrl = location.href;
    console.log('[OpenInInstagram] URL changed:', lastUrl);
    setTimeout(openInInstagram, 500);
  }
}).observe(document, { subtree: true, childList: true });
