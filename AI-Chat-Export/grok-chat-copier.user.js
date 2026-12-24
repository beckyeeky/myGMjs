// ==UserScript==
// @name         Grok Chat Copier - 一键复制对话
// @name:zh-CN   Grok 对话一键复制助手
// @namespace    https://github.com/beckyeeky/AI-Chat-Export
// @version      1.5.1
// @author       AI-Chat-Export
// @description  Export Grok conversations as Markdown/HTML/JSON/TXT/PNG. Auto-scroll, LaTeX, code blocks, tables, outline selective export, settings, preview.
// @description:zh-CN 一键导出 Grok 对话为 Markdown/HTML/JSON/TXT/截图，支持对话大纲选择性导出/设置/预览/自动滚动
// @license      MIT
// @homepageURL  https://github.com/beckyeeky/myGMjs/tree/main/AI-Chat-Export
// @supportURL   https://github.com/beckyeeky/myGMjs/issues
// @updateURL    https://raw.githubusercontent.com/beckyeeky/myGMjs/main/AI-Chat-Export/grok-chat-copier.user.js
// @downloadURL  https://raw.githubusercontent.com/beckyeeky/myGMjs/main/AI-Chat-Export/grok-chat-copier.user.js
// @icon         https://www.google.com/s2/favicons?sz=64&domain=grok.com
// @match        https://grok.com/*
// @match        https://grok.x.ai/*
// @match        https://x.com/i/grok*
// @match        https://twitter.com/i/grok*
// @run-at       document-idle
// @grant        GM_setClipboard
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        unsafeWindow
// @require      https://cdn.jsdelivr.net/npm/turndown@7.2.0/dist/turndown.js
// @require      https://cdn.jsdelivr.net/npm/turndown-plugin-gfm@1.0.2/dist/turndown-plugin-gfm.js
// @require      https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js
// @require      https://raw.githubusercontent.com/beckyeeky/myGMjs/main/dist/ai-chat-export-core.js
// ==/UserScript==

(function () {
  'use strict';

  const core = globalThis.__AI_CHAT_EXPORT_CORE__;
  if (!core || typeof core.mount !== 'function') {
    console.warn('🚀 [GrokCopier]', 'Shared core not loaded!');
    return;
  }

  const { cleanNBSP, stripCites, cleanupMD } = core;

  const GROK_HOST_RE   = /^(?:www\.)?(?:grok\.com|grok\.x\.ai)$/i;
  const X_HOST_RE      = /^(?:www\.)?(?:x|twitter)\.com$/i;
  const X_GROK_PATH_RE = /^\/i\/grok(?:\/|$)/i;
  const isDisabledRoute = () => {
    try {
      const host = (location.hostname || '').toLowerCase();
      if (GROK_HOST_RE.test(host)) return false;
      if (X_HOST_RE.test(host)) {
        return !X_GROK_PATH_RE.test(location.pathname || '');
      }
      return true;
    } catch {
      return false;
    }
  };

  const normalizeText = (t) => cleanNBSP(t || '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  // ===============================================================
  //  Turndown 平台规则
  // ===============================================================
  const extractCodeLangLabel = (node) => {
    if (!node || !node.querySelector) return '';
    const isLangToken = (t) =>
      !!(t && t.length <= 24 && /^[A-Za-z][\w+#.\- ]*$/.test(t) &&
      !/copy|wrap|download|preview|expand|collapse|code|复制/i.test(t));
    const selectors = [
      '[data-language]',
      '[data-streamdown="code-block-header"] span',
      '.text-xs', '[class*="language"]',
      '.code-block-decoration span', '[class*="code-info"]'
    ];
    for (const sel of selectors) {
      try {
        const el = node.querySelector(sel);
        const t = (el?.getAttribute?.('data-language') || el?.textContent || '').trim();
        if (isLangToken(t)) return t.replace(/\s+/g, '');
      } catch { /* ignore invalid selectors */ }
    }
    // StyleX [data-markdown-code] / [data-code-card] header bar sits as first child before <pre>
    try {
      const pre = node.querySelector('pre');
      const header = node.firstElementChild;
      if (header && header !== pre && (!pre || !header.contains(pre))) {
        const spans = header.querySelectorAll('span, div');
        for (const s of spans) {
          if (s.children.length > 0 || s.closest('button')) continue;
          const t = (s.textContent || '').trim();
          if (isLangToken(t)) return t.replace(/\s+/g, '');
        }
      }
    } catch { /* ignore */ }
    return '';
  };

  const configureTurndown = (td) => {
    // 代码块
    td.addRule('grokCodeBlock', {
      filter: (n) => {
        if (!n || n.nodeType !== 1) return false;
        if (n.tagName === 'PRE') return true;
        if (n.getAttribute && (
          n.getAttribute('data-testid') === 'code-block' ||
          n.getAttribute('data-streamdown') === 'code-block'
        )) return true;
        if (n.hasAttribute && (n.hasAttribute('data-markdown-code') || n.hasAttribute('data-code-card'))) return true;
        const c = typeof n.className === 'string' ? n.className : '';
        return c.includes('code-block') || c.includes('md-code-block');
      },
      replacement: (_c, node) => {
        const codeEl = node.querySelector('pre code') || node.querySelector('code') || node.querySelector('pre') || node;
        const lang =
          (codeEl.className || '').match(/language-([\w+#.-]+)/)?.[1] ||
          node.getAttribute('data-language') ||
          extractCodeLangLabel(node) ||
          '';
        const text = (codeEl.textContent || '').replace(/\r\n/g, '\n').replace(/^\n+|\s+$/g, '');
        return '\n\n```' + lang + '\n' + text + '\n```\n\n';
      }
    });

    // KaTeX 公式
    td.addRule('katexContainer', {
      filter: (n) => n.classList && (n.classList.contains('katex') || n.classList.contains('katex-display')),
      replacement: (_c, node) => {
        const a = node.querySelector('annotation[encoding="application/x-tex"], annotation[encoding="math/tex"]');
        if (a) {
          const f = (a.textContent || '').trim();
          return node.classList.contains('katex-display') ? '\n\n$$' + f + '$$\n\n' : '$' + f + '$';
        }
        return node.textContent || '';
      }
    });

    // MathML
    td.addRule('mathML', {
      filter: (n) => n.nodeName === 'MATH' || n.nodeName === 'SEMANTICS',
      replacement: (_c, node) => {
        const a = node.querySelector('annotation[encoding="application/x-tex"], annotation[encoding="math/tex"]');
        if (a) {
          const f = (a.textContent || '').trim();
          const display = node.closest && node.closest('.katex-display');
          return display ? '\n\n$$' + f + '$$\n\n' : '$' + f + '$';
        }
        return node.textContent || '';
      }
    });

    // 移除 UI
    td.addRule('removeUI', {
      filter: (n) => {
        if (!n || !n.classList) return false;
        const c = typeof n.className === 'string' ? n.className : '';
        if (!c) return false;
        return [
          'action-bar', 'feedback', 'copy-button', 'regenerate', 'share',
          'lucide-', 'tooltip', 'message-actions', 'sidebar', 'sr-only'
        ].some(s => c.includes(s));
      },
      replacement: () => ''
    });

    // 图片
    td.addRule('images', {
      filter: 'img',
      replacement: (_c, n) => {
        const alt = n.getAttribute('alt') || 'image';
        const src = n.getAttribute('src') || n.getAttribute('data-src') || n.currentSrc || '';
        if (!src || /^data:image\/svg\+xml/i.test(src)) return '';
        return `![${alt}](${src})`;
      }
    });

    // 按钮
    td.addRule('buttons', { filter: 'button', replacement: () => '' });

    // 输入控件
    td.addRule('inputs', {
      filter: (n) => n.tagName === 'INPUT' || n.tagName === 'TEXTAREA' || n.tagName === 'SELECT',
      replacement: () => ''
    });
  };

  // ===============================================================
  //  DOM 查找 — Grok
  // ===============================================================
  const NON_CONTENT_SEL = [
    'button', 'svg', '[role="button"]', 'script', 'style',
    'nav', 'header', 'footer', 'form', 'textarea', 'input',
    '.gxc-bar', '.gxc-toast', '.gxc-progress', '.gxc-overlay',
    '[class*="sidebar"]', '[data-sidebar]', '.sr-only', '[aria-hidden="true"]',
    '[data-no-copy]', '[data-copy-skip]', '.no-copy',
    '[data-testid="response-footer-actions"]',
    '[data-testid="user-message-actions"]',
    '[data-testid="user-message-editor"]',
    '[data-testid="user-message-editor-actions"]',
    '[data-testid="thinking-indicator"]',
    '[data-testid="conversation-response-sources"]',
    '[data-testid="conversation-turn-tail"]'
  ].join(',');

  const findScrollContainer = () => {
    const mains = [
      document.querySelector('main'),
      document.querySelector('[class*="scroll"]'),
      document.querySelector('[data-scroll]')
    ].filter(Boolean);

    for (const root of mains) {
      if (root.scrollHeight > root.clientHeight + 80) return root;
      for (const el of root.querySelectorAll('*')) {
        const s = getComputedStyle(el);
        if ((s.overflowY === 'auto' || s.overflowY === 'scroll' || s.overflowY === 'overlay') &&
            el.scrollHeight > el.clientHeight + 100 && el.clientHeight > 200) {
          return el;
        }
      }
    }

    // 全局扫描
    let best = null, bestScore = 0;
    for (const el of document.querySelectorAll('div, main, section')) {
      const s = getComputedStyle(el);
      if (!(s.overflowY === 'auto' || s.overflowY === 'scroll' || s.overflowY === 'overlay')) continue;
      const score = el.scrollHeight - el.clientHeight;
      if (score > 100 && el.clientHeight > 200 && score > bestScore) {
        best = el; bestScore = score;
      }
    }
    return best || document.scrollingElement || document.documentElement;
  };

  /** 获取 Grok 消息根节点（按 DOM 顺序） */
  const getMessageRoots = () => {
    const container = document.querySelector('main') || document.body;
    const primarySelectors = [
      'div[id^="response-"]',
      '[data-message-bubble]',
      '.message-bubble',
      '.message-row',
      '[data-message-id]',
      '[data-testid="user-message"], [data-testid="assistant-message"]',
      '[data-testid*="message"]'
    ];

    let roots = [];
    for (const sel of primarySelectors) {
      try {
        let found = Array.from(container.querySelectorAll(sel))
          .filter(el => !el.hidden && !el.hasAttribute('hidden'));
        if (sel === '[data-testid*="message"]') {
          found = found.filter(el => {
            const tid = (el.getAttribute('data-testid') || '').toLowerCase();
            return !/editor|action|divider|thumb|input|quote|new-messages/.test(tid);
          });
        }
        if (found.length) { roots = found; break; }
      } catch { /* ignore */ }
    }

    // 回退：找 markdown / prose 内容块
    if (!roots.length) {
      const contentSels = [
        '.response-content-markdown',
        '.prose',
        '.markdown',
        '.whitespace-pre-wrap'
      ];
      for (const sel of contentSels) {
        const found = Array.from(container.querySelectorAll(sel))
          .filter(el => !el.hidden && !el.hasAttribute('hidden'));
        if (found.length) { roots = found; break; }
      }
    }

    // 去嵌套 + 排序
    const unique = roots.filter((node, i, arr) =>
      !arr.some((other, j) => j !== i && other.contains(node))
    );

    unique.sort((a, b) => {
      if (a === b) return 0;
      const pos = a.compareDocumentPosition(b);
      if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
      if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1;
      return 0;
    });

    return unique;
  };

  /** 推断消息角色 */
  const inferRole = (root) => {
    if (!root) return 'message';

    // 显式属性
    const attr =
      root.getAttribute('data-message-author-role') ||
      root.getAttribute('data-message-role') ||
      root.getAttribute('data-role') ||
      root.getAttribute('data-testid');
    if (attr) {
      const a = attr.toLowerCase();
      if (a.includes('user') || a === 'human') return 'user';
      if (a.includes('assistant') || a.includes('model') || a.includes('grok')) return 'assistant';
    }

    // Grok StyleX 语义属性 (2026+)
    if (root.hasAttribute?.('data-user-message-row') || root.querySelector?.('[data-user-message-row]')) {
      return 'user';
    }
    const bubble = root.matches?.('[data-message-bubble]') ? root : root.querySelector?.('[data-message-bubble]');
    if (bubble) {
      const btid = (bubble.getAttribute('data-testid') || '').toLowerCase();
      if (btid.includes('user')) return 'user';
      if (btid.includes('assistant') || btid.includes('model') || btid.includes('grok')) return 'assistant';
    }
    if (root.querySelector?.('[data-testid="user-message"]')) return 'user';
    if (root.querySelector?.('[data-testid="assistant-message"]')) return 'assistant';

    // Tailwind / Grok 结构特征
    const cls = typeof root.className === 'string' ? root.className : '';
    const closestEnd = root.closest?.('.items-end, [class*="items-end"]');
    const closestStart = root.closest?.('.items-start, [class*="items-start"]');

    if (closestEnd && (!closestStart || closestEnd.contains(closestStart) || !closestStart.contains(closestEnd))) {
      if (root.matches?.('.items-end, [class*="items-end"]') || root.querySelector?.('.message-bubble.bg-surface-l1, [class*="bg-surface"]')) {
        return 'user';
      }
    }

    if (root.matches?.('.items-end') || /\bitems-end\b/.test(cls)) return 'user';
    if (root.matches?.('.items-start') || /\bitems-start\b/.test(cls)) return 'assistant';

    // 气泡样式
    if (root.querySelector?.('.message-bubble.bg-surface-l1, .bg-surface-l1')) return 'user';
    if (root.querySelector?.('.response-content-markdown')) return 'assistant';

    // 父级结构
    const parent = root.parentElement;
    if (parent) {
      const pcls = typeof parent.className === 'string' ? parent.className : '';
      if (/\bitems-end\b/.test(pcls)) return 'user';
      if (/\bitems-start\b/.test(pcls)) return 'assistant';
    }

    // 内容特征启发式
    if (root.querySelector?.('pre, code, table, .katex, .response-content-markdown, .prose')) {
      return 'assistant';
    }

    // 文本较短且无 markdown 结构 → 更像用户
    const text = (root.textContent || '').trim();
    if (text.length > 0 && text.length < 400 && !root.querySelector?.('pre, h1, h2, h3, ul, ol, table')) {
      const rect = root.getBoundingClientRect?.();
      const vw = window.innerWidth || 1200;
      if (rect && rect.left > vw * 0.35) return 'user';
    }

    return 'assistant';
  };

  /** 清理克隆节点中的 UI 元素 */
  const prepareContentNode = (node, warn) => {
    if (!node) return null;
    const clone = node.cloneNode(true);
    try {
      clone.querySelectorAll(NON_CONTENT_SEL).forEach(el => {
        el.remove();
      });
      clone.querySelectorAll('[class*="lucide-corner"], [class*="suggestion"]').forEach(el => el.remove());
    } catch (e) { if (warn) warn('prepareContentNode cleanup:', e); }
    return clone;
  };

  const THINKING_CONTAINER_SEL = [
    '.thinking-container',
    '[class*="thinking-container"]',
    '[data-testid*="thinking"]',
    '[data-testid*="thought"]',
    '[data-testid*="reasoning"]',
    '.thought-container',
    '.reasoning-container',
    '.think-container',
    '[class*="thought-process"]',
    '[class*="thinking-process"]',
    '[class*="reasoning-block"]',
    '.message-thinking',
  ].join(', ');

  const THINKING_CONTENT_SEL = [
    '.thinking-content',
    '.thought-content',
    '.reasoning-content',
    '[class*="thinking-content"]',
    '[class*="thought-content"]',
    '[class*="reasoning-content"]',
    '.response-content-markdown',
    '.markdown',
    '.prose',
  ].join(', ');

  const THINKING_NOISE_SEL = [
    'button',
    '[role="button"]',
    'summary',
    '[class*="thinking-header"]',
    '[class*="thought-header"]',
    '[class*="reasoning-header"]',
    '.sr-only',
    '[aria-hidden="true"]',
  ].join(', ');

  const findThinkingContainer = (root) => {
    if (!root) return null;
    const matched = root.querySelector(THINKING_CONTAINER_SEL);
    if (matched) return matched;
    for (const det of root.querySelectorAll('details')) {
      if (det.closest('.response-content-markdown')) continue;
      const summaryText = cleanNBSP(det.querySelector('summary')?.textContent || '').trim();
      if (/(?:thought|thinking|reason|思考|推理)/i.test(summaryText)) return det;
    }
    return null;
  };

  const extractThinkingLabel = (container) => {
    if (!container) return 'Thinking';
    const headerSels = [
      '[class*="thinking-header"]',
      '[class*="thought-header"]',
      '[class*="reasoning-header"]',
      'summary',
      'button',
      '[role="button"]',
    ];
    for (const sel of headerSels) {
      for (const node of container.querySelectorAll(sel)) {
        const text = cleanNBSP(node.textContent || '').replace(/\s+/g, ' ').trim();
        if (!text || text.length > 80) continue;
        const enMatch = text.match(/\b(?:thought|thinking|reasoned)\s+for\s+[\w\s.]+?(?=\s*[·|•]|$)/i);
        if (enMatch) return enMatch[0].trim();
        const zhMatch = text.match(/(?:已思考|思考了|思考用时|推理用时)\s*[\d.]+\s*(?:秒|分钟|分|ms|s|m)/i);
        if (zhMatch) return zhMatch[0].trim();
      }
    }
    return 'Thinking';
  };

  const extractThinking = (root, td, wantHTML, getSetting, warn) => {
    const container = findThinkingContainer(root);
    if (!container) return null;

    const label = extractThinkingLabel(container);
    const contentNode = container.querySelector(THINKING_CONTENT_SEL) || container;
    const clone = prepareContentNode(contentNode, warn);
    if (!clone) {
      warn('Collapsed Grok thinking block has no rendered content, skipping');
      return null;
    }
    clone.querySelectorAll(THINKING_NOISE_SEL).forEach(e => e.remove());

    if (wantHTML) {
      if (!hasAssistantContent(clone)) {
        warn('Collapsed Grok thinking block has no rendered content, skipping');
        return null;
      }
      return { text: '', htmlNode: clone, label };
    }

    let text = '';
    if (td) {
      try {
        let md = td.turndown(clone);
        if (getSetting('stripCitations')) md = stripCites(md, [/\[\d+\](?=\s|$)/g]);
        text = cleanupMD(md);
      } catch (e) {
        warn('Thinking Turndown failed:', e);
        text = normalizeText(clone.innerText || clone.textContent || '');
      }
    } else {
      text = normalizeText(clone.innerText || clone.textContent || '');
    }

    if (!text) {
      warn('Collapsed Grok thinking block has no rendered content, skipping');
      return null;
    }

    return { text, htmlNode: clone, label };
  };

  /** 提取单条消息的内容节点 */
  const getContentNode = (root, excludeThinking = false) => {
    if (!root) return null;
    const selectors = [
      '.response-content-markdown',
      '.message-content',
      '[data-message-bubble]',
      '.message-bubble',
      '.markdown',
      '.prose',
      '.whitespace-pre-wrap',
      '[data-message-content]'
    ];
    for (const sel of selectors) {
      if (root.matches?.(sel) && (!excludeThinking || !root.closest(THINKING_CONTAINER_SEL))) {
        if ((root.textContent || '').trim().length > 0) return root;
      }
      const candidates = root.querySelectorAll ? root.querySelectorAll(sel) : [];
      for (const el of candidates) {
        if (excludeThinking && el.closest(THINKING_CONTAINER_SEL)) continue;
        if ((el.textContent || '').trim().length > 0) return el;
      }
    }
    return root;
  };

  const extractUserText = (root, warn) => {
    const content = getContentNode(root);
    const clone = prepareContentNode(content, warn);
    if (!clone) return '';
    clone.querySelectorAll('br').forEach(b => b.replaceWith('\n'));
    return normalizeText(clone.innerText || clone.textContent || '');
  };

  const extractAssistantHTML = (root, warn) => {
    const content = getContentNode(root, true);
    const clone = prepareContentNode(content, warn);
    if (!clone) return '';
    try {
      clone.querySelectorAll(THINKING_CONTAINER_SEL).forEach(el => el.remove());
      clone.querySelectorAll('details').forEach(det => {
        const s = cleanNBSP(det.querySelector('summary')?.textContent || '').trim();
        if (/(?:thought|thinking|reason|思考|推理)/i.test(s)) det.remove();
      });
    } catch (e) { if (warn) warn('extractAssistantHTML thinking cleanup:', e); }
    return clone;
  };

  const hasAssistantContent = (node) => {
    if (!node) return false;
    if (typeof node === 'string') return node.trim().length > 0;
    return normalizeText(node.innerText || node.textContent || '').length > 0
      || Boolean(node.querySelector('img, svg, table, pre, video, audio, iframe, canvas'));
  };

  const assistantNodeToMarkdown = (clone, td, getSetting, warn) => {
    if (!clone) return '';
    if (typeof clone === 'string') return clone;
    if (td) {
      try {
        let md = td.turndown(clone);
        if (getSetting('stripCitations')) md = stripCites(md, [/\[\d+\](?=\s|$)/g]);
        return cleanupMD(md);
      } catch (e) { warn('Turndown failed:', e); }
    }
    return normalizeText(clone.innerText || clone.textContent || '');
  };

  /** 配对 user / assistant turns */
  const findTurns = () => {
    const roots = getMessageRoots();
    const turns = [];
    let pendingUser = null;

    for (const root of roots) {
      const role = inferRole(root);
      const textProbe = (root.textContent || '').trim();
      if (!textProbe) continue;

      if (role === 'user') {
        if (pendingUser) {
          turns.push({ userEl: pendingUser, modelEl: null });
        }
        pendingUser = root;
      } else {
        if (pendingUser) {
          turns.push({ userEl: pendingUser, modelEl: root });
          pendingUser = null;
        } else {
          turns.push({ userEl: null, modelEl: root });
        }
      }
    }
    if (pendingUser) turns.push({ userEl: pendingUser, modelEl: null });

    // 若配对完全失败，按顺序两两配对
    if (!turns.length && roots.length) {
      for (let i = 0; i < roots.length; i += 2) {
        turns.push({
          userEl: roots[i] || null,
          modelEl: roots[i + 1] || null
        });
      }
    }

    return turns;
  };

  const extractTurns = ({ turndownService, getSetting, warn, exportFormat }) => {
    const wantAll = exportFormat === 'all';
    const wantHTML = exportFormat === 'html' || wantAll;
    const turns = findTurns();
    const includeThinking = getSetting('includeThinking');
    const results = [];
    for (const t of turns) {
      const user = extractUserText(t.userEl, warn);
      const thought = includeThinking && t.modelEl
        ? extractThinking(t.modelEl, wantHTML ? null : turndownService, wantHTML, getSetting, warn)
        : null;
      const thinking = thought ? thought.text : '';
      const thinkingHTML = thought ? thought.htmlNode : null;
      const thinkingLabel = thought ? thought.label : '';
      const userEl = t.userEl || null;
      const modelEl = t.modelEl || null;
      const anchorEl = t.userEl || t.modelEl || null;
      if (wantAll) {
        const modelHTML = t.modelEl ? extractAssistantHTML(t.modelEl, warn) : null;
        const model = modelHTML ? assistantNodeToMarkdown(modelHTML, turndownService, getSetting, warn) : '';
        const thoughtText = thought && thinkingHTML && !thinking
          ? assistantNodeToMarkdown(thinkingHTML, turndownService, getSetting, warn)
          : thinking;
        if (user || model || hasAssistantContent(modelHTML) || hasAssistantContent(thinkingHTML) || thoughtText) {
          results.push({ user, model, modelHTML, thinking: thoughtText, thinkingHTML, thinkingLabel, userEl, modelEl, anchorEl });
        }
      } else if (wantHTML) {
        const modelHTML = t.modelEl ? extractAssistantHTML(t.modelEl, warn) : null;
        if (user || hasAssistantContent(modelHTML) || hasAssistantContent(thinkingHTML)) {
          results.push({ user, model: '', modelHTML, thinking, thinkingHTML, thinkingLabel, userEl, modelEl, anchorEl });
        }
      } else {
        const modelNode = t.modelEl ? extractAssistantHTML(t.modelEl, warn) : '';
        const model = modelNode ? assistantNodeToMarkdown(modelNode, turndownService, getSetting, warn) : '';
        if (user || model || thinking) {
          results.push({ user, model, thinking, thinkingHTML, thinkingLabel, userEl, modelEl, anchorEl });
        }
      }
    }
    return results;
  };

  const getTitle = ({ turns } = {}) => {
    let title = (document.title || '').trim();
    title = title
      .replace(/\s*[-—–|]\s*Grok.*$/i, '')
      .replace(/\s*[-—–|]\s*xAI.*$/i, '')
      .replace(/^Grok\s*[-—–|]\s*/i, '')
      .trim();

    // 侧边栏当前对话
    if (!title || /^grok$/i.test(title)) {
      const active =
        document.querySelector('[aria-current="page"]') ||
        document.querySelector('[aria-current="true"]') ||
        document.querySelector('nav a[class*="active"], aside a[class*="bg-"]');
      const t = (active?.textContent || '').trim();
      if (t && t.length < 120) title = t;
    }

    // 用第一条用户消息兜底
    if (!title || /^grok$/i.test(title)) {
      let firstUser = '';
      if (Array.isArray(turns)) {
        firstUser = turns.find(t => t.user)?.user || '';
      } else {
        for (const t of findTurns()) {
          if (!t.userEl) continue;
          const u = extractUserText(t.userEl);
          if (u) { firstUser = u; break; }
        }
      }
      if (firstUser) title = firstUser.slice(0, 60).replace(/\n/g, ' ');
    }

    return title || 'Grok Conversation';
  };

  const getScreenshotTarget = () => document.querySelector('main') || document.body;

  // ===============================================================
  //  挂载共享核心
  // ===============================================================
  core.mount({
    prefix: 'gxc',
    platformName: 'Grok',
    logPrefix: '🚀 [GrokCopier]',
    version: '1.5.1',
    defaultFilename: 'grok-chat',
    darkFallbackBg: '#0a0a0a',
    scrollInterval: 120,
    scrollSettle: 450,
    maxScroll: 100,
    stableNeeded: 3,
    postScrollDelay: 200,
    settingsTitle: '⚙️ 导出设置 · Grok',
    stripCitationsDesc: '移除引用脚注等残留符号',
    includeThinkingDesc: '导出 Grok Think Mode 的推理过程（折叠块）',
    emptyTurnsError: '未找到对话内容，请确保在 Grok 对话页面中，并尝试向下滚动一下再导出',
    isDisabledRoute,
    hasModelContent: hasAssistantContent,
    uiAttributes: { 'data-rx-ignore': '1' },
    configureTurndown,
    findScrollContainer,
    findTurns,
    extractTurns,
    getTitle,
    getScreenshotTarget,
    exportHtml: {
      lightVars: ':root { --bg:#fff; --fg:#1a1a1a; --user-bg:#fff7ed; --ai-bg:#f8f9fa; --border:#e5e5e5; --accent:#ea580c; }',
      darkVars: ':root { --bg:#0a0a0a; --fg:#e8e8e8; --user-bg:#1a1a2e; --ai-bg:#141414; --border:#2a2a2a; --accent:#f97316; }',
      fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
      maxWidth: '820px',
      lineHeight: '1.65',
      metaColor: '#888',
      msgRadius: '14px',
      thinkingRadius: '10px',
      preStyle: 'background:#111; color:#e5e5e5; border-radius:10px; padding:12px 16px; overflow-x:auto; border:1px solid #333;',
      codeStyle: 'background:rgba(249,115,22,0.12); padding:2px 6px; border-radius:4px; font-family:ui-monospace,monospace;',
      blockquoteOpacity: '0.9',
    },
    theme: {
      defaultTheme: 'light',
      fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
      monoFontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
      spinnerTopColor: '#fff',
      modalBorder: 'var(--gxc-divider)',
      light: {
        bg: '#ffffff',
        surface: '#ffffff',
        'control-bg': '#ffffff',
        'surface-hover': '#fff7ed',
        fg: '#1a1a1a',
        text: '#1a1a1a',
        muted: '#666666',
        border: '#d4d4d4',
        divider: '#e5e5e5',
        accent: '#ea580c',
        'accent-hover': '#c2410c',
        'accent-fg': '#ea580c',
        'accent-text': '#ea580c',
        'primary-fg': '#ffffff',
        'accent-disabled': '#fdba74',
        'accent-ring': 'rgba(234,88,12,0.18)',
        'accent-shadow': 'rgba(234,88,12,0.3)',
        'spinner-track': 'rgba(234,88,12,0.2)',
        'progress-bg': 'rgba(255,255,255,0.95)',
        'overlay-bg': 'rgba(0,0,0,0.4)',
        shadow: '0 2px 8px rgba(0,0,0,0.12), 0 1px 2px rgba(0,0,0,0.08)',
        'modal-shadow': '0 8px 32px rgba(0,0,0,0.2)',
        'toggle-bg': '#d4d4d4',
        'toggle-knob': '#ffffff',
        'preview-bg': '#fafafa',
        'var-bg': '#ffedd5',
        'var-hover-bg': '#fed7aa',
        'var-fg': '#c2410c',
        'selected-bg': '#fff7ed',
        'selected-hover-bg': '#ffedd5',
        'toast-info': '#ea580c',
        'toast-success': '#16a34a',
        'toast-error': '#dc2626',
      },
      dark: {
        bg: '#141414',
        surface: '#1a1a1a',
        'control-bg': '#1a1a1a',
        'surface-hover': '#262626',
        fg: '#f5f5f5',
        text: '#e8e8e8',
        muted: '#a3a3a3',
        border: '#333333',
        divider: '#2a2a2a',
        accent: '#ea580c',
        'accent-hover': '#c2410c',
        'accent-fg': '#fb923c',
        'accent-text': '#fb923c',
        'primary-fg': '#ffffff',
        'accent-disabled': '#9a3412',
        'accent-ring': 'rgba(234,88,12,0.2)',
        'accent-shadow': 'rgba(234,88,12,0.4)',
        'spinner-track': 'rgba(234,88,12,0.25)',
        'progress-bg': 'rgba(20,20,20,0.94)',
        'overlay-bg': 'rgba(0,0,0,0.55)',
        shadow: '0 2px 8px rgba(0,0,0,0.24), 0 1px 2px rgba(0,0,0,0.14)',
        'modal-shadow': '0 8px 32px rgba(0,0,0,0.45)',
        'toggle-bg': '#404040',
        'toggle-knob': '#ffffff',
        'preview-bg': '#0a0a0a',
        'var-bg': 'rgba(234,88,12,0.15)',
        'var-hover-bg': 'rgba(234,88,12,0.28)',
        'var-fg': '#fb923c',
        'selected-bg': 'rgba(234,88,12,0.14)',
        'selected-hover-bg': 'rgba(234,88,12,0.22)',
        'toast-info': '#ea580c',
        'toast-success': '#16a34a',
        'toast-error': '#dc2626',
      },
    },
  });
})();
