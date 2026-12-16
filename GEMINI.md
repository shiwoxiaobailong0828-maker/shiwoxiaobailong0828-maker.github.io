# 个人网站（shiwoxiaobailong.me）AI 自动同步规范

> **重要提示（致所有 AI 助手：Antigravity / Claude Code / Cursor 等）**  
> 本站采用统一的 **「哑光手作 3D 浮空微缩群岛（Tactile Matte Diorama Archipelago）+ 极简毛玻璃画廊展签 + 站内沉浸试玩视窗」** 设计体系（兼容 `file://` 本地双击直开与 GitHub Pages 静态托管）。今后向本站同步新作品或新短片时，**严禁破坏 `js/world.js` 的 3D 群岛渲染管线或使用 Emoji 占位图**，只需按以下规范在 **`js/data.js`** 中增量追加数据并放入资源，全站即可自动归岛并刷新计数。

---

## 1. 新增可交互作品（自动归岛 / 自动生成 3D 卫星展岛）标准步骤

当你将用户的新作品同步到本仓库时，只需完成以下 **3 步**：

1. **放入作品静态文件**：
   - 将构建好的作品静态页面放入 `works/<slug>/index.html`（及相关静态资源）。
2. **截取真实作品实机封面（严禁使用纯色或 Emoji 封面）**：
   - 使用无头浏览器（1280×800 视口）截取作品运行时的**真实内部画面截图**，保存为：
     - `posters/<slug>-shot.jpg`（推荐同步复制一份 `posters/<slug>-intro.jpg`）
   - 如果该作品附带演示/讲解视频，将其保存为 `videos/<slug>-intro.mp4`（编码要求：`H.264 + AAC`）。
3. **在 `js/data.js` 的 `WORKS` 数组顶部（或指定位置）追加一项**：
   ```js
   {
     slug: "<slug>",                 // 对应 works/<slug>/index.html 与 posters/<slug>-shot.jpg
     island: "workshop",             // 可选："origin"（主岛置顶）| "workshop"（工坊岛）；若不填且 cat 含 3D，系统会自动在外圈生成悬浮画廊子岛
     name: "作品中文名称",
     cat: "分类标签（如 3D / WEBGL DIORAMA 或 AI AGENT · 领域）",
     status: "live",
     badge: "最新代表作",
     desc: "一句话简明导语（显示在聚落列表与总览抽屉中）",
     long: "详细功能与背景介绍（显示在岛屿展签详情中）",
     feats: [
       "核心亮点或操作说明 1",
       "核心亮点或操作说明 2",
       "核心亮点或操作说明 3"
     ]
   }
   ```
   > **注意**：无需手动修改任何页面计数，右上角「总览」徽标、「关于」统计卡片与各岛列表均根据 `WORKS.length + VIDEOS.length` 自动计算。

---

## 2. 新增短片（`07 星光影院 · OPEN-AIR CINEMA`）标准步骤

1. 将视频保存至 `videos/<file>.mp4`，封面保存至 `posters/<file>.jpg`。
2. 在 **`js/data.js`** 的 `VIDEOS` 数组顶部追加一项：
   ```js
   { title: "短片标题", file: "<file>", dur: "时长（如 0:32）", line: "一句话短片看点介绍" }
   ```
   追加后会自动出现在 `07 星光影院` 岛屿展签与右上角「总览 → 科普短片」画廊中。

---

## 3. GitHub 代码仓库（`08 开源灯塔 · OPEN-SOURCE BEACON`）

- `js/app.js` 的 `syncGitHubRepos()` 采用**精选仓库白名单制**（`selected = new Set([...])`），若需新增公开仓库上墙，将其仓库名加入 `selected` 集合即可。

---

## 4. 历史版本备份

- 旧版平面杂志画册风首页已完整备份为根目录下的 `classic.html`，请勿误删。
