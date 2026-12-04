# ClassNote R6 实施与验收记录

## 基线与交付范围

- 仓库：`sunyu1590-create/Classbord`
- 开发基线：`origin/main`，`2575f0006bc88ec418efd122eb7458abc8e8949b`（2026-12-04）
- 工作分支：`refactor/r6-motion-uikit`
- 仓库版本：`2.5.0`。R6 记录仍在 `CHANGELOG.md` 的 `Unreleased`，本轮没有虚构或递增正式版本号。
- 本地预览使用工程提供的 Worker/SQLite 开发运行环境；没有连接生产库、修改线上数据或部署生产服务器。
- R6 没有新增数据库表或迁移。白板、课程、知识库、终端和班级业务 API 的数据语义保持原有接口。

## 实际实现

### 大屏转场和动效实验室

- 新增六种已注册的大屏转场：`spatial-reflow`、`glass-focus`、`layered-reveal`、`light-curtain`、`spatial-travel`、`module-recompose`。传统平滑叠化作为基础效果和降级路径保留。
- 为历史配置保留旧 ID 映射；Worker 接受旧值与新 ID。动效配置仍经现有班级/终端配置及命令回执路径保存。
- Motion Lab 使用正式 `/display.html?preview=1` 渲染器，预览不发送终端命令；明确区分本地配置预览和真实终端回执。
- 面板显示浏览器 `ViewTransition` 的真实完成、取消、失败及减少动态效果状态。快速切换会取消过期动画。
- 支持自适应、影院、均衡、性能优先和关闭配置；性能优先会缩短实际转场时长，不伪造帧率达标。

### 控件、时钟和白板

- 管理端 v2 增加共享选择、日期、颜色和数值控件，以及组件实验室；颜色支持饱和度/亮度平面、色相、预设、HEX/RGB、取消和应用。
- 时钟工作室切换标签后重新增强动态呈现的控件；时钟预览读取当前表单值。
- 管理端白板增加站内自定义颜色入口，选择器取消不改值，应用后更新本地配置。
- 独立大屏端对明确标记的注释工具/颜色字段启用站内控件，避免与已有 `classnote-interactions.js` 重复增强；其他现有控件保持原实现。
- **按需求保留现有时间选择器**：没有更换其实现。浏览器回归检查课程编辑中 08:00–08:45 的已有时间值，取消选择不改值，也没有提交课程接口。

### 版本与关于页面

- 构建注入真实版本、构建时间、Git SHA 和短构建编号；若 Docker 构建上下文没有 `.git`，`CLASSNOTE_BUILD_COMMIT` 参数可显式传入完整 SHA。
- 关于页面使用构建元数据；开源组件清单从安装的直接依赖元数据生成。未知发布日期保持空值。
- 新增结构化版本历史，目前只记录仓库 CHANGELOG 可证明的版本，不把 commit 时间当发布日期。
- R6 尚未改成正式发布记录；部署后显示的 package 版本仍为 `2.5.0`。

## 主要文件

- 动效引擎和真实预览：`public/assets/display-motion.js`、`public/assets/display-motion.css`、`public/assets/admin-v2/views.js`
- 管理端交互、时钟工作室、控件套件和实验室：`public/assets/admin-v2/app.js`、`components.js`、`control-kit.js`、`control-kit.css`、`motion-lab.css`、`public/admin.html`
- 大屏控件和转场接入：`public/assets/display-controls.js`、`public/assets/display.js`、`public/assets/display.css`、`public/display.html`
- Worker 配置校验、构建元数据及 CVM 构建参数：`worker/index.js`、`scripts/build.mjs`、`Dockerfile.cvm`、`docker-compose.cvm.yml`
- 回归测试和日志：`test/display-motion.test.mjs`、`test/worker.test.mjs`、`CHANGELOG.md`

## 验证结果

### 自动化检查

- `npm run check`：通过。执行 JavaScript 语法检查并重建 Worker/静态资源。
- `npm test`：4 项通过，0 项失败。Worker 测试中会打印一条用于覆盖审计写入失败路径的 `forced audit failure` 日志；该负向用例本身通过。
- `git diff --check`：通过。
- `docker compose config --quiet`：在临时移除仅用于 Compose 校验的 `.env` 服务引用后，YAML/Compose 结构校验通过。真实生产 `.env` 不在工作区，也未读取。
- 显式传入测试 SHA 后，构建元数据返回该 SHA 和对应 12 位构建编号。

### 真实浏览器检查

- 本地真实工程的 Playwright/Chromium 检查覆盖 34 条管理端路由，视口宽度 390px；未观察到页面 JavaScript 异常或横向溢出。
- 动效页在 320、360、390、412、768、1024、1440、1920 CSS px，并结合浅色/深色的 18 个组合检查，无横向溢出。
- 六种效果分别正向和反向运行，共 12 次真实预览转场完成；留存截图见 `docs/r6/screenshots/`。
- 性能优先配置的实际有效时长及状态提示已在浏览器里检查；减少动态效果状态也已检查。
- 颜色控件验证了色彩平面操作、取消保留原值、HEX/RGB 应用真实更新，以及大屏明确标记控件仅生成一套触发按钮。
- 页面级路由检查包含本地测试环境的认证页面；未对生产账户进行认证。

## 限制与未验证事项

- **没有生产部署**：没有生产 SSH、生产环境变量或线上主机权限。CVM、反向代理证书、生产容器版本和线上回执均未验证。
- **未连接实体教室大屏或真实终端**：不能验证跨设备网络延时、实际显示器色彩、远端执行回执、多终端部分失败及真实大屏上的字体/帧率表现。
- **性能测量限于 headless Chromium**：转场采样显示平均帧间隔约 34–60ms、P95 约 50–133ms，且有较多大于 33ms 的间隔；此结果不支持宣称达到 60 FPS。没有获得真实设备的 CPU、GPU、内存指标。
- **没有生成视频**：当前执行环境缺少可用的 ffmpeg 视频录制工具；提供实际页面截图作为证据。
- **控件迁移尚非一个跨新旧界面的单一组件实现**：管理端 v2 使用新控件套件；遗留页面继续使用既有增强器；显示端只为明确选择的标记字段启用专属增强。不能把它描述为全路由均已迁移到同一套组件。
- 日期范围选择器的全业务路由覆盖、所有真实 API 失败状态、终端断网重连和生产数据库恢复演练未在本轮完整验证。

## 截图索引

- 动效与真实预览：`screenshots/motion-lab-mobile.png`、`motion-lab-desktop-final.png`
- 控件实验室：`screenshots/component-studio-mobile.png`、`component-studio-desktop.png`
- 选择器：`screenshots/component-color-picker-mobile.png`
- 关于页面：`screenshots/about-mobile.png`、`about-desktop.png`
- 展示控制与课程时间回归：`screenshots/display-control-mobile.png`、`display-control-desktop.png`、`course-time-dialog-mobile.png`
