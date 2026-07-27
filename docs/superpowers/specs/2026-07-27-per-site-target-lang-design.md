# 每站目标语言（中译 X）— 设计文档

**日期：** 2026-07-27  
**状态：** 已确认  
**前置：** 多站点域名名单设计

## 1. 目标

每个网站可单独配置目标语言；添加时默认中译英；选项页用下拉选择（英/日/韩/法/德/西）。

## 2. 数据

`sites: Array<{ host: string, tl: string }>`  
旧版 `string[]` 迁移为 `{ host, tl: "en" }`。

固定 `tl`：`en` | `ja` | `ko` | `fr` | `de` | `es`  
源语言固定 `zh-CN`。

## 3. 行为

- 选项页：添加时域名 + 下拉；列表可改 tl / 删除  
- TRANSLATE 消息带 `tl`；background 调 Google Translate  
- content 按命中站点的 `tl` 请求翻译  
- Popup 不配置语言

## 4. 非目标

源语言可选、自定义语言码、每站多语言。
