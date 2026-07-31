# 微软 / 必应免费翻译接口设计

日期：2026-07-31  
状态：已确认  
方案：1 — Provider 元数据注册表 + 静态四张卡片

## 1. 背景

扩展已支持 Google gtx（免密钥）与百度开放平台（需 APP ID/密钥）。用户希望在选项页「翻译服务」中继续增加两家免密钥引擎，并统一免费接口的降级策略。

当前选项页为静态上下卡片（Google → 百度），`translateRouter` 硬编码「百度失败 → Google」。无 Microsoft / Bing 实现。

## 2. 目标

- 选项页四张固定卡片，顺序：**Google 免费接口 → 微软免费接口 → 必应免费接口 → 百度翻译**。
- 微软、必应与 Google 一样：**无需 appId/key**，开箱即用。
- 四家均提供「设为默认」与「测试连通性」（测试只测当前引擎，不降级）。
- 运行时失败降级：仅循环 **免费** 引擎（微软 → 必应 → Google，跳过已试过的），全部失败则原文搜索；百度不参与降级链。
- 用 Provider 元数据标记 `free` / `fallbackOrder`，降级逻辑按元数据过滤排序，避免写死引擎名列表。
- `content.js` 拦截、站点名单、每站 `tl` 逻辑不变。

## 3. 非目标

- 不接入 Azure Translator 官方订阅密钥（F0）。
- 不把选项卡改为注册表动态渲染。
- 不改 Content 消息形状（仍为 `TRANSLATE` → `{ok, text, provider, fallback}`）。
- 不把微软/必应会话 token 持久化到 storage。
- 不做失败页面 Toast（搜索路径仍静默；Test 仅在选项页展示）。

## 4. 已确认决策

| 项 | 选择 |
|----|------|
| 微软/必应接入方式 | 免密钥非官方接口（方案 A） |
| 架构 | Provider 元数据注册表 + 静态四卡（方案 1） |
| 降级范围 | 仅 `free === true` 的引擎；不用百度 |
| 降级顺序 | `fallbackOrder`：微软(1) → 必应(2) → Google(3)；先试用户默认，再按序跳过已试 |
| 默认百度且失败 | 同样走免费三家降级链 |
| 百度无凭证 | 视为不可用，直接进入免费降级链 |
| 测试连通性 | 四家都有；单测当前 provider，不降级 |
| 微软端点 | Edge 匿名 JWT + `api-edge.cognitive.microsofttranslator.com` |
| 必应端点 | 网页 `translator` 取 IG/token/key + `ttranslatev3` |

## 5. Provider 注册表

在 `shared/translate-providers.js` 增加元数据（示意）：

| id | 展示名 | free | fallbackOrder | needsCredentials |
|----|--------|------|---------------|------------------|
| `google_gtx` | Google 免费接口 | true | 3 | false |
| `microsoft_edge` | 微软免费接口 | true | 1 | false |
| `bing_web` | 必应免费接口 | true | 2 | false |
| `baidu` | 百度翻译 | false | —（不参与免费降级） | true |

### 辅助函数（建议）

- `normalizeProvider(v)`：合法 id 原样返回；未知 → `google_gtx`。
- `listFreeProviders()`：返回 `free === true` 的条目，按 `fallbackOrder` 升序。
- `buildAttemptChain(primaryId, { baiduCredentialsOk })`：返回有序 provider id 列表。
  - 首选为 `baidu` 且凭证齐全：`['baidu', ...listFreeProviders().map(id)]`。
  - 首选为 `baidu` 但凭证缺失：`listFreeProviders()` 的 id 列表。
  - 首选为某免费引擎：`[primaryId, ...其余 free（按 fallbackOrder，不含 primaryId）]`。
- 保留现有百度相关工具函数；扩展语言映射供微软/必应使用（站点 `tl`：en/ja/ko/fr/de/es）。

### 路由 `translateRouter(text, tl)`

1. 读取 `sync.translateProvider` 与百度凭证。
2. 用 `buildAttemptChain` 得到尝试列表。
3. 依次调用；首次成功返回 `{ text, provider, fallback }`（`fallback = 非第一次尝试即成功`）。
4. 全部失败：抛错 / 返回失败，content 侧用原文搜索。

## 6. 接口实现

### 6.1 微软 `microsoft_edge`

1. `GET https://edge.microsoft.com/translate/auth` → JWT 文本。
2. 可按 JWT `exp` 在 background 内存短缓存；并发请求共用 in-flight Promise。
3. `POST https://api-edge.cognitive.microsofttranslator.com/translate?api-version=3.0&from=zh-Hans&to={mappedTl}`  
   - Header: `Authorization: Bearer <jwt>`, `Content-Type: application/json`  
   - Body: `[{"Text":"<q>"}]`
4. 解析 `data[0].translations[0].text`。
5. 超时约 3s（与 Google 一致）。

### 6.2 必应 `bing_web`

1. `GET https://www.bing.com/translator`，解析页面中的 `IG` 与 `params_AbusePreventionHelper`（key/token，及过期间隔）。
2. 会话参数内存短缓存；过期或翻译失败时刷新后再试一次。
3. `POST https://www.bing.com/ttranslatev3?isVertical=1&IG=...&IID=translator.5026`  
   - `Content-Type: application/x-www-form-urlencoded`  
   - 字段：`fromLang=zh-Hans&to={mappedTl}&text=...&token=...&key=...`
4. 解析响应中的译文字段（按实际 JSON 结构取 `translations[0].text` 或等价路径）。
5. 超时约 3s（含拉页面；实现时可对整段流程统一 AbortController）。

### 6.3 风险

均为非官方免密钥接口，可能限流或改版；依赖免费降级链与「测试连通性」暴露问题。不引入 Azure 官方密钥。

## 7. 数据模型

| 键 | 存储分区 | 默认 | 说明 |
|----|----------|------|------|
| `translateProvider` | `sync` | `'google_gtx'` | `google_gtx` \| `microsoft_edge` \| `bing_web` \| `baidu` |
| `baiduAppId` | `local` | `''` | 不变 |
| `baiduSecret` | `local` | `''` | 不变 |
| `lastTranslate` | `local` | — | `provider` 为实际成功引擎 id |

微软/必应 **不新增** storage 凭证键；JWT/IG 等仅 background 内存缓存。

## 8. 选项页 UI

在现有卡片样式下静态插入微软、必应卡，并将百度移至最底：

```text
翻译服务
说明（百度开放平台链接；补充微软/必应免密钥；失败时自动尝试其他免费接口）

┌─ Google 免费接口 ── [使用中] ─┬──────────────┐
│ 无需填写凭证，开箱即用         │ 设为默认       │
│                                │ 测试连通性     │
└────────────────────────────────┴──────────────┘

┌─ 微软免费接口 ────────────────┬──────────────┐
│ 无需填写凭证（Edge 匿名接口）  │ 设为默认       │
│                                │ 测试连通性     │
└────────────────────────────────┴──────────────┘

┌─ 必应免费接口 ────────────────┬──────────────┐
│ 无需填写凭证（网页翻译接口）   │ 设为默认       │
│                                │ 测试连通性     │
└────────────────────────────────┴──────────────┘

┌─ 百度翻译 ────────────────────┬──────────────┐
│ APP ID / 密钥                  │ 保存凭证       │
│                                │ 设为默认       │
│                                │ 测试连通性     │
└────────────────────────────────┴──────────────┘
状态文案
```

### 交互

| 操作 | 行为 |
|------|------|
| 免费三家「设为默认」 | `sync.translateProvider =` 对应 id；刷新「使用中」 |
| 百度「保存凭证」 | trim 非空写入 local；不改默认 |
| 百度「设为默认」 | 凭证不齐则拒绝；否则可先存凭证再设默认 |
| 任一家「测试连通性」 | 只测该 provider；固定短句（如「你好」）→ `tl=en`；选项页展示成功/失败；**不降级** |
| 「使用中」徽标 | 仅当前默认卡显示 |

### 消息

扩展 `TEST_TRANSLATE_PROVIDER`：携带 `provider` id；background 按 id 单测对应实现。

## 9. Manifest

`host_permissions` 显式增加（即便已有 `*://*/*`，仍列出以表意清晰）：

- `https://edge.microsoft.com/*`
- `https://api-edge.cognitive.microsofttranslator.com/*`
- `https://www.bing.com/*`

保留现有 Google / 百度权限。

## 10. Popup

- `providerLabel` 增加微软、必应中文名。
- 降级展示沿用现有「实际引擎 + 降级」逻辑。

## 11. 实现范围

| 文件 | 变更 |
|------|------|
| `shared/translate-providers.js` | 注册表、归一化、免费链、语言映射、响应解析辅助 |
| `background.js` | 微软/必应 translate 函数；路由器按免费链循环；Test 按 provider 分发 |
| `options.html` / `options.js` | 四卡 UI；四家设默认/测试；激活态 |
| `manifest.json` | host_permissions |
| `popup.js` | provider 文案 |
| `shared/settings.js`（若测试依赖） | 合法 provider 集合扩展 |
| `tests/translate-providers.test.js` 等 | 归一化、免费链、解析单测 |

## 12. 测试计划

- 单元：`normalizeProvider`；`listFreeProviders` 顺序；构建降级链时跳过已选/已失败 id。
- 单元：微软/必应响应解析（fixture JSON，不打真网）。
- 手动：选项页四卡设默认、四卡 Test；断网或 mock 失败时验证降级顺序与原文回退。
- 手动：百度有/无凭证两种默认路径。

## 13. 验收

- [ ] 选项页顺序：Google → 微软 → 必应 → 百度
- [ ] 四卡均可「设为默认」与「测试连通性」；Test 不降级
- [ ] 默认免费引擎失败时按 微软→必应→Google（跳过已试）循环
- [ ] 默认百度失败（或无凭证）走同一免费链；全失败用原文
- [ ] 无新增微软/必应密钥存储
- [ ] Content 消息与站点逻辑不变；popup 能显示新引擎名
- [ ] manifest 含新 host_permissions
