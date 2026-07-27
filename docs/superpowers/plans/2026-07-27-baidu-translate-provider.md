# Baidu Translate Provider Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在选项页可选默认翻译 API（Google gtx / 百度），支持填写百度 APP ID+密钥、Test 连通性，运行时按选择翻译并在百度失败时降级 Google。

**Architecture:** 抽纯函数（MD5 签名、provider/语种映射）+ `background.js` 中 `translateRouter` 分发；百度凭证存 `chrome.storage.local`，默认 provider 存 `sync`；选项页新增「翻译服务」区块；`content.js` 消息形状不变。

**Tech Stack:** Chrome MV3、原生 JS（无打包器）、Node `assert` 单测、百度通用翻译 API（`fanyi-api.baidu.com`）

## Global Constraints

- Provider 取值仅 `'google_gtx'` | `'baidu'`；默认 `'google_gtx'`
- 百度凭证：`baiduAppId` + `baiduSecret`，仅 `chrome.storage.local`
- `translateProvider` 存 `chrome.storage.sync`
- 降级：百度失败 → Google gtx → content 用原文；Test 百度不降级
- 未填齐凭证时禁止将默认设为百度；运行时缺凭证则跳过百度直接 Google
- 密钥不得写入 sync / 日志 / Test 文案
- `content.js` 不改 TRANSLATE 消息形状
- 不引入 npm 运行时依赖；MD5 用自研小模块
- 扩展包保持无构建器；`host_permissions` 增加 `https://fanyi-api.baidu.com/*`

---

## File Structure

| 文件 | 职责 |
|------|------|
| `shared/md5.js` | UTF-8 字符串 → 小写 hex MD5（Node + SW 通用） |
| `shared/baidu-sign.js` | `buildBaiduSign(appid, q, salt, secret)` |
| `shared/translate-providers.js` | 常量、normalize、百度语种映射、凭证齐全判断、百度响应解析 |
| `shared/settings.js` | 读写 provider / 百度凭证 helpers |
| `background.js` | google/baidu fetch、translateRouter、TEST 消息 |
| `options.html` / `options.js` | 「翻译服务」UI |
| `manifest.json` | host_permissions |
| `package.json` | test 脚本追加新测试文件 |
| `tests/md5.test.js` | MD5 向量 |
| `tests/baidu-sign.test.js` | 签名向量 |
| `tests/translate-providers.test.js` | 映射 / normalize / 解析 |

---

### Task 1: MD5 + 百度签名纯函数

**Files:**
- Create: `shared/md5.js`
- Create: `shared/baidu-sign.js`
- Create: `tests/md5.test.js`
- Create: `tests/baidu-sign.test.js`
- Modify: `package.json`（先只加这两条测试到 scripts.test；后续任务再追加）

**Interfaces:**
- Consumes: 无
- Produces:
  - `md5Hex(str: string): string` — UTF-8 MD5，小写 hex
  - `buildBaiduSign(appid: string, q: string, salt: string, secret: string): string` — `md5Hex(appid + q + salt + secret)`

- [ ] **Step 1: 写失败测试**

创建 `tests/md5.test.js`：

```js
const assert = require('assert');
const { md5Hex } = require('../shared/md5.js');

assert.strictEqual(md5Hex(''), 'd41d8cd98f00b204e9800998ecf8427e');
assert.strictEqual(md5Hex('abc'), '900150983cd24fb0d6963f7d28e17f72');
console.log('md5: ok');
```

创建 `tests/baidu-sign.test.js`（官方文档示例向量）：

```js
const assert = require('assert');
const { buildBaiduSign } = require('../shared/baidu-sign.js');

// appid + q + salt + secret → MD5
assert.strictEqual(
  buildBaiduSign('2015063000000001', 'apple', '1435660288', '12345678'),
  'f89f9594663708c1605f3d736d01d2d4'
);
console.log('baidu-sign: ok');
```

- [ ] **Step 2: 运行确认失败**

Run: `node tests/md5.test.js`

Expected: FAIL（Cannot find module）

- [ ] **Step 3: 实现 `shared/md5.js`**

使用紧凑纯 JS MD5（须支持 UTF-8 多字节，如中文「测试」）。最小可用实现示例结构：

```js
function md5Hex(str) {
  // 将 str 按 UTF-8 编码为字节，再跑标准 MD5，返回 32 位小写 hex
  // 实现可选：完整 RFC1321 移植，或项目内嵌 ~200 行常见 md5 实现
  // 禁止依赖 crypto.subtle（浏览器 SW 通常不支持 MD5）
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { md5Hex };
}
```

实现时：若选用第三方片段，保留许可注释；须通过 Step 1 向量。可用 Node 交叉校验：

```js
require('crypto').createHash('md5').update('测试', 'utf8').digest('hex')
```

与 `md5Hex('测试')` 一致。

- [ ] **Step 4: 实现 `shared/baidu-sign.js`**

```js
function buildBaiduSign(appid, q, salt, secret) {
  const { md5Hex } = require('./md5.js'); // Node tests
  // 在 SW 中通过 importScripts 加载后直接调用全局 md5Hex：
  // 为双环境兼容，写成：
}

// 推荐双环境写法：
function getMd5() {
  if (typeof md5Hex === 'function') return md5Hex;
  return require('./md5.js').md5Hex;
}

function buildBaiduSign(appid, q, salt, secret) {
  return getMd5()(String(appid) + String(q) + String(salt) + String(secret));
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { buildBaiduSign };
}
```

注意：`background.js` 用 `importScripts('shared/md5.js', 'shared/baidu-sign.js', ...)` 时，`baidu-sign.js` 内不要用 `require`；应用：

```js
function buildBaiduSign(appid, q, salt, secret) {
  const hash =
    typeof md5Hex === 'function'
      ? md5Hex
      : require('./md5.js').md5Hex;
  return hash(String(appid) + String(q) + String(salt) + String(secret));
}
```

- [ ] **Step 5: 跑通测试并更新 package.json**

`package.json` scripts.test 改为：

```json
"test": "node tests/detect-chinese.test.js && node tests/parse-translate.test.js && node tests/sites.test.js && node tests/md5.test.js && node tests/baidu-sign.test.js"
```

Run: `npm test`

Expected: 全部 ok，含 `md5: ok`、`baidu-sign: ok`

- [ ] **Step 6: Commit**

```bash
git add shared/md5.js shared/baidu-sign.js tests/md5.test.js tests/baidu-sign.test.js package.json
git commit -m "feat: add MD5 and Baidu sign helpers"
```

---

### Task 2: Provider 常量、语种映射、响应解析

**Files:**
- Create: `shared/translate-providers.js`
- Create: `tests/translate-providers.test.js`
- Modify: `package.json`（test 脚本追加）

**Interfaces:**
- Consumes: 无（语种非法时本地回退 `en`，不强制依赖 sites.js）
- Produces:
  - `PROVIDER_GOOGLE_GTX = 'google_gtx'`
  - `PROVIDER_BAIDU = 'baidu'`
  - `normalizeProvider(v): 'google_gtx' | 'baidu'`
  - `baiduLangCode(tl): string` — 映射表见下
  - `hasBaiduCredentials(appId, secret): boolean`
  - `canUseBaiduProvider(provider, appId, secret): boolean`
  - `parseBaiduTranslateResponse(data): string` — 成功返回译文；失败 throw Error（含 error_code）

百度语种映射：

| tl | baidu |
|----|-------|
| en | en |
| ja | jp |
| ko | kor |
| fr | fra |
| de | de |
| es | spa |
| 其它 | en |

- [ ] **Step 1: 写失败测试**

创建 `tests/translate-providers.test.js`：

```js
const assert = require('assert');
const {
  PROVIDER_GOOGLE_GTX,
  PROVIDER_BAIDU,
  normalizeProvider,
  baiduLangCode,
  hasBaiduCredentials,
  canUseBaiduProvider,
  parseBaiduTranslateResponse,
} = require('../shared/translate-providers.js');

assert.strictEqual(normalizeProvider(undefined), PROVIDER_GOOGLE_GTX);
assert.strictEqual(normalizeProvider('baidu'), PROVIDER_BAIDU);
assert.strictEqual(normalizeProvider('nope'), PROVIDER_GOOGLE_GTX);

assert.strictEqual(baiduLangCode('ja'), 'jp');
assert.strictEqual(baiduLangCode('ko'), 'kor');
assert.strictEqual(baiduLangCode('fr'), 'fra');
assert.strictEqual(baiduLangCode('xx'), 'en');

assert.strictEqual(hasBaiduCredentials('id', 'sec'), true);
assert.strictEqual(hasBaiduCredentials('  ', 'sec'), false);
assert.strictEqual(hasBaiduCredentials('id', ''), false);

assert.strictEqual(canUseBaiduProvider('baidu', 'id', 'sec'), true);
assert.strictEqual(canUseBaiduProvider('baidu', '', 'sec'), false);
assert.strictEqual(canUseBaiduProvider('google_gtx', 'id', 'sec'), false);

assert.strictEqual(
  parseBaiduTranslateResponse({
    from: 'zh',
    to: 'en',
    trans_result: [{ src: '测试', dst: 'test' }],
  }),
  'test'
);
assert.strictEqual(
  parseBaiduTranslateResponse({
    trans_result: [
      { src: 'a', dst: 'A' },
      { src: 'b', dst: 'B' },
    ],
  }),
  'AB'
);

assert.throws(
  () => parseBaiduTranslateResponse({ error_code: '52003', error_msg: 'UNAUTHORIZED USER' }),
  /52003/
);

console.log('translate-providers: ok');
```

- [ ] **Step 2: Run 确认失败**

Run: `node tests/translate-providers.test.js`

Expected: Cannot find module

- [ ] **Step 3: 实现 `shared/translate-providers.js`**

```js
const PROVIDER_GOOGLE_GTX = 'google_gtx';
const PROVIDER_BAIDU = 'baidu';

const BAIDU_LANG = {
  en: 'en',
  ja: 'jp',
  ko: 'kor',
  fr: 'fra',
  de: 'de',
  es: 'spa',
};

function normalizeProvider(v) {
  return v === PROVIDER_BAIDU ? PROVIDER_BAIDU : PROVIDER_GOOGLE_GTX;
}

function baiduLangCode(tl) {
  const code = String(tl || '').toLowerCase();
  return BAIDU_LANG[code] || 'en';
}

function hasBaiduCredentials(appId, secret) {
  return String(appId || '').trim() !== '' && String(secret || '').trim() !== '';
}

function canUseBaiduProvider(provider, appId, secret) {
  return normalizeProvider(provider) === PROVIDER_BAIDU && hasBaiduCredentials(appId, secret);
}

function parseBaiduTranslateResponse(data) {
  if (!data || typeof data !== 'object') {
    throw new Error('Unexpected baidu response');
  }
  if (data.error_code != null && String(data.error_code) !== '0') {
    const msg = data.error_msg ? String(data.error_msg) : '';
    throw new Error(String(data.error_code) + (msg ? ' ' + msg : ''));
  }
  const list = data.trans_result;
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error('Empty baidu response');
  }
  const parts = list
    .map((row) => (row && typeof row.dst === 'string' ? row.dst : ''))
    .filter(Boolean);
  if (!parts.length) throw new Error('Empty baidu response');
  return parts.join('');
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    PROVIDER_GOOGLE_GTX,
    PROVIDER_BAIDU,
    normalizeProvider,
    baiduLangCode,
    hasBaiduCredentials,
    canUseBaiduProvider,
    parseBaiduTranslateResponse,
  };
}
```

- [ ] **Step 4: 更新 package.json 并跑测试**

test 脚本末尾追加 `&& node tests/translate-providers.test.js`

Run: `npm test`

Expected: 含 `translate-providers: ok`

- [ ] **Step 5: Commit**

```bash
git add shared/translate-providers.js tests/translate-providers.test.js package.json
git commit -m "feat: add translate provider helpers"
```

---

### Task 3: settings 读写扩展

**Files:**
- Modify: `shared/settings.js`
- Create: `tests/settings-provider.test.js`（纯函数级：若 settings 强依赖 chrome，则改为在 translate-providers 已覆盖的校验之外，仅导出常量键名并测 normalize 组合；本任务以扩展 settings API 为主）

**Interfaces:**
- Consumes: `normalizeProvider`, `hasBaiduCredentials` from translate-providers（可选；为避免 options 双加载复杂，settings 可只做存储 I/O，校验放 options/background）
- Produces:
  - `TRANSLATE_PROVIDER_KEY = 'translateProvider'`
  - `BAIDU_APP_ID_KEY = 'baiduAppId'`
  - `BAIDU_SECRET_KEY = 'baiduSecret'`
  - `getTranslateProvider(): Promise<'google_gtx'|'baidu'>` — 读 sync
  - `setTranslateProvider(provider): Promise<void>` — 写 sync（调用方已校验）
  - `getBaiduCredentials(): Promise<{ appId: string, secret: string }>` — 读 local
  - `setBaiduCredentials(appId, secret): Promise<void>` — 写 local

- [ ] **Step 1: 扩展 `shared/settings.js`**

在现有文件中追加（保留原 enabled/sites API）：

```js
const TRANSLATE_PROVIDER_KEY = 'translateProvider';
const BAIDU_APP_ID_KEY = 'baiduAppId';
const BAIDU_SECRET_KEY = 'baiduSecret';

async function getTranslateProvider() {
  const result = await chrome.storage.sync.get({ [TRANSLATE_PROVIDER_KEY]: 'google_gtx' });
  const v = result[TRANSLATE_PROVIDER_KEY];
  return v === 'baidu' ? 'baidu' : 'google_gtx';
}

async function setTranslateProvider(provider) {
  const v = provider === 'baidu' ? 'baidu' : 'google_gtx';
  await chrome.storage.sync.set({ [TRANSLATE_PROVIDER_KEY]: v });
}

async function getBaiduCredentials() {
  const result = await chrome.storage.local.get({
    [BAIDU_APP_ID_KEY]: '',
    [BAIDU_SECRET_KEY]: '',
  });
  return {
    appId: String(result[BAIDU_APP_ID_KEY] || ''),
    secret: String(result[BAIDU_SECRET_KEY] || ''),
  };
}

async function setBaiduCredentials(appId, secret) {
  await chrome.storage.local.set({
    [BAIDU_APP_ID_KEY]: String(appId || '').trim(),
    [BAIDU_SECRET_KEY]: String(secret || '').trim(),
  });
}
```

更新 `module.exports` 导出上述符号。

- [ ] **Step 2: 写轻量测试（不依赖 chrome）**

创建 `tests/settings-provider.test.js`：只断言导出的键名常量存在且值正确（require settings 在无 chrome 下会因函数引用 chrome 但不执行）：

```js
const assert = require('assert');
const s = require('../shared/settings.js');

assert.strictEqual(s.TRANSLATE_PROVIDER_KEY, 'translateProvider');
assert.strictEqual(s.BAIDU_APP_ID_KEY, 'baiduAppId');
assert.strictEqual(s.BAIDU_SECRET_KEY, 'baiduSecret');
assert.strictEqual(typeof s.getTranslateProvider, 'function');
assert.strictEqual(typeof s.setBaiduCredentials, 'function');
console.log('settings-provider: ok');
```

若 `require('../shared/settings.js')` 因顶层访问 chrome 失败：改为仅把常量抽到 `translate-providers.js` 或 settings 顶层不碰 chrome（当前 settings 已是函数内访问，应安全）。

- [ ] **Step 3: package.json 追加测试并运行**

Run: `npm test`

Expected: `settings-provider: ok`

- [ ] **Step 4: Commit**

```bash
git add shared/settings.js tests/settings-provider.test.js package.json
git commit -m "feat: storage helpers for translate provider and Baidu keys"
```

---

### Task 4: background 路由器 + 百度 fetch + manifest

**Files:**
- Modify: `background.js`（整体替换消息处理与翻译入口）
- Modify: `manifest.json`（host_permissions）
- Create: `tests/parse-baidu-response` 已在 Task 2；本任务无强制新单测文件，但须手动核对 importScripts 顺序

**Interfaces:**
- Consumes: `md5Hex`, `buildBaiduSign`, `normalizeProvider`, `baiduLangCode`, `canUseBaiduProvider` / `hasBaiduCredentials`, `parseBaiduTranslateResponse`, `parseTranslateResponse`, `normalizeTl`
- Produces:
  - `translateGoogleGtx(text, tl): Promise<string>`
  - `translateBaidu(text, tl, appId, secret, timeoutMs): Promise<string>`
  - `translateRouter(text, tl): Promise<string>` — 按 storage 选择并降级
  - Message `TRANSLATE` → 现有响应形状
  - Message `TEST_TRANSLATE_PROVIDER` → `{ ok, text? }` 或 `{ ok:false, error }`

- [ ] **Step 1: 更新 manifest host_permissions**

```json
"host_permissions": [
  "*://*/*",
  "https://translate.googleapis.com/*",
  "https://fanyi-api.baidu.com/*"
]
```

- [ ] **Step 2: 重写 background 翻译层**

`importScripts` 顺序：

```js
importScripts(
  'shared/parse-translate.js',
  'shared/sites.js',
  'shared/md5.js',
  'shared/baidu-sign.js',
  'shared/translate-providers.js'
);
```

保留 `TRANSLATE_TIMEOUT_MS = 3000`；增加 `TEST_TIMEOUT_MS = 5000`。

将现有 `translateZhTo` 重命名/保留为 Google 实现：

```js
async function translateGoogleGtx(text, tl) {
  const target = normalizeTl(tl);
  const url =
    'https://translate.googleapis.com/translate_a/single?client=gtx&sl=zh-CN&tl=' +
    encodeURIComponent(target) +
    '&dt=t&q=' +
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
```

百度实现：

```js
async function translateBaidu(text, tl, appId, secret, timeoutMs) {
  const salt = String(Date.now());
  const sign = buildBaiduSign(appId, text, salt, secret);
  const params = new URLSearchParams({
    q: text,
    from: 'zh',
    to: baiduLangCode(normalizeTl(tl)),
    appid: appId,
    salt,
    sign,
  });
  const url = 'https://fanyi-api.baidu.com/api/trans/vip/translate?' + params.toString();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs || TRANSLATE_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    return parseBaiduTranslateResponse(data);
  } finally {
    clearTimeout(timer);
  }
}
```

路由器：

```js
function storageGet(area, defaults) {
  return new Promise((resolve) => {
    chrome.storage[area].get(defaults, resolve);
  });
}

async function translateRouter(text, tl) {
  const sync = await storageGet('sync', { translateProvider: 'google_gtx' });
  const local = await storageGet('local', { baiduAppId: '', baiduSecret: '' });
  const provider = normalizeProvider(sync.translateProvider);
  const appId = String(local.baiduAppId || '').trim();
  const secret = String(local.baiduSecret || '').trim();

  if (canUseBaiduProvider(provider, appId, secret)) {
    try {
      return await translateBaidu(text, tl, appId, secret, TRANSLATE_TIMEOUT_MS);
    } catch (_err) {
      // 静默降级 Google；不要 log 密钥
    }
  }
  return translateGoogleGtx(text, tl);
}
```

消息监听：

```js
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || !message.type) return;

  if (message.type === 'TRANSLATE') {
    translateRouter(String(message.text || ''), message.tl)
      .then((translated) => sendResponse({ ok: true, text: translated }))
      .catch((err) =>
        sendResponse({
          ok: false,
          error: err && err.message ? err.message : 'translate failed',
        })
      );
    return true;
  }

  if (message.type === 'TEST_TRANSLATE_PROVIDER') {
    (async () => {
      const local = await storageGet('local', { baiduAppId: '', baiduSecret: '' });
      const appId = String(local.baiduAppId || '').trim();
      const secret = String(local.baiduSecret || '').trim();
      if (!hasBaiduCredentials(appId, secret)) {
        sendResponse({ ok: false, error: '请先填写并保存百度 APP ID 和密钥' });
        return;
      }
      try {
        const text = await translateBaidu('测试', 'en', appId, secret, 5000);
        sendResponse({ ok: true, text });
      } catch (err) {
        sendResponse({
          ok: false,
          error: err && err.message ? err.message : 'baidu test failed',
        });
      }
    })();
    return true;
  }
});
```

保留 `ensureSitesMigrated` 逻辑不变。

- [ ] **Step 3: 运行现有单元测试**

Run: `npm test`

Expected: 全部通过（background 无 Node 单测）

- [ ] **Step 4: Commit**

```bash
git add background.js manifest.json
git commit -m "feat: route translate via Google or Baidu with fallback"
```

---

### Task 5: 选项页「翻译服务」UI

**Files:**
- Modify: `options.html`
- Modify: `options.js`

**Interfaces:**
- Consumes: storage keys；`TEST_TRANSLATE_PROVIDER`；`hasBaiduCredentials` / `normalizeProvider`（options 通过 script 标签加载 `shared/translate-providers.js`）
- Produces: 用户可保存 provider + 凭证并 Test

- [ ] **Step 1: 更新 options.html**

在启用开关 `</label>` 之后、「网站名单」`h2` 之前插入：

```html
    <h2>翻译服务</h2>
    <p class="lead" style="margin-bottom: 12px">
      选择默认翻译 API。百度需在
      <a href="https://fanyi-api.baidu.com/" target="_blank" rel="noopener">百度翻译开放平台</a>
      申请 APP ID 与密钥；密钥仅保存在本机。若控制台绑定了 IP 白名单，请加入本机出口 IP。
    </p>
    <div class="row">
      <label for="providerSelect">默认翻译 API</label>
      <select id="providerSelect" aria-label="默认翻译 API">
        <option value="google_gtx">Google 免费接口</option>
        <option value="baidu">百度翻译</option>
      </select>
      <button type="button" id="saveProviderBtn">保存默认 API</button>
    </div>
    <div id="baiduFields">
      <div class="row">
        <input type="text" id="baiduAppId" placeholder="百度 APP ID" autocomplete="off" />
      </div>
      <div class="row">
        <input type="password" id="baiduSecret" placeholder="百度密钥" autocomplete="off" />
      </div>
      <div class="row">
        <button type="button" id="saveBaiduBtn">保存凭证</button>
        <button type="button" id="testBaiduBtn">Test 连通性</button>
      </div>
    </div>
    <p class="msg" id="providerMsg"></p>
```

在底部 scripts 增加：

```html
    <script src="shared/translate-providers.js"></script>
    <script src="shared/sites.js"></script>
    <script src="options.js"></script>
```

（保持 sites.js 在 options.js 前；translate-providers 也需在 options.js 前。）

可按需给 `providerMsg` 成功态加绿色 class（可选，YAGNI 则复用 `.msg` 并成功时改字色）。

- [ ] **Step 2: 扩展 options.js**

在文件顶部获取新元素；增加：

```js
const providerSelect = document.getElementById('providerSelect');
const saveProviderBtn = document.getElementById('saveProviderBtn');
const baiduAppIdEl = document.getElementById('baiduAppId');
const baiduSecretEl = document.getElementById('baiduSecret');
const saveBaiduBtn = document.getElementById('saveBaiduBtn');
const testBaiduBtn = document.getElementById('testBaiduBtn');
const providerMsg = document.getElementById('providerMsg');

function showProviderMsg(text, isError) {
  providerMsg.textContent = text || '';
  providerMsg.style.color = isError ? '#d93025' : '#188038';
}
```

在 `load()` 中并行读取：

```js
  const [syncResult, localResult] = await Promise.all([
    chrome.storage.sync.get({ enabled: true, sites: null, translateProvider: 'google_gtx' }),
    chrome.storage.local.get({ baiduAppId: '', baiduSecret: '' }),
  ]);
  // ... existing enabled/sites ...
  providerSelect.value = normalizeProvider(syncResult.translateProvider);
  baiduAppIdEl.value = localResult.baiduAppId || '';
  baiduSecretEl.value = localResult.baiduSecret || '';
```

保存默认 API：

```js
saveProviderBtn.addEventListener('click', async () => {
  const provider = normalizeProvider(providerSelect.value);
  if (provider === PROVIDER_BAIDU) {
    const appId = baiduAppIdEl.value;
    const secret = baiduSecretEl.value;
    // 以输入框为准；若用户刚改未点保存凭证，提示先保存凭证或一并校验 trim
    if (!hasBaiduCredentials(appId, secret)) {
      showProviderMsg('请先填写百度 APP ID 和密钥', true);
      return;
    }
    await chrome.storage.local.set({
      baiduAppId: String(appId).trim(),
      baiduSecret: String(secret).trim(),
    });
  }
  await chrome.storage.sync.set({ translateProvider: provider });
  showProviderMsg('已保存默认翻译 API', false);
});
```

保存凭证：

```js
saveBaiduBtn.addEventListener('click', async () => {
  const appId = String(baiduAppIdEl.value || '').trim();
  const secret = String(baiduSecretEl.value || '').trim();
  if (!hasBaiduCredentials(appId, secret)) {
    showProviderMsg('APP ID 和密钥均不能为空', true);
    return;
  }
  await chrome.storage.local.set({ baiduAppId: appId, baiduSecret: secret });
  showProviderMsg('已保存百度凭证（仅本机）', false);
});
```

Test：

```js
testBaiduBtn.addEventListener('click', async () => {
  showProviderMsg('测试中…', false);
  // 先把当前输入写入 local，避免测到旧密钥
  const appId = String(baiduAppIdEl.value || '').trim();
  const secret = String(baiduSecretEl.value || '').trim();
  if (!hasBaiduCredentials(appId, secret)) {
    showProviderMsg('请先填写百度 APP ID 和密钥', true);
    return;
  }
  await chrome.storage.local.set({ baiduAppId: appId, baiduSecret: secret });
  chrome.runtime.sendMessage({ type: 'TEST_TRANSLATE_PROVIDER', provider: 'baidu' }, (res) => {
    if (chrome.runtime.lastError) {
      showProviderMsg(chrome.runtime.lastError.message, true);
      return;
    }
    if (res && res.ok) {
      showProviderMsg('OK：' + res.text, false);
    } else {
      showProviderMsg((res && res.error) || '测试失败', true);
    }
  });
});
```

- [ ] **Step 3: 静态检查**

确认 options 打开无 JS 报错（加载 `chrome-extension://…/options.html`）。无真实密钥时：选百度点保存 → 应提示填凭证；填假密钥 Test → 应显示百度错误码而非抛 UI 异常。

- [ ] **Step 4: Commit**

```bash
git add options.html options.js
git commit -m "feat: options UI for translate provider and Baidu test"
```

---

### Task 6: README 说明 + 版本号 + 回归

**Files:**
- Modify: `README.md`（简短说明翻译服务与百度配置）
- Modify: `manifest.json` version → `1.3.0`

**Interfaces:**
- Consumes: 已完成功能
- Produces: 文档与版本对齐

- [ ] **Step 1: README 增加小节**

在适当位置加入：

```markdown
## 翻译服务

默认使用 Google 免费翻译接口。可在扩展「选项」→「翻译服务」中改为百度翻译开放平台，并填写 APP ID 与密钥（仅保存在本机）。保存后可用「Test 连通性」验证。百度失败时会自动回退 Google 接口。
```

勿放真实密钥。

- [ ] **Step 2: bump version**

`manifest.json` `"version": "1.3.0"`

- [ ] **Step 3: 全量测试**

Run: `npm test`

Expected: 全部 ok

- [ ] **Step 4: Commit**

```bash
git add README.md manifest.json
git commit -m "docs: document Baidu provider and bump to 1.3.0"
```

---

## Spec Coverage (self-review)

| Spec 要求 | Task |
|-----------|------|
| 可选 google_gtx / baidu，默认 google | Task 3–5 |
| APP ID + 密钥，仅 local | Task 3, 5 |
| Test 连通性，不降级 | Task 4–5 |
| 百度失败 → Google → 原文 | Task 4 + 现有 content |
| content 消息不变 | Task 4 |
| 语种映射 | Task 2 |
| host_permissions 百度 | Task 4 |
| 未填齐不能选百度 | Task 5 |
| 运行时缺凭证走 Google | Task 4 |
| 密钥不进 sync/日志 | Task 3–5 |
| 单测签名/映射 | Task 1–2 |
| IP 白名单 hint | Task 5 HTML |

无 TBD/placeholder。函数名跨任务一致：`buildBaiduSign`、`normalizeProvider`、`translateRouter`、`TEST_TRANSLATE_PROVIDER`。
