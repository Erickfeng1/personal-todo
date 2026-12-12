# 单用户云端运行与验收

现行范围：CLOUD-001～003、NFR-CLOUD-001，架构决策 D-020。旧 MVP-010 和 SYNC-* 仅供历史追溯。

## 本机工具链

Node 22.23.5、npm 10.9.9 安装于 `~/.local/node`，`~/.local/bin` 提供 node/npm/npx 入口。安装包通过 Node 官方 SHASUMS256 校验。终端 PATH 需包含 `$HOME/.local/bin`。

```sh
npm ci
npm run format:check
npm run lint
npm run typecheck
npm run test:run
npm run build
npm run test:integration
npx playwright install chromium firefox webkit
npm run test:e2e
```

普通单元测试跳过的 6 项数据库测试由 `test:integration` 单独执行。浏览器测试使用生产构建、真实 API handlers 与 `.env.local` 中的隔离 Neon；测试服务器动态生成密码哈希、会话密钥和唯一 owner，结束时删除该 owner 的业务记录。测试凭据不写入环境文件。测试服务器不是生产部署入口。

`npm run functions:check` 还需要有效的 `SINGLE_USER_PASSWORD_HASH` 与 `SINGLE_USER_SESSION_SECRET`。本次本地环境缺少两项，检查时在进程内生成临时值；不从线上复制生产密钥。

## Migration 与回退

- 先在隔离 Preview/Test 数据库执行 `npm run db:migrate`，确认再次执行无新增 migration，再跑集成与浏览器验收。
- 生产变更需要用户另行明确授权。使用 direct URL 执行 migration、pooler URL 执行业务查询；生产放行开关仅限一次性命令。
- 当前 0001/0002/0003 为增量建表，不在应用回退时删除数据库表或用户数据；回退应用必须兼容现有 schema。
- 应用回退到先前已验证的 D-020 云端构建。不得回退到本地优先或 Clerk 构建，否则会改变数据源与认证语义。
- 数据损坏恢复：先保留故障现场和当前导出，再在隔离数据库演练备份恢复；确认后才另行授权生产恢复。JSON 替换恢复必须由服务端单一事务完成，失败整体回滚。
- 本次没有执行生产部署、生产回滚或生产恢复。

## 服务中断

离线或 API/Neon 故障时不得显示保存成功；保留输入并提示重试。内存快照不等于已保存的新版本，不建立离线写队列。重新联网后刷新读取 Neon；401 清除内存并返回密码入口。PWA 只缓存应用壳，不缓存业务 API 数据。

## 验收证据边界

Playwright 的 WebKit、Firefox 和移动尺寸为自动化引擎/视口验收，不能代替真实 Safari 应用或实体手机。历史真实用户 Profile 不在自动化中读取或修改；迁移取消、失败和重试保留旧数据由使用 IndexedDB 测试实现的组件回归覆盖。自然过期由签名时间单测覆盖，浏览器通过失效 Cookie 演练重新解锁。

## 自助改密发布与管理员恢复

部署支持改密的版本前，先执行迁移 0003。已有环境变量密码和会话在首次改密前继续有效。启用改密后，应用回退版本也需要保留读取密码表和校验当前会话签名的能力。

忘记密码时，在维护窗口暂停应用流量，更新部署环境的 `SINGLE_USER_PASSWORD_HASH` 和 `SINGLE_USER_SESSION_SECRET`，删除 `single_user_passwords` 中与 `SINGLE_USER_ID` 对应的记录，再启动使用新环境变量的部署。使用新密码验证登录后恢复流量。
