# Chrome 中文搜索自动译英文 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在 Google 搜索页提交含中文查询时，静默译成英文再搜索；扩展图标可开关，默认开启。

**Architecture:** Manifest V3 扩展。`content.js` 在 Google 搜索页拦截 submit/Enter；通过消息让 `background.js` 调用 Google Translate 网页接口；译文写回搜索框后继续提交。开关存 `chrome.storage.sync`。

**Tech Stack:** Chrome Extension MV3、原生 JS（无打包器）、Node `assert` 测纯函数、Google Translate `translate.googleapis.com` 公开端点。

## Global Constraints

- 仅 Google 搜索页；不做 Omnibox / Bing / 百度
- 翻译：Google Translate 网页接口，免 API Key，`zh-CN` → `en`
- 开关键名：`enabled`，默认 `true`，存 `chrome.storage.sync`
- 成功无 toast；失败 / 超时（3s）静默回退原文搜索
- 权限仅 `storage` + 必要 host_permissions
- Spec：`docs/superpowers/specs/2026-07-27-chrome-zh2en-search-design.md`

---

## File Structure

| 文件 | 职责 |
|------|------|
| `shared/detect-chinese.js` | 检测查询是否含中文（纯函数，可 Node 测试） |
| `shared/parse-translate.js` | 解析 Google Translate JSON 响应（纯函数） |
| `shared/settings.js` | 开关读写封装（`enabled` 默认 true） |
| `background.js` | Service Worker：消息处理、发起翻译请求 |
| `content.js` | 注入 Google：拦截提交、改写查询、防循环 |
| `popup.html` / `popup.js` | 开关 UI |
| `manifest.json` | MV3 清单 |
| `icons/icon16.png` 等 | 扩展图标 |
| `tests/*.test.js` | 纯函数单测 |
| `package.json` | `npm test` 入口 |
| `README.md` | 加载与使用说明 |

---

### Task 1: 中文检测纯函数 + 测试

**Files:**
- Create: `shared/detect-chinese.js`
- Create: `tests/detect-chinese.test.js`
- Create: `package.json`

**Interfaces:**
- Produces: `function hasChinese(text: string): boolean`

- [ ] **Step 1: 写失败测试**

创建 `tests/detect-chinese.test.js`：

```js
const assert = require('assert');
const { hasChinese } = require('../shared/detect-chinese.js');

assert.strictEqual(hasChinese('风云漫画'), true);
assert.strictEqual(hasChinese('hello 风云'), true);
assert.strictEqual(hasChinese('hello world'), false);
assert.strictEqual(hasChinese(''), false);
assert.strictEqual(hasChinese('123'), false);
console.log('detect-chinese: ok');
```

创建 `package.json`：

```json
{
  "name": "chrome-zh2en-search",
  "private": true,
  "scripts": {
    "test": "node tests/detect-chinese.test.js && node tests/parse-translate.test.js"
  }
}
```

（此时 `parse-translate` 测试尚未创建，先只跑第一条；或在 Task 1 的 `package.json` 里暂时只写 `detect-chinese`，Task 2 再追加。）

Task 1 的 `package.json` 使用：

```json
{
  "name": "chrome-zh2en-search",
  "private": true,
  "scripts": {
    "test": "node tests/detect-chinese.test.js"
  }
}
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm test`  
Expected: FAIL，`Cannot find module '../shared/detect-chinese.js'`

- [ ] **Step 3: 最小实现**

创建 `shared/detect-chinese.js`：

```js
function hasChinese(text) {
  if (typeof text !== 'string' || !text) return false;
  return /[\u4e00-\u9fff]/.test(text);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { hasChinese };
}
```

- [ ] **Step 4: 跑测试确认通过**

Run: `npm test`  
Expected: 打印 `detect-chinese: ok`，exit 0

- [ ] **Step 5: Commit**

```bash
git add package.json shared/detect-chinese.js tests/detect-chinese.test.js
git commit -m "feat: add hasChinese helper with tests"
```

---

### Task 2: 翻译响应解析 + 测试

**Files:**
- Create: `shared/parse-translate.js`
- Create: `tests/parse-translate.test.js`
- Modify: `package.json`（scripts.test 追加第二项）

**Interfaces:**
- Produces: `function parseTranslateResponse(data: unknown): string`  
  - 成功返回拼接后的英文译文  
  - 无法解析时抛出 `Error`

- [ ] **Step 1: 写失败测试**

创建 `tests/parse-translate.test.js`：

```js
const assert = require('assert');
const { parseTranslateResponse } = require('../shared/parse-translate.js');

// Google gtx 接口典型结构：[[["Wind and Cloud","风云",...]], ...]
const sample = [[["Wind and Cloud comics", "风云漫画", null, null, 10]]];
assert.strictEqual(parseTranslateResponse(sample), 'Wind and Cloud comics');

const multi = [[["Hello ", "你好"], ["world", "世界"]]];
assert.strictEqual(parseTranslateResponse(multi), 'Hello world');

assert.throws(() => parseTranslateResponse(null));
assert.throws(() => parseTranslateResponse({}));
console.log('parse-translate: ok');
```

修改 `package.json` 的 `scripts.test` 为：

```json
"test": "node tests/detect-chinese.test.js && node tests/parse-translate.test.js"
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm test`  
Expected: FAIL，找不到 `parse-translate.js`

- [ ] **Step 3: 最小实现**

创建 `shared/parse-translate.js`：

```js
function parseTranslateResponse(data) {
  if (!Array.isArray(data) || !Array.isArray(data[0])) {
    throw new Error('Unexpected translate response');
  }
  const parts = data[0]
    .filter((seg) => Array.isArray(seg) && typeof seg[0] === 'string')
    .map((seg) => seg[0]);
  if (parts.length === 0) {
    throw new Error('Empty translate response');
  }
  return parts.join('');
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { parseTranslateResponse };
}
```

- [ ] **Step 4: 跑测试确认通过**

Run: `npm test`  
Expected: 两行 `ok`，exit 0

- [ ] **Step 5: Commit**

```bash
git add shared/parse-translate.js tests/parse-translate.test.js package.json
git commit -m "feat: add Google Translate response parser"
```

---

### Task 3: 设置读写 + background 翻译消息

**Files:**
- Create: `shared/settings.js`
- Create: `background.js`
- Create: `manifest.json`（先具备 background + 权限，content/popup 可先占位或本 Task 只写 background 相关字段，Task 4/5 补全）

**Interfaces:**
- Consumes: `parseTranslateResponse`
- Produces:
  - `SETTINGS_KEY = 'enabled'`
  - `async function getEnabled(): Promise<boolean>`（缺省 true）
  - `async function setEnabled(value: boolean): Promise<void>`
  - Message `{ type: 'TRANSLATE', text: string }` → `{ ok: true, text: string } | { ok: false, error: string }`

- [ ] **Step 1: 实现 settings**

创建 `shared/settings.js`：

```js
const SETTINGS_KEY = 'enabled';

async function getEnabled() {
  const result = await chrome.storage.sync.get({ [SETTINGS_KEY]: true });
  return result[SETTINGS_KEY] !== false;
}

async function setEnabled(value) {
  await chrome.storage.sync.set({ [SETTINGS_KEY]: Boolean(value) });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { SETTINGS_KEY, getEnabled, setEnabled };
}
```

- [ ] **Step 2: 实现 background 翻译**

创建 `background.js`（Service Worker 用 importScripts 加载 shared）：

```js
importScripts('shared/parse-translate.js');

const TRANSLATE_TIMEOUT_MS = 3000;

async function translateZhToEn(text) {
  const url =
    'https://translate.googleapis.com/translate_a/single?client=gtx&sl=zh-CN&tl=en&dt=t&q=' +
    encodeURIComponent(text);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TRANSLATE_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    return parseTranslateResponse(data);
  } finally {
    clearTimeout(timer);
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || message.type !== 'TRANSLATE') return;

  translateZhToEn(String(message.text || ''))
    .then((translated) => sendResponse({ ok: true, text: translated }))
    .catch((err) =>
      sendResponse({ ok: false, error: err && err.message ? err.message : 'translate failed' })
    );

  return true; // async sendResponse
});
```

- [ ] **Step 3: 写最小 manifest（background + 权限）**

创建 `manifest.json`：

```json
{
  "manifest_version": 3,
  "name": "Google 中文搜索译英文",
  "version": "1.0.0",
  "description": "在 Google 搜索页将中文查询静默译成英文再搜索。",
  "permissions": ["storage"],
  "host_permissions": [
    "https://www.google.com/*",
    "https://www.google.com.hk/*",
    "https://www.google.co.jp/*",
    "https://www.google.co.uk/*",
    "https://www.google.com.tw/*",
    "https://www.google.com.sg/*",
    "https://translate.googleapis.com/*"
  ],
  "background": {
    "service_worker": "background.js"
  },
  "action": {
    "default_popup": "popup.html",
    "default_title": "中文搜索译英文"
  },
  "icons": {
    "16": "icons/icon16.png",
    "48": "icons/icon48.png",
    "128": "icons/icon128.png"
  }
}
```

（`popup.html` 与 icons 在后续 Task 创建；若 Chrome 因缺文件拒载，可先临时建空 `popup.html`：`<html></html>`，本 Task commit 前用 Step 4 补最小占位。）

- [ ] **Step 4: 占位 popup 与图标，便于加载扩展验证 background**

创建最小 `popup.html`：

```html
<!DOCTYPE html>
<html>
  <head><meta charset="utf-8" /><title>占位</title></head>
  <body><p>loading…</p></body>
</html>
```

用 Node 生成 1×1 PNG 再复制为三尺寸（合法最小 PNG），或用以下 PowerShell 写同一份最小 PNG 到三个路径：

```powershell
$b64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
$bytes = [Convert]::FromBase64String($b64)
New-Item -ItemType Directory -Force -Path icons | Out-Null
[IO.File]::WriteAllBytes("icons/icon16.png", $bytes)
[IO.File]::WriteAllBytes("icons/icon48.png", $bytes)
[IO.File]::WriteAllBytes("icons/icon128.png", $bytes)
```

手动验证（本机 Chrome）：
1. 打开 `chrome://extensions` → 开发者模式 → 加载已解压的扩展程序 → 选仓库根目录
2. 扩展详情 → Service Worker → Inspect → Console 执行：

```js
chrome.runtime.sendMessage({ type: 'TRANSLATE', text: '风云漫画' }, console.log)
```

Expected: `{ ok: true, text: '...' }`（含英文）；断网时 `{ ok: false, error: '...' }`

- [ ] **Step 5: Commit**

```bash
git add shared/settings.js background.js manifest.json popup.html icons/
git commit -m "feat: add background translate via Google Translate API"
```

---

### Task 4: Content script 拦截与改写

**Files:**
- Create: `content.js`
- Modify: `manifest.json`（增加 `content_scripts`）

**Interfaces:**
- Consumes: `hasChinese`（通过 inline 复制或 content 内直接实现同逻辑；MV3 content 不能 `require`，本 Task 在 `content.js` 顶部内联同一正则，与 `shared/detect-chinese.js` 保持一致）
- Consumes: message `TRANSLATE`；`chrome.storage.sync.get({ enabled: true })`
- Produces: 拦截后改写搜索并继续提交；失败放行原文

- [ ] **Step 1: 实现 content.js**

创建 `content.js`：

```js
(function () {
  const CHINESE_RE = /[\u4e00-\u9fff]/;
  let translating = false;

  function hasChinese(text) {
    return typeof text === 'string' && CHINESE_RE.test(text);
  }

  function findSearchInput() {
    return (
      document.querySelector('textarea[name="q"]') ||
      document.querySelector('input[name="q"]') ||
      document.querySelector('textarea[aria-label][role="combobox"]') ||
      document.querySelector('input[aria-label][role="combobox"]')
    );
  }

  function findSearchForm(input) {
    if (!input) return null;
    return input.closest('form') || document.querySelector('form[role="search"]') || document.querySelector('form');
  }

  function setInputValue(input, value) {
    const proto = input.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
    if (descriptor && descriptor.set) {
      descriptor.set.call(input, value);
    } else {
      input.value = value;
    }
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function navigateWithQuery(text) {
    const url = new URL(location.href);
    if (url.pathname !== '/search') {
      url.pathname = '/search';
    }
    url.searchParams.set('q', text);
    location.assign(url.toString());
  }

  async function isEnabled() {
    try {
      const result = await chrome.storage.sync.get({ enabled: true });
      return result.enabled !== false;
    } catch {
      return true;
    }
  }

  function requestTranslate(text) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage({ type: 'TRANSLATE', text }, (response) => {
          if (chrome.runtime.lastError) {
            resolve(null);
            return;
          }
          if (response && response.ok && typeof response.text === 'string') {
            resolve(response.text);
          } else {
            resolve(null);
          }
        });
      } catch {
        resolve(null);
      }
    });
  }

  async function handleSearchIntent(event) {
    if (translating) return;

    const enabled = await isEnabled();
    if (!enabled) return;

    const input = findSearchInput();
    if (!input) return;

    const original = (input.value || '').trim();
    if (!original || !hasChinese(original)) return;

    if (event) {
      event.preventDefault();
      event.stopPropagation();
      if (typeof event.stopImmediatePropagation === 'function') {
        event.stopImmediatePropagation();
      }
    }

    translating = true;
    try {
      const translated = await requestTranslate(original);
      const next =
        translated && translated.trim() && translated.trim() !== original
          ? translated.trim()
          : original;

      setInputValue(input, next);

      const form = findSearchForm(input);
      if (form) {
        if (typeof form.requestSubmit === 'function') {
          form.requestSubmit();
        } else {
          form.submit();
        }
      } else {
        navigateWithQuery(next);
      }
    } catch {
      navigateWithQuery(original);
    } finally {
      // 短暂锁定，避免 requestSubmit 再次触发翻译循环
      setTimeout(() => {
        translating = false;
      }, 1000);
    }
  }

  function onKeyDown(event) {
    if (event.key !== 'Enter' || event.isComposing) return;
    const input = findSearchInput();
    if (!input || (event.target !== input && !input.contains(event.target))) return;
    handleSearchIntent(event);
  }

  function onSubmit(event) {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    const input = findSearchInput();
    if (!input || !form.contains(input)) return;
    handleSearchIntent(event);
  }

  function onClick(event) {
    const btn = event.target.closest(
      'input[name="btnK"], button[aria-label="Google Search"], input[aria-label="Google Search"], button[type="submit"]'
    );
    if (!btn) return;
    const input = findSearchInput();
    if (!input) return;
    handleSearchIntent(event);
  }

  document.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('submit', onSubmit, true);
  document.addEventListener('click', onClick, true);
})();
```

- [ ] **Step 2: 更新 manifest content_scripts**

在 `manifest.json` 中增加：

```json
"content_scripts": [
  {
    "matches": [
      "https://www.google.com/",
      "https://www.google.com/search*",
      "https://www.google.com.hk/",
      "https://www.google.com.hk/search*",
      "https://www.google.co.jp/",
      "https://www.google.co.jp/search*",
      "https://www.google.co.uk/",
      "https://www.google.co.uk/search*",
      "https://www.google.com.tw/",
      "https://www.google.com.tw/search*",
      "https://www.google.com.sg/",
      "https://www.google.com.sg/search*"
    ],
    "js": ["content.js"],
    "run_at": "document_start"
  }
]
```

- [ ] **Step 3: 手动验证（Chrome）**

1. `chrome://extensions` → 重新加载扩展  
2. 打开 `https://www.google.com`  
3. 输入 `风云漫画`，回车  
4. Expected：地址栏 / 结果页 `q=` 为英文译文（非中文）  
5. 再试纯英文 `hello world` → 行为不变  
6. 开发者工具 Network 断网后搜中文 → 仍能出结果（原文）

- [ ] **Step 4: Commit**

```bash
git add content.js manifest.json
git commit -m "feat: intercept Google search and rewrite Chinese queries"
```

---

### Task 5: Popup 开关 UI

**Files:**
- Modify: `popup.html`
- Create: `popup.js`

**Interfaces:**
- Consumes: `chrome.storage.sync` 键 `enabled`（默认 true）
- Produces: 勾选框切换并持久化

- [ ] **Step 1: 实现 popup UI**

替换 `popup.html`：

```html
<!DOCTYPE html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8" />
    <title>中文搜索译英文</title>
    <style>
      body {
        font-family: "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
        margin: 12px 14px;
        width: 260px;
        color: #202124;
      }
      h1 {
        font-size: 14px;
        margin: 0 0 10px;
        font-weight: 600;
      }
      label {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 13px;
        cursor: pointer;
      }
      p {
        margin: 10px 0 0;
        font-size: 12px;
        line-height: 1.45;
        color: #5f6368;
      }
    </style>
  </head>
  <body>
    <h1>Google 中文搜索译英文</h1>
    <label>
      <input type="checkbox" id="enabled" />
      <span>中文搜索自动译英文</span>
    </label>
    <p>开启后，在 Google 搜索含中文的词会先译成英文再搜索（静默，无提示）。</p>
    <script src="popup.js"></script>
  </body>
</html>
```

创建 `popup.js`：

```js
const checkbox = document.getElementById('enabled');

async function load() {
  const result = await chrome.storage.sync.get({ enabled: true });
  checkbox.checked = result.enabled !== false;
}

checkbox.addEventListener('change', async () => {
  await chrome.storage.sync.set({ enabled: checkbox.checked });
});

load();
```

- [ ] **Step 2: 手动验证开关**

1. 点扩展图标 → 开关默认勾选  
2. 取消勾选 → 搜「风云漫画」→ `q` 仍为中文  
3. 再勾选 → 搜同一词 → `q` 为英文  
4. 关闭 popup 再打开 → 状态保持

- [ ] **Step 3: Commit**

```bash
git add popup.html popup.js
git commit -m "feat: add popup toggle for zh-to-en search"
```

---

### Task 6: README 与验收

**Files:**
- Create: `README.md`

- [ ] **Step 1: 写 README**

创建 `README.md`：

```markdown
# Google 中文搜索译英文

在 Google 搜索页输入中文并搜索时，扩展会静默将查询译成英文再搜索。默认开启，可在扩展弹层关闭。

## 安装（Chrome / Edge）

1. 打开 `chrome://extensions`（Edge：`edge://extensions`）
2. 开启「开发者模式」
3. 「加载已解压的扩展程序」，选择本仓库根目录
4. 打开 [Google](https://www.google.com)，输入中文搜索词试一下

## 使用

- 默认：含中文的查询会先译成英文再搜
- 点击扩展图标可开关「中文搜索自动译英文」
- 翻译失败或超时时，仍用原文搜索

## 开发

```bash
npm test
```

## 说明

- 仅作用于常见 Google 搜索域名
- 翻译使用 Google Translate 公开网页接口，无需 API Key
- 接口若变更可能导致翻译失败（失败时回退原文）
```

- [ ] **Step 2: 跑单测 + 完整手动清单**

Run: `npm test`  
Expected: 两个 `ok`

手动清单（对照 spec §9）：

1. 开关开：搜「风云漫画」→ 英文结果  
2. 开关关：中文原样  
3. 纯英文不变  
4. 断网仍可搜中文  
5. 连续回车无死循环

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "docs: add install and usage README"
```

---

## Spec Coverage Check

| Spec 要求 | Task |
|-----------|------|
| Google 搜索页拦截 | Task 4 |
| 仅 Google | Task 3/4 matches |
| Google Translate 网页接口 | Task 3 |
| 默认开 + Popup 开关 | Task 5 |
| 静默无 toast | Task 4/5（未加 toast） |
| 失败回退原文 | Task 4 |
| 3s 超时 | Task 3 |
| 防循环 | Task 4 `translating` |
| 权限最小化 | Task 3 manifest |
| 测试要点 | Task 1/2 + Task 6 清单 |

## Self-Review Notes

- 无 TBD / 占位实现步骤
- 消息类型统一为 `TRANSLATE`；存储键统一为 `enabled`
- `parseTranslateResponse` / `hasChinese` 签名在 Task 1–3 一致
- content 内联中文检测与 `shared/detect-chinese.js` 正则相同（`[\u4e00-\u9fff]`）
