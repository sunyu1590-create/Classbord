# ClassNote Display OS 全屏重构：生产部署提示词

请从 GitHub 拉取 `Classbord` 仓库分支 `feat/display-os-admin-adaptation`，部署本次交付的精确提交（提交 SHA 由交付者另行提供）。先确认目标 SHA 与交付 SHA 完全一致；不要部署该分支之后未经本轮验证的其他提交，不要强推、改写 Git 历史或直接覆盖 `main`。

本次变更的本地开发基线为 `7c237bea1006770274238da73759faade43592da`；提交前已合并 GitHub 上的 `4cf7497d73c7296f49d11317d7456b96a05b83c5`（2.6.0 发布记录）。本轮新增代码仅为 Display OS 全屏工作区、顶栏/Dock 隐藏状态、课程周视图默认值、白板退出确认/视口重绘和设置默认值。本轮没有新增数据库字段或迁移；产品版本保持 `2.6.0`。本地证据和未完成项见 `docs/display-os-fullscreen-rebuild-progress.md`。本地 Chromium 验证不代表实机验证，本次授权目标是部署，不要声称已经通过实体终端验收。

## 部署步骤

1. 先检查服务器真实运行目录、Compose project name、服务镜像、`classnote-data` 卷挂载、反向代理、健康状态及当前构建 SHA。仓库部署说明是 `CVM_DEPLOYMENT.md` 与 `docker-compose.cvm.yml`；如果线上结构不同，以服务器正在运行的真实配置为准，先报告差异再操作。
2. 在数据卷之外做一次可校验的备份：SQLite 主库及 WAL/SHM 一致性备份、各班级数据库、`/data/objects` 媒体目录、当前 Compose/.env（密钥文件仅本地安全备份，不输出到日志）、当前镜像 ID。记录备份路径、文件大小、SHA-256、数据库 integrity/FK 检查结果。不要把密钥写进 Git、提示输出或聊天日志。
3. 在保留原 Compose project name 和原 `classnote-data` 卷的前提下，拉取精确提交并执行锁定依赖安装、`npm run check`、`npm test` 及 `docker compose -f docker-compose.cvm.yml build app`。本轮没有 DB migration，不要运行 `scripts/import-cvm-snapshot.mjs`、迁移 profile 或任何快照覆盖流程。
4. 重新检查镜像 build SHA，再使用现有 Compose 配置重建/启动 app 服务。保留 Caddy、HTTPS、环境变量、命名卷和公网入口；不要改服务器地址/证书配置来绕过验证。
5. 检查容器健康状态、`curl --fail http://127.0.0.1/healthz`、`/admin` 静态入口、错误日志、数据库完整性和媒体对象目录。确认启动时没有 schema 错误、静态资源 404、CSP/混合内容问题或反向代理问题。不要在日志中输出 `.env`。
6. 核实 `/display-os.html` 和应用静态资源确实来自部署 SHA，浏览器收到的 HTML/JS/CSS 构建 ID 一致。若有 Service Worker/CDN/代理缓存，按项目既有策略刷新版本缓存，不能清空用户全部 localStorage、草稿、账号状态、班级配置或终端偏好。
7. 管理端以只读检查确认已有班级、课程、知识、媒体和终端信息仍在。由于本轮改了新配置默认值，核对已有带显式 `dock_auto_hide` 或 `reading_layout` 的终端配置没有被静默覆盖；只让无配置/缺失字段的设备使用新默认值。
8. 按需在测试终端验证：进入课程应用默认显示完整周视图；打开白板时画布占满工作区，Dock 隐藏且无点击遮挡，页面边缘可绘制；白板有笔迹时返回先询问，选择继续保留内容，选择退出依既有规则清理会话并保留偏好；顶栏/Dock 收起或显示不应改变画布根尺寸。部署操作本身不替代教师进行的实体触摸、触控笔、白板占用和真实终端回执测试。
9. 记录部署 SHA、镜像 ID、健康检查、实际备份路径及哈希、检查时间、发现的错误和仍未验证项目。只报告实测结果。

## 保护与回滚

- 任何时候都不得运行 `docker compose down -v`，不得删除或替换 `classnote-data`，不得重新导入初装快照，不得清空数据库或对象存储。
- 如果构建、健康检查或核心读取失败，立即停止进一步操作并保留日志；按 `CVM_DEPLOYMENT.md` 使用部署前保存的上一镜像 ID 回滚 app 容器，继续挂载原数据卷。由于本次没有数据库迁移，不需改变数据库 schema；如发现数据库或媒体数据异常，先保持服务停止写入并使用已核验的备份恢复计划，不要自行覆盖线上数据。
- 如实际服务器不是该 Compose/CVM 部署，先输出实际结构和差异；不得套用 CloudBase、其他服务或新架构的部署命令。

最终报告必须区分：源代码已拉取、镜像已构建、服务已更新、HTTP 健康、管理端数据读取、实体终端画面/控制回执。没有真实设备或授权时，最后一项标记“未验证”，不要代替用户进行实机验收。
