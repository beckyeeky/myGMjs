// ==UserScript==
// @name         Grok Chat Copier - 一键复制对话
// @name:zh-CN   Grok 对话一键复制助手
// @namespace    https://github.com/beckyeeky/AI-Chat-Export
// @version      1.0.0
// @author       AI-Chat-Export
// @description  Export Grok conversations as Markdown/HTML/JSON/TXT/PNG. Auto-scroll, LaTeX, code blocks, tables, settings, preview.
// @description:zh-CN 一键导出 Grok 对话为 Markdown/HTML/JSON/TXT/截图，支持设置/预览/自动滚动
// @license      MIT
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
    showPreview:     false,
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
        if (n.getAttribute && n.getAttribute('data-testid') === 'code-block') return true;
        const c = typeof n.className === 'string' ? n.className : '';
        return c.includes('code-block') || c.includes('md-code-block');
      },
      replacement: (_c, node) => {
        const codeEl = node.querySelector('code') || node;
        const lang =
          (codeEl.className || '').match(/language-([\w+-]+)/)?.[1] ||
          node.getAttribute('data-language') ||
          extractCodeLangLabel(node) ||
          '';
        const text = (codeEl.textContent || '').replace(/\r\n/g, '\n').replace(/\s+$/, '');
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
    const selectors = [
      '.text-xs', '[class*="language"]', '[data-language]',
      '.code-block-decoration span', '[class*="code-info"]'
    ];
    for (const sel of selectors) {
      try {
        const el = node.querySelector(sel);
        const t = (el?.textContent || '').trim();
        if (t && t.length <= 24 && /^[A-Za-z][\w+#.\- ]*$/.test(t) && !/copy|wrap|download|复制/i.test(t)) {
          return t.replace(/\s+/g, '');
        }
      } catch { /* ignore invalid selectors */ }
    }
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
    '[class*="sidebar"]', '[data-sidebar]', '.sr-only', '[aria-hidden="true"]'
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
      '.message-bubble',
      '.message-row',
      '[data-message-id]',
      '[data-testid*="message"]'
    ];

    let roots = [];
    for (const sel of primarySelectors) {
      try {
        const found = Array.from(container.querySelectorAll(sel));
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
        const found = Array.from(container.querySelectorAll(sel));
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

  /** 提取单条消息的内容节点 */
  const getContentNode = (root) => {
    if (!root) return null;
    const selectors = [
      '.response-content-markdown',
      '.message-content',
      '.message-bubble',
      '.markdown',
      '.prose',
      '.whitespace-pre-wrap',
      '[data-message-content]'
    ];
    for (const sel of selectors) {
      const el = root.matches?.(sel) ? root : root.querySelector?.(sel);
      if (el && (el.textContent || '').trim().length > 0) return el;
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
    const content = getContentNode(root);
    const clone = prepareContentNode(content);
    if (!clone) return '';
    return clone;
  };

  const extractAssistantText = (root, td) => {
    const clone = extractAssistantHTML(root);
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

  const extractAllTurns = () => {
    const turns = findTurns();
    return turns.map(t => ({
      user: extractUserText(t.userEl),
      model: extractAssistantText(t.modelEl, turndownService),
      modelHTML: t.modelEl ? extractAssistantHTML(t.modelEl) : null,
    })).filter(t => t.user || t.model);
  };

  // ===============================================================
  //  格式生成器
  // ===============================================================
  const getTitle = () => {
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
      const firstUser = extractAllTurns().find(t => t.user)?.user || '';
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

  const buildFilename = (ext) => {
    const fmt = getSetting('filenameFormat');
    const title = getTitle();
    const now = new Date();
    const date = now.toISOString().substring(0, 10);
    const ts = now.toISOString().replace(/[:.]/g, '-').substring(0, 19);
    const name = fmt.replace(/\{title\}/g, title).replace(/\{date\}/g, date).replace(/\{timestamp\}/g, ts);
    return sanitizeFilename(name) + '.' + ext;
  };

  const genMarkdown = (data) => {
    const S = getAllSettings();
    const lines = [];
    const title = getTitle();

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
      if (t.model) { lines.push(S.aLabel); lines.push(''); lines.push(t.model); lines.push(''); }
      lines.push('---');
      lines.push('');
    });

    return cleanupMD(lines.join('\n'));
  };

  const genHTML = (data) => {
    const title = getTitle();
    const S = getAllSettings();
    const escapeHTML = (s) => (s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

    let body = '';
    data.forEach(t => {
      if (t.user) {
        body += `<div class="msg user"><div class="role">🧑 User</div><div class="content">${escapeHTML(t.user).replace(/\n/g, '<br>')}</div></div>\n`;
      }
      if (t.model) {
        let html = '';
        if (t.modelHTML && typeof t.modelHTML !== 'string') {
          html = t.modelHTML.innerHTML;
        } else {
          html = escapeHTML(t.model).replace(/\n/g, '<br>');
        }
        body += `<div class="msg assistant"><div class="role">🤖 Grok</div><div class="content markdown-body">${html}</div></div>\n`;
      }
    });

    return `<!DOCTYPE html>
<html lang="zh">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHTML(title)}</title>
<style>
  :root { --bg:#0a0a0a; --fg:#e8e8e8; --user-bg:#1a1a2e; --ai-bg:#141414; --border:#2a2a2a; --accent:#f97316; }
  @media (prefers-color-scheme: light) {
    :root { --bg:#fff; --fg:#1a1a1a; --user-bg:#fff7ed; --ai-bg:#f8f9fa; --border:#e5e5e5; --accent:#ea580c; }
  }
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
  .markdown-body blockquote { border-left:3px solid var(--accent); margin:12px 0; padding:8px 16px; opacity:0.9; }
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

  const genJSON = (data) => {
    const messages = [];
    let idx = 0;
    for (const t of data) {
      if (t.user)  messages.push({ index: ++idx, role: 'user', content: t.user });
      if (t.model) messages.push({ index: ++idx, role: 'assistant', content: t.model });
    }
    return JSON.stringify({
      title: getTitle(),
      url: getUrl(),
      platform: 'Grok',
      exportedAt: new Date().toISOString(),
      messageCount: messages.length,
      messages,
    }, null, 2);
  };

  const genText = (data) => {
    const S = getAllSettings();
    const lines = [];
    lines.push(getTitle());
    if (S.includeMeta) {
      lines.push(`导出时间: ${getLocalTime()}`);
      lines.push(`来源: ${getUrl()}`);
      lines.push('平台: Grok');
    }
    lines.push('='.repeat(50));
    lines.push('');
    data.forEach(t => {
      if (t.user) { lines.push('User:'); lines.push(t.user); lines.push(''); }
      if (t.model) { lines.push('Grok:'); lines.push(t.model); lines.push(''); }
      lines.push('-'.repeat(50));
      lines.push('');
    });
    return lines.join('\n').trim();
  };

  const generateContent = (data) => {
    const fmt = getSetting('exportFormat');
    switch (fmt) {
      case 'html': return { content: genHTML(data),  ext: 'html', mime: 'text/html' };
      case 'json': return { content: genJSON(data),  ext: 'json', mime: 'application/json' };
      case 'txt':  return { content: genText(data),  ext: 'txt',  mime: 'text/plain' };
      default:     return { content: genMarkdown(data), ext: 'md', mime: 'text/markdown' };
    }
  };

  // ===============================================================
  //  截图 (PNG)
  // ===============================================================
  const takeScreenshot = async () => {
    if (typeof html2canvas === 'undefined') {
      showToast('html2canvas 未加载，无法截图', 'error');
      return;
    }
    showProgress('📷 正在截图...');
    try {
      let target = document.querySelector('main') || document.body;
      const scrollEl = findScrollContainer();
      const origOverflow = scrollEl ? scrollEl.style.overflow : '';
      const origMaxH = scrollEl ? scrollEl.style.maxHeight : '';
      if (scrollEl) {
        scrollEl.style.overflow = 'visible';
        scrollEl.style.maxHeight = 'none';
      }
      await sleep(300);

      const canvas = await html2canvas(target, {
        scale: window.devicePixelRatio || 1,
        useCORS: true,
        backgroundColor: getComputedStyle(document.body).backgroundColor || '#0a0a0a',
        scrollX: 0, scrollY: 0,
      });

      if (scrollEl) {
        scrollEl.style.overflow = origOverflow;
        scrollEl.style.maxHeight = origMaxH;
      }

      const dataUrl = canvas.toDataURL('image/png');
      const filename = buildFilename('png');
      const a = document.createElement('a');
      a.href = dataUrl; a.download = filename;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);

      hideProgress();
      showToast(`✓ 截图已保存: ${filename}`, 'success', 3000);
    } catch (e) {
      hideProgress();
      warn('Screenshot failed:', e);
      showToast('截图失败: ' + (e.message || ''), 'error');
    }
  };

  // ===============================================================
  //  自动滚动（向上加载完整历史）
  // ===============================================================
  const autoScroll = async (container) => {
    if (!container) return false;
    let prevH = 0, stable = 0, round = 0;
    const isWindowScroller =
      container === document.scrollingElement ||
      container === document.documentElement ||
      container === document.body;

    showProgress('⏳ 正在加载对话历史...');
    while (round < MAX_SCROLL) {
      if (isWindowScroller) {
        window.scrollTo(0, 0);
      } else {
        container.scrollTop = 0;
      }
      await sleep(SCROLL_INTERVAL);
      await sleep(SCROLL_SETTLE);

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
    hideProgress();
    return round < MAX_SCROLL;
  };

  // ===============================================================
  //  工具函数
  // ===============================================================
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));

  const copyToClipboard = async (text) => {
    if (typeof GM_setClipboard !== 'undefined') {
      try { GM_setClipboard(text, 'text'); return true; } catch {}
    }
    try { await navigator.clipboard.writeText(text); return true; } catch {}
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;opacity:0;';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch { return false; }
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
  //  UI: 样式（与 Gemini 脚本布局一致，Grok 橙色强调）
  // ===============================================================
  const injectStyles = () => {
    if (document.getElementById('gxc-styles')) return;
    const css = `
      .gxc-toast {
        position: fixed; top: 72px; left: 50%; transform: translateX(-50%);
        z-index: 2147483647; padding: 10px 24px; border-radius: 24px;
        font: 500 14px/1.4 Inter, system-ui, -apple-system, sans-serif;
        color: #fff; box-shadow: 0 4px 24px rgba(0,0,0,0.25);
        animation: gxcSlideDown 0.35s cubic-bezier(0.16,1,0.3,1);
        pointer-events: none; white-space: nowrap;
      }
      .gxc-toast.success { background: #16a34a; }
      .gxc-toast.error { background: #dc2626; }
      .gxc-toast.info { background: #ea580c; }

      .gxc-bar {
        position: fixed; top: 10px; left: 50%; transform: translateX(-50%);
        z-index: 2147483646; display: flex; align-items: center; gap: 6px;
      }
      .gxc-btn {
        display: inline-flex; align-items: center; gap: 6px;
        padding: 8px 16px; border: none; border-radius: 24px;
        font: 500 13px/1 Inter, system-ui, -apple-system, sans-serif;
        cursor: pointer; transition: all 0.18s ease;
        box-shadow: 0 2px 8px rgba(0,0,0,0.18), 0 1px 2px rgba(0,0,0,0.1);
        white-space: nowrap; outline: none;
      }
      .gxc-btn:active { transform: scale(0.97); }
      .gxc-btn-primary { background: #ea580c; color: #fff; }
      .gxc-btn-primary:hover { background: #c2410c; box-shadow: 0 4px 14px rgba(234,88,12,0.4); }
      .gxc-btn-primary:disabled { background: #fdba74; cursor: not-allowed; box-shadow: none; }
      .gxc-btn-secondary { background: #1a1a1a; color: #fb923c; border: 1px solid #333; }
      .gxc-btn-secondary:hover { background: #262626; border-color: #ea580c; }
      .gxc-btn-secondary:disabled { opacity: 0.5; cursor: not-allowed; }
      .gxc-btn-icon { background: #1a1a1a; color: #a3a3a3; border: 1px solid #333; padding: 8px 10px; }
      .gxc-btn-icon:hover { background: #262626; color: #fb923c; }

      .gxc-select {
        padding: 7px 10px; border: 1px solid #333; border-radius: 24px;
        font: 500 13px/1 Inter, system-ui, -apple-system, sans-serif;
        background: #1a1a1a; color: #fb923c; cursor: pointer; outline: none;
        box-shadow: 0 2px 8px rgba(0,0,0,0.15);
      }
      .gxc-select:focus { border-color: #ea580c; }

      .gxc-spinner {
        display: inline-block; width: 15px; height: 15px;
        border: 2px solid rgba(255,255,255,0.35); border-top-color: #fff;
        border-radius: 50%; animation: gxcSpin 0.7s linear infinite;
      }
      .gxc-spinner.dark { border-color: rgba(234,88,12,0.25); border-top-color: #ea580c; }

      .gxc-progress {
        position: fixed; top: 50px; left: 50%; transform: translateX(-50%);
        z-index: 2147483646; font: 12px/1 Inter, system-ui, sans-serif;
        color: #a3a3a3; background: rgba(20,20,20,0.94); padding: 5px 16px;
        border-radius: 12px; box-shadow: 0 1px 4px rgba(0,0,0,0.2);
        pointer-events: none; animation: gxcPulse 1.5s ease-in-out infinite;
      }

      .gxc-overlay {
        position: fixed; inset: 0; background: rgba(0,0,0,0.55);
        z-index: 2147483646; display: flex; align-items: center; justify-content: center;
        animation: gxcFadeIn 0.2s ease;
      }
      .gxc-modal {
        background: #141414; border-radius: 16px; box-shadow: 0 8px 32px rgba(0,0,0,0.45);
        max-width: 560px; width: 90vw; max-height: 85vh; overflow: hidden;
        display: flex; flex-direction: column; animation: gxcModalIn 0.25s cubic-bezier(0.16,1,0.3,1);
        border: 1px solid #2a2a2a; color: #e8e8e8;
      }
      .gxc-modal-header {
        padding: 20px 24px 16px; font: 600 18px/1.3 Inter, system-ui, sans-serif;
        border-bottom: 1px solid #2a2a2a; display: flex; justify-content: space-between; align-items: center;
      }
      .gxc-modal-body { flex: 1; overflow-y: auto; padding: 20px 24px; }
      .gxc-modal-footer { padding: 16px 24px; border-top: 1px solid #2a2a2a; display: flex; justify-content: flex-end; gap: 10px; }
      .gxc-modal-close {
        width: 32px; height: 32px; border: none; background: transparent; cursor: pointer;
        border-radius: 50%; display: flex; align-items: center; justify-content: center; color: #a3a3a3;
      }
      .gxc-modal-close:hover { background: #262626; }

      .gxc-setting-row { margin-bottom: 18px; }
      .gxc-setting-label { font: 500 14px/1.3 Inter, system-ui, sans-serif; color: #f5f5f5; margin-bottom: 4px; }
      .gxc-setting-desc { font: 400 12px/1.4 Inter, system-ui, sans-serif; color: #a3a3a3; margin-bottom: 6px; }
      .gxc-input {
        width: 100%; padding: 8px 12px; border: 1px solid #333; border-radius: 8px;
        font: 400 14px/1.4 Inter, system-ui, sans-serif; outline: none; box-sizing: border-box;
        background: #1a1a1a; color: #e8e8e8;
      }
      .gxc-input:focus { border-color: #ea580c; box-shadow: 0 0 0 2px rgba(234,88,12,0.2); }

      .gxc-radio-group { display: flex; gap: 16px; flex-wrap: wrap; }
      .gxc-radio { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; font: 400 14px/1 Inter, system-ui, sans-serif; color: #e5e5e5; }
      .gxc-radio input { cursor: pointer; accent-color: #ea580c; }

      .gxc-toggle { position: relative; display: inline-block; width: 40px; height: 22px; }
      .gxc-toggle input { opacity: 0; width: 0; height: 0; }
      .gxc-toggle-slider {
        position: absolute; cursor: pointer; inset: 0; background: #404040;
        border-radius: 22px; transition: 0.2s;
      }
      .gxc-toggle-slider::before {
        content: ''; position: absolute; height: 16px; width: 16px; left: 3px; bottom: 3px;
        background: #fff; border-radius: 50%; transition: 0.2s;
      }
      .gxc-toggle input:checked + .gxc-toggle-slider { background: #ea580c; }
      .gxc-toggle input:checked + .gxc-toggle-slider::before { transform: translateX(18px); }
      .gxc-toggle-row { display: flex; justify-content: space-between; align-items: center; }

      .gxc-preview {
        background: #0a0a0a; border: 1px solid #2a2a2a; border-radius: 8px;
        padding: 16px; font: 400 13px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace;
        white-space: pre-wrap; word-wrap: break-word; max-height: 50vh; overflow-y: auto; color: #e5e5e5;
      }

      .gxc-vars { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
      .gxc-var {
        display: inline-block; padding: 2px 8px; background: rgba(234,88,12,0.15); color: #fb923c;
        border-radius: 4px; font: 400 12px/1.4 monospace; cursor: pointer; user-select: all;
      }
      .gxc-var:hover { background: rgba(234,88,12,0.28); }

      @keyframes gxcSpin { to { transform: rotate(360deg); } }
      @keyframes gxcSlideDown { from { opacity:0; transform: translateX(-50%) translateY(-10px); } to { opacity:1; transform: translateX(-50%) translateY(0); } }
      @keyframes gxcPulse { 0%,100% { opacity:1; } 50% { opacity:0.5; } }
      @keyframes gxcFadeIn { from { opacity: 0; } to { opacity: 1; } }
      @keyframes gxcModalIn { from { opacity: 0; transform: scale(0.95) translateY(-10px); } to { opacity: 1; transform: scale(1) translateY(0); } }

      @media (prefers-color-scheme: light) {
        .gxc-btn-secondary, .gxc-btn-icon, .gxc-select { background: #fff; color: #ea580c; border-color: #e5e5e5; }
        .gxc-btn-secondary:hover, .gxc-btn-icon:hover { background: #fff7ed; }
        .gxc-progress { color: #666; background: rgba(255,255,255,0.95); }
        .gxc-modal { background: #fff; color: #1a1a1a; border-color: #e5e5e5; }
        .gxc-modal-header { border-bottom-color: #e5e5e5; }
        .gxc-modal-footer { border-top-color: #e5e5e5; }
        .gxc-modal-close { color: #666; }
        .gxc-modal-close:hover { background: #f5f5f5; }
        .gxc-setting-label { color: #1a1a1a; }
        .gxc-setting-desc { color: #666; }
        .gxc-input { background: #fff; border-color: #d4d4d4; color: #1a1a1a; }
        .gxc-toggle-slider { background: #d4d4d4; }
        .gxc-preview { background: #fafafa; border-color: #e5e5e5; color: #1a1a1a; }
        .gxc-radio { color: #1a1a1a; }
        .gxc-var { background: #ffedd5; color: #c2410c; }
      }
    `;
    const style = document.createElement('style');
    style.id = 'gxc-styles';
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
    setInterval(() => {
      if (!style.isConnected) (document.head || document.documentElement).appendChild(style);
    }, 3000);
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
    t.textContent = msg;
    document.body.appendChild(t);
    toastTimer = setTimeout(() => {
      t.style.transition = 'opacity 0.3s';
      t.style.opacity = '0';
      setTimeout(() => t.remove(), 300);
    }, duration);
  };

  let progressEl = null;
  const showProgress = (text) => {
    if (!progressEl) {
      progressEl = document.createElement('div');
      progressEl.className = 'gxc-progress';
      document.body.appendChild(progressEl);
    }
    progressEl.textContent = text;
    progressEl.style.display = 'block';
  };
  const hideProgress = () => { if (progressEl) progressEl.style.display = 'none'; };

  // ===============================================================
  //  UI: 图标 SVG
  // ===============================================================
  const ICONS = {
    copy:  `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`,
    save:  `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`,
    camera:`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>`,
    gear:  `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`,
    eye:   `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`,
    close: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`,
  };

  // ===============================================================
  //  UI: 按钮栏
  // ===============================================================
  let btnBar = null, copyBtn = null, dlBtn = null, formatSelect = null;

  const createButtonBar = () => {
    if (btnBar && btnBar.isConnected) return;
    btnBar = document.createElement('div');
    btnBar.className = 'gxc-bar';

    formatSelect = document.createElement('select');
    formatSelect.className = 'gxc-select';
    formatSelect.title = '选择导出格式';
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
      log('Format changed to:', formatSelect.value);
    });

    copyBtn = document.createElement('button');
    copyBtn.className = 'gxc-btn gxc-btn-primary';
    copyBtn.innerHTML = ICONS.copy + '<span>Copy</span>';
    copyBtn.title = '一键复制对话 (Ctrl+Shift+C)';
    copyBtn.addEventListener('click', handleCopy);

    dlBtn = document.createElement('button');
    dlBtn.className = 'gxc-btn gxc-btn-secondary';
    dlBtn.innerHTML = ICONS.save + '<span>Save</span>';
    dlBtn.title = '下载对话文件';
    dlBtn.addEventListener('click', handleDownload);

    const ssBtn = document.createElement('button');
    ssBtn.className = 'gxc-btn gxc-btn-icon';
    ssBtn.innerHTML = ICONS.camera;
    ssBtn.title = '截图保存为 PNG';
    ssBtn.addEventListener('click', takeScreenshot);

    const pvBtn = document.createElement('button');
    pvBtn.className = 'gxc-btn gxc-btn-icon';
    pvBtn.innerHTML = ICONS.eye;
    pvBtn.title = '预览导出内容';
    pvBtn.addEventListener('click', handlePreview);

    const setBtn = document.createElement('button');
    setBtn.className = 'gxc-btn gxc-btn-icon';
    setBtn.innerHTML = ICONS.gear;
    setBtn.title = '设置';
    setBtn.addEventListener('click', openSettings);

    btnBar.appendChild(formatSelect);
    btnBar.appendChild(copyBtn);
    btnBar.appendChild(dlBtn);
    btnBar.appendChild(ssBtn);
    btnBar.appendChild(pvBtn);
    btnBar.appendChild(setBtn);
    document.body.appendChild(btnBar);
  };

  const setBtnLoading = (btn, loading, originalHTML) => {
    if (!btn) return;
    if (loading) {
      btn.disabled = true;
      const dark = btn.classList.contains('gxc-btn-secondary') || btn.classList.contains('gxc-btn-icon');
      btn.innerHTML = `<span class="gxc-spinner${dark ? ' dark' : ''}"></span>`;
    } else {
      btn.disabled = false;
      btn.innerHTML = originalHTML;
    }
  };

  // ===============================================================
  //  UI: 设置对话框
  // ===============================================================
  const openSettings = () => {
    const S = getAllSettings();
    const overlay = document.createElement('div');
    overlay.className = 'gxc-overlay';

    overlay.innerHTML = `
      <div class="gxc-modal">
        <div class="gxc-modal-header">
          <span>⚙️ 导出设置 · Grok</span>
          <button class="gxc-modal-close">${ICONS.close}</button>
        </div>
        <div class="gxc-modal-body">
          <div class="gxc-setting-row">
            <div class="gxc-setting-label">导出格式</div>
            <div class="gxc-radio-group" id="gxc-fmt-group">
              <label class="gxc-radio"><input type="radio" name="gxc-fmt" value="md" ${S.exportFormat === 'md' ? 'checked' : ''}> Markdown</label>
              <label class="gxc-radio"><input type="radio" name="gxc-fmt" value="html" ${S.exportFormat === 'html' ? 'checked' : ''}> HTML</label>
              <label class="gxc-radio"><input type="radio" name="gxc-fmt" value="json" ${S.exportFormat === 'json' ? 'checked' : ''}> JSON</label>
              <label class="gxc-radio"><input type="radio" name="gxc-fmt" value="txt" ${S.exportFormat === 'txt' ? 'checked' : ''}> Text</label>
            </div>
          </div>

          <div class="gxc-setting-row">
            <div class="gxc-setting-label">文件名格式</div>
            <div class="gxc-setting-desc">可用变量: {title} {date} {timestamp}</div>
            <input class="gxc-input" id="gxc-filename" value="${S.filenameFormat.replace(/"/g, '&quot;')}">
            <div class="gxc-vars">
              <span class="gxc-var" data-insert="title">{title}</span>
              <span class="gxc-var" data-insert="date">{date}</span>
              <span class="gxc-var" data-insert="timestamp">{timestamp}</span>
            </div>
          </div>

          <div class="gxc-setting-row">
            <div class="gxc-setting-label">Q 标签 (用户消息标题)</div>
            <input class="gxc-input" id="gxc-qlabel" value="${S.qLabel.replace(/"/g, '&quot;')}">
          </div>

          <div class="gxc-setting-row">
            <div class="gxc-setting-label">A 标签 (AI 回复标题)</div>
            <input class="gxc-input" id="gxc-alabel" value="${S.aLabel.replace(/"/g, '&quot;')}">
          </div>

          <div class="gxc-setting-row gxc-toggle-row">
            <div>
              <div class="gxc-setting-label">YAML Front Matter</div>
              <div class="gxc-setting-desc">在 Markdown 文件头部添加元数据</div>
            </div>
            <label class="gxc-toggle"><input type="checkbox" id="gxc-yaml" ${S.yamlFrontMatter ? 'checked' : ''}><span class="gxc-toggle-slider"></span></label>
          </div>

          <div class="gxc-setting-row gxc-toggle-row">
            <div>
              <div class="gxc-setting-label">清理引用标记</div>
              <div class="gxc-setting-desc">移除引用脚注等残留符号</div>
            </div>
            <label class="gxc-toggle"><input type="checkbox" id="gxc-cite" ${S.stripCitations ? 'checked' : ''}><span class="gxc-toggle-slider"></span></label>
          </div>

          <div class="gxc-setting-row gxc-toggle-row">
            <div>
              <div class="gxc-setting-label">自动滚动加载</div>
              <div class="gxc-setting-desc">导出前自动滚动加载完整对话历史</div>
            </div>
            <label class="gxc-toggle"><input type="checkbox" id="gxc-scroll" ${S.autoScroll ? 'checked' : ''}><span class="gxc-toggle-slider"></span></label>
          </div>

          <div class="gxc-setting-row gxc-toggle-row">
            <div>
              <div class="gxc-setting-label">包含元数据</div>
              <div class="gxc-setting-desc">在导出内容中包含导出时间、来源 URL、消息数</div>
            </div>
            <label class="gxc-toggle"><input type="checkbox" id="gxc-meta" ${S.includeMeta ? 'checked' : ''}><span class="gxc-toggle-slider"></span></label>
          </div>

          <div class="gxc-setting-row gxc-toggle-row">
            <div>
              <div class="gxc-setting-label">导出前预览</div>
              <div class="gxc-setting-desc">点击复制/下载时先弹出预览确认</div>
            </div>
            <label class="gxc-toggle"><input type="checkbox" id="gxc-preview" ${S.showPreview ? 'checked' : ''}><span class="gxc-toggle-slider"></span></label>
          </div>
        </div>
        <div class="gxc-modal-footer">
          <button class="gxc-btn gxc-btn-secondary" id="gxc-reset">恢复默认</button>
          <button class="gxc-btn gxc-btn-primary" id="gxc-save">保存设置</button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    const close = () => overlay.remove();
    overlay.querySelector('.gxc-modal-close').addEventListener('click', close);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

    overlay.querySelectorAll('.gxc-var').forEach(v => {
      v.addEventListener('click', () => {
        const input = overlay.querySelector('#gxc-filename');
        input.value += '{' + v.dataset.insert + '}';
        input.focus();
      });
    });

    overlay.querySelector('#gxc-reset').addEventListener('click', () => {
      for (const k of Object.keys(DEFAULTS)) setSetting(k, DEFAULTS[k]);
      close();
      showToast('✓ 已恢复默认设置', 'success');
      if (formatSelect) formatSelect.value = DEFAULTS.exportFormat;
    });

    overlay.querySelector('#gxc-save').addEventListener('click', () => {
      const fmt = overlay.querySelector('input[name="gxc-fmt"]:checked')?.value || 'md';
      setSetting('exportFormat', fmt);
      setSetting('filenameFormat', overlay.querySelector('#gxc-filename').value || DEFAULTS.filenameFormat);
      setSetting('qLabel', overlay.querySelector('#gxc-qlabel').value || DEFAULTS.qLabel);
      setSetting('aLabel', overlay.querySelector('#gxc-alabel').value || DEFAULTS.aLabel);
      setSetting('yamlFrontMatter', overlay.querySelector('#gxc-yaml').checked);
      setSetting('stripCitations', overlay.querySelector('#gxc-cite').checked);
      setSetting('autoScroll', overlay.querySelector('#gxc-scroll').checked);
      setSetting('includeMeta', overlay.querySelector('#gxc-meta').checked);
      setSetting('showPreview', overlay.querySelector('#gxc-preview').checked);
      if (formatSelect) formatSelect.value = fmt;
      close();
      showToast('✓ 设置已保存', 'success');
    });
  };

  // ===============================================================
  //  UI: 预览对话框
  // ===============================================================
  const showPreviewModal = (content, ext) => {
    const overlay = document.createElement('div');
    overlay.className = 'gxc-overlay';
    overlay.innerHTML = `
      <div class="gxc-modal" style="max-width:720px;">
        <div class="gxc-modal-header">
          <span>👁 预览导出内容</span>
          <button class="gxc-modal-close">${ICONS.close}</button>
        </div>
        <div class="gxc-modal-body">
          <div class="gxc-preview">${content.substring(0, 20000).replace(/</g, '&lt;').replace(/>/g, '&gt;')}${content.length > 20000 ? '\n\n... (仅显示前 20000 字符)' : ''}</div>
        </div>
        <div class="gxc-modal-footer">
          <button class="gxc-btn gxc-btn-secondary" id="gxc-pv-dl">${ICONS.save} 下载 .${ext}</button>
          <button class="gxc-btn gxc-btn-primary" id="gxc-pv-copy">${ICONS.copy} 复制全部</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);

    const close = () => overlay.remove();
    overlay.querySelector('.gxc-modal-close').addEventListener('click', close);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

    overlay.querySelector('#gxc-pv-copy').addEventListener('click', async () => {
      const ok = await copyToClipboard(content);
      if (ok) { showToast('✓ 已复制到剪贴板', 'success'); close(); }
      else showToast('复制失败', 'error');
    });
    overlay.querySelector('#gxc-pv-dl').addEventListener('click', () => {
      downloadFile(buildFilename(ext), content);
      showToast(`✓ 已下载 .${ext} 文件`, 'success');
      close();
    });
  };

  // ===============================================================
  //  核心: 导出流程
  // ===============================================================
  const exportConversation = async () => {
    if (getSetting('autoScroll')) {
      const sc = findScrollContainer();
      if (sc) {
        log('Scroll container:', sc.tagName, sc.className?.slice?.(0, 80) || '');
        await autoScroll(sc);
        await sleep(200);
      }
    }

    const data = extractAllTurns();
    log(`Extracted ${data.length} turns`);
    if (data.length === 0) {
      throw new Error('未找到对话内容，请确保在 Grok 对话页面中，并尝试向下滚动一下再导出');
    }

    const result = generateContent(data);
    if (!result.content || result.content.length < 10) {
      throw new Error('提取的内容为空');
    }
    return { ...result, turnCount: data.length };
  };

  // ===============================================================
  //  事件处理
  // ===============================================================
  const handleCopy = async () => {
    const orig = ICONS.copy + '<span>Copy</span>';
    setBtnLoading(copyBtn, true, orig);
    try {
      const { content, ext, turnCount } = await exportConversation();
      if (getSetting('showPreview')) {
        setBtnLoading(copyBtn, false, orig);
        showPreviewModal(content, ext);
        return;
      }
      showProgress('📋 正在复制...');
      const ok = await copyToClipboard(content);
      hideProgress();
      if (ok) showToast(`✓ 已复制 ${turnCount} 组对话 (${(content.length / 1000).toFixed(1)}k 字符)`, 'success', 3000);
      else showToast('复制失败，请重试', 'error');
    } catch (err) {
      hideProgress();
      warn('Export failed:', err);
      showToast(err.message || '导出失败', 'error');
    } finally {
      setBtnLoading(copyBtn, false, orig);
    }
  };

  const handleDownload = async () => {
    const orig = ICONS.save + '<span>Save</span>';
    setBtnLoading(dlBtn, true, orig);
    try {
      const { content, ext, mime, turnCount } = await exportConversation();
      if (getSetting('showPreview')) {
        setBtnLoading(dlBtn, false, orig);
        showPreviewModal(content, ext);
        return;
      }
      const filename = buildFilename(ext);
      downloadFile(filename, content, mime);
      showToast(`✓ 已下载: ${filename} (${turnCount} 组对话)`, 'success', 3500);
    } catch (err) {
      warn('Download failed:', err);
      showToast(err.message || '下载失败', 'error');
    } finally {
      setBtnLoading(dlBtn, false, orig);
    }
  };

  const handlePreview = async () => {
    showToast('⏳ 正在生成预览...', 'info', 1500);
    try {
      const { content, ext } = await exportConversation();
      showPreviewModal(content, ext);
    } catch (err) {
      showToast(err.message || '预览失败', 'error');
    }
  };

  // ===============================================================
  //  键盘快捷键
  // ===============================================================
  const onKeyDown = (e) => {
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
  //  初始化
  // ===============================================================
  const init = () => {
    log('Initializing v1.0.0...');
    injectStyles();
    turndownService = initTurndown();
    if (!turndownService) warn('Fallback mode (no Turndown)');
    else log('Turndown ready ✓');
    if (typeof html2canvas !== 'undefined') log('html2canvas ready ✓');
    else warn('html2canvas not loaded — screenshot disabled');
    createButtonBar();
    document.addEventListener('keydown', onKeyDown);
    log('Ready ✓ — Ctrl+Shift+C=Copy, Ctrl+Shift+S=Save');
  };

  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    setTimeout(init, 500);
  } else {
    window.addEventListener('load', () => setTimeout(init, 500));
  }

  // SPA 路由变化后重建按钮栏
  let lastUrl = location.href;
  new MutationObserver(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      setTimeout(() => {
        if (!btnBar || !btnBar.isConnected) {
          btnBar = null; copyBtn = null; dlBtn = null; formatSelect = null;
          createButtonBar();
        }
      }, 1500);
    }
  }).observe(document.documentElement, { childList: true, subtree: true });

})();
