# Input 图标重设计 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 用墨绿→翠绿渐变圆角底 + 白色粗体全小写 `input` 字标，替换扩展三档 PNG 图标，并保留 SVG 母版。

**Architecture:** 以 `icons/icon.svg` 为唯一视觉源；用 Node 脚本（`icons/render-icons.js`，依赖 `sharp`）从 SVG 栅格化出 `icon16/48/128.png`。`manifest.json` 路径不变。

**Tech Stack:** SVG、Node.js、`sharp`（仅作开发依赖，不打进扩展包）

## Global Constraints

- 文字：全小写 `input`，白色粗体无衬线，居中
- 背景：对角渐变 `#0B3D2E` → `#1FAE6E`
- 形状：圆角方形，圆角半径约边长 18–20%
- 无阴影、无描边、无输入框/光标等装饰
- 交付：`icons/icon.svg` + `icons/icon{16,48,128}.png`
- `manifest.json` icons 路径保持 `icons/icon16.png` 等不变
- `pack.js` 已复制整个 `icons/` 目录；勿把 `node_modules` 或无关文件拷进 crx（仅 SVG/PNG 留在 icons）

---

## File Structure

| 文件 | 职责 |
|------|------|
| `icons/icon.svg` | 128×128 矢量母版（渐变 + 文字） |
| `icons/render-icons.js` | 用 sharp 从 SVG 导出 16/48/128 PNG |
| `icons/icon16.png` / `icon48.png` / `icon128.png` | 扩展实际引用的位图 |
| `package.json` | 增加 `sharp` 开发依赖与 `icons` 脚本 |
| `manifest.json` | 不修改 |

---

### Task 1: SVG 母版

**Files:**
- Create: `icons/icon.svg`
- Test: 用文件存在 + 内容关键字检查（无单独单元测试框架需求）

**Interfaces:**
- Consumes: 无
- Produces: `icons/icon.svg`（viewBox `0 0 128 128`，可被 sharp 栅格化）

- [ ] **Step 1: 写入 SVG 母版**

创建 `icons/icon.svg`：

```svg
<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0B3D2E"/>
      <stop offset="100%" stop-color="#1FAE6E"/>
    </linearGradient>
  </defs>
  <rect width="128" height="128" rx="24" ry="24" fill="url(#bg)"/>
  <text
    x="64"
    y="64"
    text-anchor="middle"
    dominant-baseline="central"
    fill="#FFFFFF"
    font-family="Segoe UI, Arial, Helvetica, sans-serif"
    font-size="36"
    font-weight="700"
    letter-spacing="-0.5"
  >input</text>
</svg>
```

说明：`rx="24"` ≈ 128×18.75%，符合 18–20% 圆角规范。

- [ ] **Step 2: 校验 SVG 内容**

Run（PowerShell）:

```powershell
Select-String -Path icons/icon.svg -Pattern "input","#0B3D2E","#1FAE6E","rx=`"24`""
```

Expected: 均能匹配到（至少各出现一次）

- [ ] **Step 3: Commit**

```bash
git add icons/icon.svg
git commit -m "feat(icons): add input wordmark SVG master"
```

---

### Task 2: 渲染脚本与 PNG 导出

**Files:**
- Create: `icons/render-icons.js`
- Modify: `package.json`
- Modify: `icons/icon16.png`, `icons/icon48.png`, `icons/icon128.png`（覆盖占位图）

**Interfaces:**
- Consumes: `icons/icon.svg`
- Produces: 三档 PNG；`npm run icons` 可重复导出

- [ ] **Step 1: 安装 sharp 并添加脚本**

在 `package.json` 的 `scripts` 中增加：

```json
"icons": "node icons/render-icons.js"
```

并安装开发依赖：

```bash
npm install --save-dev sharp
```

Expected: `package.json` / `package-lock.json` 出现 `sharp`；`node_modules/sharp` 存在

- [ ] **Step 2: 写入渲染脚本**

创建 `icons/render-icons.js`：

```js
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const dir = __dirname;
const svg = fs.readFileSync(path.join(dir, 'icon.svg'));

async function render(size, file) {
  await sharp(svg, { density: 384 })
    .resize(size, size)
    .png()
    .toFile(path.join(dir, file));
  console.log('wrote', file, size);
}

(async () => {
  await render(16, 'icon16.png');
  await render(48, 'icon48.png');
  await render(128, 'icon128.png');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

- [ ] **Step 3: 运行导出**

Run: `npm run icons`

Expected: 控制台打印三行 `wrote iconXX.png …`；退出码 0

- [ ] **Step 4: 校验 PNG 尺寸**

Run:

```powershell
node -e "const s=require('sharp'); Promise.all([16,48,128].map(async n=>{const m=await s('icons/icon'+n+'.png').metadata(); if(m.width!==n||m.height!==n) throw new Error(n+': '+m.width+'x'+m.height); console.log('ok',n);}))"
```

Expected: 打印 `ok 16` / `ok 48` / `ok 128`

- [ ] **Step 5: 人工目视（本机打开 PNG）**

打开 `icons/icon128.png`：应见绿渐变圆角底 + 白色 `input`；`icon16.png` 整体仍可辨认为 input 字标。

- [ ] **Step 6: 确认 pack 不会误打包 node_modules**

`pack.js` 只 `fs.cpSync` `icons/`；确认 `icons/` 下无 `node_modules`。`sharp` 装在仓库根 `node_modules`，不在 `icons/`。

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json icons/render-icons.js icons/icon16.png icons/icon48.png icons/icon128.png
git commit -m "feat(icons): render input wordmark PNGs from SVG"
```

（若 `.gitignore` 忽略 `package-lock.json` 则按仓库惯例处理；`node_modules` 不提交。）

---

## Spec Coverage (self-review)

| Spec 要求 | Task |
|-----------|------|
| 绿渐变圆角底 + 白字 `input` | Task 1 |
| `icon.svg` 母版 | Task 1 |
| 三档 PNG 替换 | Task 2 |
| manifest 路径不变 | 全局约束 / 不改 manifest |
| 16px 可读 / 可再导出 | Task 2 脚本 + 目视 |
| 无多余装饰 | Task 1 SVG 仅 rect+text |
