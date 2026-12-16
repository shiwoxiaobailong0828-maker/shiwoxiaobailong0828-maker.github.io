# 是我小白龙 · 浮空微缩作品群岛 (shiwoxiaobailong.me)

本站采用纯程序化 Three.js 构建的 **哑光手作 3D 浮空微缩群岛（Tactile Matte Diorama Archipelago）** 交互画廊架构：
- **8 座主题微缩浮岛**：`01 云端序厅`、`02 樱花树下`、`03 玻璃微景观`、`04 雨夜便利店`、`05 临汛沙盘`、`06 小智工坊`、`07 星光影院`、`08 开源灯塔`
- **晨光 / 星夜双光影系统**：无雾遮挡三段渐变天穹、三点电影级光照、ACES 色调映射与选择性泛光（Soft Bloom）
- **站内无缝沉浸体验**：支持 360° 自由环视、航点阻尼推镜、站内沉浸视窗直接试玩/观影（自动挂起底层 3D WebGL 渲染零抢显卡）以及一页式「全部造物总览」抽屉
- **零构建直开架构**：同时兼容本地 `file://` 双击打开与 GitHub Pages 托管（旧版杂志画册风保留于 [`classic.html`](./classic.html)）

## AI 助手自动同步新作品 / 新短片指南

详见仓库根目录下的 [`GEMINI.md`](./GEMINI.md) 与 [`CLAUDE.md`](./CLAUDE.md)——只需将静态资源放入 `works/`、`posters/`、`videos/`，并在 [`js/data.js`](./js/data.js) 的 `WORKS` 或 `VIDEOS` 数组中追加一条配置即可全自动归岛并更新计数。
