# ClassNote / ClassBoard 双系统设置彻底隔离与全量优化验收报告（v4）

- **基准提交**：`feat/display-os-admin-adaptation` @ `01abf1656f298ada86045e3e1e3cf2be9318f8ca`
- **日期**：2026-12-11
- **禁区保护验证**：`public/assets/system-transition.js` 与 `public/assets/system-transition.css` 未做任何修改（`git diff` 为空）。

---

## 一、三大基础缺陷根因与修复详情

### 1. 切换经典端（Classic OS）与新版大屏（Display OS）时设置共用、无法独立设置
- **根因**：
  - `displaySettingsHubView`、`displaySettingsGroupView`、`displayModuleSettingsView` 将设置视图锁死在当前运行系统 `displayOsActive`，无法在运行 A 系统时预先编辑 B 系统。
  - `displayModuleSettingsView` 在经典模式下仍硬编码读取 `ctx.osConfig.settings` 并提交至 `/api/admin/display-os/config`，导致跨系统串写。
  - `loadDisplayContext()` 在 Classic OS 运行时直接跳过加载 `/api/admin/display-os/config`，导致切去编辑 Display OS 时配置为空。
- **修复**：
  - 在所有设置页（一级设置中心、二级分组页、三级模块设置页）引入独立的双系统作用域切换条（`Classic OS（经典大屏）` / `Display OS（新版大屏）`），通过 URL `?sys=classic|display-os` 与状态记忆隔离编辑作用域，并明确标识当前终端运行中的系统。
  - `loadDisplayContext()` 始终并行加载 Classic OS（`/api/admin/display/settings`）与 Display OS（`/api/admin/display-os/config`）两套独立配置，互不覆盖。
  - 经典端所有分组与模块提交严格走 `#classic-partial-form` -> `PUT /api/admin/display/settings`；新版大屏严格走 `#display-os-partial-form` -> `PUT /api/admin/display-os/config`。

### 2. 设置存在大量功能缺失与保存时误清空字段
- **根因**：
  - 原 `#display-settings-form` 仅暴露 4 个经典端字段，且 `app.js` 提交时无条件覆盖 `auto_page_turn`、`display_transition_effect`、`display_motion_profile`、`display_transition_duration`，导致每次保存外观都会清空其余经典端配置。
  - `DISPLAY_OS_DEFAULT_CONFIG` 缺失独立的 `motion` 动效配置；Display OS 表单中 `overview.show_date/show_weekday`、`knowledge.show_date/carousel_interval_seconds`、`media.slideshow_interval_seconds` 在提交时被硬编码写死；`reading_layout`、`desktop_tile_gap`、`desktop_wallpaper_cycle_seconds` 缺失入口。
- **修复**：
  - **Classic OS 全量补齐**：补齐并按分组暴露「系统外观（主题、风格、标题/正文字号、行高、侧栏宽度、时钟/品牌/侧栏/沉浸顶栏开关）」、「播放与翻页（默认模式、空内容策略、自动翻页与间隔、自动轮播与间隔、循环、发布自动唤醒、时区）」、「交互与工具栏（本地触控、工具栏常驻与隐藏时长、图片填充/缩放/双击/最大倍数、白板平滑/压感优先/手指书写）」、「动效与转场（6 种注册转场效果、5 种性能档位、时长）」、「展示模块（总览 7 项独立卡片开关与布局策略、知识、课程、媒体）」以及「预设、历史与快照（配置历史撤销/重做、展示预设创建/应用/删除）」，全部采用局部合并补丁（zero field wiping），且所有枚举值与数值范围 100% 对齐服务端 `validateDisplaySettings`。
  - **Display OS 全量补齐**：在 `worker/index.js` 中为 `DISPLAY_OS_DEFAULT_CONFIG` 与 `validateDisplayOSConfig` 新增独立 `motion` 配置（`enabled`、`effect`、`profile`、`duration_ms`、`intensity`、`respect_reduced_motion`）；管理端完整暴露 `reading_layout`、`overview.show_date`/`show_weekday`、`knowledge.show_date`/`carousel_interval_seconds`、`media.slideshow_interval_seconds`、`desktop_tile_gap`、`desktop_wallpaper_cycle_seconds` 与独立 `motion` 分组。
  - 在 `public/assets/shared/display-feature-registry.js` 注册全部新增分类与可搜索设置项，搜索时保留当前 `sys` 作用域。

### 3. 经典端与新版大屏 API 返回结构不一致
- **根因**：
  - `/api/admin/display-os/config` 返回 `{ settings, schema_version, revision, updated_at, scope, target_terminal_id }`，而 `/api/admin/display/settings` 返回原始 `state`（使用 `config_revision`，无 `system`、`revision`、`schema_version`、`scope`、`target_terminal_id`、`command`）。
- **修复**：
  - 统一 `GET/PUT /api/admin/display/settings` 与 `GET/PUT /api/admin/display-os/config` 的规范返回信封，均稳定包含：`system`（`'classic' | 'display-os'`）、`settings`、`revision`、`config_revision`、`schema_version: 2`、`scope`（`'default' | 'terminal'`）、`target_terminal_id`、`updated_at`、`command`，同时 100% 向后兼容既有 Classic OS 字段与历史测试。

---

## 二、真实构建与自动化验证结果

1. **构建与语法检查**：`npm run check`（全量 `node --check` + `npm run build`）通过，生成 294 个内嵌静态资源。
2. **新增专项单元测试**：`test/dual-system-isolation-v4.test.mjs` 2/2 通过（验证双系统返回信封一致性、双向写入零串扰、局部保存零字段清空、Classic OS 历史撤销/重做与预设增删改应用）。
3. **全量测试套件**：`NODE_OPTIONS="--experimental-global-webcrypto" node --test test/*.test.mjs` 共 92 项测试中 **91 项通过**（仅 1 项为 Node 18 ICU 环境下 `zh-CN` 12 小时制输出 `下午00:05:09` 的既有环境差异）。
4. **真实 Chromium Playwright 全链路 E2E 验收**：
   - 登录管理端、切换双系统作用域标签、分别保存 Classic OS（外观/播放/交互/总览模块/创建预设）与 Display OS（外观/独立动效/知识模块/总览模块）配置，刷新后通过真实接口核验全部字段独立持久化、无串写、无字段丢失；
   - 深色模式零白底卡片（`.cn-sys-scope-bar` 为 `rgb(28, 28, 30)`）、移动端 `375px` 零横向溢出（`0px`）、`/display-shell` 常驻全屏壳正常加载，全程 **0 个控制台/页面错误**。
