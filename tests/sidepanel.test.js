const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');

class TextNode {
  constructor(value) {
    this.nodeType = 3;
    this.nodeValue = String(value);
    this.parentNode = null;
  }
}

class El {
  constructor(tag, attrs, children) {
    this.nodeType = 1;
    this.tagName = String(tag).toUpperCase();
    this.attrs = Object.assign({}, attrs || {});
    this.children = [];
    this.childNodes = this.children;
    this.parentNode = null;
    this.listeners = {};
    this.style = { cssText: '' };
    this.classList = {
      contains: (cls) =>
        String(this.attrs.class || '')
          .split(/\s+/)
          .includes(cls),
      toggle: (cls, force) => {
        const set = new Set(String(this.attrs.class || '').split(/\s+/).filter(Boolean));
        const next = force === undefined ? !set.has(cls) : !!force;
        if (next) set.add(cls);
        else set.delete(cls);
        this.attrs.class = Array.from(set).join(' ');
        return next;
      },
    };
    for (const c of children || []) this.appendChild(c);
  }
  get id() {
    return this.attrs.id || '';
  }
  get className() {
    return this.attrs.class || '';
  }
  get attributes() {
    return Object.keys(this.attrs).map((name) => ({ name, value: this.attrs[name] }));
  }
  get firstChild() {
    return this.children[0] || null;
  }
  getAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null;
  }
  hasAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attrs, name);
  }
  setAttribute(name, value) {
    this.attrs[name] = String(value);
  }
  removeAttribute(name) {
    delete this.attrs[name];
  }
  getAttributeNames() {
    return Object.keys(this.attrs);
  }
  get textContent() {
    return this.childNodes
      .map((c) => (c.nodeType === 3 ? c.nodeValue : c.textContent))
      .join('');
  }
  set textContent(value) {
    this.children.length = 0;
    if (value) this.appendChild(new TextNode(value));
  }
  get innerHTML() {
    return this.children.map((c) => c.outerHTML).join('');
  }
  get outerHTML() {
    return '<' + this.tagName.toLowerCase() + '>' + this.innerHTML + '</' + this.tagName.toLowerCase() + '>';
  }
  appendChild(child) {
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    this.children.push(child);
    return child;
  }
  removeChild(child) {
    const i = this.children.indexOf(child);
    if (i >= 0) this.children.splice(i, 1);
    child.parentNode = null;
    return child;
  }
  remove() {
    if (this.parentNode) this.parentNode.removeChild(this);
  }
  addEventListener(type, fn) {
    (this.listeners[type] || (this.listeners[type] = [])).push(fn);
  }
  dispatchEvent(event) {
    (this.listeners[event.type] || []).forEach((fn) => fn(event));
  }
  closest(sel) {
    let cur = this;
    while (cur) {
      if (cur.nodeType === 1 && sel.startsWith('#') && cur.id === sel.slice(1)) return cur;
      if (cur.nodeType === 1 && sel.startsWith('[') && cur.getAttribute(sel.slice(1, -1)) != null) return cur;
      cur = cur.parentNode;
    }
    return null;
  }
  querySelectorAll(sel) {
    const out = [];
    const walk = (n) => {
      for (const child of n.children || []) {
        if (child.nodeType !== 1) continue;
        if (sel === '*' || child.tagName === sel.toUpperCase() || child.id === sel.replace(/^#/, '')) {
          out.push(child);
        }
        walk(child);
      }
    };
    walk(this);
    return out;
  }
}

// 模拟侧边面板内的 iframe：srcdoc 赋值后解析出聊天区域内容并触发 load
class FakeFrame extends El {
  constructor() {
    super('iframe', { id: 'zh2q-sp-frame' });
    this._srcdoc = '';
    this.contentDocument = null;
  }
  get srcdoc() {
    return this._srcdoc;
  }
  set srcdoc(html) {
    this._srcdoc = String(html || '');
    const body = new El('body');
    const mainMatch = this._srcdoc.match(
      /<main[^>]*class="([^"]+)"[^>]*>([\s\S]*?)<\/main>/
    );
    if (mainMatch) {
      const main = new El('main', { class: mainMatch[1] });
      const pMatch = mainMatch[2].match(/<p[^>]*>([\s\S]*?)<\/p>/);
      if (pMatch) main.appendChild(new El('p', {}, [new TextNode(pMatch[1])]));
      body.appendChild(main);
    }
    this.contentDocument = {
      body,
      defaultView: {
        scrollY: 0,
        scrollTo() {},
        getComputedStyle: () => ({
          display: 'block',
          visibility: 'visible',
          getPropertyValue: () => '',
        }),
      },
      addEventListener() {},
    };
    setTimeout(() => {
      (this.listeners.load || []).forEach((fn) => fn({ type: 'load' }));
    }, 0);
  }
}

function createEnv() {
  const html = new El('html');
  const head = new El('head');
  const body = new El('body');
  html.appendChild(head);
  html.appendChild(body);

  const header = new El('div', { id: 'zh2q-sp-header' }, [
    new El('span', { id: 'zh2q-sp-status' }, [new TextNode('准备中…')]),
    new El('button', { id: 'zh2q-sp-toggle' }, [new TextNode('查看原文')]),
    new El('button', { id: 'zh2q-sp-refresh' }, [new TextNode('刷新')]),
    new El('button', { id: 'zh2q-sp-pick' }, [new TextNode('重选区域')]),
    new El('input', { id: 'zh2q-sp-follow' }),
    new El('button', { id: 'zh2q-sp-options' }, [new TextNode('设置')]),
  ]);
  const view = new El('div', { id: 'zh2q-sp-view' });
  const frame = new FakeFrame();
  const loading = new El('div', { id: 'zh2q-sp-loading' }, [new TextNode('正在载入聊天内容…')]);
  view.appendChild(frame);
  view.appendChild(loading);
  body.appendChild(header);
  body.appendChild(view);

  const messages = [];
  const runtimeListeners = [];
  const tabListeners = [];
  let snapshotCount = 0;

  const document = {
    documentElement: html,
    head,
    body,
    getElementById(id) {
      const all = [
        header,
        view,
        frame,
        loading,
        ...header.querySelectorAll('*'),
        ...view.querySelectorAll('*'),
      ];
      return all.find((el) => el.id === id) || null;
    },
    querySelectorAll(sel) {
      return html.querySelectorAll(sel);
    },
    createElement: (tag) => new El(tag),
    defaultView: {
      getComputedStyle: () => ({ getPropertyValue: () => '' }),
    },
  };

  const chrome = {
    runtime: {
      lastError: null,
      onMessage: { addListener: (fn) => runtimeListeners.push(fn) },
      sendMessage(message, cb) {
        messages.push(message);
        if (message.type === 'SIDE_PANEL_SNAPSHOT') {
          snapshotCount++;
          cb({
            ok: true,
            tabId: message.tabId || 42,
            snapshot: {
              url: 'https://gemini.google.com/app',
              htmlAttrs: [['class', 'dark']],
              bodyAttrs: [['class', 'gemini-body']],
              ancestors: [],
              regionHtml: '<main class="conversation-container" data-zh2q-region="1"><p>What the Data Shows</p></main>',
              styleHtml: '<style>.conversation-container{color:red}</style>',
              stylesheetUrls: [],
              extraStyles: [],
              capturedAt: Date.now(),
            },
            fetchedStyles: [],
          });
        } else if (message.type === 'TRANSLATE') {
          cb({ ok: true, text: '译：' + String(message.text || '') });
        } else {
          cb({ ok: true });
        }
      },
      openOptionsPage() {},
    },
    tabs: {
      query: () => Promise.resolve([{ id: 42 }]),
      onActivated: { addListener: (fn) => tabListeners.push(fn) },
    },
  };

  const sandbox = {
    console,
    Promise,
    Date,
    setTimeout,
    clearTimeout,
    setInterval: () => 1,
    clearInterval() {},
    URL,
    URLSearchParams,
    document,
    chrome,
    window: {},
  };
  vm.createContext(sandbox);
  for (const file of [
    'shared/runtime-message.js',
    'shared/mirror-translate.js',
    'shared/mirror-dom.js',
    'sidepanel.js',
  ]) {
    vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), sandbox, {
      filename: file,
    });
  }

  return {
    document,
    frame,
    loading,
    messages,
    runtimeListeners,
    tabListeners,
    get content() {
      return frame.contentDocument && frame.contentDocument.body;
    },
    get snapshotCount() {
      return snapshotCount;
    },
  };
}

async function flush() {
  await new Promise((r) => setTimeout(r, 60));
}

async function run() {
  const env = createEnv();
  await flush();

  // 1. 启动即采集当前标签页并在隔离 iframe 中渲染、翻译
  assert.ok(env.messages.some((m) => m.type === 'SIDE_PANEL_SNAPSHOT' && m.tabId === 42));
  assert.ok(env.frame.srcdoc.includes('data-zh2q-region="1"'), '应把聊天区渲染进隔离 iframe');
  assert.ok(env.frame.srcdoc.includes('.conversation-container{color:red}'), '应带入原站样式');
  const tr = env.messages.find((m) => m.type === 'TRANSLATE');
  assert.ok(tr);
  assert.strictEqual(tr.tl, 'zh-CN');
  assert.strictEqual(tr.sl, 'auto');
  assert.ok(env.content.textContent.includes('译：What the Data Shows'), env.content.textContent);
  assert.ok(env.document.getElementById('zh2q-sp-status').textContent.includes('已翻译'));

  // 2. 原文 / 译文切换只影响侧边面板副本
  const toggleBtn = env.document.getElementById('zh2q-sp-toggle');
  toggleBtn.dispatchEvent({ type: 'click' });
  assert.ok(env.content.textContent.includes('What the Data Shows'));
  assert.ok(!env.content.textContent.includes('译：What the Data Shows'));
  toggleBtn.dispatchEvent({ type: 'click' });
  assert.ok(env.content.textContent.includes('译：What the Data Shows'));

  // 3. 刷新命中缓存，不重复翻译
  const before = env.messages.filter((m) => m.type === 'TRANSLATE').length;
  env.document.getElementById('zh2q-sp-refresh').dispatchEvent({ type: 'click' });
  await flush();
  assert.strictEqual(env.messages.filter((m) => m.type === 'TRANSLATE').length, before);
  assert.ok(env.content.textContent.includes('译：What the Data Shows'));

  // 4. 框选区域完成后立即重新采集
  const beforeSnap = env.snapshotCount;
  env.runtimeListeners.forEach((fn) =>
    fn({ type: 'SIDE_PANEL_REGION_PICKED', selector: 'main.conversation-container' })
  );
  await flush();
  assert.ok(env.snapshotCount > beforeSnap);
  assert.ok(env.content.textContent.includes('译：What the Data Shows'));

  console.log('sidepanel: ok');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
