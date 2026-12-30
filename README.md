<p align="center">
  <img src="icons/icon128.png" width="96" height="96" alt="中搜译 zh2query" />
</p>

<h1 align="center">中搜译 · zh2query</h1>

<p align="center">
  <strong>用中文搜，得到目标语言的结果</strong><br />
  <em>Type Chinese. Search in the language you need.</em>
</p>

<p align="center">
  <img alt="version" src="https://img.shields.io/badge/version-1.9.9-3b82f6?style=flat-square" />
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
| 🪞 **中文对照 Side Panel** | 浏览器原生侧边面板与网页并排，展示中文对照对话窗口（复制聊天内容与样式，仅译侧边面板副本），原页面不变 |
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

**中文对照 Side Panel（浏览器原生侧边面板，与网页并排）**：点击弹窗中的「打开中文对照侧边面板」，或在网页空白处右键选择「打开中文对照侧边面板」。扩展使用浏览器原生 `sidePanel` API 打开一个与当前网页并排的侧边面板，把当前页聊天主区域连同**原站全部样式（外链样式表、内联 `<style>`、Shadow DOM 样式、`html/body` 主题属性与祖先链）**采集进侧边面板内的**隔离 iframe** 中还原渲染，**仅把侧边面板副本里的文字译成中文**，原网页 DOM、文字、样式与交互完全不变，不会被拉伸或遮挡。侧边面板工具条提供「查看原文 / 显示译文」「刷新」「手动选区」「实时跟随（5 秒）」「设置」。点击「手动选区」后，回到网页上移动鼠标，蓝框罩住的范围就是侧边面板将显示的内容（会自动扩展到整段对话区域），**单击左键**即确认并记住该站点选择，按 `Esc` 取消；当自动识别不准（例如显示了侧边导航栏）时可用它纠正。切换标签页时侧边面板自动跟随当前网页。侧边面板只显示对话内容，**不复制网页底部的输入框**（副本中的输入框无法使用，且避免你在输入时触发面板无意义地刷新）。

> 侧边面板位于浏览器窗口左侧还是右侧由浏览器的侧边栏设置决定（扩展 API 无法强制指定左右）；如需调整，可在浏览器侧边栏菜单中切换位置。

```text
┌───────────────────────────────┬──────────────────────┐
│ 原网页（完整保持原样）        │  Side Panel 侧边面板  │
│  AI モード  チャット正文 ...   │  中 中文对照  工具条   │
│  What the Data Shows ...      │  中文译文对话窗口      │
│                               │  （原站样式 + 译文）   │
└───────────────────────────────┴──────────────────────┘
```

### 效果示例

下图为在 ChatGPT 页面打开侧边面板的实际效果：**左侧是原网页**（日文界面与正文，完全不变），**右侧是中文对照侧边面板**，内容与排版和原网页一致，文字已译成中文。

<img src="docs/images/side-panel-demo.png" alt="中文对照侧边面板效果：左侧为原网页，右侧为中文对照侧边面板" width="1080" />

- **样式保留**：标题、正文、代码块卡片、列表和按钮的位置、字体、配色与原网页一致。
- **只译副本**：标题（如「执行结果」「运行方法」）和正文被译成中文，原网页不受影响。
- **代码保持原样**：代码块里的代码与命令（如 `java HelloWorld`）不会被翻译，避免改坏。
- **不显示输入框**：网页底部的输入框不会被复制到侧边面板。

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
- 中文对照 Side Panel 只在本地读取聊天区 DOM 与样式表，仅把待翻译文本发往所选翻译服务，不上传、不新建标签页  
- 百度凭证仅存本机，扩展不收集、不上传账号数据  
- 仅在你配置的网站（及可选的全局输入模式）拦截搜索 / 提交  

---

## 说明

- 默认生效于名单域名（含子域）；个别搜索框若未识别，欢迎提 [Issue](https://github.com/lcl-yn/zh2query/issues)  
- 推荐最新版 Chrome / Edge（Manifest V3）  

---

## License

[MIT](./LICENSE)

---

## 术语备注

- **Popup**：点击工具栏图标弹出的悬浮小气泡窗口（本扩展的搜索设置弹窗）。
- **Side Panel**：浏览器原生侧边面板（Chrome / Edge `chrome.sidePanel` API；Firefox 旧称 `sidebarAction`），与网页并排展示，位置由浏览器侧边栏设置决定；本扩展的中文对照对话窗口即采用此形态。
- **Drawer / Side Sheet**：通用 UI 侧滑抽屉组件，通常浮于页面之上并带遮罩（scrim），又分推挤布局与浮层滑入两种；与浏览器原生 Side Panel 不同，也不是 Popup。
