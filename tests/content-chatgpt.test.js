const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');

class FakeEvent {
  constructor(type, init) {
    this.type = type;
    this.bubbles = !!(init && init.bubbles);
    this.inputType = init && init.inputType;
    this.data = init && init.data;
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

function createEnv(options) {
  const opts = Object.assign(
    {
      globalInputTranslate: true,
      globalInputTl: 'en',
      enabled: true,
      timeoutReturn: false,
      translateOk: true,
      translateText: 'Please translate this text for me.',
    },
    options
  );
  const listeners = {};
  const sentMessages = [];
  const editor = {
    tagName: 'DIV',
    nodeType: 1,
    id: 'prompt-textarea',
    isContentEditable: true,
    getAttribute: () => null,
    innerText: '请把需要翻译的文字或图片发给我。你想翻译成中文还是日语？',
    focused: false,
    events: [],
    focus() {
      this.focused = true;
    },
    dispatchEvent(e) {
      this.events.push(e);
      return true;
    },
  };

  const document = {
    readyState: 'complete',
    activeElement: editor,
    addEventListener(type, fn) {
      (listeners[type] || (listeners[type] = [])).push(fn);
    },
    querySelector(sel) {
      if (sel === '[contenteditable="true"]' || sel === '#prompt-textarea') {
        return editor;
      }
      return null;
    },
    contains: () => true,
    createRange: () => ({ selectNodeContents() {} }),
    execCommand(cmd, _ui, value) {
      if (cmd === 'insertText') {
        editor.innerText = value;
        return true;
      }
      return false;
    },
  };

  const chrome = {
    storage: {
      sync: {
        get(defaults, cb) {
          cb(
            Object.assign({}, defaults, {
              enabled: opts.enabled,
              sites: null,
              globalInputTranslate: opts.globalInputTranslate,
              globalInputTl: opts.globalInputTl,
              timeoutReturn: opts.timeoutReturn,
            })
          );
        },
      },
      onChanged: { addListener() {} },
    },
    runtime: {
      sendMessage(msg, cb) {
        sentMessages.push(msg);
        if (msg.type === 'TRANSLATE') {
          cb(
            opts.translateOk
              ? { ok: true, text: opts.translateText }
              : { ok: false, error: 'all providers failed' }
          );
        } else {
          cb({ ok: true });
        }
      },
    },
  };

  const sandbox = {
    console,
    URL,
    URLSearchParams,
    setTimeout,
    clearTimeout,
    Promise,
    Event: FakeEvent,
    InputEvent: FakeInputEvent,
    KeyboardEvent: FakeKeyboardEvent,
    HTMLFormElement: class HTMLFormElement {},
    location: { hostname: 'chatgpt.com', href: 'https://chatgpt.com/', pathname: '/', search: '' },
    sessionStorage: { getItem: () => null, setItem() {} },
    document,
    window: {
      getSelection: () => null,
      Event: FakeEvent,
      InputEvent: FakeInputEvent,
      KeyboardEvent: FakeKeyboardEvent,
    },
    chrome,
  };
  vm.createContext(sandbox);
  for (const file of [
    'shared/sites.js',
    'shared/runtime-message.js',
    'shared/editable.js',
    'content.js',
  ]) {
    vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), sandbox, {
      filename: file,
    });
  }

  function fireKey(extra) {
    const event = Object.assign(
      {
        key: 'Enter',
        code: 'Enter',
        keyCode: 13,
        which: 13,
        target: editor,
        isComposing: false,
        repeat: false,
        shiftKey: false,
        altKey: false,
        defaultPrevented: false,
        preventDefault() {
          this.defaultPrevented = true;
        },
        stopPropagation() {
          this.stopPropagationCalled = true;
        },
        stopImmediatePropagation() {
          this.stopImmediatePropagationCalled = true;
        },
      },
      extra
    );
    for (const fn of listeners.keydown || []) fn(event);
    return event;
  }

  return { editor, sentMessages, fireKey };
}

async function run() {
  // 1. ChatGPT 富文本输入框：全局模式 Enter 翻译并重新提交
  {
    const env = createEnv();
    const ev = env.fireKey();
    assert.strictEqual(ev.defaultPrevented, true, 'Enter 应被拦截');
    assert.strictEqual(env.sentMessages.length, 1);
    assert.strictEqual(env.sentMessages[0].type, 'TRANSLATE');
    assert.strictEqual(env.sentMessages[0].tl, 'en');
    assert.strictEqual(env.sentMessages[0].text, env.editor.innerText);

    await new Promise((r) => setTimeout(r, 80));
    assert.strictEqual(env.editor.innerText, 'Please translate this text for me.');
    assert.strictEqual(env.editor.focused, true);
    assert.strictEqual(env.editor.events.length, 1);
    assert.strictEqual(env.editor.events[0].type, 'keydown');
    assert.strictEqual(env.editor.events[0].key, 'Enter');
  }

  // 2. Alt+Enter 跳过翻译
  {
    const env = createEnv();
    const ev = env.fireKey({ altKey: true });
    assert.strictEqual(ev.defaultPrevented, false);
    assert.strictEqual(env.sentMessages.length, 1);
    assert.strictEqual(env.sentMessages[0].type, 'RECORD_TRANSLATE_STATUS');
    assert.strictEqual(env.sentMessages[0].outcome, 'bypassed');
  }

  // 3. Shift+Enter 换行不拦截
  {
    const env = createEnv();
    const ev = env.fireKey({ shiftKey: true });
    assert.strictEqual(ev.defaultPrevented, false);
    assert.strictEqual(env.sentMessages.length, 0);
  }

  // 4. 无中文不拦截
  {
    const env = createEnv();
    env.editor.innerText = 'Hello ChatGPT';
    const ev = env.fireKey();
    assert.strictEqual(ev.defaultPrevented, false);
    assert.strictEqual(env.sentMessages.length, 0);
  }

  // 5. 目标语言生效（中译日）
  {
    const env = createEnv({ globalInputTl: 'ja', translateText: '日本語訳' });
    env.fireKey();
    assert.strictEqual(env.sentMessages[0].tl, 'ja');
    await new Promise((r) => setTimeout(r, 80));
    assert.strictEqual(env.editor.innerText, '日本語訳');
  }

  // 6. timeoutReturn 开启 + 翻译失败：写回原文，不派发 Enter，不提交
  {
    const env = createEnv({ timeoutReturn: true, translateOk: false });
    const original = env.editor.innerText;
    const ev = env.fireKey();
    assert.strictEqual(ev.defaultPrevented, true);
    await new Promise((r) => setTimeout(r, 80));
    assert.strictEqual(env.editor.innerText, original);
    assert.strictEqual(env.editor.focused, false);
    assert.strictEqual(env.editor.events.length, 0, '不应触发页面回车');
    assert.strictEqual(env.sentMessages.length, 1);
    assert.strictEqual(env.sentMessages[0].type, 'TRANSLATE');
  }

  // 7. timeoutReturn 关闭 + 翻译失败：保持原行为，回退原文并提交
  {
    const env = createEnv({ timeoutReturn: false, translateOk: false });
    const original = env.editor.innerText;
    env.fireKey();
    await new Promise((r) => setTimeout(r, 80));
    assert.strictEqual(env.editor.innerText, original);
    assert.strictEqual(env.editor.events.length, 1);
    assert.strictEqual(env.editor.events[0].key, 'Enter');
  }

  // 8. timeoutReturn 开启 + 翻译成功：正常写回并提交
  {
    const env = createEnv({ timeoutReturn: true });
    env.fireKey();
    await new Promise((r) => setTimeout(r, 80));
    assert.strictEqual(env.editor.innerText, 'Please translate this text for me.');
    assert.strictEqual(env.editor.events.length, 1);
    assert.strictEqual(env.editor.events[0].key, 'Enter');
  }

  console.log('content-chatgpt: ok');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
