// ==UserScript==
// @name         Open in PixEz
// @description  在 Safari 浏览 Pixiv 时自动跳转到 PixEz App
// @version      1.0.4
// @author       Beck
// @match        https://www.pixiv.net/*
// @match        https://pixiv.net/*
// @run-at       document-start
// @downloadURL  https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Open-In-Live-Container/open-in-pixez.user.js
// @updateURL    https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Open-In-Live-Container/open-in-pixez.user.js
// @homepageURL  https://github.com/beckyeeky/myGMjs/tree/main/Open-In-Live-Container
// @supportURL   https://github.com/beckyeeky/myGMjs/issues
// @grant        none
// ==/UserScript==

(function () {
  "use strict";

  // ===== 配置 =====
  const CONFIG = {
    DEBUG: true,
    APP_SCHEME: "pixez",
    // 是否自动跳转（false 时只打印日志，不执行跳转）
    AUTO_REDIRECT: true,
    // 跳转前延迟（毫秒），给页面一点时间完成基本渲染
    REDIRECT_DELAY: 100,
  };

  // ===== 日志工具 =====
  const log = {
    info: (...args) => CONFIG.DEBUG && console.log("[OpenInPixEz]", ...args),
    warn: (...args) => CONFIG.DEBUG && console.warn("[OpenInPixEz]", ...args),
    error: (...args) => CONFIG.DEBUG && console.error("[OpenInPixEz]", ...args),
  };

  // ===== URL 解析规则 =====
  const URL_PATTERNS = [
    {
      // 作品页: /artworks/{id}, /en/artworks/{id} 或 /i/{id}
      name: "illust",
      patterns: [
        /^(?:\/en)?\/artworks\/(\d+)\/?$/,
        /^\/i\/(\d+)\/?$/
      ],
      buildScheme: (id) => `${CONFIG.APP_SCHEME}://illusts/${id}`,
    },
    {
      // 画师页: /users/{id}, /en/users/{id} (含作品列表子路径) 或 /u/{id}
      name: "user",
      patterns: [
        /^(?:\/en)?\/users\/(\d+)(?:\/(?:artworks|illustrations|manga))?\/?$/,
        /^\/u\/(\d+)\/?$/
      ],
      buildScheme: (id) => `${CONFIG.APP_SCHEME}://user/${id}`,
    },
    {
      // 标签搜索页: /tags/{tag}, /en/tags/{tag} 及 /artworks|/illustrations|/manga|/top 子路径
      // 注意: PixEz 不支持 pixez://tags/{tag}，需要用 pixez://pixiv.net/tags/{tag}
      name: "tag",
      patterns: [
        /^(?:\/en)?\/tags\/([^/]+)(?:\/(?:artworks|illustrations|manga|top))?\/?$/
      ],
      buildScheme: (tag) => {
        const decodedTag = decodeURIComponent(tag);
        // 使用 pixez://pixiv.net/tags/{tag} 格式，让 PixEz 通过 host.contains('pixiv') 处理
        return `${CONFIG.APP_SCHEME}://pixiv.net/tags/${encodeURIComponent(decodedTag)}`;
      },
    },
    {
      // 旧版搜索页: /search.php?s_mode=s_tag&word={tag}
      // 同样使用 pixez://pixiv.net/search.php?... 格式
      name: "search",
      patterns: [
        /^\/search\.php$/
      ],
      buildScheme: (url) => {
        try {
          const urlObj = new URL(url);
          const word = urlObj.searchParams.get("word");
          if (word) {
            const decodedWord = decodeURIComponent(word);
            // 转换为 tags 页面格式
            return `${CONFIG.APP_SCHEME}://pixiv.net/tags/${encodeURIComponent(decodedWord)}`;
          }
        } catch (e) {
          log.error("Failed to parse search URL:", e);
        }
        return null;
      },
    },
  ];

  // ===== URL 解析器 =====
  function parsePixivUrl(url) {
    try {
      const urlObj = new URL(url);
      const pathname = urlObj.pathname;
      const search = urlObj.search;

      log.info("Parsing URL:", pathname + search);

      for (const rule of URL_PATTERNS) {
        // 特殊处理 search.php
        if (rule.name === "search") {
          if (pathname === "/search.php") {
            const scheme = rule.buildScheme(url);
            if (scheme) {
              return { type: rule.name, id: null, scheme };
            }
          }
          continue;
        }

        // 处理其他模式
        for (const pattern of rule.patterns) {
          const match = pathname.match(pattern);
          if (match) {
            const id = match[1];
            const scheme = rule.buildScheme(id);
            log.info(`Matched ${rule.name} pattern, ID:`, id);
            return { type: rule.name, id, scheme };
          }
        }
      }

      log.info("No matching pattern found for URL");
      return null;
    } catch (error) {
      log.error("Error parsing URL:", error);
      return null;
    }
  }

  // ===== 跳转执行器 =====
  function redirectToPixEz(schemeUrl) {
    if (!schemeUrl) {
      log.warn("No scheme URL provided, skipping redirect");
      return;
    }

    if (!CONFIG.AUTO_REDIRECT) {
      log.info("Auto redirect is disabled, would redirect to:", schemeUrl);
      return;
    }

    log.info("Redirecting to:", schemeUrl);

    try {
      // 使用 location.replace 避免历史记录污染
      window.location.replace(schemeUrl);
    } catch (error) {
      log.error("Redirect failed:", error);
      // 降级方案：使用 href
      try {
        window.location.href = schemeUrl;
      } catch (e) {
        log.error("Fallback redirect also failed:", e);
      }
    }
  }

  // ===== SPA 路由监听（多层保障） =====
  function setupSpaListener() {
    log.info("Setting up SPA route listener (multi-layer protection)...");

    let lastUrl = window.location.href;

    // 层1: MutationObserver 监听 DOM 变化（最可靠）
    const observer = new MutationObserver(() => {
      const currentUrl = window.location.href;
      if (currentUrl !== lastUrl) {
        log.info("[Layer 1] MutationObserver: URL changed", lastUrl, "→", currentUrl);
        lastUrl = currentUrl;
        handleUrlChange(currentUrl);
      }
    });

    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });

    // 层2: popstate 事件监听（浏览器前进/后退）
    window.addEventListener("popstate", () => {
      const currentUrl = window.location.href;
      log.info("[Layer 2] Popstate: URL changed", currentUrl);
      lastUrl = currentUrl;
      handleUrlChange(currentUrl);
    });

    // 层3: hashchange 监听（URL hash 变化）
    window.addEventListener("hashchange", () => {
      const currentUrl = window.location.href;
      log.info("[Layer 3] Hashchange: URL changed", currentUrl);
      lastUrl = currentUrl;
      handleUrlChange(currentUrl);
    });

    // 层4: History API 劫持（Pixiv 使用 history.pushState）
    const originalPushState = history.pushState;
    const originalReplaceState = history.replaceState;

    history.pushState = function (...args) {
      originalPushState.apply(this, args);
      const currentUrl = window.location.href;
      if (currentUrl !== lastUrl) {
        log.info("[Layer 4] History.pushState: URL changed", currentUrl);
        lastUrl = currentUrl;
        handleUrlChange(currentUrl);
      }
    };

    history.replaceState = function (...args) {
      originalReplaceState.apply(this, args);
      const currentUrl = window.location.href;
      if (currentUrl !== lastUrl) {
        log.info("[Layer 4] History.replaceState: URL changed", currentUrl);
        lastUrl = currentUrl;
        handleUrlChange(currentUrl);
      }
    };

    // 层5: 定时轮询兜底（最后防线）
    setInterval(() => {
      const currentUrl = window.location.href;
      if (currentUrl !== lastUrl) {
        log.info("[Layer 5] Polling: URL changed", currentUrl);
        lastUrl = currentUrl;
        handleUrlChange(currentUrl);
      }
    }, 500);

    log.info("SPA listener setup complete (5-layer protection)");
  }

  // ===== URL 变化处理 =====
  function handleUrlChange(url) {
    try {
      const result = parsePixivUrl(url);
      if (result && result.scheme) {
        // 延迟执行，避免干扰页面初始加载
        setTimeout(() => {
          redirectToPixEz(result.scheme);
        }, CONFIG.REDIRECT_DELAY);
      }
    } catch (error) {
      log.error("Error handling URL change:", error);
    }
  }

  // ===== 初始化 =====
  function init() {
    log.info("Open in PixEz initialized");
    log.info("Current URL:", window.location.href);
    log.info("User Agent:", navigator.userAgent);

    // 处理当前页面
    handleUrlChange(window.location.href);

    // 设置 SPA 监听
    setupSpaListener();
  }

  // ===== 启动 =====
  try {
    // 确保 DOM 加载完成后执行
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", init);
    } else {
      init();
    }
  } catch (error) {
    console.error("[OpenInPixEz] Fatal error during initialization:", error);
  }
})();
