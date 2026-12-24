'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.resolve(__dirname, '..');
const scriptSrc = fs.readFileSync(
  path.join(root, 'Google Sheets HTML View Class Remover.user.js'),
  'utf8',
);

const tick = (ms = 25) => new Promise((resolve) => setTimeout(resolve, ms));

test('removes all docsshared selection/copy-blocking classes while preserving other classes', async () => {
  const dom = new JSDOM(
    `<!DOCTYPE html>
    <html class="docsshared-no-download keep-html">
      <head></head>
      <body class="docsshared-no-download keep-body">
        <div id="sheets-viewport" class="widget-viewport docsshared-disable-image-copy docsshared-no-select docsshared-no-select-when-no-download">
          <div class="grid-container docsshared-no-select-when-no-download">Cell text</div>
        </div>
      </body>
    </html>`,
    {
      url: 'https://docs.google.com/spreadsheets/u/0/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/htmlview',
      runScripts: 'outside-only',
    },
  );
  const w = dom.window;
  w.console.log = () => {};

  try {
    w.eval(scriptSrc);
    const doc = w.document;
    const viewport = doc.getElementById('sheets-viewport');
    const grid = doc.querySelector('.grid-container');

    assert.ok(!doc.documentElement.classList.contains('docsshared-no-download'));
    assert.ok(doc.documentElement.classList.contains('keep-html'));
    assert.ok(!doc.body.classList.contains('docsshared-no-download'));
    assert.ok(doc.body.classList.contains('keep-body'));
    assert.ok(!viewport.classList.contains('docsshared-disable-image-copy'));
    assert.ok(!viewport.classList.contains('docsshared-no-select'));
    assert.ok(!viewport.classList.contains('docsshared-no-select-when-no-download'));
    assert.ok(viewport.classList.contains('widget-viewport'));
    assert.ok(!grid.classList.contains('docsshared-no-select-when-no-download'));

    // Re-applying restrictive classes or inserting new restricted nodes should be cleaned up.
    viewport.classList.add('docsshared-no-select');
    const late = doc.createElement('div');
    late.className = 'docsshared-no-select-when-no-download late-node';
    viewport.appendChild(late);
    await tick();

    assert.ok(!viewport.classList.contains('docsshared-no-select'));
    assert.ok(!late.classList.contains('docsshared-no-select-when-no-download'));
    assert.ok(late.classList.contains('late-node'));
  } finally {
    dom.window.close();
  }
});
