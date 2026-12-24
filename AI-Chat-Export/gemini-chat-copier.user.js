// ==UserScript==
// @name         Gemini Chat Copier - 一键复制对话
// @name:zh-CN   Gemini 对话一键复制助手
// @namespace    https://github.com/beckyeeky/AI-Chat-Export
// @version      3.5.1
// @author       AI-Chat-Export
// @description  Export Gemini conversations as Markdown/HTML/JSON/TXT/PNG. Auto-scroll, LaTeX, code blocks, tables, outline selective export, settings, preview.
// @description:zh-CN 一键导出 Gemini 对话为 Markdown/HTML/JSON/TXT/截图，支持对话大纲选择性导出/设置/预览/自动滚动
// @license      MIT
// @homepageURL  https://github.com/beckyeeky/myGMjs/tree/main/AI-Chat-Export
// @supportURL   https://github.com/beckyeeky/myGMjs/issues
// @updateURL    https://raw.githubusercontent.com/beckyeeky/myGMjs/main/AI-Chat-Export/gemini-chat-copier.user.js
// @downloadURL  https://raw.githubusercontent.com/beckyeeky/myGMjs/main/AI-Chat-Export/gemini-chat-copier.user.js
// @icon         https://www.google.com/s2/favicons?sz=64&domain=gemini.google.com
// @match        https://gemini.google.com/app
// @match        https://gemini.google.com/app/*
// @match        https://gemini.google.com/u/*/app
// @match        https://gemini.google.com/u/*/app/*
// @match        https://gemini.google.com/gem/*
// @match        https://gemini.google.com/u/*/gem/*
// @match        https://gemini.google.com/share/*
// @match        https://gemini.google.com/u/*/share/*
// @exclude      https://gemini.google.com/agent
// @exclude      https://gemini.google.com/agent/*
// @exclude      https://gemini.google.com/u/*/agent
// @exclude      https://gemini.google.com/u/*/agent/*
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
    console.warn('🧊 [GeminiCopier]', 'Shared core not loaded!');
    return;
  }

  const { cleanNBSP, stripCites, cleanupMD } = core;

  // ================================================================
  //  路由守卫
  // ================================================================
  const DISABLED_PATH_RE = /^\/(?:u\/\d+\/)?agent(?:\/|$)/i;
  const isDisabledRoute = () => {
    try {
      return DISABLED_PATH_RE.test(location.pathname || '');
    } catch {
      return false;
    }
  };

  // ================================================================
  //  Turndown 平台规则
  // ================================================================
  const configureTurndown = (td) => {
    // 代码块
    td.addRule('geminiCodeBlock', {
      filter: (n) => {
        if (!n || n.nodeType !== 1) return false;
        if (n.nodeName === 'CODE-BLOCK' || n.tagName === 'PRE') return true;
        return !!(n.classList && n.classList.contains('code-block'));
      },
      replacement: (_c, node) => {
        const codeEl = node.querySelector('pre code') || node.querySelector('code') || node.querySelector('pre') || node;
        let lang = (codeEl.className || '').match(/language-([\w+#.-]+)/)?.[1] || node.getAttribute('data-language') || '';
        if (!lang && node.querySelector) {
          const dec = node.querySelector('.code-block-decoration span, .code-block-decoration [class*="language"], [data-language]');
          const raw = (dec?.getAttribute?.('data-language') || dec?.textContent || '').trim();
          if (raw && raw.length <= 24 && /^[A-Za-z][\w+#.\- ]*$/.test(raw) && !/copy|wrap|download|run|复制/i.test(raw)) {
            lang = raw.replace(/\s+/g, '');
          }
        }
        const text = (codeEl.textContent || '').replace(/\r\n/g, '\n').replace(/^\n+|\s+$/g, '');
        return '\n\n```' + lang + '\n' + text + '\n```\n\n';
      }
    });
    // Gemini math-block / math-inline 容器 (含 data-math 属性)
    td.addRule('geminiMathContainer', {
      filter: (n) => !!(n && n.nodeType === 1 && n.classList && (n.classList.contains('math-block') || n.classList.contains('math-inline'))),
      replacement: (_c, node) => {
        const isBlock = node.classList.contains('math-block') || !!node.querySelector('.katex-display');
        const dm = (node.getAttribute('data-math') || '').trim();
        if (dm) return isBlock ? '\n\n$$' + dm + '$$\n\n' : '$' + dm + '$';
        const a = node.querySelector('annotation[encoding="application/x-tex"], annotation[encoding="math/tex"]');
        if (a) {
          const f = (a.textContent || '').trim();
          return isBlock ? '\n\n$$' + f + '$$\n\n' : '$' + f + '$';
        }
        return (node.textContent || '').trim();
      }
    });
    // 块级公式
    td.addRule('geminiMathBlock', {
      filter: (n) => n.nodeName === 'MATH' && n.parentElement && (n.parentElement.classList.contains('katex-display') || n.parentElement.tagName === 'DIV'),
      replacement: (_c, node) => {
        const a = node.querySelector('annotation[encoding="application/x-tex"], annotation[encoding="math/tex"]');
        if (a) return '\n\n$$' + (a.textContent || '').trim() + '$$\n\n';
        const dm = (node.getAttribute('data-math') || '').trim();
        return dm ? '\n\n$$' + dm + '$$\n\n' : (node.textContent || '');
      }
    });
    // 行内公式
    td.addRule('geminiMathInline', {
      filter: (n) => n.nodeName === 'MATH' && (!n.parentElement || (!n.parentElement.classList.contains('katex-display') && n.parentElement.tagName !== 'DIV')),
      replacement: (_c, node) => {
        const a = node.querySelector('annotation[encoding="application/x-tex"], annotation[encoding="math/tex"]');
        if (a) return '$' + (a.textContent || '').trim() + '$';
        const dm = (node.getAttribute('data-math') || '').trim();
        return dm ? '$' + dm + '$' : (node.textContent || '');
      }
    });
    // KaTeX 容器
    td.addRule('katexContainer', {
      filter: (n) => n.classList && (n.classList.contains('katex') || n.classList.contains('katex-display')),
      replacement: (_c, node) => {
        const a = node.querySelector('annotation[encoding="application/x-tex"], annotation[encoding="math/tex"]');
        if (a) { const f = (a.textContent || '').trim(); return node.classList.contains('katex-display') ? '\n\n$$' + f + '$$\n\n' : '$' + f + '$'; }
        return node.textContent || '';
      }
    });
    // 移除 UI 元素
    td.addRule('removeUI', {
      filter: (n) => {
        if (!n.classList) return false;
        const c = n.className;
        if (typeof c !== 'string') return false;
        return ['suggestions-container', 'action-bar', 'feedback-buttons', 'more-menu', 'sources-', 'grounding', 'citation', 'copy-button', 'edit-button', 'regenerate'].some(s => c.includes(s));
      },
      replacement: () => ''
    });
    // 图片
    td.addRule('images', {
      filter: 'img',
      replacement: (_c, n) => {
        const alt = n.getAttribute('alt') || 'image';
        const src = n.getAttribute('src') || n.getAttribute('data-src') || '';
        return src ? `![${alt}](${src})` : '';
      }
    });
    // 按钮
    td.addRule('buttons', { filter: 'button', replacement: () => '' });
  };

  // ================================================================
  //  DOM 查找 — Gemini
  // ================================================================
  const findScrollContainer = () => {
    for (const sel of ['cdk-virtual-scroll-viewport', 'infinite-scroller', 'chat-window infinite-scroller']) {
      const el = document.querySelector(sel);
      if (el && el.scrollHeight > 100) return el;
    }
    for (const el of document.querySelectorAll('main *')) {
      const s = getComputedStyle(el);
      if ((s.overflowY === 'auto' || s.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 100 && el.clientHeight > 200) return el;
    }
    return null;
  };

  const findTurns = () => {
    const turns = [];
    // 策略 1: conversation-container
    const containers = document.querySelectorAll('.conversation-container');
    if (containers.length > 0) {
      containers.forEach(c => {
        const u = c.querySelector('user-query'), m = c.querySelector('model-response');
        if (u || m) turns.push({ userEl: u, modelEl: m });
      });
      if (turns.length) return turns;
    }
    // 策略 2: 按 DOM 顺序配对
    const users = Array.from(document.querySelectorAll('user-query'));
    const models = Array.from(document.querySelectorAll('model-response'));
    if (!users.length && !models.length) return turns;
    const all = [...users.map(el => ({ t: 'u', el })), ...models.map(el => ({ t: 'm', el }))]
      .sort((a, b) => a.el === b.el ? 0 : (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    let cu = null, cm = null;
    for (const it of all) {
      if (it.t === 'u') { if (cu && (cm || turns.length)) turns.push({ userEl: cu, modelEl: cm }); cu = it.el; cm = null; }
      else { cm = it.el; if (cu) { turns.push({ userEl: cu, modelEl: cm }); cu = null; cm = null; } else { turns.push({ userEl: null, modelEl: cm }); cm = null; } }
    }
    if (cu || cm) turns.push({ userEl: cu, modelEl: cm });
    return turns;
  };

  const extractUserText = (el) => {
    if (!el) return '';
    const qt = el.querySelector('div.query-text, .query-text, user-query-content') || el;
    const normalizeMultiline = (text) => cleanNBSP(text || '')
      .replace(/[ \t]+$/gm, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    // 1. 新版 Gemini DOM: 可见正文位于 <p class="query-text-line" aria-hidden="true"> 内，
    //    而 <h5 class="cdk-visually-hidden screen-reader-user-query-label"> 仅供读屏使用（含“你说 ”前缀）
    const lineEls = qt.querySelectorAll('p.query-text-line');
    if (lineEls.length > 0) {
      const lines = Array.from(lineEls).map(lineEl => {
        const lineClone = lineEl.cloneNode(true);
        lineClone.querySelectorAll('[class*="visually-hidden"], svg, mat-icon, gem-icon, button').forEach(e => e.remove());
        lineClone.querySelectorAll('br').forEach(b => b.replaceWith('\n'));
        return normalizeMultiline(lineClone.textContent || '');
      });
      const joined = normalizeMultiline(lines.join('\n'));
      if (joined) return joined;
    }

    // 2. 兼容旧版 DOM: 移除 visually-hidden 与 aria-hidden="true"
    const clone = qt.cloneNode(true);
    clone.querySelectorAll('button, [class*="visually-hidden"], [aria-hidden="true"]').forEach(e => e.remove());
    const brs = clone.querySelectorAll('br');
    const primary = brs.length > 0
      ? (brs.forEach(b => b.replaceWith('\n')), normalizeMultiline(clone.textContent || ''))
      : cleanNBSP(clone.textContent || '').replace(/\s+/g, ' ').trim();
    if (primary) return primary;

    // 3. 兜底: 若可见文本整体被标记为 aria-hidden="true"（无 .query-text-line 类），
    //    仅移除 visually-hidden 与图标/按钮，并保留换行与段落分隔
    const fallbackClone = qt.cloneNode(true);
    fallbackClone.querySelectorAll('[class*="visually-hidden"], svg, mat-icon, gem-icon, button').forEach(e => e.remove());
    fallbackClone.querySelectorAll('br').forEach(b => b.replaceWith('\n'));
    const fallbackPs = fallbackClone.querySelectorAll('p');
    if (fallbackPs.length > 1) {
      fallbackPs.forEach((p, idx) => {
        if (idx < fallbackPs.length - 1) p.after('\n');
      });
    }
    const raw = fallbackClone.textContent || '';
    return (fallbackPs.length > 0 || raw.includes('\n'))
      ? normalizeMultiline(raw)
      : cleanNBSP(raw).replace(/\s+/g, ' ').trim();
  };

  const THOUGHT_CONTAINER_SEL = [
    'model-thoughts',
    '[data-test-id="model-thoughts"]',
    '[data-testid="model-thoughts"]',
    '.model-thoughts',
    '.thoughts-container',
    '.thought-container',
    '.thinking-container',
    '[class*="thoughts-wrapper"]',
    '[class*="thinking-process"]',
  ].join(', ');

  const THOUGHT_CONTENT_SEL = [
    '.thoughts-content',
    '[class*="thoughts-content"]',
    '[class*="thought-content"]',
    '[class*="thinking-content"]',
    '.markdown',
    '.prose',
  ].join(', ');

  const THOUGHT_NOISE_SEL = [
    'message-content',
    '.markdown-main-panel',
    'button',
    '[role="button"]',
    'summary',
    '[class*="thoughts-header"]',
    '[class*="thought-header"]',
    '[class*="thinking-header"]',
    '[class*="visually-hidden"]',
    '[aria-hidden="true"]',
    '.suggestions-container',
    '.action-bar',
    '.feedback-buttons',
    '.more-menu',
    '.copy-button',
  ].join(', ');

  const extractThinkingLabel = (container) => {
    if (!container) return 'Thinking';
    const headerSels = [
      '[class*="thoughts-header"]',
      '[class*="thought-header"]',
      '[class*="thinking-header"]',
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

  const extractThinking = (el, td, wantHTML, getSetting, warn) => {
    if (!el) return null;
    let container = null;
    for (const node of el.querySelectorAll(THOUGHT_CONTAINER_SEL)) {
      if (node.closest('message-content')) continue;
      container = node;
      break;
    }
    if (!container) return null;

    const label = extractThinkingLabel(container);
    const contentNode = container.querySelector(THOUGHT_CONTENT_SEL) || container;
    const clone = contentNode.cloneNode(true);
    clone.querySelectorAll(THOUGHT_NOISE_SEL).forEach(e => e.remove());

    if (wantHTML) {
      if (!hasModelContent(clone)) {
        warn('Collapsed Gemini thinking block has no rendered content, skipping');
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
        text = cleanNBSP(clone.textContent || '').trim();
      }
    } else {
      text = cleanNBSP(clone.textContent || '').trim();
    }

    if (!text) {
      warn('Collapsed Gemini thinking block has no rendered content, skipping');
      return null;
    }

    return { text, htmlNode: clone, label };
  };

  const extractModelHTML = (el, warn) => {
    if (!el) return '';
    const selectors = [
      'message-content div.markdown.markdown-main-panel',
      'message-content .markdown',
      'div.response-content div.markdown',
      'div.markdown',
      'div.response-content',
    ];
    let panel = null;
    for (const sel of selectors) {
      for (const node of el.querySelectorAll(sel)) {
        if (!node.closest(THOUGHT_CONTAINER_SEL)) { panel = node; break; }
      }
      if (panel) break;
    }
    if (!panel) {
      warn('Markdown panel not found');
      const c = el.cloneNode(true);
      c.querySelectorAll(THOUGHT_CONTAINER_SEL).forEach(e => e.remove());
      c.querySelectorAll('model-response-disclaimers, [class*="visually-hidden"], [aria-hidden="true"]').forEach(e => e.remove());
      return cleanNBSP(c.textContent || '').trim();
    }
    const clone = panel.cloneNode(true);
    clone.querySelectorAll(THOUGHT_CONTAINER_SEL).forEach(e => e.remove());
    clone.querySelectorAll([
      '.suggestions-container', '.action-bar', '.feedback-buttons', '.more-menu',
      '.sources-attribution', '.grounding', '[class*="citation"]', 'button',
      '.copy-button', '.edit-button', '.regenerate', '.thumbs-up', '.thumbs-down',
      'model-response-disclaimers', 'sources-carousel',
      'source-footnote', 'inline-citation', 'message-actions', 'response-footer', 'tts-control'
    ].join(', ')).forEach(e => e.remove());
    return clone;
  };

  const hasModelContent = (node) => {
    if (!node) return false;
    if (typeof node === 'string') return node.trim().length > 0;
    return cleanNBSP(node.textContent || '').trim().length > 0
      || Boolean(node.querySelector('img, svg, table, pre, video, audio, iframe, canvas'));
  };

  const modelNodeToMarkdown = (clone, td, getSetting, warn) => {
    if (!clone) return '';
    if (typeof clone === 'string') return clone;
    if (td) {
      try {
        let md = td.turndown(clone);
        if (getSetting('stripCitations')) md = stripCites(md);
        return md;
      } catch (e) { warn('Turndown failed:', e); }
    }
    return cleanNBSP(clone.textContent || '').trim();
  };

  const extractTurns = ({ turndownService, getSetting, warn, exportFormat }) => {
    const wantAll = exportFormat === 'all';
    const wantHTML = exportFormat === 'html' || wantAll;
    const turns = findTurns();
    const includeThinking = getSetting('includeThinking');
    const results = [];
    for (const t of turns) {
      const user = extractUserText(t.userEl);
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
        const modelHTML = t.modelEl ? extractModelHTML(t.modelEl, warn) : null;
        const model = modelHTML ? modelNodeToMarkdown(modelHTML, turndownService, getSetting, warn) : '';
        const thoughtText = thought && thinkingHTML && !thinking
          ? modelNodeToMarkdown(thinkingHTML, turndownService, getSetting, warn)
          : thinking;
        if (user || model || hasModelContent(modelHTML) || hasModelContent(thinkingHTML) || thoughtText) {
          results.push({ user, model, modelHTML, thinking: thoughtText, thinkingHTML, thinkingLabel, userEl, modelEl, anchorEl });
        }
      } else if (wantHTML) {
        const modelHTML = t.modelEl ? extractModelHTML(t.modelEl, warn) : null;
        if (user || hasModelContent(modelHTML) || hasModelContent(thinkingHTML)) {
          results.push({ user, model: '', modelHTML, thinking, thinkingHTML, thinkingLabel, userEl, modelEl, anchorEl });
        }
      } else {
        const modelNode = t.modelEl ? extractModelHTML(t.modelEl, warn) : '';
        const model = modelNode ? modelNodeToMarkdown(modelNode, turndownService, getSetting, warn) : '';
        if (user || model || thinking) {
          results.push({ user, model, thinking, thinkingHTML, thinkingLabel, userEl, modelEl, anchorEl });
        }
      }
    }
    return results;
  };

  const getTitle = () => {
    let title = (document.title || '')
      .replace(/\s*[-—–|]\s*(Google\s*)?Gemini\s*$/i, '')
      .trim();
    if (!title || /^(google\s*)?gemini$/i.test(title)) {
      const domTitle =
        document.querySelector('[data-test-id="conversation-title"]') ||
        document.querySelector('.conversation-title');
      const t = (domTitle?.textContent || '').trim();
      if (t && t.length < 160 && !/^(google\s*)?gemini$/i.test(t)) title = t;
      else title = '';
    }
    return title || 'Gemini Conversation';
  };

  const getScreenshotTarget = () => document.querySelector('chat-window') || document.querySelector('main');

  const getTurnScreenshotNodes = (turn, target) => {
    const container = turn.userEl?.closest?.('.conversation-container') || turn.modelEl?.closest?.('.conversation-container');
    if (container && target.contains(container)) return [container];
    return null;
  };

  // ================================================================
  //  挂载共享核心
  // ================================================================
  core.mount({
    prefix: 'gcc',
    platformName: 'Gemini',
    logPrefix: '🧊 [GeminiCopier]',
    version: '3.5.1',
    defaultFilename: 'gemini-chat',
    darkFallbackBg: '#131314',
    scrollInterval: 120,
    scrollSettle: 500,
    maxScroll: 80,
    stableNeeded: 3,
    postScrollDelay: 0,
    settingsTitle: '⚙️ 导出设置 · Gemini',
    stripCitationsDesc: '移除 [cite_start] 等引用残留',
    includeThinkingDesc: '导出 Gemini Thinking 模型的推理过程（折叠块）',
    emptyTurnsError: '未找到对话内容，请确保在 Gemini 对话页面中',
    isDisabledRoute,
    hasModelContent,
    configureTurndown,
    findScrollContainer,
    findTurns,
    extractTurns,
    getTitle,
    getScreenshotTarget,
    getTurnScreenshotNodes,
    exportHtml: {
      lightVars: ':root { --bg:#fff; --fg:#1a1a1a; --user-bg:#f0f4ff; --ai-bg:#f8f9fa; --border:#e0e0e0; --accent:#1a73e8; }',
      darkVars: ':root { --bg:#1a1a1a; --fg:#e8e8e8; --user-bg:#1e2433; --ai-bg:#242424; --border:#3c4043; --accent:#8ab4f8; }',
      fontFamily: "'Google Sans', Roboto, Arial, sans-serif",
      maxWidth: '800px',
      lineHeight: '1.6',
      metaColor: '#666',
      msgRadius: '12px',
      thinkingRadius: '8px',
      preStyle: 'background:#1e1e1e; color:#d4d4d4; border-radius:8px; padding:12px 16px; overflow-x:auto;',
      codeStyle: 'background:rgba(128,128,128,0.15); padding:2px 6px; border-radius:4px; font-family:monospace;',
      blockquoteOpacity: '0.8',
    },
    theme: {
      defaultTheme: 'light',
      fontFamily: "'Google Sans', Roboto, Arial, sans-serif",
      monoFontFamily: "'Roboto Mono', monospace",
      light: {
        bg: '#ffffff',
        surface: '#f8f9fa',
        'surface-hover': '#f1f3f4',
        'surface-secondary-hover': '#f1f8ff',
        fg: '#202124',
        muted: '#5f6368',
        border: '#dadce0',
        divider: '#e8eaed',
        accent: '#1a73e8',
        'accent-hover': '#1557b0',
        'accent-fg': '#ffffff',
        'accent-disabled': '#93b8f0',
        'accent-ring': 'rgba(26,115,232,0.15)',
        'accent-shadow': 'rgba(26,115,232,0.35)',
        'spinner-track': 'rgba(26,115,232,0.2)',
        'progress-bg': 'rgba(255,255,255,0.94)',
        'overlay-bg': 'rgba(0,0,0,0.4)',
        shadow: '0 2px 8px rgba(0,0,0,0.12), 0 1px 2px rgba(0,0,0,0.08)',
        'modal-shadow': '0 8px 32px rgba(0,0,0,0.2)',
        'toggle-bg': '#dadce0',
        'toggle-knob': '#ffffff',
        'var-bg': '#e8f0fe',
        'var-hover-bg': '#d2e3fc',
        'selected-bg': '#e8f0fe',
        'selected-hover-bg': '#d9e7fd',
        'toast-info': '#1a73e8',
        'toast-success': '#1b8a3d',
        'toast-error': '#d93025',
      },
      dark: {
        bg: '#1e1f20',
        surface: '#282a2c',
        'surface-hover': '#333538',
        'surface-secondary-hover': '#2d3542',
        fg: '#e3e3e3',
        muted: '#9aa0a6',
        border: '#3c4043',
        divider: '#3c4043',
        accent: '#8ab4f8',
        'accent-hover': '#aecbfa',
        'accent-fg': '#131314',
        'accent-disabled': '#4b6182',
        'accent-ring': 'rgba(138,180,248,0.25)',
        'accent-shadow': 'rgba(138,180,248,0.28)',
        'spinner-track': 'rgba(138,180,248,0.25)',
        'progress-bg': 'rgba(30,31,32,0.94)',
        'overlay-bg': 'rgba(0,0,0,0.6)',
        shadow: '0 2px 10px rgba(0,0,0,0.38), 0 1px 3px rgba(0,0,0,0.28)',
        'modal-shadow': '0 8px 32px rgba(0,0,0,0.55)',
        'toggle-bg': '#444746',
        'toggle-knob': '#ffffff',
        'var-bg': '#1e3a5f',
        'var-hover-bg': '#294c7a',
        'selected-bg': 'rgba(138,180,248,0.14)',
        'selected-hover-bg': 'rgba(138,180,248,0.22)',
        'toast-info': '#1a73e8',
        'toast-success': '#1e8e3e',
        'toast-error': '#d93025',
      },
    },
  });
})();
