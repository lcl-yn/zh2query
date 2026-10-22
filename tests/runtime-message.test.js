const assert = require('assert');
const {
  describeRuntimeError,
  isTransientRuntimeError,
} = require('../shared/runtime-message.js');

assert.strictEqual(
  isTransientRuntimeError(
    new Error('Could not establish connection. Receiving end does not exist.')
  ),
  true
);
assert.strictEqual(
  isTransientRuntimeError(new Error('The message port closed before a response was received.')),
  true
);
assert.strictEqual(isTransientRuntimeError(new Error('HTTP 404')), false);

const explained = describeRuntimeError(
  new Error('Could not establish connection. Receiving end does not exist.')
);
assert.match(explained, /重新加载/);
assert.doesNotMatch(explained, /Receiving end/);

console.log('runtime-message: ok');
