# 手动测试用例（逐步执行）

本文件列出 Sunflower Connect 所有可手动验证的功能，按「正常流程 → 边界情况 → 异常情况」分组，每条用例给出前置条件、步骤、预期结果和自动化覆盖情况。请按编号顺序执行，执行后在「结果」处打勾并记下备注。

- 🟢 正常：功能按设计完成的主流程。
- 🟡 边界：上限、下限、时间点、空数据、重复操作等临界情况。
- 🔴 异常：越权、非法输入、断网、错误顺序等应被拒绝或给出提示的情况。
- 「自动化」一栏写明已有的自动测试（`单元` 为 `tests/unit`，`模拟器` 为 `tests/emulator`，均用合成数据）。写「仅手动」的用例只能由人工确认，例如真机、声音、通知和视觉效果。

## 0. 测试准备

### 0.1 环境

1. 只在局域网测试版上执行。电脑运行 `npm run dev:lan`（管理员、教师、显示屏，端口 5175），手机家长端用 `npm run dev:lan:accounts`（端口 5176，手机打开 `http://电脑局域网 IP:5176/`）。
2. 测试会改写局域网模拟器中的数据。开始前先运行 `npm run dev:lan:export` 备份，测完可按 `docs/DEPLOYMENT.md` 恢复。
3. 只使用合成数据（如 Avery Lin、Blair Chen）。不要输入真实儿童姓名、电话或邮箱。
4. 准备三台设备或三个浏览器窗口：电脑 A（管理员）、电脑 B 或平板（教师 / 显示屏）、手机（家长）。同一浏览器测试不同角色时，请用无痕窗口或不同浏览器，避免登录状态互相覆盖。

### 0.2 账号（密码均为 `sunflower-emulator-fixture`）

| 角色   | 登录方式                                                                                                                                                           |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 管理员 | `admin.school-01@example.test`，打开 `/admin`                                                                                                                      |
| 家长   | `parent.school-01@example.test`，手机打开 5176 端口的家长端                                                                                                        |
| 教师   | 先执行 M-01 新建教师账号，用它登录 `/teacher`。在 `/teacher` 点「管理员登录」也能进入，但此时按管理员权限操作，不受开园时间限制，D-04、I-06 等必须用真正的教师账号 |
| 显示屏 | 在 `/display` 用管理员账号登录                                                                                                                                     |

### 0.3 统一界面设置

1. 每个设备在中文界面点顶部花朵图标，直到出现 💬（标准用语）。本文件的按钮名称都按标准用语书写。
2. 「字号」保持「标准」。用例 P 组会单独测试切换。

### 0.4 时间相关的提示

- 教师只能在开关园时间内签到。若在非开园时间测试，先在 L-01 把开关园时间设成覆盖当前时间，测完改回。
- 「保存今日出勤」「撤销归档」只针对当天。请避开午夜前后执行 I 组用例。
- 所有日期和时间按洛杉矶时间计算。

---

## A. 登录、密码与账号

#### A-01 🟢 管理员登录

1. 打开 `/admin`，输入管理员邮箱和密码，点「登录」。

- 预期：进入「园所管理」，顶部显示当前账号；导航按钮手机每行三个、宽屏一行。
- 自动化：仅手动（账号与权限由模拟器 `firebase` 覆盖）。
- 结果：☐ 通过 ☐ 失败　备注：

#### A-02 🔴 错误密码

1. 在任一登录页输入正确邮箱和错误密码，点「登录」。

- 预期：提示登录失败，不进入页面，不透露账号是否存在。
- 自动化：仅手动。
- 结果：☐ 通过 ☐ 失败　备注：

#### A-03 🟢 管理员更改密码

1. 登录后点顶部「更改密码」，输入当前密码和两次新密码并保存。
2. 退出，用新密码登录；再改回原密码。

- 预期：新密码可登录，旧密码不可登录。
- 自动化：模拟器 `firebase` — changing an account password requires the current password。
- 结果：☐ 通过 ☐ 失败　备注：

#### A-04 🔴 更改密码时当前密码错误 / 两次新密码不一致

1. 在「更改密码」中输入错误的当前密码。
2. 再试一次，两次新密码输入不同。

- 预期：两次都提示错误，密码不变。
- 自动化：模拟器 `firebase`（当前密码校验）；两次不一致为仅手动。
- 结果：☐ 通过 ☐ 失败　备注：

#### A-05 🟢 家长忘记密码

1. 在家长登录页点「忘记密码？」，输入家长登录邮箱并提交。

- 预期：提示已发送重置链接（模拟器中链接在模拟器日志里，不会真的发邮件）。
- 自动化：单元 `passwordReset`；模拟器 `passwordReset`。
- 结果：☐ 通过 ☐ 失败　备注：

#### A-06 🟡 忘记密码时输入不存在的邮箱

1. 在「忘记密码？」中输入 `nobody@example.test`。

- 预期：显示与成功相同的提示，不透露账号是否存在。
- 自动化：单元 `passwordReset` — treats a nonexistent account the same as success。
- 结果：☐ 通过 ☐ 失败　备注：

#### A-07 🔴 已登录角色访问其他角色页面

1. 家长登录后，在同一浏览器手动打开 `/admin` 和 `/teacher`。
2. 教师登录后打开 `/admin`。

- 预期：不显示管理功能，只看到登录入口或本角色内容；数据由规则拒绝。
- 自动化：单元 `App` — role views have no navigation to other roles；模拟器 `firebase` — rules enforce membership。
- 结果：☐ 通过 ☐ 失败　备注：

#### A-08 🟢 退出登录

1. 在各角色页面点「退出」。

- 预期：回到登录页，刷新后仍是未登录状态。
- 自动化：仅手动。
- 结果：☐ 通过 ☐ 失败　备注：

---

## B. 家长注册与关联

#### B-01 🟢 家长注册

1. 用另一个浏览器打开家长端，点「注册家长账号」。
2. 填写姓名、登录邮箱（如 `parent.test1@example.test`）、密码（至少 6 位），选择关系「妈妈」，填写孩子姓名（必填，如 `Blair Chen`），提交。

- 预期：显示「等待园方关联孩子」和申请编号。
- 自动化：单元 `parentRegistration`；模拟器 `parentApplication` — a parent applies with child names and no phone。
- 结果：☐ 通过 ☐ 失败　备注：

#### B-02 🔴 注册必填项缺失或格式错误

1. 姓名只填空格提交。
2. 邮箱填 `abc`。
3. 密码填 5 位。
4. 电话填不完整的号码。
5. 孩子姓名留空或只填空格。
6. 用直接 SDK 请求提交不带 `childNames` 的申请。

- 预期：逐项提示错误，不提交；孩子姓名提示「请输入孩子姓名，不能只有空格。」。第 6 步被服务器拒绝。
- 自动化：单元 `parentRegistration`、`phoneInput`；模拟器 `parentApplication` — child names and phone are validated。
- 结果：☐ 通过 ☐ 失败　备注：

#### B-03 🟡 只填必填项注册

1. 不填联系邮箱和电话，只填姓名、登录邮箱、密码、关系和孩子姓名，提交。

- 预期：注册成功。
- 自动化：单元 `parentRegistration` — phone and contact email are optional; children are required。
- 结果：☐ 通过 ☐ 失败　备注：

#### B-04 🟡 关系选「其他」并填写说明

1. 注册时关系选「其他」，中文填 6 个字（再试 7 个字）。

- 预期：可以输入，但 7 个中文字时点「创建账号」不会提交，浏览器在该栏弹出「中文最多 6 个字…」的提示；6 个中文字（或 20 个英文字母）可以注册。
- 自动化：单元 `guardianRelationship` — a Chinese note fits 6 characters。
- 结果：☐ 通过 ☐ 失败　备注：

#### B-05 🟢 管理员关联孩子

1. 管理员打开「待关联家长」，确认每条申请默认只显示家长姓名、待关联状态和「管理」。点 B-01 家长姓名行的「管理」，核对申请编号。
2. 需要时点「修改」或「补填」更正电话、联系邮箱或关系。
3. 选择学生 Blair Chen，勾选「我已核验接领人身份、核对申请编号，并确认此人有权接领该学生。」，点「批准并关联」。

- 预期：「待处理」总数减 1；家长刷新后只看到 Blair Chen 的卡片。
- 自动化：模拟器 `firebase` — only the school admin can approve applications；`parentApplication` — the administrator corrects a parent。
- 结果：☐ 通过 ☐ 失败　备注：

#### B-05b 🔴 未勾选核验就批准

1. 点另一位待关联家长的「管理」，选好学生、勾选核验框，再点「收起」。确认申请编号、联系方式、学生选择和核验框均收起，其他家长的展开状态独立。重新展开后再选择学生，但不勾选核验框，直接点「批准并关联」。

- 预期：不会批准，浏览器在核验框处提示必须勾选；家长仍在「待关联家长」里。
- 自动化：仅手动。
- 结果：☐ 通过 ☐ 失败　备注：

#### B-06 🟢 已关联家长管理

1. 打开「已关联家长」→「管理」，修改电话、联系邮箱和与孩子的关系。
2. 点「添加关联学生」再关联一个孩子，然后「解除关联」。

- 预期：家长端立即看到孩子增减；关系变化后接领队列显示新关系。
- 自动化：模拟器 `guardianRelationship` — only the administrator sets or changes the relationship。
- 结果：☐ 通过 ☐ 失败　备注：

#### B-07 🔴 家长只能看到自己关联的孩子

1. 用 B-01 的家长登录，确认只看到 Blair Chen，看不到 Avery Lin。

- 预期：其他孩子的姓名、留言和请假都不可见。
- 自动化：模拟器 `firebase` — verified parents can read only authorized children。
- 结果：☐ 通过 ☐ 失败　备注：

#### B-07b 🟢 登录后显示孩子和关系

1. 用 B-05 已关联 Blair Chen 的家长登录，查看页面标题下方。
2. 管理员在「已关联家长」把关系改为「外婆」，家长端再看。
3. 再关联一个孩子并把关系选「其他」填说明；然后解除其中一个关联。
4. 用尚未关联孩子的家长登录。

- 预期：标题正下方每个孩子一个圆角标签，显示「孩子姓名 关系」（姓名加粗），宽屏可并排、手机按需换行，如「Blair Chen 妈妈」；改关系后显示「外婆」；「其他」显示家长填写的说明；解除关联后该行消失。未关联时不显示这一块。关系取自园方确认的关联记录，不是申请时填写的内容。
- 自动化：单元 `parentLinkedChildren`。
- 结果：☐ 通过 ☐ 失败　备注：

#### B-08 🟢 家长修改个人资料

1. 家长点「个人资料」，修改姓名、电话、联系邮箱，保存。

- 预期：保存后自动收起；邮箱和电话可留空；登录邮箱不能在此修改。
- 自动化：单元 `App` — requires a name and leaves the email optional in the parent profile form。
- 结果：☐ 通过 ☐ 失败　备注：

---

## C. 送园（签到前）

#### C-00 「我到了」按孩子当天签到状态分流

1. 用同一合成家长关联两个孩子，甲未签到、乙已签到。在甲卡片先发预计时间与留言，再点「我到了」。
2. 确认甲在教师和管理员的送园队列中只出现一次，显示「已到园，待签到」，接园队列无甲，出勤仍为未签到。取消送园到达，确认时间消失、留言保留。
3. 在乙卡片点「我到了」，核对只有乙进入接园队列。取消乙的到达后，再为甲报到。
4. 老师核实甲并签到。确认送园到达已清除，家长端切换到接园，甲再次点「我到了」才进入接园队列。当天归档后两种到达都不能提交。

- 自动化：`pickupReadyDropoff` 单元及模拟器测试。

#### C-01 🟢 家长发送预计到园时间

1. 家长端，孩子未签到时，在「送园」选择「15 分钟」，在确认框点「确认发送」。

2. 不点「修改时间」，直接在下方「出勤留言」输入「路上堵车」，点「发送留言」。
3. 另一个孩子点「自定义」，用 − 和 + 调到 17 分钟后点「确认」；再试一次点「取消」。

- 预期：区域收起，显示已发送的时间，出勤留言框仍在下方；第 2 步留言直接发出，留言框随即收起，只显示「您的留言」和「修改时间」「更新留言」「删除留言」「撤回预计时间」（手机上两行两列），时间不变；点「更新留言」才展开输入框并填入原留言，「取消」收回。第 3 步发送约 17 分钟后的到园时间，取消则不发送，焦点回到「自定义」。8 个分钟按钮排成两行，每个一样宽；「我到了」按钮不撑满整行。教师端「送接」→「送园」的「今天预计到园」出现该孩子；显示屏在该孩子旁显示预计到园时间。
- 自动化：模拟器 `pickupReadyDropoff` — a linked parent sends a drop-off estimate before check-in；单元 `pickupReadyDropoff` — the display shows a drop-off estimate、after sending a time, a message can be sent without Change、drop-off offers a custom time after the seven presets。
- 结果：☐ 通过 ☐ 失败　备注：

#### C-02 🟢 家长只发出勤留言（不选时间）

1. 家长在「出勤留言」输入「今天晚到」，点「发送留言」。

- 预期：显示「您的留言」，留言框收起，点「更新留言」展开后可改，或「删除留言」；分钟按钮仍在，可再补时间，此时没有「修改时间」；显示屏不显示留言。
- 自动化：单元 `pickupReadyDropoff` — after a message alone, the minute buttons stay；模拟器 `pickupReadyDropoff` — message-only drop-offs never appear in display queries。
- 结果：☐ 通过 ☐ 失败　备注：

#### C-03 🟡 出勤留言 20 字上限

1. 输入 20 个字（含表情符号），再输入第 21 个字。

- 预期：可以继续输入，但计数变为「21/20」，出现提示「请用单行文字，最多20个字。」，「发送留言」（或「更新留言」）不可点；删回 20 字后可发送。
- 自动化：单元 `pickupReadyDropoff` — drop-off messages fit a single line of twenty Unicode characters。
- 结果：☐ 通过 ☐ 失败　备注：

#### C-04 🟡 修改和撤回预计时间

1. 点「修改时间」改成 30 分钟并确认。
2. 再点「撤回预计时间」。

- 预期：教师端和显示屏随之更新或消失；留言不受影响。
- 自动化：模拟器 `pickupReadyDropoff` — an open administrator attendance list receives the time, message and withdrawal live。
- 结果：☐ 通过 ☐ 失败　备注：

#### C-05 🟢 勾选「仅管理员可见」

1. 家长发出勤留言时勾选「仅管理员可见」。

- 预期：管理员端显示该留言并带「仅管理员可见」标记；教师端看不到；家长端显示已勾选。
- 自动化：模拟器 `pickupMessages` — a message marked administrators only is hidden from teachers；单元 `pickupMessages`。
- 结果：☐ 通过 ☐ 失败　备注：

#### C-06 🟢 工作人员阅读、回复和删除出勤留言

1. 教师打开「送接」，在「待读出勤留言」点「已读」。
2. 家长发第二条留言，教师点「回复」，写 20 字以内回复。
3. 家长再发一条，管理员点「删除」→「确认删除」。

- 预期：家长依次看到「园方已读，暂未回复」、「园方回复」，删除后家长端也消失；「送接」按钮下的待读数随之变化。
- 自动化：模拟器 `messageSeen`、`messageReplies`、`pickupReadyDropoff` — staff delete a drop-off message for everyone and keep the time。
- 结果：☐ 通过 ☐ 失败　备注：

#### C-07 🟡 回复只能一次，且家长改留言后回复消失

1. 对已回复的留言确认没有第二个「回复」按钮。
2. 家长修改该留言。

- 预期：原回复删除，留言重新变为待读。
- 自动化：模拟器 `messageReplies` — the sender withdrawing the message takes the reply with it；单元 `pickupMessages` — a reply shows instead of the button。
- 结果：☐ 通过 ☐ 失败　备注：

#### C-08 🟡 超过 3 条待读留言

1. 让 4 个以上孩子的家长（或同一家长的多个孩子）各发一条出勤留言。

- 预期：先显示 3 条，「显示其余 N 条」展开其余；标题旁有「全部已读」。
- 自动化：单元 `pickupMessages` — a long inbox shows three messages first。
- 结果：☐ 通过 ☐ 失败　备注：

#### C-09 🟡 名单外的孩子发了到园时间

1. 选一个今天不在应到名单的孩子（如普通周六的常规班学员），让其家长发预计到园时间。闭园日未加入名单的学员见 C-09a。

- 预期：「今天预计到园」中该孩子标「今日名单外」；不会因此加入签到名单，也不计缺席；显示屏列在「名单外送园」。
- 自动化：单元 `pickupReadyDropoff` — staff see off-list drop-offs without adding anyone to check-in actions。
- 结果：☐ 通过 ☐ 失败　备注：

#### C-09a 🔴 闭园日名单外的孩子不能送园和接园

1. 把今天设为闭园日（可设开园时间），只把一名合成学员加入今天的名单；用另一名学员的家长账号打开家长页。
2. 管理员给这名名单外的学员签到，再看家长页。

- 预期：第 1 步卡片显示「今天园所闭园（名称），孩子不在今天的名单上，不能登记送园和接园。如需入园，请联系园方。」，没有「向日葵到啦」、分钟按钮和留言框；名单内学员照常。直接用 SDK 发送预计时间、到达、留言都被服务器拒绝。第 2 步签到后提示消失，可照常接园。
- 自动化：模拟器 `closureDayParent`；单元 `pickupReadyDropoff` — a child not on a closure day list cannot be dropped off or picked up。
- 结果：☐ 通过 ☐ 失败　备注：

#### C-10 🟢 签到清除预计时间和出勤留言

1. 为 C-01 / C-02 的孩子签到。

- 预期：「今天预计到园」和待读出勤留言中该孩子消失；家长端「送园」区变为接园状态。
- 自动化：模拟器 `pickupReadyDropoff` — check-in ends it；`messageReplies` — the reply goes with the message: check-in。
- 结果：☐ 通过 ☐ 失败　备注：

#### C-11 🟢 「送园 / 接园」自动展开和收起

1. 有孩子未签到时打开「送接」。
2. 全部签到后再看。
3. 家长点「我到了」。

- 预期：步骤 1 送园展开、接园收起；步骤 2 反过来；步骤 3 接园总会展开。手动点过标题后，情况变化时重新自动安排。
- 自动化：单元 `pickupReadyDropoff` — 花朵送接 opens 追光入园 until everyone is checked in。
- 结果：☐ 通过 ☐ 失败　备注：

#### C-12 🔴 断网时发送

1. 在留言框先输入文字，然后手机开飞行模式。
2. 尝试发送预计时间或留言。
3. 关闭飞行模式，等页面恢复。

- 预期：断网后页面只显示「正在检查园所权限…」，看不到孩子卡片，所以无法发送，也不显示「已发送」。联网后孩子卡片恢复，之前输入的文字不保留，也不会自动补发（管理员送接页没有这条留言）。
- 自动化：仅手动（规则：不离线排队）。
- 结果：☐ 通过 ☐ 失败　备注：

---

## D. 签到与出勤

#### D-01 🟢 教师单个签到

1. 教师打开「出勤」，在 Avery Lin 旁点「签到」，确认姓名。

- 预期：状态变为「已签到」并显示时间；显示屏同步更新；管理员端显示「签到人」。
- 自动化：模拟器 `attendanceSave` — a check-in records the staff account and name；单元 `AttendancePanel`。
- 结果：☐ 通过 ☐ 失败　备注：

#### D-02 🟢 「签到剩余学员」

1. 教师在「全部」点「签到剩余学员（N）」，核对弹窗中的姓名后确认。

- 预期：所有未签到且未请假的学员签到；请假学员不在名单中。
- 自动化：单元 `clockInAllAction`。
- 结果：☐ 通过 ☐ 失败　备注：

#### D-03 🟡 没有人等待签到

1. 全部签到后查看出勤页。

- 预期：「签到剩余学员」按钮隐藏；人数为 0 的筛选不能选。
- 自动化：单元 `clockInAllAction` — clock in all is hidden when nobody is waiting。
- 结果：☐ 通过 ☐ 失败　备注：

#### D-04 🔴 教师在开关园时间外签到

1. 把开关园时间设为不含当前时间（L-01），教师尝试签到。

- 预期：被拒绝并提示；管理员仍可签到。
- 自动化：模拟器 `attendanceFeeds` — school hours … restrict teacher check-ins but not administrator check-ins。
- 结果：☐ 通过 ☐ 失败　备注：

#### D-05 🔴 两位老师同时签到同一孩子

1. 两台设备同时点同一孩子的「签到」。

- 预期：只记录一次签到，另一台显示最新状态。
- 自动化：模拟器 `attendanceFeeds` — simultaneous teacher check-ins commit once。
- 结果：☐ 通过 ☐ 失败　备注：

#### D-06 🟢 出勤筛选

1. 依次点「全部」「等待签到」「已签到」「已签退」「请假」。

- 预期：每个筛选只列出对应学员，人数正确；没有请假学员时「请假」不显示。
- 自动化：单元 `AttendancePanel` — the leave filter is hidden when no student on the list is on leave。
- 结果：☐ 通过 ☐ 失败　备注：

#### D-07 🟡 未签到学员显示「待签到」

1. 开园前在老师出勤页和显示屏查看未签到学员。
2. 开园后再看；再在没设开关园时间的园所看。

- 预期：任何时候都显示「待签到」，筛选按钮也叫「待签到」，不出现「缺席」；请假学员显示「请假」。缺席只在出勤报表中统计（当天应到、未请假且没有签到）。
- 自动化：单元 `App` — shows attendance filters and uses the TV order for teacher cards；the display never calls a student absent, even during school hours。
- 结果：☐ 通过 ☐ 失败　备注：

#### D-08 🟢 标记已就绪

1. 在已签到学员旁点「标记已就绪」。
2. 再点「取消就绪」。

- 预期：家长端显示「（姓名）已准备好，可以来接了（时间）」，取消后消失；签退后自动清除。
- 自动化：模拟器 `pickupReadyDropoff` — staff mark a checked-in child ready；单元 `pickupReadyDropoff` — teacher cards offer ready only once a child is checked in。
- 结果：☐ 通过 ☐ 失败　备注：

#### D-09 🔴 未签到的孩子不能标记已就绪

1. 找一个未签到学员。

- 预期：没有「标记已就绪」按钮。
- 自动化：单元 `pickupReadyDropoff`；模拟器 `pickupReadyDropoff` — the rules refuse forged ready records。
- 结果：☐ 通过 ☐ 失败　备注：

#### D-10 🟢 管理员补签到

1. 管理员为没签到、家长已来接的孩子点「补签到并签退」或「确认补签到」。

- 预期：先补签到再签退，记录完整。
- 自动化：单元 `App` — offers either make-up check-in or confirmed pickup；`demoAttendance` — makes up a missed check-in and clocks out atomically。
- 结果：☐ 通过 ☐ 失败　备注：

#### D-11 🟡 已签退后再次签到

1. 管理员为已签退的孩子点「再次签到」，确认。

- 预期：开始新的在园记录，原签到时间保留；家长可以重新登记接领。
- 自动化：单元 `AttendancePanel` — repeat check-in last；模拟器 `attendanceFeeds` — a parent can plan another pickup only after staff check the child in again。
- 结果：☐ 通过 ☐ 失败　备注：

---

## E. 接园与签退

#### E-01 🟢 家长设置倒计时

1. 孩子已签到后，家长在「您还有几分钟到园？」点「10 分钟」，用「+」改成 11，点「确认」。

- 预期：显示倒计时（含秒）；教师端接领队列显示「预计接领 · 关系」；显示屏显示倒计时；开启语音的显示屏读出预计时间。
- 自动化：单元 `App` — parent countdown shows seconds；模拟器 `firebase` — guardians share a server-timed countdown with only the school display。
- 结果：☐ 通过 ☐ 失败　备注：

#### E-02 🟡 自定义分钟数和 1 分钟下限

1. 点「自定义」，用「−」减到 1。

- 预期：到 1 分钟时「−」不可用。
- 自动化：仅手动（组件行为）。
- 结果：☐ 通过 ☐ 失败　备注：

#### E-03 🟡 倒计时到零

1. 设 1 分钟，等到时间到。

- 预期：显示「预计到园时间已到」，停在零；显示屏显示「时间已到」。
- 自动化：单元 `schoolPickupTime` — rounds the parent countdown … and stops at zero。
- 结果：☐ 通过 ☐ 失败　备注：

#### E-04 🟢 家长点「我到了」

1. 家长点「我到了」。

- 预期：教师和管理员的接领队列显示「关系 · 家长姓名」和到达时间；显示屏只显示关系（如「妈妈已到园」）并播放提示音（已开启时）；「接园」段自动展开。
- 自动化：模拟器 `guardianRelationship` — an arrival names the parent for staff and only the relationship for the display；单元 `displaySync`。
- 结果：☐ 通过 ☐ 失败　备注：

#### E-05 🟢 当面核验后确认接领并签退

1. 教师当面核验接领人，点「确认接领并签退」。

- 预期：孩子变为「已签退」，从接领队列移除；显示屏更新；家长端接送区结束。
- 自动化：模拟器 `firebase` — guardians and staff synchronize pickup requests without bypassing handoff checks；单元 `App` — removes only the server-confirmed visit。
- 结果：☐ 通过 ☐ 失败　备注：

#### E-06 🟡 家长忘记点「我到了」

1. 不点「我到了」，教师直接为在园孩子签退。

- 预期：可以签退。
- 自动化：单元 `demoAttendance` — a teacher can confirm handoff for a checked-in child without a parent pickup。
- 结果：☐ 通过 ☐ 失败　备注：

#### E-07 🟢 接领留言

1. 孩子签到后，家长发「奶奶来接」。
2. 教师在「接园」段「待读接领留言」点「已读」，再「回复」。

- 预期：同 C-06；签退后留言和回复自动清除，之后不能再发。
- 自动化：模拟器 `pickupMessages` — clock-out deletes the pickup message and no new one is accepted after it；单元 `pickupMessages`。
- 结果：☐ 通过 ☐ 失败　备注：

#### E-08 🔴 签到前和签退后不能发接领留言

1. 孩子未签到时查看接园区；签退后再查看。

- 预期：两种情况都没有接领留言输入框。
- 自动化：单元 `pickupMessages` — offers the message once the child is in school, not before check-in or after pickup。
- 结果：☐ 通过 ☐ 失败　备注：

#### E-09 🟢 两位家长同时为一个孩子登记

1. 两个关联家长账号都为同一孩子设倒计时。

- 预期：各自的倒计时互不禁用；队列显示提交人关系。
- 自动化：单元 `App` — shows an existing pickup without disabling the other caregiver’s buttons。
- 结果：☐ 通过 ☐ 失败　备注：

#### E-10 🟢 签退剩余所有学员

1. 管理员点「签退剩余所有学员」，核对名单后「全部签退」。

- 预期：所有在园学员签退。
- 自动化：模拟器 `attendanceFeeds` — staff can complete two separate pickups。
- 结果：☐ 通过 ☐ 失败　备注：

#### E-11 🔴 「我到了」不能代替核验

1. 家长点「我到了」后，检查系统没有任何自动签退。

- 预期：必须由工作人员确认才签退。
- 自动化：模拟器 `firebase` — without bypassing handoff checks。
- 结果：☐ 通过 ☐ 失败　备注：

#### E-12 🟡 取消到达

1. 家长点「我到了」后取消。

- 预期：恢复为原来的倒计时，其他孩子不受影响。
- 自动化：单元 `App` — cancels the shared arrival for one child and leaves its previous countdown intact。
- 结果：☐ 通过 ☐ 失败　备注：

#### E-13 🟡 关园提醒

1. 在关园前 10 分钟内查看家长端。

- 预期：只对确认在园的孩子显示关园提醒；闭园日不提醒。
- 自动化：单元 `App` — closing reminders use the final ten minutes；`closing reminder names only children confirmed to be at school`。
- 结果：☐ 通过 ☐ 失败　备注：

---

## F. 请假

#### F-01 🟢 家长申请请假

1. 家长点「请假」→「申请请假」，选孩子、开始和结束日期（明天到后天），填原因，点「发送申请」。

- 预期：显示已送达并自动收起；列在「等待审批」；管理员「请假消息」标签数加 1，「待处理」加 1。
- 自动化：模拟器 `leaveRequests` — a parent asks for leave for a linked child；单元 `AdminLeaveRequests` — the navigation count is only pending requests。
- 结果：☐ 通过 ☐ 失败　备注：

#### F-02 🟡 一天的请假和跨月请假

1. 开始和结束选同一天。
2. 再申请一次跨月请假（如 1 月 30 日到 2 月 2 日）。

- 预期：一天显示 1 天；跨月申请在两个月的筛选中都能找到，天数首尾都算。
- 自动化：单元 `AdminLeaveRequests` — a request across months shows in both；`a request line counts its calendar days`。
- 结果：☐ 通过 ☐ 失败　备注：

#### F-03 🟡 请假日期范围

1. 尝试申请 31 天前和一年后的日期。

- 预期：测试版只允许 30 天前到一年后，超出的日期不能选。
- 自动化：模拟器 `leaveRequests` — parents ask for leave from 30 days back (test version)。
- 结果：☐ 通过 ☐ 失败　备注：

#### F-04 🟢 家长修改原因和撤回

1. 在待审批的申请上修改原因。
2. 再撤回。

- 预期：修改后管理员看到新原因；撤回后申请删除，本次页面显示「已撤回」。
- 自动化：模拟器 `leaveRequests` — a parent withdraws only their own pending request；单元 `parentLeaveRequestItem`。
- 结果：☐ 通过 ☐ 失败　备注：

#### F-05 🟢 管理员同意

1. 管理员在「请假消息」→「待审批」点开申请，填写回复，点「同意」。

- 预期：自动登记请假；家长看到「已同意」和回复；出勤和显示屏在请假日显示「请假」，不显示原因。
- 自动化：模拟器 `leaveRequests` — approval records the leave and its display copy in the same write；`studentLeaves` — the display sees dates but never the reason。
- 结果：☐ 通过 ☐ 失败　备注：

#### F-06 🟢 管理员不同意

1. 对另一条申请点「不同意」。

- 预期：家长看到「未同意」；出勤不变；该条可「删除」，删除后家长端不再显示。
- 自动化：模拟器 `leaveRequests` — a decline records none；`an administrator deletes a declined request at any time`。
- 结果：☐ 通过 ☐ 失败　备注：

#### F-07 🔴 处理后家长不能修改

1. 家长查看已处理的申请。

- 预期：没有修改和撤回按钮。
- 自动化：单元 `parentLeaveRequestItem` — answered requests show the reply and offer no changes。
- 结果：☐ 通过 ☐ 失败　备注：

#### F-08 🟡 过期未审批的申请

1. 让一条申请过了结束日仍不处理（可用 30 天前的日期申请）。

- 预期：结束日当天仍在「待审批」；次日起移入「查看到期申请」并标「已过期」；仍可同意（补登记）或不同意（按缺席）。
- 自动化：单元 `AdminLeaveRequests` — only pending requests past their inclusive end date move into overdue review。
- 结果：☐ 通过 ☐ 失败　备注：

#### F-09 🟢 请假当天家长端暂停接送

1. 在孩子请假的当天打开家长端。

- 预期：不能设预计到园时间，没有「我到了」，提示请管理员取消请假或办理提前返园。
- 自动化：单元 `parentLeavePickup` — on a leave day the parent cannot start pickup。
- 结果：☐ 通过 ☐ 失败　备注：

#### F-10 🟢 提前返园

1. 管理员在出勤页或「请假记录」对当前请假点「提前返园」，选返园日。

- 预期：返园日前一天仍算请假；返园日需要单独签到；之后的其他请假不受影响。
- 自动化：模拟器 `studentLeaves` — early return keeps past days；单元 `studentLeaves`。
- 结果：☐ 通过 ☐ 失败　备注：

#### F-11 🟢 修改日期、修改原因、删除已同意请假

1. 在「请假记录」对已同意的请假依次「修改日期」「修改原因」。
2. 再「删除」。

- 预期：出勤按新日期计算，家长申请仍显示原日期，显示「现登记为」；删除后家长端对应消息消失，没来的日子重新算缺席；都记入「操作记录」。
- 自动化：模拟器 `leaveRequests` — an administrator changes an approved leave’s dates；`the administrator deletes past leave with the parent request`。
- 结果：☐ 通过 ☐ 失败　备注：

#### F-12 🟢 工作人员直接登记请假

1. 管理员在「学生名册」→「请假」为学员登记多天请假，原因留空。

- 预期：出勤显示「请假」和「未填写原因」；教师在「请假」页点姓名可看详情。
- 自动化：模拟器 `studentLeaves` — admins and teachers record leave。
- 结果：☐ 通过 ☐ 失败　备注：

#### F-13 🔴 家长为未关联的孩子申请、或伪造审批

1. 只能通过 SDK 直接请求验证，界面上不提供。

- 预期：规则拒绝。
- 自动化：模拟器 `leaveRequests` — parents cannot ask for other children, answer themselves or add fields。无需手动。
- 结果：☐ 已由自动化覆盖

#### F-14 🔴 断网时发送申请

1. 飞行模式下点「发送申请」。

- 预期：提示失败，可重试，不自动排队；草稿可用「收起」保留。
- 自动化：仅手动。
- 结果：☐ 通过 ☐ 失败　备注：

#### F-15 🟢 老师查看未来 7 天请假

1. 管理员为三位学员登记请假：明天开始、第 7 天开始、第 8 天开始各一条；再停用其中一位明天请假的学员（或另选一位已停用学员登记请假）。
2. 家长再提交两条申请先不审批：一条在未来 7 天内，一条在第 10 天。
3. 老师打开「请假」页；管理员随后审批 7 天内那条申请。

- 预期：「今日请假」只列当日已登记的学员，可展开原因。下方「未来 7 天请假」默认收起，展开后按日期分组，显示学员姓名、跨天起止日期和登记或待审批状态。第 8 天及停用学员不出现。同日起假的多名学员只显示一次日期标题。批准后待审批标记应更新。教师只能查看。
- 安全：用老师账号直接 SDK 读取全部申请或已处理的申请，应被拒绝。
- 自动化：单元 `AttendancePanel` — teachers see leave starting in the next 7 days、teachers also see pending requests；模拟器 `leaveRequests` — teachers read only pending requests。
- 结果：☐ 通过 ☐ 失败　备注：

#### F-15b 🟢 老师端「请假记录」（只读，在「请假」页底部）

1. 准备：一条待审批申请、一条已不同意的申请、本月和上月各一条已登记请假。
2. 老师打开「请假」页，确认没有单独的「请假消息」标签；在页面底部展开「请假记录」，切换月份和学员，点「显示全部」。

- 预期：「请假」页从上到下依次是「今日请假」「未来 7 天请假」「请假记录」，没有单独的「待审批」块；待审批申请只在「未来 7 天请假」里带「待审批」标签出现。已不同意的申请不出现。「请假记录」默认收起，展开后默认本月，可按月份和学员筛选，「显示全部」列出保留期内全部已登记请假，展开只显示日期和原因，没有修改、删除或提前返园。
- 自动化：单元 `teacherLeaveReview`；模拟器 `leaveRequests` — teachers read only pending requests。
- 结果：☐ 通过 ☐ 失败　备注：

#### F-16 🟡 「请假记录」默认显示本月

1. 管理员打开「请假消息」，展开「请假记录」。
2. 点「显示全部」；再收起并重新展开。

- 预期：展开后月份筛选默认是本月（本月没有记录时也能选中），只列涉及本月的记录；「显示全部」后列出所有月份；收起再展开回到本月。
- 自动化：仅手动。
- 结果：☐ 通过 ☐ 失败　备注：

---

## G. 园所公告

#### G-01 🟢 发布公告

1. 管理员打开「园所公告」，点「添加园所公告」，写内容，点「发布」。

- 预期：显示「公告已发布」；教师和家长的公告列表出现该条并显示未读数。
- 自动化：模拟器 `board` — the administrator posts and changes an announcement；单元 `board`。
- 结果：☐ 通过 ☐ 失败　备注：

#### G-02 🟡 600 字上限

1. 输入 600 字，再输入第 601 字。

- 预期：最多 600 字。
- 自动化：单元 `board` — announcements hold up to 600 characters。
- 结果：☐ 通过 ☐ 失败　备注：

#### G-03 🟢 修改和删除公告

1. 点开公告，点「修改」并保存；再点「删除」→「确认删除」。

- 预期：修改后显示「已修改」，日期仍按原发布日；删除后各端消失。
- 自动化：单元 `board` — the administrator opens the composer on demand and can change and delete。
- 结果：☐ 通过 ☐ 失败　备注：

#### G-04 🟢 阅读与未读数

1. 家长点开公告预览。

- 预期：标为已读，红色未读数减少；换设备可能再次显示未读。
- 自动化：单元 `board` — the red count reads N unread and hides at zero。
- 结果：☐ 通过 ☐ 失败　备注：

#### G-05 🟡 往日公告与查看天数

1. 教师和家长点「往日公告」或在「公告日期」选日期。
2. 管理员做同样操作。

- 预期：教师和家长可查今天及前 6 天；管理员可查 14 天。
- 自动化：单元 `board` — announcements last 14 school dates, notes last 7；`the family announcement filter covers today and six previous school dates`。
- 结果：☐ 通过 ☐ 失败　备注：

#### G-06 🔴 教师和家长不能发布

1. 教师和家长端确认没有「添加园所公告」。

- 预期：没有入口；规则拒绝直接写入。
- 自动化：模拟器 `board` — only the administrator writes announcements。
- 结果：☐ 通过 ☐ 失败　备注：

---

## H. 老师留言

#### H-01 🟢 写留言

1. 教师在「出勤」已签到的孩子旁点「写留言」，写内容，点「保存」。

- 预期：提示家长可以看到；家长在「老师留言」看到标题「孩子 · 作者」，例如「Avery Lin · Helen Hayes老师」，管理员写的显示「管理员」。
- 自动化：模拟器 `board` — a teacher writes a note with their name；单元 `board` — parents see who wrote the note。
- 结果：☐ 通过 ☐ 失败　备注：

#### H-02 🟡 每个孩子每天最多 2 条

1. 同一孩子写第 2 条，再尝试第 3 条（可由另一位老师或管理员写）。

- 预期：按钮显示「留言已满」，不能再写。
- 自动化：模拟器 `board` — two notes per child per day；单元 `board` — a child has at most two notes a day。
- 结果：☐ 通过 ☐ 失败　备注：

#### H-03 🟡 200 字上限

1. 输入 200 字后再输入。

- 预期：最多 200 字。
- 自动化：单元 `board` — reports up to 200。
- 结果：☐ 通过 ☐ 失败　备注：

#### H-04 🔴 未签到的孩子不能写留言

1. 在「老师留言」点「添加留言」搜索今天未签到的孩子。

- 预期：搜不到；出勤页未签到孩子没有「写留言」。
- 自动化：单元 `AttendancePanel` — both rosters offer notes only after check-in。
- 结果：☐ 通过 ☐ 失败　备注：

#### H-05 🟢 已签退的孩子当天仍可写

1. 为已签退的孩子写留言。

- 预期：可以写。
- 自动化：单元 `AttendancePanel` — including after clock-out。
- 结果：☐ 通过 ☐ 失败　备注：

#### H-06 🟢 查看与筛选

1. 点「查看留言」，选日期，点「查看学生」输入部分姓名（含空格或全角字符）选择。
2. 管理员再加「查看老师」筛选。
3. 点「重置筛选」。

- 预期：筛选正确；重置后回到今天。
- 自动化：单元 `board` — note searches match spaced names, partial names and full-width input；`administrators filter notes by teacher`。
- 结果：☐ 通过 ☐ 失败　备注：

#### H-07 🟢 教师改自己今天的留言，管理员改任何留言

1. 教师修改自己今天写的留言。
2. 管理员修改教师的留言。

- 预期：都可保存；家长看到「已修改」或「管理员已修改」。
- 自动化：单元 `board` — administrators can edit teacher notes。
- 结果：☐ 通过 ☐ 失败　备注：

#### H-08 🔴 教师不能改别人的或往日的留言

1. 教师点开其他老师或以前日期的留言。

- 预期：没有「修改」「删除」。
- 自动化：模拟器 `board` — the rules refuse forged notes。
- 结果：☐ 通过 ☐ 失败　备注：

#### H-09 🔴 家长只能看到自己孩子的留言

1. B-01 的家长查看「老师留言」。

- 预期：只有 Blair Chen 的留言。
- 自动化：模拟器 `board` — only that child’s guardians read it。
- 结果：☐ 通过 ☐ 失败　备注：

#### H-10 🟡 保留 7 天

1. 查看 7 天前（第 8 天）的日期。

- 预期：没有内容。
- 自动化：模拟器 `board` — teacher and guardian reads stop at seven days。
- 结果：☐ 通过 ☐ 失败　备注：

---

## I. 保存今日出勤、撤销归档与补记

#### I-01 🔴 有人未签退时不能保存

1. 有学员在园时，打开「出勤报表」点「保存今日出勤」。

- 预期：提示有人未签退，提供「前往出勤签退」。
- 自动化：模拟器 `attendanceSave` — the day cannot be saved while a child is still checked in。
- 结果：☐ 通过 ☐ 失败　备注：

#### I-02 🟢 手动保存或自动归档后锁定

1. 老师和管理员分别打开出勤页。全部签退后，一端手动保存，另一端保持打开。另用合成数据运行自动归档，包含尚未签退的记录。
2. 检查两端名单、送接页、显示屏和今日报表，尝试个人、批量、重复和补签到、签退。

- 预期：保留当日时间和最终状态，两个账号均无法签到、签退。自动归档不会将尚未签退者标成已离园。
- 自动化：模拟器 attendanceSave、attendanceArchiveScript，单元 AttendancePanel。
- 结果：☐ 通过 ☐ 失败　备注：

#### I-03 🟡 关园前提前保存

1. 关园时间前保存，核对弹窗中的关园时间，选「现在保存」。

- 预期：保存成功；选「取消」不保存。
- 自动化：模拟器 `attendanceSave` — an early save requires the current closing time。
- 结果：☐ 通过 ☐ 失败　备注：

#### I-04 🟡 保存前提醒未签到学员

1. 让一个应到学员不签到，保存前查看卡片。

- 预期：列出该学员，保存后记为缺席；全部没签到时有特别提示；请假学员不列出。
- 自动化：单元 `attendanceSaveReminder`。
- 结果：☐ 通过 ☐ 失败　备注：

#### I-05 🟢 管理员当天撤销归档

1. 分别在手动和自动保存后，由本园管理员在「出勤报表」点「撤销归档」并确认。
2. 核对原有时间，老师执行签到、签退，管理员重新保存。

- 预期：已有时间保留，今日报表暂时回到未保存。两端重新允许操作，保存后再次锁定。次日开启新一天。
- 自动化：模拟器 attendanceSave。
- 结果：☐ 通过 ☐ 失败　备注：

#### I-06 🔴 老师无法撤销归档

1. 老师在手动或自动归档后打开「今日出勤」，并直接请求撤销归档。

- 预期：没有「撤销归档」入口，Firestore 拒绝撤销。
- 自动化：模拟器 attendanceSave。
- 结果：☐ 通过 ☐ 失败　备注：

#### I-06a 🔴 归档后家长和工作人员都不能修改送接

1. 在不同设备上同时打开两个合成家长账号、老师和管理员。先登记送园时间和接园倒计时，保留一个尚未取消的到达登记。
2. 依次验证手动归档和模拟器中的自动归档。尝试发送、修改、撤回时间及留言，撤销到达，修改就绪、补签或更改当日请假。用旧页面或直接 SDK 请求重试。
3. 管理员撤销今日归档后，家长取消原有登记。重新保存并切换至下一个园所日期。

- 预期：归档时家长卡片说明当天已锁定。旧信息可查看，不能操作。跨设备撤销后恢复，未来日期请假可用。家长不能读取归档头、写锁或列出其他日期。
- 自动化：pickupReadyDropoff、leaveRequests、studentLeaves、weekendLists、attendanceMakeups、App。
- 结果：☐ 通过 ☐ 失败　备注：

#### I-06b 🔴 归档后不能改变今天的应到学员

1. 管理员保存今日出勤。
2. 在「学生」页尝试新增学生、停用、毕业、恢复学生和更改班型；改名和登记未来请假。
3. 在「园所设置」尝试把今天设为闭园日、修改班型安排或周期；再把下周某天设为闭园日。
4. 用直接 SDK 请求重试第 2、3 步被拦下的操作。
5. 在「出勤报表」撤销今日归档，重试第 2、3 步。

- 预期：保存后「学生」页和「园所设置」显示「今日出勤已保存」说明；「新增学生」不可点，停用、毕业、恢复和更改班型选项变灰；改名和未来请假照常。今天的闭园、班型和周期保存失败，下周闭园日可以保存。直接 SDK 请求被服务器拒绝。撤销归档后全部恢复可用。
- 自动化：模拟器 `studentPrograms` — a saved day holds who is expected today。
- 结果：☐ 通过 ☐ 失败　备注：

#### I-07 🟢 补记出勤

1. 在报表选已保存的往日日期，打开「补记出勤」，选学员，填到园时间和原因，保存。

- 预期：该日计为出勤，标「补记」，缺席减一天；记入操作记录；不能再改。
- 自动化：模拟器 `attendanceMakeups`；单元 `attendanceMakeupPanel`。
- 结果：☐ 通过 ☐ 失败　备注：

#### I-08 🔴 补记出勤缺原因、选今天未保存的日期、教师操作

1. 原因留空保存。
2. 今天还没保存时尝试补记今天。

- 预期：都不能保存；教师没有此入口。
- 自动化：模拟器 `attendanceMakeups` — teachers, missing reasons or activity, wrong days and unsaved today are refused。
- 结果：☐ 通过 ☐ 失败　备注：

#### I-08a 🟢 20:50 自动归档的遗漏签退可补记（云端）

1. 在启用 `ATTENDANCE_ARCHIVE_ENABLED` 的测试项目中，让一名合成学员签到后不签退，等 20:50 定时归档运行（或在隔离模拟器以 `scheduled` 运行归档脚本）。
2. 次日用管理员登录云端版本，在「出勤报表」选该日期，展开「归档签退补记」。
3. 选这条签到记录，填实际签退时间（不早于签到、在当天之内）和原因，保存。
4. 再打开一个手动「保存今日出勤」的往日日期，展开「归档签退补记」。
5. 用教师账号或直接 SDK 请求写补记；对已补记的记录再补一次。

- 预期：第 2 步列出该学员；保存后报表该日显示补记的签退时间，原始归档不变，同一记录不能再补。第 4 步显示「此日期的归档里没有遗漏的签退」。第 5 步被服务器拒绝，教师端没有此入口。
- 自动化：单元 `attendanceCorrectionsFlag`；模拟器 `attendanceFeeds` — only the same-school administrator can append an audited correction without changing the archived check-in。
- 结果：☐ 通过 ☐ 失败　备注：

#### I-09 🟡 闭园日和普通周末的应到

1. 在普通周六（没有周末班）查看出勤。

- 预期：没有学员应到，也没有人列为待签到，报表不计缺席。
- 自动化：单元 `absenceWindow` — never on an ordinary weekend。
- 结果：☐ 通过 ☐ 失败　备注：

---

## J. 出勤报表

#### J-01 🟢 月度报表

1. 打开「出勤报表」，选月份，查看柱状图和月历。

- 预期：周末班蓝色、闭园日和假期班假期颜色；点日期显示当天状态；点「到园」「缺席」人数筛选名单。
- 自动化：单元 `App` — marks weekends by colour, shows closures as holidays。
- 结果：☐ 通过 ☐ 失败　备注：

#### J-02 🟢 个人出勤

1. 在「学员」下拉框选学员。

- 预期：显示个人日历、柱状图和每日明细；可按「全部 / 常规 / 周末 / 假期」筛选。
- 自动化：单元 `App` — individual attendance shows a static student name, calendar, chart and daily details。
- 结果：☐ 通过 ☐ 失败　备注：

#### J-03 🟡 统计口径

1. 核对一个有请假、补记、停用期间的学员。

- 预期：请假不算缺席（紫色斜纹，只算到今天）；补记算出勤并单独显示；停用期间不计应到；周末的闭园日算周末。
- 自动化：单元 `attendanceReport`、`attendanceLeaveBar`。
- 结果：☐ 通过 ☐ 失败　备注：

#### J-04 🟢 导出 PDF

1. 选一个月份点「导出 PDF」，再点「下载 PDF」。
2. 选学员点「导出学员 PDF」。

- 预期：生成的 PDF 内容与页面一致；未选月份时「导出 PDF」不可用。
- 自动化：仅手动（PDF 内容）。
- 结果：☐ 通过 ☐ 失败　备注：

#### J-05 🟢 操作记录

1. 打开「操作记录」，按操作类型筛选。

- 预期：列出签到签退、请假修改、补记、删除等，时间倒序，显示历史姓名。
- 自动化：单元 `App` — shows the admin activity log … newest-first；模拟器 `managementActivity`。
- 结果：☐ 通过 ☐ 失败　备注：

---

## K. 学期周期、清除与恢复

> 清除会删除今天以前的记录。只在已备份的局域网数据上测试。

#### K-01 🟢 设置周期

1. 「园所设置」→「新学期开园」→「设置周期」，填开园日和结束日，保存。

- 预期：显示「当前周期」；操作记录有一条。
- 自动化：模拟器 `schoolTerm` — the administrator sets the term。
- 结果：☐ 通过 ☐ 失败　备注：

#### K-02 🔴 周期日期非法

1. 开园日填一年多以前；结束日早于开园日；结束日超过开园日后 18 个月；结束日早于今天。

- 预期：都不能保存。开园日不对时提示「请选择……起、400 天以内的开园日。」；结束日不对时提示「结束日须晚于开园日、不早于今天，且在开园日后 18 个月以内。」
- 自动化：单元 `schoolTerm` — a term opens up to a year back and ends after it, not before today。
- 结果：☐ 通过 ☐ 失败　备注：

#### K-03 🟡 结束前 15 天的提醒

1. 把结束日设为 15 天内。

- 预期：出现提醒和剩余天数，有「导出并清除」「设置新周期」快捷按钮。
- 自动化：单元 `SchoolTermSettings` — 15 days before the end。
- 结果：☐ 通过 ☐ 失败　备注：

#### K-04 🟢 导出、存档、清除

1. 「出勤报表」底部「导出与清除周期数据」：第 1 步导出 PDF。
2. 第 2 步「生成存档文件」→「下载周期存档文件」→「已保存，开始删除」。

- 预期：下载前「已保存，开始删除」不可点；清除后今天以前的出勤、请假、操作记录等消失，学员、账号、关联、设置保留。
- 自动化：模拟器 `schoolTerm` — clearing … only removes what is dated before it；单元 `SchoolTermSettings`。
- 结果：☐ 通过 ☐ 失败　备注：

#### K-05 🟢 恢复数据

1. 第 3 步「选择周期存档文件」选 K-04 的文件，点「恢复数据」。

- 预期：记录写回，已有记录不覆盖。
- 自动化：模拟器 `schoolTerm` — the archive file restores the cleared records, without overwriting。
- 结果：☐ 通过 ☐ 失败　备注：

#### K-06 🔴 选错文件或改动过的文件

1. 选一个普通 .json 文件；再选改过一个字符的存档文件。

- 预期：都被拒绝。
- 自动化：单元 `termArchive` — other files and tampered archives are refused。
- 结果：☐ 通过 ☐ 失败　备注：

#### K-07 🔴 清除未完成时恢复

1. 下载存档后不删除就离开，再尝试恢复。

- 预期：显示「继续清除」，不能恢复。
- 自动化：模拟器 `schoolTerm` — no restore while a clearing is unfinished。
- 结果：☐ 通过 ☐ 失败　备注：

---

## L. 园所设置

#### L-01 🟢 开关园时间

1. 「园所设置」改常规班开园、关园时间并保存。

- 预期：教师签到时间和报表的应到日随之变化。
- 自动化：单元 `App` — school hours require valid same-day times；模拟器 `absenceWindow`。
- 结果：☐ 通过 ☐ 失败　备注：

#### L-02 🔴 关园早于开园

1. 关园时间填早于开园时间。

- 预期：不能保存。
- 自动化：单元 `App` — school hours require valid same-day times。
- 结果：☐ 通过 ☐ 失败　备注：

#### L-03 🟢 闭园日

1. 勾选常见假日，或「添加闭园日」填起止日期和名称，点「保存闭园日」。

- 预期：该日教师不能签到（名单中添加的学员除外），报表不计缺席，家长无关园提醒。
- 自动化：模拟器 `schoolCalendar` — teachers cannot check in on a closure day；单元 `schoolCalendar`、`ClosureDaysSettings`。
- 结果：☐ 通过 ☐ 失败　备注：

#### L-04 🟡 闭园日设为开园

1. 在闭园日卡片点「设置开园」，选常规班时间或自定义时间。

- 预期：卡片显示时间；只有当天名单中的学员算应到。
- 自动化：模拟器 `schoolCalendar` — a closure day set to open uses its own hours。
- 结果：☐ 通过 ☐ 失败　备注：

#### L-05 🔴 修改已过的闭园日、新增从今天以前开始的闭园日

1. 尝试编辑标「已过」的闭园日；添加开始日期早于今天的闭园日。

- 预期：都不允许。
- 自动化：单元 `ClosureDaysSettings` — past closure days … show read-only；模拟器 `studentPrograms` — historical dates cannot be changed。
- 结果：☐ 通过 ☐ 失败　备注：

#### L-06 🟡 当天的常见假日在开园时隐藏

1. 在开园时间或 8:30 后查看「常见假日」。

- 预期：今天的选项已隐藏。
- 自动化：单元 `ClosureDaysSettings` — today drops out at 08:30 Pacific。
- 结果：☐ 通过 ☐ 失败　备注：

#### L-07 🟢 周末班

1. 设置周期后点「设置周末班」，选上课日和时间。

- 预期：周末班日按周末班时间签到，报表按周末班名单计应到；未设周期时不能设置。
- 自动化：单元 `ProgramSettings` — the weekend program waits for a term。
- 结果：☐ 通过 ☐ 失败　备注：

#### L-08 🔴 删除仍有在读学员的班型

1. 周末班还有当前学员时点「删除」。

- 预期：不允许删除。
- 自动化：仅手动（界面规则）。
- 结果：☐ 通过 ☐ 失败　备注：

#### L-09 🟢 园所名称

1. 「园所名称」点「编辑名称」，改名后「保存名称」。
2. 再输入 61 个字符尝试保存；点「取消」。

- 预期：管理端和教师端顶部显示新名称；超过 60 字不能输入或提示；取消保留原名称。
- 自动化：模拟器 `schoolCalendar` — only an admin renames the school。
- 结果：☐ 通过 ☐ 失败　备注：

#### L-10 🟢 园所地址

1. 「园所地址」先选州，再选城市（或「其他（手动填写）」），填门牌和 ZIP，确认保存。

- 预期：家长端显示地址和地图链接。
- 自动化：单元 `App` — pickup address editing has four optional fields；模拟器 `attendanceFeeds` — only an active school administrator may save the parent-visible pickup address。
- 结果：☐ 通过 ☐ 失败　备注：

#### L-11 🔴 ZIP 格式错误

1. ZIP 填 4 位。

- 预期：提示错误。
- 自动化：单元 `App` — pickup address checks identify missing fields and invalid ZIP。
- 结果：☐ 通过 ☐ 失败　备注：

#### L-12 🟢 周末班 / 假期班出勤名单

1. 在出勤页打开「周末班 / 假期班出勤名单」，选两个月内的某天，「添加出勤学员」勾选后「保存名单」。

- 预期：当天出勤页和显示屏按名单显示。
- 自动化：模拟器 `studentPrograms`；单元 `studentPrograms`。
- 结果：☐ 通过 ☐ 失败　备注：

#### L-13 🔴 名单超过两个月或今天以前

1. 尝试选择两个月以后和昨天的日期。

- 预期：都不能选。
- 自动化：模拟器 `studentPrograms` — day lists are filled in at most two months ahead；单元 `studentPrograms`。
- 结果：☐ 通过 ☐ 失败　备注：

---

## M. 学生名册与教师名单

#### M-01 🟢 添加教师

1. 「教师名单」添加教师（姓名、可选备注）。

- 预期：生成登录名和一次性密码，只显示一次；用它在 `/teacher` 登录成功。
- 自动化：模拟器 `firebase` — admin provisions distinct teacher usernames；单元 `App` — teacher roster explains that passwords are shown once。
- 结果：☐ 通过 ☐ 失败　备注：

#### M-02 🟢 教师申请账号与批准

1. 在 `/teacher` 点「申请教师账号」提交。
2. 管理员在「待审核教师申请」批准。

- 预期：「待处理」加 1 后减 1；教师可登录。
- 自动化：模拟器 `firebase` — teacher applications require atomic approval。
- 结果：☐ 通过 ☐ 失败　备注：

#### M-03 🟢 教师忘记登录名或密码

1. 教师在「忘记登录名或密码？」提交。
2. 管理员在「重置密码请求」核验后「开通新账号」。

- 预期：新登录名（如 xxx2）和一次性密码；旧账号不能登录；历史记录保留。
- 自动化：模拟器 `firebase` — a forgotten teacher login is replaced by a new account and the old one disabled；单元 `nextTeacherUsername`。
- 结果：☐ 通过 ☐ 失败　备注：

#### M-04 🟢 教师更改资料

1. 教师点「更改资料」改姓名和密码。

- 预期：记录中显示新姓名，以前的记录不变。
- 自动化：模拟器 `managementActivity` — immutable, verified historical names。
- 结果：☐ 通过 ☐ 失败　备注：

#### M-05 🟢 新增学生

1. 「学生名册」→「新增学生」，填姓名、班型、可选入园日期，保存。

- 预期：显示「学生已加入名册。」并收起；出现在出勤页。
- 自动化：模拟器 `studentPrograms` — an admin records what a new student enrolls in。
- 结果：☐ 通过 ☐ 失败　备注：

#### M-06 🟢 编辑姓名、更改班型

1. 选操作「编辑姓名」改常用名；「更改班型」改为周末班。

- 预期：显示屏用缩写；操作记录有记录。
- 自动化：模拟器 `studentPrograms` — only an admin changes enrollment；`attendanceFeeds` — preferred student names are synchronized。
- 结果：☐ 通过 ☐ 失败　备注：

#### M-07 🟢 停用与恢复

1. 「停用」一个学员；再「恢复」。

- 预期：停用期间不能签到，家长暂时看不到；恢复后可签到；报表扣除停用期间的应到日。
- 自动化：模拟器 `studentActive` — only an admin can deactivate a student。
- 结果：☐ 通过 ☐ 失败　备注：

#### M-08 🟡 在园时停用

1. 已签到的孩子被停用。

- 预期：仍可完成交接签退。
- 自动化：模拟器 `studentActive` — a checked-in child can still be handed off after being deactivated。
- 结果：☐ 通过 ☐ 失败　备注：

#### M-09 🟢 毕业

1. 「毕业」选毕业日期确认。

- 预期：不能恢复，按年份分组；10 年内不能删除。
- 自动化：模拟器 `studentActive` — graduation … cannot be undone；`graduateRetention`。
- 结果：☐ 通过 ☐ 失败　备注：

#### M-10 🔴 停用或毕业学员不能改名

1. 尝试为停用学员「编辑姓名」。

- 预期：不在可选列表中；规则拒绝。
- 自动化：模拟器 `studentActive` — an inactive student cannot be renamed, even by an admin writing directly。
- 结果：☐ 通过 ☐ 失败　备注：

---

## N. 教室显示屏

#### N-01 🟢 显示屏内容

1. 用管理员账号打开 `/display`。
2. 开园时间内（以及新的一天开园前）查看还没签到的学员。

- 预期：显示全部人数及在园、已签退、待签到人数；学生姓氏缩写；接领和到达排在前面。没签到的学员任何时候都列在「待签到」下，显示屏上不出现「缺席」；请假学员单独列在「请假」。缺席只在「出勤报表」中统计（当天应到、未请假且没有签到）。家长发了预计到园时间的待签到卡片为淡金黄底、左侧金色竖条；家长点了「我到了」的卡片为更深的金黄底并带外圈，不用红橙色系；没有送园信息的保持白色。深色主题下同样可分辨。
- 自动化：单元 `App` — puts arrivals and the shortest pickup countdowns first；`keeps student surnames abbreviated on TV`；the display never calls a student absent, even during school hours；`pickupReadyDropoff` — 显示屏送园卡片的 data-dropoff 状态。
- 结果：☐ 通过 ☐ 失败　备注：

#### N-02 🟢 提示音和语音

1. 点提示音（音符）和语音（喇叭）图标，让家长点「我到了」并设倒计时。
2. 早上让另一位家长在孩子签到前先发预计到园时间，再点「我到了」。
3. 刷新页面后点屏幕一次。

- 预期：接园到达时播放钟声再读出；每个到达只响一次。送园只发时间时不响；点「我到了」时播放较短的上行「日出」提示音，与接园钟声可区分，随后读出例如「小明，爸爸送孩子到了，请准备签到。」；撤回后再到达会再响再读。刷新后点屏幕恢复声音，刷新本身不补响已到达的孩子。
- 自动化：单元 `displaySync`、`arrivalSpeech`（含送园播报句式）、`arrivalChime`；声音效果仅手动。
- 结果：☐ 通过 ☐ 失败　备注：

#### N-03 🟢 屏幕设置

1. 点「屏幕设置」（滑杆图标），依次选「自动适配」「铺满宽度」「防裁边」，再点「全屏显示」「退出全屏」，最后「收起设置」。

- 预期：边距随选择变化；刷新后保持所选画面适配；显示浏览器可用画面和像素比。
- 自动化：仅手动。
- 结果：☐ 通过 ☐ 失败　备注：

#### N-04 🟢 时钟、字号、主题、语言

1. 切换 12 / 24 小时制、显示或隐藏秒数、字号、浅色 / 深色、中文 / English。

- 预期：都立即生效。显示屏页头的提示音、语音、字号、用语、屏幕设置和语言都是同样大小的方形图标按键，没有文字；点一下在按键下方短暂显示提示（如「提示音已开启」「字号：大」「English」），约 2 秒后消失；悬停或读屏可得到完整名称。关闭的提示音和语音图标带斜线。图标线条清晰、不发虚（普通 1 倍屏上也是），大尺寸屏幕上图标放大到 48px。在小、标准、大、特大四档字号之间切换时，整个页头（标题、按键、日期时钟和人数统计）和「屏幕设置」大小都不变；只有页头下方的名单等屏幕内容变大变小。
- 自动化：单元 `App`（显示屏图标按键和提示区）、`displaySync`、`clockFormat`、`fontSizeToggle`；图标外观用浏览器手动核对。
- 结果：☐ 通过 ☐ 失败　备注：

#### N-05 🔴 断线

1. 断开显示屏设备的网络约 1 分钟，再恢复。

- 预期：顶部提示「连接中断，信息可能已过时」和最后同步时间，暂停提示音；恢复后自动更新，已到达的不会重复响。
- 自动化：单元 `displaySync` — arrivals are not replayed after the feed goes offline。
- 结果：☐ 通过 ☐ 失败　备注：

#### N-06 🔴 显示屏不显示私密信息

1. 有请假（带原因）、出勤留言、接领留言时查看显示屏。

- 预期：不显示请假原因、任何留言内容和家长姓名（只显示关系）。
- 自动化：模拟器 `studentLeaves`、`pickupMessages`、`pickupReadyDropoff`。
- 结果：☐ 通过 ☐ 失败　备注：

---

## O. 通知

#### O-01 🟢 工作人员留言通知

1. 管理员或教师点铃铛，打开「留言通知」，允许浏览器通知。
2. 家长发一条留言。

- 预期：弹出「有 1 条新的…留言」，不含孩子姓名和内容。局域网 http 版本不能弹通知，会显示提示；此项需在 https 预览版测试。
- 自动化：单元 `messageNotifications`、`notificationBell` — plain http … says notifications need https。
- 结果：☐ 通过 ☐ 失败　备注：

#### O-02 🟢 家长通知

1. 家长打开铃铛，园方标记已就绪、回复留言、处理请假。

- 预期：各弹一次通知，不含姓名和内容。
- 自动化：单元 `messageNotifications` — parents hear of replies and leave decisions without details。
- 结果：☐ 通过 ☐ 失败　备注：

#### O-03 🟡 iPhone 主屏幕应用

1. 在 iPhone 添加到主屏幕后打开，开启铃铛。

- 预期：应用打开时不弹系统通知（避免中文键盘失灵），切到后台才弹。
- 自动化：单元 `notificationBell` — iPhone Home Screen apps show no system notification while open。真机仅手动。
- 结果：☐ 通过 ☐ 失败　备注：

---

## P. 界面与通用

#### P-01 🟢 用语切换

1. 中文界面每点一次花朵图标，依次为 🌻、🌼、🌱、💬。

- 预期：按钮和标题文字随之改变；签到、签退、确认接领等操作名称始终不变；刷新后保持；英文界面没有此按钮。三套趣味用语都把孩子称为向日葵或花朵，任何页面不出现「葵籽」「小葵籽」。v1 示例：家长端「🌻 花朵送接」「向日葵到啦」，管理员端标题「花田总管」下显示「首席园丁 · 管理员」；v2：「花海送接」「叮！向日葵报到啦」「花海守望人」（花海馆长 · 管理员）；v3：「花田送接」「我到啦」「花田管理」（园丁长 · 管理员）。留言标题为「秀秀园丁 → 来来向日葵的悄悄话」（v3 为「秀秀园丁 → 来来」）。标准用语没有角色提示。
- 自动化：单元 `wording`、`board`。
- 结果：☐ 通过 ☐ 失败　备注：

#### P-02 🟢 字号

1. 在家长端、老师端和管理员端分别点页头的 AA 图标切换字号。

- 预期：三端文字大小变化。页头的时钟、地球、AA、用语（中文）、铃铛（通知可用时）和主题都是同样大小的方形图标，没有文字，图标居中；点一下在页头下方短暂显示提示（如「字号：大」「24 小时制」「English」「深色主题」），读屏名称显示当前和下一个字号。
- 自动化：单元 `fontSizeToggle`；`App` — shows the header controls as named icons with a tap hint。图标居中用浏览器核对。
- 结果：☐ 通过 ☐ 失败　备注：

#### P-03 🟢 浅色 / 深色主题

1. 切换主题。

- 预期：全页面切换，显示屏除外（显示屏有自己的设置）。
- 自动化：单元 `App` — the display has no app theme button。
- 结果：☐ 通过 ☐ 失败　备注：

#### P-04 🟡 窄屏布局

1. 在 320 和 390 宽度的手机上检查家长、教师和管理端。

- 预期：没有横向滚动，顶部按钮不换行溢出。
- 自动化：仅手动。
- 结果：☐ 通过 ☐ 失败　备注：

#### P-05 🟡 登录页不跳动

1. 在慢速网络下打开家长和教师登录页。

- 预期：登录卡片出现时下方「使用说明」不被推动。
- 自动化：仅手动（已在本机测得布局偏移 ≤ 0.014）。
- 结果：☐ 通过 ☐ 失败　备注：

#### P-06 🟢 新版本提示

1. 页面打开时重新构建或部署新版本。

- 预期：底部出现「有新版本」；点「×」暂时隐藏；填写表单时不会自动刷新。
- 自动化：单元 `updateNotice`。
- 结果：☐ 通过 ☐ 失败　备注：

#### P-07 🟢 使用手册和操作演示

1. 管理员打开「使用手册」，展开「操作演示」播放；点「打印 / 保存为 PDF」。
2. 教师和家长页面底部打开「使用说明」。

- 预期：演示每步按钮都能点，使用虚构数据；打印包含三份中英文手册。
- 自动化：单元 `operationDemos`；单元 `App` — the printed role guides contain separate bilingual parent and teacher instructions。
- 结果：☐ 通过 ☐ 失败　备注：

#### P-08 🟢 打印各端入口

1. 「打印各端入口」查看家长、教师、显示屏入口。

- 预期：二维码和地址正确，链接不带学校编号。
- 自动化：单元 `schoolLinks`。
- 结果：☐ 通过 ☐ 失败　备注：

#### P-09 🟢 添加到主屏幕

1. 手机分别把家长端和教师端添加到主屏幕。

- 预期：图标和名称区分角色，打开后进入对应页面。
- 自动化：单元 `roleManifest`。
- 结果：☐ 通过 ☐ 失败　备注：

#### P-10 🟢 中英文切换

1. 在家长端、老师端和管理员端点页头的地球图标切换中英文。

- 预期：全部文字切换，没有遗漏的另一种语言。
- 自动化：单元 `App` — renders both language versions。
- 结果：☐ 通过 ☐ 失败　备注：

---

## Q. 安全与隐私（越权请求由自动化覆盖）

以下情况只能绕过界面、直接调用 SDK 才能发起，已由模拟器测试逐条验证，手动测试时只需确认界面上没有对应入口。

| 编号    | 场景                                         | 模拟器测试                                                              |
| ------- | -------------------------------------------- | ----------------------------------------------------------------------- |
| Q-01 🔴 | 用户自行分配角色、成为管理员、添加或删除园所 | `schools`                                                               |
| Q-02 🔴 | 跨园读取学生、出勤、留言                     | `firebase`、`weekendLists` — someone outside the school                 |
| Q-03 🔴 | 伪造签到时间、签到人或状态跳转               | `attendanceSave`、`firebase` — cannot forge its dates or transitions    |
| Q-04 🔴 | 伪造接领请求或绕过当面交接                   | `firebase` — without bypassing handoff checks                           |
| Q-05 🔴 | 伪造留言、已读、回复、就绪、预计时间         | `pickupMessages`、`messageSeen`、`messageReplies`、`pickupReadyDropoff` |
| Q-06 🔴 | 家长冒用他人姓名或关系报到                   | `guardianRelationship`                                                  |
| Q-07 🔴 | 教师读取管理员可见的留言                     | `pickupMessages`、`messageSeen`、`messageReplies`                       |
| Q-08 🔴 | 非管理员读取家长联系方式                     | `attendanceFeeds` — only the school administrator can read contacts     |
| Q-09 🔴 | 显示屏读取请假原因或留言                     | `studentLeaves`、`pickupReadyDropoff`                                   |
| Q-10 🔴 | 教师清除今日数据或关闭测试工具后清除         | `testDayClear`                                                          |
| Q-11 🔴 | 删除保留期内的毕业学员、请假记录             | `graduateRetention`、`studentLeaves`、`leaveRequests`                   |

#### Q-12 🔴 共用设备上的账号核对（手动）

1. 在一台设备上先用家长 A 登录、退出，再用家长 B 登录。

- 预期：看不到家长 A 的孩子、留言和请假。
- 自动化：仅手动。
- 结果：☐ 通过 ☐ 失败　备注：

#### Q-13 🔴 浏览器不缓存私密数据（手动）

1. 登录家长端后断网刷新。

- 预期：不显示之前的孩子信息或留言（应用不在 Service Worker 或 Firestore 持久缓存中保存私密数据）。
- 自动化：仅手动。
- 结果：☐ 通过 ☐ 失败　备注：

---

## R. 结果汇总

| 组           | 用例数 | 通过 | 失败 | 备注 |
| ------------ | ------ | ---- | ---- | ---- |
| A 登录与账号 | 8      |      |      |      |
| B 注册与关联 | 10     |      |      |      |
| C 送园       | 12     |      |      |      |
| D 签到       | 11     |      |      |      |
| E 接园与签退 | 13     |      |      |      |
| F 请假       | 17     |      |      |      |
| G 公告       | 6      |      |      |      |
| H 老师留言   | 10     |      |      |      |
| I 保存与补记 | 12     |      |      |      |
| J 报表       | 5      |      |      |      |
| K 学期与清除 | 7      |      |      |      |
| L 园所设置   | 13     |      |      |      |
| M 名册与教师 | 10     |      |      |      |
| N 显示屏     | 6      |      |      |      |
| O 通知       | 3      |      |      |      |
| P 界面       | 10     |      |      |      |
| Q 安全与隐私 | 13     |      |      |      |

### 2026-12-29 补充核验 · 密码可见性和今日请假名单

1. 分别打开教师和家长登录页，输入合成口令，勾选、取消「显示密码」。切换注册、返回登录、打开忘记密码再返回，检查每次进入时默认隐藏。
2. 打开更改密码，检查当前密码、新密码、确认密码可同时显示和隐藏。关闭重开后应全部隐藏。
3. 教师打开「请假」，检查本日生效的跨天记录、重叠记录和停用学员。切换「未请假」查看名单，管理员批准覆盖今天的申请后，核对姓名与两侧人数同步变化。读取失败时应提示错误。

### 手机布局复核 · 教师和家长

1. 在 320、375、390、430 像素宽度切换中英文、标准和特大字号，检查两端登录及个人资料中的密码开关、主次操作和表单，检查接送时长和留言按钮。
2. 教师切换五个入口，检查未读角标与选中状态。今日请假只显示姓名、日期与可展开详情。未来 7 天展开跨月、待审批和同一天的多条记录。展开「请假」页底部的「请假记录」核对筛选及只读状态，切换标签再回来核对收起状态。
3. 家长展开公告、老师留言和请假申请，检查切换与收起操作。长姓名、英文标签和大字下应能阅读，页面无需左右拖动。

### 发布环境核对

仅在本地用合成设置及模拟 CLI 验证。master 构建 cloud，正式分支构建 release。交叉分支、另一项目的 appId、旧 buildId、错目录、错误项目或服务账号都必须在连接前失败。核对规则命令只含 firestore:rules，网页命令只指定目标站点。两套工作流先看摘要中的 TEST_ 或 RELEASE_ 前缀，再核对该范围内的基础配置名。以下清单使用去掉前缀的名称。

### GitHub Actions · 回归检查配置清单

使用隔离测试仓库的默认分支，保留两个启用开关关闭。测试凭据只用合成占位内容。检查模式无需提供凭据。

| 工作流与模式                                             | 条件                          | 预期                                                                         |
| -------------------------------------------------------- | ----------------------------- | ---------------------------------------------------------------------------- |
| Attendance archive → `check-config`                      | 空仓库配置                    | Summary 列出两项 Variable、一项 Secret，执行归档的作业跳过。                 |
| Expired announcements and teacher notes → `check-config` | 有项目 ID、缺少园所 ID 和凭据 | 摘要标明项目已配置、园所 ID 与机密缺失，业务作业跳过。                       |
| 两个工作流 → `check-config`                              | 配置分别补齐，开关保持关闭    | 项目和凭据显示 Set，开关显示 false。检查摘要与日志只含名称、用途和设置状态。 |
| 清理 → `preview`                                         | 缺少园所 ID                   | 前置检查失败，跳过清理作业。                                                 |
| 归档 → `scheduled` 或 `backfill`、清理 → `delete`        | 对应开关关闭                  | 前置检查报错，跳过各自业务脚本。                                             |

在线执行待授权后核验，禁止用生产项目试删。

### 今日出勤 · 延迟同步和重复提交

1. 在隔离模拟器用合成名单，老师与管理员同时打开今日出勤，所有学员已签退。
2. 模拟旧页面未收到新状态，管理员先保存，老师在旧页面确认保存。改用模拟器自动归档后管理员在旧页面确认保存，再重复核对。
3. 预期：旧页面发现已经保存时显示保留原记录的提示，保存入口消失。同步后按原归档显示手动或自动保存的时间。报表和实时出勤数据、原始保存时间均应与第一次一致。老师无撤销入口。
4. 管理员当天撤销归档后，两端恢复保存入口。中断网络导致无法确认结果时，应提示刷新核对，不能在结果不明时宣称保存成功。

### 老师端签到 · 关园时间提示

1. 用合成账号和独立模拟器，把普通班或当天特别班关园时间设为已过，保留当天未归档状态。
2. 老师确认签到、再次签到、接领页补签到或批量签到。预期弹出当天生效的洛杉矶关园时间及联系管理员的提示。点「知道了」关闭。批量操作遇到关园拒绝后停止。
3. 核对老师签退、管理员签到、网络中断或开园前被拒绝时均不显示超过关园时间的提示。

### 关园提示可见性

1. 在隔离模拟器为合成园所设定 08:30–17:30。老师于 17:29 打开送接页，保持页面直至 17:30（洛杉矶时间）。此时直接在视图导航下看到已过关园时间、17:30、联系管理员的说明。
2. 切换到出勤，再刷新或用另一台设备打开教师端。无需先点学员也能看到提示。管理员页和老师的其他栏目无该提示。
3. 改为合成特别班时段，核对页面同步采用新关园时间。次日开园前确认昨天的关园提示已消失。

### 送园与接园分流、漏签补录

1. 用合成家长账号在送园页登记预计时间、点「我到了」，确认送园队列收到。切换页面后送园区仍显示「送园已到达：时间」；老师签到后孩子姓名旁出现「已签到」标签。点「接园」后登记到达，核对老师端接园队列有该学员及补签到入口。分别撤回两种登记，核对撤回只影响所选队列。
2. 用两名当天在园但未签到的合成学员登记接园。核实后，老师从接园卡片为一人补录今天园所开放时段内的过去时间，从出勤名单为另一人留空确认。核对家长页、教师页、显示屏和当天出勤记录。前者为选择时间，后者为服务端当前时间。两人接园请求保留，核验接领人并实际交接后分别签退。
3. 试选未来时间、跨日时间、重复提交、家长直接写签到和无接园记录时伪造补签时间。预期拒绝。当天归档后两个页面停止写入。已请假的孩子须先按请假流程确认状态。
