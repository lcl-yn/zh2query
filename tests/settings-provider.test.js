const assert = require('assert');
const s = require('../shared/settings.js');

assert.strictEqual(s.TRANSLATE_PROVIDER_KEY, 'translateProvider');
assert.strictEqual(s.BAIDU_APP_ID_KEY, 'baiduAppId');
assert.strictEqual(s.BAIDU_SECRET_KEY, 'baiduSecret');
assert.strictEqual(typeof s.getTranslateProvider, 'function');
assert.strictEqual(typeof s.setBaiduCredentials, 'function');
console.log('settings-provider: ok');
