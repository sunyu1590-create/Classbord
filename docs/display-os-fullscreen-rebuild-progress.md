# Display OS 全屏重构：本地开发与验收记录

## 执行范围

- 本地开发基线：分支 `feat/display-os-admin-adaptation`，提交 `7c237bea1006770274238da73759faade43592da`。提交前已快进合并 GitHub 上的 `4cf7497d73c7296f49d11317d7456b96a05b83c5`（2.6.0 发布记录），没有覆盖远端提交。
- 本轮目标：`CLASSNOTE_DISPLAY_OS_FULLSCREEN_REBUILD.txt` 中的 16 项确认范围。
- 本轮修改 Display OS Shell、默认设置、白板/课程显示路径及显示应用工作区几何；未重写 Classic OS，未执行生产部署，未连接实体 Display OS 终端。
- 产品版本为 `2.6.0`。本次是未发布开发变更，没有递增正式版本号。
- 本地 Chromium 扫描所用构建标识：`dev-20261205020104`。该标识只代表本地开发构建。

## 代码变更

- `public/assets/display-os/shell.css`：把 Display OS 根容器与工作区的 100vh/dvh 尺寸设为唯一来源，移除系统栏、Dock 和实时活动对工作区 inset 的动态扣减；普通视图使用固定的轻量内容边距，系统控件显隐不改变视图几何。`workspace-layout.css` 仅保留应用专属布局。知识、综合信息画布、白板与时钟获得全屏例外；课程周表在窄屏通过表格容器横向滚动，不挤压节次与星期列。
- `public/assets/display-os/app.js`：移除桌面欢迎区重复的 ClassNote/当前班级标题；增加顶栏收起/触屏唤回、Dock 触屏唤回和 F2 顶栏开关；课程默认值变成完整周视图并以真实班级周数据生成表格；白板移除标题占位和圆角外框，增加主页入口、尺寸观察与归一化笔迹重绘，并在退出有内容的白板会话前提供继续、下载 PNG、退出并清空三种选择。
- `worker/index.js`、`public/assets/display-os/settings-snapshot.js`：新建 Display OS 设置与配置快照默认阅读排版统一为 `editorial`，新配置默认启用 Dock 自动隐藏。已有显式终端设置不会被迁移覆盖。
- `public/display-os.html`：增加系统栏与 Dock 唤回控件。
- `test/worker.test.mjs`、`test/display-os-settings-snapshot.test.mjs`：覆盖上述服务端和快照默认值。
- `CHANGELOG.md`：记录未发布变更。

## 16 项差异矩阵

状态含义：**本地已验证**仅指本地 Chromium/测试环境；**部分**代表有代码或已有能力，但本轮未完成全功能链路验收；**未完成/未验证**不应作为已适配发布。

| # | 范围 | 本轮结果 | 依据与限制 |
|---|---|---|---|
| 01 | 移除装饰性应用标题 | 部分 | 首页重复品牌/班级欢迎标题已删除；当前注册表中的知识、信息、课程、时钟、白板、媒体、计时、公告页面没有通用 `.dos-app-heading`。设置、场景和诊断页保留其编辑/管理标题。未证明所有未来/隐藏入口均无冗余标题。 |
| 02 | 独立全屏工作区 | 本地已验证 | `#display-os-root`、`.dos-workspace`、`#dos-primary-surface` 以动态视口为根；系统栏、Dock、实时活动不再通过修改工作区 inset 预留高度。108 组矩阵中根尺寸全部匹配视口。普通浏览器窗口/Fullscreen API 与实体屏幕分辨率未在真实终端验证。 |
| 03 | 隐藏控件不留布局占位 | 部分 | Dock 隐藏时 `inert`、`aria-hidden` 生效且点击热区被移除；顶栏和 Dock 的显隐不更改工作区、主显示面或应用视图矩形，唤回按钮短暂显示后隐藏；触摸屏从上下边缘可以唤回。实时活动只叠在视图上，不再调整 `#dos-workspace` 的 top/bottom。其他分屏及浏览器键盘状态未全量测量。 |
| 04 | 知识三种排版 | 部分 | 现有实现仍保留 `editorial/full/dual` 三种布局；本轮把新配置默认值改为 `editorial`。本地班级没有知识记录，无法实际验证三种正文排版、历史侧栏、公式/附件和翻页。 |
| 05 | 全局/应用字体控制 | 未完成 | 本轮未增加字体、应用覆盖优先级、数值范围或保存回执。既有标题/正文字号偏好仍在代码中，但不等于满足完整字体控制要求。 |
| 06 | 综合信息动态布局 | 部分 | 综合信息画布 DOM 在 9 个视口下占满根工作区；现有 `information-widgets.js` 仍负责组件布局。本地预览为少量默认组件，没有覆盖复杂真实班级数据、拖动/缩放/保存/应用回执闭环。 |
| 07 | 时钟/日期裁切 | 部分 | 390×844 本地默认时钟截图的时间和日期完整；未用极端字号、长日期、不同字体、实体 4K/超宽屏或不同浏览器测试全部样式。 |
| 08 | 课程默认周视图 | 本地已验证 | `renderCourses()` 默认 `week`，取服务端周课表并显示周一至周日及课程时间；9 个 CSS 宽度均选中“完整周”，无数据时显示空状态。只有空数据环境，未用周末、临时调课、晚自习和超过八节课程验证。 |
| 09 | 白板全屏 | 本地已验证 | 9 个视口下白板 DOMRect 与完整视口一致；白板容器无圆角外框，画布尺寸使用 CSS 矩形、DPR backing store 与归一化笔迹重绘。实体触摸/触控笔、多 DPR、分屏及远程同步未验证。 |
| 10 | 白板主页返回 | 本地已验证 | 本地点击白板主页入口，存在笔迹时先展示离开确认；继续绘制保留内容，确认后返回桌面并清除本次会话。真实终端占用/会话释放回执未验证。 |
| 11 | Dock 默认自动隐藏 | 本地已验证 | 默认设置变更并有 Worker 测试；课程页运行时 Dock 自动隐藏、唤回入口可点击，主工作区尺寸不变。用户原有的显式 Dock 配置不覆盖。 |
| 12 | 低频功能收纳进设置 | 部分 | 本轮同时从桌面应用网格和多任务候选中排除 `scenes/diagnostics`；它们仍可从设置页打开，Dock 原先也已排除。旧终端自定义排序的迁移兼容未专项验证。 |
| 13 | 精简顶栏 | 部分 | 本轮新增应用页默认收起、收起/显示按钮、触屏唤回和 F2 快捷键；本地点击验证工作区几何不变。三种顶栏外观、不同长名称、实体遥控输入和所有焦点状态未全量验收。 |
| 14 | 全端响应式 | 部分 | 本地可见 Chromium 覆盖 320、360、375、390、430、768、1024、1440、1920 CSS px 的 12 个已注册应用；108 组无 document/body 水平溢出，应用视图没有检测到宽度溢出。仅 390px 截图覆盖深浅主题；没有实体手机地址栏、软键盘、旋转、平板系统 UI 测试。 |
| 15 | 管理端配置/控制适配 | 本轮未新增，生产闭环未验证 | 延续基线中已存在的 Display OS 管理端配置与控制实现；本轮没有连接真实 Display OS 终端，也未执行 UI→接口→命令→终端→回执七段闭环。不得据此声称新版终端完整适配。 |
| 16 | 所有应用全量回归 | 部分 | 本地覆盖注册表中的 12 个应用，9 个视口，共 108 组；检查根矩形、溢出、页面启动标志和控制台异常，并保存手机竖屏浅色/深色截图。全部业务数据、异常/离线态、真实媒体、Classic OS、真实终端命令未覆盖。 |

## 实际验证

- 最终代码检查：`npm run check` 通过；`npm test` 通过，62/62；`git diff --check` 通过。正式检查构建标识为 `dev-20261205020717`，全套测试构建标识为 `dev-20261205020721`；截图/交互证据使用构建 `dev-20261205020104`。测试只证明当前本地环境，不代替生产部署验收。
- 可见状态 Chromium 通过 Chrome DevTools Protocol 运行 `/display-os.html`，不是静态稿。12 个已注册应用 × 9 种 CSS 宽度 = 108 组采样；记录见 [`viewport-audit.json`](../artifacts/display-os-fullscreen-rebuild/viewport-audit.json)。构建标识 `dev-20261205020104`；108 组均无横向溢出，根矩形全部匹配视口，无路由错误或页面 JavaScript 异常；白板与综合信息画布各在 9/9 尺寸覆盖视口。实时活动显示前后，工作区矩形保持不变。
- 每个应用在 390×844 CSS px 生成浅色和深色截图，共 24 张；主题切换等待过渡完成后截取。这些截图使用本地开发服务和空的 `默认班级`，不包含真实课堂内容。示例：[`whiteboard-390-light.png`](../artifacts/display-os-fullscreen-rebuild/whiteboard-390-light.png)、[`courses-390-light.png`](../artifacts/display-os-fullscreen-rebuild/courses-390-light.png)、[`information-390-light.png`](../artifacts/display-os-fullscreen-rebuild/information-390-light.png)、[`clock-390-light.png`](../artifacts/display-os-fullscreen-rebuild/clock-390-light.png)、[`diagnostics-390-dark.png`](../artifacts/display-os-fullscreen-rebuild/diagnostics-390-dark.png)。
- 白板在本地 Chromium 中完成 15 项鼠标 PointerEvent/Canvas 像素断言：整屏、返回入口、Dock 隐藏且不遮挡、工具面板/绘制/收起、笔迹像素、撤销/重做、新建页/恢复原页、单击切换橡皮、擦除像素及退出确认。笔迹像素由 0 增至 1028，擦除后回到 0。证据见 [`whiteboard-interaction-audit.json`](../artifacts/display-os-fullscreen-rebuild/whiteboard-interaction-audit.json)。这不是触屏笔、网络传输或真实终端的端到端验收。
- 本地交互验证 Dock 自动隐藏/触摸唤回、顶栏收起/触摸唤回以及显隐不改变工作区根尺寸，共 10 项；隐藏 Dock 后点击热区被移除。证据见 [`shell-interaction-audit.json`](../artifacts/display-os-fullscreen-rebuild/shell-interaction-audit.json)。
- 本轮没有创建数据库字段或迁移。修改的是服务器端新配置默认值；升级现存显式配置不需要自动迁移。

## 未完成与不可验证项

- 未连接 `111.231.136.38` 或任何生产环境；未读取线上运行日志、当前生产容器镜像和用户数据；未部署。
- 没有可用实体 Display OS 终端，因而未验证新旧系统切换、应用启动/退出、白板本地占用、终端命令、应用回执、管理端真实配置应用和 Classic OS 回归。
- Chromium 为本地空数据预览；没有真实知识点、课表、媒体资源、公告和布局模板数据。截图显示空状态不代表生产数据结果。
- 没有完成 5 小时实质性持续开发门槛，也没有执行建议的 8 小时长期运行测试；没有采集实体终端帧率、内存、CPU、网络和服务器 RSS。不得把本轮结果解释为长稳或资源性能验收。
- 触摸屏、触控笔压力、移动浏览器地址栏变化、软键盘、DPR 2/4K、真实全屏切换、不同 OS 无障碍字号、分屏及全量视觉回归尚未完成。
- 全 16 项完成仍需后续真实数据、全功能控制矩阵及终端验收；部署提示词见 [`display-os-fullscreen-deploy-prompt.md`](display-os-fullscreen-deploy-prompt.md)。
