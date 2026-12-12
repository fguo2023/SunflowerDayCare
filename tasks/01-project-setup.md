# 第 01 阶段 · 项目初始化

状态：已完成（2026-12-11）

## Codex 任务

阅读 `AGENTS.md` 和相关文档。检查环境，搭建 Vite、React 和 TypeScript 的项目骨架，保留已有文档。配置 TypeScript 严格模式、lint、格式化、Vitest 和依赖锁定文件。本次仅实施第 01 阶段。

## 验收标准

`npm ci`、lint、类型检查、单元测试和构建均通过。README 中的命令可正常执行。

## 验证

运行相关的 lint、类型检查、测试和构建，记录命令及实际结果。为行为变更添加回归测试。报告阻塞项和假设。审查后更新决策记录和任务状态。

已在 Windows x64 上验证。验证进程的 `PATH` 中配置了便携版 Node.js 24.24.0 和 npm 11.21.3。

| 命令 | 结果 |
| --- | --- |
| `npm ci` | 通过。安装了 137 个软件包，npm 报告 0 个已知漏洞。 |
| `npm run lint` | 通过，无警告。 |
| `npm run typecheck` | 通过 TypeScript 严格模式检查。 |
| `npm test` | 通过 1 个组件冒烟测试。 |
| `npm run format:check` | 通过。 |
| `npm run build` | 通过，在 `dist/` 中生成了静态产物。 |
| `npm run dev` 和 `npm run preview` | 通过本地 HTTP 冒烟测试。两者均提供了预期的 HTML 和 JavaScript 入口。 |

项目骨架包含 `index.html`、`src/` 下的 React 入口和应用组件、`tests/unit/` 下的测试，以及软件包清单、锁定文件和工具配置。安装和验证命令见 `README.md`。[决策记录](../docs/DECISIONS.md#phase-01--project-setup-2026-12-11)记录了版本选择和阶段范围。

日常开发使用的交互式终端仍需将 Node.js 和 npm 添加到 `PATH`。第 01 阶段的验证已无阻塞项。第 02 阶段搭建界面框架，第 03 阶段需要兼容的 Firebase CLI 和 Java JDK。
