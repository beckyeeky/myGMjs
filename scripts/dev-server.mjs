import crypto from 'node:crypto';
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
const RUN_AT_ORDER = ['document-start', 'document-body', 'document-end', 'document-idle'];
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

/** Resolve an already-decoded relative path strictly inside ROOT_DIR without traversal. */
function resolveSafeRelPath(decoded) {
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

/** Resolve a URL path segment strictly inside ROOT_DIR without traversal. */
function resolveSafePath(encodedRelPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(encodedRelPath);
  } catch {
    return null;
  }
  return resolveSafeRelPath(decoded);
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

function unique(values) {
  const seen = new Set();
  const out = [];
  for (const v of values) {
    if (seen.has(v)) continue;
    seen.add(v);
    out.push(v);
  }
  return out;
}

function earliestRunAt(metas) {
  let bestIdx = RUN_AT_ORDER.length - 1;
  let found = false;
  for (const meta of metas) {
    const idx = RUN_AT_ORDER.indexOf(meta.runAt);
    if (idx !== -1 && idx < bestIdx) {
      bestIdx = idx;
      found = true;
    }
  }
  return found ? RUN_AT_ORDER[bestIdx] : 'document-end';
}

function resolveScriptMeta(target) {
  const source = fs.readFileSync(target.fullPath, 'utf8');
  const { byKey } = parseUserScriptMeta(source);
  const name = byKey.get('name')?.[0] || path.basename(target.relPath, '.user.js');
  const version = byKey.get('version')?.[0] || '0.0.0';
  const matches = byKey.get('match') || [];
  const includes = byKey.get('include') || [];
  const excludes = byKey.get('exclude') || [];
  const grants = byKey.get('grant') || [];
  const connects = byKey.get('connect') || [];
  const runAt = byKey.get('run-at')?.[0] || 'document-end';
  const noframes = byKey.has('noframes');

  const localRequires = [];
  const externalRequires = [];
  for (const reqUrl of byKey.get('require') || []) {
    if (!reqUrl) continue;
    const distMatch = reqUrl.match(REPO_DIST_RAW_RE);
    if (distMatch) {
      const depTarget = resolveSafeRelPath(distMatch[1]);
      if (depTarget && isAllowedRawFile(depTarget.relPath)) {
        localRequires.push(depTarget);
        continue;
      }
    }
    externalRequires.push(reqUrl);
  }

  return {
    fullPath: target.fullPath,
    relPath: target.relPath,
    source,
    name,
    version,
    matches,
    includes,
    excludes,
    grants,
    connects,
    runAt,
    noframes,
    localRequires,
    externalRequires,
  };
}

function parseSelectedScripts(searchParams) {
  const rawList = [...searchParams.getAll('s')];
  const fallback = searchParams.get('scripts');
  if (fallback) {
    for (const part of fallback.split(',')) {
      rawList.push(part);
    }
  }

  const cleaned = rawList.map((item) => item.trim()).filter(Boolean);
  if (cleaned.length === 0) {
    return { targets: [], error: 'No scripts selected', status: 400 };
  }

  const targets = [];
  const seen = new Set();
  for (const rel of cleaned) {
    const target = resolveSafeRelPath(rel);
    if (!target || !target.relPath.endsWith('.user.js')) {
      return {
        targets: [],
        error: `Forbidden or invalid userscript path: ${rel}`,
        status: 403,
      };
    }
    if (seen.has(target.relPath)) continue;
    seen.add(target.relPath);
    targets.push(target);
  }

  return { targets, error: null, status: 200 };
}

function sanitizeSlug(value, fallback = 'custom') {
  const cleaned = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || fallback;
}

function buildBundleQuery(metas, mode, bundleSlug) {
  const parts = metas.map((m) => `s=${encodeURIComponent(m.relPath)}`);
  parts.push(`mode=${encodeURIComponent(mode)}`);
  if (mode === 'bundle' && bundleSlug) {
    parts.push(`bundle=${encodeURIComponent(bundleSlug)}`);
  }
  return parts.join('&');
}

/** Generate a single or multi-script Tampermonkey [DEV] / [DEV Bundle] wrapper. */
export function buildBundleWrapper(targets, baseUrl, options = {}) {
  const mode = options.mode === 'single' ? 'single' : 'bundle';
  const slug = sanitizeSlug(options.slug, 'custom');
  const metas = targets.map(resolveScriptMeta);

  const matches = unique(metas.flatMap((m) => m.matches));
  const includes = unique(metas.flatMap((m) => m.includes));

  let headerExcludes = [];
  if (metas.length === 1) {
    headerExcludes = metas[0].excludes;
  } else if (metas.length > 1 && metas[0].excludes.length > 0) {
    const firstKey = JSON.stringify(metas[0].excludes);
    if (metas.every((m) => JSON.stringify(m.excludes) === firstKey)) {
      headerExcludes = metas[0].excludes;
    }
  }

  const allNoframes = metas.length > 0 && metas.every((m) => m.noframes);
  const nonNoneGrants = unique(
    metas.flatMap((m) => m.grants).filter((g) => g && g !== 'none'),
  );
  const headerGrants =
    nonNoneGrants.length === 0
      ? ['none']
      : unique([...nonNoneGrants, 'unsafeWindow']);
  const connects = unique(metas.flatMap((m) => m.connects));
  const runAt = earliestRunAt(metas);
  const externalRequires = unique(metas.flatMap((m) => m.externalRequires));
  const bundleRequireUrl = `${baseUrl}/bundle.js?${buildBundleQuery(metas, mode, slug)}`;

  const lines = ['// ==UserScript=='];
  if (mode === 'single') {
    const meta = metas[0];
    lines.push(formatMetaLine('name', `[DEV] ${meta.name}`));
    lines.push(formatMetaLine('namespace', `mygmjs-dev/${meta.relPath}`));
    lines.push(formatMetaLine('version', `${meta.version}-dev`));
    lines.push(
      formatMetaLine('description', `[DEV wrapper] Loads ${meta.relPath} from local dev server`),
    );
  } else {
    const bundleTitle = String(options.name || '').trim() || slug;
    lines.push(formatMetaLine('name', `[DEV Bundle] ${bundleTitle}`));
    lines.push(formatMetaLine('namespace', `mygmjs-dev/bundle/${slug}`));
    lines.push(formatMetaLine('version', '1.0.0-dev'));
    lines.push(
      formatMetaLine(
        'description',
        `[DEV bundle] Loads ${metas.length} scripts: ${metas.map((m) => m.relPath).join(', ')}`,
      ),
    );
  }

  for (const m of matches) lines.push(formatMetaLine('match', m));
  for (const inc of includes) lines.push(formatMetaLine('include', inc));
  for (const exc of headerExcludes) lines.push(formatMetaLine('exclude', exc));
  if (allNoframes) lines.push(formatMetaLine('noframes', ''));
  for (const g of headerGrants) lines.push(formatMetaLine('grant', g));
  for (const c of connects) lines.push(formatMetaLine('connect', c));
  lines.push(formatMetaLine('run-at', runAt));
  for (const reqUrl of externalRequires) lines.push(formatMetaLine('require', reqUrl));
  lines.push(formatMetaLine('require', bundleRequireUrl));
  lines.push('// ==/UserScript==');
  lines.push('');
  lines.push(`// [DEV] Source loaded via @require from ${bundleRequireUrl}`);
  lines.push('');
  return lines.join('\n');
}

/** Generate a Tampermonkey [DEV] wrapper script that loads a single local script. */
export function buildDevWrapper(relPath, _source, baseUrl) {
  const target = resolveSafeRelPath(relPath);
  if (!target) {
    throw new Error(`Invalid userscript path: ${relPath}`);
  }
  return buildBundleWrapper([target], baseUrl, { mode: 'single' });
}

function ensureTrailingNewline(code) {
  return code.endsWith('\n') ? code : `${code}\n`;
}

/** Build a single CSP-safe JS payload combining local dist deps, scripts, and mygmjs() console inspector. */
export function buildBundlePayload(targets, options = {}) {
  const mode = options.mode === 'single' ? 'single' : 'bundle';
  const bundleLabel =
    mode === 'single'
      ? targets[0]?.relPath || 'single'
      : String(options.bundle || 'custom').trim() || 'custom';

  const metas = targets.map(resolveScriptMeta);

  const uniqueDeps = [];
  const depIndexByPath = new Map();
  for (const meta of metas) {
    for (const dep of meta.localRequires) {
      if (!depIndexByPath.has(dep.relPath)) {
        depIndexByPath.set(dep.relPath, uniqueDeps.length);
        uniqueDeps.push({
          relPath: dep.relPath,
          source: fs.readFileSync(dep.fullPath, 'utf8'),
        });
      }
    }
  }

  const depFnsCode = uniqueDeps
    .map(
      (dep, idx) =>
        `  // --- dependency: ${dep.relPath} ---\n  function __dep_${idx}() {\n${ensureTrailingNewline(dep.source)}  }`,
    )
    .join('\n\n');

  const scriptFnsCode = metas
    .map(
      (meta, idx) =>
        `  // --- script: ${meta.relPath} (v${meta.version}) ---\n  function __script_${idx}() {\n${ensureTrailingNewline(meta.source)}  }`,
    )
    .join('\n\n');

  const descriptorCode = metas
    .map((meta, idx) =>
      JSON.stringify({
        idx,
        name: meta.name,
        version: meta.version,
        file: meta.relPath,
        runAt: meta.runAt,
        noframes: meta.noframes,
        matches: meta.matches,
        includes: meta.includes,
        excludes: meta.excludes,
        depIdxs: meta.localRequires.map((d) => depIndexByPath.get(d.relPath)),
      }),
    )
    .join(',\n    ');

  const depArrayCode = uniqueDeps.map((_, idx) => `__dep_${idx}`).join(', ');
  const scriptArrayCode = metas.map((_, idx) => `__script_${idx}`).join(', ');

  return `// myGMjs Dev Bundle Payload (${mode}: ${bundleLabel})
(() => {
  'use strict';

  const MODE = ${JSON.stringify(mode)};
  const BUNDLE_LABEL = ${JSON.stringify(bundleLabel)};
  const ENTRIES_KEY = '__myGMjsDevEntries';

  const pageWin = (typeof unsafeWindow === 'object' && unsafeWindow) ? unsafeWindow : window;
  const useXray =
    pageWin !== window &&
    typeof exportFunction === 'function' &&
    typeof cloneInto === 'function';

  function toPage(value) {
    return useXray ? cloneInto(value, pageWin) : value;
  }

  function getTargetConsole() {
    try {
      if (pageWin && pageWin.console && typeof pageWin.console.table === 'function') {
        return pageWin.console;
      }
    } catch (_) {}
    return console;
  }

  let entries = pageWin[ENTRIES_KEY];
  if (!entries) {
    entries = toPage([]);
    pageWin[ENTRIES_KEY] = entries;
  }

  function upsertEntry(record) {
    const next = toPage({
      name: String(record.name || ''),
      version: String(record.version || ''),
      file: String(record.file || ''),
      status: String(record.status || ''),
      runAt: String(record.runAt || ''),
      mode: String(record.mode || ''),
      bundle: String(record.bundle || ''),
      loadedAt: String(record.loadedAt || ''),
      durationMs: Number(record.durationMs || 0),
      error: String(record.error || ''),
    });
    for (let i = 0; i < entries.length; i += 1) {
      const existing = entries[i];
      if (
        existing &&
        existing.file === record.file &&
        existing.mode === record.mode &&
        existing.bundle === record.bundle
      ) {
        entries.splice(i, 1, next);
        return;
      }
    }
    entries.push(next);
  }

  function readRows(includeSkipped) {
    const all = [];
    for (let i = 0; i < entries.length; i += 1) {
      const e = entries[i];
      if (!e) continue;
      all.push({
        name: String(e.name || ''),
        version: String(e.version || ''),
        file: String(e.file || ''),
        status: String(e.status || ''),
        runAt: String(e.runAt || ''),
        mode: String(e.mode || ''),
        bundle: String(e.bundle || ''),
        loadedAt: String(e.loadedAt || ''),
        durationMs: Number(e.durationMs || 0),
        error: String(e.error || ''),
      });
    }
    if (includeSkipped) return all;
    const active = all.filter((r) => r.status !== 'skipped');
    return active.length > 0 ? active : all;
  }

  function formatSummaryRows(rows) {
    return rows.map((r) => ({
      file: r.file,
      version: r.version,
      status: r.status,
      runAt: r.runAt,
      mode: r.mode,
      bundle: r.bundle,
      durationMs: r.durationMs,
      error: r.error,
    }));
  }

  function installConsoleApi() {
    if (typeof pageWin.mygmjs === 'function') return;

    const apiMain = function mygmjs(includeSkipped) {
      const rows = readRows(Boolean(includeSkipped));
      const c = getTargetConsole();
      const loadedCount = rows.filter((r) => r.status === 'loaded').length;
      c.info('[myGMjs Dev] ' + loadedCount + '/' + rows.length + ' script(s) shown' + (includeSkipped ? ' (including skipped)' : ''));
      if (rows.length > 0 && typeof c.table === 'function') {
        c.table(toPage(formatSummaryRows(rows)));
      }
      return toPage(rows);
    };

    const apiAll = function all() {
      return apiMain(true);
    };

    const apiVersions = function versions(includeSkipped) {
      const rows = readRows(Boolean(includeSkipped));
      const map = {};
      for (const r of rows) {
        map[r.file] = r.version;
      }
      const c = getTargetConsole();
      if (typeof c.table === 'function') {
        c.table(toPage(rows.map((r) => ({ file: r.file, version: r.version, status: r.status }))));
      }
      return toPage(map);
    };

    const apiHelp = function help() {
      const c = getTargetConsole();
      const msg = [
        '[myGMjs Dev Console Commands]',
        '  mygmjs()          - Show active/loaded scripts and versions (console.table)',
        '  mygmjs.ls()       - Alias for mygmjs()',
        '  mygmjs.all()      - Include scripts skipped by @match/@exclude on this URL',
        '  mygmjs.versions() - Return { [file]: version } map',
        '  mygmjs.help()     - Show this help',
      ].join('\\n');
      c.info(msg);
      return msg;
    };

    if (useXray) {
      exportFunction(apiMain, pageWin, { defineAs: 'mygmjs' });
      const target = pageWin.mygmjs;
      exportFunction(apiMain, target, { defineAs: 'ls' });
      exportFunction(apiMain, target, { defineAs: 'list' });
      exportFunction(apiAll, target, { defineAs: 'all' });
      exportFunction(apiVersions, target, { defineAs: 'versions' });
      exportFunction(apiHelp, target, { defineAs: 'help' });
    } else {
      apiMain.ls = apiMain;
      apiMain.list = apiMain;
      apiMain.all = apiAll;
      apiMain.versions = apiVersions;
      apiMain.help = apiHelp;
      pageWin.mygmjs = apiMain;
    }
  }

  function escapeRegex(str) {
    return str.replace(/[.*+?^\${}()|[\\]\\\\]/g, '\\\\$&');
  }

  function globToRegExp(pattern) {
    return new RegExp('^' + pattern.split('*').map(escapeRegex).join('.*') + '$');
  }

  function compileIncludePattern(pattern) {
    if (pattern.length >= 2 && pattern.startsWith('/') && pattern.endsWith('/')) {
      try {
        return new RegExp(pattern.slice(1, -1));
      } catch (_) {
        return null;
      }
    }
    return globToRegExp(pattern);
  }

  function matchPatternMatches(pattern, href) {
    if (pattern === '<all_urls>') {
      return /^(?:https?|file|ftp):\\/\\//.test(href);
    }
    const m = pattern.match(/^([^:]+):\\/\\/([^/]+)(\\/.*)$/);
    if (!m) return false;

    let urlObj;
    try {
      urlObj = new URL(href);
    } catch (_) {
      return false;
    }

    const schemePat = m[1];
    const hostPat = m[2];
    const pathPat = m[3];

    const protocol = urlObj.protocol.slice(0, -1);
    if (schemePat === '*') {
      if (protocol !== 'http' && protocol !== 'https') return false;
    } else if (protocol !== schemePat) {
      return false;
    }

    if (hostPat !== '*') {
      if (hostPat.startsWith('*.')) {
        const domain = hostPat.slice(2);
        const hostRegex = new RegExp('^(?:[^/]+\\\\.)?' + escapeRegex(domain) + '$');
        if (!hostRegex.test(urlObj.hostname)) return false;
      } else if (urlObj.hostname !== hostPat) {
        return false;
      }
    }

    const pathWithSearch = urlObj.pathname + urlObj.search;
    return globToRegExp(pathPat).test(pathWithSearch);
  }

  function matchesUrl(meta, href) {
    if (meta.noframes) {
      try {
        if (window.top !== window.self) return false;
      } catch (_) {
        return false;
      }
    }

    for (const exc of meta.excludes) {
      const re = compileIncludePattern(exc);
      if (re && re.test(href)) return false;
    }

    if (meta.matches.length === 0 && meta.includes.length === 0) {
      return true;
    }

    for (const mat of meta.matches) {
      if (matchPatternMatches(mat, href)) return true;
    }
    for (const inc of meta.includes) {
      const re = compileIncludePattern(inc);
      if (re && re.test(href)) return true;
    }
    return false;
  }

  function scheduleRunAt(runAt, fn) {
    if (runAt === 'document-start') {
      fn();
      return;
    }
    if (runAt === 'document-body') {
      if (document.body) {
        fn();
      } else {
        document.addEventListener('DOMContentLoaded', fn, { once: true });
      }
      return;
    }
    if (runAt === 'document-idle') {
      if (document.readyState !== 'loading') {
        setTimeout(fn, 0);
      } else {
        document.addEventListener('DOMContentLoaded', () => setTimeout(fn, 0), { once: true });
      }
      return;
    }
    if (document.readyState !== 'loading') {
      fn();
    } else {
      document.addEventListener('DOMContentLoaded', fn, { once: true });
    }
  }

  installConsoleApi();

${depFnsCode ? `${depFnsCode}\n\n` : ''}${scriptFnsCode}

  const DEPS = [${depArrayCode}];
  const SCRIPTS = [${scriptArrayCode}];
  const METAS = [
    ${descriptorCode}
  ];
  const depDone = new Array(DEPS.length).fill(false);

  const href = String(location.href);
  let matchedCount = 0;

  for (const meta of METAS) {
    if (!matchesUrl(meta, href)) {
      upsertEntry({
        name: meta.name,
        version: meta.version,
        file: meta.file,
        status: 'skipped',
        runAt: meta.runAt,
        mode: MODE,
        bundle: BUNDLE_LABEL,
        loadedAt: '',
        durationMs: 0,
        error: '',
      });
      continue;
    }

    matchedCount += 1;
    upsertEntry({
      name: meta.name,
      version: meta.version,
      file: meta.file,
      status: 'pending',
      runAt: meta.runAt,
      mode: MODE,
      bundle: BUNDLE_LABEL,
      loadedAt: '',
      durationMs: 0,
      error: '',
    });

    scheduleRunAt(meta.runAt, () => {
      const t0 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
      try {
        for (const depIdx of meta.depIdxs) {
          if (!depDone[depIdx]) {
            depDone[depIdx] = true;
            DEPS[depIdx]();
          }
        }
        SCRIPTS[meta.idx]();
        const t1 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
        upsertEntry({
          name: meta.name,
          version: meta.version,
          file: meta.file,
          status: 'loaded',
          runAt: meta.runAt,
          mode: MODE,
          bundle: BUNDLE_LABEL,
          loadedAt: new Date().toISOString(),
          durationMs: Math.round((t1 - t0) * 100) / 100,
          error: '',
        });
      } catch (err) {
        const t1 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
        const msg = err && err.message ? String(err.message) : String(err);
        upsertEntry({
          name: meta.name,
          version: meta.version,
          file: meta.file,
          status: 'error',
          runAt: meta.runAt,
          mode: MODE,
          bundle: BUNDLE_LABEL,
          loadedAt: new Date().toISOString(),
          durationMs: Math.round((t1 - t0) * 100) / 100,
          error: msg,
        });
        getTargetConsole().error('[myGMjs Dev] Failed to run ' + meta.file + ':', err);
      }
    });
  }

  getTargetConsole().info(
    '[myGMjs Dev] ' +
      MODE +
      ' (' +
      BUNDLE_LABEL +
      '): ' +
      matchedCount +
      '/' +
      METAS.length +
      ' matched on ' +
      location.hostname +
      ' — type mygmjs() in Console to inspect.',
  );
})();
`;
}

function renderDashboard(baseUrl) {
  const scripts = discoverScripts();
  const scriptMetaList = [];
  const rows = scripts
    .map(({ fullPath, relPath }) => {
      const source = fs.readFileSync(fullPath, 'utf8');
      const { byKey } = parseUserScriptMeta(source);
      const name = byKey.get('name')?.[0] || relPath;
      const version = byKey.get('version')?.[0] || '-';
      const matches = [...(byKey.get('match') || []), ...(byKey.get('include') || [])];
      const grants = byKey.get('grant') || ['none'];
      const hasGmGrant = grants.some((g) => g && g !== 'none');
      const encoded = encodeRelPath(relPath);
      const devUrl = `/dev/${encoded}.dev.user.js`;
      const rawUrl = `/raw/${encoded}`;

      scriptMetaList.push({
        relPath,
        name,
        version,
        hasGmGrant,
      });

      return `
        <tr>
          <td class="col-check">
            <input type="checkbox" class="script-check" value="${escapeHtml(relPath)}" data-has-gm="${hasGmGrant ? '1' : '0'}" aria-label="Select ${escapeHtml(relPath)}" />
          </td>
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

  const safeScriptMetaJson = JSON.stringify(scriptMetaList).replaceAll('<', '\\u003c');

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>myGMjs Local Dev Server</title>
  <style>
    :root { color-scheme: light dark; font-family: system-ui, -apple-system, sans-serif; }
    body { max-width: 1160px; margin: 24px auto; padding: 0 16px; line-height: 1.5; }
    h1 { margin-bottom: 8px; }
    .tips, .bundle-box { padding: 14px 16px; border: 1px solid #8884; border-radius: 8px; margin-bottom: 18px; background: #8881; }
    .tips ol { margin: 8px 0 0 20px; padding: 0; }
    .bundle-header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 10px; }
    .bundle-presets { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
    .bundle-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
    .bundle-controls input[type="text"] { padding: 6px 10px; border-radius: 6px; border: 1px solid #8886; min-width: 220px; font-size: 13px; background: transparent; color: inherit; }
    .bundle-warn { margin-top: 10px; padding: 10px 12px; border-radius: 6px; border: 1px solid #d9770688; background: #d977061f; font-size: 13px; display: none; }
    .bundle-warn.visible { display: block; }
    table { width: 100%; border-collapse: collapse; font-size: 14px; }
    th, td { border-bottom: 1px solid #8883; padding: 10px 8px; text-align: left; vertical-align: top; }
    .col-check { width: 32px; text-align: center; }
    .name { font-weight: 600; }
    .path { font-size: 12px; opacity: 0.75; margin-top: 2px; }
    .actions { white-space: nowrap; }
    .btn { display: inline-block; padding: 5px 10px; border-radius: 6px; border: 1px solid #8886; text-decoration: none; color: inherit; font-size: 13px; margin-right: 6px; cursor: pointer; background: transparent; }
    .btn.primary { background: #1d9bf0; border-color: #1d9bf0; color: #fff; }
    .btn.disabled { opacity: 0.5; pointer-events: none; }
    .muted { font-size: 13px; opacity: 0.8; }
  </style>
</head>
<body>
  <h1>myGMjs Local Dev Server</h1>
  <p>Base URL: <code>${escapeHtml(baseUrl)}</code> · Discovered ${scripts.length} scripts · <code>ETag + 304</code> fast reload</p>

  <div class="tips">
    <strong>Firefox + Tampermonkey 热更新 &amp; 合并加载说明：</strong>
    <ol>
      <li>在 Tampermonkey 设置 → 外部（Externals）中，将 <code>更新间隔 (Update Interval)</code> 设为 <code>总是 (Always)</code>（需将配置模式调为高级/Advanced）。</li>
      <li>需要同时调试多个脚本时，可在下方 <strong>Bundle Builder</strong> 勾选多个脚本（或点预设组合），点击 <strong>Install [DEV Bundle]</strong> 安装单个合并调试脚本；单次请求拉取全部代码 + <code>ETag / 304</code> 缓存校验，减少启动耗时与反复开关。</li>
      <li>调试期间请在 Tampermonkey 中<strong>暂时禁用同名正式版脚本</strong>，避免与 <code>[DEV]</code> / <code>[DEV Bundle]</code> 冲突。</li>
      <li>打开目标网页的 DevTools 控制台（Console），输入 <code>mygmjs()</code> 查看已加载脚本与实时版本号；也支持 <code>mygmjs.all()</code>、<code>mygmjs.versions()</code>、<code>mygmjs.help()</code>。</li>
    </ol>
  </div>

  <div class="bundle-box">
    <div class="bundle-header">
      <strong>Bundle Builder（一次安装 / 单请求嵌套加载多个脚本）</strong>
      <span class="muted" id="bundle-count">已选择 0 个脚本</span>
    </div>
    <div class="bundle-presets">
      <button type="button" class="btn" id="preset-x">X 套件（Suite + Waterfall + Orig Images）</button>
      <button type="button" class="btn" id="preset-ai">AI 聊天导出（Gemini + Grok）</button>
      <button type="button" class="btn" id="preset-all">全选</button>
      <button type="button" class="btn" id="preset-clear">清空</button>
    </div>
    <div class="bundle-controls">
      <label for="bundle-name">Bundle 名称：</label>
      <input type="text" id="bundle-name" value="x-suite" placeholder="例如 x-suite" />
      <a class="btn primary disabled" id="install-bundle-btn" href="#">Install [DEV Bundle]</a>
      <a class="btn disabled" id="inspect-bundle-btn" href="#" target="_blank">Inspect /bundle.js</a>
    </div>
    <div class="bundle-warn" id="bundle-xray-warn">
      提示：检测到同时勾选了依赖 <code>@grant none</code> 主世界运行（直接 hook 页面 <code>fetch</code>/<code>XHR</code> 或 <code>Element.prototype.setAttribute</code>）的脚本（如 <code>X Grok Visible Translator Patch.user.js</code>、<code>X Minimal Reading Mode.user.js</code>）与需要 <code>@grant GM_*</code> 沙箱权限的脚本。合并为同一 Bundle 后会升级为沙箱模式并开启 <code>unsafeWindow</code>，在 Firefox Xray 下可能导致主世界 hook 失效；建议将这些 <code>@grant none</code> 脚本单独安装为独立 <code>[DEV]</code> 脚本（仍会自动汇总到 <code>mygmjs()</code>）。
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th class="col-check"><input type="checkbox" id="check-all-box" aria-label="Select all scripts" /></th>
        <th>Script</th>
        <th>Version</th>
        <th>Sites</th>
        <th>@grant</th>
        <th>Install / Inspect</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>

  <script>
    (() => {
      const SCRIPT_METAS = ${safeScriptMetaJson};
      const checks = Array.from(document.querySelectorAll('.script-check'));
      const checkAllBox = document.getElementById('check-all-box');
      const countEl = document.getElementById('bundle-count');
      const nameInput = document.getElementById('bundle-name');
      const installBtn = document.getElementById('install-bundle-btn');
      const inspectBtn = document.getElementById('inspect-bundle-btn');
      const warnBox = document.getElementById('bundle-xray-warn');

      const PRESET_X = [
        'X Enhancement Suite.user.js',
        'X Image Waterfall.user.js',
        'Twitter X Original Image Links.user.js',
      ];
      const PRESET_AI = [
        'AI-Chat-Export/gemini-chat-copier.user.js',
        'AI-Chat-Export/grok-chat-copier.user.js',
      ];

      function slugify(text) {
        return (text || '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'custom';
      }

      function updateState() {
        const selected = checks.filter((cb) => cb.checked).map((cb) => cb.value);
        countEl.textContent = '已选择 ' + selected.length + ' 个脚本';
        checkAllBox.checked = checks.length > 0 && selected.length === checks.length;
        checkAllBox.indeterminate = selected.length > 0 && selected.length < checks.length;

        const hasMainWorldHookScript =
          selected.includes('X Grok Visible Translator Patch.user.js') ||
          selected.includes('X Minimal Reading Mode.user.js');
        const hasGmScript = selected.some((rel) => {
          const m = SCRIPT_METAS.find((item) => item.relPath === rel);
          return m && m.hasGmGrant;
        });
        warnBox.classList.toggle('visible', hasMainWorldHookScript && hasGmScript);

        if (selected.length === 0) {
          installBtn.classList.add('disabled');
          inspectBtn.classList.add('disabled');
          installBtn.setAttribute('href', '#');
          inspectBtn.setAttribute('href', '#');
          return;
        }

        const rawName = (nameInput.value || '').trim() || 'custom';
        const slug = slugify(rawName);
        const query = selected.map((rel) => 's=' + encodeURIComponent(rel)).join('&');
        const wrapperUrl = '/bundle/' + encodeURIComponent(slug) + '.dev.user.js?' + query + '&name=' + encodeURIComponent(rawName);
        const payloadUrl = '/bundle.js?' + query + '&mode=bundle&bundle=' + encodeURIComponent(slug);

        installBtn.classList.remove('disabled');
        inspectBtn.classList.remove('disabled');
        installBtn.setAttribute('href', wrapperUrl);
        inspectBtn.setAttribute('href', payloadUrl);
      }

      function applyPreset(list, defaultName) {
        const set = new Set(list);
        for (const cb of checks) {
          cb.checked = set.has(cb.value);
        }
        if (defaultName) nameInput.value = defaultName;
        updateState();
      }

      document.getElementById('preset-x').addEventListener('click', () => applyPreset(PRESET_X, 'x-suite'));
      document.getElementById('preset-ai').addEventListener('click', () => applyPreset(PRESET_AI, 'ai-chat-export'));
      document.getElementById('preset-all').addEventListener('click', () => applyPreset(checks.map((c) => c.value), 'all-scripts'));
      document.getElementById('preset-clear').addEventListener('click', () => applyPreset([], 'custom'));

      checkAllBox.addEventListener('change', () => {
        for (const cb of checks) cb.checked = checkAllBox.checked;
        updateState();
      });
      for (const cb of checks) cb.addEventListener('change', updateState);
      nameInput.addEventListener('input', updateState);

      updateState();
    })();
  </script>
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

function computeEtag(body) {
  const hash = crypto.createHash('sha1').update(body, 'utf8').digest('hex');
  return `"${hash}"`;
}

function matchesIfNoneMatch(headerValue, etag) {
  if (!headerValue) return false;
  const trimmed = headerValue.trim();
  if (trimmed === '*' || trimmed === etag) return true;
  return trimmed
    .split(',')
    .map((part) => part.trim())
    .includes(etag);
}

function sendWithEtag(req, res, contentType, body) {
  const etag = computeEtag(body);
  if (matchesIfNoneMatch(req.headers['if-none-match'], etag)) {
    res.writeHead(304, {
      'Cache-Control': 'no-cache',
      ETag: etag,
    });
    res.end();
    return;
  }
  res.writeHead(200, {
    'Cache-Control': 'no-cache',
    ETag: etag,
    'Content-Type': contentType,
  });
  res.end(req.method === 'HEAD' ? '' : body);
}

export function createDevServer() {
  return http.createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      send(res, 405, 'text/plain; charset=utf-8', 'Method Not Allowed\n');
      return;
    }

    const reqHost = req.headers.host || `${HOST}:${PORT}`;
    const baseUrl = `http://${reqHost}`;
    const reqUrl = new URL(req.url || '/', baseUrl);
    const pathname = reqUrl.pathname;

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
      sendWithEtag(req, res, 'application/javascript; charset=utf-8', code);
      return;
    }

    if (pathname.startsWith('/dev/') && pathname.endsWith('.dev.user.js')) {
      const encodedRel = pathname.slice('/dev/'.length, -'.dev.user.js'.length);
      const target = resolveSafePath(encodedRel);
      if (!target || !target.relPath.endsWith('.user.js')) {
        send(res, 404, 'text/plain; charset=utf-8', 'Userscript Not Found\n');
        return;
      }
      const wrapper = buildBundleWrapper([target], baseUrl, { mode: 'single' });
      send(
        res,
        200,
        'application/javascript; charset=utf-8',
        req.method === 'HEAD' ? '' : wrapper,
      );
      return;
    }

    if (pathname.startsWith('/bundle/') && pathname.endsWith('.dev.user.js')) {
      const rawSlug = pathname.slice('/bundle/'.length, -'.dev.user.js'.length);
      let decodedSlug = rawSlug;
      try {
        decodedSlug = decodeURIComponent(rawSlug);
      } catch {
        send(res, 400, 'text/plain; charset=utf-8', 'Invalid bundle slug\n');
        return;
      }
      const { targets, error, status } = parseSelectedScripts(reqUrl.searchParams);
      if (error) {
        send(res, status, 'text/plain; charset=utf-8', `${error}\n`);
        return;
      }
      const bundleName = reqUrl.searchParams.get('name') || decodedSlug;
      const wrapper = buildBundleWrapper(targets, baseUrl, {
        mode: 'bundle',
        slug: sanitizeSlug(decodedSlug, 'custom'),
        name: bundleName,
      });
      send(
        res,
        200,
        'application/javascript; charset=utf-8',
        req.method === 'HEAD' ? '' : wrapper,
      );
      return;
    }

    if (pathname === '/bundle.js') {
      const { targets, error, status } = parseSelectedScripts(reqUrl.searchParams);
      if (error) {
        send(res, status, 'text/plain; charset=utf-8', `${error}\n`);
        return;
      }
      const mode = reqUrl.searchParams.get('mode') === 'single' ? 'single' : 'bundle';
      const bundle = reqUrl.searchParams.get('bundle') || '';
      const payload = buildBundlePayload(targets, { mode, bundle });
      sendWithEtag(req, res, 'application/javascript; charset=utf-8', payload);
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
