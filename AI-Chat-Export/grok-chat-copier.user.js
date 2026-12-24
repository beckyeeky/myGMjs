// ==UserScript==
// @name         Grok Chat Copier - 一键复制对话
// @name:zh-CN   Grok 对话一键复制助手
// @namespace    https://github.com/beckyeeky/AI-Chat-Export
// @version      1.5.0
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
// ==/UserScript==

(function () {
  'use strict';

  // ===============================================================
  //  日志
  // ===============================================================
  const LOG = '🚀 [GrokCopier]';
  const log = (...a) => console.log(LOG, ...a);
  const warn = (...a) => console.warn(LOG, ...a);

  // ===============================================================
  //  常量
  // ===============================================================
  const SCROLL_INTERVAL = 120;
  const SCROLL_SETTLE   = 450;
  const MAX_SCROLL      = 100;
  const STABLE_NEEDED   = 3;
  const STORE_PREFIX    = 'gxc_';
  const MAX_SCREENSHOT_DIMENSION  = 16000;
  const MAX_CANVAS_AREA           = 100000000;
  const SCREENSHOT_DOWNLOAD_DELAY = 300;
  const IMG_CORS_TIMEOUT          = 3000;
  const GROK_HOST_RE    = /^(?:www\.)?(?:grok\.com|grok\.x\.ai)$/i;
  const X_HOST_RE       = /^(?:www\.)?(?:x|twitter)\.com$/i;
  const X_GROK_PATH_RE  = /^\/i\/grok(?:\/|$)/i;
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

  // ===============================================================
  //  设置存储 (GM_getValue / GM_setValue)
  // ===============================================================
  const DEFAULTS = {
    exportFormat:    'md',           // md | html | json | txt
    filenameFormat:  '{date}_{title}',
    qLabel:          '## 🧑 Q:',
    aLabel:          '## 🤖 A:',
    yamlFrontMatter: true,
    stripCitations:  true,
    autoScroll:      true,
    includeMeta:     true,
    includeThinking: true,
    showPreview:     false,
    theme:           'auto',         // auto | light | dark
    toolbarMode:     'auto-hide',    // auto-hide | collapsible | always
    toolbarCollapsed: false,
  };

  const getSetting = (key) => {
    try {
      const v = typeof GM_getValue !== 'undefined' ? GM_getValue(STORE_PREFIX + key) : localStorage.getItem(STORE_PREFIX + key);
      if (v === undefined || v === null) return DEFAULTS[key];
      return JSON.parse(v);
    } catch { return DEFAULTS[key]; }
  };
  const setSetting = (key, val) => {
    try {
      const s = JSON.stringify(val);
      if (typeof GM_setValue !== 'undefined') GM_setValue(STORE_PREFIX + key, s);
      else localStorage.setItem(STORE_PREFIX + key, s);
    } catch (e) { warn('setSetting failed:', e); }
  };
  const getAllSettings = () => {
    const out = {};
    for (const k of Object.keys(DEFAULTS)) out[k] = getSetting(k);
    return out;
  };

  // ===============================================================
  //  Turndown 初始化
  // ===============================================================
  let turndownService = null;

  const initTurndown = () => {
    if (typeof TurndownService === 'undefined') { warn('TurndownService not loaded!'); return null; }
    const td = new TurndownService({
      headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-',
      emDelimiter: '*', strongDelimiter: '**', linkStyle: 'inlined',
    });
    if (typeof TurndownPluginGfm !== 'undefined') td.use(TurndownPluginGfm);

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

    return td;
  };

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

  // ===============================================================
  //  文本清理
  // ===============================================================
  const cleanNBSP = (t) => (t || '')
    .replace(/[\u00A0\u2007\u202F\u2060]/g, ' ')
    .replace(/\u00AD/g, '')
    .replace(/\u200B/g, '')
    .replace(/[\u200C\u200D]/g, '');

  const stripCites = (t) => (t || '')
    .replace(/\[cite_start\]/gi, '')
    .replace(/\[cite:\s*[\d,\s]+\]/gi, '')
    .replace(/【\d+†[^】]*】/g, '')
    .replace(/\[\d+\](?=\s|$)/g, '')
    .trim();

  const cleanupMD = (md) => (md || '')
    .replace(/\n{4,}/g, '\n\n\n')
    .replace(/\n\n+(?=- |\d+\. )/g, '\n')
    .replace(/\n{2,}```/g, '\n\n```')
    .replace(/```\n{2,}/g, '```\n')
    .replace(/[ \t]+$/gm, '')
    .trim();

  const normalizeText = (t) => cleanNBSP(t || '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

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
      // 更靠近 items-end 倾向 user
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
      // 若前一条/布局像靠右
      const rect = root.getBoundingClientRect?.();
      const vw = window.innerWidth || 1200;
      if (rect && rect.left > vw * 0.35) return 'user';
    }

    return 'assistant';
  };

  /** 清理克隆节点中的 UI 元素 */
  const prepareContentNode = (node) => {
    if (!node) return null;
    const clone = node.cloneNode(true);
    try {
      clone.querySelectorAll(NON_CONTENT_SEL).forEach(el => {
        // 保留有实质内容的 img 外层里的东西时仍清理 button
        el.remove();
      });
      // 清理建议回复 / 角落图标组
      clone.querySelectorAll('[class*="lucide-corner"], [class*="suggestion"]').forEach(el => el.remove());
    } catch (e) { warn('prepareContentNode cleanup:', e); }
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

  const extractThinking = (root, td, wantHTML = false) => {
    const container = findThinkingContainer(root);
    if (!container) return null;

    const label = extractThinkingLabel(container);
    const contentNode = container.querySelector(THINKING_CONTENT_SEL) || container;
    const clone = prepareContentNode(contentNode);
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
        if (getSetting('stripCitations')) md = stripCites(md);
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

  const extractUserText = (root) => {
    const content = getContentNode(root);
    const clone = prepareContentNode(content);
    if (!clone) return '';
    // 用户消息优先纯文本，保留换行
    clone.querySelectorAll('br').forEach(b => b.replaceWith('\n'));
    return normalizeText(clone.innerText || clone.textContent || '');
  };

  const extractAssistantHTML = (root) => {
    const content = getContentNode(root, true);
    const clone = prepareContentNode(content);
    if (!clone) return '';
    try {
      clone.querySelectorAll(THINKING_CONTAINER_SEL).forEach(el => el.remove());
      clone.querySelectorAll('details').forEach(det => {
        const s = cleanNBSP(det.querySelector('summary')?.textContent || '').trim();
        if (/(?:thought|thinking|reason|思考|推理)/i.test(s)) det.remove();
      });
    } catch (e) { warn('extractAssistantHTML thinking cleanup:', e); }
    return clone;
  };

  const hasAssistantContent = (node) => {
    if (!node) return false;
    if (typeof node === 'string') return node.trim().length > 0;
    return normalizeText(node.innerText || node.textContent || '').length > 0
      || Boolean(node.querySelector('img, svg, table, pre, video, audio, iframe, canvas'));
  };

  const assistantNodeToMarkdown = (clone, td) => {
    if (!clone) return '';
    if (typeof clone === 'string') return clone;
    if (td) {
      try {
        let md = td.turndown(clone);
        if (getSetting('stripCitations')) md = stripCites(md);
        return cleanupMD(md);
      } catch (e) { warn('Turndown failed:', e); }
    }
    return normalizeText(clone.innerText || clone.textContent || '');
  };

  const extractAssistantText = (root, td) => assistantNodeToMarkdown(extractAssistantHTML(root), td);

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
        // assistant / message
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

  const escapeHTML = (s) => (s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  const extractAllTurns = (exportFormat = getSetting('exportFormat')) => {
    const wantAll = exportFormat === 'all';
    const wantHTML = exportFormat === 'html' || wantAll;
    const turns = findTurns();
    const includeThinking = getSetting('includeThinking');
    const results = [];
    for (const t of turns) {
      const user = extractUserText(t.userEl);
      const thought = includeThinking && t.modelEl ? extractThinking(t.modelEl, wantHTML ? null : turndownService, wantHTML) : null;
      const thinking = thought ? thought.text : '';
      const thinkingHTML = thought ? thought.htmlNode : null;
      const thinkingLabel = thought ? thought.label : '';
      const userEl = t.userEl || null;
      const modelEl = t.modelEl || null;
      const anchorEl = t.userEl || t.modelEl || null;
      if (wantAll) {
        const modelHTML = t.modelEl ? extractAssistantHTML(t.modelEl) : null;
        const model = modelHTML ? assistantNodeToMarkdown(modelHTML, turndownService) : '';
        const thoughtText = thought && thinkingHTML && !thinking ? assistantNodeToMarkdown(thinkingHTML, turndownService) : thinking;
        if (user || model || hasAssistantContent(modelHTML) || hasAssistantContent(thinkingHTML) || thoughtText) {
          results.push({ user, model, modelHTML, thinking: thoughtText, thinkingHTML, thinkingLabel, userEl, modelEl, anchorEl });
        }
      } else if (wantHTML) {
        const modelHTML = t.modelEl ? extractAssistantHTML(t.modelEl) : null;
        if (user || hasAssistantContent(modelHTML) || hasAssistantContent(thinkingHTML)) {
          results.push({ user, model: '', modelHTML, thinking, thinkingHTML, thinkingLabel, userEl, modelEl, anchorEl });
        }
      } else {
        const modelNode = t.modelEl ? extractAssistantHTML(t.modelEl) : '';
        const model = modelNode ? assistantNodeToMarkdown(modelNode, turndownService) : '';
        if (user || model || thinking) {
          results.push({ user, model, thinking, thinkingHTML, thinkingLabel, userEl, modelEl, anchorEl });
        }
      }
    }
    return results;
  };

  // ===============================================================
  //  格式生成器
  // ===============================================================
  const getTitle = (turns) => {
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

  const getUrl = () => window.location.href;
  const getTimestamp = () => new Date().toISOString().replace('T', ' ').substring(0, 19);
  const getLocalTime = () => new Date().toLocaleString();

  const sanitizeFilename = (n) => (n || 'grok-chat')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .substring(0, 180);

  const buildFilename = (ext, resolvedTitle) => {
    const fmt = getSetting('filenameFormat');
    const title = resolvedTitle || getTitle();
    const now = new Date();
    const date = now.toISOString().substring(0, 10);
    const ts = now.toISOString().replace(/[:.]/g, '-').substring(0, 19);
    const name = fmt.replace(/\{title\}/g, title).replace(/\{date\}/g, date).replace(/\{timestamp\}/g, ts);
    return sanitizeFilename(name) + '.' + ext;
  };

  const genMarkdown = (data, resolvedTitle) => {
    const S = getAllSettings();
    const lines = [];
    const title = resolvedTitle || getTitle(data);

    if (S.yamlFrontMatter) {
      lines.push('---');
      lines.push(`title: "${title.replace(/"/g, '\\"')}"`);
      lines.push(`source: ${getUrl()}`);
      lines.push(`exported: ${getTimestamp()}`);
      lines.push(`platform: Grok`);
      lines.push(`messages: ${data.length}`);
      lines.push('---');
      lines.push('');
    }

    lines.push(`# ${title}`);
    if (S.includeMeta) {
      lines.push('');
      lines.push(`> **导出时间**: ${getLocalTime()}  `);
      lines.push(`> **来源**: ${getUrl()}  `);
      lines.push(`> **平台**: Grok  `);
      lines.push(`> **消息数**: ${data.length} 组对话`);
    }
    lines.push('');
    lines.push('---');
    lines.push('');

    data.forEach(t => {
      if (t.user) { lines.push(S.qLabel); lines.push(''); lines.push(t.user); lines.push(''); }
      if (t.model || (S.includeThinking && t.thinking)) {
        lines.push(S.aLabel);
        lines.push('');
        if (S.includeThinking && t.thinking) {
          const summary = escapeHTML(t.thinkingLabel || 'Thinking');
          lines.push('<details>');
          lines.push(`<summary>${summary}</summary>`);
          lines.push('');
          lines.push(t.thinking);
          lines.push('');
          lines.push('</details>');
          lines.push('');
        }
        if (t.model) { lines.push(t.model); lines.push(''); }
      }
      lines.push('---');
      lines.push('');
    });

    return cleanupMD(lines.join('\n'));
  };

  const genHTML = (data, resolvedTitle) => {
    const title = resolvedTitle || getTitle(data);
    const S = getAllSettings();
    const hasThinking = S.includeThinking && data.some(t => hasAssistantContent(t.thinkingHTML) || t.thinking);

    let body = '';
    data.forEach(t => {
      if (t.user) {
        body += `<div class="msg user"><div class="role">🧑 User</div><div class="content">${escapeHTML(t.user).replace(/\n/g, '<br>')}</div></div>\n`;
      }
      const hasTurnThinking = S.includeThinking && (hasAssistantContent(t.thinkingHTML) || t.thinking);
      const hasTurnModel = hasAssistantContent(t.modelHTML) || t.model;
      if (hasTurnModel || hasTurnThinking) {
        let thinkingBlock = '';
        if (hasTurnThinking) {
          let thinkHtml = '';
          if (t.thinkingHTML && typeof t.thinkingHTML !== 'string') {
            thinkHtml = t.thinkingHTML.innerHTML;
          } else {
            thinkHtml = escapeHTML(t.thinking).replace(/\n/g, '<br>');
          }
          const summary = escapeHTML(t.thinkingLabel || 'Thinking');
          thinkingBlock = `<details class="thinking-block"><summary>${summary}</summary><div class="thinking-body markdown-body">${thinkHtml}</div></details>`;
        }
        let html = '';
        if (hasTurnModel) {
          if (t.modelHTML && typeof t.modelHTML !== 'string') {
            html = t.modelHTML.innerHTML;
          } else {
            const fallbackText = typeof t.modelHTML === 'string' && t.modelHTML ? t.modelHTML : t.model;
            html = escapeHTML(fallbackText).replace(/\n/g, '<br>');
          }
        }
        body += `<div class="msg assistant"><div class="role">🤖 Grok</div>${thinkingBlock}<div class="content markdown-body">${html}</div></div>\n`;
      }
    });

    const lightVars = `:root { --bg:#fff; --fg:#1a1a1a; --user-bg:#fff7ed; --ai-bg:#f8f9fa; --border:#e5e5e5; --accent:#ea580c; }`;
    const darkVars  = `:root { --bg:#0a0a0a; --fg:#e8e8e8; --user-bg:#1a1a2e; --ai-bg:#141414; --border:#2a2a2a; --accent:#f97316; }`;
    const themeCSS  = S.theme === 'dark'
      ? darkVars
      : S.theme === 'light'
        ? lightVars
        : `${lightVars}\n  @media (prefers-color-scheme: dark) { ${darkVars} }`;
    const thinkingCSS = hasThinking ? `
  details.thinking-block { margin:0 0 12px; border:1px solid var(--border); border-radius:10px; background:var(--bg); overflow:hidden; }
  details.thinking-block summary { cursor:pointer; padding:8px 12px; font-size:0.85em; font-weight:600; color:var(--accent); user-select:none; }
  details.thinking-block[open] summary { border-bottom:1px solid var(--border); }
  details.thinking-block .thinking-body { padding:10px 14px; font-size:0.92em; color:var(--fg); opacity:0.88; }` : '';

    return `<!DOCTYPE html>
<html lang="zh">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHTML(title)}</title>
<style>
  ${themeCSS}
  * { box-sizing: border-box; }
  body { font-family: Inter, system-ui, -apple-system, sans-serif; background:var(--bg); color:var(--fg); margin:0; padding:20px; line-height:1.65; }
  .header { max-width:820px; margin:0 auto 24px; }
  .header h1 { font-size:1.6em; margin:0 0 8px; }
  .header .meta { font-size:0.85em; color:#888; }
  .msg { max-width:820px; margin:0 auto 16px; border-radius:14px; padding:16px 20px; border:1px solid var(--border); }
  .msg.user { background:var(--user-bg); }
  .msg.assistant { background:var(--ai-bg); }
  .msg .role { font-weight:600; font-size:0.85em; margin-bottom:8px; color:var(--accent); }
  .msg .content { white-space:pre-wrap; word-wrap:break-word; }
  .msg .content.markdown-body { white-space:normal; }
  .markdown-body pre { background:#111; color:#e5e5e5; border-radius:10px; padding:12px 16px; overflow-x:auto; border:1px solid #333; }
  .markdown-body code { background:rgba(249,115,22,0.12); padding:2px 6px; border-radius:4px; font-family:ui-monospace,monospace; }
  .markdown-body table { border-collapse:collapse; width:100%; margin:12px 0; }
  .markdown-body th, .markdown-body td { border:1px solid var(--border); padding:8px 12px; text-align:left; }
  .markdown-body blockquote { border-left:3px solid var(--accent); margin:12px 0; padding:8px 16px; opacity:0.9; }${thinkingCSS}
</style>
</head>
<body>
<div class="header">
  <h1>${escapeHTML(title)}</h1>
  ${S.includeMeta ? `<div class="meta">导出时间: ${getLocalTime()} · 来源: <a href="${getUrl()}">${escapeHTML(getUrl())}</a> · ${data.length} 组对话</div>` : ''}
</div>
${body}
</body>
</html>`;
  };

  const genJSON = (data, resolvedTitle) => {
    const S = getAllSettings();
    const messages = [];
    let idx = 0;
    for (const t of data) {
      if (t.user)  messages.push({ index: ++idx, role: 'user', content: t.user });
      if (t.model || (S.includeThinking && t.thinking)) {
        const entry = { index: ++idx, role: 'assistant', content: t.model || '' };
        if (S.includeThinking && t.thinking) entry.thinking = t.thinking;
        messages.push(entry);
      }
    }
    return JSON.stringify({
      title: resolvedTitle || getTitle(data),
      url: getUrl(),
      platform: 'Grok',
      exportedAt: new Date().toISOString(),
      messageCount: messages.length,
      messages,
    }, null, 2);
  };

  const genText = (data, resolvedTitle) => {
    const S = getAllSettings();
    const lines = [];
    lines.push(resolvedTitle || getTitle(data));
    if (S.includeMeta) {
      lines.push(`导出时间: ${getLocalTime()}`);
      lines.push(`来源: ${getUrl()}`);
      lines.push('平台: Grok');
      lines.push(`消息数: ${data.length} 组对话`);
    }
    lines.push('='.repeat(50));
    lines.push('');
    data.forEach(t => {
      if (t.user) { lines.push('User:'); lines.push(t.user); lines.push(''); }
      if (t.model || (S.includeThinking && t.thinking)) {
        lines.push('Grok:');
        if (S.includeThinking && t.thinking) {
          const label = t.thinkingLabel && t.thinkingLabel !== 'Thinking'
            ? `[Thinking] (${t.thinkingLabel})`
            : '[Thinking]';
          lines.push(label);
          lines.push(t.thinking);
          lines.push('');
        }
        if (t.model) { lines.push(t.model); lines.push(''); }
      }
      lines.push('-'.repeat(50));
      lines.push('');
    });
    return lines.join('\n').trim();
  };

  const generateContent = (data, resolvedTitle, exportFormat = getSetting('exportFormat')) => {
    const title = resolvedTitle || getTitle(data);
    switch (exportFormat) {
      case 'html': return { content: genHTML(data, title),  ext: 'html', mime: 'text/html' };
      case 'json': return { content: genJSON(data, title),  ext: 'json', mime: 'application/json' };
      case 'txt':  return { content: genText(data, title),  ext: 'txt',  mime: 'text/plain' };
      default:     return { content: genMarkdown(data, title), ext: 'md', mime: 'text/markdown' };
    }
  };

  // ===============================================================
  //  截图 (PNG) — 分段捕获 / 历史加载 / CORS 占位 / 安全清理
  // ===============================================================
  const isExporterUiNode = (node) => Boolean(
    node && node.classList && (
      node.classList.contains('gxc-bar') ||
      node.classList.contains('gxc-toast') ||
      node.classList.contains('gxc-progress') ||
      node.classList.contains('gxc-overlay')
    )
  );

  const computeScreenshotLimits = (targetWidth) => {
    const baseScale = Math.max(1, Number(window.devicePixelRatio) || 1);
    const safeWidth = Math.max(1, Number(targetWidth) || 0);
    const scale = Math.min(baseScale, MAX_SCREENSHOT_DIMENSION / safeWidth);
    const maxHeightByDim = Math.floor(MAX_SCREENSHOT_DIMENSION / scale);
    const scaledWidth = Math.max(1, Math.ceil(safeWidth * scale));
    const maxHeightByArea = Math.floor(MAX_CANVAS_AREA / (scaledWidth * scale));
    const maxPartCssHeight = Math.max(1, Math.min(maxHeightByDim, maxHeightByArea));
    return { scale, maxPartCssHeight };
  };

  const measureElementRect = (el) => {
    try {
      const r = el.getBoundingClientRect();
      return {
        top: Number(r.top) || 0,
        bottom: Number(r.bottom) || 0,
        width: Number(r.width) || 0,
        height: Number(r.height) || 0,
      };
    } catch {
      return { top: 0, bottom: 0, width: 0, height: 0 };
    }
  };

  const measureTurnSpans = (target, targetHeight) => {
    const turns = findTurns();
    if (!turns.length) return [];
    const targetRect = measureElementRect(target);
    const spans = [];

    for (const turn of turns) {
      const nodes = [];
      if (turn.userEl && target.contains(turn.userEl)) nodes.push(turn.userEl);
      if (turn.modelEl && target.contains(turn.modelEl)) nodes.push(turn.modelEl);
      if (!nodes.length) continue;

      let top = Infinity;
      let bottom = -Infinity;
      for (const n of nodes) {
        const r = measureElementRect(n);
        const relTop = r.top - targetRect.top;
        const relBottom = r.bottom - targetRect.top;
        if (relBottom > relTop) {
          if (relTop < top) top = relTop;
          if (relBottom > bottom) bottom = relBottom;
        }
      }
      if (!Number.isFinite(top) || !Number.isFinite(bottom) || bottom <= top) continue;

      const clampedTop = Math.max(0, top);
      const clampedBottom = targetHeight > 0 ? Math.min(targetHeight, bottom) : bottom;
      if (clampedBottom > clampedTop) {
        spans.push({ top: clampedTop, bottom: clampedBottom, height: clampedBottom - clampedTop });
      }
    }

    spans.sort((a, b) => a.top - b.top || a.bottom - b.bottom);
    return spans;
  };

  const sliceRange = (startY, endY, maxHeight) => {
    const out = [];
    let y = startY;
    while (y < endY) {
      const h = Math.min(maxHeight, endY - y);
      if (h <= 0) break;
      out.push({ y, height: h, fullTarget: false });
      y += h;
    }
    return out;
  };

  const planScreenshotParts = (target, targetHeight, maxPartCssHeight) => {
    if (targetHeight <= 0 || targetHeight <= maxPartCssHeight) {
      return [{ y: 0, height: targetHeight, fullTarget: true }];
    }

    const spans = measureTurnSpans(target, targetHeight);
    if (!spans.length) {
      return sliceRange(0, targetHeight, maxPartCssHeight);
    }

    const parts = [];
    let partStart = null;
    let partEnd = null;

    const flushPart = () => {
      if (partStart !== null && partEnd !== null && partEnd > partStart) {
        parts.push({ y: partStart, height: partEnd - partStart, fullTarget: false });
      }
      partStart = null;
      partEnd = null;
    };

    for (const span of spans) {
      if (span.height > maxPartCssHeight) {
        flushPart();
        parts.push(...sliceRange(span.top, span.bottom, maxPartCssHeight));
        continue;
      }

      if (partStart === null) {
        partStart = span.top;
        partEnd = span.bottom;
        continue;
      }

      const candidateEnd = Math.max(partEnd, span.bottom);
      if (candidateEnd - partStart <= maxPartCssHeight) {
        partEnd = candidateEnd;
      } else {
        flushPart();
        partStart = span.top;
        partEnd = span.bottom;
      }
    }
    flushPart();

    return parts.length ? parts : sliceRange(0, targetHeight, maxPartCssHeight);
  };

  const probeCrossOriginImage = (href, urlCache) => {
    if (urlCache.has(href)) return urlCache.get(href);
    const p = new Promise((resolve) => {
      let settled = false;
      const done = (ok) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(ok);
      };
      const timer = setTimeout(() => done(false), IMG_CORS_TIMEOUT);
      try {
        const probe = new Image();
        probe.crossOrigin = 'anonymous';
        probe.onload = () => {
          try {
            const c = document.createElement('canvas');
            c.width = 1;
            c.height = 1;
            let ctx = null;
            try { ctx = c.getContext('2d'); } catch { ctx = null; }
            if (ctx) {
              ctx.drawImage(probe, 0, 0, 1, 1);
              c.toDataURL('image/png');
            }
            done(true);
          } catch {
            done(false);
          }
        };
        probe.onerror = () => done(false);
        probe.src = href;
      } catch {
        done(false);
      }
    });
    urlCache.set(href, p);
    return p;
  };

  const collectBlockedImages = async (target) => {
    const imgs = Array.from(target.querySelectorAll('img'));
    const blockedIndices = new Set();
    const blockedSrcs = new Set();
    if (!imgs.length) return { blockedIndices, blockedSrcs };

    const urlCache = new Map();
    await Promise.all(imgs.map(async (img, idx) => {
      const rawSrc = (img.currentSrc || img.getAttribute('src') || '').trim();
      if (!rawSrc) {
        blockedIndices.add(idx);
        return;
      }
      if (/^(?:data|blob):/i.test(rawSrc)) {
        if (img.complete && img.naturalWidth === 0) {
          blockedIndices.add(idx);
          blockedSrcs.add(rawSrc);
        }
        return;
      }
      let parsed = null;
      try { parsed = new URL(rawSrc, window.location.href); } catch { /* invalid URL */ }
      if (!parsed) {
        blockedIndices.add(idx);
        blockedSrcs.add(rawSrc);
        return;
      }
      if (parsed.origin === window.location.origin) {
        if (img.complete && img.naturalWidth === 0) {
          blockedIndices.add(idx);
          blockedSrcs.add(rawSrc);
        }
        return;
      }
      const ok = await probeCrossOriginImage(parsed.href, urlCache);
      if (!ok) {
        blockedIndices.add(idx);
        blockedSrcs.add(rawSrc);
        blockedSrcs.add(parsed.href);
      }
    }));

    return { blockedIndices, blockedSrcs };
  };

  const replaceBlockedImagesInClone = (clonedDoc, clonedTarget, blockedInfo) => {
    if (!clonedDoc || !blockedInfo) return;
    const { blockedIndices, blockedSrcs } = blockedInfo;
    if (!blockedIndices.size && !blockedSrcs.size) return;

    const root = clonedTarget || clonedDoc.body || clonedDoc;
    const clonedImgs = Array.from(root.querySelectorAll('img'));
    clonedImgs.forEach((img, idx) => {
      const rawSrc = (img.getAttribute('src') || img.currentSrc || '').trim();
      const isBlocked = blockedIndices.has(idx) || (rawSrc && blockedSrcs.has(rawSrc));
      if (!isBlocked) return;

      const alt = (img.getAttribute('alt') || '').trim();
      const rect = measureElementRect(img);
      const w = Math.max(140, Math.round(rect.width || Number(img.getAttribute('width')) || 0));
      const h = Math.max(48, Math.round(rect.height || Number(img.getAttribute('height')) || 0));

      const placeholder = clonedDoc.createElement('div');
      placeholder.className = 'gxc-img-placeholder';
      placeholder.setAttribute('data-placeholder-for', 'blocked-image');
      placeholder.style.cssText = [
        `min-width:${w}px`,
        `min-height:${h}px`,
        'max-width:100%',
        'padding:10px 14px',
        'display:inline-flex',
        'align-items:center',
        'justify-content:center',
        'border:1px dashed #888',
        'border-radius:8px',
        'background:rgba(128,128,128,0.12)',
        'color:#666',
        'font:12px/1.4 sans-serif',
        'box-sizing:border-box',
        'text-align:center',
      ].join(';');
      placeholder.textContent = alt ? `[图片无法加载: ${alt}]` : '[图片无法加载 (CORS)]';
      img.replaceWith(placeholder);
    });
  };

  const validateCanvasPng = (canvas) => {
    if (!canvas || typeof canvas.toDataURL !== 'function') {
      throw new Error('截图画布生成失败');
    }
    if (!(Number(canvas.width) > 0) || !(Number(canvas.height) > 0)) {
      throw new Error('截图画布尺寸无效 (0×0)');
    }
    const dataUrl = canvas.toDataURL('image/png');
    const prefix = 'data:image/png;base64,';
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith(prefix) || dataUrl.length <= prefix.length) {
      throw new Error('截图 PNG 数据无效');
    }
    return dataUrl;
  };

  const buildPartFilename = (baseFilename, index, total) => {
    if (total <= 1) return baseFilename;
    const stem = baseFilename.replace(/\.png$/i, '');
    return `${stem}_part${index + 1}.png`;
  };

  const triggerPngDownload = (dataUrl, filename) => {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const takeScreenshot = () => runExportJob(
    { btn: ssBtn, icon: 'camera', errorPrefix: '截图失败: ', fallbackError: '截图失败' },
    async (signal) => {
      if (typeof html2canvas === 'undefined') {
        showToast('html2canvas 未加载，无法截图', 'error');
        return;
      }
      showProgress('📷 正在准备截图...');

      let scrollEl = null;
      let isWindowScroller = false;
      let origOverflow = '';
      let origMaxH = '';
      let origScrollTop = 0;
      let stylesMutated = false;
      const origScrollX = window.scrollX || 0;
      const origScrollY = window.scrollY || 0;

      try {
        const target = document.querySelector('main') || document.body;
        if (!target) {
          showToast('未找到对话区域', 'error');
          return;
        }

        scrollEl = findScrollContainer();
        if (scrollEl) {
          isWindowScroller =
            scrollEl === document.scrollingElement ||
            scrollEl === document.documentElement ||
            scrollEl === document.body;
          origOverflow = scrollEl.style.overflow;
          origMaxH = scrollEl.style.maxHeight;
          origScrollTop = scrollEl.scrollTop;
        }

        if (getSetting('autoScroll') && scrollEl) {
          await autoScroll(scrollEl, signal);
          showProgress('📷 正在准备截图...');
        }
        if (signal.aborted) throw createAbortError();

        if (scrollEl) {
          scrollEl.style.overflow = 'visible';
          scrollEl.style.maxHeight = 'none';
          stylesMutated = true;
        }

        await sleep(300, signal);
        if (signal.aborted) throw createAbortError();

        const targetRect = measureElementRect(target);
        const targetWidth = Math.max(target.scrollWidth || 0, target.clientWidth || 0, Math.ceil(targetRect.width || 0));
        const targetHeight = Math.max(target.scrollHeight || 0, target.clientHeight || 0, Math.ceil(targetRect.height || 0));
        const { scale, maxPartCssHeight } = computeScreenshotLimits(targetWidth);
        const parts = planScreenshotParts(target, targetHeight, maxPartCssHeight);
        const blockedInfo = await collectBlockedImages(target);
        if (signal.aborted) throw createAbortError();
        const bgColor = resolveBackgroundColor(target);
        const baseFilename = buildFilename('png');
        const total = parts.length;

        for (let i = 0; i < total; i++) {
          if (signal.aborted) throw createAbortError();
          const part = parts[i];
          showProgress(total > 1 ? `📷 正在截图 (${i + 1}/${total})...` : '📷 正在截图...');

          const opts = {
            scale,
            useCORS: true,
            backgroundColor: bgColor,
            scrollX: 0,
            scrollY: 0,
            ignoreElements: isExporterUiNode,
            onclone: (clonedDoc, clonedTarget) => replaceBlockedImagesInClone(clonedDoc, clonedTarget, blockedInfo),
          };
          if (!part.fullTarget) {
            opts.x = 0;
            opts.y = Math.max(0, Math.floor(part.y));
            if (targetWidth > 0) opts.width = Math.ceil(targetWidth);
            opts.height = Math.max(1, Math.ceil(part.height));
          }

          const canvas = await html2canvas(target, opts);
          if (signal.aborted) throw createAbortError();
          const dataUrl = validateCanvasPng(canvas);
          const filename = buildPartFilename(baseFilename, i, total);
          triggerPngDownload(dataUrl, filename);

          if (i < total - 1) {
            await sleep(SCREENSHOT_DOWNLOAD_DELAY, signal);
          }
        }

        if (total > 1) {
          const stem = baseFilename.replace(/\.png$/i, '');
          showToast(`✓ 已保存 ${total} 张分段截图: ${stem}_part1..${total}.png`, 'success', 4000);
        } else {
          showToast(`✓ 截图已保存: ${baseFilename}`, 'success', 3000);
        }
      } finally {
        if (scrollEl) {
          if (stylesMutated) {
            scrollEl.style.overflow = origOverflow;
            scrollEl.style.maxHeight = origMaxH;
          }
          scrollEl.scrollTop = origScrollTop;
          if (isWindowScroller) {
            try { window.scrollTo(origScrollX, origScrollY); } catch { /* ignore */ }
          }
        }
      }
    }
  );

  // ===============================================================
  //  自动滚动（向上加载完整历史）
  // ===============================================================
  const autoScroll = async (container, signal) => {
    if (!container) return false;
    if (signal?.aborted) throw createAbortError();
    let prevH = 0, stable = 0, round = 0;
    const isWindowScroller =
      container === document.scrollingElement ||
      container === document.documentElement ||
      container === document.body;
    const origScrollX = isWindowScroller ? (window.scrollX || window.pageXOffset || 0) : 0;
    const origScrollY = isWindowScroller
      ? (window.scrollY || window.pageYOffset || document.documentElement.scrollTop || document.body.scrollTop || 0)
      : container.scrollTop;
    const restoreScroll = () => {
      try {
        if (isWindowScroller) window.scrollTo(origScrollX, origScrollY);
        else container.scrollTop = origScrollY;
      } catch { /* ignore */ }
    };

    showProgress('⏳ 正在加载对话历史...');
    try {
      while (round < MAX_SCROLL) {
        if (signal?.aborted) throw createAbortError();
        if (isWindowScroller) {
          window.scrollTo(0, 0);
        } else {
          container.scrollTop = 0;
        }
        await sleep(SCROLL_INTERVAL, signal);
        await sleep(SCROLL_SETTLE, signal);
        if (signal?.aborted) throw createAbortError();

        const h = isWindowScroller
          ? (document.documentElement.scrollHeight || document.body.scrollHeight)
          : container.scrollHeight;

        if (h === prevH) {
          stable++;
          if (stable >= STABLE_NEEDED) break;
        } else {
          stable = 0;
          prevH = h;
        }
        round++;
        if (round % 5 === 0) showProgress(`⏳ 正在加载对话历史... (${round} 轮)`);
      }
      return round < MAX_SCROLL;
    } catch (err) {
      if (isAbortError(err) || signal?.aborted) {
        restoreScroll();
        throw createAbortError();
      }
      throw err;
    } finally {
      hideProgress();
    }
  };

  // ===============================================================
  //  工具函数
  // ===============================================================
  const createAbortError = () => {
    const err = new Error('Export canceled');
    err.name = 'AbortError';
    return err;
  };
  const isAbortError = (err) => !!err && err.name === 'AbortError';

  const sleep = (ms, signal) => new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError());
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError());
    };
    const timer = setTimeout(() => {
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
  });

  const copyToClipboard = async (text) => {
    if (typeof GM_setClipboard !== 'undefined') {
      try { GM_setClipboard(text, 'text'); return true; } catch {}
    }
    try { await navigator.clipboard.writeText(text); return true; } catch {}
    return false;
  };

  const downloadFile = (filename, content, mime) => {
    const blob = new Blob([content], { type: (mime || 'text/plain') + ';charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // ===============================================================
  //  UI: 主题检测与同步
  // ===============================================================
  const parseRgb = (colorStr) => {
    if (!colorStr || typeof colorStr !== 'string') return null;
    const s = colorStr.trim().toLowerCase();
    if (!s || s === 'transparent') return null;
    const m = s.match(/^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/);
    if (!m) return null;
    const r = Number(m[1]), g = Number(m[2]), b = Number(m[3]);
    let a = 1;
    if (m[4] !== undefined) {
      a = m[4].endsWith('%') ? Number(m[4].slice(0, -1)) / 100 : Number(m[4]);
    }
    if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b) || !Number.isFinite(a) || a <= 0) return null;
    return { r, g, b, a };
  };

  const detectPageTheme = () => {
    const roots = [document.body, document.documentElement].filter(Boolean);
    for (const root of roots) {
      for (const attr of ['data-theme', 'data-color-scheme', 'data-color-mode', 'data-desktop-ui']) {
        const val = (root.getAttribute?.(attr) || '').trim().toLowerCase();
        if (val === 'dark') return 'dark';
        if (val === 'light') return 'light';
      }
    }
    for (const root of roots) {
      const cls = root.classList;
      if (!cls) continue;
      if (cls.contains('dark') || cls.contains('dark-theme') || cls.contains('theme-dark')) return 'dark';
      if (cls.contains('light') || cls.contains('light-theme') || cls.contains('theme-light')) return 'light';
    }
    const bgCandidates = [
      document.body,
      document.documentElement,
      document.querySelector('chat-app'),
      document.querySelector('main'),
    ].filter(Boolean);
    for (const node of bgCandidates) {
      try {
        const rgb = parseRgb(getComputedStyle(node).backgroundColor);
        if (rgb) {
          const lum = (0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b) / 255;
          return lum < 0.5 ? 'dark' : 'light';
        }
      } catch { /* ignore */ }
    }
    for (const node of [document.documentElement, document.body].filter(Boolean)) {
      try {
        const cs = (node.style?.colorScheme || getComputedStyle(node).colorScheme || '').trim().toLowerCase();
        if (/^dark$/.test(cs)) return 'dark';
        if (/^light$/.test(cs)) return 'light';
      } catch { /* ignore */ }
    }
    try {
      if (window.matchMedia?.('(prefers-color-scheme: dark)')?.matches) return 'dark';
    } catch { /* ignore */ }
    return 'light';
  };

  const resolveTheme = () => {
    const mode = getSetting('theme');
    return (mode === 'dark' || mode === 'light') ? mode : detectPageTheme();
  };

  const resolveBackgroundColor = (target) => {
    for (const node of [target, document.body, document.documentElement].filter(Boolean)) {
      try {
        const bg = getComputedStyle(node).backgroundColor;
        if (parseRgb(bg)) return bg;
      } catch { /* ignore */ }
    }
    return resolveTheme() === 'dark' ? '#0a0a0a' : '#ffffff';
  };

  const applyTheme = () => {
    if (typeof document === 'undefined') return;
    const theme = resolveTheme();
    document.querySelectorAll('.gxc-bar, .gxc-toast, .gxc-progress, .gxc-overlay').forEach(node => {
      if (node.dataset.theme !== theme) node.dataset.theme = theme;
    });
  };

  let themeWatcherStarted = false;
  const startThemeWatcher = () => {
    if (themeWatcherStarted) return;
    themeWatcherStarted = true;
    const onMutate = () => {
      if (typeof document === 'undefined' || typeof window === 'undefined') return;
      applyTheme();
    };
    const opts = { attributes: true, attributeFilter: ['class', 'style', 'data-theme', 'data-color-scheme', 'data-color-mode', 'data-desktop-ui'] };
    if (document.documentElement) new MutationObserver(onMutate).observe(document.documentElement, opts);
    if (document.body) new MutationObserver(onMutate).observe(document.body, opts);
    try {
      const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
      mq?.addEventListener?.('change', onMutate);
    } catch { /* ignore */ }
  };

  // ===============================================================
  //  UI: 样式（与 Gemini 脚本布局一致，Grok 橙色强调）
  // ===============================================================
  let styleEl = null;
  const injectStyles = () => {
    if (isDisabledRoute() || document.getElementById('gxc-styles')) return;
    if (styleEl) {
      if (!styleEl.isConnected) (document.head || document.documentElement).appendChild(styleEl);
      return;
    }
    const css = `
      .gxc-bar, .gxc-toast, .gxc-progress, .gxc-overlay,
      .gxc-bar[data-theme="light"], .gxc-toast[data-theme="light"], .gxc-progress[data-theme="light"], .gxc-overlay[data-theme="light"] {
        color-scheme: light;
        --gxc-bg: #ffffff;
        --gxc-surface: #ffffff;
        --gxc-surface-hover: #fff7ed;
        --gxc-fg: #1a1a1a;
        --gxc-text: #1a1a1a;
        --gxc-muted: #666666;
        --gxc-border: #d4d4d4;
        --gxc-divider: #e5e5e5;
        --gxc-accent: #ea580c;
        --gxc-accent-hover: #c2410c;
        --gxc-accent-fg: #ea580c;
        --gxc-accent-disabled: #fdba74;
        --gxc-accent-ring: rgba(234,88,12,0.18);
        --gxc-accent-shadow: rgba(234,88,12,0.3);
        --gxc-spinner-track: rgba(234,88,12,0.2);
        --gxc-progress-bg: rgba(255,255,255,0.95);
        --gxc-overlay-bg: rgba(0,0,0,0.4);
        --gxc-shadow: 0 2px 8px rgba(0,0,0,0.12), 0 1px 2px rgba(0,0,0,0.08);
        --gxc-modal-shadow: 0 8px 32px rgba(0,0,0,0.2);
        --gxc-toggle-bg: #d4d4d4;
        --gxc-toggle-knob: #ffffff;
        --gxc-preview-bg: #fafafa;
        --gxc-var-bg: #ffedd5;
        --gxc-var-hover-bg: #fed7aa;
        --gxc-var-fg: #c2410c;
        --gxc-selected-bg: #fff7ed;
        --gxc-selected-hover-bg: #ffedd5;
        --gxc-toast-info: #ea580c;
        --gxc-toast-success: #16a34a;
        --gxc-toast-error: #dc2626;
      }

      .gxc-bar[data-theme="dark"], .gxc-toast[data-theme="dark"], .gxc-progress[data-theme="dark"], .gxc-overlay[data-theme="dark"] {
        color-scheme: dark;
        --gxc-bg: #141414;
        --gxc-surface: #1a1a1a;
        --gxc-surface-hover: #262626;
        --gxc-fg: #f5f5f5;
        --gxc-text: #e8e8e8;
        --gxc-muted: #a3a3a3;
        --gxc-border: #333333;
        --gxc-divider: #2a2a2a;
        --gxc-accent: #ea580c;
        --gxc-accent-hover: #c2410c;
        --gxc-accent-fg: #fb923c;
        --gxc-accent-disabled: #9a3412;
        --gxc-accent-ring: rgba(234,88,12,0.2);
        --gxc-accent-shadow: rgba(234,88,12,0.4);
        --gxc-spinner-track: rgba(234,88,12,0.25);
        --gxc-progress-bg: rgba(20,20,20,0.94);
        --gxc-overlay-bg: rgba(0,0,0,0.55);
        --gxc-shadow: 0 2px 8px rgba(0,0,0,0.24), 0 1px 2px rgba(0,0,0,0.14);
        --gxc-modal-shadow: 0 8px 32px rgba(0,0,0,0.45);
        --gxc-toggle-bg: #404040;
        --gxc-toggle-knob: #ffffff;
        --gxc-preview-bg: #0a0a0a;
        --gxc-var-bg: rgba(234,88,12,0.15);
        --gxc-var-hover-bg: rgba(234,88,12,0.28);
        --gxc-var-fg: #fb923c;
        --gxc-selected-bg: rgba(234,88,12,0.14);
        --gxc-selected-hover-bg: rgba(234,88,12,0.22);
        --gxc-toast-info: #ea580c;
        --gxc-toast-success: #16a34a;
        --gxc-toast-error: #dc2626;
      }

      .gxc-toast {
        position: fixed; top: 72px; left: 50%; transform: translateX(-50%);
        z-index: 2147483647; padding: 10px 24px; border-radius: 24px;
        font: 500 14px/1.4 Inter, system-ui, -apple-system, sans-serif;
        color: #fff; box-shadow: 0 4px 24px rgba(0,0,0,0.25);
        animation: gxcSlideDown 0.35s cubic-bezier(0.16,1,0.3,1);
        pointer-events: none; white-space: nowrap;
      }
      .gxc-toast.success { background: var(--gxc-toast-success); }
      .gxc-toast.error { background: var(--gxc-toast-error); }
      .gxc-toast.info { background: var(--gxc-toast-info); }

      .gxc-bar {
        position: fixed; top: 0; left: 50%; transform: translateX(-50%);
        z-index: 2147483646; display: flex; flex-direction: column; align-items: center;
        width: max-content; max-width: calc(100vw - 16px);
        pointer-events: none;
      }
      .gxc-bar-panel {
        display: flex; flex-wrap: wrap; align-items: center; justify-content: center;
        gap: 6px; padding: 10px 8px 6px;
        max-width: calc(100vw - 16px); box-sizing: border-box;
        pointer-events: auto;
        transition: transform 0.22s cubic-bezier(0.16,1,0.3,1), opacity 0.18s ease, visibility 0.18s ease;
        transform: translateY(0); opacity: 1; visibility: visible;
      }
      .gxc-bar[data-expanded="false"] .gxc-bar-panel {
        transform: translateY(-120%); opacity: 0; visibility: hidden; pointer-events: none;
      }
      .gxc-handle {
        position: absolute; top: 0; left: 50%; transform: translateX(-50%);
        display: inline-flex; align-items: center; justify-content: center; gap: 5px;
        pointer-events: auto; cursor: pointer; outline: none;
        background: var(--gxc-surface); color: var(--gxc-muted);
        border: 1px solid var(--gxc-border); box-shadow: var(--gxc-shadow);
        font: 500 12px/1 Inter, system-ui, -apple-system, sans-serif;
        white-space: nowrap;
        transition: transform 0.2s cubic-bezier(0.16,1,0.3,1), opacity 0.18s ease, color 0.18s ease, background 0.18s ease, border-color 0.18s ease;
      }
      .gxc-bar[data-mode="auto-hide"] .gxc-handle {
        top: 0; height: 28px; min-height: 28px; padding: 0 14px; border-top: none;
        border-radius: 0 0 12px 12px; opacity: 0.88;
      }
      .gxc-bar[data-mode="auto-hide"] .gxc-handle:hover,
      .gxc-bar[data-mode="auto-hide"] .gxc-handle:focus-visible {
        opacity: 1; color: var(--gxc-accent-fg); background: var(--gxc-surface-hover); border-color: var(--gxc-accent);
      }
      .gxc-bar[data-mode="collapsible"] .gxc-handle {
        top: 8px; height: 28px; min-height: 28px; padding: 0 14px; border-radius: 20px; opacity: 0.9;
      }
      .gxc-bar[data-mode="collapsible"] .gxc-handle:hover,
      .gxc-bar[data-mode="collapsible"] .gxc-handle:focus-visible {
        opacity: 1; color: var(--gxc-accent-fg); background: var(--gxc-surface-hover); border-color: var(--gxc-accent);
      }
      .gxc-bar[data-expanded="true"] .gxc-handle {
        opacity: 0; pointer-events: none; visibility: hidden;
        transform: translateX(-50%) translateY(-100%);
      }
      .gxc-btn {
        display: inline-flex; align-items: center; gap: 6px;
        padding: 8px 16px; border: none; border-radius: 24px;
        font: 500 13px/1 Inter, system-ui, -apple-system, sans-serif;
        cursor: pointer; transition: all 0.18s ease;
        box-shadow: var(--gxc-shadow);
        white-space: nowrap; outline: none;
      }
      .gxc-btn:active { transform: scale(0.97); }
      .gxc-btn-primary { background: var(--gxc-accent); color: #fff; }
      .gxc-btn-primary:hover { background: var(--gxc-accent-hover); box-shadow: 0 4px 14px var(--gxc-accent-shadow); }
      .gxc-btn-primary:disabled { background: var(--gxc-accent-disabled); cursor: not-allowed; box-shadow: none; }
      .gxc-btn-secondary { background: var(--gxc-surface); color: var(--gxc-accent-fg); border: 1px solid var(--gxc-border); }
      .gxc-btn-secondary:hover { background: var(--gxc-surface-hover); border-color: var(--gxc-accent); }
      .gxc-btn-secondary:disabled { opacity: 0.5; cursor: not-allowed; }
      .gxc-btn-icon { background: var(--gxc-surface); color: var(--gxc-muted); border: 1px solid var(--gxc-border); padding: 8px 10px; }
      .gxc-btn-icon:hover { background: var(--gxc-surface-hover); color: var(--gxc-accent-fg); }
      .gxc-btn-icon:disabled { opacity: 0.5; cursor: not-allowed; }
      .gxc-btn-outline.is-active { background: var(--gxc-var-bg); color: var(--gxc-accent-fg); border-color: var(--gxc-accent); }

      .gxc-select {
        padding: 7px 10px; border: 1px solid var(--gxc-border); border-radius: 24px;
        font: 500 13px/1 Inter, system-ui, -apple-system, sans-serif;
        background: var(--gxc-surface); color: var(--gxc-accent-fg); cursor: pointer; outline: none;
        box-shadow: var(--gxc-shadow);
      }
      .gxc-select:focus { border-color: var(--gxc-accent); }
      .gxc-select option { background: var(--gxc-bg); color: var(--gxc-text); }
      .gxc-handle:focus-visible,
      .gxc-btn:focus-visible,
      .gxc-select:focus-visible,
      .gxc-modal-close:focus-visible,
      .gxc-var:focus-visible {
        outline: 2px solid var(--gxc-accent);
        outline-offset: 2px;
        box-shadow: 0 0 0 4px var(--gxc-accent-ring);
      }
      .gxc-radio input:focus-visible {
        outline: 2px solid var(--gxc-accent);
        outline-offset: 2px;
      }
      .gxc-toggle input:focus-visible + .gxc-toggle-slider {
        outline: 2px solid var(--gxc-accent);
        outline-offset: 2px;
        box-shadow: 0 0 0 4px var(--gxc-accent-ring);
      }

      .gxc-spinner {
        display: inline-block; width: 15px; height: 15px;
        border: 2px solid rgba(255,255,255,0.35); border-top-color: #fff;
        border-radius: 50%; animation: gxcSpin 0.7s linear infinite;
      }
      .gxc-spinner.dark { border-color: var(--gxc-spinner-track); border-top-color: var(--gxc-accent); }

      .gxc-progress {
        position: fixed; top: 50px; left: 50%; transform: translateX(-50%);
        z-index: 2147483646; font: 12px/1 Inter, system-ui, sans-serif;
        color: var(--gxc-muted); background: var(--gxc-progress-bg); padding: 6px 12px 6px 16px;
        border-radius: 16px; box-shadow: 0 2px 8px rgba(0,0,0,0.22);
        border: 1px solid var(--gxc-divider);
        display: inline-flex; align-items: center; gap: 10px;
        pointer-events: auto;
      }
      .gxc-progress-text {
        white-space: nowrap;
        animation: gxcPulse 1.5s ease-in-out infinite;
      }
      .gxc-progress-cancel {
        display: inline-flex; align-items: center; justify-content: center;
        padding: 3px 10px; border-radius: 12px;
        border: 1px solid var(--gxc-border); background: var(--gxc-surface);
        color: var(--gxc-fg); font: 500 12px/1.2 Inter, system-ui, sans-serif;
        cursor: pointer; outline: none; white-space: nowrap;
        transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
      }
      .gxc-progress-cancel:hover {
        background: var(--gxc-surface-hover); border-color: var(--gxc-toast-error); color: var(--gxc-toast-error);
      }

      .gxc-overlay {
        position: fixed; inset: 0; background: var(--gxc-overlay-bg);
        z-index: 2147483646; display: flex; align-items: center; justify-content: center;
        animation: gxcFadeIn 0.2s ease;
      }
      .gxc-modal {
        background: var(--gxc-bg); border-radius: 16px; box-shadow: var(--gxc-modal-shadow);
        max-width: 560px; width: 90vw; max-height: 85vh; overflow: hidden;
        display: flex; flex-direction: column; animation: gxcModalIn 0.25s cubic-bezier(0.16,1,0.3,1);
        border: 1px solid var(--gxc-divider); color: var(--gxc-text);
      }
      .gxc-modal-header {
        padding: 20px 24px 16px; font: 600 18px/1.3 Inter, system-ui, sans-serif;
        border-bottom: 1px solid var(--gxc-divider); display: flex; justify-content: space-between; align-items: center;
      }
      .gxc-modal-body { flex: 1; overflow-y: auto; padding: 20px 24px; }
      .gxc-modal-footer { padding: 16px 24px; border-top: 1px solid var(--gxc-divider); display: flex; justify-content: flex-end; gap: 10px; }
      .gxc-modal-close {
        width: 32px; height: 32px; border: none; background: transparent; cursor: pointer;
        border-radius: 50%; display: flex; align-items: center; justify-content: center; color: var(--gxc-muted);
      }
      .gxc-modal-close:hover { background: var(--gxc-surface-hover); color: var(--gxc-fg); }

      .gxc-setting-row { margin-bottom: 18px; }
      .gxc-setting-label { font: 500 14px/1.3 Inter, system-ui, sans-serif; color: var(--gxc-fg); margin-bottom: 4px; }
      .gxc-setting-desc { font: 400 12px/1.4 Inter, system-ui, sans-serif; color: var(--gxc-muted); margin-bottom: 6px; }
      .gxc-input {
        width: 100%; padding: 8px 12px; border: 1px solid var(--gxc-border); border-radius: 8px;
        font: 400 14px/1.4 Inter, system-ui, sans-serif; outline: none; box-sizing: border-box;
        background: var(--gxc-surface); color: var(--gxc-text);
      }
      .gxc-input:focus { border-color: var(--gxc-accent); box-shadow: 0 0 0 2px var(--gxc-accent-ring); }

      .gxc-radio-group { display: flex; gap: 16px; flex-wrap: wrap; }
      .gxc-radio { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; font: 400 14px/1 Inter, system-ui, sans-serif; color: var(--gxc-text); }
      .gxc-radio input { cursor: pointer; accent-color: var(--gxc-accent); }

      .gxc-toggle { position: relative; display: inline-block; width: 40px; height: 22px; }
      .gxc-toggle input { opacity: 0; width: 0; height: 0; }
      .gxc-toggle-slider {
        position: absolute; cursor: pointer; inset: 0; background: var(--gxc-toggle-bg);
        border-radius: 22px; transition: 0.2s;
      }
      .gxc-toggle-slider::before {
        content: ''; position: absolute; height: 16px; width: 16px; left: 3px; bottom: 3px;
        background: var(--gxc-toggle-knob); border-radius: 50%; transition: 0.2s;
      }
      .gxc-toggle input:checked + .gxc-toggle-slider { background: var(--gxc-accent); }
      .gxc-toggle input:checked + .gxc-toggle-slider::before { transform: translateX(18px); }
      .gxc-toggle-row { display: flex; justify-content: space-between; align-items: center; }

      .gxc-preview {
        background: var(--gxc-preview-bg); border: 1px solid var(--gxc-divider); border-radius: 8px;
        padding: 16px; font: 400 13px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace;
        white-space: pre-wrap; word-wrap: break-word; max-height: 50vh; overflow-y: auto; color: var(--gxc-text);
      }

      .gxc-vars { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
      .gxc-var {
        display: inline-block; padding: 2px 8px; background: var(--gxc-var-bg); color: var(--gxc-var-fg);
        border-radius: 4px; font: 400 12px/1.4 monospace; cursor: pointer; user-select: all;
      }
      .gxc-var:hover { background: var(--gxc-var-hover-bg); }

      /* ---- 对话大纲选择性导出 ---- */
      .gxc-outline-modal { max-width: 580px; }
      .gxc-outline-controls {
        padding: 14px 24px 12px; display: flex; flex-direction: column; gap: 10px;
        border-bottom: 1px solid var(--gxc-divider); background: var(--gxc-bg);
      }
      .gxc-outline-search-wrap { position: relative; display: flex; align-items: center; }
      .gxc-outline-search-icon {
        position: absolute; left: 12px; display: inline-flex; color: var(--gxc-muted); pointer-events: none;
      }
      .gxc-outline-search { padding-left: 36px; }
      .gxc-outline-bulk { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
      .gxc-outline-count { font: 500 12px/1.4 Inter, system-ui, sans-serif; color: var(--gxc-muted); }
      .gxc-outline-count.is-empty { color: var(--gxc-toast-error); }
      .gxc-outline-bulk-actions { display: flex; align-items: center; gap: 12px; }
      .gxc-outline-link {
        border: none; background: transparent; padding: 2px 4px; cursor: pointer;
        font: 500 12px/1.4 Inter, system-ui, sans-serif; color: var(--gxc-muted);
      }
      .gxc-outline-link:hover { color: var(--gxc-fg); text-decoration: underline; }
      .gxc-outline-link.is-primary { color: var(--gxc-accent-fg); }
      .gxc-outline-list { max-height: 340px; overflow-y: auto; flex: 1; }
      .gxc-outline-row {
        display: flex; align-items: flex-start; gap: 10px; padding: 12px 24px;
        border-bottom: 1px solid var(--gxc-divider); background: var(--gxc-bg);
        transition: background 0.15s ease;
      }
      .gxc-outline-row:last-child { border-bottom: none; }
      .gxc-outline-row:hover { background: var(--gxc-surface-hover); }
      .gxc-outline-row.is-selected { background: var(--gxc-selected-bg); }
      .gxc-outline-row.is-selected:hover { background: var(--gxc-selected-hover-bg); }
      .gxc-outline-row-main {
        display: flex; align-items: flex-start; gap: 12px; flex: 1; min-width: 0; cursor: pointer;
      }
      .gxc-outline-checkbox {
        margin-top: 2px; width: 16px; height: 16px; flex-shrink: 0; cursor: pointer; accent-color: var(--gxc-accent);
      }
      .gxc-outline-content { flex: 1; min-width: 0; }
      .gxc-outline-q {
        font: 500 14px/1.4 Inter, system-ui, sans-serif; color: var(--gxc-fg);
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
      }
      .gxc-outline-num {
        display: inline-block; margin-right: 6px; font: 600 11px/1.2 Inter, system-ui, sans-serif;
        color: var(--gxc-accent-fg); opacity: 0.9;
      }
      .gxc-outline-a {
        font: 400 12px/1.45 Inter, system-ui, sans-serif; color: var(--gxc-muted);
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-top: 2px;
      }
      .gxc-outline-jump {
        flex-shrink: 0; display: inline-flex; align-items: center; gap: 3px;
        padding: 4px 8px; border: none; border-radius: 6px; background: transparent;
        color: var(--gxc-accent-fg); font: 500 12px/1 Inter, system-ui, sans-serif;
        cursor: pointer; transition: background 0.15s ease;
      }
      .gxc-outline-jump:hover { background: var(--gxc-var-bg); }
      .gxc-outline-empty {
        padding: 36px 24px; text-align: center; color: var(--gxc-muted);
        font: 400 13px/1.5 Inter, system-ui, sans-serif;
      }
      .gxc-outline-footer { justify-content: space-between; align-items: center; flex-wrap: wrap; }
      .gxc-outline-footer-right { display: flex; align-items: center; gap: 10px; }

      @keyframes gxcSpin { to { transform: rotate(360deg); } }
      @keyframes gxcSlideDown { from { opacity:0; transform: translateX(-50%) translateY(-10px); } to { opacity:1; transform: translateX(-50%) translateY(0); } }
      @keyframes gxcPulse { 0%,100% { opacity:1; } 50% { opacity:0.5; } }
      @keyframes gxcFadeIn { from { opacity: 0; } to { opacity: 1; } }
      @keyframes gxcModalIn { from { opacity: 0; transform: scale(0.95) translateY(-10px); } to { opacity: 1; transform: scale(1) translateY(0); } }
    `;
    styleEl = document.createElement('style');
    styleEl.id = 'gxc-styles';
    styleEl.textContent = css;
    (document.head || document.documentElement).appendChild(styleEl);
  };

  // ===============================================================
  //  UI: Toast & Progress
  // ===============================================================
  let toastTimer = null;
  const showToast = (msg, type = 'info', duration = 2600) => {
    if (toastTimer) clearTimeout(toastTimer);
    document.querySelector('.gxc-toast')?.remove();
    const t = document.createElement('div');
    t.className = `gxc-toast ${type}`;
    t.dataset.theme = resolveTheme();
    t.setAttribute('data-rx-ignore', '1');
    t.textContent = msg;
    document.body.appendChild(t);
    toastTimer = setTimeout(() => {
      t.style.transition = 'opacity 0.3s';
      t.style.opacity = '0';
      setTimeout(() => t.remove(), 300);
    }, duration);
  };

  let progressEl = null, progressTextEl = null, progressCancelBtn = null;
  const showProgress = (text) => {
    if (!progressEl || !progressEl.isConnected) {
      progressEl = document.createElement('div');
      progressEl.className = 'gxc-progress';
      progressEl.setAttribute('data-rx-ignore', '1');
      progressTextEl = document.createElement('span');
      progressTextEl.className = 'gxc-progress-text';
      progressCancelBtn = document.createElement('button');
      progressCancelBtn.type = 'button';
      progressCancelBtn.className = 'gxc-progress-cancel';
      progressCancelBtn.textContent = '取消';
      progressCancelBtn.title = '取消导出 (Esc)';
      progressCancelBtn.setAttribute('aria-label', '取消导出');
      progressCancelBtn.addEventListener('click', () => cancelActiveJob());
      progressEl.appendChild(progressTextEl);
      progressEl.appendChild(progressCancelBtn);
      document.body.appendChild(progressEl);
    }
    progressEl.dataset.theme = resolveTheme();
    progressTextEl.textContent = text;
    if (progressCancelBtn) progressCancelBtn.style.display = activeJob ? '' : 'none';
    progressEl.style.display = 'inline-flex';
  };
  const hideProgress = () => { if (progressEl) progressEl.style.display = 'none'; };

  // ===============================================================
  //  UI: 图标 SVG & 纯 DOM 构建工具 (兼容 Trusted Types CSP)
  // ===============================================================
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const ICON_SPECS = {
    copy: {
      size: 16,
      shapes: [
        ['rect', { x: '9', y: '9', width: '13', height: '13', rx: '2' }],
        ['path', { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' }],
      ],
    },
    save: {
      size: 16,
      shapes: [
        ['path', { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' }],
        ['polyline', { points: '7 10 12 15 17 10' }],
        ['line', { x1: '12', y1: '15', x2: '12', y2: '3' }],
      ],
    },
    camera: {
      size: 16,
      shapes: [
        ['path', { d: 'M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z' }],
        ['circle', { cx: '12', cy: '13', r: '4' }],
      ],
    },
    gear: {
      size: 16,
      shapes: [
        ['circle', { cx: '12', cy: '12', r: '3' }],
        ['path', { d: 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z' }],
      ],
    },
    eye: {
      size: 16,
      shapes: [
        ['path', { d: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z' }],
        ['circle', { cx: '12', cy: '12', r: '3' }],
      ],
    },
    close: {
      size: 20,
      shapes: [
        ['line', { x1: '18', y1: '6', x2: '6', y2: '18' }],
        ['line', { x1: '6', y1: '6', x2: '18', y2: '18' }],
      ],
    },
    chevronDown: {
      size: 14,
      shapes: [
        ['polyline', { points: '6 9 12 15 18 9' }],
      ],
    },
    chevronUp: {
      size: 16,
      shapes: [
        ['polyline', { points: '18 15 12 9 6 15' }],
      ],
    },
    pin: {
      size: 15,
      shapes: [
        ['line', { x1: '12', y1: '17', x2: '12', y2: '22' }],
        ['path', { d: 'M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z' }],
      ],
    },
    list: {
      size: 16,
      shapes: [
        ['line', { x1: '8', y1: '6', x2: '21', y2: '6' }],
        ['line', { x1: '8', y1: '12', x2: '21', y2: '12' }],
        ['line', { x1: '8', y1: '18', x2: '21', y2: '18' }],
        ['line', { x1: '3', y1: '6', x2: '3.01', y2: '6' }],
        ['line', { x1: '3', y1: '12', x2: '3.01', y2: '12' }],
        ['line', { x1: '3', y1: '18', x2: '3.01', y2: '18' }],
      ],
    },
    search: {
      size: 16,
      shapes: [
        ['circle', { cx: '11', cy: '11', r: '8' }],
        ['line', { x1: '21', y1: '21', x2: '16.65', y2: '16.65' }],
      ],
    },
    arrowUpRight: {
      size: 13,
      shapes: [
        ['line', { x1: '7', y1: '17', x2: '17', y2: '7' }],
        ['polyline', { points: '7 7 17 7 17 17' }],
      ],
    },
    pinOff: {
      size: 15,
      shapes: [
        ['line', { x1: '2', y1: '2', x2: '22', y2: '22' }],
        ['line', { x1: '12', y1: '17', x2: '12', y2: '22' }],
        ['path', { d: 'M9 9v1.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V17h12' }],
        ['path', { d: 'M15 9.34V6h1a2 2 0 0 0 0-4H7.89' }],
      ],
    },
  };

  const createIcon = (name) => {
    const spec = ICON_SPECS[name];
    if (!spec) return document.createTextNode('');
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('width', String(spec.size));
    svg.setAttribute('height', String(spec.size));
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    for (const [tag, attrs] of spec.shapes) {
      const node = document.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
      svg.appendChild(node);
    }
    return svg;
  };

  const el = (tag, props, ...children) => {
    const node = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (v === undefined || v === null) continue;
        if (k === 'className') node.className = v;
        else if (k === 'id' || k === 'type' || k === 'name' || k === 'value' || k === 'checked' || k === 'title') node[k] = v;
        else if (k === 'dataset' && typeof v === 'object') {
          for (const [dk, dv] of Object.entries(v)) node.dataset[dk] = dv;
        } else if (k === 'style') {
          if (typeof v === 'string') node.style.cssText = v;
          else if (typeof v === 'object') Object.assign(node.style, v);
        } else {
          node.setAttribute(k, String(v));
        }
      }
    }
    for (const child of children.flat()) {
      if (child === undefined || child === null || child === false) continue;
      node.appendChild(typeof child === 'string' || typeof child === 'number' ? document.createTextNode(String(child)) : child);
    }
    return node;
  };

  const setButtonContent = (btn, iconName, label) => {
    if (!btn) return;
    btn.textContent = '';
    if (iconName) btn.appendChild(createIcon(iconName));
    if (label) btn.appendChild(el('span', null, label));
  };

  // ===============================================================
  //  UI: 按钮栏
  // ===============================================================
  let initialized = false;
  let btnBar = null, barPanel = null, handleBtn = null, toggleBtn = null;
  let copyBtn = null, dlBtn = null, outlineBtn = null, ssBtn = null, pvBtn = null, formatSelect = null;
  let hoverExpanded = false, isPointerInside = false, isFocusInside = false;
  let collapsibleNextAction = 'collapse';
  let busyCount = 0, hideTimer = null;
  let activeJob = null, activeModalClose = null;
  let cleanupOutlineKeydown = null;
  let keepAliveTimer = null, visibilityListenerAdded = false, routeHooksInstalled = false;

  const setActionControlsDisabled = (disabled) => {
    for (const btn of [copyBtn, dlBtn, outlineBtn, ssBtn, pvBtn]) {
      if (btn) btn.disabled = disabled;
    }
  };

  const cancelActiveJob = (silent = false) => {
    if (!activeJob || activeJob.controller.signal.aborted) return false;
    if (silent) activeJob.silent = true;
    activeJob.controller.abort();
    return true;
  };

  const clearHideTimer = () => {
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
  };

  const scheduleAutoHide = () => {
    clearHideTimer();
    if (getSetting('toolbarMode') !== 'auto-hide') return;
    hideTimer = setTimeout(() => {
      hideTimer = null;
      if (typeof document === 'undefined') return;
      if (getSetting('toolbarMode') !== 'auto-hide') return;
      if (isPointerInside || isFocusInside || busyCount > 0 || document.querySelector('.gxc-overlay')) return;
      try {
        if (barPanel?.matches?.(':hover') || handleBtn?.matches?.(':hover')) return;
      } catch { /* ignore */ }
      hoverExpanded = false;
      applyToolbarState();
    }, 260);
  };

  const applyToolbarState = () => {
    if (!btnBar) return;
    const rawMode = getSetting('toolbarMode');
    const mode = (rawMode === 'auto-hide' || rawMode === 'collapsible' || rawMode === 'always') ? rawMode : 'auto-hide';
    const collapsed = !!getSetting('toolbarCollapsed');
    const hasOverlay = typeof document !== 'undefined' && !!document.querySelector('.gxc-overlay');
    const expanded = mode === 'always'
      ? true
      : mode === 'collapsible'
        ? !collapsed
        : (hoverExpanded || isFocusInside || busyCount > 0 || hasOverlay);

    btnBar.dataset.mode = mode;
    btnBar.dataset.expanded = String(expanded);

    if (handleBtn) {
      handleBtn.setAttribute('aria-expanded', String(expanded));
      handleBtn.setAttribute('aria-label', mode === 'auto-hide' ? '展开导出工具栏' : '展开已折叠的导出工具栏');
      handleBtn.title = mode === 'auto-hide' ? '悬停或点击展开导出工具栏' : '展开导出工具栏';
    }
    if (toggleBtn) {
      if (mode === 'auto-hide') {
        setButtonContent(toggleBtn, 'pin');
        toggleBtn.dataset.action = 'pin';
        toggleBtn.title = '固定展开（退出自动隐藏）';
        toggleBtn.setAttribute('aria-label', '固定展开');
      } else if (mode === 'collapsible' && collapsibleNextAction === 'auto-hide') {
        setButtonContent(toggleBtn, 'pinOff');
        toggleBtn.dataset.action = 'auto-hide';
        toggleBtn.title = '恢复自动隐藏（顶部悬停展开）';
        toggleBtn.setAttribute('aria-label', '恢复自动隐藏');
      } else {
        setButtonContent(toggleBtn, 'chevronUp');
        toggleBtn.dataset.action = 'collapse';
        toggleBtn.title = '折叠工具栏（再次展开后可切回自动隐藏）';
        toggleBtn.setAttribute('aria-label', '折叠工具栏');
      }
    }
  };

  const setOutlineButtonActive = (active) => {
    if (!outlineBtn) return;
    outlineBtn.classList.toggle('is-active', !!active);
    outlineBtn.setAttribute('aria-pressed', String(!!active));
  };

  const unmountUI = () => {
    cancelActiveJob(true);
    if (activeModalClose) activeModalClose();
    clearHideTimer();
    if (cleanupOutlineKeydown) {
      cleanupOutlineKeydown();
      cleanupOutlineKeydown = null;
    }
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    hoverExpanded = false;
    isPointerInside = false;
    isFocusInside = false;
    btnBar?.remove();
    btnBar = null; barPanel = null; handleBtn = null; toggleBtn = null;
    copyBtn = null; dlBtn = null; outlineBtn = null; ssBtn = null; pvBtn = null; formatSelect = null;
    document.querySelectorAll('.gxc-overlay, .gxc-toast, .gxc-progress').forEach(node => node.remove());
    if (progressEl) {
      progressEl.remove();
      progressEl = null;
      progressTextEl = null;
      progressCancelBtn = null;
    }
  };

  const createButtonBar = () => {
    if (isDisabledRoute() || !document.body || (btnBar && btnBar.isConnected)) return;
    btnBar = document.createElement('div');
    btnBar.className = 'gxc-bar';
    btnBar.dataset.theme = resolveTheme();
    btnBar.setAttribute('data-rx-ignore', '1');

    handleBtn = document.createElement('button');
    handleBtn.type = 'button';
    handleBtn.className = 'gxc-handle';
    handleBtn.appendChild(createIcon('chevronDown'));
    handleBtn.appendChild(el('span', { className: 'gxc-handle-label' }, 'Export'));
    handleBtn.addEventListener('click', () => {
      const mode = getSetting('toolbarMode');
      clearHideTimer();
      if (mode === 'auto-hide') {
        hoverExpanded = true;
        applyToolbarState();
      } else if (mode === 'collapsible') {
        setSetting('toolbarCollapsed', false);
        applyToolbarState();
      }
    });

    barPanel = document.createElement('div');
    barPanel.className = 'gxc-bar-panel';

    formatSelect = document.createElement('select');
    formatSelect.className = 'gxc-select';
    formatSelect.title = '选择导出格式';
    formatSelect.setAttribute('aria-label', '选择导出格式');
    [
      { v: 'md',   l: 'Markdown' },
      { v: 'html', l: 'HTML' },
      { v: 'json', l: 'JSON' },
      { v: 'txt',  l: 'Text' },
    ].forEach(f => {
      const opt = document.createElement('option');
      opt.value = f.v; opt.textContent = f.l;
      if (f.v === getSetting('exportFormat')) opt.selected = true;
      formatSelect.appendChild(opt);
    });
    formatSelect.addEventListener('change', () => {
      setSetting('exportFormat', formatSelect.value);
      const outlineSave = document.getElementById('gxc-outline-save');
      if (outlineSave) outlineSave.textContent = `Save Selected (.${formatSelect.value})`;
      log('Format changed to:', formatSelect.value);
    });

    copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'gxc-btn gxc-btn-primary';
    setButtonContent(copyBtn, 'copy', 'Copy');
    copyBtn.title = '一键复制对话 (Ctrl+Shift+C)';
    copyBtn.addEventListener('click', handleCopy);

    dlBtn = document.createElement('button');
    dlBtn.type = 'button';
    dlBtn.className = 'gxc-btn gxc-btn-secondary';
    setButtonContent(dlBtn, 'save', 'Save');
    dlBtn.title = '下载对话文件 (Ctrl+Shift+S)';
    dlBtn.addEventListener('click', handleDownload);

    outlineBtn = document.createElement('button');
    outlineBtn.type = 'button';
    outlineBtn.className = 'gxc-btn gxc-btn-icon gxc-btn-outline';
    setButtonContent(outlineBtn, 'list');
    outlineBtn.title = '对话大纲与选择性导出';
    outlineBtn.setAttribute('aria-label', '对话大纲与选择性导出');
    outlineBtn.setAttribute('aria-pressed', 'false');
    outlineBtn.addEventListener('click', handleOutline);

    ssBtn = document.createElement('button');
    ssBtn.type = 'button';
    ssBtn.className = 'gxc-btn gxc-btn-icon';
    setButtonContent(ssBtn, 'camera');
    ssBtn.title = '截图保存为 PNG';
    ssBtn.setAttribute('aria-label', '截图保存为 PNG');
    ssBtn.addEventListener('click', takeScreenshot);

    pvBtn = document.createElement('button');
    pvBtn.type = 'button';
    pvBtn.className = 'gxc-btn gxc-btn-icon';
    setButtonContent(pvBtn, 'eye');
    pvBtn.title = '预览导出内容';
    pvBtn.setAttribute('aria-label', '预览导出内容');
    pvBtn.addEventListener('click', handlePreview);

    const setBtn = document.createElement('button');
    setBtn.type = 'button';
    setBtn.className = 'gxc-btn gxc-btn-icon';
    setButtonContent(setBtn, 'gear');
    setBtn.title = '设置';
    setBtn.setAttribute('aria-label', '设置');
    setBtn.addEventListener('click', openSettings);

    toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'gxc-btn gxc-btn-icon gxc-btn-collapse';
    toggleBtn.addEventListener('click', () => {
      const mode = getSetting('toolbarMode');
      clearHideTimer();
      if (mode === 'auto-hide') {
        setSetting('toolbarMode', 'collapsible');
        setSetting('toolbarCollapsed', false);
        collapsibleNextAction = 'collapse';
        hoverExpanded = false;
        applyToolbarState();
        showToast('📌 工具栏已固定展开', 'info', 1800);
      } else if (mode === 'collapsible' && collapsibleNextAction === 'auto-hide') {
        setSetting('toolbarMode', 'auto-hide');
        setSetting('toolbarCollapsed', false);
        collapsibleNextAction = 'collapse';
        hoverExpanded = false;
        isPointerInside = false;
        isFocusInside = false;
        applyToolbarState();
        showToast('✨ 已恢复自动隐藏模式', 'info', 1800);
      } else {
        if (mode === 'always') setSetting('toolbarMode', 'collapsible');
        setSetting('toolbarCollapsed', true);
        collapsibleNextAction = 'auto-hide';
        hoverExpanded = false;
        isPointerInside = false;
        isFocusInside = false;
        applyToolbarState();
      }
    });

    const onEnter = () => {
      isPointerInside = true;
      clearHideTimer();
      if (getSetting('toolbarMode') === 'auto-hide') {
        hoverExpanded = true;
        applyToolbarState();
      }
    };
    const onLeave = (e) => {
      if (e.relatedTarget && btnBar && btnBar.contains(e.relatedTarget)) return;
      isPointerInside = false;
      scheduleAutoHide();
    };

    btnBar.addEventListener('mouseenter', onEnter);
    btnBar.addEventListener('mouseleave', onLeave);
    handleBtn.addEventListener('mouseenter', onEnter);
    barPanel.addEventListener('mouseenter', onEnter);
    barPanel.addEventListener('mouseleave', onLeave);

    btnBar.addEventListener('focusin', () => {
      isFocusInside = true;
      clearHideTimer();
      applyToolbarState();
    });
    btnBar.addEventListener('focusout', () => {
      setTimeout(() => {
        if (typeof document === 'undefined' || !btnBar) return;
        if (btnBar.contains(document.activeElement)) return;
        isFocusInside = false;
        applyToolbarState();
        if (!isPointerInside) scheduleAutoHide();
      }, 0);
    });

    barPanel.appendChild(formatSelect);
    barPanel.appendChild(copyBtn);
    barPanel.appendChild(dlBtn);
    barPanel.appendChild(outlineBtn);
    barPanel.appendChild(ssBtn);
    barPanel.appendChild(pvBtn);
    barPanel.appendChild(setBtn);
    barPanel.appendChild(toggleBtn);
    btnBar.appendChild(handleBtn);
    btnBar.appendChild(barPanel);
    document.body.appendChild(btnBar);
    applyToolbarState();
  };

  const setBtnLoading = (btn, loading, iconName, label) => {
    if (!btn) return;
    if (loading) {
      btn.disabled = true;
      const dark = btn.classList.contains('gxc-btn-secondary') || btn.classList.contains('gxc-btn-icon');
      btn.textContent = '';
      btn.appendChild(el('span', { className: `gxc-spinner${dark ? ' dark' : ''}` }));
    } else {
      btn.disabled = false;
      setButtonContent(btn, iconName, label);
    }
  };

  // ===============================================================
  //  UI: 设置对话框
  // ===============================================================
  const openSettings = () => {
    if (activeModalClose) activeModalClose();
    if (cleanupOutlineKeydown) { cleanupOutlineKeydown(); cleanupOutlineKeydown = null; }
    setOutlineButtonActive(false);
    document.querySelector('.gxc-overlay')?.remove();
    const S = getAllSettings();

    const makeToggleRow = (id, labelText, descText, checked) =>
      el('div', { className: 'gxc-setting-row gxc-toggle-row' },
        el('div', null,
          el('div', { className: 'gxc-setting-label' }, labelText),
          el('div', { className: 'gxc-setting-desc' }, descText),
        ),
        el('label', { className: 'gxc-toggle' },
          el('input', { type: 'checkbox', id, checked, 'aria-label': labelText }),
          el('span', { className: 'gxc-toggle-slider' }),
        ),
      );

    const closeBtn = el('button', { type: 'button', className: 'gxc-modal-close', title: '关闭设置', 'aria-label': '关闭设置' }, createIcon('close'));
    const resetBtn = el('button', { type: 'button', className: 'gxc-btn gxc-btn-secondary', id: 'gxc-reset' }, '恢复默认');
    const saveBtn  = el('button', { type: 'button', className: 'gxc-btn gxc-btn-primary', id: 'gxc-save' }, '保存设置');

    const overlay = el('div', { className: 'gxc-overlay', 'data-rx-ignore': '1', dataset: { theme: resolveTheme() } },
      el('div', { className: 'gxc-modal' },
        el('div', { className: 'gxc-modal-header' },
          el('span', null, '⚙️ 导出设置 · Grok'),
          closeBtn,
        ),
        el('div', { className: 'gxc-modal-body' },
          el('div', { className: 'gxc-setting-row' },
            el('div', { className: 'gxc-setting-label' }, '主题模式'),
            el('div', { className: 'gxc-radio-group', id: 'gxc-theme-group' },
              [
                { value: 'auto',  label: '自动 (跟随页面)' },
                { value: 'light', label: '浅色' },
                { value: 'dark',  label: '深色' },
              ].map(t => el('label', { className: 'gxc-radio' },
                el('input', { type: 'radio', name: 'gxc-theme', value: t.value, checked: S.theme === t.value }),
                ' ' + t.label,
              )),
            ),
          ),
          el('div', { className: 'gxc-setting-row' },
            el('div', { className: 'gxc-setting-label' }, '工具栏显示模式'),
            el('div', { className: 'gxc-radio-group', id: 'gxc-toolbar-mode-group' },
              [
                { value: 'auto-hide',   label: '自动隐藏 (顶部悬停展开)' },
                { value: 'collapsible', label: '手动折叠' },
                { value: 'always',      label: '常驻展开' },
              ].map(m => el('label', { className: 'gxc-radio' },
                el('input', { type: 'radio', name: 'gxc-toolbar-mode', value: m.value, checked: S.toolbarMode === m.value }),
                ' ' + m.label,
              )),
            ),
          ),
          el('div', { className: 'gxc-setting-row' },
            el('div', { className: 'gxc-setting-label' }, '导出格式'),
            el('div', { className: 'gxc-radio-group', id: 'gxc-fmt-group' },
              [
                { value: 'md',   label: 'Markdown' },
                { value: 'html', label: 'HTML' },
                { value: 'json', label: 'JSON' },
                { value: 'txt',  label: 'Text' },
              ].map(f => el('label', { className: 'gxc-radio' },
                el('input', { type: 'radio', name: 'gxc-fmt', value: f.value, checked: S.exportFormat === f.value }),
                ' ' + f.label,
              )),
            ),
          ),
          el('div', { className: 'gxc-setting-row' },
            el('div', { className: 'gxc-setting-label' }, '文件名格式'),
            el('div', { className: 'gxc-setting-desc' }, '可用变量: {title} {date} {timestamp}'),
            el('input', { className: 'gxc-input', id: 'gxc-filename', value: S.filenameFormat, 'aria-label': '文件名格式' }),
            el('div', { className: 'gxc-vars' },
              ['title', 'date', 'timestamp'].map(v =>
                el('span', { className: 'gxc-var', role: 'button', tabindex: '0', 'aria-label': `插入变量 {${v}}`, dataset: { insert: v } }, `{${v}}`),
              ),
            ),
          ),
          el('div', { className: 'gxc-setting-row' },
            el('div', { className: 'gxc-setting-label' }, 'Q 标签 (用户消息标题)'),
            el('input', { className: 'gxc-input', id: 'gxc-qlabel', value: S.qLabel, 'aria-label': 'Q 标签 (用户消息标题)' }),
          ),
          el('div', { className: 'gxc-setting-row' },
            el('div', { className: 'gxc-setting-label' }, 'A 标签 (AI 回复标题)'),
            el('input', { className: 'gxc-input', id: 'gxc-alabel', value: S.aLabel, 'aria-label': 'A 标签 (AI 回复标题)' }),
          ),
          makeToggleRow('gxc-yaml', 'YAML Front Matter', '在 Markdown 文件头部添加元数据', S.yamlFrontMatter),
          makeToggleRow('gxc-cite', '清理引用标记', '移除引用脚注等残留符号', S.stripCitations),
          makeToggleRow('gxc-scroll', '自动滚动加载', '导出前自动滚动加载完整对话历史', S.autoScroll),
          makeToggleRow('gxc-meta', '包含元数据', '在导出内容中包含导出时间、来源 URL、消息数', S.includeMeta),
          makeToggleRow('gxc-thinking', '包含思考过程', '导出 Grok Think Mode 的推理过程（折叠块）', S.includeThinking),
          makeToggleRow('gxc-preview', '导出前预览', '点击复制/下载时先弹出预览确认', S.showPreview),
        ),
        el('div', { className: 'gxc-modal-footer' }, resetBtn, saveBtn),
      ),
    );

    document.body.appendChild(overlay);

    let closed = false;
    const onModalKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      close();
    };
    const close = () => {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onModalKeyDown);
      if (activeModalClose === close) activeModalClose = null;
      overlay.remove();
      applyToolbarState();
      if (!isPointerInside && !isFocusInside) scheduleAutoHide();
    };
    activeModalClose = close;
    document.addEventListener('keydown', onModalKeyDown);
    closeBtn.addEventListener('click', close);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

    overlay.querySelectorAll('.gxc-var').forEach(v => {
      const insertVar = () => {
        const input = overlay.querySelector('#gxc-filename');
        input.value += '{' + v.dataset.insert + '}';
        input.focus();
      };
      v.addEventListener('click', insertVar);
      v.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); insertVar(); }
      });
    });

    resetBtn.addEventListener('click', () => {
      for (const k of Object.keys(DEFAULTS)) setSetting(k, DEFAULTS[k]);
      collapsibleNextAction = 'collapse';
      hoverExpanded = false;
      close();
      applyTheme();
      applyToolbarState();
      showToast('✓ 已恢复默认设置', 'success');
      if (formatSelect) formatSelect.value = DEFAULTS.exportFormat;
    });

    saveBtn.addEventListener('click', () => {
      const fmt = overlay.querySelector('input[name="gxc-fmt"]:checked')?.value || 'md';
      const theme = overlay.querySelector('input[name="gxc-theme"]:checked')?.value || DEFAULTS.theme;
      const toolbarMode = overlay.querySelector('input[name="gxc-toolbar-mode"]:checked')?.value || DEFAULTS.toolbarMode;
      setSetting('theme', theme);
      setSetting('toolbarMode', toolbarMode);
      if (toolbarMode !== S.toolbarMode) setSetting('toolbarCollapsed', false);
      collapsibleNextAction = 'collapse';
      setSetting('exportFormat', fmt);
      setSetting('filenameFormat', overlay.querySelector('#gxc-filename').value || DEFAULTS.filenameFormat);
      setSetting('qLabel', overlay.querySelector('#gxc-qlabel').value || DEFAULTS.qLabel);
      setSetting('aLabel', overlay.querySelector('#gxc-alabel').value || DEFAULTS.aLabel);
      setSetting('yamlFrontMatter', overlay.querySelector('#gxc-yaml').checked);
      setSetting('stripCitations', overlay.querySelector('#gxc-cite').checked);
      setSetting('autoScroll', overlay.querySelector('#gxc-scroll').checked);
      setSetting('includeMeta', overlay.querySelector('#gxc-meta').checked);
      setSetting('includeThinking', overlay.querySelector('#gxc-thinking').checked);
      setSetting('showPreview', overlay.querySelector('#gxc-preview').checked);
      if (formatSelect) formatSelect.value = fmt;
      hoverExpanded = false;
      close();
      applyTheme();
      applyToolbarState();
      if (toolbarMode === 'auto-hide' && !isPointerInside && !isFocusInside) scheduleAutoHide();
      showToast('✓ 设置已保存', 'success');
    });
  };

  // ===============================================================
  //  UI: 预览对话框
  // ===============================================================
  const showPreviewModal = (content, ext, title, mime) => {
    if (activeModalClose) activeModalClose();
    if (cleanupOutlineKeydown) { cleanupOutlineKeydown(); cleanupOutlineKeydown = null; }
    setOutlineButtonActive(false);
    document.querySelector('.gxc-overlay')?.remove();
    const previewText = content.substring(0, 20000) + (content.length > 20000 ? '\n\n... (仅显示前 20000 字符)' : '');
    const closeBtn = el('button', { type: 'button', className: 'gxc-modal-close', title: '关闭预览', 'aria-label': '关闭预览' }, createIcon('close'));
    const dlPvBtn  = el('button', { type: 'button', className: 'gxc-btn gxc-btn-secondary', id: 'gxc-pv-dl' }, createIcon('save'), ` 下载 .${ext}`);
    const cpPvBtn  = el('button', { type: 'button', className: 'gxc-btn gxc-btn-primary', id: 'gxc-pv-copy' }, createIcon('copy'), ' 复制全部');

    const overlay = el('div', { className: 'gxc-overlay', 'data-rx-ignore': '1', dataset: { theme: resolveTheme() } },
      el('div', { className: 'gxc-modal', style: { maxWidth: '720px' } },
        el('div', { className: 'gxc-modal-header' },
          el('span', null, '👁 预览导出内容'),
          closeBtn,
        ),
        el('div', { className: 'gxc-modal-body' },
          el('div', { className: 'gxc-preview' }, previewText),
        ),
        el('div', { className: 'gxc-modal-footer' }, dlPvBtn, cpPvBtn),
      ),
    );
    document.body.appendChild(overlay);

    let closed = false;
    const onModalKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      close();
    };
    const close = () => {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onModalKeyDown);
      if (activeModalClose === close) activeModalClose = null;
      overlay.remove();
      applyToolbarState();
      if (!isPointerInside && !isFocusInside) scheduleAutoHide();
    };
    activeModalClose = close;
    document.addEventListener('keydown', onModalKeyDown);
    closeBtn.addEventListener('click', close);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

    cpPvBtn.addEventListener('click', async () => {
      const ok = await copyToClipboard(content);
      if (ok) { showToast('✓ 已复制到剪贴板', 'success'); close(); }
      else showToast('复制失败', 'error');
    });
    dlPvBtn.addEventListener('click', () => {
      downloadFile(buildFilename(ext, title), content, mime);
      showToast(`✓ 已下载 .${ext} 文件`, 'success');
      close();
    });
  };

  // ===============================================================
  //  UI: 对话大纲与选择性导出对话框
  // ===============================================================
  const makeSnippet = (text, maxLen = 140) => {
    const clean = (text || '').replace(/\s+/g, ' ').trim();
    if (!clean) return '';
    return clean.length > maxLen ? clean.slice(0, maxLen) + '...' : clean;
  };

  const showOutlineModal = (turns) => {
    if (activeModalClose) activeModalClose();
    if (cleanupOutlineKeydown) { cleanupOutlineKeydown(); cleanupOutlineKeydown = null; }
    document.querySelector('.gxc-overlay')?.remove();

    const selected = new Set(turns.map((_, i) => i));
    const total = turns.length;
    const rowItems = [];

    const closeBtn = el('button', { type: 'button', className: 'gxc-modal-close', 'aria-label': 'Close modal' }, createIcon('close'));
    const searchInput = el('input', {
      type: 'text',
      className: 'gxc-input gxc-outline-search',
      id: 'gxc-outline-search',
      placeholder: 'Search turns...',
      'aria-label': 'Search turns',
    });
    const countEl = el('span', { className: 'gxc-outline-count', id: 'gxc-outline-count' });
    const selectAllBtn = el('button', { type: 'button', className: 'gxc-outline-link is-primary', id: 'gxc-outline-select-all' }, 'Select All');
    const clearBtn = el('button', { type: 'button', className: 'gxc-outline-link', id: 'gxc-outline-clear' }, 'Clear');
    const invertBtn = el('button', { type: 'button', className: 'gxc-outline-link', id: 'gxc-outline-invert' }, 'Invert');

    const emptyEl = el('div', { className: 'gxc-outline-empty', style: { display: 'none' } }, 'No matching turns found.');
    const listEl = el('div', { className: 'gxc-outline-list', id: 'gxc-outline-list' });

    turns.forEach((turn, idx) => {
      const cb = el('input', {
        type: 'checkbox',
        className: 'gxc-outline-checkbox',
        checked: true,
        dataset: { index: String(idx) },
      });
      const qSnippet = makeSnippet(turn.user) || '(No user prompt)';
      const aSnippet = makeSnippet(turn.model) || '(No response)';
      const searchText = `#${idx + 1} ${idx + 1} ${turn.user || ''} ${turn.model || ''}`.toLowerCase();

      const jumpBtn = el('button', {
        type: 'button',
        className: 'gxc-outline-jump',
        title: 'Jump to turn',
        dataset: { index: String(idx) },
      }, el('span', null, 'Jump'), createIcon('arrowUpRight'));

      const row = el('div', { className: 'gxc-outline-row is-selected', dataset: { index: String(idx) } },
        el('label', { className: 'gxc-outline-row-main' },
          cb,
          el('div', { className: 'gxc-outline-content' },
            el('div', { className: 'gxc-outline-q' },
              el('span', { className: 'gxc-outline-num' }, `#${idx + 1}`),
              `Q: ${qSnippet}`,
            ),
            el('div', { className: 'gxc-outline-a' }, `A: ${aSnippet}`),
          ),
        ),
        jumpBtn,
      );

      cb.addEventListener('change', () => {
        if (cb.checked) selected.add(idx);
        else selected.delete(idx);
        updateUI();
      });

      jumpBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (turn.anchorEl && typeof turn.anchorEl.scrollIntoView === 'function') {
          turn.anchorEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
          showToast(`↗ 已定位到第 #${idx + 1} 组对话`, 'info', 1800);
        } else {
          showToast('无法定位该对话节点', 'error', 1800);
        }
      });

      rowItems.push({ idx, row, cb, searchText, visible: true });
      listEl.appendChild(row);
    });
    listEl.appendChild(emptyEl);

    const activeExt = getSetting('exportFormat') || 'md';
    const previewSelectedBtn = el('button', {
      type: 'button',
      className: 'gxc-btn gxc-btn-secondary',
      id: 'gxc-outline-preview',
    }, createIcon('eye'), el('span', null, 'Preview'));
    const saveSelectedBtn = el('button', {
      type: 'button',
      className: 'gxc-btn gxc-btn-secondary',
      id: 'gxc-outline-save',
    }, `Save Selected (.${activeExt})`);
    const copySelectedBtn = el('button', {
      type: 'button',
      className: 'gxc-btn gxc-btn-primary',
      id: 'gxc-outline-copy',
    }, `Copy Selected (${total})`);

    const overlay = el('div', { className: 'gxc-overlay gxc-outline-overlay', 'data-rx-ignore': '1', dataset: { theme: resolveTheme() } },
      el('div', {
        className: 'gxc-modal gxc-outline-modal',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-labelledby': 'gxc-outline-title',
      },
        el('div', { className: 'gxc-modal-header' },
          el('span', { id: 'gxc-outline-title' }, 'Select turns to export'),
          closeBtn,
        ),
        el('div', { className: 'gxc-outline-controls' },
          el('div', { className: 'gxc-outline-search-wrap' },
            el('span', { className: 'gxc-outline-search-icon' }, createIcon('search')),
            searchInput,
          ),
          el('div', { className: 'gxc-outline-bulk' },
            countEl,
            el('div', { className: 'gxc-outline-bulk-actions' }, selectAllBtn, clearBtn, invertBtn),
          ),
        ),
        listEl,
        el('div', { className: 'gxc-modal-footer gxc-outline-footer' },
          previewSelectedBtn,
          el('div', { className: 'gxc-outline-footer-right' }, saveSelectedBtn, copySelectedBtn),
        ),
      ),
    );

    const updateUI = () => {
      const count = selected.size;
      const ext = getSetting('exportFormat') || 'md';
      countEl.textContent = count === 0
        ? `0 / ${total} selected — select at least 1 turn`
        : `${count} / ${total} selected`;
      countEl.classList.toggle('is-empty', count === 0);
      saveSelectedBtn.textContent = `Save Selected (.${ext})`;
      copySelectedBtn.textContent = `Copy Selected (${count})`;
      previewSelectedBtn.disabled = count === 0;
      saveSelectedBtn.disabled = count === 0;
      copySelectedBtn.disabled = count === 0;

      for (const item of rowItems) {
        const isChecked = selected.has(item.idx);
        item.cb.checked = isChecked;
        item.row.classList.toggle('is-selected', isChecked);
      }
    };

    const applyFilter = () => {
      const query = (searchInput.value || '').trim().toLowerCase();
      let visibleCount = 0;
      for (const item of rowItems) {
        const match = !query || item.searchText.includes(query);
        item.visible = match;
        item.row.style.display = match ? 'flex' : 'none';
        if (match) visibleCount++;
      }
      emptyEl.style.display = visibleCount === 0 ? 'block' : 'none';
    };

    searchInput.addEventListener('input', applyFilter);

    selectAllBtn.addEventListener('click', () => {
      for (const item of rowItems) {
        if (item.visible) selected.add(item.idx);
      }
      updateUI();
    });

    clearBtn.addEventListener('click', () => {
      for (const item of rowItems) {
        if (item.visible) selected.delete(item.idx);
      }
      updateUI();
    });

    invertBtn.addEventListener('click', () => {
      for (const item of rowItems) {
        if (!item.visible) continue;
        if (selected.has(item.idx)) selected.delete(item.idx);
        else selected.add(item.idx);
      }
      updateUI();
    });

    let closed = false;
    const onEscKey = (e) => {
      if (!overlay.isConnected) {
        close();
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    };
    const close = () => {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onEscKey);
      cleanupOutlineKeydown = null;
      if (activeModalClose === close) activeModalClose = null;
      overlay.remove();
      setOutlineButtonActive(false);
      applyToolbarState();
      if (!isPointerInside && !isFocusInside) scheduleAutoHide();
    };
    activeModalClose = close;
    document.addEventListener('keydown', onEscKey);
    cleanupOutlineKeydown = close;

    closeBtn.addEventListener('click', close);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

    const getOrderedIndices = () => Array.from(selected).sort((a, b) => a - b);

    previewSelectedBtn.addEventListener('click', async () => {
      const indices = getOrderedIndices();
      if (!indices.length) return;
      try {
        const { content, ext, title, mime } = await exportConversation({ turns, selectedIndices: indices });
        showPreviewModal(content, ext, title, mime);
      } catch (err) {
        showToast(err.message || '预览失败', 'error');
      }
    });

    copySelectedBtn.addEventListener('click', async () => {
      const indices = getOrderedIndices();
      if (!indices.length) return;
      try {
        const { content, ext, title, mime, turnCount } = await exportConversation({ turns, selectedIndices: indices });
        if (getSetting('showPreview')) {
          showPreviewModal(content, ext, title, mime);
          return;
        }
        const ok = await copyToClipboard(content);
        if (ok) {
          close();
          showToast(`✓ 已复制 ${turnCount} 组对话 (${(content.length / 1000).toFixed(1)}k 字符)`, 'success', 3000);
        } else {
          showToast('复制失败，请重试', 'error');
        }
      } catch (err) {
        warn('Selective copy failed:', err);
        showToast(err.message || '导出失败', 'error');
      }
    });

    saveSelectedBtn.addEventListener('click', async () => {
      const indices = getOrderedIndices();
      if (!indices.length) return;
      try {
        const { content, ext, title, mime, turnCount } = await exportConversation({ turns, selectedIndices: indices });
        if (getSetting('showPreview')) {
          showPreviewModal(content, ext, title, mime);
          return;
        }
        const filename = buildFilename(ext, title);
        downloadFile(filename, content, mime);
        close();
        showToast(`✓ 已下载: ${filename} (${turnCount} 组对话)`, 'success', 3500);
      } catch (err) {
        warn('Selective download failed:', err);
        showToast(err.message || '下载失败', 'error');
      }
    });

    document.body.appendChild(overlay);
    setOutlineButtonActive(true);
    applyToolbarState();
    updateUI();
  };

  // ===============================================================
  //  核心: 导出流程与统一任务控制器
  // ===============================================================
  const runExportJob = async ({ btn, icon, label, errorPrefix, fallbackError }, task) => {
    if (isDisabledRoute()) return;
    if (activeJob) {
      showToast('⏳ 已有导出任务正在进行中', 'info', 1800);
      return;
    }
    const controller = new AbortController();
    const job = { controller, silent: false };
    activeJob = job;
    busyCount++;
    applyToolbarState();
    setActionControlsDisabled(true);
    if (btn) setBtnLoading(btn, true);
    try {
      await task(controller.signal);
    } catch (err) {
      if (isAbortError(err) || controller.signal.aborted) {
        if (!job.silent && !isDisabledRoute()) showToast('已取消导出', 'info', 2000);
      } else {
        warn('Export failed:', err);
        const msg = errorPrefix
          ? errorPrefix + (err?.message || '')
          : (err?.message || fallbackError || '导出失败');
        showToast(msg, 'error');
      }
    } finally {
      hideProgress();
      if (activeJob === job) activeJob = null;
      busyCount = Math.max(0, busyCount - 1);
      if (btn) setBtnLoading(btn, false, icon, label);
      if (!activeJob) setActionControlsDisabled(false);
      applyToolbarState();
      if (!isPointerInside && !isFocusInside) scheduleAutoHide();
    }
  };

  const exportConversation = async (options = {}) => {
    const opts = (options && typeof options.aborted === 'boolean') ? { signal: options } : (options || {});
    const { signal } = opts;
    if (signal?.aborted) throw createAbortError();
    const exportFormat = getSetting('exportFormat');
    let allTurns = Array.isArray(opts.turns) ? opts.turns : null;
    if (!allTurns) {
      if (getSetting('autoScroll')) {
        const sc = findScrollContainer();
        if (sc) {
          log('Scroll container:', sc.tagName, sc.className?.slice?.(0, 80) || '');
          await autoScroll(sc, signal);
          await sleep(200, signal);
        }
      }
      if (signal?.aborted) throw createAbortError();

      allTurns = extractAllTurns(exportFormat);
      log(`Extracted ${allTurns.length} turns`);
    }
    if (allTurns.length === 0) {
      throw new Error('未找到对话内容，请确保在 Grok 对话页面中，并尝试向下滚动一下再导出');
    }
    if (signal?.aborted) throw createAbortError();

    let data = allTurns;
    if (opts.selectedIndices !== undefined && opts.selectedIndices !== null) {
      const indexSet = new Set(opts.selectedIndices);
      data = allTurns.filter((_, idx) => indexSet.has(idx));
      if (data.length === 0) {
        throw new Error('请至少选择一组对话');
      }
    }

    const title = getTitle(data);
    const result = generateContent(data, title, exportFormat);
    if (!result.content || result.content.length < 10) {
      throw new Error('提取的内容为空');
    }
    return { ...result, title, turnCount: data.length, totalTurnCount: allTurns.length };
  };

  // ===============================================================
  //  事件处理
  // ===============================================================
  const handleCopy = () => runExportJob(
    { btn: copyBtn, icon: 'copy', label: 'Copy', fallbackError: '导出失败' },
    async (signal) => {
      const { content, ext, mime, title, turnCount } = await exportConversation(signal);
      if (signal.aborted) throw createAbortError();
      if (getSetting('showPreview')) {
        showPreviewModal(content, ext, title, mime);
        return;
      }
      showProgress('📋 正在复制...');
      const ok = await copyToClipboard(content);
      if (signal.aborted) throw createAbortError();
      hideProgress();
      if (ok) showToast(`✓ 已复制 ${turnCount} 组对话 (${(content.length / 1000).toFixed(1)}k 字符)`, 'success', 3000);
      else showToast('复制失败，请重试', 'error');
    }
  );

  const handleDownload = () => runExportJob(
    { btn: dlBtn, icon: 'save', label: 'Save', fallbackError: '下载失败' },
    async (signal) => {
      const { content, ext, mime, title, turnCount } = await exportConversation(signal);
      if (signal.aborted) throw createAbortError();
      if (getSetting('showPreview')) {
        showPreviewModal(content, ext, title, mime);
        return;
      }
      const filename = buildFilename(ext, title);
      downloadFile(filename, content, mime);
      showToast(`✓ 已下载: ${filename} (${turnCount} 组对话)`, 'success', 3500);
    }
  );

  const handleOutline = async () => {
    if (isDisabledRoute()) return;
    const existing = document.querySelector('.gxc-outline-overlay');
    if (existing) {
      if (cleanupOutlineKeydown) { cleanupOutlineKeydown(); cleanupOutlineKeydown = null; }
      else existing.remove();
      setOutlineButtonActive(false);
      applyToolbarState();
      if (!isPointerInside && !isFocusInside) scheduleAutoHide();
      return;
    }
    return runExportJob(
      { btn: outlineBtn, icon: 'list', fallbackError: '加载大纲失败' },
      async (signal) => {
        if (getSetting('autoScroll')) {
          const sc = findScrollContainer();
          if (sc) {
            log('Scroll container:', sc.tagName, sc.className?.slice?.(0, 80) || '');
            await autoScroll(sc, signal);
            await sleep(200, signal);
          }
        }
        if (signal.aborted) throw createAbortError();
        const turns = extractAllTurns('all');
        log(`Outline extracted ${turns.length} turns`);
        if (turns.length === 0) {
          showToast('未找到对话内容，请确保在 Grok 对话页面中，并尝试向下滚动一下再导出', 'error');
          return;
        }
        showOutlineModal(turns);
      }
    );
  };

  const handlePreview = () => runExportJob(
    { btn: pvBtn, icon: 'eye', fallbackError: '预览失败' },
    async (signal) => {
      showToast('⏳ 正在生成预览...', 'info', 1500);
      const { content, ext, mime, title } = await exportConversation(signal);
      if (signal.aborted) throw createAbortError();
      showPreviewModal(content, ext, title, mime);
    }
  );

  // ===============================================================
  //  键盘快捷键
  // ===============================================================
  const onKeyDown = (e) => {
    if (isDisabledRoute()) return;
    if (e.key === 'Escape') {
      if (activeModalClose || document.querySelector('.gxc-overlay')) return;
      if (activeJob) {
        e.preventDefault();
        e.stopPropagation();
        cancelActiveJob();
      }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'C' || e.key === 'c')) {
      const a = document.activeElement;
      if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable)) return;
      e.preventDefault();
      handleCopy();
    }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'S' || e.key === 's')) {
      const a = document.activeElement;
      if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable)) return;
      e.preventDefault();
      handleDownload();
    }
  };

  // ===============================================================
  //  路由同步与初始化
  // ===============================================================
  let lastUrl = location.href;

  const syncRouteState = () => {
    if (isDisabledRoute()) {
      unmountUI();
      return false;
    }
    if (!initialized) return false;
    injectStyles();
    if ((!btnBar || !btnBar.isConnected) && document.body) {
      btnBar = null; barPanel = null; handleBtn = null; toggleBtn = null;
      copyBtn = null; dlBtn = null; outlineBtn = null; ssBtn = null; pvBtn = null; formatSelect = null;
      createButtonBar();
    }
    applyTheme();
    applyToolbarState();
    return true;
  };

  const onRouteChange = () => {
    if (typeof document === 'undefined' || typeof location === 'undefined') return;
    if (location.href === lastUrl) return;
    lastUrl = location.href;
    syncRouteState();
    if (!isDisabledRoute() && !document.hidden) {
      setTimeout(() => {
        if (typeof document === 'undefined' || document.hidden) return;
        syncRouteState();
      }, 1500);
    }
  };

  const stopKeepAlive = () => {
    if (keepAliveTimer !== null) {
      clearInterval(keepAliveTimer);
      keepAliveTimer = null;
    }
  };

  const keepAliveTick = () => {
    if (typeof document === 'undefined' || typeof location === 'undefined') return;
    if (document.hidden) {
      stopKeepAlive();
      return;
    }
    lastUrl = location.href;
    if (isDisabledRoute()) {
      unmountUI();
      return;
    }
    if (!initialized) return;
    injectStyles();
    if ((!btnBar || !btnBar.isConnected) && document.body) {
      btnBar = null; barPanel = null; handleBtn = null; toggleBtn = null;
      copyBtn = null; dlBtn = null; outlineBtn = null; ssBtn = null; pvBtn = null; formatSelect = null;
      createButtonBar();
    }
  };

  const ensureKeepAlive = () => {
    if (typeof document === 'undefined' || document.hidden || keepAliveTimer !== null) return;
    keepAliveTimer = setInterval(keepAliveTick, 3000);
  };

  const onVisibilityChange = () => {
    if (typeof document === 'undefined' || typeof location === 'undefined') return;
    if (document.hidden) {
      stopKeepAlive();
      return;
    }
    lastUrl = location.href;
    syncRouteState();
    ensureKeepAlive();
  };

  const startKeepAlive = () => {
    if (!visibilityListenerAdded) {
      visibilityListenerAdded = true;
      document.addEventListener('visibilitychange', onVisibilityChange);
    }
    ensureKeepAlive();
  };

  const installRouteHooks = () => {
    if (routeHooksInstalled) return;
    routeHooksInstalled = true;
    const pageWin = (typeof unsafeWindow !== 'undefined' && unsafeWindow) ? unsafeWindow : window;
    pageWin.addEventListener('popstate', onRouteChange);
    pageWin.addEventListener('hashchange', onRouteChange);
    if (pageWin !== window) {
      window.addEventListener('popstate', onRouteChange);
      window.addEventListener('hashchange', onRouteChange);
    }
    try {
      const hist = pageWin.history;
      if (!hist) return;
      for (const method of ['pushState', 'replaceState']) {
        try {
          const orig = hist[method];
          if (typeof orig !== 'function' || orig.__gxcHistoryWrapped) continue;
          const wrapped = function (...args) {
            const res = orig.apply(this, args);
            try { onRouteChange(); } catch { /* ignore */ }
            return res;
          };
          wrapped.__gxcHistoryWrapped = true;
          hist[method] = wrapped;
        } catch { /* read-only history method */ }
      }
    } catch { /* read-only history in restricted host environments */ }
  };

  const init = () => {
    if (initialized) return;
    initialized = true;
    log('Initializing v1.5.0...');
    turndownService = initTurndown();
    if (!turndownService) warn('Fallback mode (no Turndown)');
    else log('Turndown ready ✓');
    if (typeof html2canvas !== 'undefined') log('html2canvas ready ✓');
    else warn('html2canvas not loaded — screenshot disabled');
    startThemeWatcher();
    startKeepAlive();
    document.addEventListener('keydown', onKeyDown);
    installRouteHooks();
    if (syncRouteState()) {
      log('Ready ✓ — Ctrl+Shift+C=Copy, Ctrl+Shift+S=Save');
    } else {
      log('Paused on disabled route:', location.pathname);
    }
  };

  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    setTimeout(init, 500);
  } else {
    window.addEventListener('load', () => setTimeout(init, 500));
  }

})();
