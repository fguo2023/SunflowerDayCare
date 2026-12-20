# Firestore 数据契约

所有 ID 均为不透明标识符。时间戳使用 Firestore `Timestamp` 类型。适用时，服务端时间戳与 `request.time` 比对验证。园所时区默认为 `America/Los_Angeles`，存储时使用 UTC 时间点。

| 路径 | 字段 |
| --- | --- |
| `users/{uid}` | `schoolIds`（由运营人员管理）、`displayName`、`contactEmail`（可选） |
| `schools/{sid}` | `name`、`timezone`、`active`、`parentEnrollmentOpen`（由运营人员管理） |
| `schools/{sid}/settings/pickup` | `address`（用于展示的园所接领地址）、`addressFields`（街道、城市、州、ZIP 邮编的分栏内容，可留空）。兼容已有的 `coordinates`（入口经纬度）和 `mapConfirmed`（手动核对状态）。本园管理员可写或删除，本园经批准的家长可读。仅存有旧版地址的记录继续有效。 |
| `schools/{sid}/settings/opening` | `openingTime`、`closingTime`（`HH:mm`，洛杉矶当地时间，每天相同，关园须晚于开园）；本园有效管理员读写，经批准的有效家长只读。尚未设置时文档不存在；旧版仅含开园时间的记录在补齐关园时间前不限制签到，也不触发关园提醒。 |
| `schools/{sid}/parentApplications/{uid}` | `displayName`、注册使用的 `email`、`status`（`pending` 或 `linked`）、`submittedAt`、首次关联的 `firstStudentId`、`reviewedAt` 和 `reviewedBy` |
| `schools/{sid}/teacherApplications/{uid}` | `displayName`、申请人声明的 `username`、`status`（`pending` 或 `approved`）、`submittedAt`；批准后另含 `reviewedAt`、`reviewedBy`。仅申请人本人及本园有效管理员可读取；批准与教师名单、成员资格原子写入。申请记录保留期限须在生产前批准。 |
| `schools/{sid}/teacherRecoveryRequests/{requestId}` | 随机编号；`displayName`、`status`、`submittedAt`；核验及完成时增加教师 UID、审核人及服务端时间。匿名者只可创建规定格式的申请，本园有效管理员可读取并按状态流转。保留期限及防滥用方案须在生产前批准。 |
| `schools/{sid}/parentContacts/{uid}` | `email`（选填联系邮箱）、`phone`（必填，格式 `000-000-0000`）；家长可修改自己的记录，本园管理员可读取待关联和已关联家长的记录，并仅可更改已关联家长的电话。 |
| `schools/{sid}/members/{uid}` | `role`（`PARENT`、`TEACHER`、`DISPLAY` 或 `ADMIN`）、`displayName`、`active`；本机访问码教师另有 `accessAccount: true`。 |
| `schools/{sid}/teacherRoster/{teacherId}` | `displayName`；登录账号另有 `accessAccount: true`，ID 为 Auth UID。新登录名账号含不可更改的 `username`（本园唯一、小写）；旧访问码账号无该字段。可选 `active: false` 表示停用；不存在时视为启用。仅本园有效管理员可读取和管理。账号名册与成员资格由规则要求原子创建、更新和删除；旧版仅姓名记录不授予权限。删除保留历史考勤及无权限 Auth 账号。 |
| `schools/{sid}/students/{studentId}` | `displayName`（英文名）、`preferredName`（可选）、`active` |
| `schools/{sid}/studentRosterMetadata/{studentId}` | `createdAt`（服务端添加时间）；选填 `enrolledOn`（入园日期，`YYYY-MM-DD`，只在新增学生时写入，学龄据此计算）；`deactivatedAt`（停用时由服务器写入，恢复时清除）；`graduatedAt`（毕业时由服务器写入）和选填 `graduatedOn`（管理员选择的毕业日期，`YYYY-MM-DD`）。毕业不可恢复，毕业字段不可删除或修改。以上写入须与对应管理记录同时进行。仅本园有效管理员可读取；新学生与记录及显示屏名册原子创建。应用不会为已有学生补造时间；只有本地模拟器种子数据会补充合成的假时间。 |
| `schools/{sid}/attendanceDays/{day}/records/{studentId}` | `firstClockInAt`、`clockInAt`、`clockOutAt`。`day` 使用洛杉矶园所日期。 |
| `schools/{sid}/attendanceArchives/{day}` | 可信归档任务维护的归档状态与 `archivedAt`、触发类型和归档版本；管理员重置前保存状态，常规归档在洛杉矶时间 20:50 运行。待实现。 |
| `schools/{sid}/attendanceArchives/{day}/records/{studentId}` | 当天考勤归档快照，保留原始签到、签退时间及必要的更正审计信息。报表仅读取此归档；20:50 后的记录次日按原日期补归档。具体字段和原子性尚待模拟器验证。 |
| `schools/{sid}/displayAttendanceDays/{day}/records/{studentId}` | 仅含 `status`（`checkedIn` 或 `pickedUp`）的展示投影，与考勤变更原子写入。本园工作人员及显示屏可读取当天投影；家长仅可直接读取自己获授权孩子的当天状态。 |
| `schools/{sid}/displayClockOutDays/{day}/records/{studentId}` | 含当天最新 `clockInAt` 与可选的最后一次 `clockOutAt`，与签到及签退原子写入，重新签到后保留上次签退。旧记录由已授权工作人员打开考勤时补齐。仅本园工作人员及显示屏可读取，家长不可读取。 |
| `schools/{sid}/pickupEstimateDays/{day}/records/{studentId}` | `minutes`（1 至 1,440 的整数）、`submittedAt`（服务端时间）。每个孩子每天使用一条预计到园记录。 |
| `schools/{sid}/displayRoster/{studentId}` | `label`（姓名简写）、`active`。管理员新增或更名时与学生记录一并写入。 |
| `schools/{sid}/guardians/{studentId}/grants/{uid}` | `authorized`、`relationship` |
| `schools/{sid}/members/{uid}/studentRefs/{studentId}` | 由运营人员管理的儿童引用，供家长查找儿童。授权以授权记录为准。 |
| `schools/{sid}/pickupRequests/{requestId}` | `day`、`studentId`、`guardianUid`、`status`（`arrived`、`reported`、`cancelled` 或 `completed`），以及适用的 `arrivedAt`、`parentCollectedAt`、`completedAt`、`completedBy` 或 `cancelledAt` |
| `schools/{sid}/activePickups/{studentId}` | `day`、`requestId`、`studentId`、显示所需的最少标签信息、`status`，以及适用的 `arrivedAt` 或 `parentCollectedAt` |
| `schools/{sid}/conversations/{cid}` | `participantIds`（两个不可更改的 UID）、`createdAt`、`updatedAt`。不含消息预览。 |
| `schools/{sid}/conversations/{cid}/messages/{mid}` | `senderId`、`text`、`createdAt`、`expiresAt` |
| `schools/{sid}/conversations/{cid}/readStates/{uid}` | `lastReadAt` |

## 家长账号与孩子关联

家长资料、园所成员资格和监护人授权均以 Firebase Auth 分配的 `uid` 关联。登录邮箱和密码由 Firebase Auth 管理；Firestore 的联系邮箱为选填资料。园方核验身份后在管理端选择学生，首次关联的事务同时创建家长成员资格和授权、写入学生引用并将申请标为已关联。同一园所内每个账号只提交一份申请。

登录后，家长按自己的 `studentRefs` 查找已关联孩子。每次读取儿童文档时，以有效园所、成员资格、儿童状态和对应 `grant` 校验权限。授权与资料写入 Firestore 后，同一个账号在另一台设备登录可读取同一份数据。撤销授权时应同时更新或移除对应引用。

学生有非空 `preferredName` 时各端优先显示该名称，否则使用 `displayName`。显示屏通常读取其简写投影；已确认缺席时可按学生 ID 直接读取启用学生的姓名文档并显示登记全名 `displayName`，由安全规则检查当天没有考勤、签退或接领记录。管理员保存姓名时与投影在同一事务写入。接领锁使用服务端学生记录生成的简写。

管理员更换学生时，在同一事务中移除该家长的旧授权和学生引用，并建立新的一对记录。解除关联也成对删除。首次审批记录保留，家长仍可登录查看个人资料和该账号其余获授权的孩子。

## 本机共享考勤

管理员和教师订阅同一份名册及当天考勤。签到、签退和再次签到通过事务校验当前状态，并使用服务端时间。再次签到保留当天首次签到时间。日切换后读取新的日期路径，历史数据保留政策仍按发布流程确定。

完整设置开关园时间后，Firestore 规则以服务端时间换算洛杉矶当地时间，限制教师首次及再次签到在开园时刻（含）至关园时刻（不含）之间；管理员签到和工作人员签退不受此限制。未设置或仅有旧开园时间时保留原有行为；不支持跨午夜营业。开关园时间的更改仅由本园有效管理员完成。

考勤列表实时读取当天记录；报表数据源与此不同。管理员报表仅读取归档快照，按选定月份从服务端读取并生成 PDF。每日洛杉矶时间 20:50 的归档成功前，当天报表不包含当天考勤；成功后显示归档内容。20:50 后的考勤次日归档任务按实际考勤日期补入并更新对应历史报表。管理员手动重置前先保存当前状态供报表使用，再重置活动状态；不得将签到更改为其他日期。归档和更正须保留执行时间、来源及审计记录。自动快照计划保留一年，但一年期满的安全删除机制尚未获批；不得使用 Firestore TTL。调度可能延迟或失败，因此 20:50 是计划时间而非服务保证。

计划中的管理员报表访问窗口为最近 365 个园所日期，最早月份可能仅覆盖部分日期；该窗口不是对归档一年期保存期限的替代。归档数据模型、并发一致性、旧考勤兼容及实际授权须在隔离模拟器验证后方可开放。

## 本机接领倒计时

家长和显示屏以服务端提交时间加上家长确认的分钟数计算同一个预计到园时间。同一孩子的获授权接领人共用当天的倒计时。首次确认时，写入倒计时和同日期的私有 `owners/{studentId}` 归属标记。倒计时记录只含分钟数、提交时间和是否已有归属。后续只有原提交者能更新，签退同时删除倒计时和归属。旧记录可在下一次成功确认时建立归属。

## 接领请求的原子性约束

使用事务创建 ID 不可更改的请求，以及以 `studentId` 为固定键的有效请求锁。安全规则通过 `getAfter`、`existsAfter` 和变更前的状态检查，要求两份文档一起变更。禁止单独创建或删除锁，也禁止使用与锁不匹配的请求 ID。完成或取消时，以原子操作更新请求并删除对应的锁。

显示屏目前可读取本园启用学生的姓名简写及当天的最小考勤状态投影；仅在当天确认缺席时逐个读取学生的登记全名。接领阶段的显示屏队列只读取有效请求锁。显示标签应与已获授权的源文档核验，并在能够安全获取前省略。家长只能读取自己的请求，以及自己获授权孩子的单条有效请求锁；不能列出队列或读取其他监护人的请求。遇到重复的到达请求时，只提示已有有效请求，避免泄露另一位监护人的身份。

显示屏先订阅并展示启用学生的简写名册，随后逐个订阅当天考勤。规则逐人校验学生是否在启用名册中。每位学生的服务端结果独立显示，确认无考勤投影后再进入缺席或待补签到组。考勤、签退及接领数据均同步后，缺席组按单个学生订阅全名，其他组保留简写；规则重新检查当前缺席条件。读取量随启用名册及缺席人数增长。依赖其他订阅的接领倒计时会在对应考勤与接领数据确认后补上。

显示屏逐人实时订阅最后签退时间，并仅展示服务端确认的结果。已有的当天签退记录由工作人员界面在读取时补齐时间投影；如旧记录已再次签到且未保存上次签退时间，无法恢复该时间。投影访问范围不改变数据保留政策。

## 查询与索引

- 教师端和显示屏查询 `activePickups`，按 `arrivedAt` 排序。
- 家长端按 `guardianUid` 筛选自己的 `pickupRequests`，按 `arrivedAt` 排序。
- 会话查询使用 `participantIds array-contains uid`，按 `updatedAt` 排序。
- 消息查询限定近期时间范围，按 `expiresAt` 排序，每页最多 30 条，并使用游标分页。
- 清理任务按 `expiresAt` 查询 `messages` 集合组。

提交所需索引，并测试实际查询与安全规则是否兼容。无需查询消息正文时，避免为其建立索引。不存储儿童出生日期、住址、照片或医疗数据。
