# 给部署 AI 的提示词：Display OS 阶段一隔离预发布验证

> 本提示词只授权建立/更新**与生产数据和终端完全隔离的预发布环境**，用于验证 ClassNote Display OS 阶段一代码。阶段一尚未达到发布门槛，禁止把 Display OS 切换到生产终端、禁止替换生产 Classic OS、禁止生产迁移或重启。若没有独立预发布主机、项目、数据库/卷和测试终端，应停止并报告，不得把“暂时没指定环境”解释成可以使用生产环境。

## 输入与版本核验

1. 仓库：`https://github.com/sunyu1590-create/Classbord.git`
2. 分支：`feat/display-os`
3. 版本：使用随本提示词一并提供的完整 Git commit SHA；必须 `git fetch origin` 后检查 `git cat-file -e <SHA>^{commit}`、`git show --stat --oneline <SHA>` 和工作区无意外本地修改。不能仅依分支名拉取“最新”代码替代指定 SHA。
4. 阅读 `CVM_DEPLOYMENT.md`、`docs/display-os-phase1-acceptance.md` 和本提示词。当前版本号仍为 `2.5.0`；Display OS 改动处于 Unreleased，不是稳定版。

## 强制安全边界

- 只操作经负责人确认的独立 staging 环境和测试终端。先列出 CloudBase/CVM 项目标识、主机、Compose 项目、卷名、数据库位置、反向代理及当前容器镜像摘要；与生产实例逐项区分。任一项不能明确辨认时停止。
- 不猜测主机路径、域名、端口、账号、密钥或证书。不得在输出、命令记录或报告中暴露 `.env`、管理员凭据、Cookie、Token 或数据库数据。
- 不使用现有生产数据直接启动 staging。需要兼容数据时，在获批的隔离副本上恢复脱敏/测试快照，并将备份和对象存储副本放在活动卷之外；先验证 SQLite `PRAGMA integrity_check`、外键和附件清单。不要运行会覆盖已有记录的 snapshot importer。
- 严禁 `docker compose down -v`、数据库重建/清空、回收站永久删除、运行线上破坏性测试、修改 DNS/证书或向所有教室终端广播命令。
- **不要执行生产部署，不要对任何生产终端写入 `desired_system=display-os`。** 不运行合并、force push 或更新 `main`。

## 预发布操作

1. 在 staging 使用经确认的版本 SHA 创建应用镜像/工件；保留当前 staging 镜像，记录镜像摘要和 Git SHA。
2. 按 `CVM_DEPLOYMENT.md` 判断实际是 CVM SQLite 还是 CloudBase，不要假设两者同时使用。检查运行时版本、`.env` 变量名、反向代理、持久化目录、权限、媒体对象目录、服务端口和 TLS/WSS 状态；只报告变量名称/是否存在，不显示值。
3. CVM SQLite 使用应用内的增量 `0028_display_os_runtime.sql`；启动前先完成并验证独立 staging 数据快照。服务启动时会按 `scripts/cvm-server.mjs` 迁移清单执行迁移。检查 `classnote_runtime_migrations` 中 `0028_display_os_runtime.sql` 只记录一次，检查两张新表存在并运行 `integrity_check`。不得从 `scripts/import-cvm-snapshot.mjs` 覆盖一个已经有业务数据的 staging 实例。
4. CloudBase 只有在确认当前 `cloudbaserc.json` 的 env ID 确实是隔离 staging 后，才可评估 `npm run cloudbase:migrate-display-os-runtime`。脚本会直接执行 SQL；若 env ID 指向生产、含糊或无法确认，**不得运行**。不要直接执行 `npm run cloudbase:deploy`，因为该命令会运行多个迁移及部署。
5. 执行 `npm ci`、`npm run check`、`npm test`，然后按照该环境现有 Compose/发布流程仅更新 staging app，不更换/删除持久数据卷。保留前一版 staging 镜像用于回滚。
6. 按当前部署文档检查健康状态（CVM 示例为本机 `/healthz`，实际端口和代理路径需以经确认的 staging 配置为准），查看应用/Caddy 日志、静态入口及 250 个嵌入静态资源。不得在日志中留下敏感令牌。
7. 仅在 staging 将一台**非教学用测试终端**绑定到测试班级。验证：Classic 初始仍运行；系统切换 API 显示待处理而非成功；收到同一 `system_revision` 的 Display OS 心跳后才显示已运行；切回 Classic 后再确认实际回执。测试断网/重连、初始化失败回退、配置 class default/terminal override 隔离、白板安全退出及无权限请求拒绝。检查另一台未选中的终端完全未收到命令。
8. 运行 Playwright 覆盖本报告矩阵；另在实体测试屏上验证触控和真实分辨率。当前报告不足以批准生产替换；缺任何物理设备、真实截图、断网测试或 Classic 基线证据时，把结果标记为未验证，停止扩大发布范围。

## 回滚

- 只回滚隔离 staging。恢复已记录的上一版 staging 镜像/工件，并确认它引用的 Compose 项目和数据卷仍是 staging 的。
- 保留新增的 `display_os_configs` 和 `display_os_systems` 表；本迁移为加表，不删除表来回滚应用。使 staging 测试终端回到已确认的 Classic OS，再核实心跳实际状态。
- 按相同 staging 数据副本做完整性检查；记录回滚前后镜像 SHA、migration 记录、日志和终端状态。
- 如果 staging 与生产无法确定地区分，或测试终端身份不确定，停止操作并报告，不进行回滚命令尝试。

## 交付报告

报告 staging 环境的非敏感标识、Git SHA、镜像摘要、迁移验证、健康检查、API/浏览器/实体终端截图、Classic ↔ Display OS 实际 ACK、失败回退、错误日志摘要和回滚方案。明确列出未验证项目。即使 staging 全部通过，也只报告“预发布验证完成”；阶段一发布门槛需产品/工程负责人基于 `docs/display-os-phase1-acceptance.md` 单独复审，**不要自行宣称生产可部署或切换生产系统**。
