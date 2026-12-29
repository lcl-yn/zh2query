const assert = require('assert');
const {
  isContentEditable,
  isEditableField,
  getEditableText,
  writeEditableValue,
  dispatchEnterKey,
} = require('../shared/editable.js');

class FakeEvent {
  constructor(type, init) {
    this.type = type;
    this.bubbles = !!(init && init.bubbles);
    if (init && 'inputType' in init) this.inputType = init.inputType;
    if (init && 'data' in init) this.data = init.data;
  }
}
class FakeInputEvent extends FakeEvent {}
class FakeKeyboardEvent extends FakeEvent {
  constructor(type, init) {
    super(type, init);
    this.key = init && init.key;
    this.code = init && init.code;
    this.keyCode = init && init.keyCode;
    this.which = init && init.which;
  }
}

function makeTarget(props) {
  const events = [];
  return Object.assign(
    {
      nodeType: 1,
      events,
      dispatchEvent(e) {
        events.push(e);
        return true;
      },
    },
    props
  );
}

// --- isContentEditable ---
assert.strictEqual(
  isContentEditable(makeTarget({ tagName: 'DIV', isContentEditable: true })),
  true
);
assert.strictEqual(
  isContentEditable(makeTarget({ tagName: 'DIV', isContentEditable: false })),
  false
);
assert.strictEqual(
  isContentEditable(
    makeTarget({ tagName: 'DIV', isContentEditable: true, readOnly: true })
  ),
  false
);
assert.strictEqual(
  isContentEditable(
    makeTarget({
      tagName: 'DIV',
      isContentEditable: true,
      getAttribute: (k) => (k === 'aria-disabled' ? 'true' : null),
    })
  ),
  false
);
assert.strictEqual(
  isContentEditable(
    makeTarget({
      tagName: 'DIV',
      getAttribute: (k) => (k === 'contenteditable' ? 'true' : null),
    })
  ),
  true
);
assert.strictEqual(
  isContentEditable(
    makeTarget({
      tagName: 'DIV',
      getAttribute: (k) => (k === 'contenteditable' ? 'false' : null),
    })
  ),
  false
);
assert.strictEqual(
  isContentEditable(
    makeTarget({
      tagName: 'DIV',
      getAttribute: (k) => (k === 'contenteditable' ? '' : null),
    })
  ),
  true
);

// --- isEditableField ---
for (const type of ['text', 'search', 'url', '']) {
  assert.strictEqual(
    isEditableField(makeTarget({ tagName: 'INPUT', type })),
    true,
    `input type=${type}`
  );
}
for (const type of ['password', 'email', 'checkbox', 'button']) {
  assert.strictEqual(
    isEditableField(makeTarget({ tagName: 'INPUT', type })),
    false,
    `input type=${type}`
  );
}
assert.strictEqual(
  isEditableField(makeTarget({ tagName: 'INPUT', type: 'text', disabled: true })),
  false
);
assert.strictEqual(
  isEditableField(makeTarget({ tagName: 'TEXTAREA' })),
  true
);
assert.strictEqual(
  isEditableField(makeTarget({ tagName: 'DIV', isContentEditable: true })),
  true
);
assert.strictEqual(
  isEditableField(makeTarget({ tagName: 'DIV', isContentEditable: false })),
  false
);

// --- getEditableText ---
assert.strictEqual(
  getEditableText(
    makeTarget({
      tagName: 'DIV',
      isContentEditable: true,
      innerText: '腾讯\u00a0Codebuddy\n',
    })
  ).trim(),
  '腾讯 Codebuddy'
);
assert.strictEqual(
  getEditableText(makeTarget({ tagName: 'TEXTAREA', value: 'hello' })),
  'hello'
);

// --- writeEditableValue: contenteditable via execCommand ---
{
  const editor = makeTarget({
    tagName: 'DIV',
    isContentEditable: true,
    innerText: '腾讯codebuddy',
    focused: false,
    focus() {
      this.focused = true;
    },
  });
  const selected = [];
  const calls = [];
  const doc = {
    createRange() {
      return {
        selectNodeContents(node) {
          selected.push(node);
        },
      };
    },
    execCommand(cmd, _ui, value) {
      calls.push([cmd, value]);
      editor.innerText = value;
      return true;
    },
  };
  const sel = {
    ranges: [],
    removeAllRanges() {
      this.ranges = [];
    },
    addRange(r) {
      this.ranges.push(r);
    },
  };
  const win = { getSelection: () => sel, InputEvent: FakeInputEvent, Event: FakeEvent };

  assert.strictEqual(
    writeEditableValue(editor, 'Tencent Codebuddy', doc, win),
    true
  );
  assert.strictEqual(editor.focused, true);
  assert.strictEqual(selected[0], editor);
  assert.strictEqual(sel.ranges.length, 1);
  assert.deepStrictEqual(calls, [['insertText', 'Tencent Codebuddy']]);
  assert.strictEqual(getEditableText(editor), 'Tencent Codebuddy');
}

// --- writeEditableValue: contenteditable fallback ---
{
  const editor = makeTarget({
    tagName: 'DIV',
    isContentEditable: true,
    innerText: '你好',
    focus() {},
  });
  const doc = {
    createRange: () => ({ selectNodeContents() {} }),
    execCommand: () => false,
  };
  const win = { getSelection: () => null, InputEvent: FakeInputEvent, Event: FakeEvent };
  assert.strictEqual(writeEditableValue(editor, 'Hello', doc, win), true);
  assert.strictEqual(editor.textContent, 'Hello');
  assert.strictEqual(editor.events.length, 1);
  assert.strictEqual(editor.events[0].type, 'input');
  assert.strictEqual(editor.events[0].inputType, 'insertText');
  assert.strictEqual(editor.events[0].data, 'Hello');
}

// --- writeEditableValue: native input ---
{
  class FakeInput {
    constructor() {
      this.tagName = 'INPUT';
      this.value = '你好';
      this.events = [];
    }
    dispatchEvent(e) {
      this.events.push(e);
      return true;
    }
  }
  const proto = FakeInput.prototype;
  const setterCalls = [];
  Object.defineProperty(proto, 'value', {
    configurable: true,
    get() {
      return this._value || '';
    },
    set(v) {
      setterCalls.push(v);
      this._value = v;
    },
  });
  const input = new FakeInput();
  setterCalls.length = 0;
  const win = { Event: FakeEvent };
  assert.strictEqual(writeEditableValue(input, 'Hello', {}, win), true);
  assert.deepStrictEqual(setterCalls, ['Hello']);
  assert.deepStrictEqual(
    input.events.map((e) => e.type),
    ['input', 'change']
  );
}

// --- dispatchEnterKey ---
{
  const editor = makeTarget({ tagName: 'DIV', isContentEditable: true });
  assert.strictEqual(dispatchEnterKey(editor, { KeyboardEvent: FakeKeyboardEvent }), true);
  assert.strictEqual(editor.events.length, 1);
  assert.strictEqual(editor.events[0].type, 'keydown');
  assert.strictEqual(editor.events[0].key, 'Enter');
  assert.strictEqual(editor.events[0].keyCode, 13);
  assert.strictEqual(editor.events[0].bubbles, true);
}

console.log('editable: ok');
