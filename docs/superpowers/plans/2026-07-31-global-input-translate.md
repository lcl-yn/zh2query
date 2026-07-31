# Global Input Translate Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在弹窗增加「全局输入框翻译」勾选与语言下拉；开启后在站点搜索翻译未生效的页面，对当前焦点输入框按回车自动译成所选语言并继续提交。

**Architecture:** `chrome.storage.sync` 存 `globalInputTranslate` / `globalInputTl`；`shared/settings.js` 提供读写与优先级纯函数；`popup` 负责开关 UI；`content.js` 在站点路径不生效时走全局 Enter 拦截，复用现有 `TRANSLATE` / `setInputValue` / 表单提交链路。

**Tech Stack:** Chrome MV3、原生 JS（无打包器）、Node `assert` 单测

## Global Constraints

- 语言码仅：`en` | `ja` | `ko` | `fr` | `de` | `es`；非法回退 `en`
- 存储键：`globalInputTranslate`（boolean，默认 `false`）、`globalInputTl`（string，默认 `'en'`），均在 `chrome.storage.sync`
- 站点优先：`enabled && siteAllowed` 时走现有站点路径；否则才考虑全局
- 全局仅拦截 **keydown Enter**（不含全局 submit/click）；Alt+回车跳过
- 目标仅为当前焦点可编辑 `input`（text/search/url/空）与 `textarea`；不含 password / contenteditable
- 不改 `TRANSLATE` 消息形状；不新增 host_permissions
- 文案：「全局输入框翻译」；选项标签与 `TARGET_LANGS` 一致
- Spec：`docs/superpowers/specs/2026-07-31-global-input-translate-design.md`

---

## File Structure

| 文件 | 职责 |
|------|------|
| `shared/settings.js` | 全局开关/语言 get-set、规范化、`resolveInputTranslateMode` |
| `tests/settings-global-input.test.js` | 上述纯函数单测 |
| `popup.html` / `popup.js` | 勾选 + 下拉 UI 与持久化 |
| `content.js` | 读取全局设置、优先级分流、焦点框 Enter 翻译 |
| `package.json` | 注册新测试文件 |
| `manifest.json` | version → `1.5.0`；description 可略提全局输入框 |

---

### Task 1: Settings API 与优先级纯函数

**Files:**
- Modify: `shared/settings.js`
- Create: `tests/settings-global-input.test.js`
- Modify: `package.json`（`test` script 追加新文件）

**Interfaces:**
- Consumes: 无（自包含；语种白名单与 `ALLOWED_TL` 对齐）
- Produces:
  - `GLOBAL_INPUT_TRANSLATE_KEY = 'globalInputTranslate'`
  - `GLOBAL_INPUT_TL_KEY = 'globalInputTl'`
  - `normalizeGlobalInputTl(v: unknown): string` — 合法码原样小写返回，否则 `'en'`
  - `async getGlobalInputTranslate(): Promise<boolean>` — 默认 `false`
  - `async setGlobalInputTranslate(value: boolean): Promise<void>`
  - `async getGlobalInputTl(): Promise<string>`
  - `async setGlobalInputTl(tl: string): Promise<void>` — 写入前 normalize
  - `resolveInputTranslateMode({ enabled, siteAllowed, globalInputTranslate }): 'site' | 'global' | 'none'`

- [ ] **Step 1: 写失败测试**

创建 `tests/settings-global-input.test.js`：

```js
const assert = require('assert');
const s = require('../shared/settings.js');

assert.strictEqual(s.GLOBAL_INPUT_TRANSLATE_KEY, 'globalInputTranslate');
assert.strictEqual(s.GLOBAL_INPUT_TL_KEY, 'globalInputTl');

assert.strictEqual(s.normalizeGlobalInputTl('ja'), 'ja');
assert.strictEqual(s.normalizeGlobalInputTl('EN'), 'en');
assert.strictEqual(s.normalizeGlobalInputTl('xx'), 'en');
assert.strictEqual(s.normalizeGlobalInputTl(undefined), 'en');

assert.strictEqual(
  s.resolveInputTranslateMode({
    enabled: true,
    siteAllowed: true,
    globalInputTranslate: true,
  }),
  'site'
);
assert.strictEqual(
  s.resolveInputTranslateMode({
    enabled: true,
    siteAllowed: false,
    globalInputTranslate: true,
  }),
  'global'
);
assert.strictEqual(
  s.resolveInputTranslateMode({
    enabled: false,
    siteAllowed: true,
    globalInputTranslate: true,
  }),
  'global'
);
assert.strictEqual(
  s.resolveInputTranslateMode({
    enabled: false,
    siteAllowed: false,
    globalInputTranslate: false,
  }),
  'none'
);

assert.strictEqual(typeof s.getGlobalInputTranslate, 'function');
assert.strictEqual(typeof s.setGlobalInputTranslate, 'function');
assert.strictEqual(typeof s.getGlobalInputTl, 'function');
assert.strictEqual(typeof s.setGlobalInputTl, 'function');

console.log('settings-global-input: ok');
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node tests/settings-global-input.test.js`  
Expected: FAIL（缺少导出 / 函数未定义）

- [ ] **Step 3: 实现 settings API**

在 `shared/settings.js` 中于现有百度相关函数之后、`module.exports` 之前追加：

```js
const GLOBAL_INPUT_TRANSLATE_KEY = 'globalInputTranslate';
const GLOBAL_INPUT_TL_KEY = 'globalInputTl';
const GLOBAL_INPUT_TLS = ['en', 'ja', 'ko', 'fr', 'de', 'es'];

function normalizeGlobalInputTl(v) {
  const code = String(v || '').toLowerCase();
  return GLOBAL_INPUT_TLS.indexOf(code) >= 0 ? code : 'en';
}

async function getGlobalInputTranslate() {
  const result = await chrome.storage.sync.get({
    [GLOBAL_INPUT_TRANSLATE_KEY]: false,
  });
  return result[GLOBAL_INPUT_TRANSLATE_KEY] === true;
}

async function setGlobalInputTranslate(value) {
  await chrome.storage.sync.set({
    [GLOBAL_INPUT_TRANSLATE_KEY]: Boolean(value),
  });
}

async function getGlobalInputTl() {
  const result = await chrome.storage.sync.get({
    [GLOBAL_INPUT_TL_KEY]: 'en',
  });
  return normalizeGlobalInputTl(result[GLOBAL_INPUT_TL_KEY]);
}

async function setGlobalInputTl(tl) {
  await chrome.storage.sync.set({
    [GLOBAL_INPUT_TL_KEY]: normalizeGlobalInputTl(tl),
  });
}

/**
 * 决定本次输入翻译走站点路径、全局路径或都不拦截。
 * @param {{ enabled: boolean, siteAllowed: boolean, globalInputTranslate: boolean }} opts
 * @returns {'site'|'global'|'none'}
 */
function resolveInputTranslateMode(opts) {
  const enabled = !!(opts && opts.enabled);
  const siteAllowed = !!(opts && opts.siteAllowed);
  const globalOn = !!(opts && opts.globalInputTranslate);
  if (enabled && siteAllowed) return 'site';
  if (globalOn) return 'global';
  return 'none';
}
```

并在 `module.exports` 中导出上述全部符号。

- [ ] **Step 4: 注册测试并跑通**

在 `package.json` 的 `test` script 末尾追加：  
`&& node tests/settings-global-input.test.js`

Run: `npm test`  
Expected: 全部 ok，含 `settings-global-input: ok`

- [ ] **Step 5: Commit**

```bash
git add shared/settings.js tests/settings-global-input.test.js package.json
git commit -m "feat(settings): add global input translate storage helpers"
```

---

### Task 2: 弹窗 UI（勾选 + 语言下拉）

**Files:**
- Modify: `popup.html`
- Modify: `popup.js`

**Interfaces:**
- Consumes: `TARGET_LANGS`（来自 `shared/sites.js`）；storage keys `globalInputTranslate` / `globalInputTl`
- Produces: 用户可切换并持久化全局开关与语言；未勾选时下拉 `disabled`

- [ ] **Step 1: 更新 `popup.html`**

1. `body` 宽度改为 `320px`。
2. 在样式中增加：

```css
.row-global {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 8px;
}
.row-global label {
  margin-top: 0;
  flex: 1;
  min-width: 0;
}
.row-global select {
  font-size: 12px;
  max-width: 96px;
  flex-shrink: 0;
}
```

3. 在「显示最近翻译状态」的 `label` 之后、「开启后，在名单网站…」的 `<p>` 之前插入：

```html
<div class="row-global">
  <label>
    <input type="checkbox" id="globalInputTranslate" />
    <span>全局输入框翻译</span>
  </label>
  <select id="globalInputTl" disabled aria-label="全局翻译目标语言"></select>
</div>
```

4. 将说明 `<p>` 改为（或在其后紧跟一句）：

```html
<p>
  开启「中文搜索自动翻译」后，在名单网站搜索含中文的词会先按该站配置译成目标语言再搜索。
  开启「全局输入框翻译」后，在站点翻译未生效的页面，对当前输入框按回车会译成所选语言再提交。
  按住 <kbd>Alt</kbd>+回车可跳过翻译。
</p>
```

5. 在 `popup.js` 之前增加：

```html
<script src="shared/sites.js"></script>
<script src="popup.js"></script>
```

- [ ] **Step 2: 更新 `popup.js`**

在文件顶部现有 DOM 引用旁增加：

```js
const globalInputEl = document.getElementById('globalInputTranslate');
const globalTlEl = document.getElementById('globalInputTl');

function fillGlobalTlOptions() {
  const langs =
    typeof TARGET_LANGS !== 'undefined'
      ? TARGET_LANGS
      : [
          { code: 'en', label: '中译英' },
          { code: 'ja', label: '中译日' },
          { code: 'ko', label: '中译韩' },
          { code: 'fr', label: '中译法' },
          { code: 'de', label: '中译德' },
          { code: 'es', label: '中译西' },
        ];
  globalTlEl.innerHTML = '';
  langs.forEach((lang) => {
    const opt = document.createElement('option');
    opt.value = lang.code;
    opt.textContent = lang.label;
    globalTlEl.appendChild(opt);
  });
}

function syncGlobalTlEnabled() {
  globalTlEl.disabled = !globalInputEl.checked;
}
```

在 `load()` 中：

```js
async function load() {
  fillGlobalTlOptions();
  const [syncResult, localResult] = await Promise.all([
    chrome.storage.sync.get({
      enabled: true,
      showLastTranslate: true,
      globalInputTranslate: false,
      globalInputTl: 'en',
    }),
    chrome.storage.local.get({ lastTranslate: null }),
  ]);
  checkbox.checked = syncResult.enabled !== false;
  showLastEl.checked = syncResult.showLastTranslate !== false;
  globalInputEl.checked = syncResult.globalInputTranslate === true;
  const tl =
    typeof normalizeTl === 'function'
      ? normalizeTl(syncResult.globalInputTl)
      : syncResult.globalInputTl || 'en';
  globalTlEl.value = tl;
  syncGlobalTlEnabled();
  renderLastStatus(localResult.lastTranslate, showLastEl.checked);
}
```

增加监听：

```js
globalInputEl.addEventListener('change', async () => {
  syncGlobalTlEnabled();
  await chrome.storage.sync.set({
    globalInputTranslate: globalInputEl.checked,
  });
});

globalTlEl.addEventListener('change', async () => {
  const tl =
    typeof normalizeTl === 'function'
      ? normalizeTl(globalTlEl.value)
      : globalTlEl.value;
  await chrome.storage.sync.set({ globalInputTl: tl });
});
```

- [ ] **Step 3: 手动冒烟（加载扩展后打开弹窗）**

Expected:
- 第三行显示「全局输入框翻译」+ 下拉（默认禁用、中译英）
- 勾选后下拉可改；刷新弹窗后状态保持

- [ ] **Step 4: Commit**

```bash
git add popup.html popup.js
git commit -m "feat(popup): add global input translate checkbox and language select"
```

---

### Task 3: content.js 全局 Enter 路径

**Files:**
- Modify: `content.js`
- Modify: `manifest.json`（version / description）

**Interfaces:**
- Consumes: `resolveInputTranslateMode`（若 content 未加载 settings.js，则在 content 内内联同等逻辑，或把 `shared/settings.js` 加入 content_scripts；**本任务选择：在 content.js 内复制同等三路判定，避免额外注入 settings 对 chrome API 的依赖**——纯函数逻辑与 Task 1 测试保持一致）
- Produces: 站点路径不变；全局开启且站点路径未生效时，焦点输入框 Enter → 翻译 → 提交

- [ ] **Step 1: 扩展状态变量与 storage 读取**

在 `content.js` IIFE 顶部现有 `enabled` / `sites` 旁增加：

```js
let globalInputTranslate = false;
let globalInputTl = 'en';
```

将 `chrome.storage.sync.get` 扩展为同时读取：

```js
chrome.storage.sync.get(
  {
    enabled: true,
    sites: null,
    globalInputTranslate: false,
    globalInputTl: 'en',
  },
  (result) => {
    enabled = result.enabled !== false;
    applySites(result.sites);
    globalInputTranslate = result.globalInputTranslate === true;
    globalInputTl =
      typeof normalizeTl === 'function'
        ? normalizeTl(result.globalInputTl)
        : result.globalInputTl || 'en';
  }
);
```

在 `onChanged` 中同步：

```js
if (changes.globalInputTranslate) {
  globalInputTranslate = changes.globalInputTranslate.newValue === true;
}
if (changes.globalInputTl) {
  globalInputTl =
    typeof normalizeTl === 'function'
      ? normalizeTl(changes.globalInputTl.newValue)
      : changes.globalInputTl.newValue || 'en';
}
```

增加与 Task 1 一致的本地判定（不依赖 settings 模块）：

```js
function resolveMode() {
  if (enabled && siteAllowed) return 'site';
  if (globalInputTranslate) return 'global';
  return 'none';
}
```

- [ ] **Step 2: 让 `requestTranslate` 接受 tl 参数**

将：

```js
function requestTranslate(text) {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(
        { type: 'TRANSLATE', text, tl: targetTl },
```

改为：

```js
function requestTranslate(text, tl) {
  const useTl = tl || targetTl;
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(
        { type: 'TRANSLATE', text, tl: useTl },
```

所有原有 `requestTranslate(x)` 调用保持不变（默认站点 `targetTl`）。

- [ ] **Step 3: 实现全局处理函数**

在 `handleSearchIntent` 附近增加：

```js
function pickFocusedInput(event) {
  const t =
    (event && event.target && isEditableField(event.target) && event.target) ||
    (document.activeElement && isEditableField(document.activeElement)
      ? document.activeElement
      : null);
  if (!t) return null;
  const text = (t.value || '').trim();
  if (!text || !hasChinese(text)) return null;
  return { input: t, text };
}

function handleGlobalInputIntent(event) {
  if (translating || !globalInputTranslate) return;
  const picked = pickFocusedInput(event);
  if (!picked) return;

  if (event) {
    event.preventDefault();
    event.stopPropagation();
    if (typeof event.stopImmediatePropagation === 'function') {
      event.stopImmediatePropagation();
    }
  }

  const { input, text: original } = picked;
  translating = true;
  (async () => {
    try {
      const translated = await requestTranslate(original, globalInputTl);
      const next =
        translated && translated.trim() && translated.trim() !== original
          ? translated.trim()
          : original;
      continueSearch(input, next);
    } catch {
      continueSearch(input, original);
    } finally {
      setTimeout(() => {
        translating = false;
      }, 1500);
    }
  })();
}
```

- [ ] **Step 4: 改写 `onKeyDown`**

将现有 `onKeyDown` 替换为：

```js
function onKeyDown(event) {
  if (event.key !== 'Enter' || event.isComposing || event.repeat) return;

  const mode = resolveMode();
  if (mode === 'none') return;

  if (mode === 'site') {
    const t = event.target;
    if (!isEditableField(t) && !findSearchInput(t)) return;

    if (event.altKey) {
      const picked = pickQuery(event);
      if (picked && hasChinese(picked.text)) {
        recordStatus({
          q: picked.text,
          text: picked.text,
          provider: '',
          fallback: false,
          outcome: 'bypassed',
        });
      }
      return;
    }

    handleSearchIntent(event);
    return;
  }

  // mode === 'global'
  const picked = pickFocusedInput(event);
  if (!picked) return;

  if (event.altKey) {
    recordStatus({
      q: picked.text,
      text: picked.text,
      provider: '',
      fallback: false,
      outcome: 'bypassed',
    });
    return;
  }

  handleGlobalInputIntent(event);
}
```

保持 `onSubmit` / `onClick` / `rewriteLandingQuery` **仅**在站点路径条件下工作（入口仍为 `if (!siteAllowed || !enabled) return;`），全局不扩展它们。

- [ ] **Step 5: 更新 manifest**

```json
"version": "1.5.0",
"description": "在指定网站将中文搜索词静默译成目标语言再搜索；支持全局输入框翻译、Google/百度/微软/必应、每站开关与 Alt 绕过。"
```

- [ ] **Step 6: 运行单测**

Run: `npm test`  
Expected: 全部通过

- [ ] **Step 7: 手动验证清单**

1. 全局关：任意站 Enter 行为与改前一致  
2. 全局开 + 中译日，打开非名单页（如 example.com 搜索框或本地测试页），输入中文回车 → 变为日文并提交  
3. 同上 Alt+回车 → 不翻译  
4. 全局开 + 名单 Google 且站点翻译开 → 仍用站点 `tl`，不用全局下拉  
5. 总开关关 + 全局开 + Google → 走全局 `tl`  
6. 弹窗最近翻译状态在全局路径成功/降级时仍更新（若 background 在 TRANSLATE 时记录）

- [ ] **Step 8: Commit**

```bash
git add content.js manifest.json
git commit -m "feat(content): translate focused input on Enter when global mode enabled"
```

---

## Spec Coverage Check

| Spec 要求 | Task |
|-----------|------|
| 弹窗勾选 + 下拉（TARGET_LANGS） | Task 2 |
| 未勾选禁用下拉、默认关 / en | Task 2 |
| storage keys + normalize | Task 1 |
| 站点优先 / 全局补位 | Task 1 + Task 3 |
| Enter 翻译焦点框 → 提交 | Task 3 |
| Alt+回车跳过 | Task 3 |
| 不改 submit/click 全局拦截 | Task 3 |
| 失败用原文、IME 忽略 | Task 3（复用现有模式） |
| 不新增权限 | Task 3 manifest 仅版本/描述 |

## Self-Review Notes

- 无 TBD/占位步骤
- `resolveInputTranslateMode` 与 content 内 `resolveMode` 逻辑一致（enabled && siteAllowed → site）
- `requestTranslate(text, tl)` 向后兼容原调用
