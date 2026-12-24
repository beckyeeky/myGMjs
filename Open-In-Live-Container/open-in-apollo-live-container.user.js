// ==UserScript==
// @name         Open Apollo App Live Container (Improved)
// @version      1.2.0
// @author       nathandaven (improved by beckyeeky)
// @match        *://*.reddit.com/*
// @match        *://reddit.com/*
// @run-at       document-start
// @downloadURL  https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Open-In-Live-Container/open-in-apollo-live-container.user.js
// @updateURL    https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Open-In-Live-Container/open-in-apollo-live-container.user.js
// @homepageURL  https://github.com/beckyeeky/myGMjs/tree/main/Open-In-Live-Container
// @supportURL   https://github.com/beckyeeky/myGMjs/issues
// ==/UserScript==

/**
 * 改进内容 (v1.1.0 – v1.2.0):
 * 1. 使用 TextEncoder 替代已弃用的 unescape()
 * 2. 添加 SPA 路由监听，解决 Reddit 页面切换不触发的问题
 * 3. 添加错误处理和 try-catch
 * 4. 修复变量声明 (newPath 未声明)
 * 5. v1.2.0: 兼容现代 Reddit 子域名、/new/、分享链接及排除路径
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
    console.error('[OpenInApollo] Base64 encoding failed:', e);
    return null;
  }
}

function openInApollo() {
  try {
    const currentHost = window.location.hostname.toLowerCase();
    const currentUrl = window.location.href;
    const currentPath = window.location.pathname;

    // 排除外链跳转域名和登录/账号页
    if (
      currentHost === "out.reddit.com" ||
      currentPath.startsWith("/login") ||
      currentPath.startsWith("/register") ||
      currentPath.startsWith("/account")
    ) {
      return;
    }

    // 首页
    if (currentPath === "/") {
      const encoded = utf8_to_b64("apollo://");
      if (encoded) {
        window.location.href = `livecontainer://open-web-page?url=${encoded}`;
      }
      return;
    }

    // 搜索页面不跳转
    if (currentPath.includes("/search")) {
      return;
    }

    // 解析 Reddit URL (兼容 www/amp/m/i/old/new/sh/np 子域与 /s/ 分享链接)
    const regexRedditIDs =
      /^(?:https?:\/\/)?(?:(?:www|amp|m|i|old|new|sh|np)\.)?(?:(?:reddit\.com))\/r\/(\w+)(?:\/comments\/(\w+)(?:\/\w+\/(\w+)(?:\/?.*?[?&]context=(\d+))?)?)?/i;
    const match = currentUrl.match(regexRedditIDs);

    if (match) {
      const newRegex = /\/new\/?$/;
      const endsInNew = newRegex.test(currentPath);

      if (endsInNew) {
        const newPath = currentPath.replace(newRegex, '');
        const encoded = utf8_to_b64(`apollo://${window.location.hostname}${newPath}`);
        if (encoded) {
          window.location.href = `livecontainer://open-web-page?url=${encoded}`;
        }
        return;
      }
      
      const encoded = utf8_to_b64(
        `apollo://${window.location.hostname}${currentPath}`
      );
      if (encoded) {
        window.location.href = `livecontainer://open-web-page?url=${encoded}`;
      }
    }
  } catch (e) {
    console.error('[OpenInApollo] Error:', e);
  }
}

// 初始执行
openInApollo();

// 修复: 监听 SPA 路由变化
let lastUrl = location.href;
new MutationObserver(() => {
  if (location.href !== lastUrl) {
    lastUrl = location.href;
    console.log('[OpenInApollo] URL changed:', lastUrl);
    setTimeout(openInApollo, 100);
  }
}).observe(document, { subtree: true, childList: true });
