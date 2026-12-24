// ==UserScript==
// @name         Google Sheets HTML View Class Remover
// @namespace    https://github.com/beckyeeky/myGMjs
// @author       beckyeeky
// @license      MIT
// @homepageURL  https://github.com/beckyeeky/myGMjs
// @supportURL   https://github.com/beckyeeky/myGMjs/issues
// @updateURL    https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Google%20Sheets%20HTML%20View%20Class%20Remover.user.js
// @downloadURL  https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Google%20Sheets%20HTML%20View%20Class%20Remover.user.js
// @version      1.1
// @description  Removes specific classes from Google Sheets HTML view to enable selection
// @match        https://docs.google.com/spreadsheets/d/*/htmlview*
// @match        https://docs.google.com/spreadsheets/u/*/d/*/htmlview*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(function() {
    'use strict';

    const RESTRICTIVE_CLASSES = [
        'docsshared-disable-image-copy',
        'docsshared-no-select',
        'docsshared-no-download',
        'docsshared-no-select-when-no-download'
    ];
    const RESTRICTIVE_SELECTOR = RESTRICTIVE_CLASSES.map((cls) => `.${cls}`).join(', ');

    // Function to remove the specific classes
    function removeRestrictiveClasses(root = document) {
        const targets = new Set();
        const viewport = document.getElementById('sheets-viewport');
        if (viewport) targets.add(viewport);
        if (document.documentElement) targets.add(document.documentElement);
        if (document.body) targets.add(document.body);
        if (root && typeof root.querySelectorAll === 'function') {
            root.querySelectorAll(RESTRICTIVE_SELECTOR).forEach((el) => targets.add(el));
        }

        let removedCount = 0;
        for (const el of targets) {
            if (!el.classList) continue;
            const present = RESTRICTIVE_CLASSES.filter((cls) => el.classList.contains(cls));
            if (present.length) {
                el.classList.remove(...present);
                removedCount += present.length;
            }
        }
        if (removedCount > 0) {
            console.log(`Removed ${removedCount} restrictive class(es) from Google Sheets HTML view`);
        }
    }

    // Initial attempt to remove classes
    removeRestrictiveClasses();

    // Set up a MutationObserver in case elements load or classes are re-applied after initial page load
    const observer = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
            if (mutation.type === 'attributes' || mutation.addedNodes.length) {
                removeRestrictiveClasses();
                break;
            }
        }
    });

    // Start observing the document with the configured parameters
    const observeTarget = document.documentElement || document.body;
    if (observeTarget) {
        observer.observe(observeTarget, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['class']
        });
    }
})();
