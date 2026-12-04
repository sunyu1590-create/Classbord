# ClassNote Display OS 阶段一实现与验收

审计时间：2026-12-04 UTC

产品版本：`2.5.0`（本轮记入 Unreleased；未发布、未递增版本号）

代码基线：`2575f00`，来自 `origin/main` / `origin/feat/r5-display-motion`
工作分支：`feat/display-os`

## 结论

**阶段一验收未通过。不要将 Display OS 标记为稳定版，不要替换生产 Classic OS，也不要开始阶段二或阶段三。**

本轮完成了独立入口、基础桌面/应用 Shell、Display OS 配置表、期望/实际系统状态接口、心跳确认、启动失败回退以及基础 Chromium 验证。它证明了隔离和切换确认的雏形可以工作，但距离任务要求的“可替代 Classic OS 的完整教学运行环境”仍有多项阻断缺口。物理终端和部署环境未接入，迁移未应用。

## 信息来源标记

- **源码确认**：直接读取当前工作树内的实现、SQL、构建脚本和测试。
- **测试确认**：本次实际执行的构建、Node 测试、Worker API 测试或真实 Chromium 操作。
- **历史本地验证**：本轮稍早在同一分支/实现基础上执行并记录于会话的浏览器测试；未连接教室硬件。
- **未验证**：没有可用的部署、服务日志或真实设备证据，不能据源码推定通过。
- **风险判断**：根据已检查的实现边界推断的风险，不代表实测故障。

## 当前工程与运行边界

- 项目版本为 `2.5.0`，Node.js Worker/Fetch API 服务，前端为静态 HTML、CSS 和 JavaScript；CVM 部署说明采用 Docker Compose、SQLite/WAL、持久化 `/data` 卷、Caddy 终止 HTTPS。见 `package.json`、`CVM_DEPLOYMENT.md`、`scripts/cvm-server.mjs`。
- 本次测试运行 `npm run dev`，由 `scripts/dev.mjs` 建立一次性 SQLite 和对象存储内存适配器。没有访问实际服务器、生产数据库或真实教室终端。
- 截图来自本地空测试班级和真实 Chromium 渲染，不包含生产数据。Classic 截图是当前经典渲染入口的本地空数据预览，不是变更前生产基线对比。
- `/display.html` 与 `/display-os.html` 是不同页面入口。Display OS 页面加载独立的 `shell.css`、`app.js`、`boot-guard.js`；它使用共享的班级业务 API 和终端身份协议，但没有导入 Classic 页面 CSS 或主 `display.js`。构建集成与入口断言见 `scripts/build.mjs`、`test/worker.test.mjs`。

## 结构与系统边界

```mermaid
flowchart LR
  Admin[管理端 v2] -->|会话 / 当前班级 / 明确目标终端| AdminAPI[Worker 管理 API]
  AdminAPI --> Config[(display_os_configs)]
  AdminAPI --> System[(display_os_systems)]
  Classic[/display.html\nClassic UI + display.js/] --> Shared[共享教学数据 API]
  DisplayOS[/display-os.html\n独立 Shell + App Runtime/] --> Shared
  Classic -->|heartbeat: classic, revision| System
  DisplayOS -->|heartbeat: display-os, revision| System
  System -->|desired/active/status| AdminAPI
  Shared --> ClassDB[(按班级隔离的 SQLite / CloudBase)]
```

当前实现的隔离是**入口、页面样式与运行状态隔离**。共用的还有构建 Worker、认证会话、教学数据接口、班级/终端身份、媒体 API 和心跳网关。没有建立完整的依赖图静态规则或独立服务进程；“没有直接引用 Classic UI”由入口检查和源码检视支持，但尚无专门的依赖边界自动化检查。

## 本轮实现档案

| 区域 | 实际实现 | 主要证据 |
|---|---|---|
| Display OS 页面入口 | 新增独立 HTML 壳，使用自己的 CSS、JS、启动保护脚本；预览支持只读班级/终端上下文。 | `public/display-os.html`、`public/assets/display-os/` |
| 基础 Shell | 顶部品牌/班级/时钟/设置/全屏，桌面应用网格，Dock、工作区、Toast 状态层、Overlay Root、Classic 恢复入口。 | `public/display-os.html`、`shell.css`、`app.js` |
| 当前应用页 | 知识展示、综合信息、课程表、时钟、白板、媒体、计时、公告、只读设置页。数据通过现有 `/api/display/state`、`/api/knowledge` 获取。 | `public/assets/display-os/app.js` |
| Shell 配置 | 浅/深色、顶部样式、Dock 位置/自动隐藏、启动应用、知识字号、时钟/班级显示；管理端写入，Display OS 读取。 | `/api/admin/display-os/config`，`worker/index.js`；`public/assets/admin-v2/views.js` |
| 配置作用域 | 当前班级默认设置 `scope_key=default`；指定已绑定终端可写独立覆盖。通过 `base_revision` 拒绝过期更新。 | SQLite `display_os_configs`；`test/worker.test.mjs` |
| 系统切换 | 管理端只接受 Classic/Display OS，要求明确选中终端和管理员会话；记录 `desired_system` 与递增 `system_revision`。终端心跳按相同 revision 报告实际系统后，服务端才更新 `active_system`。 | `/api/admin/display-os/system`、`/api/display/heartbeat`，`worker/index.js` |
| 延迟/离线切换 | 离线终端返回 `offline-pending`；过期 revision 的迟到心跳不会确认新切换。 | Worker API 测试 |
| 启动失败回退 | Display OS bundle/初始化失败时显示恢复链接，尝试上报失败并返回 `/display.html?recover=classic`；Classic 上报实际回退状态。 | `boot-guard.js`、`display.js`、Worker API 测试与故障注入 |
| 本地迁移 | CVM 显式 schema 清单加入 `0028_display_os_runtime.sql`，以事务记录迁移；CloudBase 添加独立 RLS 表迁移与脚本。 | `scripts/cvm-server.mjs`、`scripts/local-db-schema.mjs`、`scripts/import-cvm-snapshot.mjs`、`drizzle/0028_display_os_runtime.sql` |
| 管理端入口 | “展示控制”页增加系统切换卡片、状态说明和 Display OS 配置表单。请求由 `api.js` 为 `display-os` 路径附加当前目标终端 ID。 | `public/assets/admin-v2/api.js`、`app.js`、`views.js` |
| 心跳去重 | 心跳 Worker 指纹纳入 `system_id`、`system_revision`、`system_error`，避免仅切换系统时等到周期性心跳才确认。 | `public/assets/display-heartbeat-worker.js` |

### 当前 API 与消息字段

| 方法/路径 | 用途与状态 |
|---|---|
| `GET /api/admin/display-os/config` | 管理会话读取当前班级默认或明确目标终端覆盖设置。 |
| `PUT /api/admin/display-os/config` | 校验 schema、字段范围和 `base_revision` 后增量保存；终端覆盖不会改写班级默认值。 |
| `GET /api/admin/display-os/system` | 返回目标终端 `active_system`、`desired_system`、revision、在线时间与 pending/active 状态。无选择目标时返回 `unselected`。 |
| `PUT /api/admin/display-os/system` | 需要明确目标终端；拒绝白板忙碌状态、无效系统及过期 revision；离线时仅保存待切换状态。 |
| `GET /api/display/state` | Display OS / Classic 共享教学数据；Display OS 在预览模式使用管理会话验证班级。 |
| `POST /api/display/heartbeat` | 终端凭证验证；携带 `system_id`、`system_revision`、`display_os_config_revision` 等真实状态以确认接管或回退。 |
| `POST /api/display/pairing-code`、`POST /api/display/pairing-status` | 新运行入口沿用既有配对流程。 |

数据库新增两个表：

- `display_os_configs(class_id, scope_key, schema_version, revision, config_json, updated_at)`：班级默认及终端覆盖配置。`config_json` 由服务端白名单校验，未重写 Classic 配置。
- `display_os_systems(class_id, terminal_id, active_system, desired_system, system_revision, applied_config_revision, last_error, updated_at)`：目标与实际系统状态。

SQLite 新表使用 `(class_id, scope_key)` 与 `(class_id, terminal_id)` 主键，CloudBase 版本启用并强制 RLS。**CloudBase migration 未执行，RLS 运行行为尚未在目标云数据库验证。**

## 验收测试记录

### 通过的检查

- `npm run check`：通过。包括构建、Worker/前端/迁移脚本语法检查；构建嵌入 250 个本地静态资源。
- `npm test`：3 个 Node 测试通过、0 失败。测试输出包含预期的注入审计失败日志，用于验证事务失败路径，不是未处理测试失败。
- Worker API 测试检查：配置默认值、管理员认证、字段校验、过期 revision 拒绝、班级默认值与终端覆盖分离、离线待处理、旧 revision 心跳忽略、实际心跳确认、切回 Classic、Display OS 初始化失败回退、未认证配置请求拒绝、Display OS HTML 不加载 Classic CSS/JS。
- Playwright / Chromium：10 个 Display OS 路由 × 10 个视口（320、360、375、390、430、768、1024、1440、1920 CSS px；另含 1280）合计 100 个布局检查；另测试 1280×720、1920×1080、2560×1440 的 10 个应用路由，共 30 个检查。未发现横向溢出、损坏本地图标或白板工具条布局失败。
- 白板浏览器操作：在真实 Canvas 上用鼠标 Pointer Events 绘制，验证像素内容变化、撤销、重做和确认清空；全部通过。白板仅为本地 Canvas 测试，未验证远程同步。
- Dock 自动隐藏：底部 Dock 初始隐藏、指针移到边缘显示、离开后约 1.8 秒重新隐藏；左侧 Dock 同样通过。
- 深色/浅色与横屏：保存配置后实测首页、白板截图；手机横屏白板完成布局检查。
- 历史本地切换验证：30 次 Classic ↔ Display OS 双向切换均等待页面入口变化及终端心跳确认；模拟 Display OS 启动 bundle 失败后，在启动保护超时路径回到 Classic，服务端目标状态也回滚。该测试为本地浏览器/Worker，不是物理显示终端。

详细布局数据：[`browser-acceptance.json`](../artifacts/display-os-phase1/browser-acceptance.json)。截图见 [`artifacts/display-os-phase1/`](../artifacts/display-os-phase1/README.md)。

### 未通过或未验证（阻断稳定发布）

| 验收项 | 状态 | 原因/证据 |
|---|---|---|
| Classic OS 变更前真实终端功能与视觉基线 | 未验证 | 仅有当前本地空数据 Classic 预览截图；没有变更前设备截图/数据和真实设备操作对比。 |
| 物理教室终端安装、触摸/遥控和真实切换 | 未验证 | 当前环境没有已配对的实体终端；浏览器模拟不能代替硬件。 |
| 桌面小组件拖动/缩放/锁定/复制、壁纸选取/上传/裁切 | 尚未实现 | 当前首页是固定应用网格；没有组件编辑器、壁纸资源管理器或复用媒体资源的上传体验。 |
| 应用中心搜索、分类、最近使用与 Dock 固定/排序 | 尚未实现 | 当前 `launcher` 返回桌面，非完整应用中心；Dock 为静态注册项，无最近使用/固定管理。 |
| App Runtime 激活/暂停/恢复/关闭/资源释放 | 部分实现 | 只有单页应用切换与白板离开清理，没有一般化生命周期、可恢复状态、后台暂停或错误隔离管理器。 |
| 3 套知识阅读布局及 Markdown/公式/媒体完整渲染 | 部分实现 | 有知识条目列表和正文的基础呈现；设置 schema 的 `reading_layout` 未形成完整可切换的三个阅读器，所有内容类型未验收。 |
| 完整综合信息 Widget 引擎 | 尚未实现 | 当前只用现有 state 渲染基础摘要，不具备 Widget 注册、动态空间分配和编辑。 |
| 系统切换预加载、离屏初始化、过渡栈、事务 ID、取消/并发策略、超时、epoch 拒旧消息 | 部分实现/未实现 | 有期望/实际系统与 `system_revision`，但没有资源预加载、离屏验证或唯一切换事务/命令 ID。硬件重连冲突及并发用户操作未测。 |
| 失败恢复与离线教学 | 部分实现 | 初始化失败能回退；没有按班级/设备/系统分区的资源缓存容量、版本、到期、增量重连与离线内容继续使用。断网恢复未做 E2E。 |
| 新/经典设置中心完整配置、安全快照导入导出及批量配置 | 尚未实现 | 管理端只暴露本阶段少量配置，Display OS 设置页只读；无快照导出/校验/原子导入。 |
| 真实终端画面预览与多设备能力分组 | 未验证/不可用 | 管理端明确显示“配置预览”；没有画面采集接口，也未在实体终端验证比例/状态。没有混合能力终端测试。 |
| 触屏、触控笔压力、键盘/遥控、性能降级与减少动态效果 | 未验证 | 使用桌面 Chromium 鼠标和 `reducedMotion` 测试上下文；未在实际触屏、触控笔、低性能设备测量。 |
| 数据库迁移恢复、CloudBase RLS 和线上日志 | 未验证 | 本地 SQLite 新表随临时服务迁移测试；未在真实持久卷备份/恢复，未运行 CloudBase SQL，也没有线上后端日志权限。 |
| 性能、长时间稳定性和内存趋势 | 未验证 | 未获取真实 CPU/RAM/帧时间或教室级长时间运行数据。 |

## 用户数据和回滚说明

- `0028_display_os_runtime.sql` 只增添两张表和索引，不复制/覆盖 Classic 设置，不触碰教学数据。
- CVM 的 `scripts/cvm-server.mjs` 启动时按版本清单事务执行增量迁移；CloudBase 使用单独脚本。**任何部署 AI 必须先确认实际目标环境和备份，再选对应迁移路径。**
- 应用代码回滚到本报告记录的基线 `2575f00` 不应删除 `0028` 新表；保持表存在即可让旧代码忽略新增状态。不要运行任何数据库 reset、导入快照覆盖现有用户数据或 `docker compose down -v`。
- 本轮没有变更生产数据，也未执行生产部署。

## 修改文件清单

- 新增：`public/display-os.html`、`public/assets/display-os/app.js`、`public/assets/display-os/shell.css`、`public/assets/display-os/boot-guard.js`、`drizzle/0028_display_os_runtime.sql`、`cloudbase/migrations/20261204009000_display_os_runtime.sql`、`scripts/apply-display-os-runtime-migration.mjs`、`docs/display-os-phase1-acceptance.md`、`docs/display-os-phase1-deploy-prompt.md`、`artifacts/display-os-phase1/*`。
- 修改：`worker/index.js`、`public/assets/display.js`、`public/assets/display-heartbeat-worker.js`、`public/assets/admin-v2/api.js`、`public/assets/admin-v2/app.js`、`public/assets/admin-v2/views.js`、`scripts/cvm-server.mjs`、`scripts/local-db-schema.mjs`、`scripts/import-cvm-snapshot.mjs`、`package.json`、`test/worker.test.mjs`、`CHANGELOG.md`。

## Git 与部署状态

本报告撰写时，分支 `feat/display-os` 从 `2575f00` 开始，变更尚未提交/推送；最终 GitHub 提交结果以交付消息中的 commit SHA 为准。生产部署未执行。因阶段一门槛未通过，独立部署提示词被限定为**隔离预发布验证**，不允许正式启用 Display OS。
