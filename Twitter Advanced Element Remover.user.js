// ==UserScript==
// @name         Twitter Advanced Element Remover
// @namespace    https://github.com/beckyeeky/myGMjs
// @author       beckyeeky
// @license      MIT
// @updateURL    https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Twitter%20Advanced%20Element%20Remover.user.js
// @downloadURL  https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Twitter%20Advanced%20Element%20Remover.user.js
// @version      1.2
// @description  Widen the X/Twitter timeline and optionally hide layout chrome
// @match        https://twitter.com/*
// @match        https://x.com/*
// @match        https://pro.twitter.com/*
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  const CONFIG = {
    // Hiding the sidebar pushes the 600px column to the far left of a 1280px
    // viewport and leaves ~520px of dead white on the right, because the
    // container uses justify-content: space-between. Keep it visible.
    hideSidebar: false,
    hideBanner: false,
    hideTweetText: false,
    // This is the part that actually works: X sizes the timeline with CSS
    // classes, so the old "382.5x510 inline div" hook can never fire again.
    // Widening the primary column is what gives photos more room.
    widenTimeline: true,
    primaryColumnMaxWidth: '760px',
  };

  const STYLE_ID = 'tm-advanced-element-remover-style';

  function buildStyle() {
    const rules = [];
    if (CONFIG.hideBanner) rules.push('[role="banner"] { display: none !important; }');
    if (CONFIG.hideSidebar) rules.push('[data-testid="sidebarColumn"] { display: none !important; }');
    if (CONFIG.hideTweetText) rules.push('[data-testid="tweetText"] { display: none !important; }');
    if (CONFIG.widenTimeline) {
      rules.push(
        `[data-testid="primaryColumn"] { max-width: ${CONFIG.primaryColumnMaxWidth} !important; }`,
      );
    }
    return rules.join('\n');
  }

  function injectStyles() {
    const css = buildStyle();
    let style = document.getElementById(STYLE_ID);
    if (!css) {
      style?.remove();
      return;
    }
    if (!style) {
      style = document.createElement('style');
      style.id = STYLE_ID;
      (document.head || document.documentElement).appendChild(style);
    }
    if (style.textContent !== css) style.textContent = css;
  }

  injectStyles();

  // X swaps the column node on re-render; put the sheet back if it gets dropped.
  new MutationObserver(() => {
    if (!document.getElementById(STYLE_ID)) injectStyles();
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
