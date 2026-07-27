# 多站点域名名单 Implementation Plan

> **For agentic workers:** Implement task-by-task. Checkbox tracking optional when executing inline in one session.

**Goal:** 选项页维护域名名单；宽权限注入；仅名单站点启发式拦截中文搜索并静默译英文。

**Architecture:** `shared/sites.js` 规范化/匹配；`options.*` 管名单；`content.js` 门禁+启发式；manifest `*://*/*`。

**Tech Stack:** MV3、原生 JS、Node assert 测 `sites.js`

## Global Constraints

- 只填域名，无 CSS 选择器
- 宽 host 权限 `*://*/*`
- 匹配：hostname === site 或 hostname 以 `.site` 结尾
- 同步 preventDefault；失败回退原文
- Spec: `docs/superpowers/specs/2026-07-27-multi-site-domains-design.md`

---

### Task 1: shared/sites.js + 测试
### Task 2: settings 默认 sites + background onInstalled
### Task 3: options 页
### Task 4: content.js 门禁 + 启发式 + 通用提交
### Task 5: manifest / popup / README / pack v1.1.0

（详细代码以 spec 与现有仓库为准，本会话直接实现。）
