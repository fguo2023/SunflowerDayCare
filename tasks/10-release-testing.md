# 第 10 阶段 · 发布测试

状态：已进行发布环境隔离验证；完整发布验收待完成，暂停正式部署。

## Codex 任务

阅读 `AGENTS.md` 和相关文档。运行安全、单元、集成及端到端测试，测量延迟和配额用量，并审查隐私事项。本次仅实施当前阶段。

## 验收标准

通过全部发布检查。如有阻塞项，须记录并暂停部署。

## 验证

运行相关的 lint、类型检查、测试和构建，记录命令及实际结果。为行为变更添加回归测试。报告阻塞项和假设。审查后更新决策记录和任务状态。

## 2027-01-01 · Firebase 环境隔离

- 核对 firebase.targets.json、Vite 与网页连接设置、firebase.json、发布和后台脚本、工作流、部署手册及回归清单。先用模拟 CLI 运行网页和规则两条路径，另验证错误项目、目录、旧产物、规则目标及未通过脚本的调用都会被拦截。
- master：npm run lint、npm run typecheck、npm test（389 项）、npm run build、npm run build:cloud、npm run format:check -- --end-of-line auto 通过。隔离模拟器运行 firebase:verify（2 个并发，187 项通过）。初次编译产物检查过度依赖引号格式，已改为核对标识符并重跑通过。
- release/release-preparation：npm run lint、npm run typecheck、npm test（393 项）、npm run build 和 npm run format:check -- --end-of-line auto 通过。隔离模拟器运行 firebase:verify（2 个并发，187 项通过）。本地模拟发布脚本调用 Vite release 构建（使用合成 API key），检查网页与规则命令通过。正式分支拒绝云端测试构建，缺少本机正式配置或混入测试应用 ID 时构建均停止。保留构建分块尺寸警告。
- GitHub Actions 仅本机解析及设置引用检查。远端变量和机密迁移、权限审核、真机、真实邮件、配额、端到端和试点审批仍待完成。未部署。
