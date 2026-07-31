const assert = require('assert');
const s = require('../shared/settings.js');

assert.strictEqual(s.GLOBAL_INPUT_TRANSLATE_KEY, 'globalInputTranslate');
assert.strictEqual(s.GLOBAL_INPUT_TL_KEY, 'globalInputTl');

assert.strictEqual(s.normalizeGlobalInputTl('ja'), 'ja');
assert.strictEqual(s.normalizeGlobalInputTl('EN'), 'en');
assert.strictEqual(s.normalizeGlobalInputTl('xx'), 'en');
assert.strictEqual(s.normalizeGlobalInputTl(undefined), 'en');

assert.strictEqual(
  s.resolveInputTranslateMode({
    enabled: true,
    siteAllowed: true,
    globalInputTranslate: true,
  }),
  'site'
);
assert.strictEqual(
  s.resolveInputTranslateMode({
    enabled: true,
    siteAllowed: false,
    globalInputTranslate: true,
  }),
  'global'
);
assert.strictEqual(
  s.resolveInputTranslateMode({
    enabled: false,
    siteAllowed: true,
    globalInputTranslate: true,
  }),
  'global'
);
assert.strictEqual(
  s.resolveInputTranslateMode({
    enabled: false,
    siteAllowed: false,
    globalInputTranslate: false,
  }),
  'none'
);

assert.strictEqual(typeof s.getGlobalInputTranslate, 'function');
assert.strictEqual(typeof s.setGlobalInputTranslate, 'function');
assert.strictEqual(typeof s.getGlobalInputTl, 'function');
assert.strictEqual(typeof s.setGlobalInputTl, 'function');

console.log('settings-global-input: ok');
