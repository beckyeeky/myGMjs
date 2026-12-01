import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number.parseInt(process.env.PORT || '8787', 10);
const IGNORED_DIRS = new Set(['.git', 'node_modules', 'tests', 'scripts', 'archive']);
const COPIED_META_KEYS = new Set([
  'match',
  'include',
  'exclude',
  'grant',
  'connect',
  'run-at',
  'noframes',
]);
const REPO_DIST_RAW_RE =
  /^https:\/\/raw\.githubusercontent\.com\/beckyeeky\/myGMjs\/main\/(dist\/.+)$/;

const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  Pragma: 'no-cache',
  Expires: '0',
};

/** Recursively discover all *.user.js files under the repository root. */
function discoverScripts(dir = ROOT_DIR, results = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      discoverScripts(path.join(dir, entry.name), results);
    } else if (entry.isFile() && entry.name.endsWith('.user.js')) {
      const fullPath = path.join(dir, entry.name);
      const relPath = path.relative(ROOT_DIR, fullPath).split(path.sep).join('/');
      results.push({ fullPath, relPath });
    }
  }
  return results.sort((a, b) => a.relPath.localeCompare(b.relPath));
}

/** Parse ==UserScript== metadata entries in declaration order. */
function parseUserScriptMeta(source) {
  const match = source.match(/\/\/\s*==UserScript==\r?\n([\s\S]*?)\r?\n\/\/\s*==\/UserScript==/);
  const entries = [];
  const byKey = new Map();
  if (!match) return { entries, byKey };

  for (const rawLine of match[1].split(/\r?\n/)) {
    const lineMatch = rawLine.match(/^\s*\/\/\s*@(\S+)(?:\s+(.*))?$/);
    if (!lineMatch) continue;
    const key = lineMatch[1].trim();
    const value = (lineMatch[2] ?? '').trim();
    entries.push({ key, value });
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(value);
  }
  return { entries, byKey };
}

function encodeRelPath(relPath) {
  return relPath.split('/').map(encodeURIComponent).join('/');
}

/** Resolve a URL path segment strictly inside ROOT_DIR without traversal. */
function resolveSafePath(encodedRelPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(encodedRelPath);
  } catch {
    return null;
  }
  if (!decoded || decoded.includes('\0') || decoded.includes('\\')) return null;
  const segments = decoded.split('/');
  if (segments.some((s) => !s || s === '.' || s === '..')) return null;

  const resolved = path.resolve(ROOT_DIR, ...segments);
  const rel = path.relative(ROOT_DIR, resolved);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null;

  const normalizedRel = rel.split(path.sep).join('/');
  const firstSegment = normalizedRel.split('/')[0];
  if (IGNORED_DIRS.has(firstSegment)) return null;
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) return null;

  return { fullPath: resolved, relPath: normalizedRel };
}

function isAllowedRawFile(relPath) {
  return relPath.endsWith('.user.js') || (relPath.startsWith('dist/') && relPath.endsWith('.js'));
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function formatMetaLine(key, value) {
  const paddedKey = `@${key}`.padEnd(13, ' ');
  return value ? `// ${paddedKey}${value}` : `// @${key}`;
}

/** Generate a Tampermonkey [DEV] wrapper script that @require's the local file. */
function buildDevWrapper(relPath, source, baseUrl) {
  const { entries, byKey } = parseUserScriptMeta(source);
  const name = byKey.get('name')?.[0] || path.basename(relPath, '.user.js');
  const version = byKey.get('version')?.[0] || '0.0.0';

  const lines = [
    '// ==UserScript==',
    formatMetaLine('name', `[DEV] ${name}`),
    formatMetaLine('namespace', `mygmjs-dev/${relPath}`),
    formatMetaLine('version', `${version}-dev`),
    formatMetaLine('description', `[DEV wrapper] Loads ${relPath} from local dev server`),
  ];

  for (const { key, value } of entries) {
    if (COPIED_META_KEYS.has(key)) {
      lines.push(formatMetaLine(key, value));
    } else if (key === 'require' && value) {
      const distMatch = value.match(REPO_DIST_RAW_RE);
      const reqUrl = distMatch ? `${baseUrl}/raw/${distMatch[1]}` : value;
      lines.push(formatMetaLine('require', reqUrl));
    }
  }

  lines.push(formatMetaLine('require', `${baseUrl}/raw/${encodeRelPath(relPath)}`));
  lines.push('// ==/UserScript==');
  lines.push('');
  lines.push(`// [DEV] Source loaded via @require from ${baseUrl}/raw/${encodeRelPath(relPath)}`);
  lines.push('');
  return lines.join('\n');
}

function renderDashboard(baseUrl) {
  const scripts = discoverScripts();
  const rows = scripts
    .map(({ fullPath, relPath }) => {
      const source = fs.readFileSync(fullPath, 'utf8');
      const { byKey } = parseUserScriptMeta(source);
      const name = byKey.get('name')?.[0] || relPath;
      const version = byKey.get('version')?.[0] || '-';
      const matches = [...(byKey.get('match') || []), ...(byKey.get('include') || [])];
      const grants = byKey.get('grant') || ['none'];
      const encoded = encodeRelPath(relPath);
      const devUrl = `/dev/${encoded}.dev.user.js`;
      const rawUrl = `/raw/${encoded}`;

      return `
        <tr>
          <td>
            <div class="name">${escapeHtml(name)}</div>
            <div class="path"><code>${escapeHtml(relPath)}</code></div>
          </td>
          <td><code>${escapeHtml(version)}</code></td>
          <td><code>${escapeHtml(matches.slice(0, 3).join(', '))}${matches.length > 3 ? ` (+${matches.length - 3})` : ''}</code></td>
          <td><code>${escapeHtml(grants.join(', '))}</code></td>
          <td class="actions">
            <a class="btn primary" href="${devUrl}">Install [DEV]</a>
            <a class="btn" href="${rawUrl}">Raw Source</a>
          </td>
        </tr>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>myGMjs Local Dev Server</title>
  <style>
    :root { color-scheme: light dark; font-family: system-ui, -apple-system, sans-serif; }
    body { max-width: 1120px; margin: 24px auto; padding: 0 16px; line-height: 1.5; }
    h1 { margin-bottom: 8px; }
    .tips { padding: 12px 16px; border: 1px solid #8884; border-radius: 8px; margin-bottom: 20px; background: #8881; }
    .tips ol { margin: 8px 0 0 20px; padding: 0; }
    table { width: 100%; border-collapse: collapse; font-size: 14px; }
    th, td { border-bottom: 1px solid #8883; padding: 10px 8px; text-align: left; vertical-align: top; }
    .name { font-weight: 600; }
    .path { font-size: 12px; opacity: 0.75; margin-top: 2px; }
    .actions { white-space: nowrap; }
    .btn { display: inline-block; padding: 4px 10px; border-radius: 6px; border: 1px solid #8886; text-decoration: none; color: inherit; font-size: 13px; margin-right: 6px; }
    .btn.primary { background: #1d9bf0; border-color: #1d9bf0; color: #fff; }
  </style>
</head>
<body>
  <h1>myGMjs Local Dev Server</h1>
  <p>Base URL: <code>${escapeHtml(baseUrl)}</code> · Discovered ${scripts.length} scripts · <code>Cache-Control: no-store</code></p>
  <div class="tips">
    <strong>Firefox + Tampermonkey 热更新设置：</strong>
    <ol>
      <li>在 Tampermonkey 设置 → 外部（Externals）中，将 <code>更新间隔 (Update Interval)</code> 设为 <code>总是 (Always)</code>（需将配置模式调为高级/Advanced）。</li>
      <li>点击下方的 <strong>Install [DEV]</strong> 安装带 <code>[DEV]</code> 前缀的调试壳脚本。</li>
      <li>调试期间请在 Tampermonkey 中<strong>暂时禁用同名正式版脚本</strong>，避免与 <code>[DEV]</code> 同时运行冲突。</li>
      <li>修改本地文件并保存后，直接刷新目标网页即可拉取最新代码（Violentmonkey 用户可点 <strong>Raw Source</strong> 安装后开启“跟踪外部编辑”）。</li>
    </ol>
  </div>
  <table>
    <thead>
      <tr>
        <th>Script</th>
        <th>Version</th>
        <th>Sites</th>
        <th>@grant</th>
        <th>Install / Inspect</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
</body>
</html>`;
}

function send(res, status, contentType, body) {
  res.writeHead(status, {
    ...NO_CACHE_HEADERS,
    'Content-Type': contentType,
  });
  res.end(body);
}

export function createDevServer() {
  return http.createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      send(res, 405, 'text/plain; charset=utf-8', 'Method Not Allowed\n');
      return;
    }

    const reqHost = req.headers.host || `${HOST}:${PORT}`;
    const baseUrl = `http://${reqHost}`;
    const pathname = new URL(req.url || '/', baseUrl).pathname;

    if (pathname === '/' || pathname === '/index.html') {
      const html = renderDashboard(baseUrl);
      send(res, 200, 'text/html; charset=utf-8', req.method === 'HEAD' ? '' : html);
      return;
    }

    if (pathname.startsWith('/raw/')) {
      const target = resolveSafePath(pathname.slice('/raw/'.length));
      if (!target) {
        send(res, 403, 'text/plain; charset=utf-8', 'Forbidden or Not Found\n');
        return;
      }
      if (!isAllowedRawFile(target.relPath)) {
        send(res, 403, 'text/plain; charset=utf-8', 'Only *.user.js and dist/*.js may be served\n');
        return;
      }
      const code = fs.readFileSync(target.fullPath, 'utf8');
      send(
        res,
        200,
        'application/javascript; charset=utf-8',
        req.method === 'HEAD' ? '' : code,
      );
      return;
    }

    if (pathname.startsWith('/dev/') && pathname.endsWith('.dev.user.js')) {
      const encodedRel = pathname.slice('/dev/'.length, -'.dev.user.js'.length);
      const target = resolveSafePath(encodedRel);
      if (!target || !target.relPath.endsWith('.user.js')) {
        send(res, 404, 'text/plain; charset=utf-8', 'Userscript Not Found\n');
        return;
      }
      const source = fs.readFileSync(target.fullPath, 'utf8');
      const wrapper = buildDevWrapper(target.relPath, source, baseUrl);
      send(
        res,
        200,
        'application/javascript; charset=utf-8',
        req.method === 'HEAD' ? '' : wrapper,
      );
      return;
    }

    send(res, 404, 'text/plain; charset=utf-8', 'Not Found\n');
  });
}

const isEntrypoint =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntrypoint) {
  const server = createDevServer();
  server.listen(PORT, HOST, () => {
    console.log(`myGMjs dev server listening on http://${HOST}:${PORT}/`);
    console.log(`Root directory: ${ROOT_DIR}`);
  });
}
