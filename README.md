# Google 中文搜索译英文

在 Google 搜索页输入中文并搜索时，扩展会静默将查询译成英文再搜索。默认开启，可在扩展弹层关闭。

## 安装（Chrome / Edge）

1. 打开 `chrome://extensions`（Edge：`edge://extensions`）
2. 开启「开发者模式」
3. 「加载已解压的扩展程序」，选择本仓库根目录（含 `manifest.json` 的目录）
4. 打开 [Google](https://www.google.com)，输入中文搜索词试一下

## 使用

- 默认：含中文的查询会先译成英文再搜
- 点击扩展图标可开关「中文搜索自动译英文」
- 翻译失败或超时时，仍用原文搜索

## 开发

```bash
npm test
```

## 说明

- 仅作用于常见 Google 搜索域名
- 翻译使用 Google Translate 公开网页接口，无需 API Key
- 接口若变更可能导致翻译失败（失败时回退原文）
