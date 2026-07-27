# 多站点域名名单扩展 — 设计文档

**日期：** 2026-07-27  
**状态：** 已确认  
**前置：** `docs/superpowers/specs/2026-07-27-chrome-zh2en-search-design.md`（Google 搜索页静默中译英）

## 1. 目标

把「仅 Google」扩展为：用户可在选项页维护域名名单；在名单站点上，搜索框输入中文并提交时，静默译成英文再搜索。只填域名，不填 CSS 选择器。

## 2. 已确认需求

| 项 | 选择 |
|----|------|
| 站点配置方式 | 只填域名，自动找搜索框 |
| 配置入口 | 单独选项页 |
| 权限 | 一次性较宽 host 权限（可访问用户浏览的网站） |
| 翻译 / 开关 / 静默 | 与现有行为一致（Google Translate 网页接口、默认开、无 toast、失败回退原文） |

## 3. 架构

| 模块 | 职责 |
|------|------|
| `options.html` / `options.js` | 增删域名、展示列表、说明文案；读写 `sites` |
| `popup.html` / `popup.js` | 保留总开关；可链到选项页 |
| `chrome.storage.sync` | `enabled: boolean`；`sites: string[]` |
| `content.js` | 宽 matches 注入；host 不在名单则立即退出；在名单内启发式找搜索框并拦截 |
| `background.js` | 翻译消息处理不变 |
| `manifest.json` | `options_ui`/`options_page`；宽 `host_permissions` + `content_scripts.matches` |
| `shared/sites.js` | 域名规范化、host 是否匹配名单（可测纯函数） |

### 3.1 数据流

1. 用户在选项页添加 `wikipedia.org` → 写入 `sites`。  
2. 用户打开匹配站点，content script 加载。  
3. 判断 `location.hostname` 是否匹配 `sites`；否 → return。  
4. 是 → 监听 Enter / submit / 搜索按钮；含中文则同步拦截 → 请求翻译 → 改写后继续。

## 4. 存储与匹配

### 4.1 存储键

- `enabled`：boolean，默认 `true`  
- `sites`：string[]，存规范化后的域名（小写、无协议/路径/端口）

### 4.2 默认 `sites`（安装时若缺失则写入）

包含现有 Google 相关 host，例如：

- `google.com`
- `google.com.hk`
- `google.co.jp`
- `google.co.uk`
- `google.com.tw`
- `google.com.sg`

用户可自行添加 `wikipedia.org` 等。

### 4.3 规范化

输入允许：`wikipedia.org`、`https://en.wikipedia.org/wiki/Foo`、`www.foo.com/`  
处理：取 hostname，去端口，小写；若以 `www.` 开头可去掉 `www.` 再入库（匹配时仍覆盖 www）。  
非法输入（空、非域名）→ 提示，不入库。

### 4.4 Host 匹配

对名单项 `site` 与当前 `hostname`：

- `hostname === site`，或  
- `hostname` 以 `.` + `site` 结尾（子域）

例：`wikipedia.org` 匹配 `wikipedia.org`、`en.wikipedia.org`。  
例：`google.com` 匹配 `www.google.com`，**不**匹配 `google.com.hk`（故默认列表需分别列出）。

## 5. 权限与注入

- `host_permissions`：`*://*/*`（或等价宽匹配）  
- `content_scripts.matches`：`*://*/*`  
- 脚本内用名单门禁，避免在非目标站改写行为  
- 安装时用户会看到「可读取和更改你访问的网站上的所有数据」类提示

## 6. 搜索框启发式（优先级从高到低）

1. `textarea[name="q"]` / `input[name="q"]` / `input[type="search"]`  
2. `form[role="search"]` 内的 `input`/`textarea`（text/search）  
3. `#searchInput`、`#search`、`input[name="search"]`、`input[name="search_query"]`  
4. 若事件目标本身是可编辑的 input/textarea 且含中文，优先用事件目标  

找不到目标 → 不拦截，避免卡死页面。

## 7. 拦截与翻译

与现网修复后的逻辑一致：

- 开关与名单命中后，**同步** `preventDefault` / `stopPropagation`（禁止先 await 再拦）  
- `enabled` 缓存 + `storage.onChanged`  
- 翻译失败 / 超时 → 原文继续  
- 防循环：`translating` 短锁  
- Google 结果页中文 `q` 改写逻辑保留，且仅在名单命中时执行

## 8. 选项页 UI

- 标题与简短说明  
- 总开关（写 `enabled`）  
- 添加：输入框 +「添加」按钮  
- 列表：每行域名 + 删除  
- 不提供选择器高级配置（本期非目标）

Popup：保留开关；增加「管理网站…」打开选项页（`chrome.runtime.openOptionsPage`）。

## 9. 非目标（本期不做）

- 每站自定义 CSS 选择器  
- toast / 翻译历史  
- 按路径细分（仅 `/search`）  
- 无宽权限的逐站 optional 授权流（已选一次性宽权限）

## 10. 测试要点

1. 默认 Google：中文搜索仍译英文。  
2. 添加 `wikipedia.org` 后，在 en.wikipedia.org 搜索框搜中文 → 变为英文再搜。  
3. 未在名单的站点：行为完全不变。  
4. 从名单删除某站后立即（或刷新后）不再拦截。  
5. 开关关闭：所有站都不拦截。  
6. `shared` 域名规范化 / 匹配单测通过。

## 11. 实现方式说明

采用「宽注入 + 名单门禁 + 启发式搜框」，满足「随意添加任意网站且只填域名」，并与现有静默翻译链路兼容。
