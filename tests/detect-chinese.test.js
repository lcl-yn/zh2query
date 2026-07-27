const assert = require('assert');
const { hasChinese } = require('../shared/detect-chinese.js');

assert.strictEqual(hasChinese('风云漫画'), true);
assert.strictEqual(hasChinese('hello 风云'), true);
assert.strictEqual(hasChinese('hello world'), false);
assert.strictEqual(hasChinese(''), false);
assert.strictEqual(hasChinese('123'), false);
console.log('detect-chinese: ok');
