# Firestore 数据契约

所有 ID 均为不透明标识符。时间戳使用 Firestore `Timestamp` 类型。适用时，服务端时间戳与 `request.time` 比对验证。园所时区默认为 `America/Los_Angeles`，存储时使用 UTC 时间点。

| 路径 | 字段 |
| --- | --- |
| `users/{uid}` | `schoolIds`（由运营人员管理）、`displayName`、`contactEmail`（可选） |
| `schools/{sid}` | `name`、`timezone`、`active`、`parentEnrollmentOpen`（由运营人员管理） |
| `schools/{sid}/settings/pickup` | `address`（本机模拟器的园所接领地址）；本园管理员可写，获授权家长可读。 |
| `schools/{sid}/settings/opening` | `openingTime`（`HH:mm`，洛杉矶当地时间，每天相同）；仅本园有效管理员读写。尚未设置时文档不存在。 |
| `schools/{sid}/parentApplications/{uid}` | `displayName`、注册使用的 `email`、`status`（`pending` 或 `linked`）、`submittedAt`、首次关联的 `firstStudentId`、`reviewedAt` 和 `reviewedBy` |
| `schools/{sid}/members/{uid}` | `role`（`PARENT`、`TEACHER`、`DISPLAY` 或 `ADMIN`）、`displayName`、`active` |
| `schools/{sid}/students/{studentId}` | `displayName`、`active` |
| `schools/{sid}/attendanceDays/{day}/records/{studentId}` | `firstClockInAt`、`clockInAt`、`clockOutAt`。`day` 使用洛杉矶园所日期。 |
| `schools/{sid}/displayAttendanceDays/{day}/records/{studentId}` | 仅含 `status`（`checkedIn` 或 `pickedUp`）的展示投影，与考勤变更原子写入。本园工作人员及显示屏可读取当天投影；家长仅可直接读取自己获授权孩子的当天状态。 |
| `schools/{sid}/displayClockOutDays/{day}/records/{studentId}` | 仅含当天最近一次 `clockOutAt`；签退时与考勤原子写入，重新签到后保留。仅本园工作人员及显示屏可读取，家长不可读取。 |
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

管理员更换学生时，在同一事务中移除该家长的旧授权和学生引用，并建立新的一对记录。解除关联也成对删除。首次审批记录保留，家长仍可登录查看个人资料和该账号其余获授权的孩子。

## 本机共享考勤

管理员和教师订阅同一份名册及当天考勤。签到、签退和再次签到通过事务校验当前状态，并使用服务端时间。再次签到保留当天首次签到时间。日切换后读取新的日期路径，历史数据保留政策仍按发布流程确定。

本机管理员可查看包括当天在内最近 365 个园所日期的考勤。报表按选定月份逐日从服务端读取，并生成 PDF；最早月份可能仅覆盖部分日期。365 天是访问范围，不是数据保留或删除期限。

## 本机接领倒计时

家长和显示屏以服务端提交时间加上家长确认的分钟数计算同一个预计到园时间。同一孩子的获授权接领人共用当天这条记录。教师签退与移除该孩子倒计时在同一个事务中执行。

## 接领请求的原子性约束

使用事务创建 ID 不可更改的请求，以及以 `studentId` 为固定键的有效请求锁。安全规则通过 `getAfter`、`existsAfter` 和变更前的状态检查，要求两份文档一起变更。禁止单独创建或删除锁，也禁止使用与锁不匹配的请求 ID。完成或取消时，以原子操作更新请求并删除对应的锁。

显示屏目前可读取本园启用学生的姓名简写及当天的最小考勤状态投影。接领阶段的显示屏队列只读取有效请求锁。显示标签应与已获授权的源文档核验，并在能够安全获取前省略。家长只能读取自己的请求，以及自己获授权孩子的单条有效请求锁；不能列出队列或读取其他监护人的请求。遇到重复的到达请求时，只提示已有有效请求，避免泄露另一位监护人的身份。

显示屏先订阅启用学生的简写名册，再逐个订阅这些学生的当天考勤状态。由于规则需要核验每位学生的名册状态，不能直接查询整个考勤投影集合；无考勤投影的学生仍按待签到展示。每位学生需要单独的监听器，读操作随启用名册人数增长。

显示屏逐人实时订阅最后签退时间，并仅展示服务端确认的结果。已有的当天签退记录由工作人员界面在读取时补齐时间投影；如旧记录已再次签到且未保存上次签退时间，无法恢复该时间。投影访问范围不改变数据保留政策。

## 查询与索引

- 教师端和显示屏查询 `activePickups`，按 `arrivedAt` 排序。
- 家长端按 `guardianUid` 筛选自己的 `pickupRequests`，按 `arrivedAt` 排序。
- 会话查询使用 `participantIds array-contains uid`，按 `updatedAt` 排序。
- 消息查询限定近期时间范围，按 `expiresAt` 排序，每页最多 30 条，并使用游标分页。
- 清理任务按 `expiresAt` 查询 `messages` 集合组。

提交所需索引，并测试实际查询与安全规则是否兼容。无需查询消息正文时，避免为其建立索引。不存储儿童出生日期、住址、照片或医疗数据。
