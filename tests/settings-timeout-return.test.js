const assert = require('assert');
const s = require('../shared/settings.js');

assert.strictEqual(s.TIMEOUT_RETURN_KEY, 'timeoutReturn');

const store = { sync: {}, local: {} };
global.chrome = {
  storage: {
    sync: {
      get(defaults, cb) {
        const out = Object.assign({}, defaults, store.sync);
        if (cb) cb(out);
        return Promise.resolve(out);
      },
      set(values, cb) {
        Object.assign(store.sync, values);
        if (cb) cb();
        return Promise.resolve();
      },
    },
  },
};

async function run() {
  assert.strictEqual(await s.getTimeoutReturn(), false);
  await s.setTimeoutReturn(true);
  assert.strictEqual(await s.getTimeoutReturn(), true);
  assert.strictEqual(store.sync.timeoutReturn, true);
  await s.setTimeoutReturn(0);
  assert.strictEqual(await s.getTimeoutReturn(), false);
  console.log('settings-timeout-return: ok');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
