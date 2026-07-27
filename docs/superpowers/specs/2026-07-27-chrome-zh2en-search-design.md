# Chrome 中文搜索自动译英文 — 设计文档

**日期：** 2026-07-27  
**状态：** 已确认  
**范围：** 方案 B — 仅在 Google 搜索页拦截并翻译

## 1. 目标

在 Google 搜索页输入中文并提交搜索时，扩展静默将查询译为英文后再发起搜索，便于用中文习惯检索英文结果。

## 2. 已确认需求

| 项 | 选择 |
|----|------|
| 拦截位置 | Google 搜索页（非 Omnibox） |
| 搜索引擎 | 仅 Google |
| 翻译后端 | Google Translate 网页接口（免 API Key） |
| 开关 | 默认开启；扩展图标 Popup 可开关 |
| 成功反馈 | 无提示（静默） |
| 失败行为 | 回退为原文搜索，不打断 |

## 3. 架构

Chrome Manifest V3 扩展：

```
chrome-zh2en-search/
├── manifest.json
├── background.js      # Service Worker：翻译、开关读写协助
├── content.js         # 注入 Google：拦截提交、改写查询
├── popup.html
├── popup.js
├── icons/
└── README.md
```

### 3.1 数据流

1. 用户在 Google 搜索框输入含中文的查询并回车 / 点搜索。
2. `content.js` 拦截提交事件。
3. 读取 `chrome.storage.sync` 中的开关；若关闭则放行。
4. 若查询含中文，通过 `chrome.runtime.sendMessage` 请求 `background.js` 翻译。
5. `background.js` 调用 Google Translate 网页接口（`zh-CN` → `en`）。
6. `content.js` 用英文译文改写查询并继续搜索（静默）。
7. 翻译失败 / 超时：不改写，用原文搜索。

## 4. 拦截与翻译细节

### 4.1 匹配范围

- Content script 匹配常见 Google 搜索域名上的 `/` 与 `/search`（如 `google.com`、`google.com.hk`、`google.co.jp` 等 `*.google.*`）。
- 不处理 Bing、百度、地址栏 Omnibox。

### 4.2 拦截时机

- 搜索表单 `submit`
- 搜索框内 `Enter`（捕获阶段）
- 主搜索按钮 `click`（在选择器稳定时可绑定）

### 4.3 触发条件（同时满足）

1. 扩展开关为开启（默认 `true`，键名如 `enabled`）。
2. 查询文本匹配中文字符 `[\u4e00-\u9fff]`。
3. 本次提交流程尚未翻译过（防循环）。

### 4.4 翻译

- 由 `background.js` 请求 Google Translate 免费网页接口（如 `translate.googleapis.com` 公开端点）。
- 方向：`zh-CN` → `en`。
- 超时约 3 秒；失败 / 超时 / 网络错误 → 静默回退原文。
- 译文与原文相同 → 直接搜索，不做多余操作。

### 4.5 改写方式

1. 优先：将搜索框 `value` 设为英文译文，再触发表单提交。
2. 兜底：改写目标 URL 的 `q` 参数后 `location.assign`。
3. DOM 选不到输入框时：放弃拦截，避免卡住搜索。

## 5. Popup 与存储

- Popup：开关「中文搜索自动译英文」+ 一句简短说明。
- 存储：`chrome.storage.sync`，默认开启。
- 无 toast、无翻译历史、无设置页（本期不做）。

## 6. 错误与边界

| 情况 | 行为 |
|------|------|
| 开关关闭 | 不拦截 |
| 无中文 / 纯英文 | 不翻译 |
| 翻译失败 / 超时 | 原文搜索 |
| 译文 == 原文 | 直接搜 |
| Google DOM 变更 | 尽力兜底；失败则不拦截 |

## 7. 权限

- `storage`：开关状态
- `host_permissions`：Google 搜索相关域名 + Translate 接口域名
- 不申请 `tabs`、`history` 等多余权限

## 8. 非目标（本期不做）

- Omnibox 关键字搜索
- Bing / 百度等其他搜索引擎
- 成功 / 失败 toast
- 自定义 API Key（DeepL / OpenAI 等）
- 翻译历史、批量设置、右键菜单

## 9. 测试要点

1. 开关开：Google 搜「风云漫画」→ 实际搜索英文译文。
2. 开关关：同上中文原样搜索。
3. 纯英文查询：行为不变。
4. 断网 / 翻译超时：仍能完成中文搜索。
5. 连续回车：不出现重复翻译死循环。

## 10. 实现方式选择说明

采用 **Content Script 拦截搜索提交**（非 `webRequest` 改写、非中间页跳转），原因：异步翻译友好、静默体验好、MV3 下可维护性更高。
