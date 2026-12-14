<p align="center">
  <img src="icons/icon128.png" width="96" height="96" alt="中搜译 zh2query" />
</p>

<h1 align="center">中搜译 · zh2query</h1>

<p align="center">
  <strong>用中文搜，得到目标语言的结果</strong><br />
  <em>Type Chinese. Search in the language you need.</em>
</p>

<p align="center">
  <img alt="version" src="https://img.shields.io/badge/version-1.5.2-3b82f6?style=flat-square" />
  <img alt="manifest" src="https://img.shields.io/badge/Manifest-V3-22c55e?style=flat-square" />
  <img alt="chrome" src="https://img.shields.io/badge/Chrome-supported-4285F4?style=flat-square&logo=googlechrome&logoColor=white" />
  <img alt="edge" src="https://img.shields.io/badge/Edge-supported-0078D4?style=flat-square&logo=microsoftedge&logoColor=white" />
  <img alt="license" src="https://img.shields.io/badge/license-MIT-lightgrey?style=flat-square" />
</p>

<p align="center">
  浏览器扩展：在指定网站输入中文搜索时，<b>静默</b>译成目标语言再提交。<br />
  A browser extension that <b>silently</b> translates Chinese queries before search on sites you choose.
</p>

---

## ✨ 功能 · Features

| | 中文 | English |
|---|---|---|
| 🔇 | **静默翻译** — 无弹窗、不打断，失败则回退原文 | **Silent translate** — no prompts; falls back to original on failure |
| 🌐 | **多站点** — 自选域名，含子域；默认可搜 Google | **Multi-site** — custom hosts (incl. subdomains); Google ready |
| 🗣️ | **多目标语言** — 英 / 日 / 韩 / 法 / 德 / 西 | **Target langs** — EN / JA / KO / FR / DE / ES |
| 🔌 | **多翻译引擎** — Google、微软、必应（免密钥）+ 百度 | **Providers** — Google / Microsoft / Bing (free) + Baidu |
| ⌨️ | **Alt + Enter** — 按住 Alt 回车可跳过翻译 | **Alt + Enter** — skip translation when needed |
| 📝 | **全局输入框翻译** — 非名单页也可对当前输入框译后提交 | **Global input mode** — translate focused inputs off allowlist |
| ⚙️ | **每站开关与语言** — 站点级启用 / 目标语言独立配置 | **Per-site control** — enable flag & target language each |

---

## 🚀 快速开始 · Quick Start

### 安装 · Install（开发者模式）

1. 打开 `edge://extensions` 或 `chrome://extensions`
2. 开启 **开发人员模式 / Developer mode**
3. **加载解压缩的扩展程序 / Load unpacked** → 选择本仓库根目录（或 `dist/zh2query`）
4. 如提示权限，请允许读取与更改网站数据（用于自选站点）

> Open Extensions → enable Developer mode → Load unpacked → select this repo root (or `dist/zh2query`).

### 使用 · Usage

1. 点击扩展图标，确认「中文搜索自动翻译」已开启  
2. 在选项页添加域名，并为每个站点选择翻译类型（默认中译英）  
3. 刷新目标页面，在搜索框输入中文后搜索即可  
4. 需要原文搜索时：按住 <kbd>Alt</kbd> + <kbd>Enter</kbd>

```text
中文查询  →  静默翻译  →  目标语言搜索
Chinese   →  translate  →  search in target language
```

---

## 🧩 翻译服务 · Providers

| 引擎 Provider | 密钥 Key | 说明 Notes |
|---|---|---|
| Google 免费接口 | 不需要 / None | 默认可用 · Default |
| 微软免费接口 | 不需要 / None | Edge 翻译接口 |
| 必应免费接口 | 不需要 / None | 网页翻译接口 |
| 百度翻译开放平台 | 需要 APP ID + 密钥 | [申请入口](https://fanyi-api.baidu.com/) · 仅存本机 |

- 免费接口失败时会自动尝试其他免费引擎  
- 选用百度时，失败可回退 Google 等接口  
- 密钥只保存在本地，不会上传

---

## 🛠️ 开发 · Development

```bash
# 运行测试 · Run tests
npm test

# 打包 CRX / ZIP · Pack extension
npm run pack

# 重新生成图标 · Regenerate icons
npm run icons
```

打包产物 · Output：

- `dist/zh2query-<version>.zip`
- `dist/zh2query-<version>.crx`（本机装有 Edge 时）
- `dist/zh2query/`（解压目录，可直接「加载已解压」）

---

## 🔒 隐私 · Privacy

- 翻译请求发往你选择的翻译服务商（Google / 微软 / 必应 / 百度）  
- 百度凭证仅存于 `chrome.storage` 本机，扩展不收集、不上传账号数据  
- 仅在你配置的网站（及可选的全局输入模式）拦截搜索 / 提交

---

## 📎 说明 · Notes

- 只对名单域名（含子域）生效；全局输入框模式可覆盖其余页面  
- 会自动识别常见搜索框；个别站点若不生效，欢迎提 Issue  
- 推荐浏览器：最新版 Chrome / Edge（Manifest V3）

---

## 📄 License

MIT
