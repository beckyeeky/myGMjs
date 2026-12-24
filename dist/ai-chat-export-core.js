(() => {
  'use strict';

  const CORE_KEY = '__AI_CHAT_EXPORT_CORE__';
  if (globalThis[CORE_KEY]) return;

  // ================================================================
  //  共享文本清理工具
  // ================================================================
  const cleanNBSP = (t) => (t || '')
    .replace(/[\u00A0\u2007\u202F\u2060]/g, ' ')
    .replace(/\u00AD/g, '')
    .replace(/\u200B/g, '')
    .replace(/[\u200C\u200D]/g, '');

  const stripCites = (t, extraPatterns) => {
    let out = (t || '')
      .replace(/\[cite_start\]/gi, '')
      .replace(/\[cite:\s*[\d,\s]+\]/gi, '')
      .replace(/【\d+†[^】]*】/g, '');
    if (Array.isArray(extraPatterns)) {
      for (const re of extraPatterns) out = out.replace(re, '');
    }
    return out.trim();
  };

  const cleanupMD = (md) => (md || '')
    .replace(/\n{4,}/g, '\n\n\n')
    .replace(/\n\n+(?=- |\d+\. )/g, '\n')
    .replace(/\n{2,}```/g, '\n\n```')
    .replace(/```\n{2,}/g, '```\n')
    .replace(/[ \t]+$/gm, '')
    .trim();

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

  const DEFAULTS = {
    exportFormat:    'md',           // md | html | json | txt
    filenameFormat:  '{date}_{title}',
    qLabel:          '## 🧑 Q:',
    aLabel:          '## 🤖 A:',
    yamlFrontMatter: true,
    stripCitations:  true,
    autoScroll:      true,
    includeMeta:     true,
    showPreview:     false,          // 导出前是否预览
    theme:           'auto',         // auto | light | dark
    toolbarMode:     'auto-hide',    // auto-hide | collapsible | always
    toolbarCollapsed: false,
  };

  const sleep = (ms) => new Promise(r => setTimeout(r, ms));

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

  const escapeHTML = (s) => (s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  const formatPaletteVars = (prefix, tokens) =>
    Object.entries(tokens)
      .map(([k, v]) => `        --${prefix}-${k}: ${v};`)
      .join('\n');

  // ================================================================
  //  核心工厂: mount(adapter)
  // ================================================================
  const mount = (adapter) => {
    const p = adapter.prefix;
    const storePrefix = `${p}_`;
    const styleId = `${p}-styles`;
    const platformName = adapter.platformName || 'AI';
    const logPrefix = adapter.logPrefix || `[${platformName}Copier]`;
    const version = adapter.version || '1.0.0';
    const scrollInterval = adapter.scrollInterval ?? 120;
    const scrollSettle = adapter.scrollSettle ?? 500;
    const maxScroll = adapter.maxScroll ?? 80;
    const stableNeeded = adapter.stableNeeded ?? 3;
    const postScrollDelay = adapter.postScrollDelay ?? 0;
    const defaultFilename = adapter.defaultFilename || `${platformName.toLowerCase()}-chat`;
    const includePlatformMeta = !!adapter.includePlatformMeta;
    const darkFallbackBg = adapter.darkFallbackBg || '#131314';
    const settingsTitle = adapter.settingsTitle || '⚙️ 导出设置';
    const stripCitationsDesc = adapter.stripCitationsDesc || '移除 [cite_start] 等引用残留';
    const emptyTurnsError = adapter.emptyTurnsError || `未找到对话内容，请确保在 ${platformName} 对话页面中`;
    const isDisabledRoute = typeof adapter.isDisabledRoute === 'function' ? adapter.isDisabledRoute : () => false;
    const uiAttributes = adapter.uiAttributes && typeof adapter.uiAttributes === 'object' ? adapter.uiAttributes : null;
    const applyUiAttributes = (node) => {
      if (!uiAttributes || !node) return;
      for (const [k, v] of Object.entries(uiAttributes)) node.setAttribute(k, String(v));
    };
    const hasModelContent = typeof adapter.hasModelContent === 'function'
      ? adapter.hasModelContent
      : (node) => {
          if (!node) return false;
          if (typeof node === 'string') return node.trim().length > 0;
          return cleanNBSP(node.textContent || '').trim().length > 0
            || Boolean(node.querySelector('img, svg, table, pre, video, audio, iframe, canvas'));
        };

    const log = (...a) => console.log(logPrefix, ...a);
    const warn = (...a) => console.warn(logPrefix, ...a);

    // ----------------------------------------------------------------
    //  设置存储 (GM_getValue / GM_setValue)
    // ----------------------------------------------------------------
    const getSetting = (key) => {
      try {
        const v = typeof GM_getValue !== 'undefined' ? GM_getValue(storePrefix + key) : localStorage.getItem(storePrefix + key);
        if (v === undefined || v === null) return DEFAULTS[key];
        return JSON.parse(v);
      } catch { return DEFAULTS[key]; }
    };

    const setSetting = (key, val) => {
      try {
        const s = JSON.stringify(val);
        if (typeof GM_setValue !== 'undefined') GM_setValue(storePrefix + key, s);
        else localStorage.setItem(storePrefix + key, s);
      } catch (e) { warn('setSetting failed:', e); }
    };

    const getAllSettings = () => {
      const out = {};
      for (const k of Object.keys(DEFAULTS)) out[k] = getSetting(k);
      return out;
    };

    // ----------------------------------------------------------------
    //  Turndown 初始化
    // ----------------------------------------------------------------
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
      if (typeof adapter.configureTurndown === 'function') {
        adapter.configureTurndown(td);
      }
      return td;
    };

    // ----------------------------------------------------------------
    //  格式生成器
    // ----------------------------------------------------------------
    const getUrl = () => window.location.href;
    const getTimestamp = () => new Date().toISOString().replace('T', ' ').substring(0, 19);
    const getLocalTime = () => new Date().toLocaleString();

    const extractAllTurns = (exportFormat = getSetting('exportFormat')) =>
      adapter.extractTurns({ turndownService, getSetting, warn, cleanNBSP, stripCites, cleanupMD, exportFormat });

    const getTitle = (turns) => adapter.getTitle({ turns, extractAllTurns });

    const sanitizeFilename = (n) => (n || defaultFilename)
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
        if (includePlatformMeta) lines.push(`platform: ${platformName}`);
        lines.push(`messages: ${data.length}`);
        lines.push('---');
        lines.push('');
      }

      lines.push(`# ${title}`);
      if (S.includeMeta) {
        lines.push('');
        lines.push(`> **导出时间**: ${getLocalTime()}  `);
        lines.push(`> **来源**: ${getUrl()}  `);
        if (includePlatformMeta) lines.push(`> **平台**: ${platformName}  `);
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

    const genHTML = (data, resolvedTitle) => {
      const title = resolvedTitle || getTitle(data);
      const S = getAllSettings();
      const cfg = adapter.exportHtml || {};

      let body = '';
      data.forEach(t => {
        if (t.user) {
          body += `<div class="msg user"><div class="role">🧑 User</div><div class="content">${escapeHTML(t.user).replace(/\n/g, '<br>')}</div></div>\n`;
        }
        if (hasModelContent(t.modelHTML) || t.model) {
          let html = '';
          if (t.modelHTML && typeof t.modelHTML !== 'string') {
            html = t.modelHTML.innerHTML;
          } else {
            const fallbackText = typeof t.modelHTML === 'string' && t.modelHTML ? t.modelHTML : t.model;
            html = escapeHTML(fallbackText).replace(/\n/g, '<br>');
          }
          body += `<div class="msg assistant"><div class="role">🤖 ${platformName}</div><div class="content markdown-body">${html}</div></div>\n`;
        }
      });

      const lightVars = cfg.lightVars || `:root { --bg:#fff; --fg:#1a1a1a; --user-bg:#f0f4ff; --ai-bg:#f8f9fa; --border:#e0e0e0; --accent:#1a73e8; }`;
      const darkVars = cfg.darkVars || `:root { --bg:#1a1a1a; --fg:#e8e8e8; --user-bg:#1e2433; --ai-bg:#242424; --border:#3c4043; --accent:#8ab4f8; }`;
      const defaultAuto = cfg.defaultAuto || 'light';
      const themeCSS = S.theme === 'dark'
        ? darkVars
        : S.theme === 'light'
          ? lightVars
          : defaultAuto === 'dark'
            ? `${darkVars}\n  @media (prefers-color-scheme: light) { ${lightVars} }`
            : `${lightVars}\n  @media (prefers-color-scheme: dark) { ${darkVars} }`;

      const font = cfg.fontFamily || "'Google Sans', Roboto, Arial, sans-serif";
      const maxWidth = cfg.maxWidth || '800px';
      const lineHeight = cfg.lineHeight || '1.6';
      const metaColor = cfg.metaColor || '#666';
      const msgRadius = cfg.msgRadius || '12px';
      const preStyle = cfg.preStyle || 'background:#1e1e1e; color:#d4d4d4; border-radius:8px; padding:12px 16px; overflow-x:auto;';
      const codeStyle = cfg.codeStyle || 'background:rgba(128,128,128,0.15); padding:2px 6px; border-radius:4px; font-family:monospace;';
      const blockquoteOpacity = cfg.blockquoteOpacity || '0.8';

      return `<!DOCTYPE html>
<html lang="zh">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHTML(title)}</title>
<style>
  ${themeCSS}
  * { box-sizing: border-box; }
  body { font-family: ${font}; background:var(--bg); color:var(--fg); margin:0; padding:20px; line-height:${lineHeight}; }
  .header { max-width:${maxWidth}; margin:0 auto 24px; }
  .header h1 { font-size:1.6em; margin:0 0 8px; }
  .header .meta { font-size:0.85em; color:${metaColor}; }
  .msg { max-width:${maxWidth}; margin:0 auto 16px; border-radius:${msgRadius}; padding:16px 20px; border:1px solid var(--border); }
  .msg.user { background:var(--user-bg); }
  .msg.assistant { background:var(--ai-bg); }
  .msg .role { font-weight:600; font-size:0.85em; margin-bottom:8px; color:var(--accent); }
  .msg .content { white-space:pre-wrap; word-wrap:break-word; }
  .msg .content.markdown-body, .markdown-body { white-space:normal; }
  .markdown-body pre { ${preStyle} }
  .markdown-body code { ${codeStyle} }
  .markdown-body table { border-collapse:collapse; width:100%; margin:12px 0; }
  .markdown-body th, .markdown-body td { border:1px solid var(--border); padding:8px 12px; text-align:left; }
  .markdown-body blockquote { border-left:3px solid var(--accent); margin:12px 0; padding:8px 16px; opacity:${blockquoteOpacity}; }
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
      const messages = [];
      let idx = 0;
      for (const t of data) {
        if (t.user) messages.push({ index: ++idx, role: 'user', content: t.user });
        if (t.model) messages.push({ index: ++idx, role: 'assistant', content: t.model });
      }
      const payload = {
        title: resolvedTitle || getTitle(data),
        url: getUrl(),
      };
      if (includePlatformMeta) payload.platform = platformName;
      payload.exportedAt = new Date().toISOString();
      payload.messageCount = messages.length;
      payload.messages = messages;
      return JSON.stringify(payload, null, 2);
    };

    const genText = (data, resolvedTitle) => {
      const S = getAllSettings();
      const lines = [];
      lines.push(resolvedTitle || getTitle(data));
      if (S.includeMeta) {
        lines.push(`导出时间: ${getLocalTime()}`);
        lines.push(`来源: ${getUrl()}`);
        if (includePlatformMeta) lines.push(`平台: ${platformName}`);
      }
      lines.push('='.repeat(50));
      lines.push('');
      data.forEach(t => {
        if (t.user) { lines.push('User:'); lines.push(t.user); lines.push(''); }
        if (t.model) { lines.push(`${platformName}:`); lines.push(t.model); lines.push(''); }
        lines.push('-'.repeat(50));
        lines.push('');
      });
      return lines.join('\n').trim();
    };

    const generateContent = (data, resolvedTitle, exportFormat = getSetting('exportFormat')) => {
      const title = resolvedTitle || getTitle(data);
      switch (exportFormat) {
        case 'html': return { content: genHTML(data, title), ext: 'html', mime: 'text/html' };
        case 'json': return { content: genJSON(data, title), ext: 'json', mime: 'application/json' };
        case 'txt':  return { content: genText(data, title), ext: 'txt', mime: 'text/plain' };
        default:     return { content: genMarkdown(data, title), ext: 'md', mime: 'text/markdown' };
      }
    };

    // ----------------------------------------------------------------
    //  截图 (PNG)
    // ----------------------------------------------------------------
    const takeScreenshot = async () => {
      if (isDisabledRoute()) return;
      if (typeof html2canvas === 'undefined') { showToast('html2canvas 未加载，无法截图', 'error'); return; }
      busyCount++;
      applyToolbarState();
      showProgress('📷 正在截图...');
      try {
        const target = adapter.getScreenshotTarget();
        if (!target) { showToast('未找到对话区域', 'error'); hideProgress(); return; }

        const scrollEl = adapter.findScrollContainer();
        const origOverflow = scrollEl ? scrollEl.style.overflow : '';
        const origHeight = scrollEl ? scrollEl.style.maxHeight : '';
        if (scrollEl) { scrollEl.style.overflow = 'visible'; scrollEl.style.maxHeight = 'none'; }

        await sleep(300);

        const canvas = await html2canvas(target, {
          scale: window.devicePixelRatio || 1,
          useCORS: true,
          backgroundColor: resolveBackgroundColor(target),
          scrollX: 0, scrollY: 0,
        });

        if (scrollEl) { scrollEl.style.overflow = origOverflow; scrollEl.style.maxHeight = origHeight; }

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
      } finally {
        busyCount = Math.max(0, busyCount - 1);
        applyToolbarState();
        if (!isPointerInside && !isFocusInside) scheduleAutoHide();
      }
    };

    // ----------------------------------------------------------------
    //  自动滚动
    // ----------------------------------------------------------------
    const autoScroll = async (container) => {
      if (!container) return false;
      let prevH = 0, stable = 0, round = 0;
      const isWindowScroller =
        container === document.scrollingElement ||
        container === document.documentElement ||
        container === document.body;

      showProgress('⏳ 正在加载对话历史...');
      while (round < maxScroll) {
        if (isWindowScroller) {
          window.scrollTo(0, 0);
        } else {
          container.scrollTop = 0;
        }
        await sleep(scrollInterval);
        await sleep(scrollSettle);

        const h = isWindowScroller
          ? (document.documentElement.scrollHeight || document.body.scrollHeight)
          : container.scrollHeight;

        if (h === prevH) {
          stable++;
          if (stable >= stableNeeded) break;
        } else {
          stable = 0;
          prevH = h;
        }
        round++;
        if (round % 5 === 0) showProgress(`⏳ 正在加载对话历史... (${round} 轮)`);
      }
      hideProgress();
      return round < maxScroll;
    };

    // ----------------------------------------------------------------
    //  剪贴板与下载
    // ----------------------------------------------------------------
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

    // ----------------------------------------------------------------
    //  UI: 主题检测与同步
    // ----------------------------------------------------------------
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
      return resolveTheme() === 'dark' ? darkFallbackBg : '#ffffff';
    };

    const applyTheme = () => {
      if (typeof document === 'undefined') return;
      const theme = resolveTheme();
      document.querySelectorAll(`.${p}-bar, .${p}-toast, .${p}-progress, .${p}-overlay`).forEach(node => {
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

    // ----------------------------------------------------------------
    //  UI: 样式 (统一前置幂等守卫)
    // ----------------------------------------------------------------
    let styleEl = null;
    const injectStyles = () => {
      if (isDisabledRoute() || document.getElementById(styleId)) return;
      if (styleEl) {
        if (!styleEl.isConnected) (document.head || document.documentElement).appendChild(styleEl);
        return;
      }

      const theme = adapter.theme || {};
      const defaultTheme = theme.defaultTheme === 'dark' ? 'dark' : 'light';
      const altTheme = defaultTheme === 'dark' ? 'light' : 'dark';
      const defaultTokens = theme[defaultTheme] || {};
      const altTokens = theme[altTheme] || {};
      const font = theme.fontFamily || "'Google Sans', Roboto, Arial, sans-serif";
      const monoFont = theme.monoFontFamily || "'Roboto Mono', monospace";

      const baseSelectors = `.${p}-bar, .${p}-toast, .${p}-progress, .${p}-overlay`;
      const themedSelectors = (mode) =>
        `.${p}-bar[data-theme="${mode}"], .${p}-toast[data-theme="${mode}"], .${p}-progress[data-theme="${mode}"], .${p}-overlay[data-theme="${mode}"]`;

      const css = `
      ${baseSelectors},
      ${themedSelectors(defaultTheme)} {
        color-scheme: ${defaultTheme};
${formatPaletteVars(p, defaultTokens)}
      }

      ${themedSelectors(altTheme)} {
        color-scheme: ${altTheme};
${formatPaletteVars(p, altTokens)}
      }

      .${p}-toast {
        position: fixed; top: 72px; left: 50%; transform: translateX(-50%);
        z-index: 2147483647; padding: 10px 24px; border-radius: 24px;
        font: 500 14px/1.4 ${font};
        color: #fff; box-shadow: 0 4px 24px rgba(0,0,0,0.22);
        animation: ${p}SlideDown 0.35s cubic-bezier(0.16,1,0.3,1);
        pointer-events: none; white-space: nowrap;
      }
      .${p}-toast.success { background: var(--${p}-toast-success); }
      .${p}-toast.error { background: var(--${p}-toast-error); }
      .${p}-toast.info { background: var(--${p}-toast-info); }

      .${p}-bar {
        position: fixed; top: 0; left: 50%; transform: translateX(-50%);
        z-index: 2147483646; display: flex; flex-direction: column; align-items: center;
        pointer-events: none;
      }
      .${p}-bar-panel {
        display: flex; align-items: center; gap: 6px; padding: 10px 8px 6px;
        pointer-events: auto;
        transition: transform 0.22s cubic-bezier(0.16,1,0.3,1), opacity 0.18s ease, visibility 0.18s ease;
        transform: translateY(0); opacity: 1; visibility: visible;
      }
      .${p}-bar[data-expanded="false"] .${p}-bar-panel {
        transform: translateY(-120%); opacity: 0; visibility: hidden; pointer-events: none;
      }
      .${p}-handle {
        position: absolute; top: 0; left: 50%; transform: translateX(-50%);
        display: inline-flex; align-items: center; justify-content: center; gap: 5px;
        pointer-events: auto; cursor: pointer; outline: none;
        background: var(--${p}-control-bg, var(--${p}-bg)); color: var(--${p}-muted);
        border: 1px solid var(--${p}-border); box-shadow: var(--${p}-shadow);
        font: 500 12px/1 ${font};
        white-space: nowrap;
        transition: transform 0.2s cubic-bezier(0.16,1,0.3,1), opacity 0.18s ease, color 0.18s ease, background 0.18s ease, border-color 0.18s ease;
      }
      .${p}-bar[data-mode="auto-hide"] .${p}-handle {
        top: 0; height: 20px; padding: 0 14px; border-top: none;
        border-radius: 0 0 10px 10px; opacity: 0.62;
      }
      .${p}-bar[data-mode="auto-hide"] .${p}-handle:hover {
        opacity: 1; color: var(--${p}-accent-text, var(--${p}-accent)); background: var(--${p}-surface-hover); border-color: var(--${p}-accent);
      }
      .${p}-bar[data-mode="auto-hide"] .${p}-handle-label { display: none; }
      .${p}-bar[data-mode="collapsible"] .${p}-handle {
        top: 8px; padding: 6px 12px; border-radius: 20px; opacity: 0.88;
      }
      .${p}-bar[data-mode="collapsible"] .${p}-handle:hover {
        opacity: 1; color: var(--${p}-accent-text, var(--${p}-accent)); background: var(--${p}-surface-secondary-hover, var(--${p}-surface-hover)); border-color: var(--${p}-accent);
      }
      .${p}-bar[data-expanded="true"] .${p}-handle {
        opacity: 0; pointer-events: none; visibility: hidden;
        transform: translateX(-50%) translateY(-100%);
      }
      .${p}-btn {
        display: inline-flex; align-items: center; gap: 6px;
        padding: 8px 16px; border: none; border-radius: 24px;
        font: 500 13px/1 ${font};
        cursor: pointer; transition: all 0.18s ease;
        box-shadow: var(--${p}-shadow);
        white-space: nowrap; outline: none;
      }
      .${p}-btn:active { transform: scale(0.97); }
      .${p}-btn-primary { background: var(--${p}-accent); color: var(--${p}-primary-fg, var(--${p}-accent-fg)); }
      .${p}-btn-primary:hover { background: var(--${p}-accent-hover); box-shadow: 0 4px 14px var(--${p}-accent-shadow); }
      .${p}-btn-primary:disabled { background: var(--${p}-accent-disabled); cursor: not-allowed; box-shadow: none; }
      .${p}-btn-secondary { background: var(--${p}-control-bg, var(--${p}-bg)); color: var(--${p}-accent-text, var(--${p}-accent)); border: 1px solid var(--${p}-border); }
      .${p}-btn-secondary:hover { background: var(--${p}-surface-secondary-hover, var(--${p}-surface-hover)); border-color: var(--${p}-accent); }
      .${p}-btn-secondary:disabled { opacity: 0.5; cursor: not-allowed; }
      .${p}-btn-icon { background: var(--${p}-control-bg, var(--${p}-bg)); color: var(--${p}-muted); border: 1px solid var(--${p}-border); padding: 8px 10px; }
      .${p}-btn-icon:hover { background: var(--${p}-surface-hover); color: var(--${p}-accent-text, var(--${p}-accent)); }

      .${p}-select {
        padding: 7px 10px; border: 1px solid var(--${p}-border); border-radius: 24px;
        font: 500 13px/1 ${font};
        background: var(--${p}-control-bg, var(--${p}-bg)); color: var(--${p}-accent-text, var(--${p}-accent)); cursor: pointer; outline: none;
        box-shadow: var(--${p}-shadow);
      }
      .${p}-select:focus { border-color: var(--${p}-accent); }
      .${p}-select option { background: var(--${p}-bg); color: var(--${p}-text, var(--${p}-fg)); }

      .${p}-spinner {
        display: inline-block; width: 15px; height: 15px;
        border: 2px solid rgba(255,255,255,0.35); border-top-color: currentColor;
        border-radius: 50%; animation: ${p}Spin 0.7s linear infinite;
      }
      .${p}-spinner.dark { border-color: var(--${p}-spinner-track); border-top-color: var(--${p}-accent); }

      .${p}-progress {
        position: fixed; top: 50px; left: 50%; transform: translateX(-50%);
        z-index: 2147483646; font: 12px/1 ${font};
        color: var(--${p}-muted); background: var(--${p}-progress-bg); padding: 5px 16px;
        border-radius: 12px; box-shadow: 0 1px 4px rgba(0,0,0,0.12);
        border: 1px solid var(--${p}-border);
        pointer-events: none; animation: ${p}Pulse 1.5s ease-in-out infinite;
      }

      .${p}-overlay {
        position: fixed; inset: 0; background: var(--${p}-overlay-bg);
        z-index: 2147483646; display: flex; align-items: center; justify-content: center;
        animation: ${p}FadeIn 0.2s ease;
      }
      .${p}-modal {
        background: var(--${p}-bg); color: var(--${p}-text, var(--${p}-fg)); border-radius: 16px; box-shadow: var(--${p}-modal-shadow);
        border: 1px solid var(--${p}-border);
        max-width: 560px; width: 90vw; max-height: 85vh; overflow: hidden;
        display: flex; flex-direction: column; animation: ${p}ModalIn 0.25s cubic-bezier(0.16,1,0.3,1);
      }
      .${p}-modal-header {
        padding: 20px 24px 16px; font: 600 18px/1.3 ${font};
        border-bottom: 1px solid var(--${p}-divider); color: var(--${p}-fg);
        display: flex; justify-content: space-between; align-items: center;
      }
      .${p}-modal-body { flex: 1; overflow-y: auto; padding: 20px 24px; }
      .${p}-modal-footer { padding: 16px 24px; border-top: 1px solid var(--${p}-divider); display: flex; justify-content: flex-end; gap: 10px; }
      .${p}-modal-close {
        width: 32px; height: 32px; border: none; background: transparent; cursor: pointer;
        border-radius: 50%; display: flex; align-items: center; justify-content: center; color: var(--${p}-muted);
      }
      .${p}-modal-close:hover { background: var(--${p}-surface-hover); color: var(--${p}-fg); }

      .${p}-setting-row { margin-bottom: 18px; }
      .${p}-setting-label { font: 500 14px/1.3 ${font}; color: var(--${p}-fg); margin-bottom: 4px; }
      .${p}-setting-desc { font: 400 12px/1.4 ${font}; color: var(--${p}-muted); margin-bottom: 6px; }
      .${p}-input {
        width: 100%; padding: 8px 12px; border: 1px solid var(--${p}-border); border-radius: 8px;
        background: var(--${p}-surface); color: var(--${p}-text, var(--${p}-fg));
        font: 400 14px/1.4 ${font}; outline: none; box-sizing: border-box;
      }
      .${p}-input:focus { border-color: var(--${p}-accent); box-shadow: 0 0 0 2px var(--${p}-accent-ring); }

      .${p}-radio-group { display: flex; gap: 16px; flex-wrap: wrap; }
      .${p}-radio { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; font: 400 14px/1 ${font}; color: var(--${p}-text, var(--${p}-fg)); }
      .${p}-radio input { cursor: pointer; accent-color: var(--${p}-accent); }

      .${p}-toggle { position: relative; display: inline-block; width: 40px; height: 22px; }
      .${p}-toggle input { opacity: 0; width: 0; height: 0; }
      .${p}-toggle-slider {
        position: absolute; cursor: pointer; inset: 0; background: var(--${p}-toggle-bg);
        border-radius: 22px; transition: 0.2s;
      }
      .${p}-toggle-slider::before {
        content: ''; position: absolute; height: 16px; width: 16px; left: 3px; bottom: 3px;
        background: var(--${p}-toggle-knob); border-radius: 50%; transition: 0.2s;
      }
      .${p}-toggle input:checked + .${p}-toggle-slider { background: var(--${p}-accent); }
      .${p}-toggle input:checked + .${p}-toggle-slider::before { transform: translateX(18px); }
      .${p}-toggle-row { display: flex; justify-content: space-between; align-items: center; }

      .${p}-preview {
        background: var(--${p}-preview-bg, var(--${p}-surface)); border: 1px solid var(--${p}-divider); color: var(--${p}-text, var(--${p}-fg)); border-radius: 8px;
        padding: 16px; font: 400 13px/1.5 ${monoFont}; white-space: pre-wrap;
        word-wrap: break-word; max-height: 50vh; overflow-y: auto;
      }

      .${p}-vars { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
      .${p}-var {
        display: inline-block; padding: 2px 8px; background: var(--${p}-var-bg); color: var(--${p}-var-fg, var(--${p}-accent));
        border-radius: 4px; font: 400 12px/1.4 monospace; cursor: pointer; user-select: all;
      }
      .${p}-var:hover { background: var(--${p}-var-hover-bg); }

      @keyframes ${p}Spin { to { transform: rotate(360deg); } }
      @keyframes ${p}SlideDown { from { opacity:0; transform: translateX(-50%) translateY(-10px); } to { opacity:1; transform: translateX(-50%) translateY(0); } }
      @keyframes ${p}Pulse { 0%,100% { opacity:1; } 50% { opacity:0.5; } }
      @keyframes ${p}FadeIn { from { opacity: 0; } to { opacity: 1; } }
      @keyframes ${p}ModalIn { from { opacity: 0; transform: scale(0.95) translateY(-10px); } to { opacity: 1; transform: scale(1) translateY(0); } }
    `;
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      styleEl.textContent = css;
      (document.head || document.documentElement).appendChild(styleEl);
    };

    // ----------------------------------------------------------------
    //  UI: Toast & Progress
    // ----------------------------------------------------------------
    let toastTimer = null;
    const showToast = (msg, type = 'info', duration = 2600) => {
      if (toastTimer) clearTimeout(toastTimer);
      document.querySelector(`.${p}-toast`)?.remove();
      const t = document.createElement('div');
      t.className = `${p}-toast ${type}`;
      t.textContent = msg;
      t.dataset.theme = resolveTheme();
      applyUiAttributes(t);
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
        progressEl.className = `${p}-progress`;
        applyUiAttributes(progressEl);
        document.body.appendChild(progressEl);
      }
      progressEl.dataset.theme = resolveTheme();
      progressEl.textContent = text;
      progressEl.style.display = 'block';
    };
    const hideProgress = () => { if (progressEl) progressEl.style.display = 'none'; };

    // ----------------------------------------------------------------
    //  UI: 按钮栏
    // ----------------------------------------------------------------
    let initialized = false;
    let btnBar = null, barPanel = null, handleBtn = null, toggleBtn = null;
    let copyBtn = null, dlBtn = null, formatSelect = null;
    let hoverExpanded = false, isPointerInside = false, isFocusInside = false;
    let busyCount = 0, hideTimer = null;
    let keepAliveTimer = null, visibilityListenerAdded = false, routeHooksInstalled = false;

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
        if (isPointerInside || isFocusInside || busyCount > 0 || document.querySelector(`.${p}-overlay`)) return;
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
      const hasOverlay = typeof document !== 'undefined' && !!document.querySelector(`.${p}-overlay`);
      const expanded = mode === 'always'
        ? true
        : mode === 'collapsible'
          ? !collapsed
          : (hoverExpanded || isFocusInside || busyCount > 0 || hasOverlay);

      btnBar.dataset.mode = mode;
      btnBar.dataset.expanded = String(expanded);

      if (handleBtn) {
        handleBtn.setAttribute('aria-expanded', String(expanded));
        handleBtn.title = mode === 'auto-hide' ? '悬停或点击展开导出工具栏' : '展开导出工具栏';
      }
      if (toggleBtn) {
        if (mode === 'auto-hide') {
          setButtonContent(toggleBtn, 'pin');
          toggleBtn.title = '固定展开（退出自动隐藏）';
          toggleBtn.setAttribute('aria-label', '固定展开');
        } else {
          setButtonContent(toggleBtn, 'chevronUp');
          toggleBtn.title = '折叠工具栏';
          toggleBtn.setAttribute('aria-label', '折叠工具栏');
        }
      }
    };

    const unmountUI = () => {
      clearHideTimer();
      if (toastTimer) {
        clearTimeout(toastTimer);
        toastTimer = null;
      }
      hoverExpanded = false;
      isPointerInside = false;
      isFocusInside = false;
      btnBar?.remove();
      btnBar = null; barPanel = null; handleBtn = null; toggleBtn = null;
      copyBtn = null; dlBtn = null; formatSelect = null;
      document.querySelectorAll(`.${p}-overlay, .${p}-toast`).forEach(node => node.remove());
      if (progressEl) {
        progressEl.remove();
        progressEl = null;
      }
    };

    const createButtonBar = () => {
      if (isDisabledRoute() || !document.body || (btnBar && btnBar.isConnected)) return;
      btnBar = document.createElement('div');
      btnBar.className = `${p}-bar`;
      btnBar.dataset.theme = resolveTheme();
      applyUiAttributes(btnBar);

      handleBtn = document.createElement('button');
      handleBtn.type = 'button';
      handleBtn.className = `${p}-handle`;
      handleBtn.appendChild(createIcon('chevronDown'));
      handleBtn.appendChild(el('span', { className: `${p}-handle-label` }, 'Export'));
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
      barPanel.className = `${p}-bar-panel`;

      formatSelect = document.createElement('select');
      formatSelect.className = `${p}-select`;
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
      copyBtn.className = `${p}-btn ${p}-btn-primary`;
      setButtonContent(copyBtn, 'copy', 'Copy');
      copyBtn.title = '一键复制对话 (Ctrl+Shift+C)';
      copyBtn.addEventListener('click', handleCopy);

      dlBtn = document.createElement('button');
      dlBtn.className = `${p}-btn ${p}-btn-secondary`;
      setButtonContent(dlBtn, 'save', 'Save');
      dlBtn.title = '下载对话文件';
      dlBtn.addEventListener('click', handleDownload);

      const ssBtn = document.createElement('button');
      ssBtn.className = `${p}-btn ${p}-btn-icon`;
      setButtonContent(ssBtn, 'camera');
      ssBtn.title = '截图保存为 PNG';
      ssBtn.addEventListener('click', takeScreenshot);

      const pvBtn = document.createElement('button');
      pvBtn.className = `${p}-btn ${p}-btn-icon`;
      setButtonContent(pvBtn, 'eye');
      pvBtn.title = '预览导出内容';
      pvBtn.addEventListener('click', handlePreview);

      const setBtn = document.createElement('button');
      setBtn.className = `${p}-btn ${p}-btn-icon`;
      setButtonContent(setBtn, 'gear');
      setBtn.title = '设置';
      setBtn.addEventListener('click', openSettings);

      toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = `${p}-btn ${p}-btn-icon ${p}-btn-collapse`;
      toggleBtn.addEventListener('click', () => {
        const mode = getSetting('toolbarMode');
        clearHideTimer();
        if (mode === 'auto-hide') {
          setSetting('toolbarMode', 'collapsible');
          setSetting('toolbarCollapsed', false);
          hoverExpanded = false;
          applyToolbarState();
          showToast('📌 工具栏已固定展开', 'info', 1800);
        } else {
          if (mode === 'always') setSetting('toolbarMode', 'collapsible');
          setSetting('toolbarCollapsed', true);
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
        const dark = btn.classList.contains(`${p}-btn-secondary`) || btn.classList.contains(`${p}-btn-icon`);
        btn.textContent = '';
        btn.appendChild(el('span', { className: `${p}-spinner${dark ? ' dark' : ''}` }));
      } else {
        btn.disabled = false;
        setButtonContent(btn, iconName, label);
      }
    };

    // ----------------------------------------------------------------
    //  UI: 设置对话框
    // ----------------------------------------------------------------
    const openSettings = () => {
      document.querySelector(`.${p}-overlay`)?.remove();
      const S = getAllSettings();

      const makeToggleRow = (id, labelText, descText, checked) =>
        el('div', { className: `${p}-setting-row ${p}-toggle-row` },
          el('div', null,
            el('div', { className: `${p}-setting-label` }, labelText),
            el('div', { className: `${p}-setting-desc` }, descText),
          ),
          el('label', { className: `${p}-toggle` },
            el('input', { type: 'checkbox', id, checked }),
            el('span', { className: `${p}-toggle-slider` }),
          ),
        );

      const closeBtn = el('button', { className: `${p}-modal-close` }, createIcon('close'));
      const resetBtn = el('button', { className: `${p}-btn ${p}-btn-secondary`, id: `${p}-reset` }, '恢复默认');
      const saveBtn  = el('button', { className: `${p}-btn ${p}-btn-primary`, id: `${p}-save` }, '保存设置');

      const overlay = el('div', { className: `${p}-overlay`, ...(uiAttributes || {}), dataset: { theme: resolveTheme() } },
        el('div', { className: `${p}-modal` },
          el('div', { className: `${p}-modal-header` },
            el('span', null, settingsTitle),
            closeBtn,
          ),
          el('div', { className: `${p}-modal-body` },
            el('div', { className: `${p}-setting-row` },
              el('div', { className: `${p}-setting-label` }, '主题模式'),
              el('div', { className: `${p}-radio-group`, id: `${p}-theme-group` },
                [
                  { value: 'auto',  label: '自动 (跟随页面)' },
                  { value: 'light', label: '浅色' },
                  { value: 'dark',  label: '深色' },
                ].map(t => el('label', { className: `${p}-radio` },
                  el('input', { type: 'radio', name: `${p}-theme`, value: t.value, checked: S.theme === t.value }),
                  ' ' + t.label,
                )),
              ),
            ),
            el('div', { className: `${p}-setting-row` },
              el('div', { className: `${p}-setting-label` }, '工具栏显示模式'),
              el('div', { className: `${p}-radio-group`, id: `${p}-toolbar-mode-group` },
                [
                  { value: 'auto-hide',   label: '自动隐藏 (顶部悬停展开)' },
                  { value: 'collapsible', label: '手动折叠' },
                  { value: 'always',      label: '常驻展开' },
                ].map(m => el('label', { className: `${p}-radio` },
                  el('input', { type: 'radio', name: `${p}-toolbar-mode`, value: m.value, checked: S.toolbarMode === m.value }),
                  ' ' + m.label,
                )),
              ),
            ),
            el('div', { className: `${p}-setting-row` },
              el('div', { className: `${p}-setting-label` }, '导出格式'),
              el('div', { className: `${p}-radio-group`, id: `${p}-fmt-group` },
                [
                  { value: 'md',   label: 'Markdown' },
                  { value: 'html', label: 'HTML' },
                  { value: 'json', label: 'JSON' },
                  { value: 'txt',  label: 'Text' },
                ].map(f => el('label', { className: `${p}-radio` },
                  el('input', { type: 'radio', name: `${p}-fmt`, value: f.value, checked: S.exportFormat === f.value }),
                  ' ' + f.label,
                )),
              ),
            ),
            el('div', { className: `${p}-setting-row` },
              el('div', { className: `${p}-setting-label` }, '文件名格式'),
              el('div', { className: `${p}-setting-desc` }, '可用变量: {title} {date} {timestamp}'),
              el('input', { className: `${p}-input`, id: `${p}-filename`, value: S.filenameFormat }),
              el('div', { className: `${p}-vars` },
                ['title', 'date', 'timestamp'].map(v =>
                  el('span', { className: `${p}-var`, dataset: { insert: v } }, `{${v}}`),
                ),
              ),
            ),
            el('div', { className: `${p}-setting-row` },
              el('div', { className: `${p}-setting-label` }, 'Q 标签 (用户消息标题)'),
              el('input', { className: `${p}-input`, id: `${p}-qlabel`, value: S.qLabel }),
            ),
            el('div', { className: `${p}-setting-row` },
              el('div', { className: `${p}-setting-label` }, 'A 标签 (AI 回复标题)'),
              el('input', { className: `${p}-input`, id: `${p}-alabel`, value: S.aLabel }),
            ),
            makeToggleRow(`${p}-yaml`, 'YAML Front Matter', '在 Markdown 文件头部添加元数据', S.yamlFrontMatter),
            makeToggleRow(`${p}-cite`, '清理引用标记', stripCitationsDesc, S.stripCitations),
            makeToggleRow(`${p}-scroll`, '自动滚动加载', '导出前自动滚动加载完整对话历史', S.autoScroll),
            makeToggleRow(`${p}-meta`, '包含元数据', '在导出内容中包含导出时间、来源 URL、消息数', S.includeMeta),
            makeToggleRow(`${p}-preview`, '导出前预览', '点击复制/下载时先弹出预览确认', S.showPreview),
          ),
          el('div', { className: `${p}-modal-footer` }, resetBtn, saveBtn),
        ),
      );

      document.body.appendChild(overlay);

      const close = () => {
        overlay.remove();
        applyToolbarState();
        if (!isPointerInside && !isFocusInside) scheduleAutoHide();
      };
      closeBtn.addEventListener('click', close);
      overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

      overlay.querySelectorAll(`.${p}-var`).forEach(v => {
        v.addEventListener('click', () => {
          const input = overlay.querySelector(`#${p}-filename`);
          input.value += '{' + v.dataset.insert + '}';
          input.focus();
        });
      });

      resetBtn.addEventListener('click', () => {
        for (const k of Object.keys(DEFAULTS)) setSetting(k, DEFAULTS[k]);
        hoverExpanded = false;
        close();
        applyTheme();
        applyToolbarState();
        showToast('✓ 已恢复默认设置', 'success');
        if (formatSelect) formatSelect.value = DEFAULTS.exportFormat;
      });

      saveBtn.addEventListener('click', () => {
        const fmt = overlay.querySelector(`input[name="${p}-fmt"]:checked`)?.value || 'md';
        const theme = overlay.querySelector(`input[name="${p}-theme"]:checked`)?.value || DEFAULTS.theme;
        const toolbarMode = overlay.querySelector(`input[name="${p}-toolbar-mode"]:checked`)?.value || DEFAULTS.toolbarMode;
        setSetting('theme', theme);
        setSetting('toolbarMode', toolbarMode);
        if (toolbarMode !== S.toolbarMode) setSetting('toolbarCollapsed', false);
        setSetting('exportFormat', fmt);
        setSetting('filenameFormat', overlay.querySelector(`#${p}-filename`).value || DEFAULTS.filenameFormat);
        setSetting('qLabel', overlay.querySelector(`#${p}-qlabel`).value || DEFAULTS.qLabel);
        setSetting('aLabel', overlay.querySelector(`#${p}-alabel`).value || DEFAULTS.aLabel);
        setSetting('yamlFrontMatter', overlay.querySelector(`#${p}-yaml`).checked);
        setSetting('stripCitations', overlay.querySelector(`#${p}-cite`).checked);
        setSetting('autoScroll', overlay.querySelector(`#${p}-scroll`).checked);
        setSetting('includeMeta', overlay.querySelector(`#${p}-meta`).checked);
        setSetting('showPreview', overlay.querySelector(`#${p}-preview`).checked);
        if (formatSelect) formatSelect.value = fmt;
        hoverExpanded = false;
        close();
        applyTheme();
        applyToolbarState();
        if (toolbarMode === 'auto-hide' && !isPointerInside && !isFocusInside) scheduleAutoHide();
        showToast('✓ 设置已保存', 'success');
      });
    };

    // ----------------------------------------------------------------
    //  UI: 预览对话框
    // ----------------------------------------------------------------
    const showPreviewModal = (content, ext, title, onCopy, onDownload) => {
      document.querySelector(`.${p}-overlay`)?.remove();
      const previewText = content.substring(0, 20000) + (content.length > 20000 ? '\n\n... (仅显示前 20000 字符)' : '');
      const closeBtn = el('button', { className: `${p}-modal-close` }, createIcon('close'));
      const dlPvBtn  = el('button', { className: `${p}-btn ${p}-btn-secondary`, id: `${p}-pv-dl` }, createIcon('save'), ` 下载 .${ext}`);
      const cpPvBtn  = el('button', { className: `${p}-btn ${p}-btn-primary`, id: `${p}-pv-copy` }, createIcon('copy'), ' 复制全部');

      const overlay = el('div', { className: `${p}-overlay`, ...(uiAttributes || {}), dataset: { theme: resolveTheme() } },
        el('div', { className: `${p}-modal`, style: { maxWidth: '720px' } },
          el('div', { className: `${p}-modal-header` },
            el('span', null, '👁 预览导出内容'),
            closeBtn,
          ),
          el('div', { className: `${p}-modal-body` },
            el('div', { className: `${p}-preview` }, previewText),
          ),
          el('div', { className: `${p}-modal-footer` }, dlPvBtn, cpPvBtn),
        ),
      );
      document.body.appendChild(overlay);

      const close = () => {
        overlay.remove();
        applyToolbarState();
        if (!isPointerInside && !isFocusInside) scheduleAutoHide();
      };
      closeBtn.addEventListener('click', close);
      overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

      cpPvBtn.addEventListener('click', async () => {
        const ok = await copyToClipboard(content);
        if (ok) { showToast('✓ 已复制到剪贴板', 'success'); close(); if (onCopy) onCopy(); }
        else showToast('复制失败', 'error');
      });
      dlPvBtn.addEventListener('click', () => {
        downloadFile(buildFilename(ext, title), content);
        showToast(`✓ 已下载 .${ext} 文件`, 'success');
        close();
        if (onDownload) onDownload();
      });
    };

    // ----------------------------------------------------------------
    //  核心: 导出流程
    // ----------------------------------------------------------------
    const exportConversation = async () => {
      if (getSetting('autoScroll')) {
        const sc = adapter.findScrollContainer();
        if (sc) {
          log('Scroll container:', sc.tagName, typeof sc.className === 'string' ? sc.className.slice(0, 80) : '');
          await autoScroll(sc);
          if (postScrollDelay > 0) await sleep(postScrollDelay);
        }
      }
      const exportFormat = getSetting('exportFormat');
      const data = extractAllTurns(exportFormat);
      log(`Extracted ${data.length} turns`);
      if (data.length === 0) throw new Error(emptyTurnsError);
      const title = getTitle(data);
      const result = generateContent(data, title, exportFormat);
      if (!result.content || result.content.length < 10) throw new Error('提取的内容为空');
      return { ...result, title, turnCount: data.length };
    };

    // ----------------------------------------------------------------
    //  事件处理
    // ----------------------------------------------------------------
    const handleCopy = async () => {
      if (isDisabledRoute()) return;
      busyCount++;
      applyToolbarState();
      setBtnLoading(copyBtn, true);
      try {
        const { content, ext, title, turnCount } = await exportConversation();

        if (getSetting('showPreview')) {
          setBtnLoading(copyBtn, false, 'copy', 'Copy');
          showPreviewModal(content, ext, title, null, null);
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
        busyCount = Math.max(0, busyCount - 1);
        setBtnLoading(copyBtn, false, 'copy', 'Copy');
        applyToolbarState();
        if (!isPointerInside && !isFocusInside) scheduleAutoHide();
      }
    };

    const handleDownload = async () => {
      if (isDisabledRoute()) return;
      busyCount++;
      applyToolbarState();
      setBtnLoading(dlBtn, true);
      try {
        const { content, ext, mime, title, turnCount } = await exportConversation();

        if (getSetting('showPreview')) {
          setBtnLoading(dlBtn, false, 'save', 'Save');
          showPreviewModal(content, ext, title, null, null);
          return;
        }

        const filename = buildFilename(ext, title);
        downloadFile(filename, content, mime);
        showToast(`✓ 已下载: ${filename} (${turnCount} 组对话)`, 'success', 3500);
      } catch (err) {
        warn('Download failed:', err);
        showToast(err.message || '下载失败', 'error');
      } finally {
        busyCount = Math.max(0, busyCount - 1);
        setBtnLoading(dlBtn, false, 'save', 'Save');
        applyToolbarState();
        if (!isPointerInside && !isFocusInside) scheduleAutoHide();
      }
    };

    const handlePreview = async () => {
      if (isDisabledRoute()) return;
      showToast('⏳ 正在生成预览...', 'info', 1500);
      try {
        const { content, ext, title } = await exportConversation();
        showPreviewModal(content, ext, title, null, null);
      } catch (err) {
        showToast(err.message || '预览失败', 'error');
      }
    };

    // ----------------------------------------------------------------
    //  键盘快捷键
    // ----------------------------------------------------------------
    const onKeyDown = (e) => {
      if (isDisabledRoute()) return;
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

    // ----------------------------------------------------------------
    //  路由同步与初始化
    // ----------------------------------------------------------------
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
        copyBtn = null; dlBtn = null; formatSelect = null;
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
          copyBtn = null; dlBtn = null; formatSelect = null;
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
      const wrapKey = `__${p}HistoryWrapped`;
      try {
        const hist = pageWin.history;
        if (!hist) return;
        for (const method of ['pushState', 'replaceState']) {
          try {
            const orig = hist[method];
            if (typeof orig !== 'function' || orig[wrapKey]) continue;
            const wrapped = function (...args) {
              const res = orig.apply(this, args);
              try { onRouteChange(); } catch { /* ignore */ }
              return res;
            };
            wrapped[wrapKey] = true;
            hist[method] = wrapped;
          } catch { /* read-only history method */ }
        }
      } catch { /* read-only history in restricted host environments */ }
    };

    const init = () => {
      if (initialized) return;
      initialized = true;
      log(`Initializing v${version}...`);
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
  };

  globalThis[CORE_KEY] = {
    mount,
    cleanNBSP,
    stripCites,
    cleanupMD,
  };
})();
