# 个人网站（shiwoxiaobailong.me）AI 自动同步规范

请严格遵循同目录下的 `GEMINI.md` 规范：
1. 本站主入口 `index.html` 采用 **哑光手作 3D 浮空微缩群岛（`js/world.js` + `js/data.js` + `js/app.js` + `css/style.css`）** 架构，支持 `file://` 本地直开与 GitHub Pages 静态部署（旧版杂志风备份于 `classic.html`）。
2. **新增作品**：静态页放入 `works/<slug>/index.html`，实机运行截图保存为 `posters/<slug>-shot.jpg`（可选视频 `videos/<slug>-intro.mp4`），并在 **`js/data.js`** 的 `WORKS` 数组中追加一项即可自动归岛并更新全站计数。
3. **新增短片**：视频放入 `videos/<file>.mp4`，海报放入 `posters/<file>.jpg`，并在 **`js/data.js`** 的 `VIDEOS` 数组中追加一项即可自动同步至 `07 星光影院` 与全局总览抽屉。
4. 严禁破坏 `js/world.js` 的 3D 场景光影、后处理管线与点击包围球逻辑。
