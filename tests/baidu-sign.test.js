const assert = require('assert');
const { buildBaiduSign } = require('../shared/baidu-sign.js');

// appid + q + salt + secret → MD5（百度开放平台文档示例）
assert.strictEqual(
  buildBaiduSign('2015063000000001', 'apple', '1435660288', '12345678'),
  'f89f9594663708c1605f3d736d01d2d4'
);
console.log('baidu-sign: ok');
