# 实用增强 1–4（引擎可见 / 失败提示 / Alt 绕过 / 每站开关）

日期：2026-07-28  
状态：按用户要求直接拍板并实现

## 功能

1. **最近翻译状态**：popup 展示最近一次引擎（百度 / Google / Google·降级 / 原文失败 / Alt 绕过）
2. **提示可关**：popup 开关「显示最近翻译状态」，默认开；关则不展示状态区
3. **Alt+Enter**：按住 Alt 回车不拦截、不翻译，并用中文原文搜索；记一条「已绕过」
4. **每站启用**：站点 `{ host, tl, enabled }`；名单保留但 `enabled:false` 时本站不翻译

## 存储

| 键 | 分区 | 说明 |
|----|------|------|
| `lastTranslate` | local | `{ at, q, text, provider, fallback, outcome }` |
| `showLastTranslate` | sync | 默认 true |
| `sites[].enabled` | sync | 默认 true；迁移补齐 |

`outcome`: `ok` | `fallback` | `failed` | `bypassed`

## 非目标

- 不做页面 Toast
- 不做翻译历史列表
- 不改百度/Google 降级链路本身（仅暴露结果元数据）
