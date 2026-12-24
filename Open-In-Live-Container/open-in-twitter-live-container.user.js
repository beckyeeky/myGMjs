// ==UserScript==
// @name         Open X(Twitter) App Live Container (Improved)
// @version      1.1.2
// @author       nathandaven (improved by beckyeeky)
// @match        *://x.com/*
// @match        *://www.x.com/*
// @match        *://mobile.x.com/*
// @match        *://twitter.com/*
// @match        *://www.twitter.com/*
// @match        *://mobile.twitter.com/*
// @run-at       document-start
// @downloadURL  https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Open-In-Live-Container/open-in-twitter-live-container.user.js
// @updateURL    https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Open-In-Live-Container/open-in-twitter-live-container.user.js
// @homepageURL  https://github.com/beckyeeky/myGMjs/tree/main/Open-In-Live-Container
// @supportURL   https://github.com/beckyeeky/myGMjs/issues
// ==/UserScript==

// THANKS TO https://gist.github.com/ryuya0124/e6e59ceba8f03bf40f3b5accedc52e44 for the original code.

/**
 * 改进内容 (v1.1.0 – v1.1.2):
 * 1. 使用 TextEncoder 替代已弃用的 unescape()
 * 2. 添加 SPA 路由监听，解决 Twitter 页面切换不触发的问题
 * 3. 添加错误处理和 try-catch
 * 4. 修复正则匹配的 null 检查
 * 5. 使用 URLSearchParams 替代字符串替换
 * 6. 添加 @run-at document-start 优化加载时机
 * 7. v1.1.2: 支持 /i/status、保留路径过滤及 UTF-8 搜索词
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
    console.error('[OpenInTwitterX] Base64 encoding failed:', e);
    return null;
  }
}

// 安全地获取 URL 参数
function getSearchParam(key) {
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get(key);
  } catch (e) {
    return null;
  }
}

function openInTwitterX() {
  try {
    const currentPath = window.location.pathname;

    // 基础路径映射
    const timelinePaths = [
      "/home",
      "/i/communitynotes",
      "/i/verified-orgs-signup",
    ];

    const includePaths = ["/list"];

    // 构建跳转 URL
    let targetUrl = null;

    if (
      currentPath === "/i/timeline" ||
      currentPath.startsWith("/notifications")
    ) {
      targetUrl = "twitter://mentions";
    } else if (currentPath === "/i/grok") {
      targetUrl = "twitter://grok";
    } else if (
      timelinePaths.some((path) => currentPath.startsWith(path)) ||
      includePaths.some((path) => currentPath.includes(path))
    ) {
      targetUrl = "twitter://timeline";
    } else if (currentPath === "/messages") {
      targetUrl = "twitter://messages";
    } else if (currentPath.startsWith("/messages/")) {
      // 修复: 安全匹配，检查 match 结果
      const match = currentPath.match(/\/messages\/([^/]+)/);
      if (match) {
        const conversationId = match[1];
        targetUrl = `twitter://messages?id=${conversationId}`;
      }
    } else if (/^\/(?:[^/]+\/status|i\/(?:web\/)?status)\/\d+(?:\/(?:photo|video)\/\d+)?\/?$/.test(currentPath)) {
      const match = currentPath.match(/\/status\/(\d+)/);
      if (match) {
        const statusId = match[1];
        targetUrl = `twitter://status?id=${statusId}`;
      }
    } else if (
      currentPath === "/compose/tweet" ||
      currentPath === "/compose/post"
    ) {
      targetUrl = "twitter://post?message";
    } else if (
      currentPath === "/intent/tweet" ||
      currentPath === "/intent/post"
    ) {
      // 修复: 使用 URLSearchParams 替代字符串替换
      const text = getSearchParam('text') || '';
      const url = getSearchParam('url') || '';
      const hashtags = getSearchParam('hashtags') || '';
      
      let message = text;
      if (url) message += ' ' + url;
      if (hashtags) message += ' #' + hashtags;
      
      targetUrl = `twitter://post?message=${encodeURIComponent(message)}`;
    } else if (currentPath === "/explore") {
      targetUrl = "twitter://explore";
    } else if (currentPath === "/search") {
      // 修复: 安全匹配
      const searchTerm = getSearchParam('q');
      if (searchTerm) {
        targetUrl = `twitter://search?query=${encodeURIComponent(searchTerm)}`;
      }
    } else if (currentPath.startsWith("/i/bookmarks")) {
      targetUrl = "twitter://bookmarks";
    } else if (currentPath.includes("/communities")) {
      const match = currentPath.match(/\/communities\/([^/]+)/);
      const communityId = match ? match[1] : "";
      targetUrl = `twitter://communities/${communityId}`;
    } else if (
      currentPath.startsWith("/") &&
      currentPath !== "/" &&
      !currentPath.startsWith("/oauth/authorize") &&
      !currentPath.startsWith("/api/") &&
      !currentPath.startsWith("/i/")
    ) {
      // 修复: 更严格的用户主页匹配
      const match = currentPath.match(/\/([^/]+)/);
      if (match) {
        const screenName = match[1];
        // 排除已知非用户路径
        const reservedPaths = [
          'home', 'explore', 'messages', 'compose', 'intent', 'search',
          'settings', 'notifications', 'login', 'signup', 'logout',
          'tos', 'privacy', 'jobs', 'grok', 'lists', 'bookmarks', 'communities'
        ];
        if (!reservedPaths.includes(screenName.toLowerCase())) {
          targetUrl = `twitter://user?screen_name=${encodeURIComponent(screenName)}`;
        }
      }
    }

    // 执行跳转
    if (targetUrl) {
      const encoded = utf8_to_b64(targetUrl);
      if (encoded) {
        window.location.href = `livecontainer://open-web-page?url=${encoded}`;
        console.log('[OpenInTwitterX] Redirecting to:', targetUrl);
      }
    }
  } catch (e) {
    console.error('[OpenInTwitterX] Error:', e);
  }
}

// 初始执行
openInTwitterX();

// 修复: 监听 SPA 路由变化 (关键改进)
let lastUrl = location.href;
new MutationObserver(() => {
  if (location.href !== lastUrl) {
    lastUrl = location.href;
    console.log('[OpenInTwitterX] URL changed:', lastUrl);
    // 延迟执行确保 DOM 更新
    setTimeout(openInTwitterX, 100);
  }
}).observe(document, { subtree: true, childList: true });
