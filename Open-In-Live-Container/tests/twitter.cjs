const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = process.env.TEST_SOURCE ? fs.readFileSync(process.env.TEST_SOURCE, 'utf8') : fs.readFileSync(require('node:path').join(__dirname, '../open-in-twitter-live-container.user.js'), 'utf8');
function convert(path, search = '') {
  const location = {pathname:path, search, href:'https://x.com'+path+search};
  vm.runInNewContext(source, {window:{location,btoa}, location, URLSearchParams, TextEncoder, document:{}, MutationObserver:class {observe() {}}, setTimeout(){}, console:{log(){},error(){}}});
  return location.href.startsWith('livecontainer:') ? Buffer.from(location.href.split('?url=')[1], 'base64').toString() : null;
}
let count=0;
for (const suffix of ['', '/', '/photo/1', '/photo/2/', '/video/1', '/video/1/']) {
  assert.equal(convert('/alice/status/123456789'+suffix), 'twitter://status?id=123456789'); count++;
}
assert.equal(convert('/i/web/status/123456789/photo/1'), 'twitter://status?id=123456789'); count++;
assert.equal(convert('/alice'), 'twitter://user?screen_name=alice'); count++;
assert.equal(convert('/home'), 'twitter://timeline'); count++;
assert.notEqual(convert('/alice/status/123456789/unknown'), 'twitter://status?id=123456789'); count++;
assert.equal(convert('/communities/日本語🚀'), 'twitter://communities/日本語🚀'); count++;
assert.equal(convert('/messages/テスト'), 'twitter://messages?id=テスト'); count++;
assert.equal(convert('/search', '?q=日本語'), 'twitter://search?query=%E6%97%A5%E6%9C%AC%E8%AA%9E'); count++;
console.log(`${count} Twitter URL assertions passed`);
