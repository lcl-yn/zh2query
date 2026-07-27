# 可选翻译 Provider（Google gtx / 百度翻译）设计

日期：2026-07-27  
状态：已确认  
方案：A — Provider 路由器

## 1. 背景

当前扩展仅通过 Google Translate 网页接口（`translate.googleapis.com`，`client=gtx`）翻译。该接口免费但稳定性一般（超时 3s、限流、地区网络等），失败时静默回退原文，用户感知为「有时不翻译」。

需要支持用户自备 **百度翻译开放平台** 通用翻译 API（APP ID + 密钥），并在管理界面选择默认翻译引擎。

## 2. 目标

- 选项页可选择默认翻译 API：`google_gtx`（默认）或 `baidu`。
- 填写百度 **APP ID** 与 **密钥**；凭证仅存本机。
- 提供 **Test 连通性**：证明能与百度 API 通信并返回译文。
- 运行时按默认 Provider 翻译；百度失败时自动降级 Google gtx，再失败则原文搜索（与现网静默策略一致）。
- `content.js` 拦截与各站目标语言（en/ja/…）逻辑保持不变。

## 3. 非目标

- 不接入 DeepL、有道、微软等其它引擎。
- 不强制 Test 通过才能选百度。
- 密钥不做 Chrome 账号同步。
- 不改变网站名单、每站 `tl`、Popup 开关语义。
- 不为失败弹页面 Toast（仍静默；Test 仅在选项页展示结果）。

## 4. 已确认决策

| 项 | 选择 |
|----|------|
| 百度凭证 | APP ID + 密钥 两项 |
| 失败策略 | 百度 → Google gtx → 原文 |
| UI 位置 | 选项页新增「翻译服务」一节（与名单同页） |
| 凭证存储 | 仅 `chrome.storage.local` |
| 设为默认 | 不强制 Test；未填齐 APP ID/密钥时禁止选百度 |
| 架构 | Provider 路由器（方案 A） |

## 5. 数据模型

| 键 | 存储分区 | 默认 | 说明 |
|----|----------|------|------|
| `translateProvider` | `sync` | `'google_gtx'` | `'google_gtx'` \| `'baidu'` |
| `baiduAppId` | `local` | `''` | 百度 APP ID |
| `baiduSecret` | `local` | `''` | 百度密钥 |

### 校验规则

1. 将 `translateProvider` 设为 `'baidu'` 时，`baiduAppId` 与 `baiduSecret` trim 后均非空；否则 UI 拒绝保存并提示。
2. 运行时若偏好为百度但凭证缺失（例如用户清了本机数据）：当次请求视为百度不可用，**直接走 Google gtx**，不抛未捕获异常。
3. 密钥不得写入 `sync`、不得出现在 Test 成功/失败文案、不得 `console.log` 明文。

## 6. 选项页 UI

在「启用中文搜索自动翻译」开关下方、「网站名单」上方增加 **翻译服务** 区块：

1. **默认翻译 API**：下拉或单选  
   - Google 免费接口（当前默认）  
   - 百度翻译  
2. 当选中或展开百度配置时显示：  
   - APP ID（text）  
   - 密钥（password）  
   - 「保存凭证」按钮（或与「保存默认 API」合并为一次保存，实现时二选一，须保证原子校验）  
   - 「Test 连通性」按钮  
3. Test 行为：  
   - 文案固定：源文「测试」，目标语言 `en`。  
   - 只调用百度，**不做** Google 降级。  
   - 成功：显示简短译文（如 `OK：test`）。  
   - 失败：显示可读原因（未填凭证 / 百度 `error_code`+msg / 网络超时 / HTTP 错误）。  
4. 未填齐凭证时：不允许把默认 API 保存为百度。

## 7. 架构与消息

```text
content.js  -- TRANSLATE {text, tl} -->  background translateRouter
                                         ├─ baidu → 失败则 google_gtx → 仍失败则 ok:false
                                         └─ google_gtx → 失败则 ok:false

options.js  -- TEST_TRANSLATE_PROVIDER {provider:'baidu'} --> background
                                         └─ 仅百度；返回 { ok, text?, error? }
```

- 现有 `TRANSLATE` 消息形状不变；content 成功/失败回退逻辑不变。
- `manifest.json` `host_permissions` 增加：`https://fanyi-api.baidu.com/*`。

## 8. Provider 实现

### 8.1 Google gtx（现有）

- URL：`https://translate.googleapis.com/translate_a/single?client=gtx&sl=zh-CN&tl=…&dt=t&q=…`
- 超时：3000ms（保持）
- 解析：沿用 `parseTranslateResponse`

### 8.2 百度通用翻译 API

- 端点：`https://fanyi-api.baidu.com/api/trans/vip/translate`
- 方法：GET（或 POST；实现选一种并固定，推荐 GET + query）
- 签名：`sign = MD5(appid + q + salt + secret)`（字符串 UTF-8，MD5 小写 hex）
- 参数：`q`, `from=zh`, `to=<映射>`, `appid`, `salt`, `sign`
- 超时：3000ms（运行时）；Test 可用 5000ms
- 成功：拼接 `trans_result[].dst`
- 失败：响应含 `error_code` 或网络/HTTP 错误

### 8.3 语言映射（扩展 `tl` → 百度 `to`）

| 扩展 tl | 百度 to |
|---------|---------|
| en | en |
| ja | jp |
| ko | kor |
| fr | fra |
| de | de |
| es | spa |

未识别 `tl` 时按现有 `normalizeTl` 回退 `en`，再映射为百度 `en`。

## 9. 降级矩阵

| 默认 Provider | 主通道失败 | 行为 |
|---------------|------------|------|
| google_gtx | Google 失败 | content 用原文搜索 |
| baidu | 百度失败 | 自动 Google gtx |
| baidu | 百度失败且 Google 失败 | content 用原文搜索 |
| baidu（凭证空） | — | 跳过百度，直接 Google gtx |
| Test 百度 | 百度失败 | 选项页展示错误，不降级 |

路由器应对「百度失败后的 Google 调用」打内部标记或计数，避免日志噪声；无需对用户暴露降级过程（搜索场景静默）。

## 10. 文件结构

| 文件 | 职责 |
|------|------|
| `shared/translate-providers.js` | Provider 常量、`normalizeProvider`、百度语言映射、凭证是否齐全 |
| `shared/baidu-sign.js` | `buildBaiduSign(appid, q, salt, secret)` 纯函数 |
| `shared/settings.js` | 扩展读写 `translateProvider` / 百度凭证 |
| `background.js` | `translateRouter`、google/baidu fetch、`TEST_TRANSLATE_PROVIDER` |
| `options.html` / `options.js` | 「翻译服务」UI |
| `manifest.json` | host_permissions |
| `tests/baidu-sign.test.js` 等 | 签名与映射单测 |
| `tests/translate-router`（若可抽纯逻辑） | 降级顺序单测（mock fetch） |

MD5：优先用 Web Crypto / 小型纯 JS 实现，避免引入重型依赖；扩展包保持无构建器亦可。

## 11. 安全与隐私

- 密钥仅 `storage.local`。
- Test 与错误信息不得回显完整密钥。
- 不在 README 示例中放真实密钥。
- 百度控制台若绑定 IP 白名单，用户需自行将出口 IP 加入（扩展侧无法绕过）；设计说明中写一句提示即可。

## 12. 验收标准

- [ ] 默认 `google_gtx`，未配置百度时行为与现网一致。
- [ ] 填齐 APP ID+密钥后可保存默认 Provider 为百度。
- [ ] 未填齐时无法将默认设为百度，并有提示。
- [ ] Test：正确密钥显示译文；错误密钥显示失败原因。
- [ ] 默认百度 + 故意错误密钥：搜索仍能完成（经 Google 或原文），不卡死。
- [ ] 默认百度 + 正确密钥：Network 可见对 `fanyi-api.baidu.com` 的请求。
- [ ] `baiduSecret` 不在 `chrome.storage.sync` 中。
- [ ] 网站名单与每站目标语言逻辑无回归。
- [ ] 相关单测通过。

## 13. 风险与缓解

| 风险 | 缓解 |
|------|------|
| 百度签名/语种码错误 | 纯函数单测 + Test 按钮实机校验 |
| 百度 IP 白名单导致 Test 失败 | 选项页 hint 说明 |
| sync 偏好百度但本机无密钥 | 运行时回落 Google |
| Service Worker 中 MD5 实现差异 | 固定一种实现并单测向量 |

## 14. 实现顺序建议

1. 纯函数：签名、语种映射、provider 归一化 + 测试  
2. background 路由器 + 百度 fetch + host_permissions  
3. settings 读写 + 选项页 UI + Test 消息  
4. 手动验收清单 + 打包
