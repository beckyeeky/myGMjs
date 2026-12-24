// ==UserScript==
// @name         Gemini Chat Copier - 一键复制对话
// @name:zh-CN   Gemini 对话一键复制助手
// @namespace    https://github.com/beckyeeky/AI-Chat-Export
// @version      3.5.0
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
// ==/UserScript==

(function () {
  'use strict';

  // ================================================================
  //  日志
  // ================================================================
  const LOG = '🧊 [GeminiCopier]';
  const log = (...a) => console.log(LOG, ...a);
  const warn = (...a) => console.warn(LOG, ...a);

  // ================================================================
  //  常量
  // ================================================================
  const SCROLL_INTERVAL = 120;
  const SCROLL_SETTLE   = 500;
  const MAX_SCROLL      = 80;
  const STABLE_NEEDED   = 3;
  const MAX_SCREENSHOT_DIMENSION = 16000;
  const MAX_CANVAS_AREA          = 100000000;
  const SCREENSHOT_DOWNLOAD_DELAY = 300;
  const IMG_CORS_TIMEOUT         = 3000;
  const DISABLED_PATH_RE = /^\/(?:u\/\d+\/)?agent(?:\/|$)/i;
  const isDisabledRoute = () => {
    try {
      return DISABLED_PATH_RE.test(location.pathname || '');
    } catch {
      return false;
    }
  };

  // ================================================================
  //  设置存储 (GM_getValue / GM_setValue)
  // ================================================================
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
    showPreview:     false,          // 导出前是否预览
    theme:           'auto',         // auto | light | dark
    toolbarMode:     'auto-hide',    // auto-hide | collapsible | always
    toolbarCollapsed: false,
  };

  const getSetting = (key) => {
    try {
      const v = typeof GM_getValue !== 'undefined' ? GM_getValue('gcc_' + key) : localStorage.getItem('gcc_' + key);
      if (v === undefined || v === null) return DEFAULTS[key];
      return JSON.parse(v);
    } catch { return DEFAULTS[key]; }
  };
  const setSetting = (key, val) => {
    try {
      const s = JSON.stringify(val);
      if (typeof GM_setValue !== 'undefined') GM_setValue('gcc_' + key, s);
      else localStorage.setItem('gcc_' + key, s);
    } catch (e) { warn('setSetting failed:', e); }
  };
  const getAllSettings = () => {
    const out = {};
    for (const k of Object.keys(DEFAULTS)) out[k] = getSetting(k);
    return out;
  };

  // ================================================================
  //  Turndown 初始化
  // ================================================================
  let turndownService = null;

  const initTurndown = () => {
    if (typeof TurndownService === 'undefined') { warn('TurndownService not loaded!'); return null; }
    const td = new TurndownService({
      headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-',
      emDelimiter: '*', strongDelimiter: '**', linkStyle: 'inlined',
    });
    const gfmPlugin =
      (typeof turndownPluginGfm !== 'undefined' && turndownPluginGfm && turndownPluginGfm.gfm) ||
      (typeof TurndownPluginGfm !== 'undefined' && (
        (TurndownPluginGfm && TurndownPluginGfm.gfm) ||
        (typeof TurndownPluginGfm === 'function' ? TurndownPluginGfm : null)
      ));
    if (gfmPlugin) td.use(gfmPlugin);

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
      filter: (n) => { if (!n.classList) return false; const c = n.className; if (typeof c !== 'string') return false;
        return ['suggestions-container','action-bar','feedback-buttons','more-menu','sources-','grounding','citation','copy-button','edit-button','regenerate'].some(s => c.includes(s));
      },
      replacement: () => ''
    });
    // 图片
    td.addRule('images', { filter: 'img', replacement: (_c, n) => {
      const alt = n.getAttribute('alt') || 'image'; const src = n.getAttribute('src') || n.getAttribute('data-src') || '';
      return src ? `![${alt}](${src})` : '';
    }});
    // 按钮
    td.addRule('buttons', { filter: 'button', replacement: () => '' });
    return td;
  };

  // ================================================================
  //  文本清理
  // ================================================================
  const cleanNBSP = (t) => (t || '').replace(/[\u00A0\u2007\u202F\u2060]/g, ' ').replace(/\u00AD/g, '').replace(/\u200B/g, '').replace(/[\u200C\u200D]/g, '');
  const stripCites = (t) => (t || '').replace(/\[cite_start\]/gi, '').replace(/\[cite:\s*[\d,\s]+\]/gi, '').replace(/【\d+†[^】]*】/g, '').trim();
  const cleanupMD = (md) => (md || '').replace(/\n{4,}/g, '\n\n\n').replace(/\n\n+(?=- |\d+\. )/g, '\n').replace(/\n{2,}```/g, '\n\n```').replace(/```\n{2,}/g, '```\n').replace(/[ \t]+$/gm, '').trim();

  // ================================================================
  //  DOM 查找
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

  const extractThinking = (el, td, wantHTML = false) => {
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

  const extractModelHTML = (el) => {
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

  const modelNodeToMarkdown = (clone, td) => {
    if (!clone) return '';
    if (typeof clone === 'string') return clone;
    if (td) { try { let md = td.turndown(clone); if (getSetting('stripCitations')) md = stripCites(md); return md; } catch (e) { warn('Turndown failed:', e); } }
    return cleanNBSP(clone.textContent || '').trim();
  };

  const extractModelText = (el, td) => modelNodeToMarkdown(extractModelHTML(el), td);

  // ================================================================
  //  格式生成器
  // ================================================================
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
  const getUrl = () => window.location.href;
  const getTimestamp = () => new Date().toISOString().replace('T', ' ').substring(0, 19);
  const getLocalTime = () => new Date().toLocaleString();

  const buildFilename = (ext) => {
    const fmt = getSetting('filenameFormat');
    const title = getTitle();
    const now = new Date();
    const date = now.toISOString().substring(0, 10);
    const ts = now.toISOString().replace(/[:.]/g, '-').substring(0, 19);
    const name = fmt.replace(/\{title\}/g, title).replace(/\{date\}/g, date).replace(/\{timestamp\}/g, ts);
    return sanitizeFilename(name) + '.' + ext;
  };

  const sanitizeFilename = (n) => (n || 'gemini-chat').replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, '_').replace(/_+/g, '_').substring(0, 180);

  const escapeHTML = (s) => (s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  /** 提取所有对话内容 (原始数据) */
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
        const modelHTML = t.modelEl ? extractModelHTML(t.modelEl) : null;
        const model = modelHTML ? modelNodeToMarkdown(modelHTML, turndownService) : '';
        const thoughtText = thought && thinkingHTML && !thinking ? modelNodeToMarkdown(thinkingHTML, turndownService) : thinking;
        if (user || model || hasModelContent(modelHTML) || hasModelContent(thinkingHTML) || thoughtText) {
          results.push({ user, model, modelHTML, thinking: thoughtText, thinkingHTML, thinkingLabel, userEl, modelEl, anchorEl });
        }
      } else if (wantHTML) {
        const modelHTML = t.modelEl ? extractModelHTML(t.modelEl) : null;
        if (user || hasModelContent(modelHTML) || hasModelContent(thinkingHTML)) {
          results.push({ user, model: '', modelHTML, thinking, thinkingHTML, thinkingLabel, userEl, modelEl, anchorEl });
        }
      } else {
        const modelNode = t.modelEl ? extractModelHTML(t.modelEl) : '';
        const model = modelNode ? modelNodeToMarkdown(modelNode, turndownService) : '';
        if (user || model || thinking) {
          results.push({ user, model, thinking, thinkingHTML, thinkingLabel, userEl, modelEl, anchorEl });
        }
      }
    }
    return results;
  };

  /** 生成 Markdown */
  const genMarkdown = (data) => {
    const S = getAllSettings();
    const lines = [];
    const title = getTitle();

    // YAML front matter
    if (S.yamlFrontMatter) {
      lines.push('---');
      lines.push(`title: "${title.replace(/"/g, '\\"')}"`);
      lines.push(`source: ${getUrl()}`);
      lines.push(`exported: ${getTimestamp()}`);
      lines.push(`platform: Gemini`);
      lines.push(`messages: ${data.length}`);
      lines.push('---');
      lines.push('');
    }

    lines.push(`# ${title}`);
    if (S.includeMeta) {
      lines.push('');
      lines.push(`> **导出时间**: ${getLocalTime()}  `);
      lines.push(`> **来源**: ${getUrl()}  `);
      lines.push(`> **平台**: Gemini  `);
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

  /** 生成 HTML */
  const genHTML = (data) => {
    const title = getTitle();
    const S = getAllSettings();
    const hasThinking = S.includeThinking && data.some(t => hasModelContent(t.thinkingHTML) || t.thinking);

    let body = '';
    data.forEach(t => {
      if (t.user) body += `<div class="msg user"><div class="role">🧑 User</div><div class="content">${escapeHTML(t.user).replace(/\n/g, '<br>')}</div></div>\n`;
      const hasTurnThinking = S.includeThinking && (hasModelContent(t.thinkingHTML) || t.thinking);
      const hasTurnModel = hasModelContent(t.modelHTML) || t.model;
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
        // 使用原始 HTML (已清理)
        let html = '';
        if (hasTurnModel) {
          if (t.modelHTML && typeof t.modelHTML !== 'string') {
            html = t.modelHTML.innerHTML;
          } else {
            const fallbackText = typeof t.modelHTML === 'string' && t.modelHTML ? t.modelHTML : t.model;
            html = escapeHTML(fallbackText).replace(/\n/g, '<br>');
          }
        }
        body += `<div class="msg assistant"><div class="role">🤖 Gemini</div>${thinkingBlock}<div class="content markdown-body">${html}</div></div>\n`;
      }
    });

    const lightVars = `:root { --bg:#fff; --fg:#1a1a1a; --user-bg:#f0f4ff; --ai-bg:#f8f9fa; --border:#e0e0e0; --accent:#1a73e8; }`;
    const darkVars  = `:root { --bg:#1a1a1a; --fg:#e8e8e8; --user-bg:#1e2433; --ai-bg:#242424; --border:#3c4043; --accent:#8ab4f8; }`;
    const themeCSS  = S.theme === 'dark'
      ? darkVars
      : S.theme === 'light'
        ? lightVars
        : `${lightVars}\n  @media (prefers-color-scheme: dark) { ${darkVars} }`;
    const thinkingCSS = hasThinking ? `
  details.thinking-block { margin:0 0 12px; border:1px solid var(--border); border-radius:8px; background:var(--bg); overflow:hidden; }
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
  body { font-family: 'Google Sans', Roboto, Arial, sans-serif; background:var(--bg); color:var(--fg); margin:0; padding:20px; line-height:1.6; }
  .header { max-width:800px; margin:0 auto 24px; }
  .header h1 { font-size:1.6em; margin:0 0 8px; }
  .header .meta { font-size:0.85em; color:#666; }
  .msg { max-width:800px; margin:0 auto 16px; border-radius:12px; padding:16px 20px; border:1px solid var(--border); }
  .msg.user { background:var(--user-bg); }
  .msg.assistant { background:var(--ai-bg); }
  .msg .role { font-weight:600; font-size:0.85em; margin-bottom:8px; color:var(--accent); }
  .msg .content { white-space:pre-wrap; word-wrap:break-word; }
  .msg .content markdown-body, .markdown-body { white-space:normal; }
  .markdown-body pre { background:#1e1e1e; color:#d4d4d4; border-radius:8px; padding:12px 16px; overflow-x:auto; }
  .markdown-body code { background:rgba(128,128,128,0.15); padding:2px 6px; border-radius:4px; font-family:monospace; }
  .markdown-body table { border-collapse:collapse; width:100%; margin:12px 0; }
  .markdown-body th, .markdown-body td { border:1px solid var(--border); padding:8px 12px; text-align:left; }
  .markdown-body blockquote { border-left:3px solid var(--accent); margin:12px 0; padding:8px 16px; opacity:0.8; }${thinkingCSS}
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

  /** 生成 JSON */
  const genJSON = (data) => {
    const S = getAllSettings();
    const messages = [];
    let idx = 0;
    for (const t of data) {
      if (t.user)   messages.push({ index: ++idx, role: 'user',      content: t.user });
      if (t.model || (S.includeThinking && t.thinking)) {
        const entry = { index: ++idx, role: 'assistant', content: t.model || '' };
        if (S.includeThinking && t.thinking) entry.thinking = t.thinking;
        messages.push(entry);
      }
    }
    return JSON.stringify({
      title: getTitle(),
      url: getUrl(),
      platform: 'Gemini',
      exportedAt: new Date().toISOString(),
      messageCount: messages.length,
      messages,
    }, null, 2);
  };

  /** 生成纯文本 */
  const genText = (data) => {
    const S = getAllSettings();
    const lines = [];
    lines.push(getTitle());
    if (S.includeMeta) {
      lines.push(`导出时间: ${getLocalTime()}`);
      lines.push(`来源: ${getUrl()}`);
      lines.push('平台: Gemini');
      lines.push(`消息数: ${data.length} 组对话`);
    }
    lines.push('='.repeat(50));
    lines.push('');
    data.forEach(t => {
      if (t.user) { lines.push('User:'); lines.push(t.user); lines.push(''); }
      if (t.model || (S.includeThinking && t.thinking)) {
        lines.push('Gemini:');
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

  /** 根据设置生成内容 */
  const generateContent = (data, exportFormat = getSetting('exportFormat')) => {
    switch (exportFormat) {
      case 'html':  return { content: genHTML(data),  ext: 'html', mime: 'text/html' };
      case 'json':  return { content: genJSON(data),  ext: 'json', mime: 'application/json' };
      case 'txt':   return { content: genText(data),  ext: 'txt',  mime: 'text/plain' };
      default:      return { content: genMarkdown(data), ext: 'md',   mime: 'text/markdown' };
    }
  };

  // ================================================================
  //  截图 (PNG) — 分段捕获 / 历史加载 / CORS 占位 / 安全清理
  // ================================================================
  const isExporterUiNode = (node) => Boolean(
    node && node.classList && (
      node.classList.contains('gcc-bar') ||
      node.classList.contains('gcc-toast') ||
      node.classList.contains('gcc-progress') ||
      node.classList.contains('gcc-overlay')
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
      const container = turn.userEl?.closest?.('.conversation-container') || turn.modelEl?.closest?.('.conversation-container');
      if (container && target.contains(container)) {
        nodes.push(container);
      } else {
        if (turn.userEl && target.contains(turn.userEl)) nodes.push(turn.userEl);
        if (turn.modelEl && target.contains(turn.modelEl)) nodes.push(turn.modelEl);
      }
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
      placeholder.className = 'gcc-img-placeholder';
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
      let origOverflow = '';
      let origMaxHeight = '';
      let origScrollTop = 0;
      let stylesMutated = false;

      try {
        const target = document.querySelector('chat-window') || document.querySelector('main');
        if (!target) {
          showToast('未找到对话区域', 'error');
          return;
        }

        scrollEl = findScrollContainer();
        if (scrollEl) {
          origOverflow = scrollEl.style.overflow;
          origMaxHeight = scrollEl.style.maxHeight;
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
            scrollEl.style.maxHeight = origMaxHeight;
          }
          scrollEl.scrollTop = origScrollTop;
        }
      }
    }
  );

  // ================================================================
  //  自动滚动
  // ================================================================
  const autoScroll = async (container, signal) => {
    if (!container) return false;
    if (signal?.aborted) throw createAbortError();
    const origScrollTop = container.scrollTop;
    const restoreScroll = () => {
      try { container.scrollTop = origScrollTop; } catch { /* ignore */ }
    };
    let prevH = 0, stable = 0, round = 0;
    showProgress('⏳ 正在加载对话历史...');
    try {
      while (round < MAX_SCROLL) {
        if (signal?.aborted) throw createAbortError();
        container.scrollTop = 0;
        await sleep(SCROLL_INTERVAL, signal);
        await sleep(SCROLL_SETTLE, signal);
        if (signal?.aborted) throw createAbortError();
        const h = container.scrollHeight;
        if (h === prevH) { stable++; if (stable >= STABLE_NEEDED) break; }
        else { stable = 0; prevH = h; }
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

  // ================================================================
  //  工具函数
  // ================================================================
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
    if (typeof GM_setClipboard !== 'undefined') { try { GM_setClipboard(text, 'text'); return true; } catch {} }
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

  // ================================================================
  //  UI: 主题检测与同步
  // ================================================================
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
      for (const attr of ['data-theme', 'data-color-scheme', 'data-color-mode']) {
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
    return resolveTheme() === 'dark' ? '#131314' : '#ffffff';
  };

  const applyTheme = () => {
    if (typeof document === 'undefined') return;
    const theme = resolveTheme();
    document.querySelectorAll('.gcc-bar, .gcc-toast, .gcc-progress, .gcc-overlay').forEach(node => {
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
    const opts = { attributes: true, attributeFilter: ['class', 'style', 'data-theme', 'data-color-scheme', 'data-color-mode'] };
    if (document.documentElement) new MutationObserver(onMutate).observe(document.documentElement, opts);
    if (document.body) new MutationObserver(onMutate).observe(document.body, opts);
    try {
      const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
      mq?.addEventListener?.('change', onMutate);
    } catch { /* ignore */ }
  };

  // ================================================================
  //  UI: 样式
  // ================================================================
  const injectStyles = () => {
    if (isDisabledRoute() || document.getElementById('gcc-styles')) return;
    const css = `
      .gcc-bar, .gcc-toast, .gcc-progress, .gcc-overlay,
      .gcc-bar[data-theme="light"], .gcc-toast[data-theme="light"], .gcc-progress[data-theme="light"], .gcc-overlay[data-theme="light"] {
        color-scheme: light;
        --gcc-bg: #ffffff;
        --gcc-surface: #f8f9fa;
        --gcc-surface-hover: #f1f3f4;
        --gcc-surface-secondary-hover: #f1f8ff;
        --gcc-fg: #202124;
        --gcc-muted: #5f6368;
        --gcc-border: #dadce0;
        --gcc-divider: #e8eaed;
        --gcc-accent: #1a73e8;
        --gcc-accent-hover: #1557b0;
        --gcc-accent-fg: #ffffff;
        --gcc-accent-disabled: #93b8f0;
        --gcc-accent-ring: rgba(26,115,232,0.15);
        --gcc-accent-shadow: rgba(26,115,232,0.35);
        --gcc-spinner-track: rgba(26,115,232,0.2);
        --gcc-progress-bg: rgba(255,255,255,0.94);
        --gcc-overlay-bg: rgba(0,0,0,0.4);
        --gcc-shadow: 0 2px 8px rgba(0,0,0,0.12), 0 1px 2px rgba(0,0,0,0.08);
        --gcc-modal-shadow: 0 8px 32px rgba(0,0,0,0.2);
        --gcc-toggle-bg: #dadce0;
        --gcc-toggle-knob: #ffffff;
        --gcc-var-bg: #e8f0fe;
        --gcc-var-hover-bg: #d2e3fc;
        --gcc-selected-bg: #e8f0fe;
        --gcc-selected-hover-bg: #d9e7fd;
        --gcc-toast-info: #1a73e8;
        --gcc-toast-success: #1b8a3d;
        --gcc-toast-error: #d93025;
      }

      .gcc-bar[data-theme="dark"], .gcc-toast[data-theme="dark"], .gcc-progress[data-theme="dark"], .gcc-overlay[data-theme="dark"] {
        color-scheme: dark;
        --gcc-bg: #1e1f20;
        --gcc-surface: #282a2c;
        --gcc-surface-hover: #333538;
        --gcc-surface-secondary-hover: #2d3542;
        --gcc-fg: #e3e3e3;
        --gcc-muted: #9aa0a6;
        --gcc-border: #3c4043;
        --gcc-divider: #3c4043;
        --gcc-accent: #8ab4f8;
        --gcc-accent-hover: #aecbfa;
        --gcc-accent-fg: #131314;
        --gcc-accent-disabled: #4b6182;
        --gcc-accent-ring: rgba(138,180,248,0.25);
        --gcc-accent-shadow: rgba(138,180,248,0.28);
        --gcc-spinner-track: rgba(138,180,248,0.25);
        --gcc-progress-bg: rgba(30,31,32,0.94);
        --gcc-overlay-bg: rgba(0,0,0,0.6);
        --gcc-shadow: 0 2px 10px rgba(0,0,0,0.38), 0 1px 3px rgba(0,0,0,0.28);
        --gcc-modal-shadow: 0 8px 32px rgba(0,0,0,0.55);
        --gcc-toggle-bg: #444746;
        --gcc-toggle-knob: #ffffff;
        --gcc-var-bg: #1e3a5f;
        --gcc-var-hover-bg: #294c7a;
        --gcc-selected-bg: rgba(138,180,248,0.14);
        --gcc-selected-hover-bg: rgba(138,180,248,0.22);
        --gcc-toast-info: #1a73e8;
        --gcc-toast-success: #1e8e3e;
        --gcc-toast-error: #d93025;
      }

      .gcc-toast {
        position: fixed; top: 72px; left: 50%; transform: translateX(-50%);
        z-index: 2147483647; padding: 10px 24px; border-radius: 24px;
        font: 500 14px/1.4 'Google Sans', Roboto, Arial, sans-serif;
        color: #fff; box-shadow: 0 4px 24px rgba(0,0,0,0.22);
        animation: gccSlideDown 0.35s cubic-bezier(0.16,1,0.3,1);
        pointer-events: none; white-space: nowrap;
      }
      .gcc-toast.success { background: var(--gcc-toast-success); }
      .gcc-toast.error { background: var(--gcc-toast-error); }
      .gcc-toast.info { background: var(--gcc-toast-info); }

      .gcc-bar {
        position: fixed; top: 0; left: 50%; transform: translateX(-50%);
        z-index: 2147483646; display: flex; flex-direction: column; align-items: center;
        width: max-content; max-width: calc(100vw - 16px);
        pointer-events: none;
      }
      .gcc-bar-panel {
        display: flex; flex-wrap: wrap; align-items: center; justify-content: center;
        gap: 6px; padding: 10px 8px 6px;
        max-width: calc(100vw - 16px); box-sizing: border-box;
        pointer-events: auto;
        transition: transform 0.22s cubic-bezier(0.16,1,0.3,1), opacity 0.18s ease, visibility 0.18s ease;
        transform: translateY(0); opacity: 1; visibility: visible;
      }
      .gcc-bar[data-expanded="false"] .gcc-bar-panel {
        transform: translateY(-120%); opacity: 0; visibility: hidden; pointer-events: none;
      }
      .gcc-handle {
        position: absolute; top: 0; left: 50%; transform: translateX(-50%);
        display: inline-flex; align-items: center; justify-content: center; gap: 5px;
        pointer-events: auto; cursor: pointer; outline: none;
        background: var(--gcc-bg); color: var(--gcc-muted);
        border: 1px solid var(--gcc-border); box-shadow: var(--gcc-shadow);
        font: 500 12px/1 'Google Sans', Roboto, Arial, sans-serif;
        white-space: nowrap;
        transition: transform 0.2s cubic-bezier(0.16,1,0.3,1), opacity 0.18s ease, color 0.18s ease, background 0.18s ease, border-color 0.18s ease;
      }
      .gcc-bar[data-mode="auto-hide"] .gcc-handle {
        top: 0; height: 28px; min-height: 28px; padding: 0 14px; border-top: none;
        border-radius: 0 0 12px 12px; opacity: 0.88;
      }
      .gcc-bar[data-mode="auto-hide"] .gcc-handle:hover,
      .gcc-bar[data-mode="auto-hide"] .gcc-handle:focus-visible {
        opacity: 1; color: var(--gcc-accent); background: var(--gcc-surface-hover); border-color: var(--gcc-accent);
      }
      .gcc-bar[data-mode="collapsible"] .gcc-handle {
        top: 8px; height: 28px; min-height: 28px; padding: 0 14px; border-radius: 20px; opacity: 0.9;
      }
      .gcc-bar[data-mode="collapsible"] .gcc-handle:hover,
      .gcc-bar[data-mode="collapsible"] .gcc-handle:focus-visible {
        opacity: 1; color: var(--gcc-accent); background: var(--gcc-surface-secondary-hover); border-color: var(--gcc-accent);
      }
      .gcc-bar[data-expanded="true"] .gcc-handle {
        opacity: 0; pointer-events: none; visibility: hidden;
        transform: translateX(-50%) translateY(-100%);
      }
      .gcc-btn {
        display: inline-flex; align-items: center; gap: 6px;
        padding: 8px 16px; border: none; border-radius: 24px;
        font: 500 13px/1 'Google Sans', Roboto, Arial, sans-serif;
        cursor: pointer; transition: all 0.18s ease;
        box-shadow: var(--gcc-shadow);
        white-space: nowrap; outline: none;
      }
      .gcc-btn:active { transform: scale(0.97); }
      .gcc-btn-primary { background: var(--gcc-accent); color: var(--gcc-accent-fg); }
      .gcc-btn-primary:hover { background: var(--gcc-accent-hover); box-shadow: 0 4px 14px var(--gcc-accent-shadow); }
      .gcc-btn-primary:disabled { background: var(--gcc-accent-disabled); cursor: not-allowed; box-shadow: none; }
      .gcc-btn-secondary { background: var(--gcc-bg); color: var(--gcc-accent); border: 1px solid var(--gcc-border); }
      .gcc-btn-secondary:hover { background: var(--gcc-surface-secondary-hover); border-color: var(--gcc-accent); }
      .gcc-btn-secondary:disabled { opacity: 0.5; cursor: not-allowed; }
      .gcc-btn-icon { background: var(--gcc-bg); color: var(--gcc-muted); border: 1px solid var(--gcc-border); padding: 8px 10px; }
      .gcc-btn-icon:hover { background: var(--gcc-surface-hover); color: var(--gcc-accent); }
      .gcc-btn-icon:disabled { opacity: 0.5; cursor: not-allowed; }
      .gcc-btn-outline.is-active { background: var(--gcc-var-bg); color: var(--gcc-accent); border-color: var(--gcc-accent); }

      .gcc-select {
        padding: 7px 10px; border: 1px solid var(--gcc-border); border-radius: 24px;
        font: 500 13px/1 'Google Sans', Roboto, Arial, sans-serif;
        background: var(--gcc-bg); color: var(--gcc-accent); cursor: pointer; outline: none;
        box-shadow: var(--gcc-shadow);
      }
      .gcc-select:focus { border-color: var(--gcc-accent); }
      .gcc-select option { background: var(--gcc-bg); color: var(--gcc-fg); }
      .gcc-handle:focus-visible,
      .gcc-btn:focus-visible,
      .gcc-select:focus-visible,
      .gcc-modal-close:focus-visible,
      .gcc-var:focus-visible {
        outline: 2px solid var(--gcc-accent);
        outline-offset: 2px;
        box-shadow: 0 0 0 4px var(--gcc-accent-ring);
      }
      .gcc-radio input:focus-visible {
        outline: 2px solid var(--gcc-accent);
        outline-offset: 2px;
      }
      .gcc-toggle input:focus-visible + .gcc-toggle-slider {
        outline: 2px solid var(--gcc-accent);
        outline-offset: 2px;
        box-shadow: 0 0 0 4px var(--gcc-accent-ring);
      }

      .gcc-spinner {
        display: inline-block; width: 15px; height: 15px;
        border: 2px solid rgba(255,255,255,0.35); border-top-color: currentColor;
        border-radius: 50%; animation: gccSpin 0.7s linear infinite;
      }
      .gcc-spinner.dark { border-color: var(--gcc-spinner-track); border-top-color: var(--gcc-accent); }

      .gcc-progress {
        position: fixed; top: 50px; left: 50%; transform: translateX(-50%);
        z-index: 2147483646; font: 12px/1 'Google Sans', Roboto, Arial, sans-serif;
        color: var(--gcc-muted); background: var(--gcc-progress-bg); padding: 6px 12px 6px 16px;
        border-radius: 16px; box-shadow: 0 2px 8px rgba(0,0,0,0.14);
        border: 1px solid var(--gcc-border);
        display: inline-flex; align-items: center; gap: 10px;
        pointer-events: auto;
      }
      .gcc-progress-text {
        white-space: nowrap;
        animation: gccPulse 1.5s ease-in-out infinite;
      }
      .gcc-progress-cancel {
        display: inline-flex; align-items: center; justify-content: center;
        padding: 3px 10px; border-radius: 12px;
        border: 1px solid var(--gcc-border); background: var(--gcc-surface);
        color: var(--gcc-fg); font: 500 12px/1.2 'Google Sans', Roboto, Arial, sans-serif;
        cursor: pointer; outline: none; white-space: nowrap;
        transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
      }
      .gcc-progress-cancel:hover {
        background: var(--gcc-surface-hover); border-color: var(--gcc-toast-error); color: var(--gcc-toast-error);
      }

      /* ---- 模态对话框 ---- */
      .gcc-overlay {
        position: fixed; inset: 0; background: var(--gcc-overlay-bg);
        z-index: 2147483646; display: flex; align-items: center; justify-content: center;
        animation: gccFadeIn 0.2s ease;
      }
      .gcc-modal {
        background: var(--gcc-bg); color: var(--gcc-fg); border-radius: 16px; box-shadow: var(--gcc-modal-shadow);
        border: 1px solid var(--gcc-border);
        max-width: 560px; width: 90vw; max-height: 85vh; overflow: hidden;
        display: flex; flex-direction: column; animation: gccModalIn 0.25s cubic-bezier(0.16,1,0.3,1);
      }
      .gcc-modal-header {
        padding: 20px 24px 16px; font: 600 18px/1.3 'Google Sans', Roboto, Arial, sans-serif;
        border-bottom: 1px solid var(--gcc-divider); color: var(--gcc-fg);
        display: flex; justify-content: space-between; align-items: center;
      }
      .gcc-modal-body { flex: 1; overflow-y: auto; padding: 20px 24px; }
      .gcc-modal-footer { padding: 16px 24px; border-top: 1px solid var(--gcc-divider); display: flex; justify-content: flex-end; gap: 10px; }
      .gcc-modal-close {
        width: 32px; height: 32px; border: none; background: transparent; cursor: pointer;
        border-radius: 50%; display: flex; align-items: center; justify-content: center; color: var(--gcc-muted);
      }
      .gcc-modal-close:hover { background: var(--gcc-surface-hover); color: var(--gcc-fg); }

      .gcc-setting-row { margin-bottom: 18px; }
      .gcc-setting-label { font: 500 14px/1.3 'Google Sans', Roboto, Arial, sans-serif; color: var(--gcc-fg); margin-bottom: 4px; }
      .gcc-setting-desc { font: 400 12px/1.4 'Google Sans', Roboto, Arial, sans-serif; color: var(--gcc-muted); margin-bottom: 6px; }
      .gcc-input {
        width: 100%; padding: 8px 12px; border: 1px solid var(--gcc-border); border-radius: 8px;
        background: var(--gcc-surface); color: var(--gcc-fg);
        font: 400 14px/1.4 'Google Sans', Roboto, Arial, sans-serif; outline: none; box-sizing: border-box;
      }
      .gcc-input:focus { border-color: var(--gcc-accent); box-shadow: 0 0 0 2px var(--gcc-accent-ring); }

      .gcc-radio-group { display: flex; gap: 16px; flex-wrap: wrap; }
      .gcc-radio { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; font: 400 14px/1 'Google Sans', Roboto, Arial, sans-serif; color: var(--gcc-fg); }
      .gcc-radio input { cursor: pointer; accent-color: var(--gcc-accent); }

      .gcc-toggle { position: relative; display: inline-block; width: 40px; height: 22px; }
      .gcc-toggle input { opacity: 0; width: 0; height: 0; }
      .gcc-toggle-slider {
        position: absolute; cursor: pointer; inset: 0; background: var(--gcc-toggle-bg);
        border-radius: 22px; transition: 0.2s;
      }
      .gcc-toggle-slider::before {
        content: ''; position: absolute; height: 16px; width: 16px; left: 3px; bottom: 3px;
        background: var(--gcc-toggle-knob); border-radius: 50%; transition: 0.2s;
      }
      .gcc-toggle input:checked + .gcc-toggle-slider { background: var(--gcc-accent); }
      .gcc-toggle input:checked + .gcc-toggle-slider::before { transform: translateX(18px); }
      .gcc-toggle-row { display: flex; justify-content: space-between; align-items: center; }

      .gcc-preview {
        background: var(--gcc-surface); border: 1px solid var(--gcc-divider); color: var(--gcc-fg); border-radius: 8px;
        padding: 16px; font: 400 13px/1.5 'Roboto Mono', monospace; white-space: pre-wrap;
        word-wrap: break-word; max-height: 50vh; overflow-y: auto;
      }

      .gcc-vars { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
      .gcc-var {
        display: inline-block; padding: 2px 8px; background: var(--gcc-var-bg); color: var(--gcc-accent);
        border-radius: 4px; font: 400 12px/1.4 monospace; cursor: pointer; user-select: all;
      }
      .gcc-var:hover { background: var(--gcc-var-hover-bg); }

      /* ---- 对话大纲选择性导出 ---- */
      .gcc-outline-modal { max-width: 580px; }
      .gcc-outline-controls {
        padding: 14px 24px 12px; display: flex; flex-direction: column; gap: 10px;
        border-bottom: 1px solid var(--gcc-divider); background: var(--gcc-bg);
      }
      .gcc-outline-search-wrap { position: relative; display: flex; align-items: center; }
      .gcc-outline-search-icon {
        position: absolute; left: 12px; display: inline-flex; color: var(--gcc-muted); pointer-events: none;
      }
      .gcc-outline-search { padding-left: 36px; }
      .gcc-outline-bulk { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
      .gcc-outline-count { font: 500 12px/1.4 'Google Sans', Roboto, Arial, sans-serif; color: var(--gcc-muted); }
      .gcc-outline-count.is-empty { color: var(--gcc-toast-error); }
      .gcc-outline-bulk-actions { display: flex; align-items: center; gap: 12px; }
      .gcc-outline-link {
        border: none; background: transparent; padding: 2px 4px; cursor: pointer;
        font: 500 12px/1.4 'Google Sans', Roboto, Arial, sans-serif; color: var(--gcc-muted);
      }
      .gcc-outline-link:hover { color: var(--gcc-fg); text-decoration: underline; }
      .gcc-outline-link.is-primary { color: var(--gcc-accent); }
      .gcc-outline-list { max-height: 340px; overflow-y: auto; flex: 1; }
      .gcc-outline-row {
        display: flex; align-items: flex-start; gap: 10px; padding: 12px 24px;
        border-bottom: 1px solid var(--gcc-divider); background: var(--gcc-bg);
        transition: background 0.15s ease;
      }
      .gcc-outline-row:last-child { border-bottom: none; }
      .gcc-outline-row:hover { background: var(--gcc-surface); }
      .gcc-outline-row.is-selected { background: var(--gcc-selected-bg); }
      .gcc-outline-row.is-selected:hover { background: var(--gcc-selected-hover-bg); }
      .gcc-outline-row-main {
        display: flex; align-items: flex-start; gap: 12px; flex: 1; min-width: 0; cursor: pointer;
      }
      .gcc-outline-checkbox {
        margin-top: 2px; width: 16px; height: 16px; flex-shrink: 0; cursor: pointer; accent-color: var(--gcc-accent);
      }
      .gcc-outline-content { flex: 1; min-width: 0; }
      .gcc-outline-q {
        font: 500 14px/1.4 'Google Sans', Roboto, Arial, sans-serif; color: var(--gcc-fg);
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
      }
      .gcc-outline-num {
        display: inline-block; margin-right: 6px; font: 600 11px/1.2 'Google Sans', Roboto, Arial, sans-serif;
        color: var(--gcc-accent); opacity: 0.9;
      }
      .gcc-outline-a {
        font: 400 12px/1.45 'Google Sans', Roboto, Arial, sans-serif; color: var(--gcc-muted);
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-top: 2px;
      }
      .gcc-outline-jump {
        flex-shrink: 0; display: inline-flex; align-items: center; gap: 3px;
        padding: 4px 8px; border: none; border-radius: 6px; background: transparent;
        color: var(--gcc-accent); font: 500 12px/1 'Google Sans', Roboto, Arial, sans-serif;
        cursor: pointer; transition: background 0.15s ease;
      }
      .gcc-outline-jump:hover { background: var(--gcc-var-bg); }
      .gcc-outline-empty {
        padding: 36px 24px; text-align: center; color: var(--gcc-muted);
        font: 400 13px/1.5 'Google Sans', Roboto, Arial, sans-serif;
      }
      .gcc-outline-footer { justify-content: space-between; align-items: center; flex-wrap: wrap; }
      .gcc-outline-footer-right { display: flex; align-items: center; gap: 10px; }

      @keyframes gccSpin { to { transform: rotate(360deg); } }
      @keyframes gccSlideDown { from { opacity:0; transform: translateX(-50%) translateY(-10px); } to { opacity:1; transform: translateX(-50%) translateY(0); } }
      @keyframes gccPulse { 0%,100% { opacity:1; } 50% { opacity:0.5; } }
      @keyframes gccFadeIn { from { opacity: 0; } to { opacity: 1; } }
      @keyframes gccModalIn { from { opacity: 0; transform: scale(0.95) translateY(-10px); } to { opacity: 1; transform: scale(1) translateY(0); } }
    `;
    const style = document.createElement('style');
    style.id = 'gcc-styles';
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
  };

  // ================================================================
  //  UI: Toast & Progress
  // ================================================================
  let toastTimer = null;
  const showToast = (msg, type = 'info', duration = 2600) => {
    if (toastTimer) clearTimeout(toastTimer);
    document.querySelector('.gcc-toast')?.remove();
    const t = document.createElement('div');
    t.className = `gcc-toast ${type}`; t.textContent = msg;
    t.dataset.theme = resolveTheme();
    document.body.appendChild(t);
    toastTimer = setTimeout(() => { t.style.transition = 'opacity 0.3s'; t.style.opacity = '0'; setTimeout(() => t.remove(), 300); }, duration);
  };

  let progressEl = null, progressTextEl = null, progressCancelBtn = null;
  const showProgress = (text) => {
    if (!progressEl || !progressEl.isConnected) {
      progressEl = document.createElement('div');
      progressEl.className = 'gcc-progress';
      progressTextEl = document.createElement('span');
      progressTextEl.className = 'gcc-progress-text';
      progressCancelBtn = document.createElement('button');
      progressCancelBtn.type = 'button';
      progressCancelBtn.className = 'gcc-progress-cancel';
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

  // ================================================================
  //  UI: 图标 SVG & 纯 DOM 构建工具 (兼容 Trusted Types CSP)
  // ================================================================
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

  // ================================================================
  //  UI: 按钮栏
  // ================================================================
  let initialized = false;
  let btnBar = null, barPanel = null, handleBtn = null, toggleBtn = null;
  let copyBtn = null, dlBtn = null, outlineBtn = null, ssBtn = null, pvBtn = null, formatSelect = null;
  let hoverExpanded = false, isPointerInside = false, isFocusInside = false;
  let collapsibleNextAction = 'collapse';
  let busyCount = 0, hideTimer = null;
  let activeJob = null, activeModalClose = null;
  let keepAliveTimer = null, visibilityListenerAdded = false, routeHooksInstalled = false;
  let cleanupOutlineKeydown = null;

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
      if (isPointerInside || isFocusInside || busyCount > 0 || document.querySelector('.gcc-overlay')) return;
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
    const hasOverlay = typeof document !== 'undefined' && !!document.querySelector('.gcc-overlay');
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
    document.querySelectorAll('.gcc-overlay, .gcc-toast, .gcc-progress').forEach(node => node.remove());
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
    btnBar.className = 'gcc-bar';
    btnBar.dataset.theme = resolveTheme();

    handleBtn = document.createElement('button');
    handleBtn.type = 'button';
    handleBtn.className = 'gcc-handle';
    handleBtn.appendChild(createIcon('chevronDown'));
    handleBtn.appendChild(el('span', { className: 'gcc-handle-label' }, 'Export'));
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
    barPanel.className = 'gcc-bar-panel';

    // 格式选择
    formatSelect = document.createElement('select');
    formatSelect.className = 'gcc-select';
    formatSelect.title = '选择导出格式';
    formatSelect.setAttribute('aria-label', '选择导出格式');
    const formats = [
      { v: 'md',   l: 'Markdown' },
      { v: 'html', l: 'HTML' },
      { v: 'json', l: 'JSON' },
      { v: 'txt',  l: 'Text' },
    ];
    formats.forEach(f => {
      const opt = document.createElement('option');
      opt.value = f.v; opt.textContent = f.l;
      if (f.v === getSetting('exportFormat')) opt.selected = true;
      formatSelect.appendChild(opt);
    });
    formatSelect.addEventListener('change', () => {
      setSetting('exportFormat', formatSelect.value);
      const outlineSave = document.getElementById('gcc-outline-save');
      if (outlineSave) outlineSave.textContent = `Save Selected (.${formatSelect.value})`;
      log('Format changed to:', formatSelect.value);
    });

    // 复制按钮
    copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'gcc-btn gcc-btn-primary';
    setButtonContent(copyBtn, 'copy', 'Copy');
    copyBtn.title = '一键复制对话 (Ctrl+Shift+C)';
    copyBtn.addEventListener('click', handleCopy);

    // 保存按钮
    dlBtn = document.createElement('button');
    dlBtn.type = 'button';
    dlBtn.className = 'gcc-btn gcc-btn-secondary';
    setButtonContent(dlBtn, 'save', 'Save');
    dlBtn.title = '下载对话文件 (Ctrl+Shift+S)';
    dlBtn.addEventListener('click', handleDownload);

    // 大纲 / 选择性导出按钮
    outlineBtn = document.createElement('button');
    outlineBtn.type = 'button';
    outlineBtn.className = 'gcc-btn gcc-btn-icon gcc-btn-outline';
    setButtonContent(outlineBtn, 'list');
    outlineBtn.title = '对话大纲与选择性导出';
    outlineBtn.setAttribute('aria-label', '对话大纲与选择性导出');
    outlineBtn.setAttribute('aria-pressed', 'false');
    outlineBtn.addEventListener('click', handleOutline);

    // 截图按钮
    ssBtn = document.createElement('button');
    ssBtn.type = 'button';
    ssBtn.className = 'gcc-btn gcc-btn-icon';
    setButtonContent(ssBtn, 'camera');
    ssBtn.title = '截图保存为 PNG';
    ssBtn.setAttribute('aria-label', '截图保存为 PNG');
    ssBtn.addEventListener('click', takeScreenshot);

    // 预览按钮
    pvBtn = document.createElement('button');
    pvBtn.type = 'button';
    pvBtn.className = 'gcc-btn gcc-btn-icon';
    setButtonContent(pvBtn, 'eye');
    pvBtn.title = '预览导出内容';
    pvBtn.setAttribute('aria-label', '预览导出内容');
    pvBtn.addEventListener('click', handlePreview);

    // 设置按钮
    const setBtn = document.createElement('button');
    setBtn.type = 'button';
    setBtn.className = 'gcc-btn gcc-btn-icon';
    setButtonContent(setBtn, 'gear');
    setBtn.title = '设置';
    setBtn.setAttribute('aria-label', '设置');
    setBtn.addEventListener('click', openSettings);

    // 固定 / 折叠 / 恢复自动隐藏按钮
    toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'gcc-btn gcc-btn-icon gcc-btn-collapse';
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
      const dark = btn.classList.contains('gcc-btn-secondary') || btn.classList.contains('gcc-btn-icon');
      btn.textContent = '';
      btn.appendChild(el('span', { className: `gcc-spinner${dark ? ' dark' : ''}` }));
    } else {
      btn.disabled = false;
      setButtonContent(btn, iconName, label);
    }
  };

  // ================================================================
  //  UI: 设置对话框
  // ================================================================
  const openSettings = () => {
    if (activeModalClose) activeModalClose();
    if (cleanupOutlineKeydown) { cleanupOutlineKeydown(); cleanupOutlineKeydown = null; }
    setOutlineButtonActive(false);
    document.querySelector('.gcc-overlay')?.remove();
    const S = getAllSettings();

    const makeToggleRow = (id, labelText, descText, checked) =>
      el('div', { className: 'gcc-setting-row gcc-toggle-row' },
        el('div', null,
          el('div', { className: 'gcc-setting-label' }, labelText),
          el('div', { className: 'gcc-setting-desc' }, descText),
        ),
        el('label', { className: 'gcc-toggle' },
          el('input', { type: 'checkbox', id, checked, 'aria-label': labelText }),
          el('span', { className: 'gcc-toggle-slider' }),
        ),
      );

    const closeBtn = el('button', { type: 'button', className: 'gcc-modal-close', title: '关闭设置', 'aria-label': '关闭设置' }, createIcon('close'));
    const resetBtn = el('button', { type: 'button', className: 'gcc-btn gcc-btn-secondary', id: 'gcc-reset' }, '恢复默认');
    const saveBtn  = el('button', { type: 'button', className: 'gcc-btn gcc-btn-primary', id: 'gcc-save' }, '保存设置');

    const overlay = el('div', { className: 'gcc-overlay', dataset: { theme: resolveTheme() } },
      el('div', { className: 'gcc-modal' },
        el('div', { className: 'gcc-modal-header' },
          el('span', null, '⚙️ 导出设置 · Gemini'),
          closeBtn,
        ),
        el('div', { className: 'gcc-modal-body' },
          el('div', { className: 'gcc-setting-row' },
            el('div', { className: 'gcc-setting-label' }, '主题模式'),
            el('div', { className: 'gcc-radio-group', id: 'gcc-theme-group' },
              [
                { value: 'auto',  label: '自动 (跟随页面)' },
                { value: 'light', label: '浅色' },
                { value: 'dark',  label: '深色' },
              ].map(t => el('label', { className: 'gcc-radio' },
                el('input', { type: 'radio', name: 'gcc-theme', value: t.value, checked: S.theme === t.value }),
                ' ' + t.label,
              )),
            ),
          ),
          el('div', { className: 'gcc-setting-row' },
            el('div', { className: 'gcc-setting-label' }, '工具栏显示模式'),
            el('div', { className: 'gcc-radio-group', id: 'gcc-toolbar-mode-group' },
              [
                { value: 'auto-hide',   label: '自动隐藏 (顶部悬停展开)' },
                { value: 'collapsible', label: '手动折叠' },
                { value: 'always',      label: '常驻展开' },
              ].map(m => el('label', { className: 'gcc-radio' },
                el('input', { type: 'radio', name: 'gcc-toolbar-mode', value: m.value, checked: S.toolbarMode === m.value }),
                ' ' + m.label,
              )),
            ),
          ),
          el('div', { className: 'gcc-setting-row' },
            el('div', { className: 'gcc-setting-label' }, '导出格式'),
            el('div', { className: 'gcc-radio-group', id: 'gcc-fmt-group' },
              [
                { value: 'md',   label: 'Markdown' },
                { value: 'html', label: 'HTML' },
                { value: 'json', label: 'JSON' },
                { value: 'txt',  label: 'Text' },
              ].map(f => el('label', { className: 'gcc-radio' },
                el('input', { type: 'radio', name: 'gcc-fmt', value: f.value, checked: S.exportFormat === f.value }),
                ' ' + f.label,
              )),
            ),
          ),
          el('div', { className: 'gcc-setting-row' },
            el('div', { className: 'gcc-setting-label' }, '文件名格式'),
            el('div', { className: 'gcc-setting-desc' }, '可用变量: {title} {date} {timestamp}'),
            el('input', { className: 'gcc-input', id: 'gcc-filename', value: S.filenameFormat, 'aria-label': '文件名格式' }),
            el('div', { className: 'gcc-vars' },
              ['title', 'date', 'timestamp'].map(v =>
                el('span', { className: 'gcc-var', role: 'button', tabindex: '0', 'aria-label': `插入变量 {${v}}`, dataset: { insert: v } }, `{${v}}`),
              ),
            ),
          ),
          el('div', { className: 'gcc-setting-row' },
            el('div', { className: 'gcc-setting-label' }, 'Q 标签 (用户消息标题)'),
            el('input', { className: 'gcc-input', id: 'gcc-qlabel', value: S.qLabel, 'aria-label': 'Q 标签 (用户消息标题)' }),
          ),
          el('div', { className: 'gcc-setting-row' },
            el('div', { className: 'gcc-setting-label' }, 'A 标签 (AI 回复标题)'),
            el('input', { className: 'gcc-input', id: 'gcc-alabel', value: S.aLabel, 'aria-label': 'A 标签 (AI 回复标题)' }),
          ),
          makeToggleRow('gcc-yaml', 'YAML Front Matter', '在 Markdown 文件头部添加元数据', S.yamlFrontMatter),
          makeToggleRow('gcc-cite', '清理引用标记', '移除 [cite_start] 等引用残留', S.stripCitations),
          makeToggleRow('gcc-scroll', '自动滚动加载', '导出前自动滚动加载完整对话历史', S.autoScroll),
          makeToggleRow('gcc-meta', '包含元数据', '在导出内容中包含导出时间、来源 URL、消息数', S.includeMeta),
          makeToggleRow('gcc-thinking', '包含思考过程', '导出 Gemini Thinking 模型的推理过程（折叠块）', S.includeThinking),
          makeToggleRow('gcc-preview', '导出前预览', '点击复制/下载时先弹出预览确认', S.showPreview),
        ),
        el('div', { className: 'gcc-modal-footer' }, resetBtn, saveBtn),
      ),
    );

    document.body.appendChild(overlay);

    // 关闭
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

    // 变量插入
    overlay.querySelectorAll('.gcc-var').forEach(v => {
      const insertVar = () => {
        const input = overlay.querySelector('#gcc-filename');
        const insert = '{' + v.dataset.insert + '}';
        input.value += insert;
        input.focus();
      };
      v.addEventListener('click', insertVar);
      v.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); insertVar(); }
      });
    });

    // 恢复默认
    resetBtn.addEventListener('click', () => {
      for (const k of Object.keys(DEFAULTS)) setSetting(k, DEFAULTS[k]);
      collapsibleNextAction = 'collapse';
      hoverExpanded = false;
      close();
      applyTheme();
      applyToolbarState();
      showToast('✓ 已恢复默认设置', 'success');
      // 更新格式下拉
      if (formatSelect) formatSelect.value = DEFAULTS.exportFormat;
    });

    // 保存
    saveBtn.addEventListener('click', () => {
      const fmt = overlay.querySelector('input[name="gcc-fmt"]:checked')?.value || 'md';
      const theme = overlay.querySelector('input[name="gcc-theme"]:checked')?.value || DEFAULTS.theme;
      const toolbarMode = overlay.querySelector('input[name="gcc-toolbar-mode"]:checked')?.value || DEFAULTS.toolbarMode;
      setSetting('theme', theme);
      setSetting('toolbarMode', toolbarMode);
      if (toolbarMode !== S.toolbarMode) setSetting('toolbarCollapsed', false);
      collapsibleNextAction = 'collapse';
      setSetting('exportFormat', fmt);
      setSetting('filenameFormat', overlay.querySelector('#gcc-filename').value || DEFAULTS.filenameFormat);
      setSetting('qLabel', overlay.querySelector('#gcc-qlabel').value || DEFAULTS.qLabel);
      setSetting('aLabel', overlay.querySelector('#gcc-alabel').value || DEFAULTS.aLabel);
      setSetting('yamlFrontMatter', overlay.querySelector('#gcc-yaml').checked);
      setSetting('stripCitations', overlay.querySelector('#gcc-cite').checked);
      setSetting('autoScroll', overlay.querySelector('#gcc-scroll').checked);
      setSetting('includeMeta', overlay.querySelector('#gcc-meta').checked);
      setSetting('includeThinking', overlay.querySelector('#gcc-thinking').checked);
      setSetting('showPreview', overlay.querySelector('#gcc-preview').checked);
      if (formatSelect) formatSelect.value = fmt;
      hoverExpanded = false;
      close();
      applyTheme();
      applyToolbarState();
      if (toolbarMode === 'auto-hide' && !isPointerInside && !isFocusInside) scheduleAutoHide();
      showToast('✓ 设置已保存', 'success');
    });
  };

  // ================================================================
  //  UI: 预览对话框
  // ================================================================
  const showPreviewModal = (content, ext, mime, onCopy, onDownload) => {
    if (activeModalClose) activeModalClose();
    if (cleanupOutlineKeydown) { cleanupOutlineKeydown(); cleanupOutlineKeydown = null; }
    setOutlineButtonActive(false);
    document.querySelector('.gcc-overlay')?.remove();
    const previewText = content.substring(0, 20000) + (content.length > 20000 ? '\n\n... (仅显示前 20000 字符)' : '');
    const closeBtn = el('button', { type: 'button', className: 'gcc-modal-close', title: '关闭预览', 'aria-label': '关闭预览' }, createIcon('close'));
    const dlPvBtn  = el('button', { type: 'button', className: 'gcc-btn gcc-btn-secondary', id: 'gcc-pv-dl' }, createIcon('save'), ` 下载 .${ext}`);
    const cpPvBtn  = el('button', { type: 'button', className: 'gcc-btn gcc-btn-primary', id: 'gcc-pv-copy' }, createIcon('copy'), ' 复制全部');

    const overlay = el('div', { className: 'gcc-overlay', dataset: { theme: resolveTheme() } },
      el('div', { className: 'gcc-modal', style: { maxWidth: '720px' } },
        el('div', { className: 'gcc-modal-header' },
          el('span', null, '👁 预览导出内容'),
          closeBtn,
        ),
        el('div', { className: 'gcc-modal-body' },
          el('div', { className: 'gcc-preview' }, previewText),
        ),
        el('div', { className: 'gcc-modal-footer' }, dlPvBtn, cpPvBtn),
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
      if (ok) { showToast('✓ 已复制到剪贴板', 'success'); close(); if (onCopy) onCopy(); }
      else showToast('复制失败', 'error');
    });
    dlPvBtn.addEventListener('click', () => {
      downloadFile(buildFilename(ext), content, mime);
      showToast(`✓ 已下载 .${ext} 文件`, 'success');
      close();
      if (onDownload) onDownload();
    });
  };

  // ================================================================
  //  UI: 对话大纲与选择性导出对话框
  // ================================================================
  const makeSnippet = (text, maxLen = 140) => {
    const clean = (text || '').replace(/\s+/g, ' ').trim();
    if (!clean) return '';
    return clean.length > maxLen ? clean.slice(0, maxLen) + '...' : clean;
  };

  const showOutlineModal = (turns) => {
    if (activeModalClose) activeModalClose();
    if (cleanupOutlineKeydown) { cleanupOutlineKeydown(); cleanupOutlineKeydown = null; }
    document.querySelector('.gcc-overlay')?.remove();

    const selected = new Set(turns.map((_, i) => i));
    const total = turns.length;
    const rowItems = [];

    const closeBtn = el('button', { type: 'button', className: 'gcc-modal-close', 'aria-label': 'Close modal' }, createIcon('close'));
    const searchInput = el('input', {
      type: 'text',
      className: 'gcc-input gcc-outline-search',
      id: 'gcc-outline-search',
      placeholder: 'Search turns...',
      'aria-label': 'Search turns',
    });
    const countEl = el('span', { className: 'gcc-outline-count', id: 'gcc-outline-count' });
    const selectAllBtn = el('button', { type: 'button', className: 'gcc-outline-link is-primary', id: 'gcc-outline-select-all' }, 'Select All');
    const clearBtn = el('button', { type: 'button', className: 'gcc-outline-link', id: 'gcc-outline-clear' }, 'Clear');
    const invertBtn = el('button', { type: 'button', className: 'gcc-outline-link', id: 'gcc-outline-invert' }, 'Invert');

    const emptyEl = el('div', { className: 'gcc-outline-empty', style: { display: 'none' } }, 'No matching turns found.');
    const listEl = el('div', { className: 'gcc-outline-list', id: 'gcc-outline-list' });

    turns.forEach((turn, idx) => {
      const cb = el('input', {
        type: 'checkbox',
        className: 'gcc-outline-checkbox',
        checked: true,
        dataset: { index: String(idx) },
      });
      const qSnippet = makeSnippet(turn.user) || '(No user prompt)';
      const aSnippet = makeSnippet(turn.model) || '(No response)';
      const searchText = `#${idx + 1} ${idx + 1} ${turn.user || ''} ${turn.model || ''}`.toLowerCase();

      const jumpBtn = el('button', {
        type: 'button',
        className: 'gcc-outline-jump',
        title: 'Jump to turn',
        dataset: { index: String(idx) },
      }, el('span', null, 'Jump'), createIcon('arrowUpRight'));

      const row = el('div', { className: 'gcc-outline-row is-selected', dataset: { index: String(idx) } },
        el('label', { className: 'gcc-outline-row-main' },
          cb,
          el('div', { className: 'gcc-outline-content' },
            el('div', { className: 'gcc-outline-q' },
              el('span', { className: 'gcc-outline-num' }, `#${idx + 1}`),
              `Q: ${qSnippet}`,
            ),
            el('div', { className: 'gcc-outline-a' }, `A: ${aSnippet}`),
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
      className: 'gcc-btn gcc-btn-secondary',
      id: 'gcc-outline-preview',
    }, createIcon('eye'), el('span', null, 'Preview'));
    const saveSelectedBtn = el('button', {
      type: 'button',
      className: 'gcc-btn gcc-btn-secondary',
      id: 'gcc-outline-save',
    }, `Save Selected (.${activeExt})`);
    const copySelectedBtn = el('button', {
      type: 'button',
      className: 'gcc-btn gcc-btn-primary',
      id: 'gcc-outline-copy',
    }, `Copy Selected (${total})`);

    const overlay = el('div', { className: 'gcc-overlay gcc-outline-overlay', dataset: { theme: resolveTheme() } },
      el('div', {
        className: 'gcc-modal gcc-outline-modal',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-labelledby': 'gcc-outline-title',
      },
        el('div', { className: 'gcc-modal-header' },
          el('span', { id: 'gcc-outline-title' }, 'Select turns to export'),
          closeBtn,
        ),
        el('div', { className: 'gcc-outline-controls' },
          el('div', { className: 'gcc-outline-search-wrap' },
            el('span', { className: 'gcc-outline-search-icon' }, createIcon('search')),
            searchInput,
          ),
          el('div', { className: 'gcc-outline-bulk' },
            countEl,
            el('div', { className: 'gcc-outline-bulk-actions' }, selectAllBtn, clearBtn, invertBtn),
          ),
        ),
        listEl,
        el('div', { className: 'gcc-modal-footer gcc-outline-footer' },
          previewSelectedBtn,
          el('div', { className: 'gcc-outline-footer-right' }, saveSelectedBtn, copySelectedBtn),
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
        const { content, ext, mime } = await exportConversation({ turns, selectedIndices: indices });
        showPreviewModal(content, ext, mime, null, null);
      } catch (err) {
        showToast(err.message || '预览失败', 'error');
      }
    });

    copySelectedBtn.addEventListener('click', async () => {
      const indices = getOrderedIndices();
      if (!indices.length) return;
      try {
        const { content, ext, mime, turnCount } = await exportConversation({ turns, selectedIndices: indices });
        if (getSetting('showPreview')) {
          showPreviewModal(content, ext, mime, null, null);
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
        const { content, ext, mime, turnCount } = await exportConversation({ turns, selectedIndices: indices });
        if (getSetting('showPreview')) {
          showPreviewModal(content, ext, mime, null, null);
          return;
        }
        const filename = buildFilename(ext);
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

  // ================================================================
  //  核心: 导出流程与统一任务控制器
  // ================================================================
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
      // 1. 自动滚动
      if (getSetting('autoScroll')) {
        const sc = findScrollContainer();
        if (sc) { log('Scroll container:', sc.tagName, sc.className); await autoScroll(sc, signal); }
      }
      if (signal?.aborted) throw createAbortError();
      // 2. 提取
      allTurns = extractAllTurns(exportFormat);
      log(`Extracted ${allTurns.length} turns`);
    }
    if (allTurns.length === 0) throw new Error('未找到对话内容，请确保在 Gemini 对话页面中');

    let data = allTurns;
    if (opts.selectedIndices !== undefined && opts.selectedIndices !== null) {
      const indexSet = new Set(opts.selectedIndices);
      data = allTurns.filter((_, idx) => indexSet.has(idx));
      if (data.length === 0) throw new Error('请至少选择一组对话');
    }

    // 3. 生成
    const result = generateContent(data, exportFormat);
    if (!result.content || result.content.length < 10) throw new Error('提取的内容为空');
    return { ...result, turnCount: data.length, totalTurnCount: allTurns.length };
  };

  // ================================================================
  //  事件处理
  // ================================================================
  const handleCopy = () => runExportJob(
    { btn: copyBtn, icon: 'copy', label: 'Copy', fallbackError: '导出失败' },
    async (signal) => {
      const { content, ext, mime, turnCount } = await exportConversation(signal);
      if (signal.aborted) throw createAbortError();

      if (getSetting('showPreview')) {
        showPreviewModal(content, ext, mime, null, null);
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
      const { content, ext, mime, turnCount } = await exportConversation(signal);
      if (signal.aborted) throw createAbortError();

      if (getSetting('showPreview')) {
        showPreviewModal(content, ext, mime, null, null);
        return;
      }

      const filename = buildFilename(ext);
      downloadFile(filename, content, mime);
      showToast(`✓ 已下载: ${filename} (${turnCount} 组对话)`, 'success', 3500);
    }
  );

  const handleOutline = async () => {
    if (isDisabledRoute()) return;
    const existing = document.querySelector('.gcc-outline-overlay');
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
          if (sc) { log('Scroll container:', sc.tagName, sc.className); await autoScroll(sc, signal); }
        }
        if (signal.aborted) throw createAbortError();
        const turns = extractAllTurns('all');
        log(`Outline extracted ${turns.length} turns`);
        if (turns.length === 0) {
          showToast('未找到对话内容，请确保在 Gemini 对话页面中', 'error');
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
      const { content, ext, mime } = await exportConversation(signal);
      if (signal.aborted) throw createAbortError();
      showPreviewModal(content, ext, mime, null, null);
    }
  );

  // ================================================================
  //  键盘快捷键
  // ================================================================
  const onKeyDown = (e) => {
    if (isDisabledRoute()) return;
    if (e.key === 'Escape') {
      if (activeModalClose || document.querySelector('.gcc-overlay')) return;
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
      e.preventDefault(); handleCopy();
    }
    // Ctrl+Shift+S → 下载
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'S' || e.key === 's')) {
      const a = document.activeElement;
      if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable)) return;
      e.preventDefault(); handleDownload();
    }
  };

  // ================================================================
  //  路由同步与初始化
  // ================================================================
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
    if (initialized) {
      injectStyles();
      if ((!btnBar || !btnBar.isConnected) && document.body) {
        btnBar = null; barPanel = null; handleBtn = null; toggleBtn = null;
        copyBtn = null; dlBtn = null; outlineBtn = null; ssBtn = null; pvBtn = null; formatSelect = null;
        createButtonBar();
      }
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
          if (typeof orig !== 'function' || orig.__gccHistoryWrapped) continue;
          const wrapped = function (...args) {
            const res = orig.apply(this, args);
            try { onRouteChange(); } catch { /* ignore */ }
            return res;
          };
          wrapped.__gccHistoryWrapped = true;
          hist[method] = wrapped;
        } catch { /* read-only history method */ }
      }
    } catch { /* read-only history in restricted host environments */ }
  };

  const init = () => {
    if (initialized) return;
    initialized = true;
    log('Initializing v3.5.0...');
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

  // 启动
  if (document.readyState === 'complete' || document.readyState === 'interactive') setTimeout(init, 500);
  else window.addEventListener('load', () => setTimeout(init, 500));

})();
