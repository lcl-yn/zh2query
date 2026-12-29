# 中文对照侧栏 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:test-driven-development

**Goal:** 在当前网页右侧展开豆包式中文对照侧栏，把聊天主区域连同样式克隆过来并仅把副本译成中文，原页面保持不变。

**Architecture:** 新增 `shared/side-panel-core.js` 提供聊天区域识别、同文档样式保真克隆、CSS 选择器路径生成等纯逻辑；`side-panel.js` 作为内容脚本负责侧栏 UI、批量翻译、原文/译文切换、区域框选与自动跟随；复用 `shared/mirror-translate.js` 与后台 `TRANSLATE(sl=auto, tl=zh-CN)`。

**Tech Stack:** Chrome MV3 原生 JS（无构建依赖）、Node `assert` 单元测试。

**Spec:** 用户需求（截图）：Gemini 页面中间对话栏为红框左侧，右侧红框「预留内容放在这里」需放置同类豆包侧栏；自动识别聊天栏 + 可框选；仅中文译文副本，原页面不修改。

## Global Constraints
- 不新建标签页，不修改原页面 DOM 文本或样式。
- 侧栏副本与原页处于同一 document，故直接继承原站 CSS，并辅以计算样式内联保真。
- 翻译沿用现有 `TRANSLATE` 消息（`sl: 'auto', tl: 'zh-CN', skipStatus: true`）。
- 注入脚本顺序：`shared/mirror-translate.js` → `shared/side-panel-core.js` → `side-panel.js`。

## Review Focus
- 克隆的 id / on* / contenteditable / script 必须清理，避免影响原页 JS 与表单。
- 自动识别不能把左侧日语导航栏或整个 body 选为聊天区。
- 批量译文行数不一致时逐条重试，避免错位；翻译缓存避免重复请求。
- 原文/译文切换不能改变侧栏样式，关闭时完整移除所有注入节点与 observer。
- 流式回答过程中自动跟随需防抖且不产生自触发循环。

## Tasks

### Task 1: 共享核心逻辑 `shared/side-panel-core.js`
- 导出 `detectChatContainer(doc)`、`cloneRegionWithStyles(container, doc)`、`getElementSelector(el)`、`sanitizeClone(root)`、`CLONE_STYLE_PROPS`。
- 测试 `tests/side-panel-core.test.js`：区域识别（含排除导航/body）、克隆不保留 id/on*/script、计算样式内联、选择器路径稳定。

### Task 2: 侧栏内容脚本 `side-panel.js`
- 导出/实现侧栏 UI、区域框选、批量翻译（复用 `makeBatches` / `splitBatchResult` / `collectMirrorItems`）、原文/译文切换、刷新、自动跟随、拖动调宽、收起与关闭。
- 消息：`SIDE_PANEL_TOGGLE`、`SIDE_PANEL_STATUS`。
- 测试 `tests/side-panel.test.js`：模拟 DOM 端到端验证侧栏创建、仅副本译文、原文切换、关闭清理。

### Task 3: 接入后台、弹窗与打包
- `background.js` 右键菜单改「切换中文对照侧栏」，消息转发 `SIDE_PANEL_TOGGLE`。
- `popup.html/js` 按钮改为状态感知的「开启/关闭中文对照侧栏」。
- `manifest.json` 1.8.0、`pack.js`、`README.md`、`package.json` 测试清单同步；删除 `page-translate.js` 及其旧测试。
- 测试 `tests/background-side-panel.test.js`；全量 `npm test`、`node --check`、`npm run pack`。
