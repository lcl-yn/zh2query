const assert = require('assert');
const { md5Hex } = require('../shared/md5.js');

assert.strictEqual(md5Hex(''), 'd41d8cd98f00b204e9800998ecf8427e');
assert.strictEqual(md5Hex('abc'), '900150983cd24fb0d6963f7d28e17f72');
console.log('md5: ok');
