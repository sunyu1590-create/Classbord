# ClassNote R5 部署 AI 提示词（当前为停止门禁）

## 先读状态

仓库：`https://github.com/sunyu1590-create/Classbord.git`
开发分支：`feat/r5-display-motion`
本轮源码提交：`22c23cbb4d3ab3d25e2cad1512ac614a317c15ef`
当前包版本：`2.5.0`
当前 R5 状态：**部分交付，不是生产发布候选**。

**对当前源码提交执行部署时必须停止。** 它只包含总览、预览边界和桌面时钟编辑器的一部分改动；R5 的终端协议、真实采集、Apple 大屏、公告、动效、终端验收及五小时工作要求尚未完成。此文件不是生产部署授权。不要因为文件名中有“部署”就把当前分支部署到线上。

后续只有在完整 R5 变更已经提交为新的明确源码提交、[`r5-work-status.md`](./r5-work-status.md) 更新为真实验收结果，并由用户明确要求部署后，才可继续下面的核验流程。不要自行合并 `main`，不要把当前部分提交包装成完整版本。

## 开始时核对精确代码

```sh
git fetch origin feat/r5-display-motion
git cat-file -e 22c23cbb4d3ab3d25e2cad1512ac614a317c15ef^{commit}
git show --no-patch --format=fuller 22c23cbb4d3ab3d25e2cad1512ac614a317c15ef
```

以上 SHA 是本轮部分源码提交，仅供识别；**不得将该提交作为完成版发布**。完整 R5 完成后，应把新的完整源码 SHA、版本/tag、变更说明和测试证据写入本文件，再指定实际待部署 SHA。不得盲目部署最新 `main` 或 `git pull` 到生产目录。

## 当前仓库记载的部署结构（需在主机上复核）

仓库的 `CVM_DEPLOYMENT.md`、`docker-compose.cvm.yml`、`Dockerfile.cvm` 描述的是腾讯云 CVM：Docker Compose 中 `app` 服务基于 Node 22 镜像，应用监听容器内部 3000；Caddy 负责 80/443 TLS；SQLite 和私有对象文件放在命名卷 `classnote-data` 的 `/data`。Compose 文件另有 `migrate` profile，但其快照导入器是首次导入用途，不能用于已运行系统的常规更新。仓库仍保留 CloudBase 迁移工具，不代表当前 CVM 运行时使用 CloudBase。

这只是仓库配置说明，尚未从生产主机读取实际 Compose 项目、容器、卷、域名/证书、运行镜像、目录和版本。登录后先只读核实这些项目，并核实运行容器实际使用的卷。截图中曾出现 `/opt/classnote` 和 `classnote-app-1`，不能仅据此假定当前主机与 Compose 文件完全一致。

运行时环境变量名称包括：`SESSION_SECRET`、`ADMIN_PASSWORD_HASH`、`CLASSNOTE_SITE_HOST`、`BACKUP_RETENTION`，以及可选 `CLASSNOTE_PUBLIC_BASE_URL`。只确认变量已配置及来源；禁止回显 `.env` 内容或把秘密写入日志、命令输出、工单或 Git。当前仓库文档要求 `.env` 位于项目目录外部可控位置并限制权限。

## 若完整 R5 已另行完成且获得部署授权，执行以下顺序

1. **核实授权与现场**：核实用户明确授权、目标主机、Compose 项目名、工作目录、当前源码/镜像 SHA、活跃容器、反向代理和 TLS。若主机状态、域名/证书、项目/卷归属或目标 SHA 不清楚，停止并汇报。
2. **保存恢复点**：记录当前服务镜像 ID/标签和容器状态；通过受支持的应用备份流程备份数据库并验证 SQLite integrity；独立备份 `/data/objects` 媒体文件及当前 `.env`/Caddy 配置（秘密不打印）。备份位置应在持久数据卷之外并检查空间。无法验证备份或恢复镜像时，不更新生产。
3. **在隔离环境验证**：按目标 SHA 检出源码，确认 `package-lock.json`，执行 `npm ci`、`npm run check`、`npm test`。使用 staging 的副本和脱敏数据验证适用迁移、旧终端兼容、API、管理端和 display；不要把大批测试数据写进真实班级。
4. **明确数据库策略**：目标 SHA 若没有数据库迁移，记录“无迁移”，不运行导入器。若有迁移，先在 staging 备份副本演练；核对迁移是否 additive、可重复和可回滚，评估应用停机及旧终端兼容。已运行 CVM 按仓库说明让应用执行适用 SQL 迁移；**禁止**运行 `docker compose ... --profile migration run --rm migrate` 来更新已有数据库，禁止清空数据库或重建 `/data`。
5. **部署精确 SHA**：只部署已经核准的完整源码 SHA。按现场现有 Compose 项目和仓库 `CVM_DEPLOYMENT.md` 做受控构建/替换；例如仓库当前记录的更新入口为 `docker compose -f docker-compose.cvm.yml up -d --build`，仅在确认目录、项目名、目标提交、备份和服务依赖后使用。不要重启无关服务；不要运行 `docker compose down -v`。
6. **检查代理**：只有当代码实际新增/改变实时协议或媒体访问时才调整 Caddy 代理。确认现有 WebSocket 升级头/超时、请求体大小、缓存、鉴权和受保护媒体路径；不要开放全域 CORS、关闭 TLS 校验或公开终端截图/媒体资源。
7. **部署后验证**：检查 `docker compose -f docker-compose.cvm.yml ps`、`curl --fail http://127.0.0.1/healthz` 及 `docker compose -f docker-compose.cvm.yml logs --tail=100 app caddy`。然后用测试班级/授权终端验收管理端登录、数据库/媒体读写、终端在线状态与真实 ACK、白板占用、目标范围、预览来源和过期状态、经典/Apple 风格、公告调度、时钟八样式、动效和历史业务。不要在未经授权的真实教室屏展示紧急公告或发送控制命令。只有健康检查成功不能代表业务验收完成。
8. **分批推广和回滚**：先在测试终端灰度，再逐组推广；监测应用错误率、SQLite 错误、终端 ACK/离线数、CPU、内存、磁盘及预览带宽。超过已在变更单中约定的阈值即停止扩散。回滚前确认旧应用与现行数据库兼容，然后用部署前记录的镜像 ID/受控 Compose 回滚文件恢复旧应用，并恢复旧静态资源缓存版本；只有确有必要且验证过时才从备份恢复数据库。不要删除备份或命名卷。

由于生产主机和 Compose 项目尚未由本轮读取，最终操作时必须根据现场记录生成具体回滚命令。缺少当前镜像 ID、卷映射、备份校验或旧版本兼容证据时，**不执行生产替换**。

## 最终部署反馈

```text
目标源码 commit/tag：
实际部署主机/Compose 项目（脱敏）：
旧镜像 ID / 新镜像 ID：
备份位置与校验结果（不含秘密）：
数据库迁移与回滚验证：
/healthz、管理端、API、媒体、终端 ACK 验收：
实际终端及班级范围：
失败项/未验证项：
是否触发回滚及当前服务版本：
```
