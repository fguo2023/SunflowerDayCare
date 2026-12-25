# 第 13 阶段 · 多园所与多管理员（计划，暂不实施）

状态：暂缓。所有者 2026-12-24 决定，为简化软件，当前只允许一个园所、一个管理员。下面的设计已写好代码和测试，但在规则和界面中关闭，等本阶段获批后再启用。

## 当前限制（已实施）

- Firestore 规则用 `multiSchoolEnabled()`（返回 `false`）关闭：新建园所（`schools/{sid}` 的 `create`）和邀请管理员（`adminInvites` 的 `create`）。没有邀请时，加入管理和转让主管理员都无法进行。
- 管理页面不显示「添加园所」和添加园所面板（`AdminSchoolSelector` 的 `allowAdd` 默认 `false`）。
- 新学期开园日、导出和清除只需本园有效管理员（`schoolAdmin`）。因为只有一个管理员，管理员即主管理员。
- 模拟器测试 `tests/emulator/schools.test.ts` 中 6 项多园所 / 多管理员测试暂时 `test.skip`，另有一项测试确认新建园所和邀请都被拒绝。

## 已有设计（保留待启用）

- **新建园所**：`createSchool`（`src/features/admin/schools.ts`）。新建人必须是另一所有效园所的主管理员（`createdFrom`），成为新园所的 `ownerUid` 和管理员；园所编号为 `school-` 加 12 位小写字母数字；每个账号最多建 10 所（`schoolCreationCounts`，只增不减）；写入 `users/{uid}/adminSchools/{sid}` 供园所选择框使用。
- **邀请管理员**：`src/features/admin/schoolAdmins.ts`。只有主管理员可邀请；邀请绑定已验证邮箱，7 天有效，可撤销，只能使用一次，被停用后不能重放；不能覆盖已有的教师、家长等身份。
- **转让主管理员**：`kind: 'transfer'` 的邀请，接收人须已是有效管理员并接受；转让后旧邀请全部失效（`ownerSince`）。主管理员可停用其他管理员，不能停用自己。
- **关闭和删除园所**：只有主管理员可关闭园所并删除其全部数据（`deleteSchool`）。

## 启用步骤（获批后）

1. 规则中 `multiSchoolEnabled()` 改为返回 `true`。
2. 管理页面恢复「添加园所」：`AdminSchoolSelector` 传 `allowAdd`，在未选园所时渲染 `AddSchoolPanel`（需传入管理员邮箱）；加入管理员邀请、接受和转让的界面。
3. 新学期开园日、导出和清除改为只限主管理员（`schoolOwner`），其他管理员只看提醒。
4. 去掉 `schools.test.ts` 中的 `test.skip`，删除「暂时关闭」测试，全部模拟器测试通过。
5. 更新使用手册、`docs/DATABASE_DESIGN.md`、`docs/SECURITY_DESIGN.md`、`docs/DECISIONS.md`。

## 验收标准

工作范围须单独获批。不得引入计费，不得破坏跨园所隔离，不得允许用户自行分配角色。
