'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const dir = path.resolve(__dirname, '..', 'Open-In-Live-Container');

function runLiveContainerScript(filename, urlStr, { metaIosUrl = null } = {}) {
  const source = fs.readFileSync(path.join(dir, filename), 'utf8');
  const parsed = new URL(urlStr);
  const location = {
    href: parsed.href,
    hostname: parsed.hostname,
    pathname: parsed.pathname,
    search: parsed.search,
    hash: parsed.hash,
  };
  const timers = [];
  const doc = {
    querySelector(sel) {
      if (sel === '[property="al:ios:url"]' && metaIosUrl !== null) {
        return { getAttribute: (name) => (name === 'content' ? metaIosUrl : null) };
      }
      return null;
    },
  };
  const win = {
    location,
    btoa: (str) => Buffer.from(str, 'binary').toString('base64'),
  };
  win.self = win;
  win.top = win;

  vm.runInNewContext(source, {
    window: win,
    location,
    URLSearchParams,
    TextEncoder,
    document: doc,
    MutationObserver: class {
      observe() {}
    },
    setTimeout: (fn) => {
      timers.push(fn);
    },
    console: { log() {}, error() {}, warn() {} },
  });

  // Flush scheduled initial timers (e.g. Instagram's 500ms delay)
  while (timers.length) {
    const fn = timers.shift();
    fn();
  }

  if (!location.href.startsWith('livecontainer://open-web-page?url=')) {
    return null;
  }
  const encoded = location.href.split('?url=')[1];
  return Buffer.from(encoded, 'base64').toString('utf8');
}

function runPixezScript(urlStr) {
  const source = fs.readFileSync(path.join(dir, 'open-in-pixez.user.js'), 'utf8');
  const parsed = new URL(urlStr);
  let redirectedTo = null;
  const location = {
    href: parsed.href,
    hostname: parsed.hostname,
    pathname: parsed.pathname,
    search: parsed.search,
    hash: parsed.hash,
    replace(next) {
      redirectedTo = next;
    },
  };
  const timers = [];
  const win = {
    location,
    addEventListener() {},
  };
  const doc = {
    readyState: 'complete',
    documentElement: {},
    addEventListener() {},
  };

  vm.runInNewContext(source, {
    window: win,
    location,
    document: doc,
    URL,
    navigator: { userAgent: 'iPhone Safari' },
    history: { pushState() {}, replaceState() {} },
    MutationObserver: class {
      observe() {}
    },
    setTimeout: (fn) => {
      timers.push(fn);
    },
    setInterval: () => 0,
    console: { log() {}, error() {}, warn() {} },
  });

  while (timers.length) {
    const fn = timers.shift();
    fn();
  }
  return redirectedTo;
}

test('Open-In-Live-Container Twitter/X handles status, /i/status, reserved paths, and UTF-8 search', () => {
  assert.equal(
    runLiveContainerScript('open-in-twitter-live-container.user.js', 'https://mobile.x.com/i/status/987654321'),
    'twitter://status?id=987654321',
  );
  assert.equal(
    runLiveContainerScript('open-in-twitter-live-container.user.js', 'https://x.com/login'),
    null,
  );
  assert.equal(
    runLiveContainerScript('open-in-twitter-live-container.user.js', 'https://x.com/search?q=%E6%97%A5%E6%9C%AC%E8%AA%9E'),
    'twitter://search?query=%E6%97%A5%E6%9C%AC%E8%AA%9E',
  );
  assert.equal(
    runLiveContainerScript('open-in-twitter-live-container.user.js', 'https://x.com/intent/post?text=%E4%BD%A0%E5%A5%BD'),
    'twitter://post?message=%E4%BD%A0%E5%A5%BD',
  );
});

test('Open-In-Live-Container Apollo handles modern Reddit subdomains, /new/, share links, and exclusions', () => {
  assert.equal(
    runLiveContainerScript('open-in-apollo-live-container.user.js', 'https://old.reddit.com/r/programming/new/'),
    'apollo://old.reddit.com/r/programming',
  );
  assert.equal(
    runLiveContainerScript('open-in-apollo-live-container.user.js', 'https://sh.reddit.com/r/programming/s/abc123XYZ'),
    'apollo://sh.reddit.com/r/programming/s/abc123XYZ',
  );
  assert.equal(
    runLiveContainerScript('open-in-apollo-live-container.user.js', 'https://www.reddit.com/'),
    'apollo://',
  );
  assert.equal(
    runLiveContainerScript('open-in-apollo-live-container.user.js', 'https://out.reddit.com/r/programming'),
    null,
  );
  assert.equal(
    runLiveContainerScript('open-in-apollo-live-container.user.js', 'https://www.reddit.com/login'),
    null,
  );
});

test('Open-In-Live-Container YouTube handles youtu.be, UTF-8 queries, and skips Music/Studio/auth', () => {
  assert.equal(
    runLiveContainerScript('open-in-youtube-live-container.user.js', 'https://youtu.be/dQw4w9WgXcQ?t=42'),
    'youtube://watch?t=42&v=dQw4w9WgXcQ',
  );
  assert.equal(
    runLiveContainerScript('open-in-youtube-live-container.user.js', 'https://m.youtube.com/results?search_query=中文测试'),
    'youtube://results?search_query=%E4%B8%AD%E6%96%87%E6%B5%8B%E8%AF%95',
  );
  assert.equal(
    runLiveContainerScript('open-in-youtube-live-container.user.js', 'https://music.youtube.com/watch?v=abc'),
    null,
  );
  assert.equal(
    runLiveContainerScript('open-in-youtube-live-container.user.js', 'https://studio.youtube.com/channel/UC123'),
    null,
  );
  assert.equal(
    runLiveContainerScript('open-in-youtube-live-container.user.js', 'https://www.youtube.com/signin'),
    null,
  );
});

test('Open-In-Live-Container Instagram reads meta tag, handles UTF-8 fallback, and skips login walls', () => {
  assert.equal(
    runLiveContainerScript('open-in-instagram-live-container.user.js', 'https://www.instagram.com/p/ABC123/', {
      metaIosUrl: 'instagram://media?id=123456',
    }),
    'instagram://media?id=123456',
  );
  assert.equal(
    runLiveContainerScript('open-in-instagram-live-container.user.js', 'https://www.instagram.com/accounts/login/'),
    null,
  );
  assert.equal(
    runLiveContainerScript('open-in-instagram-live-container.user.js', 'https://www.instagram.com/challenge/123/'),
    null,
  );
});

test('Open-In-Live-Container Spotify strips /intl-xx/ prefix and ignores non-player subdomains', () => {
  assert.equal(
    runLiveContainerScript('open-in-spotify-live-container.user.js', 'https://open.spotify.com/intl-en/track/4cOdK2wGLETKBW3PvgPWqT?si=123'),
    'spotify://track/4cOdK2wGLETKBW3PvgPWqT?si=123',
  );
  assert.equal(
    runLiveContainerScript('open-in-spotify-live-container.user.js', 'https://open.spotify.com/intl-zh-cn/album/abc'),
    'spotify://album/abc',
  );
  assert.equal(
    runLiveContainerScript('open-in-spotify-live-container.user.js', 'https://accounts.spotify.com/authorize?client_id=1'),
    null,
  );
  assert.equal(
    runLiveContainerScript('open-in-spotify-live-container.user.js', 'https://support.spotify.com/us/'),
    null,
  );
});

test('Open-In-Live-Container PixEz supports /en/ prefixes, trailing slashes, and subpaths', () => {
  assert.equal(runPixezScript('https://www.pixiv.net/artworks/12345'), 'pixez://illusts/12345');
  assert.equal(runPixezScript('https://www.pixiv.net/en/artworks/12345/'), 'pixez://illusts/12345');
  assert.equal(runPixezScript('https://www.pixiv.net/en/users/6789/illustrations'), 'pixez://user/6789');
  assert.equal(runPixezScript('https://www.pixiv.net/users/6789/'), 'pixez://user/6789');
  assert.equal(
    runPixezScript('https://www.pixiv.net/en/tags/FF14/artworks'),
    'pixez://pixiv.net/tags/FF14',
  );
  assert.equal(
    runPixezScript('https://www.pixiv.net/tags/%E9%A2%A8%E6%99%AF/manga'),
    'pixez://pixiv.net/tags/%E9%A2%A8%E6%99%AF',
  );
  assert.equal(
    runPixezScript('https://www.pixiv.net/search.php?s_mode=s_tag&word=FF14'),
    'pixez://pixiv.net/tags/FF14',
  );
});
