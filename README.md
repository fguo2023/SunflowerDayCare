# Sunflower Connect

[中文说明](#中文说明)

A lightweight daycare pickup and communication PWA for Sunflower Daycare. Architecture baseline v1.1. The local demo includes parent, teacher, and display views backed by fictional data in the current tab.

## Start here
1. Install Node.js 24 LTS with npm 11, and Git. Phase 01 was verified with Node.js 24.24.0 and npm 11.21.3. Use a private Git repository.
2. From the project root, install dependencies and start Vite:

   ```sh
   npm ci
   npm run dev
   ```

3. Open the local URL printed by Vite, usually `http://localhost:5173`. Stop the development server with `Ctrl+C`. Run `npm run dev` to start it again. Repeat `npm ci` after the lockfile changes.
4. Follow [the development plan](docs/DEVELOPMENT_PLAN.md) for subsequent phases. Firebase emulators and a compatible Java JDK are needed in Phase 03. Use the local emulators and synthetic data until all release gates pass. Creating a real Firebase project and deploying to production require owner approval.

In Windows PowerShell, you can run `npm.cmd ci` and `npm.cmd run dev`. After installing Node.js, reopen VS Code so its integrated terminal picks up the updated `PATH`.

To try pickup, open **Parent** and select **I’m here**. Open **Display** to see the read-only queue. In **Teacher**, acknowledge the in-person identity check before completing the demo pickup. Return to **Parent** to see the completed state. Reloading the page resets the demo.

## Verification

```sh
npm run lint
npm run typecheck
npm test
npm run format:check
npm run build
```

Use `npm run format` to format source and configuration files. Use `npm run preview` after building to serve `dist/` locally.

## Documents
- REQUIREMENTS: scope and acceptance criteria
- ARCHITECTURE / TECH_STACK: boundaries and tooling
- DATABASE_DESIGN / SECURITY_DESIGN: data contracts and enforcement
- MESSAGING_DESIGN / COST_CONTROL: retention and quota controls
- UI_DESIGN / PWA_DESIGN: user experience and installation
- DEPLOYMENT / DEVELOPMENT_PLAN: delivery and test gates
- DECISIONS: assumptions and open decisions

Project name and branding are provisional.

## 中文说明

Sunflower Connect 是为 Sunflower Daycare 设计的轻量级渐进式网页应用（PWA），用于协调接孩子的流程和家园沟通。架构基线为 v1.1。本地演示包含家长端、教师端和接领显示屏，使用当前浏览器标签页中的虚构数据。项目名称和品牌暂定。

### 快速开始

1. 安装 Node.js 24 LTS（附带 npm 11）和 Git，并使用私有 Git 仓库。第 01 阶段使用 Node.js 24.24.0 和 npm 11.21.3 完成了验证。
2. 在项目根目录安装依赖并启动 Vite。

   ```sh
   npm ci
   npm run dev
   ```

3. 在浏览器中打开 Vite 输出的本地地址，通常为 `http://localhost:5173`。按 `Ctrl+C` 停止开发服务器。下次启动运行 `npm run dev` 即可，锁文件更新后再运行 `npm ci`。
4. 后续阶段请参阅[开发计划](docs/DEVELOPMENT_PLAN.md)。第 03 阶段需要 Firebase 模拟器和兼容的 Java JDK。在通过全部发布检查前，请使用本地模拟器和合成测试数据。创建实际的 Firebase 项目或部署至生产环境前，须获得项目所有者批准。

在 Windows PowerShell 中也可运行 `npm.cmd ci` 和 `npm.cmd run dev`。安装 Node.js 后，请退出并重新打开 VS Code，让集成终端读取更新后的 `PATH`。

体验接领流程时，在 **Parent** 点击 **I’m here**，切换到 **Display** 查看只读队列。再切到 **Teacher**，勾选当面核验身份后完成演示接领。返回 **Parent** 可查看完成状态。刷新页面会重置演示数据。

### 验证

```sh
npm run lint
npm run typecheck
npm test
npm run format:check
npm run build
```

运行 `npm run format` 可格式化源代码和配置文件。构建完成后，运行 `npm run preview` 可在本地预览 `dist/` 中的构建产物。

### 项目文档

- [需求](docs/REQUIREMENTS.md) · 功能范围与验收标准
- [架构](docs/ARCHITECTURE.md)和[技术栈](docs/TECH_STACK.md) · 系统边界与开发工具
- [数据库设计](docs/DATABASE_DESIGN.md)和[安全设计](docs/SECURITY_DESIGN.md) · 数据结构与访问控制
- [消息设计](docs/MESSAGING_DESIGN.md)和[成本控制](docs/COST_CONTROL.md) · 消息保留与用量配额
- [界面设计](docs/UI_DESIGN.md)和 [PWA 设计](docs/PWA_DESIGN.md) · 用户体验与安装方式
- [部署](docs/DEPLOYMENT.md)和[开发计划](docs/DEVELOPMENT_PLAN.md) · 发布流程与测试要求
- [决策记录](docs/DECISIONS.md) · 项目假设与待定事项
