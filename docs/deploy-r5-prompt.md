# ClassNote R5 增量部署 AI 提示词

## 先读状态

仓库：`https://github.com/sunyu1590-create/Classbord.git`
开发分支：`feat/r5-display-motion`
本次待部署源码提交：`3c8bb1f5f203a7a2175a126c6ea6d39cefc82a82`
当前包版本：`2.5.0`
当前 R5 状态：**部分交付**。这是可单独核验的兼容增量，不代表 R5 全部完成。

此提交包含前序总览/时钟工作及本次共享时钟动效、展示模式转场配置、终端配对字段修复和公告立即发布流程修复。设置仍存入现有 JSON，不新增数据库表或字段；不需要运行数据库迁移。不得声称真实教室终端、Apple 大屏全部场景或 R5 全部验收完成。

用户已要求生成此提示词供部署 AI 执行。只部署下面锁定的增量提交；必须先完成现场核对、隔离验证和可恢复备份。任何检查不通过、目标主机/数据卷与仓库说明不符、无法取得合法访问权限或无法验证备份时，停止线上替换并汇报具体阻塞项。不得绕过权限限制。

## 开始时核对精确代码

```sh
git fetch origin feat/r5-display-motion
git cat-file -e 3c8bb1f5f203a7a2175a126c6ea6d39cefc82a82^{commit}
git show --no-patch --format=fuller 3c8bb1f5f203a7a2175a126c6ea6d39cefc82a82
git diff --exit-code 3c8bb1f5f203a7a2175a126c6ea6d39cefc82a82 -- package.json public/admin.html public/display.html public/assets/clock-motion.js public/assets/admin-v2/app.js public/assets/admin-v2/views.js public/assets/display.js worker/index.js
```

只构建并核验该 SHA。不要部署分支之后的新提交、未提交工作区内容或任意 `main`。如果主机没有 Git 仓库，在隔离构建目录 checkout 该 SHA，再按现场 Docker build context 部署；不要覆盖 `.env`、命名卷或现有数据目录。

## 此增量已完成的本地验证

- `npm test`：2 项通过；`npm run check`：通过。构建与测试应顺序运行，避免并行构建争用 `dist/`。
- Playwright 本地浏览器：六种时钟数字转场，设置保存与读回；绑定浏览器终端后修改时钟秒数，大屏渲染 `HH:mm:ss`；六种模式转场及经典/Apple 外观状态切换；公告立即展示、撤下和草稿创建。
- 管理端桌面时钟编辑页面在 320、360、375、390、430、768、1024、1440、1920px 及 844×390 横屏，深浅主题无水平溢出。
- 浏览器端配对对象是在同一台 Chromium 的本地显示页面，不是真实教室硬件。未验证生产 SSH、证书、真实终端 ACK、整套 R5 功能或生产性能。参考 [`r5-work-status.md`](./r5-work-status.md) 和 `artifacts/r5/`。

上述测试是本地验收证据，不可替代 staging 或生产现场验证。

## 当前仓库记载的部署结构（需在主机上复核）

仓库的 `CVM_DEPLOYMENT.md`、`docker-compose.cvm.yml`、`Dockerfile.cvm` 描述的是腾讯云 CVM：Docker Compose 中 `app` 服务基于 Node 22 镜像，应用监听容器内部 3000；Caddy 负责 80/443 TLS；SQLite 和私有对象文件放在命名卷 `classnote-data` 的 `/data`。Compose 文件另有 `migrate` profile，但其快照导入器是首次导入用途，不能用于已运行系统的常规更新。仓库仍保留 CloudBase 迁移工具，不代表当前 CVM 运行时使用 CloudBase。

这只是仓库配置说明，尚未从生产主机读取实际 Compose 项目、容器、卷、域名/证书、运行镜像、目录和版本。登录后先只读核实这些项目，并核实运行容器实际使用的卷。截图中曾出现 `/opt/classnote` 和 `classnote-app-1`，不能仅据此假定当前主机与 Compose 文件完全一致。

运行时环境变量名称包括：`SESSION_SECRET`、`ADMIN_PASSWORD_HASH`、`CLASSNOTE_SITE_HOST`、`BACKUP_RETENTION`，以及可选 `CLASSNOTE_PUBLIC_BASE_URL`。只确认变量已配置及来源；禁止回显 `.env` 内容或把秘密写入日志、命令输出、工单或 Git。当前仓库文档要求 `.env` 位于项目目录外部可控位置并限制权限。

## 部署前/部署时顺序

1. **核实授权与现场**：核实用户明确授权、目标主机、Compose 项目名、工作目录、当前源码/镜像 SHA、活跃容器、反向代理和 TLS。若主机状态、域名/证书、项目/卷归属或目标 SHA 不清楚，停止并汇报。
2. **保存恢复点**：记录当前服务镜像 ID/标签和容器状态；通过受支持的应用备份流程备份数据库并验证 SQLite integrity；独立备份 `/data/objects` 媒体文件及当前 `.env`/Caddy 配置（秘密不打印）。备份位置应在持久数据卷之外并检查空间。无法验证备份或恢复镜像时，不更新生产。
3. **在隔离环境验证**：按目标 SHA 检出源码，确认 `package-lock.json`，执行 `npm ci`、`npm run check`、`npm test`（顺序运行）。使用 staging 副本和脱敏数据验证管理端、display 与旧设置兼容；不要把测试记录写进真实班级。
4. **明确数据库策略**：该提交没有 schema migration，只扩展既有 display settings JSON 的校验、默认值和字段；记录“无迁移”，不执行任何迁移命令或导入器。禁止运行 `docker compose ... --profile migration run --rm migrate` 更新已有数据库，禁止清空数据库或重建 `/data`。
5. **部署精确 SHA**：只部署 `3c8bb1f5f203a7a2175a126c6ea6d39cefc82a82`。按现场现有 Compose 项目和仓库 `CVM_DEPLOYMENT.md` 做受控构建/替换；例如仓库记录的入口为 `docker compose -f docker-compose.cvm.yml up -d --build`，仅在确认目录、项目名、目标源码、备份和服务依赖后使用。不要重启无关服务；不要运行 `docker compose down -v`。
6. **检查代理**：只有当代码实际新增/改变实时协议或媒体访问时才调整 Caddy 代理。确认现有 WebSocket 升级头/超时、请求体大小、缓存、鉴权和受保护媒体路径；不要开放全域 CORS、关闭 TLS 校验或公开终端截图/媒体资源。
7. **部署后验证**：检查 `docker compose -f docker-compose.cvm.yml ps`、`curl --fail http://127.0.0.1/healthz` 及脱敏后的应用日志。验证管理端登录、旧设置读取、新增设置读写、钟表预览和公告表单；使用明确授权的测试终端/测试班级验证配对、真实终端回执和目标范围。不要向未经授权的真实教室屏投放公告或发送控制命令。健康检查成功不等于 R5 全部业务验收完成。
8. **分批推广和回滚**：先在测试终端灰度，再逐组推广；监测应用错误率、SQLite 错误、终端 ACK/离线数、CPU、内存、磁盘及预览带宽。超过已在变更单中约定的阈值即停止扩散。回滚前确认旧应用与现行数据库兼容，然后用部署前记录的镜像 ID/受控 Compose 回滚文件恢复旧应用，并恢复旧静态资源缓存版本；只有确有必要且验证过时才从备份恢复数据库。不要删除备份或命名卷。

由于生产主机和 Compose 项目尚未由本轮读取，最终操作时必须根据现场记录生成具体回滚命令。缺少当前镜像 ID、卷映射、备份校验或旧版本兼容证据时，**不执行生产替换**。

## 最终部署反馈

```text
目标源码 commit/tag：3c8bb1f5f203a7a2175a126c6ea6d39cefc82a82（增量，非完整 R5）
实际部署主机/Compose 项目（脱敏）：
旧镜像 ID / 新镜像 ID：
备份位置与校验结果（不含秘密）：
数据库迁移与回滚验证：
/healthz、管理端、API、媒体、终端 ACK 验收：
实际终端及班级范围：
失败项/未验证项：
是否触发回滚及当前服务版本：
```
