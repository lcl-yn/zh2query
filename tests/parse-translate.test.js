const assert = require('assert');
const { parseTranslateResponse } = require('../shared/parse-translate.js');

const sample = [[['Wind and Cloud comics', '风云漫画', null, null, 10]]];
assert.strictEqual(parseTranslateResponse(sample), 'Wind and Cloud comics');

const multi = [[['Hello ', '你好'], ['world', '世界']]];
assert.strictEqual(parseTranslateResponse(multi), 'Hello world');

assert.strictEqual(parseTranslateResponse(['Hello']), 'Hello');
assert.strictEqual(
  parseTranslateResponse([['Complete works of Fengyun comics']]),
  'Complete works of Fengyun comics'
);
assert.strictEqual(
  parseTranslateResponse([['Hello'], [' world']]),
  'Hello world'
);

assert.throws(() => parseTranslateResponse(null));
assert.throws(() => parseTranslateResponse({}));
assert.throws(() => parseTranslateResponse([]));
console.log('parse-translate: ok');