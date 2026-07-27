const assert = require('assert');
const {
  PROVIDER_GOOGLE_GTX,
  PROVIDER_BAIDU,
  normalizeProvider,
  baiduLangCode,
  hasBaiduCredentials,
  canUseBaiduProvider,
  parseBaiduTranslateResponse,
} = require('../shared/translate-providers.js');

assert.strictEqual(normalizeProvider(undefined), PROVIDER_GOOGLE_GTX);
assert.strictEqual(normalizeProvider('baidu'), PROVIDER_BAIDU);
assert.strictEqual(normalizeProvider('nope'), PROVIDER_GOOGLE_GTX);

assert.strictEqual(baiduLangCode('ja'), 'jp');
assert.strictEqual(baiduLangCode('ko'), 'kor');
assert.strictEqual(baiduLangCode('fr'), 'fra');
assert.strictEqual(baiduLangCode('xx'), 'en');

assert.strictEqual(hasBaiduCredentials('id', 'sec'), true);
assert.strictEqual(hasBaiduCredentials('  ', 'sec'), false);
assert.strictEqual(hasBaiduCredentials('id', ''), false);

assert.strictEqual(canUseBaiduProvider('baidu', 'id', 'sec'), true);
assert.strictEqual(canUseBaiduProvider('baidu', '', 'sec'), false);
assert.strictEqual(canUseBaiduProvider('google_gtx', 'id', 'sec'), false);

assert.strictEqual(
  parseBaiduTranslateResponse({
    from: 'zh',
    to: 'en',
    trans_result: [{ src: '测试', dst: 'test' }],
  }),
  'test'
);
assert.strictEqual(
  parseBaiduTranslateResponse({
    trans_result: [
      { src: 'a', dst: 'A' },
      { src: 'b', dst: 'B' },
    ],
  }),
  'AB'
);

assert.throws(
  () =>
    parseBaiduTranslateResponse({
      error_code: '52003',
      error_msg: 'UNAUTHORIZED USER',
    }),
  /52003/
);

console.log('translate-providers: ok');
