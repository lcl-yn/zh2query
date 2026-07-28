const assert = require('assert');
const {
  normalizeSite,
  normalizeTl,
  migrateSites,
  hostMatchesSite,
  hostMatchesAny,
  findSiteEntry,
  getTargetLang,
  DEFAULT_SITES,
} = require('../shared/sites.js');

assert.strictEqual(normalizeSite('wikipedia.org'), 'wikipedia.org');
assert.strictEqual(normalizeSite('https://en.wikipedia.org/wiki/Foo'), 'en.wikipedia.org');
assert.strictEqual(normalizeSite('www.foo.com/'), 'foo.com');
assert.strictEqual(normalizeSite(''), null);
assert.strictEqual(normalizeSite('not a domain'), null);

assert.strictEqual(normalizeTl('ja'), 'ja');
assert.strictEqual(normalizeTl('xx'), 'en');

assert.strictEqual(hostMatchesSite('en.wikipedia.org', 'wikipedia.org'), true);
assert.strictEqual(
  hostMatchesSite('en.wikipedia.org', { host: 'wikipedia.org', tl: 'ja' }),
  true
);
assert.strictEqual(hostMatchesSite('google.com.hk', { host: 'google.com', tl: 'en' }), false);

assert.strictEqual(
  hostMatchesAny('en.wikipedia.org', [
    { host: 'google.com', tl: 'en' },
    { host: 'wikipedia.org', tl: 'ja' },
  ]),
  true
);

const migrated = migrateSites(['google.com', 'wikipedia.org']);
assert.strictEqual(migrated.migrated, true);
assert.deepStrictEqual(migrated.sites, [
  { host: 'google.com', tl: 'en', enabled: true },
  { host: 'wikipedia.org', tl: 'en', enabled: true },
]);

const withEnabled = migrateSites([
  { host: 'wikipedia.org', tl: 'ja', enabled: false },
]);
assert.strictEqual(withEnabled.sites[0].enabled, false);

const {
  isSiteTranslateEnabled,
  normalizeSiteEnabled,
} = require('../shared/sites.js');
assert.strictEqual(normalizeSiteEnabled(undefined), true);
assert.strictEqual(normalizeSiteEnabled(false), false);
assert.strictEqual(
  isSiteTranslateEnabled('en.wikipedia.org', [
    { host: 'wikipedia.org', tl: 'ja', enabled: false },
  ]),
  false
);
assert.strictEqual(
  isSiteTranslateEnabled('en.wikipedia.org', [
    { host: 'wikipedia.org', tl: 'ja', enabled: true },
  ]),
  true
);

const entry = findSiteEntry('en.wikipedia.org', [
  { host: 'wikipedia.org', tl: 'ja' },
  { host: 'google.com', tl: 'en' },
]);
assert.strictEqual(entry.tl, 'ja');
assert.strictEqual(getTargetLang('www.google.com', DEFAULT_SITES), 'en');

console.log('sites: ok');
