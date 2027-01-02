# 部署与运维

## 测试与正式环境隔离

| 分支                          | 建置与输出                                | Hosting                                                                                                                    | 单独发布 Firestore 规则        |
| ----------------------------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| `master`                      | `npm run build:cloud` → `dist-test/`      | `npm run deploy:cloud` → `sunflower-connect` 的 `ui-preview`（7 天）                                                       | `npm run deploy:cloud:rules`   |
| `release/release-preparation` | `npm run build:release` → `dist-release/` | `npm run deploy:release` → `sunflower-connect-prod-1476a` 的站点 `sunflower-daycare`（https://sunflower-daycare.web.app ） | `npm run deploy:release:rules` |

在对应分支的仓库根目录执行。Windows PowerShell 可以用 `npm.cmd`。只在已获授权的项目和范围内运行部署命令。正式首次上线另须审批，先发布正式规则、再发布网页。测试规则仍允许测试工具，必须留在测试项目。规则变动影响该项目全部频道。切换分支前保存改动，发布规则前须提交规则。日常更新网页只运行表中的 Hosting 命令，它会重新构建。

`firebase.targets.json` 记录公开项目 ID、已注册的 Web 应用 ID、分支和目录。应用使用该项目的默认数据库。SDK 配置须来自同一个 Web 应用。部署脚本在本地核对分支，指定项目和站点，Firebase predeploy 再比对实际目标、目录和本次 version.json。静态演示仍用 `dist/`。保留默认配置的原始 CLI 发布会被阻止。预览频道用到真实测试后端，禁止上传真实数据。

这些检查用于防止误操作。控制台、其他配置、旧提交及自行运行的 Admin SDK 可绕过仓库脚本。仍须分项目管理 IAM 和 Firestore 规则。正式权限、机密和启用开关须单独审批。

正式站点须在首次发布前建好（仅一次，须所有者批准）：在正式项目的 Hosting 中「添加其他网站」，站点 ID 填 `sunflower-daycare`，或运行 `firebase hosting:sites:create sunflower-daycare --project sunflower-connect-prod-1476a`；再在正式项目 Authentication 的已授权网域中加入 `sunflower-daycare.web.app`。站点 ID 全球唯一，`sunflower-connect.web.app` 属于测试项目，正式版不使用。正式项目的默认站 `sunflower-connect-prod-1476a.web.app` 不发布网页。

### 归档与清理的环境设置

下文表格和工作流摘要中的变量、机密均是基础名称。GitHub Actions 设置须加前缀，`master` 用 `TEST_`，`release/release-preparation` 用 `RELEASE_`。例如 `TEST_FIREBASE_PROJECT_ID=sunflower-connect`、`RELEASE_FIREBASE_PROJECT_ID=sunflower-connect-prod-1476a`。分别设置两套专用服务账号、园所 ID 和启用开关。不要复用旧的无前缀设置。脚本在连接前核对分支、项目 ID、服务账号 project_id 与账号邮箱所属项目。手动执行时在 Run workflow 选对应分支，先用 check-config 查看前缀及设置状态。只在获批后启用。

GitHub 的 schedule 只在默认分支运行。默认分支为 master 时定时任务只处理测试项目，正式分支可手动核验。启用正式定时任务前必须核对默认分支和审批。仅在已批准的权限范围内配置机密，仓库级机密无法按分支限制读取权限。

## 本地和持续集成

本地运行 `npm ci` 安装依赖，运行 `npm run dev` 查看现有界面预览。运行 `npm run firebase:test` 启动 Auth 和 Firestore 模拟器并执行集成测试。需要保持模拟器运行时使用 `npm run firebase:emulators`，再用 `npm run firebase:verify` 导入并验证合成数据。命令指定演示项目 `demo-sunflower-connect`，配置中的模拟器仅监听本机。

持续集成（CI）运行 `npm ci`、lint、类型检查、单元测试、模拟器安全测试、Playwright 和构建。遵循最小权限原则，固定 GitHub Actions 版本，禁止在拉取请求中使用生产密钥。Firebase 配置值无需作为授权密钥保密，特权密钥必须保密。验证环境选择。测试缺少模拟器配置时应停止运行并报错。

## 提前验证响应式界面

状态：本节为静态界面预览。带登录和同步功能的测试版见下方「Spark 云端联调」。

Firebase Hosting 从 `dist/` 提供 Vite 构建产物。现有静态文件直接返回，其余路径交给 `index.html`，由 React Router 处理。可在本机执行以下命令验证直接打开和刷新。

```sh
npm run build
firebase emulators:start --only hosting --project demo-sunflower-ui-preview
```

本地地址为 `http://127.0.0.1:5000`。界面验证使用合成数据。共享网址提供 `/parent`、`/teacher` 和 `/display`。管理、登录模板、个人资料模板、预览导航和联调工作台沿用本机入口限制。三个页面在此阶段使用浏览器演示数据。

本轮通过 lint、TypeScript 类型检查、格式检查、63 项单元测试、2 项 Firebase 模拟器集成测试和生产构建。`dist/` 生成 `index.html` 和静态资源。Chrome 在本机地址和模拟非本机域名分别验证了 11 个入口及回退路径的直接访问与刷新。另验证了 Android Chrome 和 iPhone WebKit 模拟，以及 1280×720、1920×1080 显示器视口。实体手机和电视验收待可访问的验证地址可用后进行。

园方确认目标项目使用 Spark 免费套餐并明确批准后，可发布有效期七天的 `ui-preview` Hosting 预览频道。发布时用 `--project` 指定已批准的项目 ID，只上传静态界面。记录 CLI 返回的 URL、到期时间及设备验证结果。该预览用于界面测试，正式发布与试点仍按开发计划审批。

## Spark 云端联调（2026-12-26）

园方批准在独立的 `sunflower-connect` Spark 项目使用邮箱密码登录和洛杉矶（`us-west2`）默认 Firestore 测试库。仅使用合成测试数据。测试项目与本机模拟器分别保存数据。预览网址公开，业务数据按本园成员资格和角色授权。

管理员、家长、教师和电视分别访问 `/admin`、`/parent`、`/teacher`、`/display`。教师使用登录名，其他角色使用邮箱。电视使用独立的 DISPLAY 只读账号，关闭标签页后需要重新登录。预览导航和测试工作台限本机。

重建时，在 Git 忽略的 `.env.cloud.local` 中设置测试 Web SDK 配置 `VITE_TEST_WEB_KEY` 和 `VITE_TEST_WEB_APP_ID`。先验证登录、权限和构建。仅向已批准的测试频道发布。

```powershell
npm run deploy:cloud
```

普通 `npm run build` 用于静态演示，重新发布该产物会使各端回到演示模式。预览频道和同项目的其他网页共用 Firebase 后端，规则按项目部署。频道到期只停止网页访问，测试账号和云端数据仍会保留。

本次频道 `ui-preview` 网址为 https://sunflower-connect--ui-preview-d3zips1m.web.app ，到期时间为洛杉矶时间 2027-01-02 20:10。目标电视、扬声器和断线恢复仍待真机验证。

## 生产环境

获得明确批准后方可执行以下操作。两个项目及 Web 应用已注册，见上表。只用 Spark 免费套餐。

### 1. 核对正式项目（Firebase 控制台）

1. 在 Firebase 控制台核对正式项目 ID 和 Web 应用，确认 Spark 套餐。
2. 创建 Firestore（生产模式），区域与园方共同选定（测试项目为 `us-west2`，建后不能改）。
3. Authentication 启用邮箱和密码登录，开启邮箱枚举保护，核对已获授权的网域，按园所修改密码重置邮件的发件名称。
4. 在项目设置中选择已注册的正式 Web 应用，把 `apiKey` 和 `appId` 写入 Git 忽略的 `.env.release.local`：

```dotenv
VITE_RELEASE_PROJECT_ID=sunflower-connect-prod-1476a
VITE_RELEASE_WEB_KEY=Web API key
VITE_RELEASE_WEB_APP_ID=正式项目中已注册的 Web 应用 ID
# 选填，仅允许默认域名 sunflower-connect-prod-1476a.firebaseapp.com
VITE_RELEASE_AUTH_DOMAIN=
```

从正式项目的 Web 应用复制同一份配置；使用默认 authDomain。项目 ID 和 Web 应用 ID 必须与 firebase.targets.json 的 release 项完全匹配。测试云端包只在 master 分支构建。

5. 在 Google Cloud IAM 为晚间归档和公告清理各建一个专用服务账号，只授予 Cloud Datastore User，并各下载一份密钥 JSON；再为建园临时下载一份有 Firebase Authentication Admin 和 Cloud Datastore User 权限的服务账号密钥，用完即删除该密钥。密钥都不放进仓库。

### 2. 部署规则和网页

```powershell
npm run build:release
npm run deploy:release:rules
npm run deploy:release
```

先部署规则再部署网页。不需要部署复合索引：单元测试保证每个查询只用自动的单字段索引。

### 3. 建立园所、首位管理员和显示屏账号

所有者先核验管理员和显示屏邮箱持有人身份，在应用和仓库外准备设置文件：

```json
{
  "schoolName": "园所名称",
  "admin": { "email": "管理员邮箱", "displayName": "管理员姓名" },
  "display": { "email": "显示屏邮箱", "displayName": "显示屏名称" }
}
```

```powershell
$env:FIREBASE_PROJECT_ID = '正式项目ID'
$env:BOOTSTRAP_SERVICE_ACCOUNT_FILE = 'C:/path/to/bootstrap-key.json'
node scripts/bootstrap-school.mjs --identity-verified 'C:/path/to/setup.json'
```

工具建立 `schools/school-01`（名称、洛杉矶时区、启用、开放家长申请）、两个已验证邮箱且无密码的账号，以及对应的 `members` 和 `users` 记录。项目 ID 与服务账号不一致、园所或任一邮箱已存在时停止且不写入。成功后输出两条一次性设置密码链接，所有者私下交给本人，勿保存或转发。管理员登录后先设置开关园时间和周期。隔离模拟器可用 `demo-` 项目和本机两个模拟器地址试运行（不提供服务账号）。

### 4. 上线前验证

用合成账号走通管理员、教师、家长和显示屏页面；测试已注册与未注册邮箱的密码重置响应和真实邮件投递；在真电视和扬声器上验证显示屏、播报和断线恢复。模拟器的链接不代表真实邮件已发送。

晚间归档：在 GitHub 使用上表前缀 RELEASE_ 配置正式项目的 `FIREBASE_PROJECT_ID` 和 `FIREBASE_SERVICE_ACCOUNT_JSON`，先运行 `check-config`，再手动运行 `scheduled`，确认写入正式项目后再开启 `ATTENDANCE_ARCHIVE_ENABLED`。脚本在线上模式下要求 `FIREBASE_PROJECT_ID` 与服务账号所属项目一致，否则不连接。

上线准备分支（2026-12-30）已完成：删除「测试重置学生出勤」（按钮、`testWipeDay` 规则和测试），家长请假申请收紧为今天到 30 天后。云端测试项目的园所记录如有 `testTools` 字段，部署新规则后可删除，已无作用。

先手动部署，再使用设有审批和保护措施的工作流。严禁部署测试模式的规则。先为试点开设合成账号，隐私事项获批后再为身份已核验的真实用户开设账号。分别回滚 Hosting 版本及与之兼容的规则，并记录迁移步骤。监控配额、清理任务、错误和账号权限撤销情况。规划未假定有托管备份，园方须批准恢复方案、数据保留方式及人工备用流程。本项目模板未创建任何实际 Firebase 项目。

## 在平板或电视上测试显示屏（局域网模式）

仅用于真机测试，只使用合成数据，并且只在可信的家庭或办公网络中运行。电脑和平板须连接同一 Wi-Fi。与 `dev:local` 一样，先将 Java 21 和 Firebase CLI 加入 `PATH`，然后运行：

```powershell
npm run dev:lan
```

命令会在单独端口启动模拟器（Auth 9199、Firestore 8181），然后在 5175 端口启动网页。首次没有快照时运行模拟器测试并写入合成数据。已有快照时直接恢复账号和 Firestore 数据，跳过会写入数据的测试。

1. 在输出的 `Network:` 行中找到 Wi-Fi 地址，例如 `http://192.168.x.x:5175/`。
2. 在平板的 Safari 中打开 `http://192.168.x.x:5175/display`，页面会自动登录显示屏账号。点击提示音按键（音符图标），应听到一声测试音。
3. 在电脑上打开 `http://127.0.0.1:5175/`，用家长账号登记到达或用教师账号操作。局域网地址只开放显示屏。
4. 如果平板打不开页面，检查 Windows 防火墙是否仅对所需测试设备放行相应端口。不要为 Node.js 或 Java 添加不受限制的入站规则。网络类型为「公用」时，防火墙默认拦截入站连接。
5. 测试完按一次 Ctrl+C，等终端显示 `LAN snapshot saved: .firebase/lan-data` 再关闭。下次执行 `npm run dev:lan` 自动恢复。强制结束进程或断电会丢失上次导出之后的操作。

模拟断网可关闭平板的 Wi-Fi，再重新连接。

### 保存与恢复局域网测试数据

- 在模拟器运行时另开终端执行 `npm run dev:lan:export`，生成独立快照 `.firebase/lan-backups/<时间戳>/`。记录命令输出的目录。升级前已在运行的旧进程须在停止前手动导出，最新的一份可按下述步骤恢复。
- 正常退出时先导出到 `.firebase/lan-next/`，核对 Auth 与 Firestore 文件后再替换 `.firebase/lan-data/`。Windows 上若 CLI 提示目录重命名失败，以脚本最后的 `LAN snapshot saved` 和路径确认保存结果。遇到不完整快照时保留现场，检查日志和已有备份。
- 恢复指定快照前先正常停止局域网模拟器。将现有的 `.firebase/lan-data/` 和可能存在的 `.firebase/lan-next/` 改名留存。将选定的整个备份目录复制为 `.firebase/lan-data/`，确认 `firebase-export-metadata.json` 位于该目录的第一层，再执行 `npm run dev:lan`。登录合成账号并核对名册和考勤。
- 快照含账号验证信息和完整的模拟器记录，只能保存在受保护的本机目录。只用合成数据，禁止上传、提交或放进网页静态目录。同一项目的本机模式与局域网模式会共用 CLI 的 Hub 定位文件，请分开运行。

## 家长、教师和显示屏局域网联调

这是单独启用的模拟器测试，不是 PWA 或生产部署。仅在可信、隔离的网络使用合成学生和合成账号；HTTP 未加密，同一网络可能截取账号和操作内容。不得输入真实儿童资料、真实密码或生产凭据。

开始前，检查 Windows 防火墙现有入站允许规则（包括按 Node.js、Java 程序放行的规则），将 TCP 5175、5176、8181 和 9199 限制为测试设备的 IP；已有的宽泛允许规则可能覆盖新增的限制。不要将模拟器端口映射到互联网。模拟器的管理接口可绕过 Firestore 规则，IP 检查和界面限制不是授权边界；防火墙只能降低风险。无法核实这些限制时，不要启动多端测试。

1. 电脑上先启动一份 `npm run dev:lan`，确认 Auth 9199 和 Firestore 8181 已运行，并包含合成账号、关联学生和考勤数据。不要对运行中的局域网模拟器执行 `npm run firebase:verify`，它会运行测试并写入数据。
2. 在项目目录另开 PowerShell，运行 `npm run dev:lan:accounts`。它只启动网页，使用已有模拟器，不导入数据或重置模拟器。若端口 5176 已占用则停止并报错。
3. 手机家长打开 `http://<电脑的私有 IPv4>:5176/parent`，另一设备教师打开同一地址的 `/teacher`；iPad 可打开 `/display`，也可继续使用原有的 5175 显示屏。电脑管理员使用 `http://127.0.0.1:5175/admin`，或本机 5176 的 `/admin`。
4. 电脑端「打印各端入口」默认填写本机的局域网地址。检查该地址与当前 Wi-Fi 网卡的 IPv4 一致，多网卡时可手动修改。家长或教师二维码使用 5176，原 5175 显示屏地址保留。旧的局域网 5175 家长链接可点击「打开家长登录页」进入 5176。手机打不开网页时先核对 Wi-Fi、电脑地址和防火墙规则限定的测试设备 IPv4。登录页能打开但提交后连接超时，检查 Auth 9199；卡在园所权限或接领状态时检查 Firestore 8181。
   家长须使用已获管理员关联学生的合成账号；教师可使用登录名和密码登录或申请教师账号。教师须有有效教师成员资格才能操作。5175 和 5176 是不同的浏览器来源，登录状态不会共享。
5. 发布送园到达功能时，先更新 Firestore 规则，再更新网页并刷新各端。用合成家长账号在「送园」点「我到了」，确认送园队列显示待签到、接园队列无新增。保持未签到，切到「接园」点「我到了」，核对接园队列的待补签到状态。教师在开园时段补填当天有效时间后，确认家长看到已签到、接园请求仍有效，观察教师及显示屏；取消登记，再次登记并由教师在当面核验后确认签退。断网时不得将未获服务端确认的操作视为成功。
6. 完成后关闭 5176 的终端。要停止模拟器时，在 5175 的终端按一次 Ctrl+C 并等待快照保存完成。

管理页面和教师页的管理员登录入口仅在电脑本机显示，但这不阻止使用模拟器 API 的设备直接访问模拟器或使用已有管理员凭据。局域网 HTTP 缺少 Web Crypto 时，教师登录名转换在该测试模式下使用兼容的 SHA-256 实现；这不会加密网络连接。测试前必须核实网络及防火墙，切勿将其用于真实数据。实际手机和 iPad 兼容性须逐台验证。

学生添加时间依赖配套的 Firestore 规则和网页代码。共享模拟器加载新规则前须征得所有者同意，并确认不会重启或清空数据；加载后刷新管理员页面，旧网页不能按新规则新增学生。未加载配套规则时，新网页无法读取时间记录或新增学生。生产规则及部署仍须单独批准。

初始合成数据中的家长登录邮箱为 `parent.school-01@example.test`，初始密码为 `sunflower-emulator-fixture`。该初始家长账号须仍在模拟器中且密码未修改。教师测试账号请在管理员端「教师名单」中添加或审核申请。管理员须在本机为测试家长关联所需的合成学生；新加入的学生不会自动关联。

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

教师在考勤确认重置。管理员在考勤报表中选择日期并展开「归档签退补记」。教师重置仅在隔离模拟器中通过上述配置显示；「归档签退补记」在上述配置和云端构建中都显示。考勤归档脚本的 `scheduled` 和 `backfill` 模式分别验证晚间归档及最近 365 个园所日期内的历史补档。清理使用单独的 `cleanup-emulator` 模式，仅可用于非默认端口的本机模拟器和以 `demo-sunflower-archive-` 开头的合成项目。该模式递归清理超过 365 个园所日期的归档及其子文档。

### 核对 GitHub Actions 运行配置

在仓库 **Settings → Secrets and variables → Actions** 下，分别用 **Variables → New repository variable** 和 **Secrets → New repository secret** 添加项目。两套工作流共用项目 ID，分别使用专用机密。

| 类别     | 配置名                          | 用途                                                                        |
| -------- | ------------------------------- | --------------------------------------------------------------------------- |
| Variable | `FIREBASE_PROJECT_ID`           | 两个脚本共用的 Firebase 项目 ID。考勤归档读取该项目下全部园所。             |
| Variable | `ATTENDANCE_ARCHIVE_ENABLED`    | 设为 `true` 才允许考勤定时归档、手动归档和历史补档。                        |
| Secret   | `FIREBASE_SERVICE_ACCOUNT_JSON` | 考勤归档专用服务账号完整 JSON。                                             |
| Variable | `BOARD_SCHOOL_ID`               | 公告及留言清理限定的园所文档 ID，取 `schools/{schoolId}` 中的 `schoolId`。  |
| Variable | `BOARD_CLEANUP_ENABLED`         | 设为 `true` 才允许定时和手动删除。手动 `preview` 可在关闭时运行。           |
| Secret   | `BOARD_CLEANUP_CREDENTIALS`     | 公告及留言清理专用服务账号完整 JSON，所属项目须匹配 `FIREBASE_PROJECT_ID`。 |

在仓库 **Actions** 里依次选择 **Attendance archive**（`scripts/archive-attendance.mjs`）或 **Expired announcements and teacher notes**（`scripts/cleanup-board.mjs`）。点 **Run workflow**，选对应环境分支和 `check-config`。进入此次运行的 **Summary**，查看各项是否已设置及开关是否启用。检查模式即使开关关闭也可使用，只检查配置是否存在和开关状态。JSON 解析、目标范围和 IAM 权限需在获批环境另行验证。

手动归档默认 `scheduled`，可选 `backfill`。清理默认 `preview`，可选 `delete`。前置检查发现执行所需设置缺失时会报错，并跳过业务脚本。启用前须核实项目、服务账号范围与授权。

GitHub Actions 调度要求显式启用 `ATTENDANCE_ARCHIVE_ENABLED` 并配置获批项目及归档身份。洛杉矶时间 20:50 是最早执行时间。工作流延迟时，以服务端记录的实际归档时间为准。生产启用和一年期满后的清理方式需另行批准。

在 GitHub 中手动点 **Run workflow** 仍按所选模式执行。以归档脚本运行时的洛杉矶时间为准。打开本次运行的 **Summary → Attendance archive** 查看结果。

- `check-config` 仅核对设置。`backfill` 只补历史日期，排除今天。
- `scheduled` 在 20:50 前会正常结束，摘要显示跳过及当地时间。到 20:50 后摘要按园所统计本次新保存、已有归档、截止时间后管理员已撤销而保持开放的数量。学校数量为零时不会生成归档。
- 20:50 归档不检查签退，未签退的学员照原样归档，报表显示「未记录签退」。管理员当面核实实际交接后，次日起可在「出勤报表」选该日期，用「归档签退补记」补记一次时间和原因。补记功能随云端构建发布，开启 `ATTENDANCE_ARCHIVE_ENABLED` 前须先部署包含该功能的 Hosting 版本。
- 若全部学员已离园，需要提前保存，请在应用里核对缺勤与签退，再确认「保存今日出勤」。成功后，管理员在同一天的「出勤报表」可用「撤销归档」恢复编辑。教师只能看到保存状态。若操作结果与页面不一致，核对目标项目、园所和园所日期。局域网模拟器与线上项目的数据各自独立。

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

## 园所公告和老师留言到期清理

所有者已批准 GitHub Actions 定时清理。工作流 `.github/workflows/board-cleanup.yml` 默认关闭。按洛杉矶园所日期计算，公告保留 14 天，老师及管理员所写的全部学生留言保留 7 天。发布当天算第 1 天，修改不会重算。第 15 天清理公告，第 8 天清理留言。

1. 在隔离环境核对默认分支保护、工作流、依赖锁文件和服务账号权限。使用单独授权的园所项目身份，限定到所需的数据库读取和删除操作。Admin SDK 绕过客户端规则，授权范围可能超过两个集合，须由所有者完成 IAM 审核。
2. 在 GitHub Actions 中按上表添加对应前缀，设置仓库变量 `FIREBASE_PROJECT_ID` 和 `BOARD_SCHOOL_ID`，专用服务账号 JSON 只放进机密 `BOARD_CLEANUP_CREDENTIALS`。在对应环境分支手动运行 preview。核对项目、园所、日期界线、两个集合的数量和免费额度。预演只读，日志仅含集合、日期、模式和数量。
3. 经单独批准启用时，将对应前缀的仓库变量 `BOARD_CLEANUP_ENABLED` 设为 `true`。定时任务每天在 UTC 02:17、08:17、14:17、20:17 运行，手动运行仍默认预演。只处理指定园所的 announcements 和 evaluations，按服务端读时间计算截止日期，每批最多 250 条，版本变化时停止并报错。只在明确选择 delete 或定时运行时删除。
4. 检查每天成功记录，失败后按同一范围重试。延迟、停用、凭据失效或配额不足会推迟实际删除。将启用变量改回 false 可停止后续定时清理。管理员打开应用时也会补清理。
