# 部署与运维

## 本地和持续集成

本地运行 `npm ci` 安装依赖，运行 `npm run dev` 查看现有界面预览。运行 `npm run firebase:test` 启动 Auth 和 Firestore 模拟器并执行集成测试。需要保持模拟器运行时使用 `npm run firebase:emulators`，再用 `npm run firebase:verify` 导入并验证合成数据。命令指定演示项目 `demo-sunflower-connect`，配置中的模拟器仅监听本机。

持续集成（CI）运行 `npm ci`、lint、类型检查、单元测试、模拟器安全测试、Playwright 和构建。遵循最小权限原则，固定 GitHub Actions 版本，禁止在拉取请求中使用生产密钥。Firebase 配置值无需作为授权密钥保密，特权密钥必须保密。验证环境选择。测试缺少模拟器配置时应停止运行并报错。

## 提前验证响应式界面

状态：本地预览已配置，云端发布暂缓。

Firebase Hosting 从 `dist/` 提供 Vite 构建产物。现有静态文件直接返回，其余路径交给 `index.html`，由 React Router 处理。可在本机执行以下命令验证直接打开和刷新。

```sh
npm run build
firebase emulators:start --only hosting --project demo-sunflower-ui-preview
```

本地地址为 `http://127.0.0.1:5000`。界面验证使用合成数据。共享网址提供 `/parent`、`/teacher` 和 `/display`。管理、登录模板、个人资料模板、预览导航和联调工作台沿用本机入口限制。三个页面在此阶段使用浏览器演示数据。

本轮通过 lint、TypeScript 类型检查、格式检查、63 项单元测试、2 项 Firebase 模拟器集成测试和生产构建。`dist/` 生成 `index.html` 和静态资源。Chrome 在本机地址和模拟非本机域名分别验证了 11 个入口及回退路径的直接访问与刷新。另验证了 Android Chrome 和 iPhone WebKit 模拟，以及 1280×720、1920×1080 显示器视口。实体手机和电视验收待可访问的验证地址可用后进行。

园方确认目标项目使用 Spark 免费套餐并明确批准后，可发布有效期七天的 `ui-preview` Hosting 预览频道。发布时用 `--project` 指定已批准的项目 ID，只上传静态界面。记录 CLI 返回的 URL、到期时间及设备验证结果。该预览用于界面测试，正式发布与试点仍按开发计划审批。

## 生产环境

获得明确批准后方可执行以下操作。创建 Spark 项目（拟用 ID 为 `sunflower-connect`，以可用性为准），与园方共同选择 Firestore 区域，启用邮箱和密码登录，配置获授权的网域，部署经审查的安全规则、索引及 Hosting 的单页应用路由重写规则。

上线前还须启用并验证 Firebase Authentication 邮箱枚举保护，直接测试已注册与未注册邮箱的重置 API 响应，并核验实际邮件投递、Firebase 托管重置页面和相关配额。模拟器的链接不代表真实邮件已发送。

先手动部署，再使用设有审批和保护措施的工作流。严禁部署测试模式的规则。先为试点开设合成账号，隐私事项获批后再为身份已核验的真实用户开设账号。分别回滚 Hosting 版本及与之兼容的规则，并记录迁移步骤。监控配额、清理任务、错误和账号权限撤销情况。规划未假定有托管备份，园方须批准恢复方案、数据保留方式及人工备用流程。本项目模板未创建任何实际 Firebase 项目。

## 在平板或电视上测试显示屏（局域网模式）

仅用于真机测试，只使用合成数据，并且只在可信的家庭或办公网络中运行。电脑和平板须连接同一 Wi-Fi。与 `dev:local` 一样，先将 Java 21 和 Firebase CLI 加入 `PATH`，然后运行：

```powershell
npm run dev:lan
```

命令会在单独端口启动模拟器（Auth 9199、Firestore 8181），导入合成数据、运行模拟器测试，然后在 5175 端口启动网页，不影响共享的 8080/9099 和 5174。

1. 在输出的 `Network:` 行中找到 Wi-Fi 地址，例如 `http://192.168.x.x:5175/`。
2. 在平板的 Safari 中打开 `http://192.168.x.x:5175/display`，页面会自动登录显示屏账号。点击「开启提示音」，应听到一声测试音。
3. 在电脑上打开 `http://127.0.0.1:5175/`，用家长账号登记到达或用教师账号操作。局域网地址只开放显示屏。
4. 如果平板打不开页面，检查 Windows 防火墙是否允许 Node.js 和 Java 入站。网络类型为「公用」时，防火墙默认拦截入站连接。
5. 测试完按 Ctrl+C 停止，模拟器数据随之清除。

模拟断网：关闭平板的 Wi-Fi，或在电脑上停止该命令后重新运行。重新运行会重新导入数据，之前的到达记录会消失。

## 在隔离模拟器验证考勤归档

使用单独的配置启动 Auth 与 Firestore 模拟器，加载当前 `firestore.rules`。项目 ID 使用 `demo-sunflower-connect`。示例端口为 Auth `19099`、Firestore `18080`、独立预览 `15174`。如果已有模拟器运行，为 Emulator Hub、Logging 和 Firestore WebSocket 也分配不同端口。

```powershell
$env:FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:19099'
$env:FIRESTORE_EMULATOR_HOST = '127.0.0.1:18080'
npm run firebase:verify

$env:VITE_FIREBASE_AUTH_EMULATOR_HOST = $env:FIREBASE_AUTH_EMULATOR_HOST
$env:VITE_FIRESTORE_EMULATOR_HOST = $env:FIRESTORE_EMULATOR_HOST
$env:VITE_ATTENDANCE_RESET_ENABLED = 'true'
npm run dev -- --mode firebase-emulator --host 127.0.0.1 --port 15174 --strictPort --bypass-lock
```

教师在考勤确认重置。管理员在考勤报表中选择日期并展开「归档签退补记」。仅隔离模拟器可通过上述配置显示这两个操作。考勤归档脚本的 `scheduled` 和 `backfill` 模式分别验证晚间归档及最近 365 个园所日期内的历史补档。清理使用单独的 `cleanup-emulator` 模式，仅可用于非默认端口的本机模拟器和以 `demo-sunflower-archive-` 开头的合成项目。该模式递归清理超过 365 个园所日期的归档及其子文档。

GitHub Actions 调度要求显式启用 `ATTENDANCE_ARCHIVE_ENABLED` 并配置获批项目及归档身份。洛杉矶时间 20:50 是最早执行时间。工作流延迟时，以服务端记录的实际归档时间为准。生产启用和一年期满后的清理方式需另行批准。

## 本机管理员忘记密码

园所所有者独立核验申请人身份，并从应用外受保护的原始账户记录确认以下字段。记录应安全保存于仓库和应用外，不在申请时根据用户自报信息创建。以下为合成示例，UID 须替换为实际合成管理员的 Auth UID。

```json
{
  "schoolId": "school-01",
  "uid": "synthetic-admin-uid",
  "originalEmail": "admin.school-01@example.test"
}
```

启动合成项目的 Auth 和 Firestore 模拟器后，在项目目录执行（端口须与用于管理员登录的模拟器相同）：

```powershell
$env:FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:19099'
$env:FIRESTORE_EMULATOR_HOST = '127.0.0.1:18080'
node scripts/recover-admin.mjs --identity-verified 'C:/path/to/protected-record.json'
```

工具仅在本机生成重置链接。所有者须私下安全交付给已核验的最初邮箱持有人，勿将链接写入记录、日志或共享聊天。管理员在登录页展开「忘记密码？」并填写链接和最初邮箱，输入并确认新密码，操作成功后登录。邮箱不同、账号停用、园所或管理员成员资格无效时工具停止。该命令不修改邮箱、不授予权限，也不发送真实邮件。正式邮箱恢复须在生产发布前单独批准并验证，其他 Auth 修改或重置接口及并发变更的服务端限制仍待解决。
