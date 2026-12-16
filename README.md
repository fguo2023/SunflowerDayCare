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
cd /c/Users/guofe/Projects/SunflowerDayCare
export PATH="$(cygpath -u "$TEMP")/sunflower-phase01-node-v24.24.0/node-v24.24.0-win-x64:$PATH"
npm run dev -- --host 127.0.0.1
```

On another computer, use your own project path and Node.js installation. If dependencies are missing, run `npm ci` from the project directory before starting. Open the address printed by Vite, usually `http://127.0.0.1:5173/admin` for the admin view.

Run `npm run build` followed by `npm run preview`, then open `http://localhost:4173/admin` on the computer running Vite. The local admin preview has the teacher, parent and student directories, role access, and the screen gallery at `/preview`.

Open `/test` from the local admin view or screen gallery. All three sample caregivers can select Avery Lane, Blair Oak, Finley Brooks, Harper Shaw and River Keen. Add another sample caregiver in **Test admin directory**, assign a student, then switch to that account in the third caregiver pane. **Reset test data** restores the current test session.

The standalone parent preview starts with one child assigned to its sample account. After signing in to Firebase, the parent sees the children assigned to that account by a school administrator. Contact the school administrator to change which children are linked. In the synthetic demo, authorized caregivers share one pickup status per child and can cancel an arrival or change it back to a countdown by confirming a new estimate.

Refreshing a standalone preview tab restores preset child cards and any confirmed countdown for the current school day. Midnight clears the old countdown and keeps the selected child cards ready for a new estimate. Reset the workbench to start its separate demo again.

Select **Profile** to edit the parent's name and optional email. Profile edits stay in the current preview session.

Select **中文** or **English** in the header to switch the interface on any page. The browser remembers your language choice.

The sunflower theme uses warm cream panels, golden buttons, and rounded Nunito type. Chinese headings and primary controls use ZCOOL KuaiLe.

The header and TV board show their own device's local date and time. **Monthly attendance** in the local admin view shows daily counts on a calendar and a bar for each student's days attended. Select a date for its attendance details or use **Today** to return to the current Los Angeles school date. The browser saves the preset students’ demo attendance by date in the standalone preview. Use the same browser and site address to reopen the history. Workbench data and attendance for custom demo students last for the current session.

The admin view uses separate horizontal tabs for pickup, attendance and management. In **Admin → Attendance**, an administrator can confirm pickup and clock out after verifying the pickup person's identity in person and completing the handoff. In the standalone preview, confirm **Reset today’s attendance** to clear today's attendance and pickup status. All students return to awaiting check-in. Earlier dates and the roster stay available. New student forms ask for student details only. In the demo, caregivers can be assigned later through **Edit**.

In **Monthly attendance**, select **Export PDF**, then **Download PDF** to save the displayed month's daily attendance table and student chart in one file. The browser generates the file locally in the current interface language.

In **Role access**, enter an address reachable by the phones and TV to generate the teacher and parent QR codes and the TV link. With the loopback preview still running for admin access, start the synthetic Wi-Fi preview with `npm run preview -- --host <Wi-Fi IPv4 address> --port 4173 --strictPort --bypass-lock` and use `http://<Wi-Fi IPv4 address>:4173` in the form. The shared preview exposes standalone teacher and parent views and a read-only TV view. Firebase sign-in, role enforcement and cross-device data sync are planned for later phases.

To try a shared attendance and pickup flow locally, use the **Open** buttons under **Role access** and the browser’s Back button to move between role views in the same tab. Attendance and pickup changes for the preloaded students also sync between tabs in the same browser at the same site address. Keep a demo tab open so a newly opened tab can load the current state. Use the three independent caregiver panels in `/test` to try shared pickup actions across demo accounts.

Enter a sample name to open the teacher preview. Use **Pickup** for arrival and countdown cards, or **Attendance** for student status filters. In **Attendance**, open a checked-in student’s card to confirm pickup and clock out even if the caregiver skipped arrival registration. Expected pickup cards also offer **Confirm pickup** throughout the countdown. If check-in was missed, the confirmation can record both check-in and clock-out after the teacher verifies attendance, checks the pickup person’s identity in person, and completes the handoff. **Sign out** returns to the name form and hides pickup and attendance. The amber **Awaiting clock-out** group flags arrivals and pickups that become due. Teachers and administrators confirm the handoff and clock out the student.

At midnight in the school's Los Angeles time zone, the teacher and TV previews open a new attendance day with every active student awaiting check-in. Yesterday's pickups leave the current board and the admin calendar retains recorded attendance. A date with no attendance starts with all 12 preset students awaiting check-in. Use `/test` for prefilled attendance and pickup examples. The teacher and TV views show students awaiting check-in in gray, checked-in students in green, and picked-up students in lavender. Clocking in a picked-up student again requires confirmation.

## Verification

```sh
npm run lint
npm run typecheck
npm test
npm run format:check
npm run build
```

Use `npm run format` to format source and configuration files. Use `npm run preview` after building to serve `dist/` locally.

### Firebase emulator tests

Install Java 21 and Firebase CLI, then run `npm run firebase:test`. It starts the local Auth and Firestore emulators, seeds fictional records for two schools, verifies authentication and default access denial, and shuts the emulators down.

To inspect the seeded records, keep `npm run firebase:emulators` running in one terminal and run `npm run firebase:verify` in another. Open the [Emulator Suite UI](http://127.0.0.1:4000).

`npm run dev:local` starts the Auth and Firestore emulators, verifies and seeds the demo project, and starts the web app in one terminal. Use this command when the local services are stopped. The [display page](http://127.0.0.1:5174/display) connects automatically using its local read-only demo identity.

With the emulators running, start `npm run dev:firebase`. Open [Parent](http://127.0.0.1:5174/parent) to register with a fictional name and email. The app automatically submits the application for school approval. Open [Admin](http://127.0.0.1:5174/admin) in a separate browser session and sign in as `admin.school-01@example.test` with `sunflower-emulator-fixture`. Verify the caregiver against school records, match the application number shown on their signed-in parent page, and approve the student link. The parent page updates live. The seeded account `parent.school-01@example.test` uses the same test password and starts with two linked children. Open [Teacher](http://127.0.0.1:5174/teacher) and enter the test access code `sunflower-emulator-fixture`; no username is required. These credentials are for the local emulator only. In this local mode, confirmed pickup countdowns update the display through Firestore.

On the parent sign-in page, **Forgot password?** accepts a login email. The Auth emulator does not send email: for an existing test account, open the reset link printed in its terminal. The response does not confirm whether an account exists. Production email delivery and Firebase email enumeration protection must be configured and verified before release.

Parent registration currently still requires a login email. It also collects a required 10-digit US phone number and optional contact email. The local school administrator can view these details and edit the phone number of a linked parent. Username-only sign-in is not implemented.

Student records may include an optional preferred name. It is shown instead of the English name; the display board still uses an abbreviated label. Restart the Firestore emulator after updating the rules before saving preferred names. Use the header button to switch between 12-hour and 24-hour time; the setting is saved in this browser.

The local Firebase admin tabs include role links, school pickup address and attendance reports. Authorized parents can read the address; administrators can view and export attendance for the last 365 school dates. This access window does not set a retention period. The emulator only connects to this computer, so its links cannot connect other devices to the local emulator. Restart the emulator when Firestore rules change.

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

开发联调时，从本机管理端或页面预览打开 `/test`。三位示例接领人的名单各有五名孩子，分别是 Avery Lane、Blair Oak、Finley Brooks、Harper Shaw 和 River Keen。要测试第四位接领人，可在 **测试管理名册** 新建示例账号并关联学生，再在家长 3 面板切换到该账号。点击 **重置测试数据** 可恢复当前测试会话。

独立家长演示默认显示当前示例账号关联的一名孩子。登录 Firebase 后，家长界面只显示园所管理员关联给当前账号的孩子。如需调整关联名单，请联系园所管理员。合成数据演示中，同一孩子的获授权接领人共用一份接领状态，都可以取消到园登记，或确认新的预计时间来恢复倒计时。

在同一标签页刷新独立预览时，已选的预置孩子卡片和当天已确认的倒计时会恢复。零点清除旧倒计时，保留孩子卡片，家长可以重新选时间。联调工作台使用独立的测试会话。

点击 **个人资料** 可修改家长姓名和选填邮箱，资料保存在当前预览会话中。

任意页面的顶部都可以点击 **中文** 或 **English** 切换界面语言。浏览器会记住语言选择。

各端采用奶油底色、向日葵金黄按钮和圆润的 Nunito 字体。中文标题和主要按钮使用站酷快乐体。

页面顶部和 TV 看板显示各自设备的本地日期与时间。本机管理端的 **月度出勤总结** 用月历显示每天签到人数，并用柱状图显示每位学生的签到天数。点击日期可查看当天记录，点 **今天** 回到当前园所日期。独立预览中，预置学生的考勤按日期保存在当前浏览器中，用同一浏览器和网站地址重开管理端仍可查看。联调工作台和自建示例学生的考勤保存在当前会话内。

管理端通过顶部横向标签切换接领、考勤及管理功能。在 **管理端 → 考勤**，管理员当面核验接领人身份并完成交接后，可确认接领并签退。独立预览中确认 **重置今日考勤** 可清空当天的考勤和接领状态，所有学生恢复待签到。以往日期和学生名册继续保留。新增学生时只填写学生资料，演示中的接领人可稍后通过 **编辑** 关联。

在 **月度出勤总结** 中点击 **导出 PDF**，生成后点 **下载 PDF** 保存。文件包含所选月份的每日签到表、合计和学生出勤柱状图，使用当前界面语言，由浏览器在本机生成。

在 **各端入口** 填写手机和电视能访问的预览地址，即可生成教师与家长各自的二维码及 TV 链接。保持本机管理预览运行，另开终端执行 `npm run preview -- --host <Wi-Fi IPv4 地址> --port 4173 --strictPort --bypass-lock`，再在表单填入 `http://<Wi-Fi IPv4 地址>:4173`。共享地址上的教师和家长各有独立页面，TV 页面只读。Firebase 登录、角色授权和跨设备数据同步留待后续阶段。

体验同一份考勤和接领流程时，通过 **各端入口** 的打开按钮进入角色页，再用浏览器的返回按钮回到管理页。预置学生的考勤和接领会在同一浏览器、同一网站地址的标签页之间同步。保留一个演示标签页，新开的标签页即可读取当前状态。可用 `/test` 的三个家长面板测试不同账号对同一孩子的操作。

教师端填写示例姓名后，可在 **接领** 和 **考勤** 之间切换。家长漏点到园时，老师可以从 **考勤** 的已签到卡片打开 **确认接领并签退**。预计接领卡片在整个倒计时期间也提供 **确认接领**。如果漏签到，老师核实孩子当天在园、当面核验接领人身份并完成交接后，可在同一个确认框里补签到并签退。点击 **退出** 返回姓名入口并隐藏接领与考勤。预计时间到了或家长登记到园时，琥珀色的 **待签退** 提供提醒。教师或管理员确认交接后为学生签退。

园所按洛杉矶时区在每天午夜开启新一天的考勤。教师端和 TV 将在册学生显示为待签到，上一天的接领提醒退出当前看板，签到和签退记录保留在管理员月历。没有考勤记录的日期从 12 名预置学生待签到开始。`/test` 提供预填的考勤和接领示例。教师端和 TV 使用灰色表示待签到、绿色表示已签到、淡紫色表示已接走。为已接走的学生再次签到时，须先核对姓名并确认。

### 验证

```sh
npm run lint
npm run typecheck
npm test
npm run format:check
npm run build
```

运行 `npm run format` 可格式化源代码和配置文件。构建完成后，运行 `npm run preview` 可在本地预览 `dist/` 中的构建产物。

#### Firebase 模拟器测试

安装 Java 21 和 Firebase CLI 后，在项目目录运行 `npm run firebase:test`。命令会启动本机 Auth 与 Firestore 模拟器，导入两个虚构园所的示例数据，验证登录与默认拒绝的规则，然后关闭模拟器。

本机的便携 Java 21 位于 `%LOCALAPPDATA%\SunflowerConnect\Java21`。在 Git Bash 中按上方的 Node.js 方式进入项目后，可为当前终端选用已验证的 Java 版本。

```bash
export JAVA_HOME="$(cygpath -w "$(cygpath -u "$LOCALAPPDATA")/SunflowerConnect/Java21/jdk-21.0.13.1+2")"
export PATH="$(cygpath -u "$JAVA_HOME")/bin:$PATH"
java -version
npm run firebase:test
```

需要浏览示例数据时，在一个终端运行 `npm run firebase:emulators`，另开终端运行 `npm run firebase:verify`，再打开[模拟器管理页](http://127.0.0.1:4000)。

#### 本机 Firebase 家长登录和管理员关联

当本机 Firebase 和 Vite 都已停止时，可在项目目录运行 `npm run dev:local`。这条命令会启动 Auth 和 Firestore 模拟器、导入并验证示例数据，再启动网页。运行后保持终端打开。

这台 Windows 电脑使用便携工具时，在 Git Bash 运行以下命令。

```bash
cd /c/Users/guofe/Projects/SunflowerDayCare
export PATH="$(cygpath -u "$LOCALAPPDATA")/SunflowerConnect/FirebaseCLI:$(cygpath -u "$TEMP")/sunflower-phase01-node-v24.24.0/node-v24.24.0-win-x64:$PATH"
export JAVA_HOME="$(cygpath -w "$(cygpath -u "$LOCALAPPDATA")/SunflowerConnect/Java21/jdk-21.0.13.1+2")"
export PATH="$(cygpath -u "$JAVA_HOME")/bin:$PATH"
export XDG_CONFIG_HOME="$(cygpath -w "$(cygpath -u "$TEMP")/sunflower-connect-firebase-local")"
npm run dev:local
```

1. 保持模拟器运行。另开终端运行 `npm run dev:firebase`，打开[家长端](http://127.0.0.1:5174/parent)。
2. 用虚构姓名和 `@example.test` 邮箱注册。家长页面会自动提交关联申请，并显示用于园方核验的申请编号。
3. 用另一个浏览器或隐私窗口打开[管理端](http://127.0.0.1:5174/admin)，使用 `admin.school-01@example.test` 登录，密码为 `sunflower-emulator-fixture`。按园方资料核验接领人身份并核对家长登录页面上的申请编号。选择学生，勾选核验确认，再点击「批准并关联学生」。可在「已关联的家长」继续添加孩子。每位接领人使用独立账号，同一个孩子可以关联多位接领人。
4. 回到家长页，已关联的孩子会自动出现。也可用预先关联了两个孩子的 `parent.school-01@example.test` 直接登录，使用同一个示例密码。

家长登录页的「忘记密码？」可输入登录邮箱申请重置。本机 Auth 模拟器不会发送邮件；如果测试账号存在，请打开模拟器终端打印的重置链接。界面不会确认账号是否存在。正式上线前须配置并验证 Firebase 邮箱枚举保护和实际邮件投递。

目前家长注册仍需登录邮箱，并须填写 10 位美国联系电话，可选填联系邮箱。本园管理员可查看联系方式，并更改已关联家长的电话。用户名登录尚未实现。

学生名册可选填 Preferred Name；填写后各端优先显示该名字，显示屏仍使用简写。保存前须重启 Firestore 模拟器以加载新规则。页首按钮可切换 12／24 小时制，设置保存在当前浏览器。

要录入新学生，在管理端的「学生名册」点击「新增学生」，填姓名后保存。新学生会直接加入名册和家长关联下拉名单，等园方核验接领人后再建立关联。

要更正姓名，点击学生所在行的「编辑姓名」并保存。学生仍使用原有 ID，获授权的家长页面会自动显示新姓名。

「已关联的家长」默认收起，点击「关联学生」可展开。每名已关联学生旁可选择「更换」或「解除关联」。更换时选择新学生并核验接领授权，解除时确认对应家长与学生。变更会实时同步到涉及的家长页面。

打开[本机显示屏](http://127.0.0.1:5174/display)即可查看实时名册。网页会自动连接本机只读演示账号。管理员新增或改名后，显示屏自动更新姓名简写。

打开[本机教师端](http://127.0.0.1:5174/teacher)，输入测试访问码 `sunflower-emulator-fixture`，无需填写账号；访问码仅供本机模拟器使用。管理员新增或更名的学生会自动显示。教师和管理员均可签到，以及在当面核验接领人身份并完成交接后确认签退。两端按洛杉矶园所日期切换考勤。

本机 Firebase 管理端提供「各端入口」「园所设置」和「出勤报表」标签。园所接领地址由管理员保存，获授权家长可读取；管理员可查看和导出最近 365 个园所日期的出勤报表。该查看范围不决定数据保留期限。本机模拟器仅能由此电脑连接，其他设备不能通过本机回环地址使用。Firestore 规则变更后须重启模拟器。

园所设置可保存每天相同的开园和关园时间（洛杉矶时间）。两者设置完成后，教师仅能从开园时刻起至关园前签到；管理员签到和签退不受限制。旧版只有开园时间时暂不限制，直到补全关园时间。管理员可手动核对并录入地址经纬度；应用不会自动从 Google Maps 获取或验证坐标。

家长在孩子卡片选择还有几分钟到园，并点击「确认倒计时」。Firestore 保存后，[本机显示屏](http://127.0.0.1:5174/display)会自动更新，并按预计到园时间排列学生。修改预计时间会覆盖当天该孩子的倒计时。教师确认签退后，显示屏移除倒计时。家长资料、孩子关联和倒计时使用演示项目 `demo-sunflower-connect` 的 Firestore 模拟器，供运行 Vite 的电脑测试。

### 项目文档

- [需求](docs/REQUIREMENTS.md) · 功能范围与验收标准
- [架构](docs/ARCHITECTURE.md)和[技术栈](docs/TECH_STACK.md) · 系统边界与开发工具
- [数据库设计](docs/DATABASE_DESIGN.md)和[安全设计](docs/SECURITY_DESIGN.md) · 数据结构与访问控制
- [消息设计](docs/MESSAGING_DESIGN.md)和[成本控制](docs/COST_CONTROL.md) · 消息保留与用量配额
- [界面设计](docs/UI_DESIGN.md)和 [PWA 设计](docs/PWA_DESIGN.md) · 用户体验与安装方式
- [部署](docs/DEPLOYMENT.md)和[开发计划](docs/DEVELOPMENT_PLAN.md) · 发布流程与测试要求
- [决策记录](docs/DECISIONS.md) · 项目假设与待定事项
