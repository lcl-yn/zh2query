<p align="center">
  <img src="icons/icon128.png" width="96" height="96" alt="中搜译 zh2query" />
</p>

<h1 align="center">中搜译 · zh2query</h1>

<p align="center">
  <strong>用中文搜，得到目标语言的结果</strong><br />
  <em>Type Chinese. Search in the language you need.</em>
</p>

<p align="center">
  <img alt="version" src="https://img.shields.io/badge/version-1.5.3-3b82f6?style=flat-square" />
  <img alt="manifest" src="https://img.shields.io/badge/Manifest-V3-22c55e?style=flat-square" />
  <img alt="chrome" src="https://img.shields.io/badge/Chrome-supported-4285F4?style=flat-square&logo=googlechrome&logoColor=white" />
  <img alt="edge" src="https://img.shields.io/badge/Edge-supported-0078D4?style=flat-square&logo=microsoftedge&logoColor=white" />
  <img alt="license" src="https://img.shields.io/badge/license-MIT-lightgrey?style=flat-square" />
</p>

在指定网站输入中文搜索时，扩展会**静默**译成目标语言再提交——无弹窗、不打断；失败则回退原文。

> On allowlisted sites, Chinese queries are silently translated before search. Failures fall back to the original text.

```text
中文查询  →  静默翻译  →  目标语言搜索
Chinese   →  translate  →  search in target language
```

---

## 功能

| | |
|---|---|
| 🔇 **静默翻译** | 无提示、不打断；失败回退原文 |
| 🌐 **多站点** | 自选域名（含子域）；默认已含常见 Google 站点 |
| 🗣️ **多目标语言** | 英 / 日 / 韩 / 法 / 德 / 西（每站可独立设置） |
| 🔌 **多翻译引擎** | Google、微软、必应（免密钥）+ 百度（需密钥） |
| ⌨️ **Alt + Enter** | 按住 Alt 回车，跳过翻译、原文搜索 |
| 📝 **全局输入框** | 非名单页也可对当前聚焦输入框译后提交 |
| ⚙️ **每站开关** | 站点级启用 / 禁用，互不影响 |

---

## 安装

开发者模式加载（Chrome / Edge）：

1. 打开 `chrome://extensions` 或 `edge://extensions`
2. 开启 **开发人员模式**
3. **加载已解压的扩展程序** → 选择本仓库根目录，或打包产物 `dist/zh2query`
4. 如提示权限，允许读取与更改网站数据（用于自选站点）

> Load unpacked → select repo root or `dist/zh2query`.

---

## 使用

1. 点击扩展图标，确认「中文搜索自动翻译」已开启  
2. 打开选项页：添加域名，并为每个站点选择目标语言（默认中译英）  
3. 刷新目标页面，在搜索框输入中文后正常搜索即可  
4. 需要原文搜索时：按住 <kbd>Alt</kbd> + <kbd>Enter</kbd>

可选：在弹窗中开启「全局输入框翻译」，非名单页面也可对当前输入框译后提交。

---

## 翻译引擎

| 引擎 | 密钥 | 说明 |
|---|---|---|
| Google 免费接口 | 不需要 | 默认 |
| 微软免费接口 | 不需要 | Edge 翻译接口 |
| 必应免费接口 | 不需要 | 网页翻译接口 |
| 百度翻译开放平台 | APP ID + 密钥 | [申请入口](https://fanyi-api.baidu.com/) · 仅存本机 |

- 免费接口失败时会自动尝试其他免费引擎  
- 选用百度时，失败可回退到免费引擎  
- 密钥只保存在本机 `chrome.storage`，不会上传  

---

## 开发

```bash
npm test          # 运行测试
npm run pack      # 打包 CRX / ZIP
npm run icons     # 重新生成图标
```

打包产物：

| 路径 | 用途 |
|---|---|
| `dist/zh2query-<version>.zip` | 分发用压缩包 |
| `dist/zh2query-<version>.crx` | 本机装有 Edge 时生成 |
| `dist/zh2query/` | 解压目录，可直接「加载已解压」 |

---

## 隐私

- 翻译请求发往你选择的服务商（Google / 微软 / 必应 / 百度）  
- 百度凭证仅存本机，扩展不收集、不上传账号数据  
- 仅在你配置的网站（及可选的全局输入模式）拦截搜索 / 提交  

---

## 说明

- 默认生效于名单域名（含子域）；个别搜索框若未识别，欢迎提 [Issue](https://github.com/lcl-yn/zh2query/issues)  
- 推荐最新版 Chrome / Edge（Manifest V3）  

---

## License

[MIT](./LICENSE)
