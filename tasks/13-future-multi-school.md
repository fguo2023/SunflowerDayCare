# 第 13 阶段 · 多园所与多管理员（已取消）

状态：已取消。所有者 2026-12-25 决定不要多园所设计：只有一个园所（`school-01`）、一个管理员。

## 已删除（2026-12-25）

- 代码：`src/features/admin/schools.ts`（新建园所、园所列表、删除园所）、`schoolAdmins.ts`（邀请、接受、转让、停用管理员）、`SchoolLifecyclePanels.tsx`（添加 / 删除园所面板）、管理页园所选择框（`AdminSchoolSelector`）、园所名称旁的「删除园所」。管理页改为直接核对本账号是否为 `school-01` 的有效管理员。
- 规则：`multiSchoolEnabled`、`schoolOwner`、邀请相关函数，`schoolCreationCounts`、`users/{uid}/adminSchools`、`adminInvites`，园所的新建、转让、关闭和删除，成员的加入 / 恢复 / 停用管理员写入，以及删除中园所的读取和删除。剩余规则只会更严。
- 测试：`tests/emulator/schools.test.ts` 改为对抗性测试，确认以上请求全部被拒绝、管理员仍可管理本园；种子数据不再写 `ownerUid` 和 `adminSchools`。
- 页面地址不带园所（`?school=`），见 `docs/DECISIONS.md`。

## 保留

- 数据库路径仍为 `schools/{sid}/…`，规则仍按园所编号检查成员资格。测试种子中的第二所园（`school-02`）只用于跨园隔离测试。

## 2026-12-25 状态核对

- 局域网模拟器只读核对：一个园所，23 名学员。多园功能开关仍关闭。需确认是否重建第二园或由所有者自行添加。
- 类型检查、lint、202 项单元测试、构建通过，构建有体积提示。隔离模拟器当前配置通过 104 项，6 项暂缓的多园所测试跳过。全库格式检查仍提示另 4 个文件。邀请和移交的界面与局域网账号关联待确认。
