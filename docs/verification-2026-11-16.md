# CLOUD-001～003 验收记录（2026-11-16）

基线提交：95752f7，加本工作区文档与测试改动。未提交、未部署。

## 已完成

- Node 22.23.5/npm 10.9.9 安装与校验，`npm ci` 成功。
- `npm run format:check`、`npm run lint`、`npm run typecheck` 通过。
- `npm run test:run`：76 passed，6 个数据库用例在普通测试中跳过。
- `npm run test:integration`：6 passed；真实隔离 Neon 覆盖持久化、revision 冲突、恢复、非空迁移门禁、Cookie/API 读取与五次错误限流。
- Function handlers 检查通过：health/session 200、未授权业务 API 401。缺失的本地密码哈希与会话密钥使用进程内临时值，不修改环境文件。
- `npm run build`：通过，生成 PWA。
- Chromium 与移动端完整浏览器流程通过初轮回归；最终跨浏览器结果见下方追加记录。
- 迁移组件回归使用 IndexedDB 测试实现，验证取消不上传、失败后可重试、成功和失败均不删除旧数据。

## 测试修复

- 原集成测试多次远程数据库请求超过 30 秒：调整为单测试 120 秒、hook 60 秒，保留有限时限；首次限流超时后复跑全部通过。
- 为云端集成测试补充非生产数据库保护。
- 新增生产构建 + 实际 API handlers + Neon 的 Playwright 测试服务，唯一临时 owner，结束清理业务数据。
- 完成/恢复后等待 HTTP 保存响应再整页导航，防止测试自身中断未完成请求。
- Vitest 明确只收集 src/server 单测，Playwright 单独收集 e2e。

## 人工与生产边界

- 自动化 WebKit 不等于真实 Safari，移动视口不等于实体手机；实体设备抽测未执行。
- 没有访问真实长期 IndexedDB Profile，未执行生产回滚、恢复或线上日志扫描。
- 签名自然过期由时间单测覆盖；浏览器 Cookie 失效用于验证返回密码门。
- 本次未做 5,000 条任务和 20 MB 文件性能压力验收；不可据此标记全部非功能指标通过。
- 初次依赖审计发现 Zod 大集合校验高危公告 GHSA-mrhx-c7xc-m3w5，已定点升级并锁定 4.6.7；生产依赖审计为 0。开发依赖仍有 22 项（3 low、14 moderate、5 high），未批量升级。

运行与回退步骤见 [cloud-operations.md](./cloud-operations.md)。历史上线记录保留其原始日期，不将本次本地验收表述为新的线上发布。

## 补充检查

- 5,000 个实体构建与备份 schema 校验冒烟测试约 24 ms；这不是页面搜索、渲染或 20 MB 文件压力测试。
- Chromium 与 360px 流程包含两个会话的同 revision 写入：第一次 200、第二次 409，确认旧版本不能覆盖。
- Firefox 153 自动化引擎在页面测试前启动失败：macOS `sandbox_extension_issue_file_to_process` 与 `RenderCompositorSWGL failed mapping default framebuffer`，180 秒超时。另试有界的有界面启动同样失败，保留为环境阻塞，不计为产品通过或产品缺陷。

- Zod 4.6.7 最终构建：Chromium 与 WebKit 完整 E2E 均通过（2 passed）；客户端密钥模式扫描通过。

- 最终 360px Chromium E2E：1 passed；最终 Zod 4.6.7 Neon 集成复验：6 passed。
- 最终 format、lint、typecheck、76 项单元/组件测试、build 与 diff 空白检查通过。Firefox 环境阻塞与上述人工/压力验收项仍未完成，因此不宣称全部发布验收通过。

## 当前 Tabbit 补测

通过 tabbit 技能连接用户当前浏览器，在独立测试标签页访问本机生产构建与隔离 Neon（临时 owner）。解锁、创建、整页刷新保留、完成、Completed 恢复、设置页云端数据与锁定退出均通过。未操作正式业务库，测试页已关闭、浏览器任务正常 finish，未关闭用户原有标签。

Tabbit 报告第三方 `api.yhchj.com/ip` 请求失败及未带堆栈的 PAGE_SCRIPT_ERROR；功能断言通过，但不能认定零脚本错误，也未确定警告来源。此轮未重复备份恢复、移动仿真和双会话冲突；其证据仍来自前述 Playwright 验收。Tabbit 不能替代 Firefox 的独立引擎覆盖。
