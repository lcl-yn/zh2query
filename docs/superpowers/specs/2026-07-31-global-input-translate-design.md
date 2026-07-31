# 全局输入框翻译设计

日期：2026-07-31  
状态：已确认  
方案：1 — 在现有 `content.js` 中增加全局分支

## 1. 背景

扩展当前仅在**站点名单**内、开启「中文搜索自动翻译」时，拦截搜索意图并将中文译为目标语言再提交。用户希望在弹窗中增加「全局输入框翻译」：勾选后，在**非名单生效站点**的任意网页上，对**当前光标所在输入框**按回车时自动翻译为指定语言类型（中译英/日/韩等），行为与现有搜索翻译一致。

## 2. 目标

- 弹窗在「显示最近翻译状态」下方增加一行：**勾选「全局输入框翻译」+ 右侧语言下拉**。
- 语言选项复用现有 `TARGET_LANGS`：中译英 / 中译日 / 中译韩 / 中译法 / 中译德 / 中译西。
- 勾选后：任意网页中，对当前焦点输入框按回车 → 含中文则翻译 → 写回 → 继续提交。
- **Alt+回车**跳过翻译（与现有一致）。
- **站点优先**：名单内且站点搜索翻译生效时，仍走现有站点路径；全局路径仅在站点路径未生效时介入。

## 3. 非目标

- 不翻译密码框、disabled、readonly 字段。
- 不覆盖 `contenteditable` / 富文本编辑器（首版仅 `input` 文本类与 `textarea`）。
- 不做输入停顿自动翻译、失焦翻译。
- 不新增独立翻译引擎或改 background 路由协议（仍用 `TRANSLATE`）。
- 不在选项页重复配置全局开关（仅弹窗；选项页后续如需可再加，本设计不做）。

## 4. 已确认决策

| 项 | 选择 |
|----|------|
| 弹窗位置 | 「显示最近翻译状态」正下方 |
| UI | 勾选 + 右侧语言下拉同一行 |
| 触发时机 | 按回车（方案 A） |
| 作用目标 | 当前光标所在（焦点）输入框 |
| 翻译后 | 替换译文后继续提交（与现有搜索翻译一致） |
| 跳过 | Alt+回车 |
| 与站点翻译关系 | 站点优先；全局仅作用于站点路径未生效时（名单外，或名单站未启用/总开关关闭导致站点路径不跑） |
| 默认值 | 全局关闭；语言默认中译英（`en`） |
| 实现方案 | 扩展现有 `content.js`，不新建独立 content script |

## 5. 弹窗 UI

`popup.html` / `popup.js`：

1. 在 `#showLastTranslate` 的 `label` 之后插入一行容器：
   - `input#globalInputTranslate`（checkbox）+ 文案「全局输入框翻译」
   - `select#globalInputTl`：选项由 `popup.js` 根据 `TARGET_LANGS` 动态填充；`popup.html` 在 `popup.js` 之前增加 `<script src="shared/sites.js"></script>`，保证与选项页同源。
2. 未勾选时：`select` 设为 `disabled`。
3. 在该行下方增加一句说明：非名单生效页按回车翻译当前焦点输入框；Alt+回车跳过。
4. 加载时从 `chrome.storage.sync` 读取；变更时即时 `set`。

样式：与现有 checkbox 行一致；下拉与勾选同一 flex 行，字体约 13px，弹窗宽度可略增（如 300→320）以免拥挤。

## 6. 存储

`chrome.storage.sync` 新增：

| Key | 类型 | 默认 | 说明 |
|-----|------|------|------|
| `globalInputTranslate` | boolean | `false` | 是否开启全局输入框翻译 |
| `globalInputTl` | string | `'en'` | 目标语言，须为 `ALLOWED_TL` 之一；非法回退 `en` |

在 `shared/settings.js` 增加 `getGlobalInputTranslate` / `setGlobalInputTranslate`、`getGlobalInputTl` / `setGlobalInputTl` 与 `normalizeGlobalInputTl`（非法 → `en`），并导出供单测。popup 可继续直接读写 storage（与现有 `enabled` 一致），或调用上述 API。

## 7. Content 触发逻辑

### 7.1 优先级

意图分流判定顺序：

1. **站点路径**：`enabled === true` 且 `siteAllowed === true` → 现有 keydown / submit / click 逻辑不变，`tl = targetTl`（站点配置）。
2. **全局路径**：否则若 `globalInputTranslate === true` → **仅**在 keydown Enter 时处理当前焦点输入框，`tl = globalInputTl`；不挂接全局的 submit/click 拦截。
3. 否则不拦截。

说明：当总开关关闭或站点未启用导致站点路径不跑时，若全局开启，全局路径可在该页生效（符合「站点优先、全局补位」）。

### 7.2 全局路径细节

- 目标元素：优先 `event.target` 若为可编辑字段，否则 `document.activeElement`；须通过 `isEditableField`（与现有一致：`textarea`；`input` 的 text/search/url/空类型等；排除 password 等）。
- 文本：`(el.value || '').trim()`，须含中文（现有 `hasChinese` / `CHINESE_RE`）。
- `event.isComposing` / `event.repeat`：忽略。
- Alt+回车：不翻译；若含中文可 `recordStatus({ outcome: 'bypassed', ... })`。
- 普通回车：`preventDefault` + 停止传播 → `requestTranslate(text)`（消息带全局 `tl`）→ 成功则写回译文否则原文 → `continueSearch` 同类提交逻辑。
- 复用 `translating` 门闩，避免重复触发。
- 最近翻译状态：沿用 `RECORD_TRANSLATE_STATUS` / background 现有记录。

### 7.3 监听调整

现有 `onKeyDown` 在入口处有 `if (!siteAllowed || !enabled) return;`，需改为：

- 站点路径条件满足 → 走站点逻辑；
- 否则全局开启 → 走全局逻辑（仅 keydown 焦点框；全局首版**不**强制扩展 Google 落地页 `rewriteLandingQuery`，该逻辑仍仅站点路径）。

`onSubmit` / `onClick`：站点路径保持；全局路径首版以 **keydown Enter** 为主（用户已确认 A）。若表单仅靠按钮提交且无 Enter，全局不拦截——可接受的首版边界，写明即可。

### 7.4 热更新

`chrome.storage.onChanged` 同步更新 `globalInputTranslate`、`globalInputTl`（规范化后）。

## 8. 错误处理

| 场景 | 行为 |
|------|------|
| 翻译失败 / 空结果 | 原文继续提交 |
| IME 合成中 | 不拦截 |
| 非可编辑 / 无中文 | 不拦截 |
| 翻译进行中 | 忽略重复触发 |
| 非法 `globalInputTl` | 回退 `en` |

## 9. 文件改动预期

| 文件 | 改动 |
|------|------|
| `popup.html` | 新增勾选行 + select + 简短说明；样式 |
| `popup.js` | 读写新 key；联动 disabled |
| `shared/settings.js` | getter/setter + `normalizeGlobalInputTl` |
| `content.js` | 全局状态、优先级分支、焦点框回车处理 |
| `shared/sites.js` | 一般不改（复用 `TARGET_LANGS` / `normalizeTl`） |
| `tests/*` | 设置规范化与优先级相关单测（若有可测纯函数则抽测） |

`manifest.json`：无需新增权限或 content script（已 `*://*/*`）。版本号可在实现时按项目惯例递增。

## 10. 测试计划

- 设置：默认值；非法 `globalInputTl` → `en`；开关与语言持久化。
- 优先级：模拟 `enabled+siteAllowed` 时不走全局 `tl`；仅全局开启时用 `globalInputTl`。
- 手动：非名单页输入中文回车 → 译文提交；Alt+回车原文；名单 Google 仍用站点语言；弹窗下拉禁用态。

## 11. 风险与缓解

| 风险 | 缓解 |
|------|------|
| 部分站点自定义 Enter 处理，拦截后行为异常 | 与现有搜索路径相同策略；失败回退原文提交 |
| 弹窗与 `TARGET_LANGS` 选项不同步 | 优先引入共享常量，或注释强制同步 |
| 全局误伤登录/验证码框 | 排除 password；仅含中文才译；默认关闭 |
