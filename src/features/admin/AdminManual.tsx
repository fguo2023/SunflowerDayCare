import { useLocale } from '../../app/locale';
import { useState, type ReactNode } from 'react';
import { OperationDemo } from '../manual/OperationDemo';
import {
  operationDemos,
  type OperationDemoData,
} from '../manual/operationDemos';

type Text = readonly [en: string, zh: string];
type Section = {
  id: string;
  title: Text;
  intro?: Text;
  steps?: readonly Text[];
  points?: readonly Text[];
  warning?: Text;
};

const controls: Section = {
  id: 'start',
  title: ['Using this guide and the top buttons', '使用手册和顶部按钮'],
  points: [
    [
      'Tap a topic in the contents to jump to its steps. Expand an operation demo to see each tap. The examples use fictional names and never change school records.',
      '点目录标题跳到相应步骤。展开「操作演示」查看每一步点哪里。演示使用虚构姓名，播放时不会改动园所记录。',
    ],
    [
      'Tap the globe at the top to switch between Chinese and English. On a Chinese page, tap the flower or speech bubble to cycle the button labels. To match the Chinese examples here, stop at 💬. The text and icon change together and the browser remembers your choice.',
      '点顶部的地球图标切换中文和英文。在中文页面，每点一次顶部的花朵或气泡图标，图标和按钮文字会一起变。想对照手册中的中文按钮操作，点到 💬 即可。浏览器会记住选择。',
    ],
    [
      'Tap AA to change the text size. Tap the clock to switch between 12- and 24-hour time. A brief hint shows the new setting. When available, the bell opens notification settings. On a shared device, check the account before acting and sign out when you finish.',
      '点页头的 AA 图标调整字号，点时钟图标切换 12 或 24 小时制。切换后，页头会短暂显示新设置，如「字号：大」。看到铃铛时可点开设置通知。共用设备上先核对登录账号，用完后点「退出」。',
    ],
    [
      'After you sign in, a label in each page’s own header shows today’s opening and closing times, such as Open today 7:30 AM–6:00 PM: the regular hours, a weekend or holiday program, or the hours set for a closure day that opens. It shows Closed today on a closure day that stays closed, and changes to Done for today once closing time has passed. It sits above the account buttons on the right of the header; the teacher header also names who is signed in. The display shows the same label beside its title. When the administrator changes the hours, the label updates on every open page. It does not show while the connection is offline.',
      '登录后，各端自己的页头显示一个标签，内容是今天的开园和关园时间，如「今日开园 7:30 AM–6:00 PM」，按当天实际安排：常规班、周末班、假期班，或闭园日单独设置的开园时间。保持闭园的日子显示「今日闭园」，过了关园时间显示「今日已毕园」。标签位于页头右侧的账号按钮上方；老师端页头同时显示「已登录：姓名」。电视出勤屏在标题旁显示同样的标签。管理员更改开关园时间后，已打开的页面会随即更新。断网时不显示。',
    ],
  ],
};

// The guides for each side. They read on a phone and print to PDF from the
// browser's print dialog; print styles show only the guides.
const adminSections: readonly Section[] = [
  {
    ...controls,
    intro: [
      'Start with Students, Teachers and Pending parents to set up access. For daily work, check pending items, then open Attendance. Use Back to school pages to leave this guide.',
      '首次设置先看「学生名册」「教师名单」和「待关联家长」。日常先看待处理事项，再进「出勤」。点「返回园所页面」退出手册。',
    ],
  },
  {
    id: 'daily',
    title: ['A school day at a glance', '每日工作流程'],
    steps: [
      [
        'Before opening, check that the school hours under School settings are correct.',
        '开园前，在「园所设置」确认开关园时间正确。',
      ],
      [
        'As children arrive, check each one in under Attendance.',
        '孩子到园时，在「出勤」为每个孩子签到。',
      ],
      [
        'At pickup, verify the caregiver in person, hand the child over, then clock the child out.',
        '接领时当面核验接领人身份，交接孩子后再为孩子签退。',
      ],
      [
        'Read the family messages in Drop-off and pickup before check-in and before handoff. Use the bell at the top to turn on message notifications.',
        '签到前和交接前，先到「送接」查看家长留言。点顶部铃铛可开启留言通知。',
      ],
      [
        'When every child is clocked out or absent, open Reports and select Save today’s attendance.',
        '所有孩子都已签退或缺席后，打开「出勤报表」，点击「保存今日出勤」。',
      ],
      [
        'Review the month in Reports and export a PDF when needed.',
        '在「出勤报表」查看本月出勤，需要时导出 PDF。',
      ],
    ],
  },
  {
    id: 'sign-in',
    title: ['Sign in and password', '登录与密码'],
    points: [
      [
        'Sign in with the school administrator account. Your email appears at the top after signing in.',
        '使用本园管理员账号登录，登录后页面顶部显示当前账号。',
      ],
      [
        'Use Change password at the top to set a new password. Do not share the administrator account.',
        '在页面顶部点击「更改密码」设置新密码。请勿与他人共用管理员账号。',
      ],
      [
        'Choose a page with the buttons at the top: three to a row on a phone, one row on a wide screen.',
        '用顶部的按钮切换页面：手机上每行三个，宽屏排成一行。',
      ],
      [
        'When something waits for you (leave requests, teacher account applications, teachers who forgot their sign-in or password, parents waiting to be linked), a Waiting for you line above the page buttons shows the total, which drops as each is handled. The page buttons Leave requests, Teachers and Pending parents show their counts in red, and the browser tab shows the total, e.g. (3) Sunflower Connect. The line disappears when everything is handled. It only shows while this page is open: there is no notification on a locked phone, so open the page each morning and afternoon.',
        '有待处理的事项（请假申请、教师账号申请、教师忘记登录名或密码、待关联家长）时，页面按钮上方会出现「待处理」一行，显示总数，每处理一项就减少。「请假消息」「教师名单」「待关联家长」按钮上用红色数字显示各自的数量，浏览器标签显示总数，如「(3) Sunflower Connect」。全部处理完后这一行自动消失。只有打开本页面时才能看到，手机锁屏时不会通知，请每天早上和下午各打开一次。',
      ],
    ],
  },
  {
    id: 'attendance',
    title: ['Attendance', '出勤'],
    intro: [
      'Attendance shows every current student and today’s status.',
      '「出勤」页面列出所有当前学员及其今日状态。',
    ],
    points: [
      [
        'All shows checked-in students first, followed by those awaiting check-in, those on leave and those already clocked out. Select Early return to set the first day back. Check the child in separately on arrival.',
        '「全部」依次显示已签到、等待签到、请假、已签退的学员。点击「提前返园」，选择学员实际或预计到园的日期并确认。到园后再单独签到。',
      ],
      [
        'Not checked in: the child has not arrived yet. Before opening time, everyone who has not arrived shows this way.',
        '未签到：孩子尚未到园。开园前，未到园的学员都显示为「未签到」。',
      ],
      [
        'Awaiting check-in: a child who has not checked in shows as awaiting check-in all day on the attendance page and the display. Absent is used only in Reports: expected that day, not on leave and never checked in.',
        '待签到：还没签到的学员在出勤页和显示屏上整天显示为「待签到」。「缺席」只用于出勤报表：当天应到、未请假且没有签到。',
      ],
      [
        'Check in when the child arrives. Clock out only after the child is handed to an authorized caregiver.',
        '孩子到园时点击签到；只有在孩子交给授权接领人之后才点击签退。',
      ],
      [
        'Who checked a child in and out: in Attendance, the staff name follows the check-in time (“checked in by Ms. Wang”) and the clock-out time (“by Ms. Wang”); the daily records in Reports show who clocked out. Check-ins and clock-outs made with the administrator account read “Administrator”. Names are saved at that moment, so a teacher reissued under the same name reads the same, and a later rename does not change past records. Records from before this feature show no name. Only administrators see it.',
        '谁签到、谁签退：「出勤」中签到时间后面显示「签到人：王老师」，签退时间后面显示「签退人：王老师」；「出勤报表」的每日记录显示签退人。管理员账号操作的显示「管理员」。姓名在操作时记录，重新开通的同名教师显示相同姓名，之后改名也不会改变以前的记录。此功能启用前的记录不显示姓名。只有管理员端显示。',
      ],
      [
        'Clock out all remaining students: use it when every remaining family has picked up together. Check each child in person first; the dialog lists their names.',
        '「签退剩余所有学员」：所有剩余家长同时来接时使用。请先逐一当面确认，确认框会列出这些孩子的姓名。',
      ],
      [
        'Ready for pickup: on a checked-in child, tap Mark ready. Linked parents then see “(name) is ready for pickup (time)” in the app, and parents who turned on the bell get a notification. Tap Undo ready to take it back. Clocking the child out clears it. It is a notice only: still verify the caregiver in person.',
        '已就绪：已签到学员旁点「标记已就绪」，关联家长打开应用即可看到「（姓名）已准备好，可以来接了（时间）」；打开了铃铛通知的家长还会收到通知。点「取消就绪」可撤回；签退后自动清除。这只是提示，交接仍须当面核验接领人。',
      ],
      [
        'Before check-in, families may send an arrival time, a private attendance message, or both. Only this school’s teachers and administrators can read the message under Drop-off and pickup. The school display shows the estimated time only. Check-in clears both.',
        '签到前，家长可发送预计到园时间、出勤留言或两者。本园老师和管理员可在「送接」页阅读留言。显示屏只显示预计到园时间。签到时自动清除这两项。',
      ],
      [
        'Open Drop-off and pickup. The count covers unread attendance messages in Drop-off and pickup messages in Pickup. Each message is a small card with the name, relationship and time, the message in a yellow box and the buttons below it. Tap Read to close it on this device, or Mark all read beside the heading; the parent who sent it sees Read by the school, no reply yet. With more than three, tap Show more for the rest. Tap Delete, then Confirm delete, to remove it for everyone, including the parent who sent it. Read marks are local to this browser and account. Edited messages appear again. Check-in clears attendance messages; clock-out clears pickup messages. A message the parent marked Administrators only is shown only to administrators, with that tag; teachers never receive it. The parent who sent a message can see it and change or delete it; other parents cannot. Tap Reply to answer once, in up to 20 characters; the parent sees it as School reply under their message, and the message is marked read. A reply goes when the parent changes or deletes the message, and at check-in or clock-out.',
        '出勤留言和接领留言都在「送接」页：出勤留言在上方「☀️ 送园」，接领留言在下方「🌙 接园」，「送接」按钮下显示两者合计的待读数，例如「2 条留言待读」。每条是一张小卡片：姓名、关系和时间，留言内容在黄色框里，按钮在下方。点「已读」在本机收起该条，也可点标题旁的「全部已读」，发送的家长会看到「园方已读，暂未回复」。超过 3 条时，点「显示其余 N 条」查看其余留言。点「删除」再点「确认删除」，会为所有人删除这条留言，发送的家长那边也会消失。已读标记按账号保存在当前浏览器。家长更新留言后会再次提醒。签到后出勤留言自动消失，签退后接领留言自动消失。家长勾选「仅管理员可见」的留言只显示在管理员端，并带有该标记，老师端收不到。发送留言的家长本人可以看到、修改或删除自己的留言，其他家长看不到。点「回复」可回复一次，最多 20 字，家长会在自己的留言下看到「园方回复」，该条随即标为已读。家长修改或删除留言、签到或签退时，回复一并删除。',
      ],
      [
        'To check who is on leave, open Leave on the teacher page and tap a name for dates and details. Administrators approve requests or record an early return. Staff must still check the child in on arrival.',
        '老师在「请假」点姓名可查看日期和详情。审批申请或办理提前返园由管理员操作。孩子实际到园后，工作人员还要为孩子签到。',
      ],
    ],
    warning: [
      'An arrival notice from a parent is never enough to release a child. Staff must verify the caregiver in person.',
      '家长的到园通知不能作为交接依据，工作人员必须当面核验接领人身份。',
    ],
  },
  {
    id: 'leave-requests',
    title: ['Leave requests', '请假消息'],
    intro: [
      'Parents can ask for leave for their linked children from the parent page. Requests appear in Leave requests, after Attendance; the tab shows how many are waiting.',
      '家长可在家长端为已关联的孩子申请请假。申请显示在「出勤」后面的「请假消息」中，标签上显示待审批条数。',
    ],
    points: [
      [
        'Waiting shows every pending request through the last day of leave. Open a name and day count to review dates, the reason and actions. Use Filter to narrow the list. The next day, unanswered requests move to View overdue requests. Leave records combines staff entries and answered requests. An approved leave appears once, under each month its recorded dates cover. Both sections start closed. Open either to see its full list, then search by name or select a student and optionally choose a month. Filters apply only to that section. Select Show all to reset both filters in that section, or select × beside the name to keep only the month filter.',
        '「待审批」默认列出全部待审批申请。每行显示姓名和请假总天数，点开查看起止日期、原因和审批操作。需要时点「筛选」。请假结束日当天仍在「待审批」，次日仍未审批的申请移入「查看到期申请」。「请假记录」汇总园方登记和已处理的家长申请。同意的申请只列一次，跨月请假可在涉及的每个月查到。后两栏默认收起，点开即可查看列表。点击搜索框可直接选择学员，也可输入姓名查找后选择，还可按月份筛选。各栏独立筛选，点「显示全部」恢复该栏全部申请。点姓名旁的「×」可取消学员筛选，保留已选月份。',
      ],
      [
        'Each request shows the child, dates, reason (optional), the parent and when it was sent. Check it with the family, add a reply if you like, then choose Approve or Decline. Approving records the leave at once, exactly as if staff had entered it under Leave; declining changes nothing in attendance. The parent sees Approved or Not approved and your reply.',
        '每条申请显示孩子、日期、原因（选填）、家长和提交时间。与家长核对后，可填写回复（选填），再点「同意」或「不同意」。同意后系统自动登记这次请假，与在「请假」中手动登记相同；不同意不改变出勤。家长端会看到「已同意」或「未同意」以及回复。',
      ],
      [
        'Only administrators can answer. While a request is waiting, the parent can edit its reason or withdraw it (withdrawing deletes it); once answered it cannot be changed. On the parent page, Ask for leave opens the form and request history. Collapse beside Send request keeps the draft. The form closes once the school receives the request and stays open if delivery fails. Requests are grouped by status. Withdrawn ones disappear on reload. In Leave records, approved leave has Edit dates, Edit reason and Delete; changed dates apply to attendance and the display at once, the parent’s request keeps the dates asked for, and the change is recorded in the activity log. A declined request has Delete: it disappears from the parent page, attendance does not change, and the deletion is logged. Filter by All, Staff entry, Approved or Not approved. Open a leave record to edit the reason, end leave early or delete it. Deleting approved leave also deletes the parent’s request, so it disappears from the parent page; teachers’ lists update at once. Parents can ask for leave from 30 days back to a year ahead (test version; before launch this becomes today to 30 days ahead).',
        '只有管理员可以审批。家长在处理前可以修改原因或撤回申请（撤回即删除）；处理后不可更改。家长点「申请请假」打开表单和申请记录。点「发送申请」旁的「收起」可保留本次填写的内容。园所收到申请后自动收起并显示送达提示，发送失败可直接重试。列表按「等待审批」「已同意」「未同意」「已撤回」分组列出自己的申请，已撤回的只在本次打开页面期间显示。已同意的请假在「请假记录」中有「修改日期」「修改原因」和「删除」三个小按钮；修改日期后出勤和显示屏按新日期计算，家长的申请仍显示原申请日期，并记入操作记录。未同意的申请有「删除」按钮，删除后家长端也不再显示，出勤不受影响，记入操作记录。「请假记录」顶部可按「全部」「园方登记」「已同意」「未同意」筛选。请假日期或原因被改过时，还会显示「现登记为」的当前日期和原因。过了请假日期仍未处理的申请标为「已过期」，仍可同意（补登记请假）或不同意（按缺席统计）。打开请假记录可修改原因、办理提前返园或删除。删除已同意的请假时，家长端对应的请假消息也会一并删除，教师端同步更新。家长可申请 30 天前到一年后的请假（测试版；上线前改为今天到 30 天后）。',
      ],
      [
        'Requests are sent and answered only when the server confirms them; nothing is queued offline. The reason and reply are visible to administrators and that parent only; the TV never shows them.',
        '申请和审批都要收到服务器确认才算送达，不会离线排队。原因和回复只有管理员和该家长可见，显示屏不会显示。',
      ],
      [
        'Answered requests are kept for a year after the last leave day. A separate cleanup section then allows you to delete the answered records matching the selected month or student. Nothing is deleted automatically; each deletion is recorded in the activity log and cannot be undone.',
        '已处理申请自请假结束日起保留一年。满一年后可在「保留满一年的已处理申请」按月份或学员筛选后手动删除。待审批和到期未审批的申请均不在清理范围内。系统不会自动删除；每次删除都记入操作记录，删除后无法恢复。',
      ],
    ],
  },
  {
    id: 'pickup',
    title: ['Drop-off and pickup', '送接：送园与接领'],
    points: [
      [
        'Drop-off and pickup has two parts. Drop-off, at the top, lists unread drop-off messages and Expected this morning: children not yet checked in whose parent sent a drop-off time, soonest first. Pickup, below, holds unread pickup messages and the pickup queue. A drop-off time is not a check-in: check each child in on Attendance.',
        '「送接」页分两段。上方「☀️ 送园」列出待读出勤留言和「今天预计到园」：尚未签到、家长发了到园时间的孩子，按时间先后每人一行；不在今日名单上的孩子标「今日名单外」，不会因此加入签到名单。还在待读区的留言不会在下面重复显示。每条待读留言下的「已读」「回复」「删除」等宽，占满一行。两段的标题都可点击收起或展开，收起时标题旁显示概况，例如「3 人预计到园」「2 人预计接领」和待读数。还有孩子没签到时，「送园」自动展开、「接园」收起；全部签到后反过来，把位置留给接园。接领人已到园或有待读接领留言时，「接园」总会自动展开。手动点过后，情况变化时会重新自动安排。下方「🌙 接园」是待读接领留言和接领队列。家长发的到园时间不等于签到，仍须在「出勤」为孩子签到。',
      ],
      [
        'Each expected pickup card shows, on the name’s line in small text, how the account that submitted the time is related to that student, for example “Ming · Expected pickup · Father”, with the countdown and Confirm pickup beside each other below. Older links without a relationship show “Parent”. On phones each card takes a full row.',
        '家长提交预计到园时间后，学员卡片在姓名同一行用小字显示提交账号与该学员的关系，例如「小满 · 预计接领 · 爸爸」，下方倒计时和「确认接领」并排。旧记录缺少关系时显示「预计接领 · 家长」。手机上每张卡片占一整行。',
      ],
      [
        'Pickup messages: after check-in, a linked parent may leave one message of up to 20 characters, such as who is coming. Unread pickup messages appear above the queue, with Read, Reply and Delete; after Read the parent sees Read by the school, no reply yet. The Drop-off and pickup button shows the combined unread count. Only teachers and administrators can read them; the display never shows them. Clock-out clears the message.',
        '接领留言：孩子签到后，关联家长可留一条最多 20 字的留言，例如由谁来接。「送接」页下方「接园」在队列上方显示「待读接领留言」，可点「已读」「回复」或「删除」，点「已读」后家长会看到「园方已读，暂未回复」，「送接」按钮下显示待读数。只有老师和管理员能看到，显示屏不显示。签退后留言和回复自动清除。',
      ],
      [
        'Confirm a pickup only after verifying the caregiver in person and handing over the child.',
        '当面核验接领人并完成交接后，才能确认接领。',
      ],
      [
        'Pickup requests are not queued while offline. If the connection drops, wait for it to return and check the current status.',
        '离线时不会排队提交接领请求。网络中断时，请等待恢复后查看当前状态。',
      ],
    ],
  },
  {
    id: 'board',
    title: [
      'Post, correct or remove an announcement',
      '发布、修改和删除园所公告',
    ],
    points: [
      [
        'Open Announcements and tap Add announcement to show the editor. Write up to 600 characters. Check that the text is suitable for every family, then tap Post and wait for “Announcement posted.”',
        '打开「园所公告」，点「添加园所公告」展开输入框。填写最多 600 字，核对内容适合全园家庭阅读后点「发布」，等到页面显示「公告已发布」。',
      ],
      [
        'Today is selected when you open the page. To find an older post, tap Past announcements or choose a date under Announcement date. Tap the preview, then Change and Save, or Delete and Confirm delete.',
        '进入页面先看到今天的公告。查旧公告时点「往日公告」，或在「公告日期」选具体日期。点开公告后可点「修改」并保存，或点「删除」再点「确认删除」。',
      ],
      [
        'Only administrators manage announcements. You can review 14 days. Teachers and linked families can read 7 days. Count the posting day as day one, even after an edit. Ask families to check the page, as posting sends no alert.',
        '只有管理员能发布、修改和删除。管理员可查 14 天，老师和已关联家长可查 7 天。发布当天算第 1 天，修改后仍按原发布日期计算。发布公告不会推送通知，请提醒家长打开页面查看。',
      ],
    ],
  },
  {
    id: 'notes',
    title: [
      'Write, find and correct a child’s note',
      '写老师留言、按学生和老师查找、纠错',
    ],
    points: [
      [
        'Open Attendance and tap Note on the child’s card. For a checked-in child, Note is beside Mark ready and Confirm pickup and clock out. For a child already picked up, use Teacher notes → Add a note and search by preferred or registered English name.',
        '打开「出勤」，在学员卡片点「写留言」。在园时它与「标记已就绪」「确认接领并签退」并排。孩子已签退也可从「老师留言」点「添加留言」，用常用名或登记英文名查找。',
      ],
      [
        'Check the name, write up to 200 characters and tap Save. Wait for confirmation. Linked parents see the author. Only children who checked in today qualify. Teachers and administrators share a limit of two notes per child per day. A full button shows Limit reached.',
        '核对孩子姓名，写好内容后点「保存」，等页面提示家长可以看到。家长能看到署名。仅可给今天签到过的孩子写，每条最多 200 字。管理员和老师合计每个孩子每天最多 2 条，写满后按钮显示「留言已满」。',
      ],
      [
        'Open Teacher notes → View notes. Start with today or select a past date. Tap View students or View teachers to reveal the corresponding search box. Type part of a name, then choose a match. Combine both filters to find one teacher’s notes for one child.',
        '点「老师留言」→「查看留言」，默认显示今天。要查以前的记录，先选日期。点「查看学生」或「查看老师」才会出现相应搜索框。输入部分姓名，再点选匹配的人。两项可同时使用，查某位老师给某个孩子写的留言。',
      ],
      [
        'Open a note and check the child, author and date. You may change any teacher’s or administrator’s note and save it, or select Delete and Confirm delete. Reset filters returns to today and clears the names.',
        '点开留言，核对孩子、作者和日期。管理员可以修改自己或老师写的留言并保存，也可以点「删除」再点「确认删除」。点「重置筛选」清除姓名并回到今天。',
      ],
      [
        'All notes expire after 7 days including the original day. Editing does not restart the count. Parents see only notes for children linked to their account.',
        '所有学生留言统一保留 7 天，含写下当天。修改后仍从原日期算起。家长只能查看自己关联孩子的留言。',
      ],
      [
        'Can’t find the student? Check today’s attendance first. To review an earlier note, use View notes. The Add list only contains children who checked in today.',
        '写留言时搜不到学生？先核对今天的签到记录。「添加留言」只列今天签到过的孩子。查以前的内容请走「查看留言」入口。',
      ],
    ],
  },
  {
    id: 'reports',
    title: ['Reports: saving the day', '出勤报表：保存今日出勤'],
    intro: [
      'Saving takes a snapshot of today: when each student checked in and clocked out.',
      '保存会为今天拍下快照，记录每位学员何时签到、何时签退。',
    ],
    steps: [
      [
        'Check today’s closing time in School settings. If everyone has gone home early, select Save today’s attendance, check the closing time in the reminder and select Save now. Cancel to keep the live board unchanged.',
        '在「园所设置」设定关园时间。若所有孩子都已提前离园，点击「保存今日出勤」，核对弹窗中的关园时间后选「现在保存」。点「取消」可保留当前出勤状态。',
      ],
      [
        'Make sure every student is clocked out or absent. If anyone is still checked in, select Go to attendance for clock-out. Review the checked-in list. After confirming each handoff in person, clock students out individually or select Clock out all remaining and confirm the names. Return to Reports to save.',
        '确认所有学员都已签退或缺席。若还有学员未签退，点提醒下方的「前往出勤签退」，查看「已签到」名单。当面确认交接后，可逐个签退，也可点「签退剩余所有学员」核对姓名后确认「全部签退」。完成后回到「出勤报表」保存。',
      ],
      [
        'Select Save today’s attendance and confirm. The report shows today’s check-in and clock-out times, and the attendance screens and TV keep today’s final status.',
        '点击「保存今日出勤」并确认。报表显示今日的签到、签退时间，出勤页面和显示屏保留当天最终状态。',
      ],
      [
        'Before saving, the card lists expected students (not on leave) with no check-in; they will be counted absent. If a child came, check them in on the attendance page first. When nobody was checked in at all, the card says so. To correct today’s times, ask the administrator to reopen attendance.',
        '保存前，卡片会列出今天应到（未请假）但没有签到的学员，保存后他们记为缺席。如孩子来过，请先到出勤页补签到；全部学员都没签到时会特别提示。当天如需更正，请联系管理员撤销归档。',
      ],
      [
        'Archiving also closes drop-off and pickup for families. Arrival, cancellation, countdowns, ready notices and handoff messages are read-only. To contact the school after archiving, use the usual phone number. Future leave requests stay open.',
        '归档后，家长端关闭送园和接园操作。到达登记、取消、倒计时、接领就绪和送接留言均已锁定。需要联系时请直接致电园方。仍可申请以后日期的请假。',
      ],
      [
        'The card then shows that today’s attendance is saved, with the time. When enabled, the 20:50 PT archive skips days already saved here.',
        '卡片随后显示「今日出勤状态已保存」及保存时间。若已启用 20:50 PT 自动归档，任务会跳过已手动保存的当天。',
      ],
      [
        'Manual and automatic saves lock check-in and clock-out for all staff. To make changes today, an administrator selects Reopen attendance in Reports. Existing entries are kept. Save again after corrections.',
        '手动保存或自动归档后，所有人都无法签到、签退。当天如需修改，管理员可在「出勤报表」选择「撤销归档」，保留原有记录并恢复操作。修改后请重新保存。',
      ],
      [
        'Teachers can expand Today’s attendance below the attendance list to save the day. Select Go to clock-out to return to the clock-out button. Only an administrator can reopen attendance.',
        '教师在「出勤」名单下方点「今日出勤」可展开保存区，再点一次收起。若有学员未签退，点「前往签退」可回到签退按钮。只有管理员可以撤销当天归档。',
      ],
    ],
    warning: [
      'Only today’s archive can be reopened. A new attendance day starts at midnight Pacific time. Use Make up attendance for missed attendance on earlier days.',
      '只能撤销当天的归档。洛杉矶时间午夜自动开始新一天。往日漏记请使用「补记出勤」。',
    ],
  },
  {
    id: 'report-view',
    title: ['Reports: reading the month', '出勤报表：查看月度出勤'],
    points: [
      [
        'The report and PDF use the recorded dates of deactivation and restoration. For example, if a student was deactivated on May 4 and restored on May 14, May 4–13 count as neither absent nor on leave. Actual check-ins remain visible. May 14 follows the usual schedule.',
        '报表和 PDF 按操作记录扣除停用期间的应到日。例如，5 月 4 日停用、5 月 14 日恢复，5 月 4 日至 13 日既不计缺席也不计请假，已有签到照常保留。5 月 14 日起按正常排班计算。',
      ],
      [
        'Choose a month above the bar chart or use the calendar arrows. The calendar marks weekend program days in blue and holidays in the holiday colour. Select a day to see its attendance and times. Select the Attended or Absent count to filter the daily list, and select it again to show the full list.',
        '在柱状图上方选择出勤月份，或用月历箭头切换；设置周期后，只能切换到开园日至结束日（或今天）之间的月份。月历用蓝色标出周末班，用假期颜色标出闭园日和假期班。选择日期可查看当天的出勤状态及时间。点击「到园」或「缺席」人数筛选每日名单，再点一次恢复全部记录。',
      ],
      [
        'Choose a student in the Student filter or select a name in the chart or daily list. The calendar is above the individual monthly chart on a phone and beside it on a wider screen. Daily check-in and clock-out details appear below both. The selected name remains visible as a label. Use the dropdown to choose another student or All students. In the individual details, select an absent or leave date to view that day, or use the All / Regular / Weekend / Holiday buttons to filter dates.',
        '在「学员」下拉框选择学员，或点击柱状图、当天名单中的姓名，进入个人月度出勤情况。手机端日历位于个人柱状图上方，宽屏端两者并排，每日签到、签退明细显示在下方。选中学员的姓名作为标签显示。通过下拉框切换其他学员或「全部学员」。个人明细中可点击缺席、请假日期查看当天，或者使用「全部 / 常规 / 周末 / 假期」按钮筛选日期。',
      ],
      [
        'With All students selected, the Regular / Weekend buttons above the chart switch between the two classes; Regular is shown first. Students enrolled in both appear under Regular. Each bar also shows days attended and absent so far; an absence is a saved day on which the student was expected, did not check in and was not on leave. Under each name, separate bars show days attended on regular days (green), weekend program days (blue) and holidays — closure days or holiday programs — (orange); the weekend and holiday bars appear only when the student attended such a day, and weekend-class students show no regular bar. A purple bar with diagonal stripes shows days on leave through today; it appears only when there are any. Each bar reads days attended / days of that kind in the month after excluding recorded pauses without check-ins (regular days are all weekdays except closures and holiday program days; a closure or holiday program on a Saturday or Sunday counts as weekend, and only weekday ones count as holidays), so the weekend class is measured against this month’s weekend program days and the regular class against regular days. Selecting a calendar date returns to All students and shows everyone’s check-in and clock-out that day. PDF reports show the same bars and list each class on its own pages.',
        '选择「全部学员」时，柱状图上方的「常规班 / 周末班」按钮切换显示的班型，默认常规班；同时报读两班的学员列在常规班。每根柱子同时显示到目前的出勤和缺席天数：缺席指已保存记录的日子里，学员应到、未签到、也没有请假。姓名下方分条显示常规出勤（绿色）、周末出勤（蓝色）和假期出勤（橙色，闭园日或假期班）的天数；周末和假期为 0 天时不显示；周末班学员不显示常规出勤，只显示周末出勤和（有时）假期出勤。请假天数用紫色斜纹柱显示，统计至今天；为 0 时不显示。每条写成「出勤天数 / 本月该类日子天数（扣除有停用记录且未签到的日期）」：周末班学员按本月全部周末班日计算，常规班学员按本月全部常规日（周一至周五，剔除闭园日和假期班日）计算；闭园日或假期班若在周六、周日，算作周末出勤，只有工作日的才算假期出勤，不混在一起。点击月历日期会回到「全部学员」，显示当天全部学员的签到、签退。PDF 显示相同的分条，两个班型各自分页。',
      ],
      [
        'Today appears in the report only after it is saved.',
        '今日出勤在保存后才会出现在报表中。',
      ],
      [
        'The months to export and Export PDF form one control. Once a term is set under New term, only the months of that term are offered (while the opening day is still ahead, the months since the last clearing up to it). Choose a month, or All months of this term (All months to date without a term) for every month with attendance in one file; Export PDF stays disabled until something is chosen. When the PDF is ready the button becomes Download PDF.',
        '导出月份和「导出 PDF」合为一个控件。设置周期后，只列出本周期的月份（开园日尚未到来时，为上次清除后到开园日前的月份）。先选择某个月份，或选「本周期全部月份」（未设置周期时为「至今全部月份」）把有出勤记录的所有月份导出为一个文件；未选择前「导出 PDF」不可用。PDF 生成后按钮变为「下载 PDF」。',
      ],
      [
        'With a student selected, Export student PDF makes a one-student report for the month shown: days attended by regular, weekend and holiday days, days absent and on leave with their dates, and a table of every attended, absent or leave day with its day type, check-in and clock-out. It covers the whole month whatever day type is filtered. When it is ready the button becomes Download PDF. The file is made on this device and is not stored by the app; keep downloaded reports private.',
        '选择学员后，点击「导出学员 PDF」生成该学员当月的报表：常规、周末、假期出勤天数，缺席、请假天数及日期，以及每一天（出勤、缺席或请假）的日期类型、签到和签退时间。不受页面上日期类型筛选影响，始终包含整月。生成后按钮变为「下载 PDF」。文件只在本设备生成，应用不保存；下载的报表请妥善保管。',
      ],
      [
        'Archived clock-out corrections: for a past day saved by the 20:50 automatic save with a missing clock-out, verify the real handoff, then record the time and a reason once. The original record is kept. It is shown in the cloud app and in archive test setups; a manually saved day always has every clock-out.',
        '归档签退补记：20:50 自动保存的以往日期遗漏签退时，核实实际交接后可补记一次时间和原因，原始记录会保留。云端版本和归档测试环境中显示；手动保存的日子一定已全部签退。',
      ],
      [
        'Make up attendance: when a previous day counted a child absent who actually came (no check-in was recorded), choose the day in the report, open Make up attendance, pick the student, enter the arrival time (leaving time is optional) and a reason. Only students who were expected and have no check-in are offered. The original record is kept; the day counts as attended, so the absence count drops by one. The report marks the day as made up, the chart shows a separate Made up bar for that student, and it is recorded in the activity log. A make-up cannot be changed.',
        '补记出勤：往日漏记时，如孩子当天来过但没签到（被算作缺席）时，在报表中选该日期，打开「补记出勤」，选学员，填到园时间（离园时间选填）和原因后保存。只列出当天应到且没有签到的学员。原始记录保留，该日计为出勤，缺席天数随之减少一天；报表标为「补记」，柱状图为该学员另显示一条「补记出勤」，并记入操作记录；补记后不能修改。今日漏记请先撤销归档，再回到出勤页补签到、签退，核实后重新保存。',
      ],
    ],
  },
  {
    id: 'students',
    title: ['Students', '学生名册'],
    points: [
      [
        'Current students is the default list. Add a student there; the enrollment date is optional and sets the tenure shown. After saving, the form closes and shows Student added to the roster.',
        '默认显示「当前学员」，在此新增学生；入园日期可选填，学龄按入园日期计算。保存后表单自动收起，并显示「学生已加入名册。」',
      ],
      [
        'The roster has two cards. Manage students holds Add student and the action bar: pick the action (Edit name, Leave, Change program, Deactivate, Graduate or Restore), then the student in the list shown below, with a name search, All students / Regular / Weekend filters and a program tag after each name. Restore lists inactive students only; the other actions list current students. Cancel action, next to the action menu, leaves the action at any time. Student lists below shows the students by program and status.',
        '学生名册分为两张卡片。「学员管理」中有「新增学生」和操作栏：先选操作（编辑姓名、请假、更改班型、停用、毕业、恢复），再在下方直接显示的学员列表中选择：可输入姓名搜索，用「全部学员」「常规班」「周末班」筛选，每名学员后面显示班型标签。「恢复」只列出停用学员，其余操作只列出当前学员。操作旁的「取消操作」随时退出当前操作。下方「学员列表」按班型和状态列出学员。',
      ],
      [
        'Leave covers one or more days; the reason is optional and only staff can read it. Students on leave show as On leave, not absent, on the attendance page, the TV and the report. Administrators can edit the reason or choose Early return for current or upcoming leave. Leave covering the return date ends the previous day. If the return date is the first day, that leave is cancelled. Other trips are kept. Save leave closes the form after confirmation. Open Leave requests → Leave records to edit or delete a record. Deleting turns the days the child did not come into absences and is recorded in the activity log.',
        '「请假」可跨多天，原因选填且仅工作人员可见。请假学员在出勤页、显示屏和报表上显示为「请假」，不算缺席。管理员可在当前或未来的请假记录上点「提前返园」。覆盖返园日的请假保留至前一天。选请假首日会取消该次请假，其他未覆盖返园日的假期照常保留。「保存请假」收到确认后自动收起。到「请假消息」→「请假记录」按学员和月份查找、修改或删除请假。删除后孩子没来的日子重新算作缺席，并记入操作记录。',
      ],
      [
        'The attendance list has filters: All, Awaiting clock-in, Checked in, Clocked out and On leave, each with its count (a filter with nobody in it cannot be chosen). A student on leave today shows the leave dates, the reason (or No reason given) and when the leave was recorded, also after a check-in. A student on leave who has not checked in has no Clock in button; select Early return and choose a date from today through the last day of leave. For example, returning on May 10 keeps leave through May 9. Check in separately on arrival. Select Edit reason to correct the reason and Save reason to keep it; it is saved only when the server confirms. Teachers can view today’s leave details under Leave. The TV never shows the reason. Teachers can select Clock in remaining students (N) under All to check in students still waiting, including those needing a make-up. Clock in all (N) in a single category applies to that category only. Administrators find Clock in all under Awaiting clock-in. Check every name and confirm each child is here. Students on leave are excluded.',
        '出勤列表上方有筛选：「全部」「等待签到」「已签到」「已签退」「请假」，各显示人数（人数为 0 的不能选）。今天请假的学员显示请假日期、原因（未填写时显示「未填写原因」）和登记时间；即使已签到也会显示。请假且未签到的学员不显示「签到」按钮；点「提前返园」，可选今天至假期最后一天。例如选 5 月 10 日返园，5 月 9 日仍算请假，10 日到园后再单独签到。点击「修改原因」可修改原因，点击「保存原因」保存，收到服务器确认后才算保存。「修改原因」「提前返园」和管理员的「删除」排成一行小按钮；「删除」确认后删除整次请假及家长端对应的请假消息，并记入操作记录。教师的「请假」页从上到下是「今日请假」「未来 7 天请假」（含带「待审批」标签的家长申请）和折叠的「请假记录」，均只能查看，点学员姓名可查看详情。显示屏不会显示请假原因。教师在「出勤」的「全部」下点「签到剩余学员（N）」，可一次为未签到和待补签到的学员签到。选「缺席」「未签到」或「待补签到」后，「全部签到（N）」只处理当前分类。管理员在「等待签到」中使用「全部签到」。请先逐一核对弹窗中的姓名，确认每个孩子都已到园。请假学员不计入名单。',
      ],
      [
        'Regular-class students need no daily list: Monday to Friday every current regular-class student is expected automatically. Inactive students are not listed, students on leave show as On leave, and holidays and weekend program days follow their own lists. On an ordinary Saturday or Sunday with no weekend program nobody is expected, so nobody shows as absent. Being expected is not attendance: check each student in when they actually arrive.',
        '常规班学员不需要每天加入名单：周一至周五，所有在读的常规班学员自动列为应到。停用学员不列出，请假学员显示「请假」，假期和周末班日按各自的出勤名单。没有周末班的普通周六、周日不安排任何学员，也不会有人显示缺席。应到不等于出勤：学员实际到园时仍要签到。',
      ],
      [
        'Leave records are kept for a year after the last day of leave. After that, Expired leave records under Leave requests → Leave records → Records kept for a year lists how many there are; delete them there. Nothing is deleted automatically; each deletion is recorded in the activity log and cannot be undone.',
        '请假记录自请假结束日起保留一年。到期后，在「请假消息」→「请假记录」→「保留满一年的记录」下的「到期请假记录」可看到条数并删除。系统不会自动删除；每次删除都记入操作记录，删除后无法恢复。',
      ],
      [
        'When adding or changing a student’s enrollment, choose either Regular or Weekend; a student has exactly one program. A regular student who joins some weekends is added to those days’ lists instead. Holiday programs use a separate list for each day. In Student lists, the Program menu (with the number of current students) shows the Regular (the default) or the Weekend students, next to the Current, Inactive and Graduated filters.',
        '新增学员或更改报读班型时，在「常规班」「周末班」中选择一项，每名学员只有一种班型。常规班学员偶尔上周末班时，把该学员加入当天名单即可。假期班使用按日名单。「学员列表」中的「班型」（括号内为当前学员人数）可选常规班（默认）或周末班学员，旁边是当前、停用、毕业学员筛选。',
      ],
      [
        'On the administrator attendance page, open Weekend / holiday attendance list. Pick an eligible date in the calendar (today or up to two months ahead), choose Add students, tick the expected students from all current students, and save. Edit list opens the saved selection so you can add or remove students and save again. On that date the attendance page and display use the saved expected list and retain actual attendance records. Students can join regardless of enrollment. The list sits below the attendance list. In its calendar weekend program days are shown in blue only; weekday closure days (holidays) and holiday program days take the holiday colour and say Holiday, while those on a Saturday or Sunday are shown as weekend. Dates before today cannot be chosen but keep their colour. A closure day can be chosen too: add the students who still come from all regular and weekend students (All regular students / All weekend students); only they show that day, during that day’s opening hours (set under Closure days; the regular hours if not set), and teachers can check in only them. With nobody added the day stays closed. On a weekend program day without a saved list, all weekend program students are expected. Choosing the day ticks them already: untick any who will not come, tick regular students who will join, and save. Once saved, the list decides. A weekend student added later (or moved to the weekend program) is added to the weekend lists already saved from today on, so they are expected there too; holiday program and closure lists are not changed. If you untick everyone and save, the day returns to the default of all weekend students. You can also record leave for a weekend student.',
        '「周末班 / 假期班出勤名单」位于出勤列表下方。日历中周末班日期只用蓝色标出；工作日的闭园日（节假日）和假期班日期用假期颜色并标「假期」，落在周六日的按周末显示。今天以前的日期不能选择，但仍显示颜色。闭园日也可以选：从常规班、周末班全部学员中添加仍要来的学员（有「全选常规班学员」「全选周末班学员」），当天只显示添加的学员，按当天开园时间出勤（在「假期（闭园日）」中设置，未设置时按常规班时间），教师也只能为他们签到；不添加则与以前一样闭园。周末班日期未保存名单时，所有周末班学员默认出勤；选中该日时这些学员已勾选，可取消不来的周末班学员、勾选要来的常规班学员后保存，保存后以名单为准。之后新增的周末班学员（或改为周末班的学员）会自动加入今天及以后已保存的周末班名单；假期班和闭园日名单不会自动更改。全部取消并保存则恢复为默认的全部周末班学员。周末班学员不来也可登记请假。管理员在出勤页打开「周末班 / 假期班出勤名单」，在日历选择日期（当天或提前两个月内），点击「添加出勤学员」，从全部当前学员勾选应出勤者，再点击「保存名单」。已保存名单可点击「更改名单」调整勾选并重新保存。当天出勤页与显示屏使用保存的应出勤名单，并保留实际出勤记录。任何当前学员均可加入，不限报读班型。',
      ],
      [
        'Use Leave if enrollment continues and the student can return without reactivation: choose the first and last day of leave. There is no length limit and no reminder for long leave. Only an administrator can deactivate a student.',
        '学员继续在读、返园无需办理恢复手续时选「请假」，选择请假的开始和结束日期即可。请假不分长短，也没有长假提醒。系统不会自动停用。',
      ],
      [
        'Use Deactivate when enrollment pauses. Parents temporarily lose access to the student and cannot report pickup arrival. An administrator must select Restore before check-in on the day of return. The report excludes recorded pauses from the deactivation date through the day before restoration. Actual check-ins are retained.',
        '暂停在读时选「停用」。停用期间学员无法签到，家长暂时无法查看该学员或登记到达。返园当天由管理员先「恢复」，再签到。报表按操作记录扣除停用当天至恢复前一天的应到日，保留实际签到。恢复当天按班型和日历判断是否应到。',
      ],
      [
        'Graduate asks for the graduation date. Graduation is final and cannot be undone. Graduates are grouped by year.',
        '点击「毕业」需选择毕业日期。毕业后不能恢复，毕业学员按年份分组。',
      ],
      [
        'Inactive and graduated students cannot be renamed. Their attendance and guardian links are kept.',
        '停用和毕业学员不能改名，其出勤记录和家长关联会保留。',
      ],
      [
        'A graduate’s record is kept for 10 years after the graduation day. After that, the Graduated students list names the expired records; select Delete expired graduate records to delete them with their guardian links. Deletion cannot be undone and is recorded in the activity log.',
        '毕业学员记录自毕业日起保留 10 年。到期后，「毕业学员」列表会列出到期学员，点击「删除到期毕业学员」即可连同家长关联一起删除。删除后无法恢复，操作记录会记下每次删除。',
      ],
    ],
  },
  {
    id: 'teachers',
    title: ['Teachers', '教师名单'],
    points: [
      [
        'When you add a teacher, the password is shown only once. Give it to the teacher in person.',
        '添加教师时，系统生成的密码只显示一次，请当面交给教师。',
      ],
      [
        'Teachers may have the same name, whether added by you or approved from an application. Each has a different username; records show the teacher’s name, so a new username does not change how records read.',
        '教师姓名可以相同，管理员添加或批准申请时都允许。每位教师的登录名不同；记录中显示教师姓名，换登录名不影响记录的显示。',
      ],
      [
        'Names and notes: administrators cannot change a teacher’s name; each teacher changes it under Edit profile on the teacher page. Enter an optional note when adding a teacher or use Manage → Add note or Edit note to keep a note about the teacher (up to 50 characters). Only administrators see the note; it appears under the teacher’s name, and a reissued account keeps it. Empty the note to remove it.',
        '姓名与备注：管理员不能修改教师姓名，由教师本人在教师端「更改资料」中修改。添加教师时可选填备注，在「管理」中点「添加备注」或「修改备注」也可随时记录或修改（最多 50 字）。备注只有管理员能看到，显示在教师姓名下方，重新开通账号时会一并带到新账号。清空备注即可删除。',
      ],
      [
        'Pending teacher applications: approve only people you know work at the school.',
        '待审核教师申请：只批准确认在本园工作的人员。',
      ],
      [
        'Open Password reset requests, verify the teacher and request number in person, then select the matching teacher by name and current username. Edit the proposed username, confirm identity and issue the new account. For a request made in person, use Manage → Reissue account. The system suggests a new username (for example wang2) and shows a one-time password once; the old account is disabled and attendance history is kept. Ask the teacher to change the password under Edit profile after signing in.',
        '打开「重置密码请求」，当面核验教师本人和请求编号，按姓名及当前登录名选定教师。可修改系统建议的新登录名，再勾选核验并点「开通新账号」。无线上请求时，可在名单中点「管理」→「重新开通账号」。系统会建议新的登录名（如 wang2），一次性密码只显示一次；旧账号会被停用，历史出勤保留，备注也会带到新账号。请提醒教师登录后点「更改资料」改成自己的密码。',
      ],
      [
        'Each section is folded; select its title to read the details.',
        '各说明默认折叠，点击标题即可展开阅读。',
      ],
    ],
  },
  {
    id: 'parents',
    title: ['Parents', '家长关联'],
    points: [
      [
        'Pending parents: choose Manage on a parent’s row to open the application. Choose Close to collapse it. Check the caregiver against school records and match the application number shown on their page before linking a child. Before linking you can add or correct their phone, contact email and stated relationship (Edit or Add beside each); the relationship then fills in the link form.',
        '待关联家长：每位家长的资料默认收起。点姓名或「管理」展开，点「收起」关闭。按园方登记资料核验身份，核对家长页面显示的申请编号后，再关联孩子。关联前可点各项旁的「修改」或「补填」，更正联系电话、联系邮箱和与孩子的关系；改后的关系会作为关联时的默认值。',
      ],
      [
        'Linked parents: choose Manage to review which children each parent can see, and to update their phone, contact email and relationship to each child.',
        '已关联家长：点「管理」查看每位家长可见的孩子，修改联系电话、联系邮箱和与每个孩子的关系。',
      ],
      [
        'Relationship to the child: parents choose it when registering (mother, father, grandparents or Other with a short note). Confirm or change it when linking each child; later, open the parent and use Edit beside Relationship. Older links read Parent until you set it. When that account taps I’m here, teachers and the admin pickup queue show the relationship and the parent’s name; the classroom display shows the relationship only. It is never proof of a handoff: verify the adult in person.',
        '与孩子的关系：家长注册时选择（妈妈、爸爸、奶奶、爷爷、外婆、外公，或「其他」并填写）。关联每个孩子时核对或修改，之后可展开该家长，点「关联学生关系」旁的「修改」更改。以前的关联显示为「家长」，需要时请补填。该账号点「我到了」后，教师端和管理员的接领队列显示「关系 · 家长姓名」，教室显示屏只显示关系（如「妈妈已到园」）。这只是提示，不能作为交接依据，仍须当面核验接领人身份。',
      ],
      [
        'Login and passwords: parents sign in with their email. A parent who forgets the password chooses Forgot password? on the sign-in page, and a reset link is sent to that email; the school does not need to step in. Parents can also change their password under Profile, the same way teachers do: current password, then the new one twice. To use a different login email, the parent registers a new account; after you verify them in person, link their children to it and unlink the old account.',
        '登录与密码：家长用邮箱登录。忘记密码时，家长在登录页点「忘记密码？」并输入登录邮箱，系统会把重置密码链接发到该邮箱，无需园方处理。家长也可在「个人资料」中点「更改密码」，方法与教师相同：输入当前密码和两次新密码。需要更换登录邮箱时，请家长重新注册一个账号；管理员当面核验身份后，把孩子关联到新账号，再解除旧账号的关联。',
      ],
    ],
  },
  {
    id: 'account-rules',
    title: ['Account and profile rules', '账号与资料规则'],
    intro: [
      'What each side can do with accounts and contact details.',
      '各端在账号和联系方式方面的规则。',
    ],
    points: [
      [
        'Admin: verify each parent in person before linking a child. Under Pending parents and Linked parents you can add or correct a parent’s phone, contact email and relationship (to the child they named while waiting, to each linked child afterwards). You cannot see or change a parent’s login email or password. A parent who wants a different login email registers a new account; verify them, link their children to it and unlink the old one. The children’s names and relationship a parent writes are hints only.',
        '管理员端：关联孩子前须当面核验家长身份。在「待关联家长」和「已关联家长」中都可补填或修改家长的联系电话、联系邮箱和关系（待关联时改家长填写的关系，关联后改与每个孩子的关系）。管理员看不到也不能修改家长的登录邮箱和密码。家长要更换登录邮箱时，请其重新注册新账号，管理员核验后把孩子关联到新账号，再解除旧账号的关联。家长填写的孩子姓名和关系只是核对线索。',
      ],
      [
        'Parents: registering needs a name, a login email, a password (at least 6 characters) and the children’s names, all required, and a relationship to the child. The login email is used to sign in and to reset a forgotten password. Contact email and phone are optional. Once linked, each child’s name and the parent’s relationship appear as a label right under the page title, for example “Ming Grandmother (mother’s side)”. Under Profile, parents edit their name, phone and contact email (both optional); the panel closes after saving. Change password needs the current password. Forgot password? on the sign-in page sends a reset link to the login email.',
        '家长端：注册时姓名、登录邮箱、密码（至少 6 个字符）和孩子姓名为必填，并须选择与孩子的关系。登录邮箱用于登录和找回密码。联系邮箱和联系电话为选填。关联孩子后，页面标题下方以醒目标签显示孩子姓名和家长与孩子的关系，例如「小明 外婆」。家长可在「个人资料」中修改姓名、联系电话和联系邮箱（电话和邮箱均为选填），保存后自动收起。「更改密码」须输入当前密码。忘记密码时，在登录页点「忘记密码？」，系统会向登录邮箱发送重置链接。',
      ],
      [
        'Teachers: sign in with the username and password the school assigned. Under Edit profile on the account card they change their own name and password; administrators cannot change a teacher’s name. A teacher who forgets them contacts an administrator, who verifies them in person and reissues a new username and one-time password. Teachers cannot see or change parents’ contact details or accounts: pass any change to an administrator. Students not yet clocked in show Waiting to clock in.',
        '教师端：使用园方分配的登录名和密码登录，可在账号卡片的「更改资料」中修改自己的姓名和密码；管理员不能修改教师姓名。忘记登录名或密码时，请联系管理员当面核验，管理员会重新开通新的登录名和一次性密码，登录后请改成自己的密码。教师看不到也不能修改家长的联系方式和账号，如需修改请转交管理员。尚未签到的学员显示「待签到」。',
      ],
    ],
  },
  {
    id: 'settings',
    title: ['School settings and the TV display', '园所设置与显示屏'],
    points: [
      [
        'School hours decide when teachers can check children in. Children not checked in show as awaiting check-in, never absent, on live pages.',
        '开关园时间决定老师可签到的时段。未签到的学员在出勤页和显示屏上显示「待签到」，不显示缺席。',
      ],
      [
        'Use Print role links to share the correct sign-in page. Guide opens the administrator, parent and teacher manuals. Print / save as PDF includes all three in English and Chinese.',
        '点「打印各端入口」分发对应的登录入口。点「使用手册」可查阅管理员、家长和教师三份说明。「打印 / 保存为 PDF」一次包含三份中英文手册。',
      ],
      [
        'New term: under New term in School settings, choose Set the term and enter the opening day (from a year back up to 400 days ahead) and the end day (after the opening day, not before today, at most 18 months later; it defaults to a year after the opening day), for example 28 December 2026 to 28 December 2027. The card shows the Current term; Change current term adjusts it. Closure days and the weekend program follow this term. From 15 days before the end day (and after it, until a new term is set) a reminder shows the days left: Export and clear opens Export and clear term data at the bottom of Reports, Set new term opens this card; the reminder also links to the student roster and to waiting and linked parents. After clearing, set the new opening and end day here (the opening day defaults to the old end day). Export and clear term data in School settings also opens that section in Reports.',
        '新学期开园：在园所设置的「新学期开园」中点「设置周期」，填写开园日（最早一年前，最晚 400 天后）和结束日（晚于开园日、不早于今天、开园日后 18 个月以内；默认为开园日一年后），例如 2026 年 12 月 28 日开园、2027 年 12 月 28 日结束。卡片显示「当前周期」，「更改当前周期」可调整。假期（闭园日）和周末班都按这个周期。结束日前 15 天起（过了结束日、设置新周期之前也会继续）会出现提醒并显示还剩几天：「导出并清除」打开「出勤报表」底部的「导出与清除周期数据」，「设置新周期」打开本卡片；提醒中也有学生名册、待关联家长和已关联家长的快捷按钮。清除后回到本卡片设置新的开园日与结束日（开园日默认为原结束日）。园所设置中的「导出与清除周期数据」也可直达报表中的该区域。',
      ],
      [
        'Export and clear term data (bottom of Reports) has three steps; Help explains them. Step 1, Export attendance: Export attendance PDF makes one file from the last clearing (or the first day of use) to yesterday, or to the end day in the last 15 days of the term. Its first page shows the totals and attendance bars by program; then one page per student with each month’s expected days (regular days for the regular program, weekend days for the weekend program), regular, weekend and holiday attendance, absences and leave, monthly bars (attended / expected), and the absent and leave dates (leave dates without the weekday). Check the PDF and keep it safe.',
        '「导出与清除周期数据」位于「出勤报表」底部，分三步，点「说明」查看操作说明。第 1 步「导出出勤」：点「导出出勤 PDF」，范围从上次清除（或开始使用）到昨天；周期结束前 15 天起到结束日。首页为全部学员合计和按班型的出勤柱状图，之后每名学员一页，按月列出应出勤天数（常规班按常规日、周末班按周末班日）、常规出勤、周末班、假期班、缺席、请假天数，附每月柱状图（出勤 / 应出勤）及缺席、请假日期（请假日期不写星期）。打开 PDF 核对后妥善保存。',
      ],
      [
        'Step 2, Archive and clear: Clear the history before today is always shown once a term is set and deletes the records before today. It first shows how many days are left until the end day (and, if the term is not ending yet, that this term’s records before today go too), then asks whether the PDF was exported and saved. Make the archive file gathers every record about to be deleted into the term archive file (JSON, one per term, with the records and the PDF’s summary). Download term archive file and keep it safe; only then Saved — delete now is enabled and the deletion starts. If you leave before deleting, or the free plan’s daily limit stops it, Continue clearing appears and makes the archive again from what is left.',
        '第 2 步「存档并清除」：设置周期后「清除今天以前的历史数据」一直显示，删除今天以前的记录。点后先提示距周期结束日还有几天（周期尚未结束时还会提醒本周期今天以前的记录也会被删除），再问「是否已经导出数据并保存 PDF？」。点「生成存档文件」，应用找出将删除的全部记录，生成周期存档文件（JSON，每周期一个，含这些记录和 PDF 的汇总）。必须先点「下载周期存档文件」并妥善保存，「已保存，开始删除」才可点，随后开始删除。下载后未删除就离开，或删除因免费套餐每日上限中断时，会出现「继续清除」，并按剩余记录重新生成存档。',
      ],
      [
        'Deleted by clearing: attendance and archives (with make-ups), leave and parents’ leave requests, daily lists, pickup and drop-off estimates, ready-for-pickup notices and the activity log before the cutoff. Kept: students, accounts, parent links, teachers, closure days and school settings; graduate records follow the 10-year rule. Deleted records can only come back from the term archive file, so keep it with the PDF.',
        '清除删除截止日以前的：出勤及归档（含补记出勤）、请假、家长请假申请、当日名单、接领及入园预估、已就绪提示和操作记录。保留：学员、账号、家长关联、教师、闭园日和园所设置；毕业学员记录仍按 10 年规则保存。删除的记录只能用周期存档文件恢复，请与 PDF 一起妥善保存。',
      ],
      [
        'Step 3, Earlier terms: tap Choose a term archive file, or drop the .json file onto it; the file name then shows with Change file. The file is read on this device only and never uploaded; a file that is not this app’s archive, or was changed, is refused. Recreate the PDF makes that term’s PDF again. Restore the records (after a clearing has finished) writes the archive’s records back to the cleared days once you confirm; records that are there are not overwritten. Only this school’s archives from about the last two years can be restored, and not while a clearing is unfinished. If it stops (for example at the daily limit), open the file again later; what was written is skipped. The next clearing deletes restored records again. Archives exported before restoring was added can only recreate the PDF.',
        '第 3 步「以前周期」：点「选择周期存档文件」，或把 .json 文件拖到框内；选好后显示文件名和「更换文件」。文件只在本设备读取，不会上传；不是本应用的存档或被改动的文件会被拒绝。「重新生成 PDF」重新生成该周期的 PDF。「恢复数据」（须在清除完成后）确认后把存档中的记录写回已清除的日期，已有记录不会被覆盖。只能恢复本园、约两年以内的存档，清除未完成时不能恢复。恢复中断（例如达到每日上限）时，稍后重新打开文件即可继续，已写回的会跳过。下次清除时，恢复的记录会再次删除。旧版存档（加入恢复功能以前导出的）只能重新生成 PDF。',
      ],
      [
        'Programs: the Regular program and Weekend program cards are always shown with their hours. Change the regular hours with Change hours on the Regular card; it cannot be removed. If the weekend program is not set up yet, choose Set up weekend program (class days — Saturday and Sunday by default — and hours); it runs through the whole term set under New term, so it has no dates of its own, and it can be set up only once a term is set. The weekend card has Change hours and Remove; on its days its hours decide check-in, absence, the closing reminder and when the day can be saved. Holidays are set under Closure days. Older holiday programs stay listed and can be changed or removed. Removing a program asks for confirmation, and is allowed only when all its students are inactive or graduated.',
        '班型：常规班和周末班固定显示，并列出各自的开园、关园时间。常规班点击「更改开园时间」修改，不能移除。尚未设置周末班时点击「设置周末班」，填写每周上课日（默认周六、周日）和时间；周末班按「新学期开园」中的整个周期运行，不再单独填写起止日期，须先设置周期。周末班可「更改开园时间」或「移除」，这些日期内的签到、缺席、关园提醒和保存时间都按周末班。假期在「假期（闭园日）」中设置；以前添加的假期班仍会列出，可更改或移除。移除班型前须确认，且只有该班型的学员都已停用或毕业才能移除。',
      ],
      [
        'Closure days: tick the common holidays, or choose Add closure days to open the form for other closure dates from a start date to an end date (the same date adds one day); the form closes once the dates are added, and they must be within the term. Today disappears from Common holidays at opening time or 8:30 AM Los Angeles time, whichever comes first. On a closure range’s card, choose Change dates, Remove or Set opening hours; Remove asks first, then choose Confirm removal and Save closure days. Use Add common holiday to create a recurring month-and-day option, then tick it in each year you want to close. Choose the year with the year buttons at the top; on phones they stay at the top of the screen with Save closure days while you scroll. The settings cover the term set under New term, from its opening day to its end day (for example December 28, 2026 to December 28, 2027); while the opening day is still ahead, the days from today up to it are included too. Nothing before the day the school started using the app or before a finished clearing is listed. Until a term is set, closure days cannot be set. Common holidays, added ranges and the year list stay inside these days, and closures saved outside them stay saved but are not listed. To add holidays later than that, set the new term first; Save closure days is both beside the year and at the bottom. To open on a holiday, choose Set opening hours on its card and pick regular hours, weekend hours or custom hours; once saved, the card shows the hours and the button becomes Change hours. On a range of several days, choose one date under Apply to, or Entire range; each date keeps its own hours, and when they differ the card shows Some days open or Hours vary by day, with a short line of the dates that open and their hours (consecutive dates with the same hours are joined, as in 1/17–1/18). Each choice is staged: pick a date, choose its hours, then pick the next date. A choice with Entire range selected replaces every day. When all dates are set, choose Confirm and save once to save them, together with any other closure changes not yet saved; Cancel changes drops everything staged. A day that stays closed shows no hours. A common holiday inside a range is listed only on that range’s card, and adding one day that is already a closure day is refused: change its hours with Set opening hours instead. Regular and weekend hours follow later changes to those programs. On a holiday that stays closed nobody shows as absent and teachers cannot check in, except students added to that day’s attendance list, during the regular hours. On a holiday that opens, only the students on that day’s list are expected, during its hours. Parents get no closing reminder on holidays. Past closure days in this window stay listed, marked Past; choose an earlier year at the top to see them. They cannot be changed, and no new closure can start before today, so past attendance reports stay as they were. Past common holidays show only if they were closure days.',
        '假期（闭园日）：用顶部的年份按钮选择年份，手机上滚动时年份按钮和「保存闭园日」固定在屏幕顶部。设置范围为「新学期开园」中设置的周期，从开园日到结束日（例如 2026 年 12 月 28 日至 2027 年 12 月 28 日）；开园日尚未到来时，今天到开园日之间的日子也包括在内。不显示园所开始使用本应用以前或已清除的日期。未设置周期时不能设置假期。常见假日、添加日期和年份都只在这个范围内，范围外已保存的闭园日仍保存，只是不列出；要设置更晚的假期，请先设置新的周期。勾选常见假日，或在「其他闭园日」点「添加闭园日」打开表单，填写开始、结束日期和名称；起止日期相同时添加一天，日期须在本周期内，添加后表单自动收起。「常见假日」到当天开园时间或上午 8:30（以洛杉矶时间较早者为准）就会隐藏今天的选项。可在日期范围卡片上点「更改闭园日期」「移除」或「设置开园时间」；点「移除」会先显示确认提示，点「确认移除」后再点「保存闭园日」生效。「添加常见假日」可保存每年重复的固定月日选项，在需要闭园的年份勾选它。「保存闭园日」在年份旁和底部各有一个。假期要开园时，点击卡片上的「设置开园时间」，选择常规班时间、周末班时间或自定义时间，保存后卡片显示开园时间，按钮变为「更改开园时间」；多天的假期可在「适用日期」中选择某一天或「整段假期」，每天保留各自的时间，各天不同时卡片显示「部分日期开园」或「每天的开园时间不同」，并在日期下方用一行小字列出开园的日期和时间（连续且时间相同的日期合并，如 1/17–1/18）。每次选择都会先暂存：选一天、选好时间，再选下一天；选「整段假期」时的选择会覆盖各天。全部设好后点一次「确定并保存」，连同其他尚未保存的闭园日修改一起保存；点「放弃修改」放弃所有暂存。保持闭园的日子不显示时间标签。假期范围内的常见假日只在该假期卡片中显示，不在「常见假日」中重复列出；添加已设为闭园日的单日会被拒绝，请在原假日或假期的「设置开园时间」中调整当天时间。选常规班或周末班时间时，以后更改该班型的时间也会跟着更新。保持闭园的假期学员不显示缺席，教师不能签到（出勤名单中为当天添加的学员除外，按常规班时间）；开园的假期按设置的时间，只有当天出勤名单中的学员算应到。假期家长都不会收到关园提醒。范围内已过的闭园日继续列出并标「已过」，可在顶部选择以前的年份查看。已过的日期只能查看，不能修改，也不能新增从今天以前开始的闭园日，以免改变过去的出勤报表。已过的常见假日只在当时设为闭园日时显示。',
      ],
      [
        'School name: in School settings, choose Edit name on the School name card, enter up to 60 characters and choose Save name; Cancel keeps the old name. The name shows at the top of the administrator and teacher pages.',
        '园所名称：在「园所设置」的「园所名称」卡片点「编辑名称」，输入最多 60 个字符后点「保存名称」；点「取消」保留原名称。名称显示在管理端和教师端页面顶部。',
      ],
      [
        'Edit or delete the address at the top of the School address card. Choose the state first, then the city from its list; if the city is not listed, choose Other and type it. Opening Google Maps sends the address or confirmed coordinates to Google. The map link helps parents find the entrance.',
        '在「园所地址」卡片上方可更改或删除地址。先选择州，再从该州的城市列表中选择城市；列表中没有时选「其他（手动填写）」并输入城市名。点击 Google Maps 链接会向 Google 发送地址或已核对的坐标，帮助家长找到入口。',
      ],
      [
        'The TV display is read-only. It shows the total number of students and how many are checked in, picked up or awaiting check-in. It never marks anyone absent; absences are counted only in Reports.',
        '显示屏为只读，显示全部学员人数，以及在园、已签退、待签到人数。显示屏不显示缺席，缺席只在出勤报表中统计。',
      ],
      [
        'On the display, use the clock controls for 12 or 24 hours and to show or hide seconds. Set the text size and light or dark theme for the room; the text size changes the board below the header, not the header, clock, counts or buttons. After refreshing, tap once to restore sound. If the display loses connection, verify attendance on a connected staff device.',
        '显示屏顶部可以切换 12 或 24 小时制、显示或隐藏秒数，按观看距离调字号（只改页头下方的名单等内容，标题、时钟、人数统计和按键不变），按室内光线切换浅色或深色。刷新后点一次屏幕恢复声音。显示屏断线时，请在已联网的工作人员设备核对出勤。',
      ],
      [
        "The display's top controls are icons: a music note for sound, a speaker for voice, AA for text size, the flower for wording, sliders for Screen settings and a globe for language. Each shows a short note when tapped, and its full name for screen readers. Screen settings opens Screen fit: Auto fit, Fill width (the smallest margins) or Safe margins (wider edges, for a TV that crops the picture). Full screen hides the browser bars and Exit full screen brings them back; if the browser does not allow it, use the browser menu. The panel also shows the browser viewport and pixel ratio for setting up the screen. The fit is remembered on that display. Close settings hides the panel.",
        '显示屏顶部的按键都是图标：音符是提示音，喇叭是语音，AA 是字号，花朵是用语，滑杆是「屏幕设置」，地球是切换语言。点一下会短暂显示提示，例如「提示音已开启」「字号：大」；划线表示已关闭。点「屏幕设置」打开「画面适配」：「自动适配」、「铺满宽度」（边距最小）或「防裁边」（边距加宽，适合会裁掉画面边缘的电视）。点「全屏显示」隐藏浏览器栏，「退出全屏」恢复；浏览器不允许时，请在浏览器菜单中选择全屏。面板还显示「浏览器可用画面」和「像素比」，便于调试屏幕。画面适配按显示屏保存，点「收起设置」关闭面板。',
      ],
      [
        'Below the checked-in students, the display lists Unscheduled drop-offs (children a parent is bringing who are not on today’s list), then students awaiting check-in (never shown as absent: absence is counted only in Reports, for students expected that day who were not on leave and never checked in), and students on leave. Attendance pending means a student’s record has not loaded yet. If the connection drops, a notice shows the last sync time and arrival sounds pause; the display updates by itself when the connection returns. If some updates could not load, tap Reconnect.',
        '显示屏在已签到学员下方依次列出「名单外送园」（家长要送来、但不在今日名单上的孩子）、待签到学员（显示屏不显示缺席；缺席只在报表中统计，指当天应到、未请假且没有签到的学员）和请假学员。「出勤待同步」表示该学员的记录尚未读到。连接中断时，顶部提示最后同步时间并暂停到园提示音，连接恢复后自动更新；提示部分信息无法读取时，点「重新连接」。',
      ],
      [
        'Tap Back to school pages to return to daily work. Open Activity log to check the time and details of administrator actions.',
        '读完手册或打印入口后，点「返回园所页面」继续处理园务。到「操作记录」可核对管理员的操作时间和内容。',
      ],
    ],
  },
  {
    id: 'calibration',
    title: ['Checking and correcting records', '数据核对与校准'],
    intro: [
      'Reports are only as good as the records. Check them regularly against what really happened (sign-in sheets, the class teacher, the family), and use the administrator tools below to correct them. Every correction keeps the original record and is recorded in the activity log.',
      '报表的准确性取决于记录。请定期对照实际情况（纸质签到表、带班老师、家长）核对，发现遗漏或错误时用下列管理员工具更正。所有更正都保留原始记录，并记入「操作记录」。',
    ],
    steps: [
      [
        'Every day before saving: the Save today’s attendance card lists expected students with no check-in. Ask the teachers whether each one really stayed home; check in anyone who came, or record leave for a known absence.',
        '每天保存前：「保存今日出勤」卡片会列出应到但未签到的学员。逐一向老师确认是否真的没来；来了的先补签到，事先知道请假的先登记请假。',
      ],
      [
        'Every week: in Reports, open each day of the past week and compare the attended and absent names with the teachers’ notes.',
        '每周：在「出勤报表」逐日点开上一周，对照老师记录核对到园和缺席名单。',
      ],
      [
        'Every month before exporting the PDF: select each student with absences and check their absent and leave dates with the family if in doubt; check the Waiting and View overdue requests lists so that no leave request is left unanswered.',
        '每月导出 PDF 前：逐个查看有缺席的学员，有疑问的缺席和请假日期与家长核对；查看「待审批」和「查看到期申请」，确保没有遗留未处理的请假申请。',
      ],
    ],
    points: [
      [
        'Missed a check-in today? If saved, the administrator first reopens attendance in Reports. Verify the handoff and save again after correcting the record. For an earlier day, choose its date in Reports and use Make up attendance (within one year).',
        '今天漏签到：如已归档，先由管理员在「出勤报表」撤销归档，核实实际接送情况后更正并重新保存。往日漏签到，在「出勤报表」选择对应日期使用「补记出勤」（一年内）。',
      ],
      [
        'A child was absent with leave that was never recorded. Record the leave under Student roster → Leave with the real dates (from 60 days back). Those days then count as leave instead of absence.',
        '孩子请假了但没有登记：在「学生名册」→「请假」按实际日期补登记（最早 60 天前）。这些日子随即由缺席改为请假。',
      ],
      [
        'Leave was recorded with the wrong dates. Leave requests → Leave records → Edit dates, or Early return there to end it sooner. Leave recorded by mistake: Delete; the days the child did not come become absences again.',
        '请假日期登记错了：在「请假消息」→「请假记录」点「修改日期」，或在同一条记录里点「提前返园」提前结束。误登记的请假点「删除」，孩子没来的日子重新算作缺席。',
      ],
      [
        'A parent’s request is still waiting after the leave days passed. Find it in View overdue requests: Approve records the leave afterwards; Decline leaves those days as absences. A declined request can be deleted.',
        '家长申请过了日期仍未审批：在「查看到期申请」中处理。「同意」会补登记请假，「不同意」则按缺席统计。未同意的申请可以删除。',
      ],
      [
        'A clock-out is missing. Today: clock the child out before saving (the save stays disabled until everyone is clocked out). On a day saved by the 20:50 automatic save: Reports → Archived clock-out corrections (in the cloud app and archive test setups).',
        '漏了签退：当天保存前补签退（有人未签退时无法保存）。20:50 自动保存的日子，在「出勤报表」用「归档签退补记」（云端版本和归档测试环境中显示）。',
      ],
      [
        'Saved too early or saved a mistake today: Reset (same day only), correct, then save again.',
        '今天保存早了或保存后发现错误：当天点「重置」，更正后再保存。',
      ],
      [
        'A day was never saved. It does not appear in the report and nobody counts as absent that day. Only Make up attendance can add that day’s children afterwards, one by one; save the day before midnight to avoid this.',
        '某天忘记保存：该日不进入报表，也不计任何人缺席。事后只能用「补记出勤」逐个补记当天到园的孩子。请务必在午夜前保存当天出勤。',
      ],
      [
        'A student is expected on the wrong days. Check their program (Student roster → Change program), the weekend / holiday attendance list for that date, the closure days and any deactivation. Changes apply from now on; past closure days cannot be changed.',
        '学员应到日不对：检查班型（「学生名册」→「更改班型」）、当天的周末班 / 假期班出勤名单、假期（闭园日）以及停用记录。这些设置从现在起生效，已过的闭园日不能修改。',
      ],
      [
        'Names, relationships and contacts: edit a student’s name under Student roster; a parent’s phone, contact email and relationship under Pending parents or Linked parents; teachers change their own names. A teacher note is edited under Teachers → Manage.',
        '姓名、关系和联系方式：学员姓名在「学生名册」修改；家长电话、联系邮箱和关系在「待关联家长」或「已关联家长」修改；教师姓名由教师本人修改，教师备注在「教师名单」→「管理」中修改。',
      ],
      [
        'Records were cleared too early or by mistake: if the term archive file was downloaded before deleting, open it under Reports → Export and clear term data → Earlier terms and choose Restore the records. Without the file they cannot be recovered.',
        '历史数据清除早了或误清除：如清除前已下载周期存档文件，在「出勤报表」→「导出与清除周期数据」→「以前周期」打开该文件，点「恢复数据」。没有存档文件则无法恢复。',
      ],
      [
        'Use the Activity log to see who changed what and when, including make-ups, leave date changes, deletions, clearings and restores.',
        '用「操作记录」查看谁在何时做了什么更改，包括补记出勤、修改请假日期、删除、清除和恢复数据。',
      ],
    ],
    warning: [
      'Not yet correctable in the app: a wrong check-in or clock-out time on a saved day; a child checked in by mistake on a saved day; the leaving time of a make-up (it cannot be changed or added later); a day that was never saved (except by make-ups); past closure days; records cleared without downloading the term archive file. Note these on paper and tell the project owner if they happen often.',
      '目前应用内无法更正：已保存日子中签到或签退时间填错；已保存日子中误签到（孩子其实没来）；补记出勤的离园时间（补记后不能修改或补填）；从未保存的日子（只能逐个补记）；已过的闭园日；清除时未下载周期存档文件的记录。遇到这些情况请先书面记录，经常发生时请告知项目负责人。',
    ],
  },
  {
    id: 'faq',
    title: ['Common questions', '常见问题'],
    points: [
      [
        'Message notifications: tap the bell at the top of the page, read the note below it, turn on the Notifications switch and allow notifications when the browser asks. A new message then shows a notification such as “1 new pickup message”, without the child’s name or the text; tap it to open the app. It works only while the app is open or in the background, not after it is closed. On iPhone, add the app to the Home Screen first. The choice is kept for your account on this device. Unread messages also count in the browser tab title and on the app icon.',
        '留言通知：点页面顶部的铃铛图标，下方会显示用途说明，打开「留言通知」开关，浏览器询问时点「允许」。之后有新留言会弹出通知，例如「有 1 条新的接领留言」，不显示孩子姓名和留言内容，点通知即可打开应用。只在应用打开或在后台时有效，应用完全关闭后不会通知。iPhone 请先把应用添加到主屏幕。开关按账号保存在本设备。未读留言也会计入浏览器标签标题和应用图标上的数字。',
      ],
      [
        'On iPhone, a notification banner while the app is open can stop the Chinese keyboard working, so there notifications show only while the app is in the background; while it is open, new messages show on the page. If the keyboard still types only English, close the app from the app switcher (swipe it away) and open it again; refreshing is not enough. This is an iOS problem.',
        'iPhone：应用打开时弹出通知可能让中文键盘失灵，所以 iPhone 上应用打开时不弹通知，新消息直接显示在页面上，切到后台时才弹通知。若键盘仍只能打英文，请从多任务界面把本应用划掉再重新打开，只刷新页面不够。这是 iOS 系统的问题。',
      ],
      [
        'iOS users, please note: with the bell on, swipe each notification away once you have read it. Otherwise the Chinese keyboard may stop working, among other problems.',
        'iOS 用户注意：开启小铃铛后，收到通知看完请把通知划掉，否则可能导致中文键盘失灵等问题。',
      ],
      [
        'Android and computers: turning the bell on sends a test notification at once, and the panel has Send a test notification. If none appears, allow notifications for this app (or Chrome) in the phone’s Settings and check Do Not Disturb. The LAN test version (http) cannot show notifications.',
        'Android 和电脑：打开铃铛时会立即发一条测试通知，面板里也有「发送测试通知」。若没有弹出，请在手机「设置」里允许本应用（或 Chrome）的通知，并检查勿扰模式。局域网测试版（http）无法弹出通知。',
      ],
      [
        'A dark New version bar appears at the bottom of the page: finish and save what you are doing, then tap Refresh. Tap × to hide it for now. The page does not refresh by itself while a form or dialog is open.',
        '页面底部出现深色的「有新版本」提示：请先完成并保存当前操作，再点「刷新」。点「×」可暂时隐藏。正在填写表单或打开对话框时，页面不会自动刷新。',
      ],
      [
        'Does a student on leave need Restore? No. Leave keeps enrollment active. Choose Early return, confirm the return date, then check in on arrival. Use Restore only after deactivation.',
        '请假学员提前返园要点「恢复」吗？请假期间仍在读，点「提前返园」确认返园日期，实际到园后再单独签到。只有停用的学员才需要管理员先「恢复」。',
      ],
      [
        'Can a parent pick up a child who is on leave today? The parent page pauses pickup that day: no estimated arrival time and no I’m here, with a note to ask an administrator to cancel the leave or record an early return. Once staff do, pickup comes back on the parent page at once. This is only a reminder on the page: staff still check every pickup person in person.',
        '孩子今天请假，家长还能接吗？家长端当天会暂停接送登记：不能设置预计到园时间，也没有「我到了」，并提示请管理员取消请假或登记提前返园。管理员操作后，家长端立即恢复。这只是页面提醒，交接孩子仍须当面核验接领人。',
      ],
      [
        'What if a student travels for two months? Use Leave with the first and last day if the school keeps the place. Deactivate only if enrollment pauses.',
        '回国两个月怎么登记？园所保留在读安排就选「请假」，填开始和结束日期。只有暂停在读时才选「停用」。',
      ],
      [
        'The save button is off: some students are still checked in. Clock them out after the handoff.',
        '保存按钮无法使用：还有学员未签退，请在交接后为他们签退。',
      ],
      [
        'I saved too early: select Reset the same day, correct the attendance and save again.',
        '保存早了：当天点击「重置」，修改出勤后再次保存。',
      ],
      [
        'Yesterday is wrong: it can no longer be reset. Use archived clock-out corrections for a missing clock-out, and Make up attendance for a child counted absent who was never checked in.',
        '昨天的出勤有误：已无法重置。遗漏签退可使用「归档签退补记」；忘记签到被算作缺席的，使用「补记出勤」。',
      ],
      [
        'A message says the action did not complete: nothing was saved. Check the connection, refresh and try again.',
        '提示操作未完成：说明没有保存成功。请检查网络，刷新后重试。',
      ],
    ],
  },
];

const teacherSections: readonly Section[] = [
  {
    ...controls,
    intro: [
      'Check drop-off messages before clocking children in. Read pickup messages and verify the caregiver in person before handoff. Write about the child’s day under Teacher notes.',
      '早上先在「送接」看出勤留言，再到「出勤」签到。放学前看接领留言，交接时当面核验接领人。要告诉家长孩子今天的表现，请用「老师留言」。',
    ],
  },
  {
    id: 'sign-in',
    title: ['Sign in and password', '登录与密码'],
    points: [
      [
        'Open the teacher page and sign in with the username and password the school gave you. Do not share your account.',
        '打开教师端，用园方分配的登录名和密码登录。请勿与他人共用账号。',
      ],
      [
        'No account yet: choose Apply for teacher access, then ask an administrator to verify you and approve it. Teachers may share the same name; the school tells you apart by your username.',
        '还没有账号：点「申请教师账号」，再请管理员核验身份并批准。教师姓名可以与他人相同，园方按登录名区分。',
      ],
      [
        'Edit profile: on your account card, select Edit profile. Change your name and select Save name; records show this name. To change the password, enter the current password and the new one twice, then select Save password. The panel closes after saving.',
        '更改资料：在账号卡片中点「更改资料」。修改姓名后点「保存姓名」，记录中显示此姓名；更改密码须输入当前密码和两次新密码，再点「保存密码」。保存后自动收起。',
      ],
    ],
  },
  {
    id: 'forgot',
    title: ['Forgot your username or password', '忘记登录名或密码'],
    steps: [
      [
        'Under Forgot username or password?, enter your name and an optional message. Show the request number to your school administrator in person.',
        '在「忘记登录名或密码？」中填写姓名和留言（选填），提交后当面向管理员出示请求编号。',
      ],
      [
        'Contact your school administrator. The administrator verifies you in person.',
        '联系本园管理员，由管理员当面核验本人。',
      ],
      [
        'The administrator reissues your account and gives you a new username (for example wang2) and a one-time password. Your name stays the same.',
        '管理员为您重新开通账号，给您新的登录名（如 wang2）和一次性密码，教师姓名不变。',
      ],
      [
        'Sign in with the new username, then open Edit profile at once and set your own password.',
        '用新登录名登录，然后立即点「更改资料」改成自己的密码。',
      ],
      [
        'The old username is disabled and no longer works. Your attendance history is kept.',
        '旧登录名已停用，不能再登录；以前的出勤记录保留。',
      ],
    ],
  },
  {
    id: 'attendance',
    title: ['Attendance', '出勤'],
    points: [
      [
        'Use Drop-off and pickup for family messages, Attendance for check-in, Leave for today’s absences, Announcements for school news and Teacher notes for messages to linked parents.',
        '家长的接送信息在「送接」，签到在「出勤」，当天的请假名单在「请假」。园方发布的通知在「公告」，写给孩子家长的内容在「老师留言」。',
      ],
      [
        'In Attendance, select All, then Clock in remaining students. Check that every child listed is here before confirming. Each check-in asks you to confirm the child’s name.',
        '在「出勤」页点「全部」，再点「签到剩余学员」，逐一核对名单上的孩子都已到园后再确认。单个签到也须确认学员姓名。',
      ],
      [
        'Teachers can check in only during school hours. Ask an administrator if you need to outside them.',
        '教师只能在开关园时间内签到，其他时间如需签到请联系管理员。',
      ],
      [
        'Students on leave today are listed only under Leave. Tap a name to see the dates and reason. Administrators approve and change leave.',
        '今日请假的学员只列在「请假」页，点姓名可查看日期和原因。请假审批和更改由管理员处理。',
      ],
      [
        'Open Drop-off and pickup to see the combined unread count. The upper Drop-off panel lists each unread attendance message in a yellow box with the name, relationship and time. Tap Read to close one, or Mark all read. Tap Delete, then Confirm delete, to remove it for everyone. Tap Reply to answer once, in up to 20 characters; the message is then marked read. Attendance messages also show on the student’s card until check-in.',
        '出勤留言：「送接」按钮下显示待读数（与接领留言合计），例如「2 条留言待读」。打开「送接」，上方「送园」列出「待读出勤留言」，每条显示姓名、关系和时间，留言内容放在黄色框里。点「已读」即收起该条，也可点「全部已读」；点「删除」再点「确认删除」，会为所有人删除这条留言。点「回复」可回复一次，最多 20 字，发送后该条标为已读。',
      ],
      [
        'What you close is kept for your account on this device only; other staff still see the message until they read it. The parent sees Read by the school, no reply yet. A message the parent changes shows as unread again. Check-in clears attendance messages; clock-out clears pickup messages. Replies are cleared with them.',
        '收起状态只保存在本机、按您的账号记录，其他老师仍会看到，直到他们自己点「已读」。家长那边会显示「园方已读，暂未回复」。家长修改留言后会重新显示为待读。签到后出勤留言自动消失，签退后接领留言自动消失，回复也一并删除。',
      ],
      [
        'Message notifications: tap the bell icon at the top of the page, read the note below it, turn on the Notifications switch and allow notifications when the browser asks. A new message then shows a notification such as “1 new pickup message”, without the child’s name or the text; tap it to open the app. It works only while the app is open or in the background, not after it is closed. On iPhone, add the app to the Home Screen first. The choice is kept for your account on this device.',
        '留言通知：点页面顶部的铃铛图标，下方会显示用途说明，打开「留言通知」开关，浏览器询问时点「允许」。之后有新留言会弹出通知，例如「有 1 条新的接领留言」，不显示孩子姓名和留言内容，点通知即可打开应用。只在应用打开或在后台时有效，应用完全关闭后不会通知。iPhone 请先把应用添加到主屏幕。开关按账号保存在本设备。',
      ],
      [
        'On iPhone, a notification banner while the app is open can stop the Chinese keyboard working, so there notifications show only while the app is in the background; while it is open, new messages show on the page. If the keyboard still types only English, close the app from the app switcher (swipe it away) and open it again; refreshing is not enough. This is an iOS problem.',
        'iPhone：应用打开时弹出通知可能让中文键盘失灵，所以 iPhone 上应用打开时不弹通知，新消息直接显示在页面上，切到后台时才弹通知。若键盘仍只能打英文，请从多任务界面把本应用划掉再重新打开，只刷新页面不够。这是 iOS 系统的问题。',
      ],
      [
        'iOS users, please note: with the bell on, swipe each notification away once you have read it. Otherwise the Chinese keyboard may stop working, among other problems.',
        'iOS 用户注意：开启小铃铛后，收到通知看完请把通知划掉，否则可能导致中文键盘失灵等问题。',
      ],
      [
        'Android and computers: turning the bell on sends a test notification at once, and the panel has Send a test notification. If none appears, allow notifications for this app (or Chrome) in the phone’s Settings and check Do Not Disturb. The LAN test version (http) cannot show notifications.',
        'Android 和电脑：打开铃铛时会立即发一条测试通知，面板里也有「发送测试通知」。若没有弹出，请在手机「设置」里允许本应用（或 Chrome）的通知，并检查勿扰模式。局域网测试版（http）无法弹出通知。',
      ],
      [
        'Ready for pickup: on a checked-in child, tap Mark ready. Linked parents see “(name) is ready for pickup (time)” in the app, and parents who turned on the bell get a notification. Tap Undo ready to take it back; clock-out clears it.',
        '已就绪：已签到的学员旁点「标记已就绪」，关联家长打开应用就能看到「（姓名）已准备好，可以来接了（时间）」，打开了铃铛通知的家长还会收到通知。点「取消就绪」可撤回，签退后自动清除。',
      ],
    ],
  },
  {
    id: 'pickup',
    title: ['Drop-off, pickup and clock-out', '送接：送园、接领与签退'],
    points: [
      [
        'In Drop-off and pickup, tap either heading to open or close it. Drop-off lists unread messages and expected arrivals in time order. Check children in under Attendance when they arrive. Pickup shows countdowns, arrival notices and the sender’s relationship to the child.',
        '在「送接」点标题可展开或收起。上方「送园」按时间列出预计到园的孩子，待读留言在名单上方。孩子实际到园后，请到「出勤」签到。下方「接园」显示倒计时、到园通知和提交人与孩子的关系。',
      ],
      [
        'When today is archived, arrival, pickup, ready status, messages and replies are read-only. Ask the administrator to reopen attendance for corrections. Always verify the adult in person.',
        '今日归档后，送园、接园、接领就绪、送接留言和回复均为只读。如需修改，请联系管理员撤销归档。交接时仍须当面核验接领人。',
      ],
      [
        'Pickup messages from parents, such as who is coming, appear above the queue as Unread pickup messages, and the Drop-off and pickup button counts both kinds of unread message. Tap Read to close one, and the parent sees Read by the school, no reply yet; Reply to answer once in up to 20 characters; or Delete, then Confirm delete, to remove it for everyone.',
        '家长的接领留言（例如由谁来接）在「接园」段的队列上方显示为「待读接领留言」，「送接」按钮下显示待读数。点「已读」即收起，家长会看到「园方已读，暂未回复」；点「回复」可回复一次，最多 20 字；点「删除」再点「确认删除」，会为所有人删除这条留言。',
      ],
      [
        'Verify the pickup person in person. After handing over the child, select Confirm pickup and clock out.',
        '当面核验接领人身份，交接孩子后再点「确认接领并签退」。',
      ],
      [
        'If a parent forgot to tap I’m here, you can still clock the child out after verifying the pickup person.',
        '家长忘记点「我到了」时，核验接领人后仍可为孩子签退。',
      ],
    ],
    warning: [
      'An arrival notice or countdown never authorizes releasing a child. Always verify the pickup person in person.',
      '到园通知或倒计时不能作为放行依据，交接前必须当面核验接领人身份。',
    ],
  },
  {
    id: 'board',
    title: ['Read today’s and earlier announcements', '阅读今天和往日的公告'],
    points: [
      [
        'Open Announcements and tap a preview to read the full post and mark it read. The first list shows today only. Teachers can read posts. Ask the administrator to publish or correct one.',
        '打开「公告」，点开预览即可阅读全文并标为已读。默认只列今天发布的公告。老师有阅读权限，需要发布或更正时请联系管理员。',
      ],
      [
        'If today is empty but you see unread items, tap Past announcements or pick a date under Announcement date. You can view today and the previous six days. Tap Back to today to return.',
        '今天没有公告但还有未读数时，点「往日公告」，或在「公告日期」选一天。可以查看今天及前 6 天的公告。点「回到今天」返回。',
      ],
    ],
  },
  {
    id: 'notes',
    title: ['Write, review and correct teacher notes', '写、查和更正老师留言'],
    points: [
      [
        'On Attendance, find a child who checked in today and tap Note under the name. A child already picked up still qualifies. You can also open Teacher notes → Add a note, search by name and choose the child. Cancel beside the search box closes the list.',
        '打开「出勤」，在今天签到过的孩子姓名下点「写留言」。已签退的孩子当天也能写。也可以进「老师留言」点「添加留言」，搜索姓名并选择孩子。选错时可点搜索框旁的「取消」。',
      ],
      [
        'Check the name above the text box, write up to 200 characters and tap Save. Wait for the saved message. Linked parents see your name. The count includes all staff. Limit reached means the child already has two notes today.',
        '核对输入框上方的姓名，填写最多 200 字，点「保存」并等待成功提示。关联家长能看到您的署名。按钮上的条数包含其他老师和管理员写的留言。「留言已满」表示孩子今天已有两条。',
      ],
      [
        'Tap View notes to open today’s list. Choose a date or Past notes, then tap View students to open the search box. Enter part of a name and choose the student. Reset filters clears the name and returns to today. Hide notes closes the list.',
        '点「查看留言」展开今天的列表。选日期或点「往日留言」，再点「查看学生」展开搜索框。输入部分姓名，点选学生。点「重置筛选」清除姓名并回到今天，点「收起留言」关闭列表。',
      ],
      [
        'Open your own note today to change and save it, or tap Delete and Confirm delete. For another author’s note or a correction on an earlier day, contact the administrator. All notes are kept for 7 days including the day written.',
        '点开自己今天写的留言，可「修改」后保存，或点「删除」再点「确认删除」。往日留言或其他人写的留言需要更正时，请联系管理员。所有留言保留 7 天，含写下当天。',
      ],
    ],
  },
  {
    id: 'rules',
    title: ['What teachers cannot change', '教师不能修改的内容'],
    points: [
      [
        'Teachers cannot see or change parents’ contact details or accounts. Pass such requests to an administrator.',
        '教师看不到也不能修改家长的联系方式和账号，相关请求请转交管理员。',
      ],
      [
        'Report attendance mistakes from earlier days to an administrator: a child who came but was not checked in, a missing clock-out, or leave that was not recorded. Administrators can make up attendance, record past leave and correct leave dates; each change is recorded.',
        '以前日期的出勤有误时，请告诉管理员处理：孩子来了但没签到、漏了签退、请假没登记等。管理员可以补记出勤、补登记请假、修改请假日期，每次更正都会记录在案。',
      ],
      [
        'A family sent a message but you cannot find it? Check both halves of Drop-off and pickup. A message marked Administrators only goes to the administrator. Check-in clears the drop-off message and clock-out clears the pickup message. Teacher notes are a separate list.',
        '家长说发了消息却找不到时，先展开「送接」上下两段。「仅管理员可见」的留言请管理员查看。签到后出勤留言清除，签退后接领留言清除。写给家长的「老师留言」另有列表。',
      ],
    ],
  },
  {
    id: 'display',
    title: ['Classroom display', '教室显示屏'],
    points: [
      [
        'Turn on sound and voice only on a display used by staff. People nearby may hear abbreviated names. After a reload, tap the screen once to bring back sound and voice.',
        '只在工作人员使用的显示屏上开启提示音和语音，附近人员可能听到姓名简写。刷新后点击屏幕一次即可恢复提示音和语音。',
      ],
      [
        'With voice on, the display reads each new or changed pickup estimate, such as "Sam: Father will arrive in 15 minutes. Please get ready.", and reads arrivals after the arrival tune. An estimate or arrival notice is never proof of identity: staff still check the adult in person.',
        '开启语音后，家长发出或更改预计到园时间时，显示屏会读出例如「小满：爸爸还有15分钟到园。请准备。」；家长到园时，先播放提示音再读出。预计时间和到园通知都不能作为交接依据，仍须当面核验接领人身份。',
      ],
      [
        "Before check-in, a child whose parent sent a drop-off time has a pale gold card; when the parent taps I'm here, the card turns a deeper gold with a ring. With sound on, the display plays a short rising morning tune, different from the pickup bell; with voice on, it then says, for example, “Sam, Father is here for drop-off. Please get ready to check in.” A time alone makes no sound. Staff still check the child in by hand.",
        '签到前，家长发了预计到园时间的孩子显示淡金黄卡片；家长点「我到了」后卡片变为更深的金黄色并带外圈。开启提示音时播放一段较短的上行「日出」提示音，与接园钟声不同；开启语音时随后读出例如「小明，爸爸送孩子到了，请准备签到。」。只发时间不会响。孩子到园后仍须老师在「出勤」签到。',
      ],
      [
        'If the edges of the picture are cut off or the text is too small, open Screen settings (the sliders icon) on the display and choose Safe margins or Fill width, or Full screen. The display also lists Unscheduled drop-offs, students awaiting check-in, and students on leave.',
        '画面边缘被裁掉或文字太小时，点显示屏上的「屏幕设置」（滑杆图标），选择「防裁边」或「铺满宽度」，也可点「全屏显示」。显示屏还会列出「名单外送园」、待签到学员和请假学员。',
      ],
    ],
  },
];

const parentSections: readonly Section[] = [
  {
    ...controls,
    intro: [
      'First visit? Start with Register. Once linked, use your child’s card for drop-off and pickup. Open Announcements, Teacher notes or Leave below the cards. How to use at the bottom reopens this guide.',
      '第一次使用请先看「注册账号」。关联后在孩子卡片上登记接送。在首页可查看「园所公告」「老师留言」或申请「请假」。点页面底部的「使用说明」可再次打开本手册。',
    ],
  },
  {
    id: 'register',
    title: ['Register', '注册账号'],
    steps: [
      [
        'Open the parent page from the school’s QR code or link, and choose Register a parent account.',
        '扫描园方提供的二维码或打开链接，进入家长端，点「注册家长账号」。',
      ],
      [
        'Required: your name, login email, password (at least 6 characters), your children’s names and your relationship to the child. Optional: contact email and phone number. Once the school links your children, each name and your relationship appear as a label beside the page title. Tap ! beside the title for a short guide; your login email is under Profile.',
        '必填：姓名、登录邮箱、密码（至少 6 个字符）、孩子姓名，并选择与孩子的关系。选填：联系邮箱、联系电话。园方关联孩子后，页面标题右侧会以醒目标签显示孩子姓名和您与孩子的关系，例如「小明 外婆」。点标题旁的「!」可查看简要说明；登录账号显示在「个人资料」里。',
      ],
      [
        'The login email is used to sign in and to reset a forgotten password. Use an email you can open.',
        '登录邮箱用于登录和找回密码，请填写自己能收到邮件的邮箱。',
      ],
      [
        'Wait for the school to verify you in person and link your children. Show the application number on your page if asked.',
        '等待园方当面核验身份并关联孩子；园方需要时，请出示页面上的申请编号。',
      ],
      [
        'Signed in but no child appears? If Request a child link is shown, choose your relationship and submit the form once. If you see an application number, show it to the administrator. For a missing sibling or an unfamiliar name, contact the school before sending any requests.',
        '登录后找不到孩子时，如果看到「申请关联孩子」，先选与孩子的关系并提交一次。已有申请编号时，把编号出示给管理员核对。少了一个孩子或出现陌生姓名时，请先联系园方核对关联，再办理接送或请假。',
      ],
    ],
  },
  {
    id: 'message-privacy',
    title: [
      'Who can read attendance and pickup messages?',
      '出勤留言和接领留言，谁能看到？',
    ],
    warning: [
      'Only teachers and administrators at this school can read attendance and pickup messages. Tick Administrators only to hide a message from teachers as well. Other parents, including other guardians linked to the same child, cannot read them. The school display never shows or announces messages.',
      '出勤留言和接领留言只有本园的老师和管理员可见。勾选「仅管理员可见」后，老师也看不到，只有管理员能看到。其他家长，包括同一孩子的其他关联家长，都看不到留言。园内显示屏不会显示或播报留言。',
    ],
    points: [
      [
        'Before check-in, use Attendance message. After check-in, use Pickup message. You can send a message without choosing a time. Estimated arrival times are separate and may appear on the school display.',
        '孩子签到前使用「出勤留言」，签到后使用「接领留言」。只发留言也可以，无需选时间。预计到园时间可在园内显示屏显示，请把需要保密的内容写在留言栏。',
      ],
      [
        'Check your wording before sending. Once sent, you can see your own message and change or delete it. Other guardians of your child cannot see it. A pickup message cannot authorize a handoff. Staff must still verify the pickup person in person.',
        '请在发送前核对内容。发送后，您本人可以看到自己的留言，并可修改或删除；孩子的其他关联家长看不到。接领留言不能代替当面核验接领人身份。',
      ],
      [
        'Once teachers or administrators have read your message, Read by the school, no reply yet shows under it. They may reply once, in up to 20 characters. The reply shows as School reply under your message. If you change or delete the message, the reply is removed; check-in and clock-out clear both.',
        '老师或管理员读过后，您的留言下会显示「园方已读，暂未回复」。他们可回复一次，最多 20 字，显示在您的留言下方「园方回复」。修改或删除留言后，原回复会删除；签到或签退时留言和回复一并清除。',
      ],
      [
        'Notifications: tap the bell icon at the top of the page, read the note below it, then turn on Notifications and allow them when the browser asks. You are notified when your child is marked ready for pickup, the school replies to your message or decides a leave request, without names or text. It works only while the app is open or in the background. On iPhone, add the app to the Home Screen first.',
        '留言通知：点页面顶部的铃铛图标，下方会显示用途说明，打开「留言通知」开关，浏览器询问时点「允许」。孩子被标记为已就绪、园方回复您的留言或处理您的请假申请时会弹出通知，不显示姓名和内容。只在应用打开或在后台时有效；iPhone 请先把应用添加到主屏幕。',
      ],
    ],
  },
  {
    id: 'password',
    title: ['Sign in and password', '登录与密码'],
    points: [
      ['Sign in with your login email and password.', '用登录邮箱和密码登录。'],
      [
        'Change password: under Profile, select Change password, enter the current password and the new one twice. The panel closes after saving.',
        '更改密码：在「个人资料」中点「更改密码」，输入当前密码和两次新密码，保存后自动收起。',
      ],
      [
        'Forgot password: on the sign-in page select Forgot password?, enter your login email and submit. A reset link is sent to that email.',
        '忘记密码：在登录页点「忘记密码？」，输入登录邮箱并提交，系统会向该邮箱发送重置密码链接。',
      ],
      [
        'To use a different login email, register a new account and ask the school to move your children to it.',
        '需要更换登录邮箱时，请重新注册新账号，并请园方把孩子关联到新账号。',
      ],
    ],
  },
  {
    id: 'profile',
    title: ['Profile', '个人资料'],
    points: [
      [
        'Under Profile you can change your name, phone number and contact email. Phone and contact email are optional. The panel closes after saving.',
        '在「个人资料」中可修改姓名、联系电话和联系邮箱，电话和邮箱均为选填，保存后自动收起。',
      ],
      [
        'The school may also update your phone, contact email or relationship to a child.',
        '园方也可以为您更新联系电话、联系邮箱或与孩子的关系。',
      ],
    ],
  },
  {
    id: 'pickup',
    title: ['Drop-off and pickup', '送园与接园'],
    steps: [
      [
        'After signing in, your page lists the children the school linked to your account.',
        '登录后，页面列出园方为您关联的孩子。',
      ],
      [
        'On the Drop-off tab before check-in, choose how many minutes until you arrive and tap Send in the box that opens (Custom sets any minute count with − and +, then Confirm), or write an attendance message (up to 20 characters), or both. After sending, the area folds to show what you sent; if you sent no message yet, the message box stays open there, so you can add one without opening anything. A sent message stays folded: tap Update message to change it. Change time edits the time; Delete message removes the message.',
        '孩子签到前选「送园」，点击「我到了」通知老师孩子已到园。也可以选择还有几分钟到园，并在弹出的确认框点「确认发送」（「自定义」可用 − 和 + 调分钟数后点「确认」），或写一条出勤留言（最多 20 字），也可以两者都发。发送后区域收起，显示已发送的时间和「您的留言」；还没留言时留言框仍在下方，可直接补发，无须先点修改；已发的留言收起显示，点「更新留言」才出现输入框。「修改时间」只改时间，「删除留言」删除留言。',
      ],
      [
        'When staff mark your child ready, your page shows “(name) is ready for pickup (time)”. With the bell turned on, you also get a notification while the app is open or in the background.',
        '老师标记孩子已就绪后，页面会显示「（姓名）已准备好，可以来接了（时间）」。打开铃铛通知后，应用打开或在后台时还会弹出通知。',
      ],
      [
        'Under Pickup, you can leave one Pickup message of up to 20 characters, such as “Grandma will pick up”. It shows under Pickup message as Your message, and you can change or delete it. Once the school has read it, Read by the school, no reply yet shows; a reply shows below it as School reply.',
        '切到「接园」，可留一条最多 20 字的「接领留言」，例如「奶奶来接」。发送后在「接领留言」下显示「您的留言」，可修改或删除。园方读过后显示「园方已读，暂未回复」，回复会显示在下方「园方回复」。',
      ],
      [
        'Under How many minutes until you arrive?, choose 5, 10, 15, 20, 30, 45 or 60 minutes, or Custom; use − and + to change it a minute at a time, then tap Confirm to start the countdown. You can change it on the way.',
        '在「您还有几分钟到园？」选择 5、10、15、20、30、45 或 60 分钟，或点「自定义」；可用「−」「+」每次减少或增加 1 分钟，再点「确认」开始倒计时。途中可重新选择并确认。',
      ],
      [
        'Select Pickup and tap I’m here. Both tabs show check-in status. If your child is at school but still waiting for check-in, tell staff so they can verify attendance and record the missing check-in.',
        '接孩子时选「接园」，再点「我到了」。两个页面都能查看送园状态。孩子已在园但尚未签到时，也可照常登记接园，请提醒老师核实后补签到。',
      ],
      [
        'Wait for staff to verify you in person and hand over your child.',
        '等待工作人员当面核验身份并交接孩子。',
      ],
    ],
    warning: [
      'I’m here is only a notice. Staff release a child only after checking the pickup person in person.',
      '「我到了」只是通知，工作人员须当面核验接领人后才会交接孩子。',
    ],
  },
  {
    id: 'leave',
    title: ['Leave requests', '申请请假与查看审批结果'],
    points: [
      [
        'Open Leave → Ask for leave. Choose a child, first day and last day. For a single day, use the same date twice. A reason is optional. Tap Send request and wait for the school to confirm receipt. A pending request still needs approval.',
        '点「请假」→「申请请假」，选择孩子、开始和结束日期。只请一天时，两个日期选同一天。原因选填。点「发送申请」，看到已送达后再等园方审批。',
      ],
      [
        'Collapse beside Send request keeps your draft while the page stays open. If sending fails, reconnect, check My leave requests and retry if it is missing. Requests are never queued offline.',
        '点「发送申请」旁的「收起」可暂存本页草稿。发送失败时，联网后先查看「我的请假申请」，没有这条再重试。离线时申请不会自动排队发送。',
      ],
      [
        'While a request is waiting you can edit its reason or withdraw it. After the school answers, it shows Approved or Not approved with any reply, and can no longer be changed.',
        '审批前可修改原因或撤回申请；园方处理后显示「已同意」或「未同意」及回复，不能再更改。',
      ],
      [
        'Tap the bell at the top and turn on Notifications to be told when the school answers, while the app is open or in the background.',
        '点页面顶部的铃铛并打开「留言通知」，园方处理申请后会弹出通知（应用打开或在后台时有效）。',
      ],
      [
        'On a day your child is on leave, pickup is paused on your page. Ask the school to record an early return if needed.',
        '孩子请假当天，家长端会暂停接送登记；需要提前返园时请联系园方。',
      ],
      [
        'Once attendance is archived, the child card is read-only. Contact the school directly about a handoff. Leave requests for future days are still available.',
        '今日出勤归档后，孩子的接送卡片只能查看。若有接送需求，请直接联系园方。仍可申请未来日期的请假。',
      ],
      [
        'If the school later corrects the dates of approved leave, your request still shows the dates you asked for; the school’s record uses the corrected dates. A request that was not approved may be removed by the school.',
        '园方之后若更正已同意请假的日期，您的申请仍显示当初申请的日期，园方按更正后的日期登记。未同意的申请园方可能会删除。',
      ],
    ],
  },
  {
    id: 'board',
    title: ['Find an announcement or a teacher note', '查找园所公告和老师留言'],
    points: [
      [
        'Tap the arrow on the home page to show or hide the Announcements, Teacher notes and Leave tabs. Tap a tab to open it and tap it again to close it. Tap ⓘ beside a filter or form for help.',
        '在首页用右侧箭头展开或收起整栏。「园所公告」「老师留言」「请假」横排显示，点一项打开，再点一次收起。点筛选器或表单旁的 ⓘ 查看说明。',
      ],
      [
        'Open Announcements for school news or Teacher notes for a child’s day. Under Child, choose All children or just one linked child. Check the author and child in the heading, then tap the preview to read the full text.',
        '园所通知看「园所公告」，孩子当天的表现看「老师留言」。在「孩子」中选择「所有孩子」或一个已关联的孩子。核对标题中的作者和孩子，点开预览阅读全文。',
      ],
      [
        'Both lists start on today. If you see an unread count but no entries, tap Past announcements or Past notes, or select a date. You can see today and the previous six days. Clear the child filter with Reset filters or tap Back to today.',
        '两份列表都默认显示今天。有未读数却看不到内容时，点「往日公告」或「往日留言」，也可选具体日期。可查看最近 7 天，含今天。选过孩子时点「重置筛选」，只改过日期时点「回到今天」。',
      ],
      [
        'Opening an item marks it read in this browser. A new device may show it as unread. Check these tabs directly for updates. Staff can write a note after check-in, so some days have none.',
        '展开一条内容后，本浏览器会记为已读，换设备可能再次显示未读。公告和老师留言要主动打开查看。孩子签到后园方才能写老师留言，有些日子会没有留言。',
      ],
      [
        'To tell the school about today’s handoff, use the child’s drop-off or pickup message. Use Leave for an absence that needs approval.',
        '要告诉园方今天谁来接，请在孩子的接园区发「接领留言」。孩子要请假，请到「请假」提交申请，等园方审批。',
      ],
    ],
  },
  {
    id: 'help',
    title: ['Need help', '需要帮助'],
    points: [
      [
        'Use your own account. If you cannot sign in or a child is missing from your page, contact the school.',
        '请使用自己的账号。无法登录或找不到孩子时，请联系园方。',
      ],
      [
        'If New version appears at the bottom of the page, finish what you are doing and tap Refresh.',
        '页面底部出现「有新版本」时，请先完成当前操作，再点「刷新」。',
      ],
      [
        'Notifications (ready for pickup, replies, leave answers) need the bell turned on in this browser. On iPhone, add the app to the Home Screen first. Nothing arrives after the app is fully closed.',
        '想收到已就绪、园方回复和请假结果的通知，需要在本浏览器打开铃铛。iPhone 请先把应用添加到主屏幕。应用完全关闭后收不到通知。',
      ],
      [
        'On iPhone, a notification banner while the app is open can stop the Chinese keyboard working, so there notifications show only while the app is in the background; while it is open, new messages show on the page. If the keyboard still types only English, close the app from the app switcher (swipe it away) and open it again; refreshing is not enough. This is an iOS problem.',
        'iPhone：应用打开时弹出通知可能让中文键盘失灵，所以 iPhone 上应用打开时不弹通知，新消息直接显示在页面上，切到后台时才弹通知。若键盘仍只能打英文，请从多任务界面把本应用划掉再重新打开，只刷新页面不够。这是 iOS 系统的问题。',
      ],
      [
        'iOS users, please note: with the bell on, swipe each notification away once you have read it. Otherwise the Chinese keyboard may stop working, among other problems.',
        'iOS 用户注意：开启小铃铛后，收到通知看完请把通知划掉，否则可能导致中文键盘失灵等问题。',
      ],
      [
        'Android and computers: turning the bell on sends a test notification at once, and the panel has Send a test notification. If none appears, allow notifications for this app (or Chrome) in the phone’s Settings and check Do Not Disturb. The LAN test version (http) cannot show notifications.',
        'Android 和电脑：打开铃铛时会立即发一条测试通知，面板里也有「发送测试通知」。若没有弹出，请在手机「设置」里允许本应用（或 Chrome）的通知，并检查勿扰模式。局域网测试版（http）无法弹出通知。',
      ],
      [
        'If the page goes blank after sign-in, check the connection and reopen the school’s original sign-in link. On the school Wi-Fi, reconnect to the same network. If it still fails, tell the school your browser and device model and whether the page went blank before or after sign-in. Keep passwords and children’s details out of screenshots.',
        '登录后白屏时，先检查网络，再用园方发的原链接重新打开。园内局域网入口需要连回园方指定的 Wi-Fi。若仍白屏，请告诉园方设备型号、浏览器和白屏发生在登录前还是登录后。截图请遮住账号和孩子资料。',
      ],
    ],
  },
];

const manuals: readonly {
  id: string;
  title: Text;
  sections: readonly Section[];
}[] = [
  {
    id: 'admin',
    title: ['Administrator guide', '管理员使用手册'],
    sections: adminSections,
  },
  {
    id: 'parent',
    title: ['Parent guide', '家长使用手册'],
    sections: parentSections,
  },
  {
    id: 'teacher',
    title: ['Teacher guide', '教师使用手册'],
    sections: teacherSections,
  },
];

function bilingual([en, zh]: Text): ReactNode {
  return (
    <span className="admin-manual-bilingual">
      <span lang="en">{en}</span>
      <span lang="zh-CN">{zh}</span>
    </span>
  );
}

/** One demo, started only when it is opened. */
function DemoFold({ demo }: { demo: OperationDemoData }) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  return (
    <details
      className="operation-demo-fold"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>{t(demo.title[0], demo.title[1])}</summary>
      {open && <OperationDemo demo={demo} />}
    </details>
  );
}

function SectionDemos({ demos }: { demos?: readonly OperationDemoData[] }) {
  const { t } = useLocale();
  if (!demos?.length) return null;
  return (
    <div className="operation-demos">
      <h5>{t('Watch how', '操作演示')}</h5>
      {demos.map((demo) => (
        <DemoFold key={demo.id} demo={demo} />
      ))}
    </div>
  );
}

function ManualModule({ manual }: { manual: (typeof manuals)[number] }) {
  const { t, locale } = useLocale();
  return (
    <section
      className="admin-manual-module"
      id={`manual-${manual.id}`}
      aria-labelledby={`manual-${manual.id}-title`}
    >
      <h3 id={`manual-${manual.id}-title`}>{bilingual(manual.title)}</h3>
      <nav aria-label={locale === 'en' ? manual.title[0] : manual.title[1]}>
        <ol className="admin-manual-contents">
          {manual.sections.map(({ id, title }) => (
            <li key={id}>
              <a href={`#manual-${manual.id}-${id}`}>{bilingual(title)}</a>
            </li>
          ))}
        </ol>
      </nav>
      {manual.sections.map(({ id, title, intro, steps, points, warning }) => (
        <section
          className="admin-manual-section"
          key={id}
          id={`manual-${manual.id}-${id}`}
          aria-labelledby={`manual-${manual.id}-${id}-title`}
        >
          <h4 id={`manual-${manual.id}-${id}-title`}>{bilingual(title)}</h4>
          {intro && <p>{bilingual(intro)}</p>}
          <SectionDemos demos={operationDemos[`${manual.id}-${id}`]} />
          {steps && (
            <ol>
              {steps.map((step) => (
                <li key={step[0]}>{bilingual(step)}</li>
              ))}
            </ol>
          )}
          {points && (
            <ul>
              {points.map((point) => (
                <li key={point[0]}>{bilingual(point)}</li>
              ))}
            </ul>
          )}
          {warning && (
            <p className="admin-manual-warning">
              <strong>{t('Important: ', '注意：')}</strong>
              {bilingual(warning)}
            </p>
          )}
        </section>
      ))}
    </section>
  );
}

/**
 * The teacher's or parent's own guide, with its demos, folded at the end of
 * their page (owner, 2026-12-26).
 */
export function RoleGuide({ role }: { role: 'teacher' | 'parent' }) {
  const { t } = useLocale();
  const manual = manuals.find(({ id }) => id === role)!;
  return (
    <details className="panel admin-manual role-manual">
      <summary>{t('How to use', '使用说明')}</summary>
      <ManualModule manual={manual} />
    </details>
  );
}

export function AdminManual() {
  const { t } = useLocale();

  return (
    <article
      className="panel admin-manual"
      aria-labelledby="admin-manual-title"
    >
      <header className="admin-manual-header">
        <h2 id="admin-manual-title">{t('User guides', '使用手册')}</h2>
        <button
          className="secondary-button admin-manual-print"
          type="button"
          onClick={() => window.print()}
        >
          {t('Print / save as PDF', '打印 / 保存为 PDF')}
        </button>
      </header>
      <p className="pickup-status admin-manual-print-hint">
        {t(
          'Printing includes all three guides. To keep a PDF, select Print and choose Save as PDF as the printer.',
          '打印时包含三份手册。如需 PDF，点击「打印」后在打印机中选择「另存为 PDF」。',
        )}
      </p>
      <nav aria-label={t('Contents', '目录')}>
        <ol className="admin-manual-contents">
          {manuals.map((manual) => (
            <li key={manual.id}>
              <a href={`#manual-${manual.id}`}>{bilingual(manual.title)}</a>
            </li>
          ))}
        </ol>
      </nav>
      {manuals.map((manual) => (
        <ManualModule key={manual.id} manual={manual} />
      ))}
    </article>
  );
}
