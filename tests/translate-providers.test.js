const assert = require('assert');
const {
  PROVIDER_GOOGLE_GTX,
  PROVIDER_MICROSOFT_EDGE,
  PROVIDER_BING_WEB,
  PROVIDER_BAIDU,
  normalizeProvider,
  listFreeProviders,
  buildAttemptChain,
  microsoftLangCode,
  baiduLangCode,
  normalizeSourceLang,
  normalizeTargetLang,
  microsoftFromLang,
  hasBaiduCredentials,
  canUseBaiduProvider,
  parseBaiduTranslateResponse,
  parseMicrosoftTranslateResponse,
  parseBingSessionHtml,
  parseBingTranslateResponse,
} = require('../shared/translate-providers.js');

assert.strictEqual(normalizeProvider(undefined), PROVIDER_GOOGLE_GTX);
assert.strictEqual(normalizeProvider('baidu'), PROVIDER_BAIDU);
assert.strictEqual(normalizeProvider('microsoft_edge'), PROVIDER_MICROSOFT_EDGE);
assert.strictEqual(normalizeProvider('bing_web'), PROVIDER_BING_WEB);
assert.strictEqual(normalizeProvider('nope'), PROVIDER_GOOGLE_GTX);

const freeIds = listFreeProviders().map((p) => p.id);
assert.deepStrictEqual(freeIds, [
  PROVIDER_MICROSOFT_EDGE,
  PROVIDER_BING_WEB,
  PROVIDER_GOOGLE_GTX,
]);

assert.deepStrictEqual(
  buildAttemptChain(PROVIDER_GOOGLE_GTX, { baiduCredentialsOk: false }),
  [PROVIDER_GOOGLE_GTX, PROVIDER_MICROSOFT_EDGE, PROVIDER_BING_WEB]
);
assert.deepStrictEqual(
  buildAttemptChain(PROVIDER_MICROSOFT_EDGE, { baiduCredentialsOk: false }),
  [PROVIDER_MICROSOFT_EDGE, PROVIDER_BING_WEB, PROVIDER_GOOGLE_GTX]
);
assert.deepStrictEqual(
  buildAttemptChain(PROVIDER_BING_WEB, { baiduCredentialsOk: false }),
  [PROVIDER_BING_WEB, PROVIDER_MICROSOFT_EDGE, PROVIDER_GOOGLE_GTX]
);
assert.deepStrictEqual(
  buildAttemptChain(PROVIDER_BAIDU, { baiduCredentialsOk: true }),
  [
    PROVIDER_BAIDU,
    PROVIDER_MICROSOFT_EDGE,
    PROVIDER_BING_WEB,
    PROVIDER_GOOGLE_GTX,
  ]
);
assert.deepStrictEqual(
  buildAttemptChain(PROVIDER_BAIDU, { baiduCredentialsOk: false }),
  [PROVIDER_MICROSOFT_EDGE, PROVIDER_BING_WEB, PROVIDER_GOOGLE_GTX]
);

assert.strictEqual(microsoftLangCode('ja'), 'ja');
assert.strictEqual(microsoftLangCode('en'), 'en');
assert.strictEqual(microsoftLangCode('xx'), 'en');

assert.strictEqual(baiduLangCode('ja'), 'jp');
assert.strictEqual(baiduLangCode('zh-CN'), 'zh');
assert.strictEqual(baiduLangCode('auto'), 'auto');
assert.strictEqual(microsoftLangCode('zh-CN'), 'zh-Hans');
assert.strictEqual(normalizeSourceLang(undefined), 'auto');
assert.strictEqual(normalizeSourceLang('zh'), 'zh-CN');
assert.strictEqual(normalizeSourceLang('JA'), 'ja');
assert.strictEqual(normalizeTargetLang('zh-CN'), 'zh-CN');
assert.strictEqual(normalizeTargetLang('zh'), 'zh-CN');
assert.strictEqual(normalizeTargetLang('en'), 'en');
assert.strictEqual(normalizeTargetLang(undefined), 'en');
assert.strictEqual(microsoftFromLang('auto'), '');
assert.strictEqual(microsoftFromLang('zh-CN'), 'zh-Hans');
assert.strictEqual(microsoftFromLang('ja'), 'ja');
assert.strictEqual(hasBaiduCredentials('id', 'sec'), true);
assert.strictEqual(canUseBaiduProvider('baidu', 'id', 'sec'), true);

assert.strictEqual(
  parseMicrosoftTranslateResponse([
    { translations: [{ text: 'Hello', to: 'en' }] },
  ]),
  'Hello'
);
assert.throws(() => parseMicrosoftTranslateResponse([]), /Empty/);

const html =
  'data-iid="translator.5023" ' +
  'var IG:"ABCDEF0123456789ABCDEF0123456789";' +
  'var params_AbusePreventionHelper = [1736641362291,"tok_abc",3600000];';
const sess = parseBingSessionHtml(html);
assert.strictEqual(sess.IG, 'ABCDEF0123456789ABCDEF0123456789');
assert.strictEqual(String(sess.key), '1736641362291');
assert.strictEqual(sess.token, 'tok_abc');
assert.strictEqual(sess.expirationInterval, 3600000);
assert.strictEqual(sess.IID, 'translator.5023');
assert.strictEqual(parseBingSessionHtml(
  'var IG:"ABCDEF0123456789ABCDEF0123456789";' +
    'var params_AbusePreventionHelper = [1,"tok",3600000];'
).IID, 'translator.5023');

assert.strictEqual(
  parseBingTranslateResponse([
    { translations: [{ text: 'World', to: 'en' }] },
  ]),
  'World'
);
assert.throws(() => parseBingTranslateResponse({ statusCode: 205 }), /Bing 205/);
assert.throws(
  () => parseBingTranslateResponse({ ShowCaptcha: false }),
  /Bing captcha/
);

assert.strictEqual(
  parseBaiduTranslateResponse({
    trans_result: [{ src: '测试', dst: 'test' }],
  }),
  'test'
);

console.log('translate-providers: ok');
