# Firestore 数据契约

所有 ID 均为不透明标识符。时间戳使用 Firestore `Timestamp` 类型。适用时，服务端时间戳与 `request.time` 比对验证。园所时区默认为 `America/Los_Angeles`，存储时使用 UTC 时间点。

| 路径 | 字段 |
| --- | --- |
| `users/{uid}` | `schoolIds`（由运营人员管理）、`displayName`、`contactEmail`（可选） |
| `schools/{sid}` | `name`、`timezone`、`active`、`parentEnrollmentOpen`（由运营人员管理） |
| `schools/{sid}/parentApplications/{uid}` | `displayName`、已验证的 `email`、`status`（`pending` 或 `linked`）、`submittedAt`、首次关联的 `firstStudentId` |
| `schools/{sid}/members/{uid}` | `role`（`PARENT`、`TEACHER`、`DISPLAY` 或 `ADMIN`）、`displayName`、`active` |
| `schools/{sid}/students/{studentId}` | `displayName`、`active` |
| `schools/{sid}/guardians/{studentId}/grants/{uid}` | `authorized`、`relationship` |
| `schools/{sid}/members/{uid}/studentRefs/{studentId}` | 由运营人员管理的儿童引用，供家长查找儿童。授权以授权记录为准。 |
| `schools/{sid}/pickupRequests/{requestId}` | `studentId`、`guardianUid`、`status`、`arrivedAt`、`completedAt`、`completedBy`、`cancelledAt` |
| `schools/{sid}/activePickups/{studentId}` | `requestId`、`studentId`、显示所需的最少标签信息、`arrivedAt` |
| `schools/{sid}/conversations/{cid}` | `participantIds`（两个不可更改的 UID）、`createdAt`、`updatedAt`。不含消息预览。 |
| `schools/{sid}/conversations/{cid}/messages/{mid}` | `senderId`、`text`、`createdAt`、`expiresAt` |
| `schools/{sid}/conversations/{cid}/readStates/{uid}` | `lastReadAt` |

## 家长账号与孩子关联

家长资料、园所成员资格和监护人授权均以 Firebase Auth 分配的 `uid` 关联。登录邮箱和密码由 Firebase Auth 管理；Firestore 的联系邮箱为选填资料。园方核验身份后在管理端选择学生，首次关联的事务同时创建家长成员资格和授权、写入学生引用并将申请标为已关联。同一园所内每个账号只提交一份申请。

登录后，家长按自己的 `studentRefs` 查找已关联孩子。每次读取儿童文档时，以有效园所、成员资格、儿童状态和对应 `grant` 校验权限。授权与资料写入 Firestore 后，同一个账号在另一台设备登录可读取同一份数据。撤销授权时应同时更新或移除对应引用。

## 接领请求的原子性约束

使用事务创建 ID 不可更改的请求，以及以 `studentId` 为固定键的有效请求锁。安全规则通过 `getAfter`、`existsAfter` 和变更前的状态检查，要求两份文档一起变更。禁止单独创建或删除锁，也禁止使用与锁不匹配的请求 ID。完成或取消时，以原子操作更新请求并删除对应的锁。

显示屏只读取有效请求锁。显示标签应与已获授权的源文档核验，并在能够安全获取前省略。家长只能读取自己的请求及有权访问的儿童记录，不能列出所有儿童。遇到重复的到达请求时，只提示已有有效请求，避免泄露另一位监护人的身份。

## 查询与索引

- 教师端和显示屏查询 `activePickups`，按 `arrivedAt` 排序。
- 家长端按 `guardianUid` 筛选自己的 `pickupRequests`，按 `arrivedAt` 排序。
- 会话查询使用 `participantIds array-contains uid`，按 `updatedAt` 排序。
- 消息查询限定近期时间范围，按 `expiresAt` 排序，每页最多 30 条，并使用游标分页。
- 清理任务按 `expiresAt` 查询 `messages` 集合组。

提交所需索引，并测试实际查询与安全规则是否兼容。无需查询消息正文时，避免为其建立索引。不存储儿童出生日期、住址、照片或医疗数据。
