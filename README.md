# 中文搜索译英文

在指定网站（默认含 Google）输入中文并搜索时，扩展会静默将查询译成英文再搜索。可在选项页添加任意域名（如 `wikipedia.org`）。

## 安装（Edge / Chrome）

1. 打开 `edge://extensions`（Chrome：`chrome://extensions`）
2. 开启「开发人员模式」
3. 「加载解压缩的扩展程序」，选择本仓库根目录（或 `dist/google-zh2en-search`）
4. 若提示权限变更，请允许「读取和更改所有网站数据」（用于自选站点）

## 使用

1. 点击扩展图标可开关功能  
2. 打开「管理网站名单…」或扩展详情里的「扩展选项」  
3. 添加域名，例如：`wikipedia.org`  
4. 刷新目标网页后，在搜索框输入中文再搜索  

## 打包

```bash
npm test
npm run pack
```

生成：`dist/google-zh2en-search-*.crx` / `*.zip`

## 说明

- 只在名单域名（含子域）上生效  
- 自动识别常见搜索框；个别站点若无效，可反馈  
- 翻译使用 Google Translate 公开接口，失败时回退原文  
