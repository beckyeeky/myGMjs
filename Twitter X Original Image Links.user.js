// ==UserScript==
// @name         Twitter/X - Clickable Original Images
// @namespace    https://github.com/beckyeeky/myGMjs
// @version      5.0.3
// @license      AGPL-3.0-or-later
// @description  Middle-click post images to open the original file and show uncropped thumbnails, including the new ScrollSnap carousel layout.
// @author       marp; beckyeeky compatibility update
// @homepageURL  https://github.com/beckyeeky/myGMjs
// @supportURL   https://github.com/beckyeeky/myGMjs/issues
// @source       https://greasyfork.org/scripts/376120
// @updateURL    https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Twitter%20X%20Original%20Image%20Links.user.js
// @downloadURL  https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Twitter%20X%20Original%20Image%20Links.user.js
// @match        https://twitter.com/*
// @match        https://x.com/*
// @match        https://pro.x.com/*
// @match        https://pro.twitter.com/*
// @match        https://pbs.twimg.com/media/*
// @exclude      https://twitter.com/settings*
// @exclude      https://x.com/settings*
// @exclude      https://pro.x.com/settings*
// @exclude      https://pro.twitter.com/settings*
// @grant        none
// @run-at       document-start
// ==/UserScript==

(() => {
  "use strict";

  const MEDIA_HOST = "pbs.twimg.com";
  const MEDIA_PATH = "/media/";
  const PROCESSED_ATTRIBUTE = "data-x-orig-image";
  const TARGET_ATTRIBUTE = "data-x-orig-image-url";

  // name=orig only resolves for the media's native container type:
  //   native jpg  -> format=jpg&name=orig   200
  //   native png  -> format=png&name=orig   200
  //   any other   -> format=<x>&name=orig   404
  // name=4096x4096 returns the identical bytes to orig for jpg and png and
  // never 404s, so it is the safe default. Only webp elements (X transcodes
  // for browsers it detects as webp-capable) need their real type probed,
  // because webp&4096x4096 yields a downscaled 51KB transcode, not the file.
  const ORIGINAL_NAME = "4096x4096";
  const NATIVE_FORMATS = new Set(["jpg", "jpeg", "png"]);
  const PROBE_ORDER = ["jpg", "png"];

  const MAX_CACHE_ENTRIES = 500;
  const MAX_CONCURRENT_PROBES = 4;

  // Bounded LRU cache: media id -> resolved format ("jpg" | "png").
  const formatCache = new Map();
  // Deduplicates concurrent probes for the same media id while in flight.
  const inFlightProbes = new Map();
  // Tracks unresolved media link targets so recycled DOM nodes never apply stale results.
  const pendingLinks = new WeakMap();

  let activeProbes = 0;
  const probeQueue = [];

  function getCachedFormat(id) {
    if (!formatCache.has(id)) return null;
    const format = formatCache.get(id);
    formatCache.delete(id);
    formatCache.set(id, format);
    return format;
  }

  function setCachedFormat(id, format) {
    if (formatCache.has(id)) {
      formatCache.delete(id);
    } else if (formatCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = formatCache.keys().next().value;
      if (oldestKey !== undefined) formatCache.delete(oldestKey);
    }
    formatCache.set(id, format);
  }

  function drainProbeQueue() {
    while (activeProbes < MAX_CONCURRENT_PROBES && probeQueue.length > 0) {
      const task = probeQueue.shift();
      activeProbes += 1;
      let runPromise;
      try {
        runPromise = Promise.resolve(task.run());
      } catch (error) {
        runPromise = Promise.reject(error);
      }
      runPromise
        .then(task.resolve, task.reject)
        .finally(() => {
          activeProbes -= 1;
          drainProbeQueue();
        });
    }
  }

  function enqueueProbe(run) {
    return new Promise((resolve, reject) => {
      probeQueue.push({ run, resolve, reject });
      drainProbeQueue();
    });
  }

  function mediaId(url) {
    const id = url.pathname.slice(MEDIA_PATH.length).split(".")[0];
    return id || null;
  }

  function buildUrl(url, format) {
    const next = new URL(url.href);
    next.searchParams.set("format", format);
    next.searchParams.set("name", ORIGINAL_NAME);
    return next.href;
  }

  function parseMediaUrl(value) {
    let url;
    try {
      url = new URL(value, location.href);
    } catch (_error) {
      return null;
    }
    if (url.hostname !== MEDIA_HOST || !url.pathname.startsWith(MEDIA_PATH)) return null;
    return url;
  }

  async function headFormat(id, format) {
    const probe = new URL(`https://${MEDIA_HOST}${MEDIA_PATH}${id}`);
    probe.searchParams.set("format", format);
    probe.searchParams.set("name", ORIGINAL_NAME);
    try {
      const response = await fetch(probe.href, {
        method: "HEAD",
        mode: "cors",
        credentials: "omit",
      });
      return response.ok ? format : null;
    } catch (_error) {
      return null;
    }
  }

  async function runSequentialProbe(id) {
    for (const format of PROBE_ORDER) {
      const matched = await headFormat(id, format);
      if (matched) return matched;
    }
    return null;
  }

  function probeFormat(id) {
    const cached = getCachedFormat(id);
    if (cached) return Promise.resolve(cached);

    const inFlight = inFlightProbes.get(id);
    if (inFlight) return inFlight;

    const promise = enqueueProbe(() => runSequentialProbe(id))
      .then((format) => {
        if (format) setCachedFormat(id, format);
        return format;
      })
      .finally(() => {
        inFlightProbes.delete(id);
      });

    inFlightProbes.set(id, promise);
    return promise;
  }

  function originalImageUrl(value) {
    const url = parseMediaUrl(value);
    if (!url) return null;
    const id = mediaId(url);
    if (!id) return null;

    const declared = (url.searchParams.get("format") || "").toLowerCase();
    if (NATIVE_FORMATS.has(declared)) {
      return buildUrl(url, declared === "jpeg" ? "jpg" : declared);
    }
    // webp (or no format): the element's type is a transcode, not the source.
    const known = getCachedFormat(id);
    if (known) return buildUrl(url, known);
    return buildUrl(url, "jpg");
  }

  // Upgrade a link to the exact file once the real container type is known.
  function resolveAsync(link, url, id) {
    return probeFormat(id).then((format) => {
      if (!format) return;
      const pending = pendingLinks.get(link);
      if (pending && pending.id !== id) return;
      const target = buildUrl(url, format);
      if (link.getAttribute(TARGET_ATTRIBUTE) !== target) {
        link.setAttribute(TARGET_ATTRIBUTE, target);
      }
      if (pending && pending.id === id) {
        pendingLinks.delete(link);
      }
    });
  }

  function uncropImage(image) {
    image.style.setProperty("object-fit", "contain", "important");

    const photo =
      image.closest('[data-testid="tweetPhoto"]') ||
      image.closest('a[href*="/status/"][href*="/photo/"]');
    if (!photo) return;

    // X currently renders both an img and a background-image. Update both;
    // do not replace position/margin styles because that breaks ScrollSnap.
    for (const background of photo.querySelectorAll('div[style*="background-image"]')) {
      background.style.setProperty("background-size", "contain", "important");
      background.style.setProperty("background-position", "center", "important");
      background.style.setProperty("background-repeat", "no-repeat", "important");
    }
  }

  function processImage(image) {
    if (!(image instanceof HTMLImageElement)) return;

    const source = image.currentSrc || image.src;
    const url = parseMediaUrl(source);
    if (!url) return;

    // Restrict changes to actual post media. Support both classic X
    // ([data-testid="tweetPhoto"]) and the new x-web frontend (which omits
    // tweetPhoto and wraps media in <a href="/.../status/.../photo/N">).
    const photo = image.closest('[data-testid="tweetPhoto"]');
    const article = image.closest('article[data-testid="tweet"], article');
    const link = image.closest("a");
    if (!article || !link) return;

    // Accept both the old grid, ScrollSnap /photo/N carousels, and x-web photo links.
    const isPhotoLink = /\/status\/\d+\/photo\/\d+(?:\b|\/|\?)/.test(link.href);
    if (!photo && !isPhotoLink) return;
    if (!isPhotoLink && !link.hasAttribute(PROCESSED_ATTRIBUTE)) return;

    uncropImage(image);
    link.setAttribute(PROCESSED_ATTRIBUTE, "");
    const target = originalImageUrl(source);
    if (!target) return;
    link.setAttribute(TARGET_ATTRIBUTE, target);
    link.title = "Middle-click to open original image";

    const id = mediaId(url);
    const declared = (url.searchParams.get("format") || "").toLowerCase();
    if (id && !NATIVE_FORMATS.has(declared) && !formatCache.has(id)) {
      pendingLinks.set(link, { url, id });
      // Defer format probing until pointer hover or keyboard focus so passive
      // timeline scrolling emits zero unsolicited HEAD requests.
      if (!link.dataset.xOrigWarm) {
        link.dataset.xOrigWarm = "1";
        const warmOnInteraction = () => {
          const pending = pendingLinks.get(link);
          if (!pending) return;
          resolveAsync(link, pending.url, pending.id);
        };
        link.addEventListener("pointerenter", warmOnInteraction);
        link.addEventListener("focusin", warmOnInteraction);
      }
    } else {
      pendingLinks.delete(link);
    }
  }

  function processTree(root) {
    if (!(root instanceof Element || root instanceof Document)) return;

    if (root instanceof HTMLImageElement) processImage(root);
    for (const image of root.querySelectorAll('img[src*="pbs.twimg.com/media/"]')) {
      processImage(image);
    }
  }

  function installUncropStyles() {
    if (document.getElementById("x-orig-image-styles")) return;
    const style = document.createElement("style");
    style.id = "x-orig-image-styles";
    style.textContent = `
      [data-testid="tweetPhoto"] img[src*="pbs.twimg.com/media/"],
      article a[href*="/status/"][href*="/photo/"] img[src*="pbs.twimg.com/media/"] {
        object-fit: contain !important;
      }
      [data-testid="tweetPhoto"] div[style*="background-image"],
      article a[href*="/status/"][href*="/photo/"] div[style*="background-image"] {
        background-size: contain !important;
        background-position: center !important;
        background-repeat: no-repeat !important;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function runOnTwitter() {
    const start = () => {
      installUncropStyles();
      processTree(document);

      const observer = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
          if (mutation.type === "childList") {
            for (const node of mutation.addedNodes) processTree(node);
          } else if (
            mutation.type === "attributes" &&
            mutation.target instanceof HTMLImageElement
          ) {
            processImage(mutation.target);
          } else if (
            mutation.type === "attributes" &&
            mutation.target instanceof HTMLAnchorElement
          ) {
            const image = mutation.target.querySelector(
              'img[src*="pbs.twimg.com/media/"]',
            );
            if (image) processImage(image);
          }
        }
      });

      observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["src", "srcset", "href"],
      });

      // Preserve X's normal left-click photo viewer. Only a middle click opens
      // the original media URL in a new tab.
      document.addEventListener(
        "auxclick",
        (event) => {
          if (event.button !== 1 || !(event.target instanceof Element)) return;
          const link = event.target.closest(`a[${PROCESSED_ATTRIBUTE}]`);
          const target = link?.getAttribute(TARGET_ATTRIBUTE);
          if (!target) return;

          event.preventDefault();
          event.stopImmediatePropagation();
          window.open(target, "_blank", "noopener,noreferrer");
        },
        true,
      );
    };

    if (document.documentElement) start();
    else document.addEventListener("DOMContentLoaded", start, { once: true });
  }

  function runOnDirectImage() {
    const url = parseMediaUrl(location.href);
    if (!url) return;
    const id = mediaId(url);
    if (!id) return;
    const declared = (url.searchParams.get("format") || "").toLowerCase();
    if (NATIVE_FORMATS.has(declared)) {
      const target = buildUrl(url, declared === "jpeg" ? "jpg" : declared);
      if (target !== location.href) location.replace(target);
      return;
    }
    probeFormat(id).then((format) => {
      if (!format) return;
      const target = buildUrl(url, format);
      if (target !== location.href) location.replace(target);
    });
  }

  if (location.hostname === MEDIA_HOST && location.pathname.startsWith(MEDIA_PATH)) {
    runOnDirectImage();
  } else {
    runOnTwitter();
  }
})();
