# Sunflower Connect

[中文说明](#中文说明)

A lightweight daycare pickup PWA for Sunflower Daycare. Architecture baseline v1.1. The local demo includes parent, teacher, and display views backed by fictional data in the current tab. Messaging development is deferred until after the app goes into use.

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

### Git Bash on Windows

On this Windows machine, use the portable copy of Node.js in `$TEMP` to start Vite from Git Bash.

```bash
cd **/SunflowerDayCare
export PATH="$(cygpath -u "$TEMP")/sunflower-phase01-node-v24.24.0/node-v24.24.0-win-x64:$PATH"
npm run dev -- --host 127.0.0.1
```

On another computer, use your own project path and Node.js installation. If dependencies are missing, run `npm ci` from the project directory before starting. Open the address printed by Vite, usually `http://127.0.0.1:5173/admin` for the admin view.

Run `npm run build` followed by `npm run preview`, then open `http://localhost:4173/admin` on the computer running Vite. The local admin preview has the teacher, parent and student directories, role access, and the screen gallery at `/preview`.

Select **中文** or **English** in the header to switch the interface on any page. The browser remembers your language choice. The administrator manual always shows both languages; each printed role guide shows English and Chinese side by side.

In **Role access**, enter an address reachable by the phones and TV to generate the teacher and parent QR codes and the TV link. With the loopback preview still running for admin access, start the synthetic Wi-Fi preview with `npm run preview -- --host <Wi-Fi IPv4 address> --port 4173 --strictPort --bypass-lock` and use `http://<Wi-Fi IPv4 address>:4173` in the form. The shared preview exposes standalone teacher and parent views and a read-only TV view. Firebase sign-in, role enforcement and cross-device data sync are planned for later phases.

To try a shared attendance and pickup flow locally, use the **Open** buttons under **Role access** and the browser’s Back button to move between role views in the same tab. Reloading or opening a separate tab starts a fresh demo.

The teacher preview asks for a sample name before showing attendance. Teachers can clock a child out after confirming the handoff. The attendance record contains the child's timestamps and clock-out method. Admin can add a teacher to the sample directory using a name alone.

The TV preview shows 12 sample students on a 16:9 board. Checked-in students are first, and pickup arrivals and countdowns appear on each child's card.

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

Sunflower Connect 是为 Sunflower Daycare 设计的轻量级渐进式网页应用（PWA），用于协调接孩子的流程。架构基线为 v1.1。本地演示包含家长端、教师端和接领显示屏，使用当前浏览器标签页中的虚构数据。消息功能等软件投入使用后再开发。项目名称和品牌暂定。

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

#### Windows Git Bash 启动方式

在当前 Windows 电脑上，可以在 Git Bash 中使用 `$TEMP` 里的便携版 Node.js 启动 Vite。

```bash
cd /c/Users/guofe/Projects/SunflowerDayCare
export PATH="$(cygpath -u "$TEMP")/sunflower-phase01-node-v24.24.0/node-v24.24.0-win-x64:$PATH"
npm run dev -- --host 127.0.0.1
```

换一台电脑时，请使用那台电脑的项目路径和 Node.js 安装位置。如果还没安装依赖，先在项目目录运行 `npm ci`。启动后以 Vite 输出的地址为准，管理端通常是 `http://127.0.0.1:5173/admin`。

依次运行 `npm run build` 和 `npm run preview`，然后在运行 Vite 的电脑上打开 `http://localhost:4173/admin`。本机管理预览有教师、家长、学生名册和各端入口，也可进入 `/preview` 浏览页面模板。

任意页面的顶部都可以点击 **中文** 或 **English** 切换界面语言。浏览器会记住语言选择。管理员使用手册始终同时展示中英文；打印各端入口时，家长和教师指南各一页，中英文并列显示。

在 **各端入口** 填写手机和电视能访问的预览地址，即可生成教师与家长各自的二维码及 TV 链接。保持本机管理预览运行，另开终端执行 `npm run preview -- --host <Wi-Fi IPv4 地址> --port 4173 --strictPort --bypass-lock`，再在表单填入 `http://<Wi-Fi IPv4 地址>:4173`。共享地址上的教师和家长各有独立页面，TV 页面只读。Firebase 登录、角色授权和跨设备数据同步留待后续阶段。

体验同一份演示数据时，通过 **各端入口** 的打开按钮进入角色页，再用浏览器的返回按钮回到管理页。刷新或打开新标签页会重置演示数据。

教师端填写一个示例姓名即可进入考勤。老师确认交接后可以为孩子签退，学生考勤记录只保存签到、交接、签退时间和签退方式。管理端新增教师时也只需填写姓名。

TV 预览用 16:9 看板展示 12 名示例学生，已签到的孩子排在最前面。家长到达状态和接领倒计时显示在对应孩子的卡片上。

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
- [将来可能的付费优化](docs/FUTURE_PAID_OPTIONS.md) · 应用商店、推送通知、云端备份等需要绑定信用卡的措施
