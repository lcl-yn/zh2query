# Microsoft / Bing Free Translate Providers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在选项页增加微软、必应免密钥翻译卡片（顺序 Google → 微软 → 必应 → 百度），四家均可设默认与测试连通性；运行时失败仅在免费引擎间按元数据顺序降级。

**Architecture:** 在 `shared/translate-providers.js` 建立 Provider 元数据注册表（`free` / `fallbackOrder` / `needsCredentials`），用 `buildAttemptChain` 生成尝试列表；`background.js` 实现 Edge JWT 微软翻译与 Bing `ttranslatev3`，`translateRouter` 按链循环；选项页保持静态四卡。

**Tech Stack:** Chrome MV3、原生 JS（无打包器）、Node `assert` 单测、非官方 Edge/Bing 翻译接口

## Global Constraints

- Provider id 仅：`google_gtx` | `microsoft_edge` | `bing_web` | `baidu`；默认 `google_gtx`
- 微软/必应免密钥，不新增 storage 凭证键；JWT/IG 仅 background 内存缓存
- 百度凭证仍仅 `chrome.storage.local`（`baiduAppId` / `baiduSecret`）
- `translateProvider` 存 `chrome.storage.sync`
- 降级：仅 `free === true` 引擎，顺序微软(1)→必应(2)→Google(3)；百度不进免费降级链
- 首选百度且凭证齐：先百度，失败再走免费链；凭证缺：直接免费链
- Test 只测指定 provider，不降级
- 密钥不得写入 sync / 日志 / Test 文案
- `content.js` 不改 TRANSLATE 消息形状
- 不引入 npm 运行时依赖；不接入 Azure 官方密钥
- `host_permissions` 增加 Edge auth、api-edge、www.bing.com

---

## File Structure

| 文件 | 职责 |
|------|------|
| `shared/translate-providers.js` | 注册表、normalize、免费链、微软/必应语种与响应解析 |
| `background.js` | 微软/必应 fetch、内存 token 缓存、translateRouter、Test 分发 |
| `options.html` / `options.js` | 四张静态卡片 + 设默认/测试 |
| `popup.js` | provider 中文标签 |
| `shared/settings.js` | get/setTranslateProvider 合法集合扩展 |
| `manifest.json` | host_permissions |
| `tests/translate-providers.test.js` | 注册表 / 链 / 解析单测 |

---

### Task 1: Provider 注册表、尝试链与解析纯函数

**Files:**
- Modify: `shared/translate-providers.js`
- Modify: `tests/translate-providers.test.js`

**Interfaces:**
- Consumes: 现有百度工具函数
- Produces:
  - `PROVIDER_GOOGLE_GTX` / `PROVIDER_MICROSOFT_EDGE` / `PROVIDER_BING_WEB` / `PROVIDER_BAIDU`（字符串常量）
  - `TRANSLATE_PROVIDERS`: `Array<{ id, label, free, fallbackOrder?, needsCredentials }>`
  - `normalizeProvider(v: string): string`
  - `listFreeProviders(): Array<{id,...}>` — `free===true`，按 `fallbackOrder` 升序
  - `buildAttemptChain(primaryId: string, opts: { baiduCredentialsOk: boolean }): string[]`
  - `microsoftLangCode(tl: string): string` — 站点 tl → 微软/必应码（`zh-Hans` 源侧固定，目标：en/ja/ko/fr/de/es）
  - `parseMicrosoftTranslateResponse(data): string`
  - `parseBingSessionHtml(html: string): { IG: string, key: string|number, token: string, expirationInterval: number }`
  - `parseBingTranslateResponse(data): string`

- [ ] **Step 1: 写失败测试**

替换/扩展 `tests/translate-providers.test.js` 为：

```js
const assert = require('assert');
const {
  PROVIDER_GOOGLE_GTX,
  PROVIDER_MICROSOFT_EDGE,
  PROVIDER_BING_WEB,
  PROVIDER_BAIDU,
  normalizeProvider,
  listFreeProviders,
  buildAttemptChain,
  microsoftLangCode,
  baiduLangCode,
  hasBaiduCredentials,
  canUseBaiduProvider,
  parseBaiduTranslateResponse,
  parseMicrosoftTranslateResponse,
  parseBingSessionHtml,
  parseBingTranslateResponse,
} = require('../shared/translate-providers.js');

assert.strictEqual(normalizeProvider(undefined), PROVIDER_GOOGLE_GTX);
assert.strictEqual(normalizeProvider('baidu'), PROVIDER_BAIDU);
assert.strictEqual(normalizeProvider('microsoft_edge'), PROVIDER_MICROSOFT_EDGE);
assert.strictEqual(normalizeProvider('bing_web'), PROVIDER_BING_WEB);
assert.strictEqual(normalizeProvider('nope'), PROVIDER_GOOGLE_GTX);

const freeIds = listFreeProviders().map((p) => p.id);
assert.deepStrictEqual(freeIds, [
  PROVIDER_MICROSOFT_EDGE,
  PROVIDER_BING_WEB,
  PROVIDER_GOOGLE_GTX,
]);

assert.deepStrictEqual(
  buildAttemptChain(PROVIDER_GOOGLE_GTX, { baiduCredentialsOk: false }),
  [PROVIDER_GOOGLE_GTX, PROVIDER_MICROSOFT_EDGE, PROVIDER_BING_WEB]
);
assert.deepStrictEqual(
  buildAttemptChain(PROVIDER_MICROSOFT_EDGE, { baiduCredentialsOk: false }),
  [PROVIDER_MICROSOFT_EDGE, PROVIDER_BING_WEB, PROVIDER_GOOGLE_GTX]
);
assert.deepStrictEqual(
  buildAttemptChain(PROVIDER_BING_WEB, { baiduCredentialsOk: false }),
  [PROVIDER_BING_WEB, PROVIDER_MICROSOFT_EDGE, PROVIDER_GOOGLE_GTX]
);
assert.deepStrictEqual(
  buildAttemptChain(PROVIDER_BAIDU, { baiduCredentialsOk: true }),
  [
    PROVIDER_BAIDU,
    PROVIDER_MICROSOFT_EDGE,
    PROVIDER_BING_WEB,
    PROVIDER_GOOGLE_GTX,
  ]
);
assert.deepStrictEqual(
  buildAttemptChain(PROVIDER_BAIDU, { baiduCredentialsOk: false }),
  [PROVIDER_MICROSOFT_EDGE, PROVIDER_BING_WEB, PROVIDER_GOOGLE_GTX]
);

assert.strictEqual(microsoftLangCode('ja'), 'ja');
assert.strictEqual(microsoftLangCode('en'), 'en');
assert.strictEqual(microsoftLangCode('xx'), 'en');

assert.strictEqual(baiduLangCode('ja'), 'jp');
assert.strictEqual(hasBaiduCredentials('id', 'sec'), true);
assert.strictEqual(canUseBaiduProvider('baidu', 'id', 'sec'), true);

assert.strictEqual(
  parseMicrosoftTranslateResponse([
    { translations: [{ text: 'Hello', to: 'en' }] },
  ]),
  'Hello'
);
assert.throws(() => parseMicrosoftTranslateResponse([]), /Empty/);

const html =
  'var IG:"ABCDEF0123456789ABCDEF0123456789";' +
  'var params_AbusePreventionHelper = [1736641362291,"tok_abc",3600000];';
const sess = parseBingSessionHtml(html);
assert.strictEqual(sess.IG, 'ABCDEF0123456789ABCDEF0123456789');
assert.strictEqual(String(sess.key), '1736641362291');
assert.strictEqual(sess.token, 'tok_abc');
assert.strictEqual(sess.expirationInterval, 3600000);

assert.strictEqual(
  parseBingTranslateResponse([
    { translations: [{ text: 'World', to: 'en' }] },
  ]),
  'World'
);

assert.strictEqual(
  parseBaiduTranslateResponse({
    trans_result: [{ src: '测试', dst: 'test' }],
  }),
  'test'
);

console.log('translate-providers: ok');
```

- [ ] **Step 2: 运行确认失败**

Run: `node tests/translate-providers.test.js`

Expected: FAIL（缺少新导出 / 旧 `normalizeProvider` 不认新 id）

- [ ] **Step 3: 实现 `shared/translate-providers.js`**

完整替换为（保留百度解析与 MD5 无关逻辑；Node/SW 双导出）：

```js
const PROVIDER_GOOGLE_GTX = 'google_gtx';
const PROVIDER_MICROSOFT_EDGE = 'microsoft_edge';
const PROVIDER_BING_WEB = 'bing_web';
const PROVIDER_BAIDU = 'baidu';

const TRANSLATE_PROVIDERS = [
  {
    id: PROVIDER_GOOGLE_GTX,
    label: 'Google 免费接口',
    free: true,
    fallbackOrder: 3,
    needsCredentials: false,
  },
  {
    id: PROVIDER_MICROSOFT_EDGE,
    label: '微软免费接口',
    free: true,
    fallbackOrder: 1,
    needsCredentials: false,
  },
  {
    id: PROVIDER_BING_WEB,
    label: '必应免费接口',
    free: true,
    fallbackOrder: 2,
    needsCredentials: false,
  },
  {
    id: PROVIDER_BAIDU,
    label: '百度翻译',
    free: false,
    needsCredentials: true,
  },
];

const PROVIDER_IDS = new Set(TRANSLATE_PROVIDERS.map((p) => p.id));

const BAIDU_LANG = {
  en: 'en',
  ja: 'jp',
  ko: 'kor',
  fr: 'fra',
  de: 'de',
  es: 'spa',
};

const MICROSOFT_LANG = {
  en: 'en',
  ja: 'ja',
  ko: 'ko',
  fr: 'fr',
  de: 'de',
  es: 'es',
};

function normalizeProvider(v) {
  const id = String(v || '');
  return PROVIDER_IDS.has(id) ? id : PROVIDER_GOOGLE_GTX;
}

function listFreeProviders() {
  return TRANSLATE_PROVIDERS.filter((p) => p.free)
    .slice()
    .sort((a, b) => a.fallbackOrder - b.fallbackOrder);
}

/**
 * @param {string} primaryId
 * @param {{ baiduCredentialsOk?: boolean }} opts
 * @returns {string[]}
 */
function buildAttemptChain(primaryId, opts) {
  const primary = normalizeProvider(primaryId);
  const freeIds = listFreeProviders().map((p) => p.id);
  const baiduOk = !!(opts && opts.baiduCredentialsOk);

  if (primary === PROVIDER_BAIDU) {
    if (baiduOk) return [PROVIDER_BAIDU].concat(freeIds);
    return freeIds.slice();
  }

  const rest = freeIds.filter((id) => id !== primary);
  return [primary].concat(rest);
}

function baiduLangCode(tl) {
  const code = String(tl || '').toLowerCase();
  return BAIDU_LANG[code] || 'en';
}

function microsoftLangCode(tl) {
  const code = String(tl || '').toLowerCase();
  return MICROSOFT_LANG[code] || 'en';
}

function hasBaiduCredentials(appId, secret) {
  return String(appId || '').trim() !== '' && String(secret || '').trim() !== '';
}

function canUseBaiduProvider(provider, appId, secret) {
  return (
    normalizeProvider(provider) === PROVIDER_BAIDU &&
    hasBaiduCredentials(appId, secret)
  );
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

function parseMicrosoftTranslateResponse(data) {
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error('Empty microsoft response');
  }
  const text = data[0] && data[0].translations && data[0].translations[0]
    ? data[0].translations[0].text
    : null;
  if (typeof text !== 'string' || !text) {
    throw new Error('Empty microsoft response');
  }
  return text;
}

function parseBingSessionHtml(html) {
  const s = String(html || '');
  const igMatch = s.match(/\bIG\s*[=:]\s*"([A-F0-9]{32})"/i);
  const helperMatch = s.match(
    /params_AbusePreventionHelper\s*=\s*\[(\d+)\s*,\s*"([^"]+)"\s*,\s*(\d+)/
  );
  if (!igMatch || !helperMatch) {
    throw new Error('Bing session parse failed');
  }
  return {
    IG: igMatch[1],
    key: helperMatch[1],
    token: helperMatch[2],
    expirationInterval: Number(helperMatch[3]) || 3600000,
  };
}

function parseBingTranslateResponse(data) {
  // Bing ttranslatev3 常见与微软相同：[{ translations: [{ text }] }]
  return parseMicrosoftTranslateResponse(data);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    PROVIDER_GOOGLE_GTX,
    PROVIDER_MICROSOFT_EDGE,
    PROVIDER_BING_WEB,
    PROVIDER_BAIDU,
    TRANSLATE_PROVIDERS,
    normalizeProvider,
    listFreeProviders,
    buildAttemptChain,
    baiduLangCode,
    microsoftLangCode,
    hasBaiduCredentials,
    canUseBaiduProvider,
    parseBaiduTranslateResponse,
    parseMicrosoftTranslateResponse,
    parseBingSessionHtml,
    parseBingTranslateResponse,
  };
}
```

注意：若真实 Bing 页面 `IG` 赋值写法是 `IG:"..."` 而无 `=`，正则已兼容 `[=:]`。实现后若单测 HTML fixture 与真页不一致，以能通过单测的正则为准，真页再在 Task 2 联调微调正则（仍放在本文件）。

- [ ] **Step 4: 运行测试通过**

Run: `node tests/translate-providers.test.js`

Expected: `translate-providers: ok`

- [ ] **Step 5: Commit**

```bash
git add shared/translate-providers.js tests/translate-providers.test.js
git commit -m "feat(providers): add free provider registry and attempt chain"
```

---

### Task 2: background 微软 / 必应翻译实现

**Files:**
- Modify: `background.js`（在 `translateBaidu` 之后、`translateRouter` 之前插入；并改写 `translateRouter` 与 Test 处理器）
- Modify: `manifest.json`（host_permissions）

**Interfaces:**
- Consumes: Task 1 全部解析/映射函数；现有 `translateGoogleGtx` / `translateBaidu`
- Produces:
  - `translateMicrosoftEdge(text, tl): Promise<string>`
  - `translateBingWeb(text, tl): Promise<string>`
  - `invokeProvider(providerId, text, tl, creds): Promise<string>`
  - 新 `translateRouter` 使用 `buildAttemptChain`
  - `TEST_TRANSLATE_PROVIDER` 读取 `message.provider` 单测

- [ ] **Step 1: 更新 `manifest.json` host_permissions**

在现有数组中追加（保留 Google/百度）：

```json
"https://edge.microsoft.com/*",
"https://api-edge.cognitive.microsofttranslator.com/*",
"https://www.bing.com/*"
```

- [ ] **Step 2: 在 `background.js` 增加内存缓存与两家 translate**

放在 `translateBaidu` 之后：

```js
let microsoftTokenCache = { token: '', expMs: 0 };
let microsoftTokenInflight = null;
let bingSessionCache = { IG: '', key: '', token: '', expMs: 0 };
let bingSessionInflight = null;

function decodeJwtExpMs(token) {
  try {
    const part = String(token).split('.')[1];
    if (!part) return 0;
    const json = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')));
    return typeof json.exp === 'number' ? json.exp * 1000 : 0;
  } catch (_e) {
    return 0;
  }
}

async function getMicrosoftEdgeToken() {
  const now = Date.now();
  if (microsoftTokenCache.token && microsoftTokenCache.expMs > now + 60000) {
    return microsoftTokenCache.token;
  }
  if (microsoftTokenInflight) return microsoftTokenInflight;
  microsoftTokenInflight = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TRANSLATE_TIMEOUT_MS);
    try {
      const res = await fetch('https://edge.microsoft.com/translate/auth', {
        signal: controller.signal,
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const token = (await res.text()).trim();
      if (!token) throw new Error('Empty microsoft auth');
      microsoftTokenCache = {
        token,
        expMs: decodeJwtExpMs(token) || now + 8 * 60 * 1000,
      };
      return token;
    } finally {
      clearTimeout(timer);
      microsoftTokenInflight = null;
    }
  })();
  return microsoftTokenInflight;
}

async function translateMicrosoftEdge(text, tl) {
  const token = await getMicrosoftEdgeToken();
  const to = microsoftLangCode(normalizeTl(tl));
  const url =
    'https://api-edge.cognitive.microsofttranslator.com/translate?api-version=3.0&from=zh-Hans&to=' +
    encodeURIComponent(to);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TRANSLATE_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + token,
      },
      body: JSON.stringify([{ Text: text }]),
      signal: controller.signal,
    });
    if (res.status === 401) {
      microsoftTokenCache = { token: '', expMs: 0 };
    }
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    return parseMicrosoftTranslateResponse(data);
  } finally {
    clearTimeout(timer);
  }
}

async function getBingSession() {
  const now = Date.now();
  if (bingSessionCache.token && bingSessionCache.expMs > now + 30000) {
    return bingSessionCache;
  }
  if (bingSessionInflight) return bingSessionInflight;
  bingSessionInflight = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TRANSLATE_TIMEOUT_MS);
    try {
      const res = await fetch('https://www.bing.com/translator', {
        signal: controller.signal,
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const html = await res.text();
      const sess = parseBingSessionHtml(html);
      bingSessionCache = {
        IG: sess.IG,
        key: String(sess.key),
        token: sess.token,
        expMs: now + (sess.expirationInterval || 3600000),
      };
      return bingSessionCache;
    } finally {
      clearTimeout(timer);
      bingSessionInflight = null;
    }
  })();
  return bingSessionInflight;
}

async function translateBingWeb(text, tl) {
  const runOnce = async () => {
    const sess = await getBingSession();
    const to = microsoftLangCode(normalizeTl(tl));
    const url =
      'https://www.bing.com/ttranslatev3?isVertical=1&IG=' +
      encodeURIComponent(sess.IG) +
      '&IID=translator.5026';
    const body = new URLSearchParams({
      fromLang: 'zh-Hans',
      to,
      text,
      token: sess.token,
      key: sess.key,
    });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TRANSLATE_TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
        signal: controller.signal,
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      return parseBingTranslateResponse(data);
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    return await runOnce();
  } catch (_err) {
    bingSessionCache = { IG: '', key: '', token: '', expMs: 0 };
    return await runOnce();
  }
}

async function invokeProvider(providerId, text, tl, creds) {
  const id = normalizeProvider(providerId);
  if (id === PROVIDER_BAIDU) {
    return translateBaidu(
      text,
      tl,
      creds.appId,
      creds.secret,
      TRANSLATE_TIMEOUT_MS
    );
  }
  if (id === PROVIDER_MICROSOFT_EDGE) {
    return translateMicrosoftEdge(text, tl);
  }
  if (id === PROVIDER_BING_WEB) {
    return translateBingWeb(text, tl);
  }
  return translateGoogleGtx(text, tl);
}
```

- [ ] **Step 3: 重写 `translateRouter`**

```js
async function translateRouter(text, tl) {
  const sync = await storageGet('sync', { translateProvider: 'google_gtx' });
  const local = await storageGet('local', {
    baiduAppId: '',
    baiduSecret: '',
  });
  const primary = normalizeProvider(sync.translateProvider);
  const appId = String(local.baiduAppId || '').trim();
  const secret = String(local.baiduSecret || '').trim();
  const creds = { appId, secret };
  const chain = buildAttemptChain(primary, {
    baiduCredentialsOk: hasBaiduCredentials(appId, secret),
  });

  let lastError = null;
  for (let i = 0; i < chain.length; i++) {
    const id = chain[i];
    try {
      const textOut = await invokeProvider(id, text, tl, creds);
      return {
        text: textOut,
        provider: id,
        fallback: i > 0,
      };
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error('translate failed');
}
```

- [ ] **Step 4: 重写 `TEST_TRANSLATE_PROVIDER` 处理器**

```js
if (message.type === 'TEST_TRANSLATE_PROVIDER') {
  (async () => {
    const provider = normalizeProvider(message.provider);
    const local = await storageGet('local', {
      baiduAppId: '',
      baiduSecret: '',
    });
    const appId = String(local.baiduAppId || '').trim();
    const secret = String(local.baiduSecret || '').trim();
    try {
      if (provider === PROVIDER_BAIDU) {
        if (!hasBaiduCredentials(appId, secret)) {
          sendResponse({
            ok: false,
            error: '请先填写并保存百度 APP ID 和密钥',
          });
          return;
        }
        const text = await translateBaidu(
          '你好',
          'en',
          appId,
          secret,
          TEST_TIMEOUT_MS
        );
        sendResponse({ ok: true, text });
        return;
      }
      if (provider === PROVIDER_MICROSOFT_EDGE) {
        const text = await translateMicrosoftEdge('你好', 'en');
        sendResponse({ ok: true, text });
        return;
      }
      if (provider === PROVIDER_BING_WEB) {
        const text = await translateBingWeb('你好', 'en');
        sendResponse({ ok: true, text });
        return;
      }
      const text = await translateGoogleGtx('你好', 'en');
      sendResponse({ ok: true, text });
    } catch (err) {
      sendResponse({
        ok: false,
        error: err && err.message ? err.message : 'test failed',
      });
    }
  })();
  return true;
}
```

- [ ] **Step 5: 跑单测（路由逻辑在纯函数侧已覆盖）**

Run: `npm test`

Expected: 全部 `ok`（若 `settings-provider` 仍只查函数存在则仍过）

- [ ] **Step 6: Commit**

```bash
git add background.js manifest.json
git commit -m "feat(background): add Microsoft/Bing free translate and free fallback chain"
```

---

### Task 3: 选项页四卡 UI + 四家测试

**Files:**
- Modify: `options.html`（翻译服务区块）
- Modify: `options.js`

**Interfaces:**
- Consumes: `PROVIDER_*`、`normalizeProvider`、`hasBaiduCredentials`
- Produces: 四卡设默认 / 测试；百度保存凭证不变

- [ ] **Step 1: 更新 `options.html` 说明与卡片**

将「翻译服务」`h2` 下说明改为（保留百度链接）：

```html
<p class="lead" style="margin-bottom: 12px">
  选择默认翻译 API。Google / 微软 / 必应为免密钥接口；失败时会自动尝试其他免费接口。
  百度需在
  <a href="https://fanyi-api.baidu.com/" target="_blank" rel="noopener"
    >百度翻译开放平台</a
  >
  申请 APP ID 与密钥；密钥仅保存在本机。若控制台绑定了 IP 白名单，请加入本机出口 IP。
</p>
```

卡片顺序与结构（在 `providerMsg` 之前）：

1. `#googleCard` — 提示「无需填写凭证，开箱即用。」；按钮：`setGoogleDefaultBtn`、`testGoogleBtn`（secondary）
2. `#microsoftCard` — 提示「无需填写凭证（Edge 匿名接口）。」；按钮：`setMicrosoftDefaultBtn`、`testMicrosoftBtn`
3. `#bingCard` — 提示「无需填写凭证（网页翻译接口）。」；按钮：`setBingDefaultBtn`、`testBingBtn`
4. `#baiduCard` — 保持 APP ID/密钥字段；按钮：保存 / 设为默认 / 测试（id 不变）

每卡标题旁保留 `badge-active`「使用中」。

- [ ] **Step 2: 重写 `options.js` 中 provider 相关部分**

关键逻辑：

```js
const googleCard = document.getElementById('googleCard');
const microsoftCard = document.getElementById('microsoftCard');
const bingCard = document.getElementById('bingCard');
const baiduCard = document.getElementById('baiduCard');
// … 各按钮与 baidu 输入框 …

function updateProviderActiveUi(provider) {
  currentProvider = normalizeProvider(provider);
  googleCard.classList.toggle('is-active', currentProvider === PROVIDER_GOOGLE_GTX);
  microsoftCard.classList.toggle(
    'is-active',
    currentProvider === PROVIDER_MICROSOFT_EDGE
  );
  bingCard.classList.toggle('is-active', currentProvider === PROVIDER_BING_WEB);
  baiduCard.classList.toggle('is-active', currentProvider === PROVIDER_BAIDU);
}

async function setDefaultProvider(providerId, successLabel) {
  const id = normalizeProvider(providerId);
  if (id === PROVIDER_BAIDU) {
    const appId = String(baiduAppIdEl.value || '').trim();
    const secret = String(baiduSecretEl.value || '').trim();
    if (!hasBaiduCredentials(appId, secret)) {
      showProviderMsg('请先填写百度 APP ID 和密钥', true);
      return;
    }
    await chrome.storage.local.set({ baiduAppId: appId, baiduSecret: secret });
  }
  await chrome.storage.sync.set({ translateProvider: id });
  updateProviderActiveUi(id);
  showProviderMsg('已设为默认：' + successLabel, false);
}

function testProvider(providerId) {
  showProviderMsg('测试中…', false);
  const run = () => {
    chrome.runtime.sendMessage(
      { type: 'TEST_TRANSLATE_PROVIDER', provider: providerId },
      (res) => {
        if (chrome.runtime.lastError) {
          showProviderMsg(chrome.runtime.lastError.message, true);
          return;
        }
        if (res && res.ok) {
          showProviderMsg('OK：' + res.text, false);
        } else {
          showProviderMsg((res && res.error) || '测试失败', true);
        }
      }
    );
  };
  if (providerId === PROVIDER_BAIDU) {
    const appId = String(baiduAppIdEl.value || '').trim();
    const secret = String(baiduSecretEl.value || '').trim();
    if (!hasBaiduCredentials(appId, secret)) {
      showProviderMsg('请先填写百度 APP ID 和密钥', true);
      return;
    }
    chrome.storage.local
      .set({ baiduAppId: appId, baiduSecret: secret })
      .then(run);
    return;
  }
  run();
}

// 绑定：
// setGoogleDefaultBtn → setDefaultProvider(PROVIDER_GOOGLE_GTX, 'Google 免费接口')
// setMicrosoftDefaultBtn → … '微软免费接口'
// setBingDefaultBtn → … '必应免费接口'
// setBaiduDefaultBtn → setDefaultProvider(PROVIDER_BAIDU, '百度翻译')
// testGoogleBtn → testProvider(PROVIDER_GOOGLE_GTX) 等四家
// saveBaiduBtn 逻辑保持不变
```

- [ ] **Step 3: 手动冒烟（加载未打包扩展）**

1. `chrome://extensions` 重新加载
2. 打开选项页：确认四卡顺序与「使用中」
3. 依次点四家「测试连通性」（百度需有效凭证；无凭证时跳过百度 Test）
4. 分别设默认为微软 / 必应，在名单站点搜中文，确认能出英文结果

- [ ] **Step 4: Commit**

```bash
git add options.html options.js
git commit -m "feat(options): add Microsoft/Bing cards with set-default and test"
```

---

### Task 4: Popup 文案、settings 归一化、回归

**Files:**
- Modify: `popup.js`（`providerLabel`）
- Modify: `shared/settings.js`（`getTranslateProvider` / `setTranslateProvider`）

**Interfaces:**
- Consumes: 与 Task 1 相同的 provider id 字符串（settings 内联合法集合或复用 normalize；因 options/background 未加载 settings.js，此处独立维护合法集合并与常量字符串一致）

- [ ] **Step 1: 更新 `popup.js` providerLabel**

```js
function providerLabel(provider, fallback) {
  if (provider === 'baidu') return '百度翻译';
  if (provider === 'microsoft_edge') {
    return fallback ? '微软（降级）' : '微软免费接口';
  }
  if (provider === 'bing_web') {
    return fallback ? '必应（降级）' : '必应免费接口';
  }
  if (provider === 'google_gtx') {
    return fallback ? 'Google（降级）' : 'Google 免费接口';
  }
  return '';
}
```

（统一「降级」后缀；不再写死「百度失败后降级」。）

- [ ] **Step 2: 更新 `shared/settings.js`**

```js
const VALID_TRANSLATE_PROVIDERS = [
  'google_gtx',
  'microsoft_edge',
  'bing_web',
  'baidu',
];

function normalizeTranslateProvider(v) {
  return VALID_TRANSLATE_PROVIDERS.indexOf(v) >= 0 ? v : 'google_gtx';
}

async function getTranslateProvider() {
  const result = await chrome.storage.sync.get({
    [TRANSLATE_PROVIDER_KEY]: 'google_gtx',
  });
  return normalizeTranslateProvider(result[TRANSLATE_PROVIDER_KEY]);
}

async function setTranslateProvider(provider) {
  const v = normalizeTranslateProvider(provider);
  await chrome.storage.sync.set({ [TRANSLATE_PROVIDER_KEY]: v });
}
```

并在 `module.exports` 中导出 `normalizeTranslateProvider`（可选）。

- [ ] **Step 3: 全量测试**

Run: `npm test`

Expected: 全部通过

- [ ] **Step 4: Commit**

```bash
git add popup.js shared/settings.js
git commit -m "feat: label Microsoft/Bing in popup and normalize settings providers"
```

---

## Spec Coverage Check

| Spec 要求 | Task |
|-----------|------|
| 注册表 free / fallbackOrder | Task 1 |
| buildAttemptChain 三种首选路径 | Task 1 |
| 微软 Edge auth + api-edge | Task 2 |
| 必应 translator + ttranslatev3 | Task 2 |
| translateRouter 免费链循环 | Task 2 |
| Test 按 provider、不降级 | Task 2 |
| 四卡顺序与按钮 | Task 3 |
| manifest hosts | Task 2 |
| popup 文案 | Task 4 |
| 无微软/必应密钥存储 | 全任务遵守 |
| content 不变 | 无 Task 改 content |

## 验收对照（完成后勾选）

- [ ] 选项页：Google → 微软 → 必应 → 百度
- [ ] 四卡设默认 + 测试；Test 不降级
- [ ] 免费失败按 微软→必应→Google（跳过已试）
- [ ] 百度失败/无凭证走免费链；全失败原文
- [ ] popup 显示新引擎名
- [ ] `npm test` 通过
