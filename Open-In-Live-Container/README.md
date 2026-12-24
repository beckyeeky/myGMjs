# Open-In-Live-Container (Improved)

A userscript fork of [Open-In-Apollo](https://github.com/AnthonyGress/Open-In-Apollo) by Anthony Gress to support Apollo running within [Live Container](https://github.com/khanhduytran0/LiveContainer). 

This improved version fixes critical issues and adds SPA (Single Page Application) support for Twitter, YouTube, Instagram, Reddit, and Spotify.

## ✨ Improvements (v1.1.0 – v1.2.0)

### Bug Fixes
- ✅ **Fixed deprecated API**: Replaced `unescape()` with `TextEncoder` (standard API)
- ✅ **Fixed SPA navigation**: Added `MutationObserver` to detect URL changes in single-page apps
- ✅ **Fixed potential crashes**: Added null checks for regex matches
- ✅ **Fixed variable leak**: Added proper variable declarations
- ✅ **Fixed Instagram meta tag fallback**: Graceful handling when meta tags are missing and login/challenge walls are skipped

### Enhancements
- ✅ **Error handling**: Added comprehensive try-catch blocks with console logging
- ✅ **URL parsing**: Replaced fragile string manipulation with `URLSearchParams`
- ✅ **Performance**: Added `@run-at document-start` for faster execution
- ✅ **Route coverage (v1.1.x–v1.2.0)**:
  - **Twitter/X (`v1.1.2`)**: supports `/i/status`, reserved path filtering, and UTF-8 search queries
  - **Apollo / Reddit (`v1.2.0`)**: supports modern Reddit subdomains, `/new/`, share links, and exclusions
  - **YouTube (`v1.2.0`)**: supports `youtu.be` short links, UTF-8 queries, and skips Music / Studio / auth routes
  - **Instagram (`v1.1.1`)**: reads meta tag with UTF-8 fallback and skips login walls
  - **Spotify (`v1.2.0`)**: strips `/intl-xx/` locale prefix and ignores non-player subdomains
  - **PixEz (`v1.0.4`)**: supports `/en/` prefixes, trailing slashes, and subpaths
- ✅ **Offline regression tests**: covered by `tests/open-in-live-container.cjs` and `Open-In-Live-Container/tests/twitter.cjs`

## Supported Apps

| App | Domain | Features |
|-----|--------|----------|
| **Twitter/X** | x.com, twitter.com | Timeline, mentions, messages, tweets, profiles, search, bookmarks |
| **Apollo** | reddit.com | Subreddits, posts, comments |
| **YouTube** | youtube.com | Videos, channels, playlists |
| **Instagram** | instagram.com | Profiles, posts (via meta tags) |
| **Spotify** | spotify.com | Tracks, albums, playlists |
| **PixEz** | pixiv.net | Artworks, user profiles, tag search (App Store version, uses `pixez://` scheme) |

## 📥 Installation

### Prerequisites
- iOS device with Safari
- [Userscripts App](https://apps.apple.com/us/app/userscripts/id1463298887) (free)
- [Live Container](https://github.com/khanhduytran0/LiveContainer) with respective apps

### Steps

1. **Install Userscripts App**
   - Download from [App Store](https://apps.apple.com/us/app/userscripts/id1463298887)

2. **Enable Safari Extension**
   - Settings → Safari → Extensions → Userscripts → Enable
   - Grant access to websites

3. **Install Scripts**
   - Tap the script links below in Safari:
   - [🐦 Twitter/X](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Open-In-Live-Container/open-in-twitter-live-container.user.js)
   - [🚀 Apollo](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Open-In-Live-Container/open-in-apollo-live-container.user.js)
   - [📺 YouTube](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Open-In-Live-Container/open-in-youtube-live-container.user.js)
   - [📷 Instagram](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Open-In-Live-Container/open-in-instagram-live-container.user.js)
   - [🎵 Spotify](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Open-In-Live-Container/open-in-spotify-live-container.user.js)
   - [🎨 PixEz](https://raw.githubusercontent.com/beckyeeky/myGMjs/main/Open-In-Live-Container/open-in-pixez.user.js)
   - Tap **AA** → **Userscripts** → **Install**

4. **Test**
   - Open a Twitter/Reddit/YouTube/Pixiv link in Safari
   - You should see "Open this page in LiveContainer" prompt
   - **Note for PixEz**: Uses `pixez://` scheme (not `pixiv://`) to avoid conflicts with official Pixiv app

## 📱 Demo

<img width="386" alt="Live Container Prompt" src="https://github.com/user-attachments/assets/36f5b6bb-9a22-4637-aa0e-490cef45ba1d" />

## 🔧 Technical Details

### Why SPA Support Matters
Modern web apps (Twitter, YouTube, Instagram) don't reload the page when you navigate. The original scripts only ran once on initial load, missing all subsequent navigation. This improved version uses `MutationObserver` to detect URL changes and trigger redirects.

### Code Changes Summary
```javascript
// Before: Deprecated API
return window.btoa(unescape(encodeURIComponent(str)));

// After: Standard API with error handling
try {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
} catch (e) {
  console.error('[OpenInApp] Base64 encoding failed:', e);
  return null;
}

// Before: No SPA support
openInTwitterX(); // Runs once

// After: SPA routing support
openInTwitterX();
new MutationObserver(() => {
  if (location.href !== lastUrl) {
    lastUrl = location.href;
    setTimeout(openInTwitterX, 100);
  }
}).observe(document, { subtree: true, childList: true });
```

## ⚠️ Known Limitations

- **First launch**: iOS will ask for confirmation to open Live Container
- **Instagram**: Requires meta tags to be loaded (500ms delay added)
- **SPA timing**: 100ms delay ensures DOM updates before redirect

## 🙏 Credits

- Original concept by [AnthonyGress](https://github.com/AnthonyGress/Open-In-Apollo)
- Twitter script based on [ryuya0124's gist](https://gist.github.com/ryuya0124/e6e59ceba8f03bf40f3b5accedc52e44)
- Original repository by [nathandaven](https://github.com/nathandaven/Open-In-Live-Container)
- Improvements by [beckyeeky](https://github.com/beckyeeky)

## 📄 License

MIT License - see original repository for details.

## 🧪 Tested On

- iOS 18.2.1
- Userscripts App (latest)
- Live Container 3.1.59-release
- Apollo 1.15.11 + ApolloPatcher 0.0.9
