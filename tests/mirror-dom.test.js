const assert = require('assert');
const m = require('../shared/mirror-dom.js');

// 1. URL 与 CSS 重写
assert.strictEqual(
  m.absolutizeUrl('/static/app.css', 'https://example.com/pages/chat'),
  'https://example.com/static/app.css'
);
assert.strictEqual(
  m.absolutizeUrl('data:image/png;base64,AA', 'https://example.com'),
  'data:image/png;base64,AA'
);
assert.strictEqual(
  m.absolutizeSrcset('a.png 1x, /b.png 2x', 'https://example.com/pages/chat'),
  'https://example.com/pages/a.png 1x, https://example.com/b.png 2x'
);
const rewritten = m.rewriteCssUrls(
  '.bg{background:url("/img/bg.png")} .icon{background:url(\'../icons/a.svg\')} @import "./theme.css";',
  'https://example.com/static/app.css'
);
assert.ok(rewritten.includes('url("https://example.com/img/bg.png")'), rewritten);
assert.ok(rewritten.includes("url('https://example.com/icons/a.svg')"), rewritten);
assert.ok(rewritten.includes('@import "https://example.com/static/theme.css"'), rewritten);

// 轻量 Fake DOM
class El {
  constructor(tag, attrs, text) {
    this.nodeType = 1;
    this.tagName = String(tag).toUpperCase();
    this.attrs = Object.assign({}, attrs || {});
    this.children = [];
    this.childNodes = this.children;
    this.textContent = text || '';
    this._innerHTML = '';
    this.style = { cssText: '' };
    this.parentNode = null;
  }
  get attributes() {
    return Object.keys(this.attrs).map((name) => ({ name, value: this.attrs[name] }));
  }
  getAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null;
  }
  setAttribute(name, value) {
    this.attrs[name] = String(value);
  }
  removeAttribute(name) {
    delete this.attrs[name];
  }
  get firstChild() {
    return this.children[0] || null;
  }
  get innerHTML() {
    if (this.children.length) return this.children.map((c) => c.outerHTML).join('');
    return this._innerHTML;
  }
  set innerHTML(v) {
    this._innerHTML = String(v);
  }
  get outerHTML() {
    const tag = this.tagName.toLowerCase();
    const attrs = Object.keys(this.attrs)
      .map((k) => ' ' + k + '="' + this.attrs[k] + '"')
      .join('');
    const inner = this.children.length
      ? this.children.map((c) => c.outerHTML).join('')
      : this.textContent || this._innerHTML;
    return '<' + tag + attrs + '>' + inner + '</' + tag + '>';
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
  cloneNode() {
    const copy = new El(this.tagName, this.attrs, this.textContent);
    copy._innerHTML = this._innerHTML;
    this.children.forEach((c) => copy.appendChild(c.cloneNode()));
    return copy;
  }
  querySelectorAll(selector) {
    const out = [];
    const walk = (node) => {
      for (const c of node.children) {
        const tag = c.tagName.toLowerCase();
        const attrMatch = selector.match(/^\[([\w-]+)(?:="([^"]+)")?\]$/);
        const want =
          (attrMatch &&
            c.getAttribute(attrMatch[1]) != null &&
            (attrMatch[2] === undefined ||
              c.getAttribute(attrMatch[1]) === attrMatch[2])) ||
          (selector.includes('script') &&
            (tag === 'script' || tag === 'noscript' || tag === 'base')) ||
          (selector.includes('meta[http-equiv="refresh" i]') &&
            tag === 'meta' &&
            /refresh/i.test(c.getAttribute('http-equiv') || '')) ||
          (selector.includes('style') && tag === 'style') ||
          (selector.includes('link[rel~="stylesheet"]') &&
            tag === 'link' &&
            /\bstylesheet\b/i.test(c.getAttribute('rel') || '')) ||
          (selector === '*' && tag !== '#text') ||
          tag === selector;
        if (want) out.push(c);
        walk(c);
      }
    };
    walk(this);
    return out;
  }
}

function makeDoc() {
  const html = new El('html', { class: 'dark', 'data-theme': 'dark' });
  const head = new El('head');
  head.appendChild(new El('script', {}, 'evil()'));
  head.appendChild(new El('meta', { 'http-equiv': 'refresh', content: '0' }));
  head.appendChild(new El('style', {}, '.conversation-container{color:red}'));
  head.appendChild(new El('link', { rel: 'stylesheet', href: '/static/app.css' }));
  html.appendChild(head);

  const body = new El('body', { class: 'gemini-body' });
  const sidebar = new El('aside', {}, 'ナビゲーション');
  body.appendChild(sidebar);

  const shell = new El('div', { class: 'app-shell' });
  const chat = new El('main', { class: 'conversation-container' });
  chat.appendChild(new El('p', { onclick: 'evil()' }, 'What the Data Shows'));
  chat.appendChild(
    new El('img', {
      src: '/logo.png',
      srcset: 'a.png 1x, /b.png 2x',
      onclick: 'alert(1)',
    })
  );
  chat.appendChild(new El('script', {}, 'bad()'));
  shell.appendChild(chat);
  body.appendChild(shell);
  html.appendChild(body);

  return {
    html,
    head,
    body,
    shell,
    chat,
    documentElement: html,
    title: 'Gemini',
    location: { href: 'https://gemini.google.com/app/123' },
    createElement: (tag) => new El(tag),
    querySelectorAll: (sel) => html.querySelectorAll(sel),
  };
}

// 2. 区域快照：仅采集聊天区，清理脚本/事件属性、URL 绝对化、保留样式与祖先链
{
  const doc = makeDoc();
  const snap = m.collectRegionSnapshot(doc, doc.chat, doc.location.href);
  assert.strictEqual(snap.title, 'Gemini');
  assert.deepStrictEqual(snap.bodyAttrs, [['class', 'gemini-body']]);
  assert.deepStrictEqual(snap.stylesheetUrls, [
    'https://gemini.google.com/static/app.css',
  ]);
  assert.ok(snap.styleHtml.includes('<style>.conversation-container{color:red}</style>'), snap.styleHtml);
  assert.ok(
    snap.styleHtml.includes('<link rel="stylesheet" href="https://gemini.google.com/static/app.css">'),
    snap.styleHtml
  );
  assert.deepStrictEqual(snap.ancestors, [
    { tag: 'div', attrs: [['class', 'app-shell']] },
  ]);
  assert.ok(!snap.regionHtml.includes('ナビゲーション'), '不应包含导航区');
  assert.ok(!snap.regionHtml.includes('evil()'), '应剥离脚本');
  assert.ok(!snap.regionHtml.includes('onclick'), '应剥离事件属性');
  assert.ok(
    snap.regionHtml.includes('https://gemini.google.com/logo.png'),
    snap.regionHtml
  );
  assert.ok(
    snap.regionHtml.includes('https://gemini.google.com/app/a.png 1x'),
    snap.regionHtml
  );
}

// 3. 生成 iframe srcdoc：完整还原原页 html/body 属性、样式、祖先链与聊天区
{
  const doc = makeDoc();
  const snap = m.collectRegionSnapshot(doc, doc.chat, doc.location.href);
  const html = m.buildSidePanelSrcdoc(snap);
  assert.ok(html.startsWith('<!doctype html>'), html.slice(0, 40));
  assert.ok(html.includes('<html class="dark" data-theme="dark">'), html);
  assert.ok(html.includes('<body class="gemini-body">'), html);
  assert.ok(html.includes('<base href="https://gemini.google.com/app/123">'), html);
  assert.ok(html.includes('.conversation-container{color:red}'), '应包含内联 <style>');
  assert.ok(
    html.includes('<link rel="stylesheet" href="https://gemini.google.com/static/app.css">'),
    '应包含外链样式表'
  );
  assert.ok(
    html.includes('<div class="app-shell" data-zh2q-wrapper="1">'),
    '应还原祖先链'
  );
  assert.ok(
    html.includes('data-zh2q-region="1"'),
    '聊天区应带区域标记'
  );
  assert.ok(html.includes('data-zh2q-adapt="1"'), '应包含窄栏适配样式');
  assert.ok(!html.includes('onclick'), '不应保留事件属性');
  assert.ok(!html.includes('evil()'), '不应保留原页脚本');
  assert.ok(
    !/svg\s*\{[^}]*max-width\s*:\s*100%/i.test(html),
    '适配样式不应放大 svg 图标'
  );
}

// 4. 已抓取的外链 CSS 原地替换 <link>，保持层叠顺序
{
  const doc = makeDoc();
  const snap = m.collectRegionSnapshot(doc, doc.chat, doc.location.href);
  const html = m.buildSidePanelSrcdoc(snap, [
    {
      url: 'https://gemini.google.com/static/app.css',
      css: '.conversation-container{color:blue}',
    },
  ]);
  assert.ok(html.includes('.conversation-container{color:blue}'), '应内联外链 CSS');
  assert.ok(
    !html.includes('<link rel="stylesheet" href="https://gemini.google.com/static/app.css">'),
    '已内联的 <link> 应被替换'
  );
  const inlineIdx = html.indexOf('.conversation-container{color:red}');
  const fetchedIdx = html.indexOf('.conversation-container{color:blue}');
  assert.ok(inlineIdx >= 0 && fetchedIdx > inlineIdx, '应保持原 <style> 在 <link> 之前的顺序');
}

// 6. 输入框（composer）不进入快照：避免用户打字时触发侧边面板重建
{
  const doc = makeDoc();
  const form = new El('form', { class: 'composer' });
  form.appendChild(new El('div', { contenteditable: 'true', class: 'ProseMirror' }, 'steam'));
  form.appendChild(new El('button', { type: 'submit' }, '发送'));
  doc.chat.appendChild(form);
  const textForm = new El('form', {});
  textForm.appendChild(new El('textarea', { placeholder: '另一个输入框' }, '草稿'));
  doc.chat.appendChild(textForm);
  // contenteditable="false" 的消息内容不是输入框，应保留
  doc.chat.appendChild(new El('div', { contenteditable: 'false' }, '消息正文'));

  const snap = m.collectRegionSnapshot(doc, doc.chat, doc.location.href);
  assert.ok(!snap.regionHtml.includes('composer'), '应整体移除输入表单');
  assert.ok(!snap.regionHtml.includes('发送'), '输入表单内的按钮也应一并移除');
  assert.ok(!snap.regionHtml.includes('textarea'), '应移除 textarea');
  assert.ok(!snap.regionHtml.includes('草稿'), 'textarea 内容不应进入快照');
  assert.ok(snap.regionHtml.includes('消息正文'), 'contenteditable=false 的内容应保留');
  assert.ok(snap.regionHtml.includes('What the Data Shows'), '对话内容应保留');
}

// 7. 用户在输入框打字时，快照内容保持不变（不会触发重建）
{
  const doc = makeDoc();
  const form = new El('form', {});
  const editor = new El('div', { contenteditable: 'true' }, '');
  form.appendChild(editor);
  doc.chat.appendChild(form);
  const before = m.collectRegionSnapshot(doc, doc.chat, doc.location.href).regionHtml;
  editor.textContent = 'steam 冬季促销';
  const after = m.collectRegionSnapshot(doc, doc.chat, doc.location.href).regionHtml;
  assert.strictEqual(after, before, '打字前后快照应完全一致');
}

// 8. 代码块里带 contenteditable 的正文不是输入框，必须保留内容
{
  const doc = makeDoc();
  const block = new El('div', { class: 'code-block' });
  block.appendChild(new El('div', { class: 'code-header' }, '写作'));
  const pre = new El('pre', {});
  pre.appendChild(
    new El('code', { contenteditable: 'true', class: 'language-写作' }, 'Always respond in Japanese.')
  );
  block.appendChild(pre);
  doc.chat.appendChild(block);
  // 包着大量对话内容的 <form> 不应被整体移除，只移除其中的输入框
  const bigForm = new El('form', {});
  bigForm.appendChild(new El('div', { contenteditable: 'true' }, 'draft'));
  bigForm.appendChild(new El('p', {}, 'A very long conversation paragraph that makes the form big.'));
  bigForm.appendChild(
    new El('p', {}, 'Another long paragraph of conversation content inside the same form element.')
  );
  doc.chat.appendChild(bigForm);

  const snap = m.collectRegionSnapshot(doc, doc.chat, doc.location.href);
  assert.ok(snap.regionHtml.includes('Always respond in Japanese.'), '代码块正文应保留');
  assert.ok(!snap.regionHtml.includes('contenteditable'), '可编辑属性应被去掉');
  assert.ok(!snap.regionHtml.includes('draft'), '表单内的输入框内容应移除');
  assert.ok(
    snap.regionHtml.includes('makes the form big') && snap.regionHtml.includes('inside the same form'),
    '表单内的对话正文应保留'
  );
}

// 9. 不在表单里的只读文本域（代码块正文）不能被当作输入框删除
{
  const doc = makeDoc();
  const block = new El('div', { class: 'code-block' });
  block.appendChild(new El('div', {}, '写作'));
  block.appendChild(
    new El('textarea', { readonly: 'readonly', class: 'code-body' }, 'Always respond in Japanese.')
  );
  doc.chat.appendChild(block);
  const snap = m.collectRegionSnapshot(doc, doc.chat, doc.location.href);
  assert.ok(snap.regionHtml.includes('Always respond in Japanese.'), '只读文本域内容应保留');
}

// 9b. 不在表单里的普通文本域：有草稿文字时仍按输入框处理，不能让打字触发重建
{
  const doc = makeDoc();
  doc.chat.appendChild(new El('textarea', { placeholder: '追问' }, 'steam 冬季促销'));
  const snap = m.collectRegionSnapshot(doc, doc.chat, doc.location.href);
  assert.ok(!snap.regionHtml.includes('textarea'), '表单外的草稿文本域应移除');
  assert.ok(!snap.regionHtml.includes('冬季促销'), '草稿内容不应进入快照');
}

// 10. ChatGPT「写作块」（结构取自真实页面）：正文是不在表单里的可编辑编辑器，必须保留并允许翻译
{
  const doc = makeDoc();
  const surface = new El('div', {
    'data-client-defined-widget': 'writing_block',
    'data-testid': 'chatgpt-writing-block',
  });
  surface.appendChild(new El('div', { 'aria-hidden': 'true', class: 'bg' }, ''));
  const inner = new El('div', { class: 'relative', 'data-thread-reading-passage': '' });
  const header = new El('header', {}, '');
  header.appendChild(new El('span', {}, '写作'));
  header.appendChild(new El('button', { 'aria-label': '复制写作块' }, ''));
  inner.appendChild(header);
  const content = new El('div', { 'data-markdown-copy-content': 'true', dir: 'auto' });
  const editor = new El('div', { class: 'writing-block-editor' });
  const editable = new El('div', {
    contenteditable: 'true',
    'aria-label': '开始写作',
    'aria-multiline': 'true',
    role: 'textbox',
    translate: 'no',
    class: 'ProseMirror',
  });
  const p = new El('p', { dir: 'auto' }, '');
  p.appendChild(
    new El(
      'span',
      {},
      'Always respond in Japanese (日本語) in every conversation, including new chats. Never use Chinese (中文), Simplified Chinese, or Traditional Chinese unless I explicitly request it. This is my permanent language preference.'
    )
  );
  editable.appendChild(p);
  editor.appendChild(editable);
  content.appendChild(editor);
  inner.appendChild(content);
  surface.appendChild(inner);
  doc.chat.appendChild(surface);
  // 同页底部真正的输入框（在 <form> 里）仍要移除
  const form = new El('form', {});
  form.appendChild(new El('div', { contenteditable: 'true', class: 'ProseMirror' }, 'steam'));
  doc.chat.appendChild(form);

  const snap = m.collectRegionSnapshot(doc, doc.chat, doc.location.href);
  assert.ok(
    snap.regionHtml.includes('Always respond in Japanese (日本語) in every conversation'),
    '写作块正文必须保留'
  );
  assert.ok(snap.regionHtml.includes('writing-block-editor'), '写作块外壳应保留');
  assert.ok(!snap.regionHtml.includes('contenteditable'), '可编辑属性应去掉，正文变为静态文本');
  assert.ok(!/role="textbox"/.test(snap.regionHtml), '文本框角色应去掉');
  assert.ok(!/translate="no"/.test(snap.regionHtml), '禁止翻译标记应去掉');
  assert.ok(!snap.regionHtml.includes('steam'), '表单里的输入框仍应移除');
  assert.ok(snap.regionHtml.includes('What the Data Shows'), '其余对话内容应保留');
}

// 11. 不在表单里、等待输入（几乎没有文字）的可编辑元素仍视为输入框，避免打字时触发重建
{
  const doc = makeDoc();
  const editor = new El('div', { contenteditable: 'true', role: 'textbox', 'data-placeholder': '提问' }, '');
  doc.chat.appendChild(editor);
  const snap = m.collectRegionSnapshot(doc, doc.chat, doc.location.href);
  assert.ok(!snap.regionHtml.includes('contenteditable'), '空的可编辑输入框应移除');
}

// 5. 挂载到 iframe：srcdoc 写入并在 load 后返回 iframe 文档
(async () => {
  const doc = makeDoc();
  const snap = m.collectRegionSnapshot(doc, doc.chat, doc.location.href);
  const loadHandlers = [];
  const fakeDoc = { body: new El('body') };
  const frame = {
    srcdoc: '',
    contentDocument: fakeDoc,
    addEventListener(type, fn) {
      if (type === 'load') loadHandlers.push(fn);
    },
  };
  const mounted = await m.mountSidePanelSnapshot(frame, snap);
  assert.strictEqual(mounted, fakeDoc);
  assert.ok(frame.srcdoc.includes('data-zh2q-region="1"'));
  assert.strictEqual(loadHandlers.length, 1);
  console.log('mirror-dom: ok');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
