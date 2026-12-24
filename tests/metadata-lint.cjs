'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT_DIR = path.resolve(__dirname, '..');
const IGNORED_DIRS = new Set(['.git', 'node_modules', 'tests', 'scripts', 'archive']);
const REPO_RAW_BASE = 'https://raw.githubusercontent.com/beckyeeky/myGMjs/main/';
const EXPECTED_SUPPORT_URL = 'https://github.com/beckyeeky/myGMjs/issues';
const ARCHIVED_REPO_RE =
  /https?:\/\/(?:raw\.githubusercontent\.com|github\.com)\/beckyeeky\/(?:AI-Chat-Export|Open-In-Live-Container)(?![A-Za-z0-9_-])/i;

function encodeRelPath(relPath) {
  return relPath.split('/').map(encodeURIComponent).join('/');
}

function discoverActiveScripts(rootDir = ROOT_DIR, dir = rootDir, results = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      discoverActiveScripts(rootDir, path.join(dir, entry.name), results);
    } else if (entry.isFile() && entry.name.endsWith('.user.js')) {
      const fullPath = path.join(dir, entry.name);
      const relPath = path.relative(rootDir, fullPath).split(path.sep).join('/');
      results.push({ fullPath, relPath });
    }
  }
  return results.sort((a, b) => a.relPath.localeCompare(b.relPath));
}

function discoverSubprojectReadmes(rootDir = ROOT_DIR) {
  const scripts = discoverActiveScripts(rootDir);
  const subdirs = new Set();
  for (const script of scripts) {
    const slashIdx = script.relPath.indexOf('/');
    if (slashIdx !== -1) {
      subdirs.add(script.relPath.slice(0, slashIdx));
    }
  }
  const readmes = [];
  for (const subdir of [...subdirs].sort()) {
    const fullPath = path.join(rootDir, subdir, 'README.md');
    if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
      readmes.push({ fullPath, relPath: `${subdir}/README.md` });
    }
  }
  return readmes;
}

function parseUserScriptMeta(source) {
  const match = source.match(/\/\/\s*==UserScript==\r?\n([\s\S]*?)\r?\n\/\/\s*==\/UserScript==/);
  const entries = [];
  const byKey = new Map();
  if (!match) return { found: false, entries, byKey };

  for (const rawLine of match[1].split(/\r?\n/)) {
    const lineMatch = rawLine.match(/^\s*\/\/\s*@(\S+)(?:\s+(.*))?$/);
    if (!lineMatch) continue;
    const key = lineMatch[1].trim();
    const value = (lineMatch[2] ?? '').trim();
    entries.push({ key, value });
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(value);
  }
  return { found: true, entries, byKey };
}

function validateUserScript(relPath, source) {
  const errors = [];
  const meta = parseUserScriptMeta(source);

  if (!meta.found) {
    errors.push(`${relPath}: missing ==UserScript== metadata block`);
    return errors;
  }

  const versions = (meta.byKey.get('version') || []).filter(Boolean);
  if (versions.length === 0) {
    errors.push(`${relPath}: missing @version header`);
  }

  const expectedRawUrl = `${REPO_RAW_BASE}${encodeRelPath(relPath)}`;
  for (const key of ['updateURL', 'downloadURL']) {
    const values = (meta.byKey.get(key) || []).filter(Boolean);
    if (values.length === 0) {
      errors.push(`${relPath}: missing @${key} header (expected ${expectedRawUrl})`);
    } else if (values.length > 1) {
      errors.push(`${relPath}: duplicate @${key} headers found (${values.length})`);
    } else {
      const val = values[0];
      if (!val.endsWith('.user.js')) {
        errors.push(`${relPath}: @${key} must end with .user.js (got ${val})`);
      }
      if (val !== expectedRawUrl) {
        errors.push(`${relPath}: @${key} mismatch (got ${val}, expected ${expectedRawUrl})`);
      }
    }
  }

  const homepageUrls = (meta.byKey.get('homepageURL') || []).filter(Boolean);
  if (homepageUrls.length === 0) {
    errors.push(`${relPath}: missing @homepageURL header`);
  } else if (homepageUrls.length > 1) {
    errors.push(`${relPath}: duplicate @homepageURL headers found (${homepageUrls.length})`);
  } else if (!homepageUrls[0].startsWith('https://')) {
    errors.push(`${relPath}: @homepageURL must use https:// (got ${homepageUrls[0]})`);
  }

  const supportUrls = (meta.byKey.get('supportURL') || []).filter(Boolean);
  if (supportUrls.length === 0) {
    errors.push(`${relPath}: missing @supportURL header (expected ${EXPECTED_SUPPORT_URL})`);
  } else if (supportUrls.length > 1) {
    errors.push(`${relPath}: duplicate @supportURL headers found (${supportUrls.length})`);
  } else if (supportUrls[0] !== EXPECTED_SUPPORT_URL) {
    errors.push(
      `${relPath}: @supportURL mismatch (got ${supportUrls[0]}, expected ${EXPECTED_SUPPORT_URL})`,
    );
  }

  for (const { key, value } of meta.entries) {
    // Preserve @namespace identifiers so script managers keep existing installations/storage.
    if (key === 'namespace') continue;
    const archivedMatch = value.match(ARCHIVED_REPO_RE);
    if (archivedMatch) {
      errors.push(`${relPath}: @${key} points to archived repository URL (${archivedMatch[0]})`);
    }
  }

  return errors;
}

function validateSubprojectReadme(relPath, content) {
  const errors = [];
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const match = lines[i].match(ARCHIVED_REPO_RE);
    if (match) {
      errors.push(`${relPath}:${i + 1}: archived repository URL found (${match[0]})`);
    }
  }
  return errors;
}

test('all active userscripts outside archive/ declare valid metadata headers', () => {
  const scripts = discoverActiveScripts(ROOT_DIR);
  assert.ok(scripts.length >= 17, `Expected at least 17 active scripts, found ${scripts.length}`);
  assert.ok(
    scripts.every((s) => !s.relPath.startsWith('archive/')),
    'archive/ scripts must be excluded from active metadata linting',
  );

  const allErrors = [];
  for (const { fullPath, relPath } of scripts) {
    const source = fs.readFileSync(fullPath, 'utf8');
    allErrors.push(...validateUserScript(relPath, source));
  }

  assert.deepEqual(allErrors, [], `Metadata lint errors:\n${allErrors.join('\n')}`);
});

test('forked scripts preserve required upstream attribution headers', () => {
  const grokPatchSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'X Grok Visible Translator Patch.user.js'),
    'utf8',
  );
  const grokMeta = parseUserScriptMeta(grokPatchSrc);
  assert.deepEqual(grokMeta.byKey.get('homepageURL'), [
    'https://github.com/llpgf/x-grok-visible-translate',
  ]);
  assert.deepEqual(grokMeta.byKey.get('source'), [
    'https://github.com/llpgf/x-grok-visible-translate',
  ]);
  assert.deepEqual(grokMeta.byKey.get('author'), ['llpgf (original); beckyeeky (fork)']);
  assert.deepEqual(grokMeta.byKey.get('license'), ['MIT']);
  assert.deepEqual(grokMeta.byKey.get('supportURL'), [EXPECTED_SUPPORT_URL]);

  const origImgSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'Twitter X Original Image Links.user.js'),
    'utf8',
  );
  const origImgMeta = parseUserScriptMeta(origImgSrc);
  assert.deepEqual(origImgMeta.byKey.get('source'), ['https://greasyfork.org/scripts/376120']);
  assert.deepEqual(origImgMeta.byKey.get('license'), ['AGPL-3.0-or-later']);
  assert.ok(origImgMeta.byKey.get('author')?.[0]?.includes('marp'));

  const minimalSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'X Minimal Reading Mode.user.js'),
    'utf8',
  );
  const minimalMeta = parseUserScriptMeta(minimalSrc);
  assert.deepEqual(minimalMeta.byKey.get('source'), ['https://github.com/os6/x-minimal']);
  assert.deepEqual(minimalMeta.byKey.get('license'), ['GPL-3.0-only']);
  assert.ok(minimalMeta.byKey.get('author')?.[0]?.includes('Cody Collier'));
});

test('subproject README files contain no archived repository links', () => {
  const readmes = discoverSubprojectReadmes(ROOT_DIR);
  const relPaths = readmes.map((r) => r.relPath);
  assert.ok(relPaths.includes('AI-Chat-Export/README.md'));
  assert.ok(relPaths.includes('Open-In-Live-Container/README.md'));

  const allErrors = [];
  for (const { fullPath, relPath } of readmes) {
    const content = fs.readFileSync(fullPath, 'utf8');
    allErrors.push(...validateSubprojectReadme(relPath, content));
  }

  assert.deepEqual(allErrors, [], `README lint errors:\n${allErrors.join('\n')}`);
});

test('metadata validator reports clear diagnostics for missing @supportURL and archived URLs', () => {
  const missingSupportSrc = [
    '// ==UserScript==',
    '// @name         Sample Script',
    '// @version      1.0.0',
    '// @homepageURL  https://github.com/beckyeeky/myGMjs',
    '// @updateURL    https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Sample%20Script.user.js',
    '// @downloadURL  https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Sample%20Script.user.js',
    '// ==/UserScript==',
  ].join('\n');

  const missingSupportErrors = validateUserScript('Sample Script.user.js', missingSupportSrc);
  assert.ok(
    missingSupportErrors.some((e) => e.includes('Sample Script.user.js') && e.includes('@supportURL')),
    `Expected missing @supportURL diagnostic, got: ${missingSupportErrors.join('; ')}`,
  );

  const archivedHeaderSrc = [
    '// ==UserScript==',
    '// @name         Archived Subproject Script',
    '// @version      1.0.0',
    '// @homepage     https://github.com/beckyeeky/Open-In-Live-Container',
    '// @homepageURL  https://github.com/beckyeeky/Open-In-Live-Container',
    '// @supportURL   https://github.com/beckyeeky/myGMjs/issues',
    '// @updateURL    https://raw.githubusercontent.com/beckyeeky/Open-In-Live-Container/main/test.user.js',
    '// @downloadURL  https://raw.githubusercontent.com/beckyeeky/Open-In-Live-Container/main/test.user.js',
    '// ==/UserScript==',
  ].join('\n');

  const archivedHeaderErrors = validateUserScript(
    'Open-In-Live-Container/test.user.js',
    archivedHeaderSrc,
  );
  assert.ok(
    archivedHeaderErrors.some(
      (e) => e.includes('Open-In-Live-Container/test.user.js') && e.includes('archived repository'),
    ),
    `Expected archived repo diagnostic in header, got: ${archivedHeaderErrors.join('; ')}`,
  );

  const archivedReadme = [
    '# Example',
    '- [Install](https://raw.githubusercontent.com/beckyeeky/AI-Chat-Export/main/gemini-chat-copier.user.js)',
    '- Upstream credit: https://github.com/nathandaven/Open-In-Live-Container',
  ].join('\n');

  const readmeErrors = validateSubprojectReadme('AI-Chat-Export/README.md', archivedReadme);
  assert.equal(readmeErrors.length, 1);
  assert.match(readmeErrors[0], /AI-Chat-Export\/README\.md:2: archived repository URL/);
});

module.exports = {
  discoverActiveScripts,
  discoverSubprojectReadmes,
  parseUserScriptMeta,
  validateUserScript,
  validateSubprojectReadme,
};
