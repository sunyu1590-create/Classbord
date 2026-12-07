# ClassNote / ClassBoard Display OS 全量重构工程验收报告

- **仓库与分支**：`https://github.com/sunyu1590-create/Classbord`（`feat/display-os-admin-adaptation`）
- **基线提交**：`ef0c8ecc73adcf5dcea7ed05b6f1b403fdd2ed57`
- **验收时间**：2026-12-07

---

## 一、审计发现的真实根因与修复映射

1. **全局底部空白截断与页面切换跳动**
   - **根因**：`public/assets/display-os/experience.css` 将 `.dos-workspace` 的 `inset` 绑定到 `--dos-layout-top / --dos-layout-bottom`，而 `layout-coordinator.js` 的 `computeDisplayLayout` 将 `bottom` 计算为 `viewHeight - dock.top + gap + activityHeight`，导致整个工作区在 1920×1080 下被物理压缩至 `height: 904px`（底部永久截断 92px）。
   - **修复**：重构 `layout-coordinator.js` 与 `experience.css`，令 `.dos-workspace` 恒定占满真实视口（`inset: 0`，`100vw × 100dvh`）；将顶栏/Dock/实时活动几何改写为悬浮安全区变量（`--dos-topbar-safe`、`--dos-floating-bottom`、`--dos-scroll-safe-bottom`、`--dos-dock-safe-left`），滚动容器仅在末端追加局部安全滚动距离，全屏画布与媒体查看器保持零补偿。
2. **非 HTTPS 局域网/本地域名下 Display OS 启动崩溃**
   - **根因**：`public/assets/display-os/app.js` 第 33 行直接调用 `crypto.randomUUID()`，在非安全上下文（如 `http://192.168.x.x` 或内网域名）中 `crypto.randomUUID` 为 `undefined`，触发 `PAGEERROR` 导致初始化中断并回滚 Classic OS。
   - **修复**：引入 `safeRandomId()`，优先使用 `crypto.randomUUID()`，缺失时降级为 `crypto.getRandomValues()` 十六进制生成。
3. **总览页面外框冗余、模块错位与时钟行高裁切**
   - **根因**：`renderInformation()` 渲染了带外边框的固定百分比画布 `.dos-information-canvas`，空模块仍占大块固定区域；时钟字号与 `line-height: 1` 在大字号下易产生 ascender/descender 溢出。
   - **修复**：新增 `overview-engine.js` 与 `rebuild-modules.css`，移除外层大边框，实现 12 列自适应信息网格（`adaptive`，默认）、规则信息网格（`structured`）与时钟主导（`clock-focused`）三种布局；时钟行高调整为 `1.14` 并仅更新自身节点。
4. **知识展示长期占用左侧管理栏与分页遮挡**
   - **根因**：`renderKnowledge()` 默认保留双栏历史侧栏及工具栏，且未按视口可用高度进行语义边界分页。
   - **修复**：新增 `knowledge-paginator.js`，移除常驻侧栏与工具栏，实现 `standard`（标准教学）、`board`（知识展板）、`immersive`（沉浸式阅读）三模式与基于块高度的语义分页；历史记录迁移至默认关闭的覆盖式抽屉（支持搜索、`Escape` 退出与焦点恢复）。
5. **课程页面顶部常驻 5 模式选择器与语义重复**
   - **根因**：`renderCourses()` 顶部渲染了 `.dos-course-view-switch` 五模式栏；当尚未开课仅存在 `next` 课程时，主区与右侧「后续安排」重复展示同一节课。
   - **修复**：彻底移除课程页顶部常驻 5 模式选择栏，将模式配置迁移至设置中心与管理端；修正 `before-class` 状态下的后续安排推导逻辑，避免重复展示同一课程。
6. **媒体库单一翻页器与尺寸拉伸**
   - **根因**：旧版 `renderMedia()` 仅支持单元素切换，`workspace-layout.css` 对 `<img>` 强制设置 `width/height` 导致比例失真，且翻页方块与孤立页码分离。
   - **修复**：新增 `media-studio.js` 与 `media-viewer-ui.js`，完整实现**单媒体**（`contain` 默认、指针中心滚轮缩放、双击 1x/2x、双指捏合、边界约束拖拽平移、1:1 原始像素、90° 旋转、滑动翻页）、**网格**（自适应列数与 `content-visibility` 虚拟化）、**蜂窝**（轴向六边形螺旋坐标、视口裁剪虚拟化、中心聚焦缩放、惯性拖拽、共享元素过渡动画）与**胶片**（共享单图查看器 + 可收起缩略图轨道），并重构为统一固态玻璃媒体控制胶囊；同时在 `scripts/build.mjs` 补齐 `hexagon`、`film`、`chevrons-up-down` 图标打包。

---

## 二、关键改动文件清单

| 类型 | 文件路径 | 说明 |
| --- | --- | --- |
| 新增 | `public/assets/display-os/overview-engine.js` | 总览三模式与自适应列宽引擎 |
| 新增 | `public/assets/display-os/knowledge-paginator.js` | 知识三模式规范化与语义边界分页 |
| 新增 | `public/assets/display-os/media-studio.js` | 媒体队列规范化、缩放变换与蜂窝坐标引擎 |
| 新增 | `public/assets/display-os/media-viewer-ui.js` | 媒体四视图交互控制器与统一控制胶囊 |
| 新增 | `public/assets/display-os/rebuild-modules.css` | 全局悬浮恢复按钮、总览、知识、课程与媒体样式 |
| 新增 | `test/display-os-rebuild-modules.test.mjs` | 总览、知识分页与媒体蜂窝引擎单元测试 |
| 修改 | `public/assets/display-os/layout-coordinator.js` | 全视口工作区与悬浮安全区几何计算 |
| 修改 | `public/assets/display-os/experience.css` | 移除工作区底部扣减，建立局部安全边距与层级 |
| 修改 | `public/assets/display-os/app.js` | 接入各重构模块、设置中心重构、快捷键作用域与安全 ID |
| 修改 | `public/display-os.html` | 引入 `rebuild-modules.css` |
| 修改 | `worker/index.js` | 扩展 `DISPLAY_OS_DEFAULT_CONFIG` 与校验（向后兼容 JSON 配置） |
| 修改 | `public/assets/admin-v2/views.js` / `app.js` | 管理端（网页/手机响应式）新增总览、知识、课程、媒体配置项 |
| 修改 | `scripts/build.mjs` | 补齐媒体视图所需 Lucide 图标嵌入 |
| 修改 | `test/display-os-layout-coordinator.test.mjs` | 更新全视口工作区断言 |

---

## 三、数据库与设置兼容性方案

- Display OS 新增配置域（`course_default_view`、`overview`、`knowledge`、`media`）均存储于现有 `display_os_configs.config_json` 字段中，由 `validateDisplayOSConfig()` 按字段增量校验与合并，**无需执行破坏性数据库表结构迁移**。
- 旧客户端仅读取既有键名（`theme`、`topbar_style`、`dock_position`、`reading_layout` 等）时完全兼容；终端本地临时交互状态（缩放倍率、蜂窝画布平移、历史抽屉开关）仅存于终端内存/本地存储，不污染服务端班级共享配置。

---

## 四、测试、构建与真实浏览器验收结果

1. **静态检查与构建**：`npm run check` — **通过**（退出码 `0`，完成 Worker 打包并嵌入 286 个本地资源）。
2. **Node 单元测试**：
   - `NODE_OPTIONS="--experimental-global-webcrypto" node --test test/display-os-layout-coordinator.test.mjs test/display-os-rebuild-modules.test.mjs test/display-os-course-lifecycle.test.mjs test/worker.test.mjs` — **17/17 全部通过**。
   - 注：当前沙箱 Node 版本为 `v18.20.4`，运行 `worker.test.mjs` 需启用 `--experimental-global-webcrypto`（生产环境 Docker 使用 Node 22 原生支持）。
3. **Playwright + Headless Chromium (`156.0.8078.73`) 真实浏览器验收**：
   - 覆盖 `1920×1080`（浅色/深色）、`1280×720`、`390×844`（管理端手机视口）、Classic OS 回归与自动过渡链路。
   - **22/22 项自动化断言全部通过，0 个页面运行时报错**：
     - `L01`（全部 7 个 Display OS 路由工作区恒为 `1920×1080`）、`L02`（Dock 连续显隐 20 次工作区高度恒为 `1080`）、`O01/O03`（无外框、时钟不裁切、时钟主导主题）、`K01/K03`（无常驻侧栏、历史抽屉检索与 `Escape` 退出）、`S01`（无顶部 5 模式栏）、`M01/M02/M06`（单图 `contain`、125% 缩放、90° 旋转、4 项蜂窝渲染）、`U02`（`1280×720`）、`A01`（管理端 390×844 正常加载）、`A04`（Classic OS 正常加载）、`P01`（零 `pageerror`）。
   - 截图产物保留于沙箱 `/tmp/pw/after/`（含 `1920-home.png`、`1920-information.png`、`1920-information-clock-focused.png`、`1920-dark-information.png`、`1920-knowledge.png`、`1920-knowledge-drawer.png`、`1920-courses.png`、`1920-media.png`、`1920-media-grid.png`、`1920-media-honeycomb.png`、`1920-media-filmstrip.png`、`1280-dark-information.png`、`390-admin.png`）。

---

## 五、已知限制与实机验收建议

- **未在真实物理硬件及生产 CVM 上验证**：本沙箱未连接真实教室触控大屏、物理手机 WebView 及生产服务器（`111.231.136.38`），因此真实多指触控手感、2560×1440 / 4K 实机渲染帧率与线上 HTTPS/WSS 心跳链路仍需在预发/实机环境补测。
- **部署与回滚建议**：部署前请按 `CVM_DEPLOYMENT.md` 备份 SQLite 数据卷（`/data`），使用 `npm run build` 重新构建 Docker 镜像；若需回滚，可直接切回基线提交 `ef0c8ecc73adcf5dcea7ed05b6f1b403fdd2ed57` 并重启容器，无需回滚数据库表结构。
