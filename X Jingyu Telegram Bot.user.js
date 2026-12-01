// ==UserScript==
// @name         X (Twitter) 一键发送到镜屿 Telegram Bot
// @namespace    https://github.com/beckyeeky/jingyu-telegram-bot
// @version      1.1.0
// @updateURL    https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Jingyu%20Telegram%20Bot.user.js
// @downloadURL  https://raw.githubusercontent.com/beckyeeky/myGMjs/main/X%20Jingyu%20Telegram%20Bot.user.js
// @description  在 X/Twitter 推文底部操作栏增加 Telegram 小飞机按钮，使用 /tagrule token 凭据直接触发镜屿 Bot 解析并在 TG 发送预览与上传按钮
// @author       jingyu
// @match        https://x.com/*
// @match        https://twitter.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @connect      *
// @run-at       document-idle
// ==/UserScript==

(function () {
  "use strict";

  // ===================== 默认配置（可直接在此填写，也可在油猴菜单中配置） =====================
  const DEFAULT_CONFIG = {
    // 你的 Bot Cloudflare Worker 地址（末尾不要加斜杠，例如 https://jingyu-telegram-bot.xxx.workers.dev）
    botBaseUrl: "",
    // 私聊 Bot 发送 /tagrule token 获取的凭据（mi_tag_...）
    botToken: "",
    // 是否仅在包含图片的推文上显示按钮（false = 所有推文均显示）
    onlyWithPhoto: false,
  };
  // =========================================================================================

  function getConfig() {
    return {
      botBaseUrl: (GM_getValue("botBaseUrl", DEFAULT_CONFIG.botBaseUrl) || "").trim().replace(/\/+$/, ""),
      botToken: (GM_getValue("botToken", DEFAULT_CONFIG.botToken) || "").trim(),
      onlyWithPhoto: Boolean(GM_getValue("onlyWithPhoto", DEFAULT_CONFIG.onlyWithPhoto)),
    };
  }

  function promptConfig() {
    const current = getConfig();
    const botBaseUrl = window.prompt(
      "1/2 请输入 Bot Worker 地址（例如 https://jingyu-telegram-bot.xxx.workers.dev）：",
      current.botBaseUrl
    );
    if (botBaseUrl === null) return false;

    const botToken = window.prompt(
      "2/2 请输入在 TG 私聊 Bot 发送 /tagrule token 获取的凭据（mi_tag_...）：",
      current.botToken
    );
    if (botToken === null) return false;

    GM_setValue("botBaseUrl", botBaseUrl.trim().replace(/\/+$/, ""));
    GM_setValue("botToken", botToken.trim());
    return true;
  }

  if (typeof GM_registerMenuCommand === "function") {
    GM_registerMenuCommand("⚙️ 配置镜屿 TG Bot 参数", promptConfig);
  }

  const style = document.createElement("style");
  style.textContent = `
    .jy-tg-btn-wrap {
      display: inline-flex;
      align-items: center;
      margin-left: 6px;
    }
    .jy-tg-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 34.75px;
      height: 34.75px;
      margin: -8px;
      border: none;
      border-radius: 9999px;
      background: transparent;
      color: rgb(83, 100, 113);
      cursor: pointer;
      transition: background-color 0.2s, color 0.2s, transform 0.15s;
      padding: 0;
      outline: none;
    }
    .jy-tg-btn:hover {
      background-color: rgba(29, 155, 240, 0.1);
      color: rgb(29, 155, 240);
    }
    .jy-tg-btn:active {
      transform: scale(0.92);
    }
    .jy-tg-btn svg {
      width: 18.75px;
      height: 18.75px;
      fill: currentColor;
    }
    .jy-tg-btn[data-state="loading"] {
      color: rgb(29, 155, 240);
      pointer-events: none;
    }
    .jy-tg-btn[data-state="loading"] svg {
      animation: jy-tg-spin 0.9s linear infinite;
    }
    .jy-tg-btn[data-state="done"] {
      color: rgb(0, 186, 124);
    }
    .jy-tg-btn[data-state="error"] {
      color: rgb(244, 33, 46);
    }
    @keyframes jy-tg-spin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }
  `;
  document.head.appendChild(style);

  const ICON_PLANE = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21.944 2.486a1.25 1.25 0 0 0-1.353-.197L2.31 10.172a1.25 1.25 0 0 0 .105 2.34l4.757 1.486 1.83 5.716a1.25 1.25 0 0 0 2.099.483l2.688-2.753 4.823 3.553a1.25 1.25 0 0 0 1.964-.735l2.75-16.25a1.25 1.25 0 0 0-.382-1.526zM9.22 13.33l8.613-5.887-6.826 7.314-.673 2.753-.967-3.021-.147-1.159z"/></svg>`;
  const ICON_LOADING = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 0 10 10h-2a8 8 0 1 1-8-8V2z"/></svg>`;
  const ICON_DONE = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.64 18.952l-5.55-4.861 1.317-1.504 3.951 3.459 8.459-10.948L19.4 6.32 9.64 18.952z"/></svg>`;

  function extractTweetUrl(article, actionGroup) {
    const statusRegex = /\/([^/]+)\/status\/(\d+)/;

    const userNameSection = article.querySelector('[data-testid="User-Name"]');
    if (userNameSection) {
      const timeLink = userNameSection.querySelector('a[href*="/status/"]');
      const match = timeLink && statusRegex.exec(timeLink.getAttribute("href") || "");
      if (match) return `https://x.com/${match[1]}/status/${match[2]}`;
    }

    if (actionGroup) {
      const analyticsLink = actionGroup.querySelector('a[href*="/status/"]');
      const match = analyticsLink && statusRegex.exec(analyticsLink.getAttribute("href") || "");
      if (match) return `https://x.com/${match[1]}/status/${match[2]}`;
    }

    const timeEls = article.querySelectorAll('a[href*="/status/"] time');
    for (const timeEl of timeEls) {
      if (timeEl.closest('div[role="link"]')) continue;
      const anchor = timeEl.closest("a");
      const match = anchor && statusRegex.exec(anchor.getAttribute("href") || "");
      if (match) return `https://x.com/${match[1]}/status/${match[2]}`;
    }

    const pageMatch = statusRegex.exec(window.location.pathname);
    if (pageMatch) {
      const authorLink = userNameSection && userNameSection.querySelector('a[href^="/"]');
      const authorHref = authorLink ? (authorLink.getAttribute("href") || "").replace(/^\//, "").split("/")[0] : "";
      if (!authorHref || authorHref.toLowerCase() === pageMatch[1].toLowerCase()) {
        return `https://x.com/${pageMatch[1]}/status/${pageMatch[2]}`;
      }
    }

    return null;
  }

  function sendToBot(tweetUrl) {
    return new Promise((resolve, reject) => {
      let cfg = getConfig();
      if (!cfg.botBaseUrl || !cfg.botToken) {
        if (!promptConfig()) {
          reject(new Error("已取消配置"));
          return;
        }
        cfg = getConfig();
      }
      if (!cfg.botBaseUrl || !cfg.botToken) {
        reject(new Error("Bot 配置不完整，请在油猴菜单中重新设置"));
        return;
      }

      GM_xmlhttpRequest({
        method: "POST",
        url: `${cfg.botBaseUrl}/v1/x-push`,
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${cfg.botToken}`,
        },
        data: JSON.stringify({ url: tweetUrl }),
        timeout: 25000,
        onload(res) {
          if (res.status >= 200 && res.status < 300) {
            resolve();
          } else if (res.status === 401) {
            reject(new Error("凭据无效或已过期/撤销 (401)，请在 TG 私聊发送 /tagrule token 获取新凭据并在油猴菜单更新"));
          } else {
            reject(new Error(`HTTP ${res.status}: ${res.responseText || res.statusText}`));
          }
        },
        onerror() {
          reject(new Error("网络请求失败，请检查 Worker 地址是否正确"));
        },
        ontimeout() {
          reject(new Error("请求超时（25s）"));
        },
      });
    });
  }

  function injectButton(article) {
    if (article.dataset.jyTgInjected === "1") return;
    const cfg = getConfig();
    if (cfg.onlyWithPhoto && !article.querySelector('[data-testid="tweetPhoto"]')) return;

    const actionGroup = article.querySelector('div[role="group"]');
    if (!actionGroup) return;

    article.dataset.jyTgInjected = "1";

    const wrap = document.createElement("div");
    wrap.className = "css-g5y9jx r-18u37iz r-1h0z5md jy-tg-btn-wrap";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "jy-tg-btn";
    btn.title = "发送到镜屿 Telegram Bot";
    btn.setAttribute("aria-label", "发送到镜屿 Telegram Bot");
    btn.innerHTML = ICON_PLANE;

    const stopEvent = (e) => {
      e.preventDefault();
      e.stopPropagation();
    };
    btn.addEventListener("mousedown", stopEvent);
    btn.addEventListener("pointerdown", stopEvent);

    btn.addEventListener("click", async (e) => {
      stopEvent(e);
      if (btn.dataset.state === "loading") return;

      const tweetUrl = extractTweetUrl(article, actionGroup);
      if (!tweetUrl) {
        window.alert("未能从该推文中提取到链接");
        return;
      }

      btn.dataset.state = "loading";
      btn.innerHTML = ICON_LOADING;
      btn.title = `正在推送 ${tweetUrl} 到 Telegram Bot...`;

      try {
        await sendToBot(tweetUrl);
        btn.dataset.state = "done";
        btn.innerHTML = ICON_DONE;
        btn.title = `已推送至 Telegram Bot：${tweetUrl}`;
      } catch (err) {
        btn.dataset.state = "error";
        btn.innerHTML = ICON_PLANE;
        const msg = err instanceof Error ? err.message : String(err);
        btn.title = `发送失败：${msg}`;
        console.error("[jingyu-tg-bot]", err);
        window.alert(`发送到 Telegram Bot 失败：${msg}`);
      }
    });

    wrap.appendChild(btn);
    actionGroup.appendChild(wrap);
  }

  function scanTweets(root = document) {
    const articles = root.querySelectorAll
      ? root.querySelectorAll('article[data-testid="tweet"]')
      : [];
    for (const article of articles) {
      injectButton(article);
    }
  }

  scanTweets();
  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        if (node.matches && node.matches('article[data-testid="tweet"]')) {
          injectButton(node);
        } else {
          scanTweets(node);
        }
      }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
})();
