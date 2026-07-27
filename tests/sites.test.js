const assert = require('assert');
const {
  normalizeSite,
  hostMatchesSite,
  hostMatchesAny,
} = require('../shared/sites.js');

assert.strictEqual(normalizeSite('wikipedia.org'), 'wikipedia.org');
assert.strictEqual(normalizeSite('https://en.wikipedia.org/wiki/Foo'), 'en.wikipedia.org');
assert.strictEqual(normalizeSite('www.foo.com/'), 'foo.com');
assert.strictEqual(normalizeSite(''), null);
assert.strictEqual(normalizeSite('not a domain'), null);

assert.strictEqual(hostMatchesSite('en.wikipedia.org', 'wikipedia.org'), true);
assert.strictEqual(hostMatchesSite('wikipedia.org', 'wikipedia.org'), true);
assert.strictEqual(hostMatchesSite('www.google.com', 'google.com'), true);
assert.strictEqual(hostMatchesSite('google.com.hk', 'google.com'), false);
assert.strictEqual(hostMatchesSite('evilgoogle.com', 'google.com'), false);

assert.strictEqual(
  hostMatchesAny('en.wikipedia.org', ['google.com', 'wikipedia.org']),
  true
);
assert.strictEqual(hostMatchesAny('example.com', ['google.com']), false);

console.log('sites: ok');
