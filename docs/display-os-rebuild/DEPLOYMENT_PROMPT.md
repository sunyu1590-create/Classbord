# ClassNote Display OS 增量部署提示词

请只部署本次交付中给出的 GitHub 仓库 `sunyu1590-create/Classbord`、分支 `feat/display-os-admin-adaptation` 和 40 位 commit SHA。部署目标为仓库当前记录的腾讯 CVM（预期地址 `111.231.136.38`）；现场情况必须先核实。不要部署 `main`、其他分支、未提交文件或分支更新后的额外提交。

本提交是 Display OS 工作区布局、桌面时钟、手机 Dock、教学场景页面及应用级按需模块加载/构建缓存标识的增量修正。它没有修改数据库结构、生产数据或服务器配置，没有新增迁移。真实终端联动和实体屏验收由 ClassNote 用户本人执行；不要把健康检查或模拟预览描述为实机验收。

## 1. 目标核对

1. `git fetch origin feat/display-os-admin-adaptation`，以交付消息中的 SHA 检出精确提交，并确认 `git rev-parse HEAD` 完全一致。
2. 检查目标主机、Compose 项目名、工作目录、容器镜像、命名卷和 `/data` 挂载；仅当现场与仓库 `README.md`、`CVM_DEPLOYMENT.md`、`docker-compose.cvm.yml`、`Dockerfile.cvm` 一致时继续。
3. 此仓库的当前 CVM 路径使用 Docker Compose、Caddy、Node 22、SQLite 持久卷；不要将旧 CloudBase 工具误用于 CVM 发布。
4. 若 SHA、运行目录、目标环境或数据卷不一致，或无法确认访问权限，停止，不猜测目录、不复制覆盖数据，反馈阻塞原因。

## 2. 预检与备份

1. 检查 `docker compose -f docker-compose.cvm.yml ps` 和 `docker compose -f docker-compose.cvm.yml logs --tail=100 app caddy`，记录当前服务/镜像标识和健康状态；日志先脱敏。
2. 按仓库 CVM 运维流程，将 SQLite 数据库、媒体对象和必要配置分别备份到数据卷以外的受保护位置。核验数据库备份完整性、归档可读性和文件清单；不要把 `.env`、口令、令牌或私有数据贴入对话。
3. 记录当前镜像/回滚制品、Compose 项目与卷名，并确认备份文件可读。备份无法验证则停止发布。
4. 本提交没有新数据库迁移。不要运行首次导入用途的 `--profile migration` 快照导入器，不要清空数据库或重建卷；不要运行 CloudBase migration。

## 3. 构建与部署

1. 在隔离检出目录安装锁定依赖：`npm ci`。
2. 执行 `npm run check` 和 `npm test`。任何失败均停止，不部署。
3. 使用现场已核实的 CVM Compose 项目及仓库 Docker 构建方式构建并替换应用。仅当工作目录、项目名、挂载卷、备份、当前镜像和服务依赖均已确认时，使用 `docker compose -f docker-compose.cvm.yml up -d --build`。
4. 不要执行 `docker compose down -v`。保留原有 `.env`、`classnote-data` 命名卷、数据库及媒体目录；不要更改证书或管理员凭据。

## 4. 部署后健康检查

1. 检查 `docker compose -f docker-compose.cvm.yml ps`、`curl --fail http://127.0.0.1/healthz` 以及脱敏后的 `app`/`caddy` 日志。
2. 确认管理端 `/admin`、Classic 大屏 `/display.html`、Display OS `/display-os.html` 返回正确页面；检查 CSS/JS 构建版本一致、无关键静态资源 404。
3. 以获准的管理员会话只做安全的只读页面验证：检查时钟默认预览、时钟自定义开合、教学场景列表、综合信息和白板画布能加载。不得发送真实课堂投放、系统切换、白板同步或广播命令；用户将自行完成实机验收。
4. 明确报告健康检查、静态资源和页面加载结果。不得将其表述为终端能力、真实画面、设备回执、课堂联动或全量 Display OS 重建已通过。

## 5. 回滚与交付反馈

若健康检查失败或关键管理页面不可用，停止其他发布操作，保留数据卷与所有备份，并使用部署前记录的旧应用镜像/制品按现场运维流程回退。由于本提交不含数据库迁移，通常不应回滚数据库；如发现数据状态异常，先停止写入并报告，不要自行恢复/覆盖生产库。

最终提供：目标主机的脱敏标识、检出的 commit SHA、旧/新镜像标识、备份位置及校验结果、构建/测试结果、部署命令结果、健康检查、关键日志摘要、页面加载状态、是否回滚及未完成项。不要输出 `.env`、密码、令牌或用户/班级数据。实体屏与终端控制验证由用户本人执行。
