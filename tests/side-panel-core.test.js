const assert = require('assert');
const core = require('../shared/side-panel-core.js');

// 轻量假 DOM，用于验证核心逻辑（无需 jsdom）
function makeNode(tagName, attrs, children, text) {
  const attrMap = Object.assign({}, attrs || {});
  const node = {
    nodeType: tagName === '#text' ? 3 : 1,
    tagName: tagName === '#text' ? undefined : tagName.toUpperCase(),
    nodeValue: text || '',
    childNodes: children || [],
    parentNode: null,
    style: { cssText: '' },
    className: attrMap.class || '',
    id: attrMap.id || '',
    rect: attrMap._rect || { width: 0, height: 0, left: 0, top: 0 },
    computed: attrMap._computed || {},
    getAttribute(name) {
      return Object.prototype.hasOwnProperty.call(attrMap, name)
        ? attrMap[name]
        : null;
    },
    hasAttribute(name) {
      return Object.prototype.hasOwnProperty.call(attrMap, name);
    },
    getAttributeNames() {
      return Object.keys(attrMap);
    },
    setAttribute(name, value) {
      attrMap[name] = String(value);
      if (name === 'class') this.className = String(value);
      if (name === 'id') this.id = String(value);
    },
    removeAttribute(name) {
      delete attrMap[name];
    },
    getBoundingClientRect() {
      return this.rect;
    },
    appendChild(child) {
      child.parentNode = this;
      this.childNodes.push(child);
      return child;
    },
    removeChild(child) {
      const idx = this.childNodes.indexOf(child);
      if (idx >= 0) this.childNodes.splice(idx, 1);
      child.parentNode = null;
      return child;
    },
    remove() {
      if (this.parentNode) this.parentNode.removeChild(this);
    },
    cloneNode(deep) {
      const copy = makeNode(
        this.nodeType === 3 ? '#text' : this.tagName,
        attrMap,
        [],
        this.nodeValue
      );
      copy.style.cssText = this.style.cssText;
      copy.computed = Object.assign({}, this.computed);
      copy.rect = this.rect;
      if (deep) {
        for (const child of this.childNodes) {
          copy.appendChild(child.cloneNode(true));
        }
      }
      return copy;
    },
    closest(sel) {
      let cur = this;
      while (cur) {
        if (sel.startsWith('#') && cur.id === sel.slice(1)) return cur;
        if (sel.startsWith('[') && cur.hasAttribute(sel.slice(1, -1))) return cur;
        cur = cur.parentNode;
      }
      return null;
    },
    querySelectorAll(selector) {
      const out = [];
      const walk = (n) => {
        for (const child of n.childNodes || []) {
          if (child.nodeType === 1) {
            if (matches(child, selector)) out.push(child);
            walk(child);
          }
        }
      };
      walk(this);
      return out;
    },
    matches(selector) {
      return matches(this, selector);
    },
  };
  if (text && node.nodeType === 1) {
    const textNode = makeNode('#text', {}, [], text);
    node.appendChild(textNode);
  }
  for (const child of node.childNodes) child.parentNode = node;
  return node;
}

function matchSimple(el, sel) {
  if (sel === '*') return true;
  if (sel.startsWith('[')) {
    const name = sel.slice(1, -1).split('=')[0];
    return el.hasAttribute(name);
  }
  const nth = sel.match(/:nth-of-type\((\d+)\)$/);
  if (nth) {
    sel = sel.slice(0, -nth[0].length);
    const siblings = (el.parentNode && el.parentNode.childNodes || []).filter(
      (s) => s.nodeType === 1 && s.tagName === el.tagName
    );
    if (siblings.indexOf(el) + 1 !== Number(nth[1])) return false;
  }
  const tagMatch = sel.match(/^[a-z0-9]+/i);
  if (tagMatch && el.tagName !== tagMatch[0].toUpperCase()) return false;
  const classes = Array.from(sel.matchAll(/\.([^\s.:#[]+)/g)).map((m) => m[1]);
  if (classes.length) {
    const own = (el.className || '').split(/\s+/);
    if (!classes.every((c) => own.includes(c))) return false;
  }
  const idMatch = sel.match(/#([\w-]+)/);
  if (idMatch && el.id !== idMatch[1]) return false;
  return true;
}

function matches(el, selector) {
  return selector
    .split(',')
    .map((s) => s.trim())
    .some((sel) => {
      const parts = sel.split(/\s+/).filter(Boolean);
      let cur = el;
      for (let i = parts.length - 1; i >= 0; i--) {
        if (!cur || !matchSimple(cur, parts[i])) return false;
        if (i > 0) cur = cur.parentNode;
      }
      return true;
    });
}

function makeDoc(body) {
  const all = [];
  const walk = (n) => {
    for (const child of n.childNodes || []) {
      if (child.nodeType === 1) {
        all.push(child);
        walk(child);
      }
    }
  };
  walk(body);
  return {
    body,
    documentElement: body,
    defaultView: {
      getComputedStyle(el) {
        const styles = Object.assign(
          {
            display: 'block',
            color: 'rgb(0, 0, 0)',
            fontSize: '16px',
            backgroundColor: 'rgba(0, 0, 0, 0)',
            fontFamily: 'Arial',
            lineHeight: '24px',
            padding: '0px',
            margin: '0px',
          },
          el.computed || {}
        );
        return {
          getPropertyValue(prop) {
            const camel = prop.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
            return styles[prop] || styles[camel] || '';
          },
        };
      },
    },
    createElement(tag) {
      return makeNode(tag);
    },
    querySelectorAll(sel) {
      return all.filter((el) => matches(el, sel));
    },
    getElementById(id) {
      return all.find((el) => el.id === id) || null;
    },
    _all: all,
  };
}

function makeGeminiLikeDoc() {
  const sidebar = makeNode('aside', { class: 'nav-sidebar' }, [
    makeNode('div', {}, [], '新しいチャット'),
    makeNode('div', {}, [], 'スレッドを検索'),
    makeNode('div', {}, [], 'Artificial intelligence'),
    makeNode('div', {}, [], 'OKX 価格予測'),
  ]);
  sidebar.rect = { width: 220, height: 900, left: 0, top: 0 };
  sidebar.computed = { color: 'rgb(30, 30, 30)' };

  const chat = makeNode('main', { class: 'conversation-container' }, [
    makeNode('div', { class: 'user-query' }, [
      makeNode('p', {}, [], 'Will this lead to more unemployment?'),
    ]),
    makeNode('div', { class: 'model-response' }, [
      makeNode('h2', {}, [], 'What the Data Shows'),
      makeNode('ul', {}, [
        makeNode('li', {}, [], 'Job Creation vs. Displacement: The NEEF predicts...'),
        makeNode('li', {}, [], 'Low Mass Layoffs So Far: According to the December 2026...'),
      ]),
      makeNode('h2', {}, [], 'Who Faces the Highest Risk?'),
      makeNode('p', {}, [], 'Even if total unemployment stays low...'),
    ]),
  ]);
  chat.rect = { width: 720, height: 740, left: 240, top: 40 };
  chat.computed = {
    display: 'flex',
    flexDirection: 'column',
    flex: '0 0 720px',
    width: '720px',
    minWidth: '720px',
    padding: '24px',
    color: 'rgb(31, 31, 31)',
  };

  const body = makeNode('body', { class: 'app-body' }, [sidebar, chat]);
  body.rect = { width: 1440, height: 900, left: 0, top: 0 };

  return { doc: makeDoc(body), chat, sidebar, body };
}

// 1. 自动识别跳过左侧导航，定位聊天主区域
{
  const { doc, chat } = makeGeminiLikeDoc();
  assert.strictEqual(core.detectChatContainer(doc), chat);
}

// 2. 长对话：容器高度超过 3 屏、视口变窄时仍应识别整段对话，而不是内部的某个列表
{
  const { doc, chat } = makeGeminiLikeDoc();
  chat.rect = { width: 420, height: 4200, left: 220, top: -1500 };
  doc.defaultView = { innerWidth: 760, innerHeight: 900 };
  assert.strictEqual(core.detectChatContainer(doc), chat);
}

// 3. 内层列表得分更高时，应向上兜底到包含它的完整对话容器
{
  const list = makeNode('ul', { class: 'message-list' }, [
    makeNode('li', {}, [], 'Job Creation vs. Displacement: The NEEF predicts...'),
    makeNode('li', {}, [], 'Low Mass Layoffs So Far: According to the December 2026...'),
    makeNode('li', {}, [], 'Wage Pressure: Employers keep raising entry-level pay...'),
    makeNode('li', {}, [], 'Reskilling: Community colleges expand short programs...'),
  ]);
  list.rect = { width: 420, height: 300, left: 220, top: 40 };
  const chat = makeNode('main', { class: 'conversation-container' }, [
    makeNode('h2', {}, [], 'What the Data Shows'),
    list,
  ]);
  chat.rect = { width: 420, height: 520, left: 220, top: 40 };
  const body = makeNode('body', {}, [chat]);
  body.rect = { width: 760, height: 900, left: 0, top: 0 };
  const doc = makeDoc(body);
  doc.defaultView = { innerWidth: 760, innerHeight: 900 };
  assert.strictEqual(core.detectChatContainer(doc), chat);
}

// 4. 无合适候选时返回 null 而不是 body
{
  const body = makeNode('body', {}, [
    makeNode('div', {}, [], 'hi'),
  ]);
  body.rect = { width: 1440, height: 900, left: 0, top: 0 };
  assert.strictEqual(core.detectChatContainer(makeDoc(body)), null);
}

// 3. 克隆保留样式类与计算样式，不保留 id/on*/script/contenteditable
{
  const { doc, chat } = makeGeminiLikeDoc();
  chat.setAttribute('id', 'chat-main');
  chat.setAttribute('onclick', 'alert(1)');
  const p = chat.childNodes[0].childNodes[0];
  p.setAttribute('id', 'query-text');
  p.setAttribute('contenteditable', 'true');
  p.setAttribute('tabindex', '0');
  p.appendChild(makeNode('script', {}, [], 'evil()'));
  p.appendChild(makeNode('img', { src: '/logo.png', alt: 'Gemini logo' }));
  p.computed = {
    color: 'rgb(25, 25, 25)',
    fontSize: '18px',
    lineHeight: '28px',
    padding: '8px',
  };

  const clone = core.cloneRegionWithStyles(chat, doc);
  assert.ok(clone);
  assert.strictEqual(clone.getAttribute('id'), null);
  const clonedChat = clone.childNodes[0];
  assert.strictEqual(clonedChat.getAttribute('class'), 'conversation-container');
  assert.strictEqual(clonedChat.getAttribute('id'), null);
  assert.strictEqual(clonedChat.getAttribute('onclick'), null);
  assert.ok(clonedChat.style.cssText.includes('display: flex'));
  assert.ok(clonedChat.style.cssText.includes('color: rgb(31, 31, 31)'));
  assert.ok(
    !clonedChat.style.cssText.includes('720px'),
    '克隆根容器不能继承原页面固定宽度，否则在浮窗内被挤成窄条'
  );
  assert.ok(clonedChat.style.cssText.includes('width: 100%'));
  assert.ok(!clone.style.cssText.includes('720px'), '祖先包装链也不能带固定宽度');

  const clonedP = clonedChat.childNodes[0].childNodes[0];
  assert.strictEqual(clonedP.getAttribute('id'), null);
  assert.strictEqual(clonedP.getAttribute('contenteditable'), null);
  assert.strictEqual(clonedP.getAttribute('tabindex'), null);
  const clonedImg = clonedP.childNodes.find((c) => c.tagName === 'IMG');
  assert.strictEqual(clonedImg.getAttribute('alt'), 'Gemini logo');
  assert.ok(clonedP.style.cssText.includes('font-size: 18px'));
  assert.strictEqual(
    clonedP.childNodes.some((c) => c.tagName === 'SCRIPT'),
    false
  );
  assert.strictEqual(clonedP.childNodes[0].nodeValue, 'Will this lead to more unemployment?');
}

// 4. 选择器路径可唯一定位并稳定复现
{
  const { doc, chat } = makeGeminiLikeDoc();
  const p = chat.childNodes[0].childNodes[0];
  const selector = core.getElementSelector(p);
  assert.ok(selector.includes('main'));
  assert.ok(selector.includes('p'));
  assert.strictEqual(doc.querySelectorAll(selector).length, 1);
  assert.strictEqual(doc.querySelectorAll(selector)[0], p);
}

// 5. ChatGPT 新对话页：中间只有一句欢迎语 + 输入框，左侧导航文字很多；应兜底选中 <main> 而不是左侧栏
{
  const navInner = makeNode('div', { class: 'flex-col' }, [
    makeNode('a', {}, [], '设计命名混淆算法'),
    makeNode('a', {}, [], 'Galgame推理列表'),
    makeNode('a', {}, [], '日志'),
    makeNode('a', {}, [], 'nyu'),
    makeNode('a', {}, [], '数据库'),
    makeNode('a', {}, [], 'Translation request'),
    makeNode('a', {}, [], '翻译请求'),
    makeNode('a', {}, [], '生成日掷骰练习题'),
  ]);
  navInner.rect = { width: 240, height: 600, left: 8, top: 40 };
  const nav = makeNode('nav', { class: 'sidebar' }, [navInner]);
  nav.rect = navInner.rect;
  const main = makeNode('main', { class: 'h-full' }, [
    makeNode('div', {}, [], '我们从哪里开始?'),
    makeNode('div', { class: 'composer' }, [], '询问 ChatGPT'),
  ]);
  main.rect = { width: 700, height: 760, left: 260, top: 0 };
  const body = makeNode('body', {}, [nav, main]);
  body.rect = { width: 1080, height: 900, left: 0, top: 0 };
  const doc = makeDoc(body);
  doc.defaultView.innerWidth = 1080;
  doc.defaultView.innerHeight = 900;
  assert.strictEqual(core.detectChatContainer(doc), main);
}

// 6. 贴在左侧的普通 div 栏（非 nav 标签）文字再多也不应被选为聊天区
{
  const col = makeNode('div', { class: 'history' }, [
    makeNode('p', {}, [], 'RTX 50 生产时间估计 生产环境部署与推理显存估算的详细记录'),
    makeNode('p', {}, [], 'Translation request 多语言翻译请求的处理流程与注意事项说明'),
    makeNode('p', {}, [], '生成日掷骰练习题 桌面角色扮演相关的随机题目生成方案'),
  ]);
  col.rect = { width: 200, height: 800, left: 0, top: 0 };
  const chat = makeNode('main', { class: 'conversation-container' }, [
    makeNode('p', {}, [], 'Will this lead to more unemployment? The model says total unemployment stays low.'),
    makeNode('p', {}, [], 'Even if total unemployment stays low, the mix of jobs changes quite a lot.'),
  ]);
  chat.rect = { width: 700, height: 600, left: 280, top: 40 };
  const body = makeNode('body', {}, [col, chat]);
  body.rect = { width: 1080, height: 900, left: 0, top: 0 };
  const doc = makeDoc(body);
  doc.defaultView.innerWidth = 1080;
  doc.defaultView.innerHeight = 900;
  assert.strictEqual(core.detectChatContainer(doc), chat);
}

// 7. 手动选区：单击某条消息里的段落，应向上扩展到整段对话容器（不含侧边栏）
{
  const { doc, chat, body } = makeGeminiLikeDoc();
  const p = chat.childNodes[0].childNodes[0];
  assert.strictEqual(core.expandPickedRegion(p, doc), chat);
  // 侧边栏内点击：只扩展到 nav 内部，不会把整个页面外壳选进去
  const sideItem = body.childNodes[0].childNodes[0];
  assert.strictEqual(core.expandPickedRegion(sideItem, doc), body.childNodes[0].childNodes[0]);
}

console.log('side-panel-core tests passed');
