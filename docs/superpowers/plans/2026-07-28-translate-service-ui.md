# 翻译服务选项页 UI 重设计 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将选项页「翻译服务」从下拉改为上下两张固定卡片（左字段 / 右竖排按钮），并显示「使用中」徽标。

**Architecture:** 仅改 `options.html`（结构+CSS）与 `options.js`（去掉 select，按卡片按钮设默认/保存/Test，刷新徽标）。存储键与 background 路由不变。

**Tech Stack:** 原生 HTML/CSS/JS（Chrome MV3 options 页）

## Global Constraints

- 无默认 API 下拉框
- 上下两卡：Google、百度；左字段右按钮
- Google 右侧仅「设为默认」；百度：「保存凭证」「设为默认」「测试连通性」
- 「使用中」徽标仅当前默认卡显示
- 不改 `translateProvider` / `baiduAppId` / `baiduSecret` 与 background 逻辑
- 百度设为默认前须凭证齐全；Test 只测百度

---

## File Structure

| 文件 | 职责 |
|------|------|
| `options.html` | 双卡片 markup + CSS |
| `options.js` | 徽标刷新、三组按钮事件、load 时填凭证 |

---

### Task 1: HTML/CSS 双卡片布局

**Files:**
- Modify: `options.html`

**Interfaces:**
- Consumes: 无
- Produces: DOM ids — `googleCard`, `baiduCard`, `googleActiveBadge`, `baiduActiveBadge`, `setGoogleDefaultBtn`, `baiduAppId`, `baiduSecret`, `saveBaiduBtn`, `setBaiduDefaultBtn`, `testBaiduBtn`, `providerMsg`；删除 `providerSelect`、`saveProviderBtn`、`baiduFields` 包裹结构

- [ ] **Step 1: 更新 body max-width 与卡片样式**

在 `<style>` 中将 `body { max-width: 640px; }` 改为 `720px`，并追加：

```css
.provider-card {
  display: flex;
  gap: 16px;
  align-items: stretch;
  border: 1px solid #dadce0;
  border-radius: 8px;
  padding: 14px 16px;
  margin-bottom: 12px;
  background: #fff;
}
.provider-card.is-active {
  border-color: #1a73e8;
  background: #f8fbff;
}
.provider-main {
  flex: 1;
  min-width: 0;
}
.provider-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 600;
  margin: 0 0 10px;
}
.badge-active {
  display: none;
  font-size: 11px;
  font-weight: 500;
  color: #1a73e8;
  background: #e8f0fe;
  border-radius: 999px;
  padding: 2px 8px;
}
.provider-card.is-active .badge-active {
  display: inline-block;
}
.provider-hint {
  font-size: 12px;
  color: #5f6368;
  margin: 0;
}
.field-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}
.field-row label {
  width: 52px;
  flex-shrink: 0;
  font-size: 13px;
  color: #5f6368;
}
.field-row input {
  flex: 1;
  min-width: 0;
}
.provider-actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  justify-content: flex-start;
  min-width: 108px;
}
.provider-actions button {
  width: 100%;
  white-space: nowrap;
}
```

- [ ] **Step 2: 替换「翻译服务」区块 markup**

删除 `#providerSelect` 所在 `.row` 与 `#baiduFields`，改为：

```html
    <h2>翻译服务</h2>
    <p class="lead" style="margin-bottom: 12px">
      选择默认翻译 API。百度需在
      <a href="https://fanyi-api.baidu.com/" target="_blank" rel="noopener"
        >百度翻译开放平台</a
      >
      申请 APP ID 与密钥；密钥仅保存在本机。若控制台绑定了 IP 白名单，请加入本机出口 IP。
    </p>

    <div class="provider-card" id="googleCard">
      <div class="provider-main">
        <div class="provider-title">
          Google 免费接口
          <span class="badge-active" id="googleActiveBadge">使用中</span>
        </div>
        <p class="provider-hint">无需填写凭证，开箱即用。</p>
      </div>
      <div class="provider-actions">
        <button type="button" id="setGoogleDefaultBtn">设为默认</button>
      </div>
    </div>

    <div class="provider-card" id="baiduCard">
      <div class="provider-main">
        <div class="provider-title">
          百度翻译
          <span class="badge-active" id="baiduActiveBadge">使用中</span>
        </div>
        <div class="field-row">
          <label for="baiduAppId">APP ID</label>
          <input type="text" id="baiduAppId" placeholder="百度 APP ID" autocomplete="off" />
        </div>
        <div class="field-row">
          <label for="baiduSecret">密钥</label>
          <input type="password" id="baiduSecret" placeholder="百度密钥" autocomplete="off" />
        </div>
      </div>
      <div class="provider-actions">
        <button type="button" id="saveBaiduBtn">保存凭证</button>
        <button type="button" id="setBaiduDefaultBtn">设为默认</button>
        <button type="button" id="testBaiduBtn" class="secondary">测试连通性</button>
      </div>
    </div>
    <p class="msg" id="providerMsg"></p>
```

- [ ] **Step 3: 目视检查**

在浏览器打开 `options.html`（或扩展选项页）：应见两张卡、无下拉；此时 JS 未改可能控制台报错，属预期，Task 2 修复。

- [ ] **Step 4: Commit**

```bash
git add options.html
git commit -m "feat(options): restyle translate service as fixed provider cards"
```

---

### Task 2: options.js 绑定新按钮与徽标

**Files:**
- Modify: `options.js`

**Interfaces:**
- Consumes: DOM ids from Task 1；`normalizeProvider`、`PROVIDER_BAIDU`、`PROVIDER_GOOGLE_GTX`、`hasBaiduCredentials`
- Produces: `updateProviderActiveUi(provider)`；按钮处理函数

- [ ] **Step 1: 替换元素引用**

删除对 `providerSelect`、`saveProviderBtn` 的引用，改为：

```js
const googleCard = document.getElementById('googleCard');
const baiduCard = document.getElementById('baiduCard');
const setGoogleDefaultBtn = document.getElementById('setGoogleDefaultBtn');
const setBaiduDefaultBtn = document.getElementById('setBaiduDefaultBtn');
const baiduAppIdEl = document.getElementById('baiduAppId');
const baiduSecretEl = document.getElementById('baiduSecret');
const saveBaiduBtn = document.getElementById('saveBaiduBtn');
const testBaiduBtn = document.getElementById('testBaiduBtn');
const providerMsg = document.getElementById('providerMsg');

let currentProvider = PROVIDER_GOOGLE_GTX;
```

- [ ] **Step 2: 实现徽标刷新**

```js
function updateProviderActiveUi(provider) {
  currentProvider = normalizeProvider(provider);
  googleCard.classList.toggle('is-active', currentProvider === PROVIDER_GOOGLE_GTX);
  baiduCard.classList.toggle('is-active', currentProvider === PROVIDER_BAIDU);
}
```

- [ ] **Step 3: 改 load()**

将：

```js
  providerSelect.value = normalizeProvider(syncResult.translateProvider);
```

改为：

```js
  updateProviderActiveUi(syncResult.translateProvider);
```

凭证赋值保持不变。

- [ ] **Step 4: 替换保存默认逻辑为两按钮**

删除旧 `saveProviderBtn` listener，新增：

```js
setGoogleDefaultBtn.addEventListener('click', async () => {
  await chrome.storage.sync.set({ translateProvider: PROVIDER_GOOGLE_GTX });
  updateProviderActiveUi(PROVIDER_GOOGLE_GTX);
  showProviderMsg('已设为默认：Google 免费接口', false);
});

setBaiduDefaultBtn.addEventListener('click', async () => {
  const appId = String(baiduAppIdEl.value || '').trim();
  const secret = String(baiduSecretEl.value || '').trim();
  if (!hasBaiduCredentials(appId, secret)) {
    showProviderMsg('请先填写百度 APP ID 和密钥', true);
    return;
  }
  await chrome.storage.local.set({ baiduAppId: appId, baiduSecret: secret });
  await chrome.storage.sync.set({ translateProvider: PROVIDER_BAIDU });
  updateProviderActiveUi(PROVIDER_BAIDU);
  showProviderMsg('已设为默认：百度翻译', false);
});
```

保留 `saveBaiduBtn`、`testBaiduBtn` 逻辑（文案「Test」已改为「测试连通性」，id 不变）。

- [ ] **Step 5: 手动验收**

打开扩展选项页：
1. 默认 Google 卡有「使用中」
2. 未填百度点「设为默认」→ 红字提示
3. 填假密钥可「保存凭证」；点「设为默认」徽标切到百度
4. 点 Google「设为默认」徽标切回
5. `npm test` 仍全部通过（本任务无单测变更）

- [ ] **Step 6: Commit**

```bash
git add options.js
git commit -m "feat(options): wire provider card actions and active badge"
```

---

## Spec Coverage

| Spec | Task |
|------|------|
| 去掉下拉 | Task 1 |
| 双卡片左右布局 | Task 1 |
| Google 仅设默认 | Task 1–2 |
| 百度三按钮 | Task 1–2 |
| 使用中徽标 | Task 2 |
| 存储/Test 行为不变 | Task 2 |
