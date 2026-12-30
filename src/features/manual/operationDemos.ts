/**
 * Step-by-step operation demos for the user guides (owner, 2026-12-26).
 * Each demo is a few screens drawn like the real pages (message cards,
 * bubbles, the header bell and notifications use the same look, owner
 * 2026-12-28); the player moves a pointer to the
 * button in `tap` and taps it before showing the next screen. The screens
 * are drawings of the real pages with made-up names only (小明, 小红, 安安,
 * 王老师), never data from the app. Keep the button words the same as the
 * real pages when those change.
 */

export type DemoText = readonly [en: string, zh: string];

export type DemoButton = {
  /** Set when a step taps this button. */
  id?: string;
  text: DemoText;
  tone?: 'primary' | 'secondary' | 'danger';
  /** A small line under the label, such as an unread count on a tab. */
  detail?: DemoText;
};

/** A yellow message bubble or a green reply, as on the real pages. */
export type DemoBubble = {
  tone: 'message' | 'reply';
  label: DemoText;
  text: DemoText;
  adminOnly?: boolean;
};

export type DemoNode =
  | { kind: 'bar'; text: DemoText }
  | { kind: 'select'; label: DemoText; value: DemoText; id?: string }
  | { kind: 'tabs'; items: readonly DemoButton[]; active?: number }
  | { kind: 'heading'; text: DemoText }
  | { kind: 'text'; text: DemoText }
  /** The sender's “read by the school” line, as on the real page. */
  | { kind: 'seen' }
  | {
      kind: 'row';
      title: DemoText;
      badge?: DemoText;
      lines?: readonly DemoText[];
      button?: DemoButton;
      status?: 'in' | 'out' | 'wait' | 'leave';
    }
  | {
      kind: 'field';
      label: DemoText;
      value?: DemoText;
      placeholder?: DemoText;
      id?: string;
    }
  | {
      kind: 'checks';
      items: readonly { text: DemoText; checked?: boolean; id?: string }[];
    }
  | { kind: 'buttons'; items: readonly DemoButton[] }
  /** The page header tools, with the bell. */
  | { kind: 'header'; bell: 'on' | 'off'; id?: string }
  /** The panel under the bell: what it does and the switch. */
  | {
      kind: 'notify-panel';
      audience: 'staff' | 'parent';
      on: boolean;
      id?: string;
    }
  /** A system notification on the phone. */
  | { kind: 'notice'; text: DemoText; id?: string }
  /** An inbox heading with its count and an optional button beside it. */
  | {
      kind: 'inbox-head';
      text: DemoText;
      count: number;
      button?: DemoButton;
    }
  | ({ kind: 'bubble' } & DemoBubble)
  /** A message card in the staff inbox. */
  | {
      kind: 'card';
      name: DemoText;
      meta?: DemoText;
      bubbles: readonly DemoBubble[];
      buttons?: readonly DemoButton[];
      /** The reply box, open on this card; `id` is its Send button. */
      reply?: { value?: DemoText; id?: string };
    }
  | { kind: 'note'; text: DemoText; tone?: 'ok' | 'warn' }
  | {
      kind: 'dialog';
      title: DemoText;
      lines?: readonly DemoText[];
      buttons: readonly DemoButton[];
    };

export type DemoStep = {
  caption: DemoText;
  screen: readonly DemoNode[];
  /** The button this step taps; the next step shows the result. */
  tap?: string;
};

export type OperationDemoData = {
  id: string;
  title: DemoText;
  steps: readonly DemoStep[];
};

const x = (en: string, zh: string): DemoText => [en, zh];

const bar = (en: string, zh: string): DemoNode => ({
  kind: 'bar',
  text: x(en, zh),
});
const adminBar = bar('School admin', '园所管理');
const teacherBar = bar('Teacher', '教师端');
const parentBar = bar('Parent', '家长端');

/**
 * The admin views are buttons (three to a row on a phone): the demo shows
 * a few of them with the chosen one selected.
 */
const view = (
  en: string,
  zh: string,
  id?: string,
  detail?: DemoText,
): DemoNode => {
  const shown: [string, string][] = [
    ['School settings', '园所设置'],
    ['Attendance', '出勤'],
    ['Student roster', '学生名册'],
  ];
  let index = shown.findIndex(([, name]) => name === zh);
  if (index < 0) {
    shown[2] = [en, zh];
    index = 2;
  }
  return {
    kind: 'tabs',
    items: shown.map(([e, z], at) => ({
      text: x(e, z),
      ...(at === index && id !== undefined && { id }),
      ...(at === index && detail && { detail }),
    })),
    active: index,
  };
};
const heading = (en: string, zh: string): DemoNode => ({
  kind: 'heading',
  text: x(en, zh),
});
const text = (en: string, zh: string): DemoNode => ({
  kind: 'text',
  text: x(en, zh),
});
const note = (
  en: string,
  zh: string,
  tone: 'ok' | 'warn' = 'ok',
): DemoNode => ({
  kind: 'note',
  text: x(en, zh),
  tone,
});
const button = (
  id: string | undefined,
  en: string,
  zh: string,
  tone: 'primary' | 'secondary' | 'danger' = 'primary',
): DemoButton => ({ id, text: x(en, zh), tone });
const buttons = (...items: DemoButton[]): DemoNode => ({
  kind: 'buttons',
  items,
});
// A system notification on the phone; tapping it opens the app.
const notice = (en: string, zh: string, id?: string): DemoNode => ({
  kind: 'notice',
  text: x(en, zh),
  id,
});
const field = (
  en: string,
  zh: string,
  value?: DemoText,
  id?: string,
): DemoNode => ({ kind: 'field', label: x(en, zh), value, id });
const dialog = (
  title: DemoText,
  lines: DemoText[],
  ...actions: DemoButton[]
): DemoNode => ({ kind: 'dialog', title, lines, buttons: actions });
const tabs = (active: number, ...items: DemoButton[]): DemoNode => ({
  kind: 'tabs',
  items,
  active,
});

const ming = x('Ming', '小明');
const hong = x('Hong', '小红');
const an = x('An', '安安');
const regular = x('Regular', '常规班');
const weekend = x('Weekend', '周末班');

const row = (
  title: DemoText,
  lines: DemoText[],
  status?: 'in' | 'out' | 'wait' | 'leave',
  action?: DemoButton,
  badge: DemoText | undefined = regular,
): DemoNode => ({ kind: 'row', title, badge, lines, button: action, status });

const waiting = x('Awaiting clock-in', '等待签到');
// One line, as the admin attendance list shows it (owner, 2026-12-28).
const checkedIn = (time: string, by = x('Ms. Wang', '王老师')) => [
  x(
    `Clocked in at ${time} · checked in by ${by[0]}`,
    `签到时间 ${time} · 签到人：${by[1]}`,
  ),
];
const clockOutButton = (id?: string) =>
  button(id, 'Confirm pickup and clock out', '确认接领并签退', 'secondary');

const adminAttendance: OperationDemoData[] = [
  {
    id: 'admin-clock-in',
    title: x('Check in a child', '为孩子签到'),
    steps: [
      {
        caption: x(
          'In Attendance, find the child who has just arrived and tap Clock in.',
          '在「出勤」找到刚到园的孩子，点「签到」。',
        ),
        screen: [
          adminBar,
          view('Attendance', '出勤'),
          row(ming, [waiting], 'wait', button('in', 'Clock in', '签到')),
          row(hong, checkedIn('7:55 AM'), 'in', clockOutButton()),
        ],
        tap: 'in',
      },
      {
        caption: x(
          'Check the name in the box and tap Confirm clock-in.',
          '核对弹窗中的姓名，点「确认签到」。',
        ),
        screen: [
          adminBar,
          view('Attendance', '出勤'),
          row(ming, [waiting], 'wait', button(undefined, 'Clock in', '签到')),
          dialog(
            x('Clock in Ming?', '确定为 小明 签到吗？'),
            [],
            button('confirm', 'Confirm clock-in', '确认签到'),
            button(undefined, 'Cancel', '取消', 'secondary'),
          ),
        ],
        tap: 'confirm',
      },
      {
        caption: x(
          'Done: the time and who checked in show under the name; the administrator account reads Administrator.',
          '完成：姓名下方显示签到时间和签到人，管理员账号操作的显示「管理员」。',
        ),
        screen: [
          adminBar,
          view('Attendance', '出勤'),
          row(
            ming,
            checkedIn('8:05 AM', x('Administrator', '管理员')),
            'in',
            clockOutButton(),
          ),
          row(hong, checkedIn('7:55 AM'), 'in', clockOutButton()),
        ],
      },
    ],
  },
  {
    id: 'admin-clock-out',
    title: x('Hand over and clock out', '交接并签退'),
    steps: [
      {
        caption: x(
          'Verify the pickup person in person and hand over the child. Then tap Confirm pickup and clock out.',
          '先当面核验接领人身份并交接孩子，再点「确认接领并签退」。',
        ),
        screen: [
          adminBar,
          view('Attendance', '出勤'),
          row(ming, checkedIn('8:05 AM'), 'in', clockOutButton('out')),
        ],
        tap: 'out',
      },
      {
        caption: x(
          'Confirm again that you checked the person in person, then tap Confirm clock out.',
          '再次确认已当面核验并完成交接，点「确认签退」。',
        ),
        screen: [
          adminBar,
          view('Attendance', '出勤'),
          row(ming, checkedIn('8:05 AM'), 'in', clockOutButton()),
          dialog(
            x('Has Ming been picked up?', '小明 已经被接走了吗？'),
            [
              x(
                'Confirm that you verified the pickup person’s identity in person and handed over the child.',
                '请确认您已当面核验接领人的身份，并已完成孩子的交接。',
              ),
            ],
            button('confirm', 'Confirm clock out', '确认签退'),
            button(undefined, 'Cancel', '取消', 'secondary'),
          ),
        ],
        tap: 'confirm',
      },
      {
        caption: x(
          'The child shows the clock-out time and who clocked out.',
          '孩子显示签退时间和签退人。',
        ),
        screen: [
          adminBar,
          view('Attendance', '出勤'),
          row(
            ming,
            [
              ...checkedIn('8:05 AM'),
              x(
                'Clocked out at 4:30 PM · by Ms. Wang',
                '签退时间 4:30 PM · 签退人：王老师',
              ),
            ],
            'out',
            button(undefined, 'Clock in again', '再次签到'),
          ),
        ],
      },
    ],
    // The arrival notice never authorizes a handoff; the captions say so.
  },
  {
    id: 'admin-clock-out-all',
    title: x('Clock out all remaining students', '签退剩余所有学员'),
    steps: [
      {
        caption: x(
          'When every remaining family has picked up, tap Clock out all remaining students.',
          '剩余家长都已接走孩子时，点「签退剩余所有学员」。',
        ),
        screen: [
          adminBar,
          view('Attendance', '出勤'),
          buttons(
            button(
              'all',
              'Clock out all remaining students (2)',
              '签退剩余所有学员（2）',
              'secondary',
            ),
          ),
          row(ming, checkedIn('8:05 AM'), 'in', clockOutButton()),
          row(hong, checkedIn('7:55 AM'), 'in', clockOutButton()),
        ],
        tap: 'all',
      },
      {
        caption: x(
          'Check every name in the box against the children handed over, then tap Clock out all.',
          '逐一核对弹窗中的姓名都已当面交接，点「全部签退」。',
        ),
        screen: [
          adminBar,
          view('Attendance', '出勤'),
          row(ming, checkedIn('8:05 AM'), 'in'),
          dialog(
            x('Clock out the 2 remaining students?', '签退剩余的 2 名学员？'),
            [x('Ming, Hong', '小明、小红')],
            button('confirm', 'Clock out all', '全部签退'),
            button(undefined, 'Cancel', '取消', 'secondary'),
          ),
        ],
        tap: 'confirm',
      },
      {
        caption: x(
          'Everyone is clocked out; you can now save today in Reports.',
          '全部已签退，可以到「出勤报表」保存今日出勤。',
        ),
        screen: [
          adminBar,
          view('Attendance', '出勤'),
          row(ming, [x('Clocked out at 5:10 PM', '签退时间 5:10 PM')], 'out'),
          row(hong, [x('Clocked out at 5:10 PM', '签退时间 5:10 PM')], 'out'),
        ],
      },
    ],
  },
  {
    id: 'admin-weekend-list',
    title: x('Weekend / holiday attendance list', '周末班 / 假期班出勤名单'),
    steps: [
      {
        caption: x(
          'Below the attendance list, open Weekend / holiday attendance list and choose a date in its calendar.',
          '在出勤列表下方打开「周末班 / 假期班出勤名单」，在日历中选日期。',
        ),
        screen: [
          adminBar,
          heading(
            'Weekend / holiday attendance list',
            '周末班 / 假期班出勤名单',
          ),
          text('Choose an attendance date', '选择出勤日期'),
          buttons(
            button(undefined, 'Sat 2', '2日 周六', 'secondary'),
            button('day', 'Sat 9', '9日 周六', 'secondary'),
            button(undefined, 'Sun 10', '10日 周日', 'secondary'),
          ),
        ],
        tap: 'day',
      },
      {
        caption: x('Tap Add students for that day.', '点「添加出勤学员」。'),
        screen: [
          adminBar,
          heading(
            'Weekend / holiday attendance list',
            '周末班 / 假期班出勤名单',
          ),
          text('No students set for that day yet.', '当天尚未设置出勤学员。'),
          buttons(button('add', 'Add students', '添加出勤学员')),
        ],
        tap: 'add',
      },
      {
        caption: x(
          'Tick the students expected that day, then tap Save list.',
          '勾选当天应出勤的学员，点「保存名单」。',
        ),
        screen: [
          adminBar,
          heading('Expected students', '应出勤学员'),
          {
            kind: 'checks',
            items: [
              { text: x('An · Weekend', '安安 · 周末班'), checked: true },
              { text: x('Ming · Regular', '小明 · 常规班'), checked: true },
              { text: x('Hong · Regular', '小红 · 常规班') },
            ],
          },
          buttons(
            button('save', 'Save list', '保存名单'),
            button(undefined, 'Cancel', '取消', 'secondary'),
          ),
        ],
        tap: 'save',
      },
      {
        caption: x(
          'Saved: on that day only these students are expected.',
          '已保存：当天按名单出勤。',
        ),
        screen: [
          adminBar,
          note('Attendance list saved.', '出勤名单已保存。'),
          row(an, [x('On the list', '应出勤')], 'wait', undefined, weekend),
          row(ming, [x('On the list', '应出勤')], 'wait'),
          buttons(button(undefined, 'Edit list', '更改名单', 'secondary')),
        ],
      },
    ],
  },
];

const adminLeave: OperationDemoData[] = [
  {
    id: 'admin-approve-leave',
    title: x('Answer a leave request', '审批请假申请'),
    steps: [
      {
        caption: x(
          'Choose Leave requests; the tab shows how many are waiting. Tap the request to open it.',
          '选「请假消息」（标签显示待审批条数），点开一条申请。',
        ),
        screen: [
          adminBar,
          view('Leave requests (1)', '请假消息（1）'),
          heading('Waiting', '待审批'),
          row(
            hong,
            [x('Leave 2 days', '请假 2 天')],
            'leave',
            button('open', 'Open', '展开', 'secondary'),
          ),
        ],
        tap: 'open',
      },
      {
        caption: x(
          'Check the dates and reason with the family, add a reply if you like, then tap Approve.',
          '与家长核对日期和原因，可填写回复，再点「同意」。',
        ),
        screen: [
          adminBar,
          view('Leave requests (1)', '请假消息（1）'),
          row(
            hong,
            [
              x('May 6 to May 7 · Family trip', '5月6日 至 5月7日 · 家庭出行'),
              x('Sent by Hong’s mother', '提交人：小红妈妈'),
            ],
            'leave',
          ),
          field(
            'Reply (optional)',
            '回复（选填）',
            x('Enjoy the trip', '祝旅途愉快'),
          ),
          buttons(
            button('approve', 'Approve', '同意'),
            button(undefined, 'Decline', '不同意', 'secondary'),
          ),
        ],
        tap: 'approve',
      },
      {
        caption: x(
          'Approved: the leave is recorded at once, and the parent sees Approved with your reply.',
          '已同意：系统自动登记请假，家长端显示「已同意」和回复。',
        ),
        screen: [
          adminBar,
          view('Leave requests', '请假消息'),
          note('Approved', '已同意'),
          row(
            hong,
            [x('On leave May 6 to May 7', '5月6日 至 5月7日 请假')],
            'leave',
          ),
        ],
      },
    ],
  },
  {
    id: 'admin-record-leave',
    title: x('Record leave for a student', '为学员登记请假'),
    steps: [
      {
        caption: x(
          'In Student roster, choose the action Leave, then the student.',
          '在「学生名册」的操作栏选「请假」，再选学员。',
        ),
        screen: [
          adminBar,
          view('Student roster', '学生名册'),
          {
            kind: 'select',
            label: x('Action', '操作'),
            value: x('Leave', '请假'),
          },
          row(
            ming,
            [],
            undefined,
            button('pick', 'Select', '选择', 'secondary'),
          ),
          row(
            hong,
            [],
            undefined,
            button(undefined, 'Select', '选择', 'secondary'),
          ),
        ],
        tap: 'pick',
      },
      {
        caption: x(
          'Choose the start and end dates, add a reason if you like, then tap Save leave.',
          '选择开始和结束日期，可填写原因，点「保存请假」。',
        ),
        screen: [
          adminBar,
          heading('Ming', '小明'),
          field('Start date', '开始日期', x('May 12', '5月12日')),
          field('End date', '结束日期', x('May 13', '5月13日')),
          field(
            'Reason (optional)',
            '请假原因（选填）',
            x('Doctor visit', '看医生'),
          ),
          buttons(button('save', 'Save leave', '保存请假')),
        ],
        tap: 'save',
      },
      {
        caption: x(
          'Saved: on those days the child shows On leave, not absent. Only staff see the reason.',
          '已保存：这些日子显示「请假」，不算缺席；原因只有工作人员可见。',
        ),
        screen: [
          adminBar,
          note('Leave saved.', '请假已保存。'),
          row(
            ming,
            [x('On leave May 12 to May 13', '5月12日 至 5月13日 请假')],
            'leave',
          ),
        ],
      },
    ],
  },
];

const adminPickup: OperationDemoData[] = [
  {
    id: 'admin-pickup-queue',
    title: x('Use the pickup queue', '查看接领队列'),
    steps: [
      {
        caption: x(
          'Pickup queue shows each family’s expected time. When a parent taps I’m here, the card shows who arrived.',
          '「送接」下方「接园」的接领队列显示家长的预计到园时间；家长点「我到了」后，卡片显示已到园及关系。',
        ),
        screen: [
          adminBar,
          view('Drop-off and pickup', '送接'),
          row(
            ming,
            [x('Pickup person has arrived · Mother', '接领人已到园 · 妈妈')],
            'in',
            clockOutButton('out'),
          ),
          row(
            hong,
            [
              x(
                'Expected pickup · Father · 4:45 PM',
                '预计接领 · 爸爸 · 4:45 PM',
              ),
            ],
            'in',
          ),
        ],
        tap: 'out',
      },
      {
        caption: x(
          'An arrival notice is never enough: verify the adult in person, hand over the child, then confirm.',
          '到园通知不能作为交接依据：当面核验接领人、交接后再确认签退。',
        ),
        screen: [
          adminBar,
          view('Drop-off and pickup', '送接'),
          dialog(
            x('Has Ming been picked up?', '小明 已经被接走了吗？'),
            [
              x(
                'Confirm that you verified the pickup person’s identity in person and handed over the child.',
                '请确认您已当面核验接领人的身份，并已完成孩子的交接。',
              ),
            ],
            button('confirm', 'Confirm clock out', '确认签退'),
            button(undefined, 'Cancel', '取消', 'secondary'),
          ),
        ],
        tap: 'confirm',
      },
      {
        caption: x(
          'The card leaves the queue and the child is clocked out.',
          '卡片离开队列，孩子已签退。',
        ),
        screen: [
          adminBar,
          view('Drop-off and pickup', '送接'),
          row(
            hong,
            [
              x(
                'Expected pickup · Father · 4:45 PM',
                '预计接领 · 爸爸 · 4:45 PM',
              ),
            ],
            'in',
          ),
        ],
      },
    ],
  },
];

const adminReports: OperationDemoData[] = [
  {
    id: 'admin-save-day',
    title: x('Save today’s attendance', '保存今日出勤'),
    steps: [
      {
        caption: x(
          'When everyone is clocked out or absent, choose Reports and tap Save today’s attendance.',
          '所有孩子都已签退或缺席后，选「出勤报表」，点「保存今日出勤」。',
        ),
        screen: [
          adminBar,
          view('Reports', '出勤报表'),
          heading('Today’s attendance', '今日出勤'),
          buttons(button('save', 'Save today’s attendance', '保存今日出勤')),
        ],
        tap: 'save',
      },
      {
        caption: x(
          'Check the box, then tap Save. Expected students with no check-in will count as absent.',
          '核对弹窗后点「保存」。应到但未签到的学员会记为缺席。',
        ),
        screen: [
          adminBar,
          view('Reports', '出勤报表'),
          dialog(
            x('Save today’s attendance?', '保存今日出勤？'),
            [x('Absent: An', '缺席：安安')],
            button('confirm', 'Save', '保存'),
            button(undefined, 'Cancel', '取消', 'secondary'),
          ),
        ],
        tap: 'confirm',
      },
      {
        caption: x(
          'The report is saved. Today’s times stay visible. Only an administrator can reopen attendance today.',
          '报表已保存，出勤页保留今日记录。签到和签退已锁定，仅管理员可在当天撤销归档。',
        ),
        screen: [
          adminBar,
          view('Reports', '出勤报表'),
          note(
            'Today’s attendance is saved (5:40 PM).',
            '今日出勤状态已保存（5:40 PM）。',
          ),
          buttons(
            button(undefined, 'Reopen attendance', '撤销归档', 'secondary'),
          ),
        ],
      },
    ],
  },
  {
    id: 'admin-month-pdf',
    title: x('Read the month and export a PDF', '查看月度出勤并导出 PDF'),
    steps: [
      {
        caption: x(
          'In Reports, tap a day in the calendar to see who came and their times.',
          '在「出勤报表」的月历中点日期，查看当天谁到园及时间。',
        ),
        screen: [
          adminBar,
          view('Reports', '出勤报表'),
          heading('Monthly attendance', '月度出勤总结'),
          buttons(
            button(undefined, '22', '22', 'secondary'),
            button('day', '23', '23', 'secondary'),
            button(undefined, '24', '24', 'secondary'),
          ),
        ],
        tap: 'day',
      },
      {
        caption: x(
          'The daily records list each student. To export, choose a month above the calendar and tap Export PDF.',
          '下方列出当天每位学员。要导出时，在月历上方选月份，点「导出 PDF」。',
        ),
        screen: [
          adminBar,
          heading('Daily check-ins', '每日签到记录'),
          row(
            ming,
            [
              x(
                'Check-in 8:05 AM · Clock-out 4:30 PM',
                '签到 8:05 AM · 签退 4:30 PM',
              ),
            ],
            'out',
          ),
          row(an, [x('Absent', '缺席')], 'wait'),
          {
            kind: 'select',
            label: x('Export month', '导出月份'),
            value: x('Dec 2026', '2026年12月'),
          },
          buttons(button('export', 'Export PDF', '导出 PDF')),
        ],
        tap: 'export',
      },
      {
        caption: x(
          'When it is ready, tap Download PDF. The file is made on this device; keep it private.',
          '生成后点「下载 PDF」。文件只在本设备生成，请妥善保管。',
        ),
        screen: [
          adminBar,
          heading('Monthly attendance', '月度出勤总结'),
          buttons(button('download', 'Download PDF', '下载 PDF')),
        ],
        tap: 'download',
      },
    ],
  },
  {
    id: 'admin-make-up',
    title: x('Make up attendance', '补记出勤'),
    steps: [
      {
        caption: x(
          'A child came on a saved day but has no check-in: choose that day in Reports and open Make up attendance.',
          '已保存的日子里孩子来过却没签到：在报表中选该日期，打开「补记出勤」。',
        ),
        screen: [
          adminBar,
          view('Reports', '出勤报表'),
          row(an, [x('Absent', '缺席')], 'wait'),
          buttons(
            button(
              'open',
              'Make up attendance (1 not checked in)',
              '补记出勤（1 名未签到）',
              'secondary',
            ),
          ),
        ],
        tap: 'open',
      },
      {
        caption: x(
          'Choose the student, enter the arrival time and a reason, then tap Save make-up.',
          '选学员，填写到园时间和补记原因，点「保存补记」。',
        ),
        screen: [
          adminBar,
          { kind: 'select', label: x('Student', '学员'), value: an },
          field('Arrival time', '到园时间', x('8:20 AM', '8:20 AM')),
          field('Leaving time (optional)', '离园时间（选填）'),
          field(
            'Reason',
            '补记原因',
            x('Teacher forgot to check in', '老师忘记签到'),
          ),
          buttons(button('save', 'Save make-up', '保存补记')),
        ],
        tap: 'save',
      },
      {
        caption: x(
          'The day now counts as attended and is marked Made up. A make-up cannot be changed.',
          '该日计为出勤，并标为「补记」；补记后不能修改。',
        ),
        screen: [
          adminBar,
          row(
            an,
            [x('Made up · Check-in 8:20 AM', '补记 · 签到 8:20 AM')],
            'in',
            undefined,
            weekend,
          ),
        ],
      },
    ],
  },
];

const adminStudents: OperationDemoData[] = [
  {
    id: 'admin-add-student',
    title: x('Add a student', '新增学生'),
    steps: [
      {
        caption: x(
          'Choose Student roster and tap Add student.',
          '选「学生名册」，点「新增学生」。',
        ),
        screen: [
          adminBar,
          view('Student roster', '学生名册'),
          heading('Manage students', '学员管理'),
          buttons(button('add', 'Add student', '新增学生')),
        ],
        tap: 'add',
      },
      {
        caption: x(
          'Enter the name, choose Regular or Weekend, add the enrollment date if you like, then tap Save student.',
          '填写姓名，选「常规班」或「周末班」，可填入园日期，点「保存学生」。',
        ),
        screen: [
          adminBar,
          field('Student name', '学生姓名', an),
          {
            kind: 'select',
            label: x('Program (required)', '报读班型（必选）'),
            value: weekend,
          },
          field('Enrollment date (optional)', '入园日期（选填，只记录日期）'),
          buttons(button('save', 'Save student', '保存学生')),
        ],
        tap: 'save',
      },
      {
        caption: x(
          'The form closes and the student joins the roster. A weekend student is also added to the weekend lists already saved.',
          '表单自动收起，学生加入名册；周末班学员也会自动加入已保存的周末班名单。',
        ),
        screen: [
          adminBar,
          note('Student added to the roster.', '学生已加入名册。'),
          row(an, [], undefined, undefined, weekend),
        ],
      },
    ],
  },
  {
    id: 'admin-change-program',
    title: x('Change a student’s program', '更改班型'),
    steps: [
      {
        caption: x(
          'In Student roster, choose the action Change program and select the student.',
          '在「学生名册」操作栏选「更改班型」，再选学员。',
        ),
        screen: [
          adminBar,
          view('Student roster', '学生名册'),
          {
            kind: 'select',
            label: x('Action', '操作'),
            value: x('Change program', '更改班型'),
          },
          row(
            ming,
            [],
            undefined,
            button('pick', 'Select', '选择', 'secondary'),
          ),
        ],
        tap: 'pick',
      },
      {
        caption: x(
          'Choose the new program and tap Save program.',
          '选择新班型，点「保存班型」。',
        ),
        screen: [
          adminBar,
          heading('Ming', '小明'),
          { kind: 'select', label: x('Program', '班型'), value: weekend },
          buttons(button('save', 'Save program', '保存班型')),
        ],
        tap: 'save',
      },
      {
        caption: x('The program is updated.', '班型已更新。'),
        screen: [
          adminBar,
          note('Program updated.', '班型已更新。'),
          row(ming, [], undefined, undefined, weekend),
        ],
      },
    ],
  },
];

const adminTeachers: OperationDemoData[] = [
  {
    id: 'admin-add-teacher',
    title: x('Add a teacher', '添加教师'),
    steps: [
      {
        caption: x(
          'Choose Teachers and tap Add teacher.',
          '选「教师名单」，点「添加教师」。',
        ),
        screen: [
          adminBar,
          view('Teachers', '教师名单'),
          buttons(button('add', 'Add teacher', '添加教师')),
          row(
            x('Ms. Wang', '王老师'),
            [x('Username wang', '登录名 wang')],
            undefined,
            undefined,
            undefined,
          ),
        ],
        tap: 'add',
      },
      {
        caption: x(
          'Enter the teacher’s name and a username, then tap Save teacher.',
          '填写教师姓名和教师登录名，点「保存教师」。',
        ),
        screen: [
          adminBar,
          field('Teacher name', '教师姓名', x('Ms. Li', '李老师')),
          field('Teacher username', '教师登录名', x('li', 'li')),
          buttons(button('save', 'Save teacher', '保存教师')),
        ],
        tap: 'save',
      },
      {
        caption: x(
          'The password shows only once. Give it to the teacher in person, then tap I have noted the password.',
          '密码只显示一次，请当面交给教师，再点「我已记下密码」。',
        ),
        screen: [
          adminBar,
          note(
            'Teacher sign-in (password shown once):',
            '教师登录信息（密码仅显示一次）：',
            'warn',
          ),
          text('Username li · Password ••••••••', '登录名 li · 密码 ••••••••'),
          buttons(button('noted', 'I have noted the password', '我已记下密码')),
        ],
        tap: 'noted',
      },
    ],
  },
  {
    id: 'admin-reissue-teacher',
    title: x('Reissue a teacher’s account', '为忘记密码的教师重新开通账号'),
    steps: [
      {
        caption: x(
          'Open Password reset requests, verify the teacher and the request number in person, and choose the teacher.',
          '打开「重置密码请求」，当面核验教师本人和请求编号，选定教师。',
        ),
        screen: [
          adminBar,
          view('Teachers', '教师名单'),
          heading('Password reset requests', '重置密码请求'),
          row(
            x('Ms. Wang · request 4821', '王老师 · 请求编号 4821'),
            [x('Username wang', '登录名 wang')],
            undefined,
            button('pick', 'Review', '审核', 'secondary'),
            undefined,
          ),
        ],
        tap: 'pick',
      },
      {
        caption: x(
          'Check the suggested username, tick that you verified the teacher, then tap Issue new account.',
          '核对建议的新登录名，勾选已当面核验，点「开通新账号」。',
        ),
        screen: [
          adminBar,
          field('New username', '新登录名', x('wang2', 'wang2')),
          {
            kind: 'checks',
            items: [
              {
                text: x(
                  'I verified the teacher in person.',
                  '我已当面核验教师本人。',
                ),
                checked: true,
              },
            ],
          },
          buttons(button('issue', 'Issue new account', '开通新账号')),
        ],
        tap: 'issue',
      },
      {
        caption: x(
          'A one-time password shows once; the old username stops working and the history is kept.',
          '一次性密码只显示一次；旧登录名停用，历史出勤保留。',
        ),
        screen: [
          adminBar,
          note(
            'New account issued; the old one is disabled.',
            '已开通新账号，旧账号已停用。',
          ),
          text(
            'Username wang2 · Password ••••••••',
            '登录名 wang2 · 密码 ••••••••',
          ),
        ],
      },
    ],
  },
];

const adminParents: OperationDemoData[] = [
  {
    id: 'admin-link-parent',
    title: x('Link a parent to a child', '为家长关联孩子'),
    steps: [
      {
        caption: x(
          'Choose Pending parents. Verify the parent in person and compare the application number on their page.',
          '选「待关联家长」，当面核验家长身份，核对其页面上的申请编号。',
        ),
        screen: [
          adminBar,
          view('Pending parents', '待关联家长'),
          row(
            x('Ming’s mother', '小明妈妈'),
            [
              x('Application number 7315', '申请编号 7315'),
              x('Child named: Ming', '孩子姓名：小明'),
            ],
            undefined,
            button('link', 'Link student', '关联学生', 'secondary'),
            undefined,
          ),
        ],
        tap: 'link',
      },
      {
        caption: x(
          'Choose the child and the relationship, tick the check, then tap Approve and link.',
          '选择孩子和与孩子的关系，勾选核验确认，点「批准并关联」。',
        ),
        screen: [
          adminBar,
          { kind: 'select', label: x('Student', '学员'), value: ming },
          {
            kind: 'select',
            label: x('Relationship to the child', '与孩子的关系'),
            value: x('Mother', '妈妈'),
          },
          {
            kind: 'checks',
            items: [
              {
                text: x(
                  'I verified the pickup person, the application number, and that they may pick up this student.',
                  '我已核验接领人身份、核对申请编号，并确认此人有权接领该学生。',
                ),
                checked: true,
              },
            ],
          },
          buttons(button('approve', 'Approve and link', '批准并关联')),
        ],
        tap: 'approve',
      },
      {
        caption: x(
          'Linked: the parent now sees the child and can use pickup. Change contacts or the relationship later under Linked parents.',
          '已关联：家长可看到孩子并使用接领；之后可在「已关联家长」修改联系方式和关系。',
        ),
        screen: [
          adminBar,
          view('Linked parents', '已关联家长'),
          note('Student linked.', '学生已关联。'),
          row(
            x('Ming’s mother', '小明妈妈'),
            [x('Linked students: Ming', '关联学员：小明')],
            undefined,
            button(undefined, 'Manage', '管理', 'secondary'),
            undefined,
          ),
        ],
      },
    ],
  },
];

const adminSettings: OperationDemoData[] = [
  {
    id: 'admin-set-term',
    title: x('Set the term', '设置新学期周期'),
    steps: [
      {
        caption: x(
          'In School settings, under New term, tap Set the term.',
          '在「园所设置」的「新学期开园」中点「设置周期」。',
        ),
        screen: [
          adminBar,
          view('School settings', '园所设置'),
          heading('New term', '新学期开园'),
          text('Not set yet.', '尚未设置周期。'),
          buttons(button('set', 'Set the term', '设置周期')),
        ],
        tap: 'set',
      },
      {
        caption: x(
          'Enter the opening day and the end day, then tap Save.',
          '填写开园日和结束日，点「保存」。',
        ),
        screen: [
          adminBar,
          heading('New term', '新学期开园'),
          field('Opening day', '开园日', x('Dec 28, 2026', '2026年12月28日')),
          field('End day', '结束日', x('Dec 28, 2027', '2027年12月28日')),
          buttons(
            button('save', 'Save', '保存'),
            button(undefined, 'Cancel', '取消', 'secondary'),
          ),
        ],
        tap: 'save',
      },
      {
        caption: x(
          'The card shows the current term. Closure days and the weekend program follow it.',
          '卡片显示「当前周期」，假期（闭园日）和周末班都按这个周期。',
        ),
        screen: [
          adminBar,
          heading('New term', '新学期开园'),
          note('Term saved.', '周期已保存。'),
          text(
            'Current term: Dec 28, 2026 – Dec 28, 2027',
            '当前周期：2026年12月28日 – 2027年12月28日',
          ),
          buttons(
            button(
              undefined,
              'Change current term',
              '更改当前周期',
              'secondary',
            ),
          ),
        ],
      },
    ],
  },
  {
    id: 'admin-closure-days',
    title: x('Set closure days', '设置假期（闭园日）'),
    steps: [
      {
        caption: x(
          'In Closure days, choose the year with the buttons at the top and tick the holidays.',
          '在「假期（闭园日）」用顶部年份按钮选年份，勾选要闭园的假日。',
        ),
        screen: [
          adminBar,
          heading('Closure days', '假期（闭园日）'),
          tabs(
            1,
            button(undefined, '2026', '2026 年', 'secondary'),
            button(undefined, '2027', '2027 年', 'secondary'),
          ),
          {
            kind: 'checks',
            items: [
              {
                text: x('New Year’s Day · Jan 1', '元旦 · 1月1日'),
                checked: true,
              },
              {
                text: x('Independence Day · Jul 4', '独立日 · 7月4日'),
                id: 'tick',
              },
            ],
          },
        ],
        tap: 'tick',
      },
      {
        caption: x(
          'For other dates, tap Add closure days, fill in the dates and a name, and tap Add; the form closes.',
          '其他日期点「添加闭园日」，填写起止日期和名称后点「添加」，表单自动收起。',
        ),
        screen: [
          adminBar,
          heading('Other closure days', '其他闭园日'),
          field('From', '开始日期', x('Mar 22, 2027', '2027年3月22日')),
          field('To', '结束日期', x('Mar 26, 2027', '2027年3月26日')),
          field('Name', '名称', x('Spring break', '春假')),
          buttons(
            button('add', 'Add', '添加'),
            button(undefined, 'Cancel', '取消', 'secondary'),
          ),
        ],
        tap: 'add',
      },
      {
        caption: x(
          'To open on a closure day, tap Set opening hours on its card and choose the hours.',
          '某个假日要开园时，在卡片上点「设置开园时间」并选择时间。',
        ),
        screen: [
          adminBar,
          row(
            x('Spring break', '春假'),
            [x('Mar 22 to Mar 26', '3月22日 至 3月26日')],
            undefined,
            button('open', 'Set opening hours', '设置开园时间', 'secondary'),
            undefined,
          ),
        ],
        tap: 'open',
      },
      {
        caption: x(
          'Choose regular, weekend or custom hours and tap Apply. Choosing Closed closes this at once.',
          '选常规班、周末班或自定义时间，点「确定」；选「闭园（不开园）」会立即收起。',
        ),
        screen: [
          adminBar,
          {
            kind: 'checks',
            items: [
              { text: x('Closed', '闭园（不开园）') },
              {
                text: x('Regular hours 08:00–17:30', '常规班时间 08:00–17:30'),
                checked: true,
              },
              { text: x('Custom hours', '自定义时间') },
            ],
          },
          buttons(
            button('apply', 'Apply', '确定'),
            button(undefined, 'Cancel', '取消', 'secondary'),
          ),
        ],
        tap: 'apply',
      },
      {
        caption: x(
          'Changes are not saved yet: tap Save closure days at the top or bottom.',
          '修改尚未保存：点顶部或底部的「保存闭园日」。',
        ),
        screen: [
          adminBar,
          text('Changes are not saved yet.', '修改尚未保存。'),
          buttons(button('save', 'Save closure days', '保存闭园日')),
        ],
        tap: 'save',
      },
      {
        caption: x('Closure days saved.', '闭园日已保存。'),
        screen: [adminBar, note('Closure days saved.', '闭园日已保存。')],
      },
    ],
  },
  {
    id: 'admin-term-clear',
    title: x('Export and clear term data', '导出与清除周期数据'),
    steps: [
      {
        caption: x(
          'At the bottom of Reports open Export and clear term data. Step 1: tap Export attendance PDF and keep the file.',
          '在「出勤报表」底部打开「导出与清除周期数据」。第 1 步：点「导出出勤 PDF」并保存文件。',
        ),
        screen: [
          adminBar,
          heading('Export and clear term data', '导出与清除周期数据'),
          buttons(button('pdf', 'Export attendance PDF', '导出出勤 PDF')),
        ],
        tap: 'pdf',
      },
      {
        caption: x(
          'Step 2: tap Make the archive file. It holds every record that will be deleted.',
          '第 2 步：点「生成存档文件」，存档包含将删除的全部记录。',
        ),
        screen: [
          adminBar,
          text(
            'Have you exported the data and saved the PDF?',
            '是否已经导出数据并保存 PDF？',
          ),
          buttons(button('archive', 'Make the archive file', '生成存档文件')),
        ],
        tap: 'archive',
      },
      {
        caption: x(
          'Tap Download term archive file and keep it with the PDF. Only then can you tap Saved — delete now.',
          '点「下载周期存档文件」并与 PDF 一起保存，之后才能点「已保存，开始删除」。',
        ),
        screen: [
          adminBar,
          buttons(
            button(
              'download',
              'Download term archive file',
              '下载周期存档文件',
            ),
            button(
              undefined,
              'Saved — delete now',
              '已保存，开始删除',
              'secondary',
            ),
          ),
        ],
        tap: 'download',
      },
      {
        caption: x(
          'Tap Saved — delete now. If the free plan’s daily limit stops it, Continue clearing appears.',
          '点「已保存，开始删除」。如因免费套餐每日上限中断，会出现「继续清除」。',
        ),
        screen: [
          adminBar,
          buttons(button('delete', 'Saved — delete now', '已保存，开始删除')),
        ],
        tap: 'delete',
      },
      {
        caption: x(
          'When it is done, set the new term in School settings.',
          '完成后到「园所设置」设置新周期。',
        ),
        screen: [
          adminBar,
          note('Clearing finished.', '完成清除'),
          buttons(button(undefined, 'Set new term', '设置新周期', 'secondary')),
        ],
      },
    ],
  },
  {
    id: 'admin-term-restore',
    title: x('Restore records from an archive', '用存档文件恢复数据'),
    steps: [
      {
        caption: x(
          'Under Step 3 Earlier terms, tap Choose a term archive file. It is read on this device only.',
          '在第 3 步「以前周期」点「选择周期存档文件」，文件只在本机读取。',
        ),
        screen: [
          adminBar,
          heading('Earlier terms', '以前周期'),
          buttons(
            button(
              'choose',
              'Choose a term archive file',
              '选择周期存档文件',
              'secondary',
            ),
          ),
        ],
        tap: 'choose',
      },
      {
        caption: x(
          'Recreate the PDF, or tap Restore the records to write them back.',
          '可「重新生成 PDF」，或点「恢复数据」把记录写回。',
        ),
        screen: [
          adminBar,
          text('term-2026.json', 'term-2026.json'),
          buttons(
            button(undefined, 'Recreate the PDF', '重新生成 PDF', 'secondary'),
            button('restore', 'Restore the records', '恢复数据'),
          ),
        ],
        tap: 'restore',
      },
      {
        caption: x(
          'Confirm. Existing records are never overwritten; if it stops, open the file again later to continue.',
          '确认后开始恢复；已有记录不会被覆盖，中断后重新打开文件即可继续。',
        ),
        screen: [
          adminBar,
          dialog(
            x('Restore the records?', '确认恢复数据'),
            [],
            button('confirm', 'Confirm restore', '确认恢复'),
            button(undefined, 'Cancel', '取消', 'secondary'),
          ),
        ],
        tap: 'confirm',
      },
    ],
  },
  {
    id: 'admin-role-links',
    title: x('Print the sign-in links', '打印各端入口'),
    steps: [
      {
        caption: x(
          'In the header, tap Print role links.',
          '在页首点「打印各端入口」。',
        ),
        screen: [
          adminBar,
          buttons(
            button('links', 'Print role links', '打印各端入口', 'secondary'),
            button(undefined, 'Guide', '使用手册', 'secondary'),
          ),
        ],
        tap: 'links',
      },
      {
        caption: x(
          'The page shows the parent and teacher QR codes and the display address. Tap Print to print or save a PDF.',
          '页面显示家长端、教师端二维码和电视显示屏地址，点「打印」打印或另存为 PDF。',
        ),
        screen: [
          adminBar,
          heading('Role links', '各端入口'),
          text(
            'Parent QR code · Teacher QR code · TV display',
            '家长端二维码 · 教师端二维码 · 电视显示屏',
          ),
          buttons(button('print', 'Print', '打印')),
        ],
        tap: 'print',
      },
    ],
  },
  {
    id: 'admin-password',
    title: x('Change the administrator password', '更改管理员密码'),
    steps: [
      {
        caption: x(
          'At the top of the page tap Change password.',
          '在页面顶部点「更改密码」。',
        ),
        screen: [
          adminBar,
          text('Signed in as admin@example.test', '已登录 admin@example.test'),
          buttons(button('change', 'Change password', '更改密码', 'secondary')),
        ],
        tap: 'change',
      },
      {
        caption: x(
          'Enter the current password and the new one twice, then tap Save password.',
          '输入当前密码和两次新密码，点「保存密码」。',
        ),
        screen: [
          adminBar,
          field('Current password', '当前密码', x('••••••', '••••••')),
          field(
            'New password (at least 6 characters)',
            '新密码（至少 6 个字符）',
            x('••••••••', '••••••••'),
          ),
          field(
            'Confirm new password',
            '确认新密码',
            x('••••••••', '••••••••'),
          ),
          buttons(button('save', 'Save password', '保存密码')),
        ],
        tap: 'save',
      },
      {
        caption: x('Password updated.', '密码已更新。'),
        screen: [adminBar, note('Password updated.', '密码已更新。')],
      },
    ],
  },
];

const teacherDemos: Record<string, OperationDemoData[]> = {
  'sign-in': [
    {
      id: 'teacher-sign-in',
      title: x('Sign in', '登录教师端'),
      steps: [
        {
          caption: x(
            'Open the teacher page, enter the username and password the school gave you, and tap Sign in.',
            '打开教师端，输入园方分配的教师登录名和密码，点「登录」。',
          ),
          screen: [
            teacherBar,
            field('Teacher username', '教师登录名', x('wang', 'wang')),
            field('Password', '密码', x('••••••••', '••••••••')),
            buttons(button('sign-in', 'Sign in', '登录')),
          ],
          tap: 'sign-in',
        },
        {
          caption: x(
            'The page opens on Pickup, Attendance and Leave.',
            '登录后显示「送接」「出勤」「请假」等标签。',
          ),
          screen: [
            teacherBar,
            tabs(
              0,
              button(undefined, 'Drop-off and pickup', '送接', 'secondary'),
              button(undefined, 'Attendance', '出勤', 'secondary'),
              button(undefined, 'Leave', '请假', 'secondary'),
            ),
            row(
              ming,
              [
                x(
                  'Expected pickup · Mother · 4:30 PM',
                  '预计接领 · 妈妈 · 4:30 PM',
                ),
              ],
              'in',
            ),
          ],
        },
      ],
    },
    {
      id: 'teacher-profile',
      title: x('Edit your name or password', '更改姓名或密码'),
      steps: [
        {
          caption: x(
            'On your account card tap Edit profile.',
            '在账号卡片中点「更改资料」。',
          ),
          screen: [
            teacherBar,
            text('Signed in · Ms. Wang', '已登录 · 王老师'),
            buttons(button('edit', 'Edit profile', '更改资料', 'secondary')),
          ],
          tap: 'edit',
        },
        {
          caption: x(
            'Change your name and tap Save name. Records show this name.',
            '修改姓名后点「保存姓名」，记录中显示此姓名。',
          ),
          screen: [
            teacherBar,
            field('Name', '姓名', x('Ms. Wang Fang', '王芳老师')),
            buttons(button('save', 'Save name', '保存姓名')),
          ],
          tap: 'save',
        },
        {
          caption: x(
            'To change the password, enter the current one and the new one twice, then tap Save password.',
            '更改密码须输入当前密码和两次新密码，再点「保存密码」。',
          ),
          screen: [
            teacherBar,
            note('Name updated.', '姓名已更新。'),
            field('Current password', '当前密码', x('••••••', '••••••')),
            field(
              'New password (at least 6 characters)',
              '新密码（至少 6 个字符）',
              x('••••••••', '••••••••'),
            ),
            field(
              'Confirm new password',
              '确认新密码',
              x('••••••••', '••••••••'),
            ),
            buttons(button('password', 'Save password', '保存密码')),
          ],
          tap: 'password',
        },
      ],
    },
  ],
  forgot: [
    {
      id: 'teacher-forgot',
      title: x('Forgot your username or password', '忘记登录名或密码'),
      steps: [
        {
          caption: x(
            'On the sign-in page, open Forgot username or password?, enter your name and tap Send reset request.',
            '在登录页打开「忘记登录名或密码？」，填写教师姓名，点「发送重置密码请求」。',
          ),
          screen: [
            teacherBar,
            heading('Forgot username or password?', '忘记登录名或密码？'),
            field('Teacher name', '教师姓名', x('Ms. Wang', '王老师')),
            field(
              'Message to the administrator (optional)',
              '给管理员留言（选填）',
            ),
            buttons(button('send', 'Send reset request', '发送重置密码请求')),
          ],
          tap: 'send',
        },
        {
          caption: x(
            'Show the request number to the administrator in person. They give you a new username and a one-time password.',
            '当面向管理员出示请求编号，管理员会给您新的登录名和一次性密码。',
          ),
          screen: [
            teacherBar,
            note(
              'Sent to the school administrator.',
              '重置密码请求已发送给本园管理员。',
            ),
            text('Request number 4821', '请求编号 4821'),
          ],
        },
      ],
    },
  ],
  attendance: [
    {
      id: 'teacher-clock-in-all',
      title: x('Check in the children who arrived', '为到园的孩子签到'),
      steps: [
        {
          caption: x(
            'In Attendance tap Clock in on a child, or under All tap Clock in remaining students.',
            '在「出勤」为单个孩子点「签到」，或在「全部」下点「签到剩余学员」。',
          ),
          screen: [
            teacherBar,
            tabs(
              1,
              button(undefined, 'Drop-off and pickup', '送接', 'secondary'),
              button(undefined, 'Attendance', '出勤', 'secondary'),
              button(undefined, 'Leave', '请假', 'secondary'),
            ),
            buttons(
              button(
                'all',
                'Clock in remaining students (2)',
                '签到剩余学员（2）',
                'secondary',
              ),
            ),
            row(ming, [x('Waiting to clock in', '待签到')], 'wait'),
            row(hong, [x('Waiting to clock in', '待签到')], 'wait'),
          ],
          tap: 'all',
        },
        {
          caption: x(
            'Check that every child listed is here, then tap Clock in all.',
            '核对名单上的每个孩子都已到园，点「全部签到」。',
          ),
          screen: [
            teacherBar,
            dialog(
              x(
                'Clock in all 2 students not yet checked in?',
                '为未签到的 2 名学员全部签到？',
              ),
              [
                x(
                  'Make sure each child is here: Ming, Hong.',
                  '请确认每个孩子都已到园：小明、小红。',
                ),
              ],
              button('confirm', 'Clock in all', '全部签到'),
              button(undefined, 'Cancel', '取消', 'secondary'),
            ),
          ],
          tap: 'confirm',
        },
        {
          caption: x(
            'Both are checked in. Teachers can check in only during school hours.',
            '两人都已签到。教师只能在开关园时间内签到。',
          ),
          screen: [
            teacherBar,
            row(ming, [x('Clocked in at 8:10 AM', '签到时间 8:10 AM')], 'in'),
            row(hong, [x('Clocked in at 8:10 AM', '签到时间 8:10 AM')], 'in'),
          ],
        },
      ],
    },
    {
      id: 'teacher-leave-today',
      title: x('See who is on leave today', '查看今日请假'),
      steps: [
        {
          caption: x(
            'Open Leave. Tap a name to show the dates and reason.',
            '打开「请假」，点姓名查看日期和原因。',
          ),
          screen: [
            teacherBar,
            tabs(
              2,
              button(undefined, 'Drop-off and pickup', '送接', 'secondary'),
              button(undefined, 'Attendance', '出勤', 'secondary'),
              button(undefined, 'Leave', '请假', 'secondary'),
            ),
            row(
              an,
              [],
              'leave',
              button('name', 'Show', '展开', 'secondary'),
              weekend,
            ),
          ],
          tap: 'name',
        },
        {
          caption: x(
            'Administrators approve and change leave.',
            '请假审批和更改由管理员处理。',
          ),
          screen: [
            teacherBar,
            row(
              an,
              [
                x(
                  'Dec 26 to Dec 27 · Family visit',
                  '12月26日 至 12月27日 · 探亲',
                ),
              ],
              'leave',
              undefined,
              weekend,
            ),
          ],
        },
      ],
    },
  ],
  pickup: [
    {
      id: 'teacher-pickup',
      title: x('Hand over a child', '交接孩子并签退'),
      steps: [
        {
          caption: x(
            'Pickup shows expected times and who has arrived. Verify the adult in person and hand over the child.',
            '「送接」页下方「接园」显示预计接领时间和已到园通知。当面核验接领人并交接孩子。',
          ),
          screen: [
            teacherBar,
            tabs(
              0,
              button(undefined, 'Drop-off and pickup', '送接', 'secondary'),
              button(undefined, 'Attendance', '出勤', 'secondary'),
              button(undefined, 'Leave', '请假', 'secondary'),
            ),
            row(
              ming,
              [x('Pickup person has arrived · Mother', '接领人已到园 · 妈妈')],
              'in',
              clockOutButton('out'),
            ),
          ],
          tap: 'out',
        },
        {
          caption: x(
            'Confirm you checked the person in person, then tap Confirm clock out.',
            '确认已当面核验并完成交接，点「确认签退」。',
          ),
          screen: [
            teacherBar,
            dialog(
              x('Has Ming been picked up?', '小明 已经被接走了吗？'),
              [
                x(
                  'Confirm that you verified the pickup person’s identity in person and handed over the child.',
                  '请确认您已当面核验接领人的身份，并已完成孩子的交接。',
                ),
              ],
              button('confirm', 'Confirm clock out', '确认签退'),
              button(undefined, 'Cancel', '取消', 'secondary'),
            ),
          ],
          tap: 'confirm',
        },
        {
          caption: x(
            'The child is clocked out. If a parent forgot to tap I’m here, you can still clock out after verifying them.',
            '孩子已签退。家长忘记点「我到了」时，核验后仍可签退。',
          ),
          screen: [
            teacherBar,
            row(ming, [x('Clocked out at 4:32 PM', '签退时间 4:32 PM')], 'out'),
          ],
        },
      ],
    },
  ],
};

const parentDemos: Record<string, OperationDemoData[]> = {
  register: [
    {
      id: 'parent-register',
      title: x('Register a parent account', '注册家长账号'),
      steps: [
        {
          caption: x(
            'Open the parent page from the school’s QR code and tap Register a parent account.',
            '扫描园方二维码打开家长端，点「注册家长账号」。',
          ),
          screen: [
            parentBar,
            field('Login email', '登录邮箱'),
            field('Password', '密码'),
            buttons(
              button(undefined, 'Sign in', '登录', 'secondary'),
              button('register', 'Register a parent account', '注册家长账号'),
            ),
          ],
          tap: 'register',
        },
        {
          caption: x(
            'Fill in your name, login email and password, choose your relationship to the child, then tap Create account.',
            '填写姓名、登录邮箱和密码，选择与孩子的关系，点「创建账号」。',
          ),
          screen: [
            parentBar,
            field(
              'Name (required)',
              '姓名（必填）',
              x('Ming’s mother', '小明妈妈'),
            ),
            field(
              'Login email (required)',
              '登录邮箱（必填）',
              x('parent@example.test', 'parent@example.test'),
            ),
            field(
              'Password (required)',
              '密码（必填）',
              x('••••••••', '••••••••'),
            ),
            {
              kind: 'select',
              label: x('Relationship to the child', '与孩子的关系'),
              value: x('Mother', '妈妈'),
            },
            field('Children’s names (required)', '孩子姓名（必填）', ming),
            buttons(button('create', 'Create account', '创建账号')),
          ],
          tap: 'create',
        },
        {
          caption: x(
            'Wait for the school to verify you in person. Show this application number if asked.',
            '等待园方当面核验身份并关联孩子；需要时出示申请编号。',
          ),
          screen: [
            parentBar,
            heading(
              'Waiting for the school to link your child',
              '等待园方关联孩子',
            ),
            text('Application number 7315', '申请编号 7315'),
          ],
        },
      ],
    },
  ],
  password: [
    {
      id: 'parent-forgot',
      title: x('Forgot your password', '忘记密码'),
      steps: [
        {
          caption: x(
            'On the sign-in page tap Forgot password?.',
            '在登录页点「忘记密码？」。',
          ),
          screen: [
            parentBar,
            field('Login email', '登录邮箱'),
            buttons(
              button(undefined, 'Sign in', '登录'),
              button('forgot', 'Forgot password?', '忘记密码？', 'secondary'),
            ),
          ],
          tap: 'forgot',
        },
        {
          caption: x(
            'Enter your login email and tap Send reset link.',
            '输入登录邮箱，点「发送重置链接」。',
          ),
          screen: [
            parentBar,
            field(
              'Login email',
              '登录邮箱',
              x('parent@example.test', 'parent@example.test'),
            ),
            buttons(button('send', 'Send reset link', '发送重置链接')),
          ],
          tap: 'send',
        },
        {
          caption: x(
            'Open the email, set a new password and sign in again.',
            '查收邮件，设置新密码后重新登录。',
          ),
          screen: [
            parentBar,
            note(
              'If this email is registered, a reset link has been sent.',
              '如果该邮箱已注册，重置密码链接已发送到该邮箱。',
            ),
          ],
        },
      ],
    },
  ],
  profile: [
    {
      id: 'parent-profile',
      title: x('Update your contact details', '修改联系方式'),
      steps: [
        {
          caption: x('Open Profile.', '打开「个人资料」。'),
          screen: [
            parentBar,
            buttons(button('profile', 'Profile', '个人资料', 'secondary')),
          ],
          tap: 'profile',
        },
        {
          caption: x(
            'Change your name, phone or contact email (both optional) and save; the panel closes.',
            '修改姓名、联系电话或联系邮箱（均为选填）后保存，保存后自动收起。',
          ),
          screen: [
            parentBar,
            field('Name', '姓名', x('Ming’s mother', '小明妈妈')),
            field(
              'Phone (optional)',
              '联系电话（选填）',
              x('(555) 010-0100', '(555) 010-0100'),
            ),
            field('Contact email (optional)', '联系邮箱（选填）'),
            buttons(button('save', 'Save', '保存')),
          ],
          tap: 'save',
        },
      ],
    },
  ],
  pickup: [
    {
      id: 'parent-countdown',
      title: x('Tell the school when you will arrive', '登记预计到园时间'),
      steps: [
        {
          caption: x(
            'Under How many minutes until you arrive?, choose the minutes.',
            '在「您还有几分钟到园？」选择分钟数。',
          ),
          screen: [
            parentBar,
            heading('How many minutes until you arrive?', '您还有几分钟到园？'),
            buttons(
              button(undefined, '5 min', '5 分钟', 'secondary'),
              button('ten', '10 min', '10 分钟', 'secondary'),
              button(undefined, '15 min', '15 分钟', 'secondary'),
            ),
          ],
          tap: 'ten',
        },
        {
          caption: x(
            'Tap Confirm to start the countdown.',
            '点「确认」开始倒计时。',
          ),
          screen: [
            parentBar,
            heading('How many minutes until you arrive?', '您还有几分钟到园？'),
            text('10 min', '10 分钟'),
            buttons(
              button('confirm', 'Confirm', '确认'),
              button(undefined, 'Cancel', '取消', 'secondary'),
            ),
          ],
          tap: 'confirm',
        },
        {
          caption: x(
            'The school sees your expected time. You can choose again on the way.',
            '园方会看到您的预计到园时间，途中可以重新选择并确认。',
          ),
          screen: [
            parentBar,
            row(
              ming,
              [
                x(
                  'Expected arrival 4:30 PM · 9:42 left',
                  '预计到园 4:30 PM · 还剩 9:42',
                ),
              ],
              'in',
            ),
          ],
        },
      ],
    },
    {
      id: 'parent-arrived',
      title: x('Tap I’m here at the school', '到园后点「我到了」'),
      steps: [
        {
          caption: x(
            'When you reach the school, tap I’m here.',
            '到园时点「我到了」。',
          ),
          screen: [
            parentBar,
            row(
              ming,
              [x('Expected arrival 4:30 PM', '预计到园 4:30 PM')],
              'in',
            ),
            buttons(button('here', 'I’m here', '我到了')),
          ],
          tap: 'here',
        },
        {
          caption: x(
            'Wait at the door. Staff check you in person before handing over your child; I’m here is only a notice.',
            '在门口等待。「我到了」只是通知，工作人员须当面核验后才会交接孩子。',
          ),
          screen: [
            parentBar,
            note('Arrived', '已到园'),
            buttons(
              button(undefined, 'Cancel arrival', '取消到达登记', 'secondary'),
            ),
          ],
        },
      ],
    },
  ],
  leave: [
    {
      id: 'parent-ask-leave',
      title: x('Ask for leave', '申请请假'),
      steps: [
        {
          caption: x('Open Leave on the home page.', '在首页点「请假」。'),
          screen: [
            parentBar,
            buttons(
              button(undefined, 'Announcements', '公告', 'secondary'),
              button(undefined, 'Teacher notes', '老师留言', 'secondary'),
              button('ask', 'Leave', '请假', 'secondary'),
            ),
          ],
          tap: 'ask',
        },
        {
          caption: x(
            'Tap Ask for leave above your requests.',
            '在申请记录上方点「申请请假」。',
          ),
          screen: [
            parentBar,
            heading('Leave', '请假'),
            buttons(button('form', 'Ask for leave', '申请请假', 'secondary')),
          ],
          tap: 'form',
        },
        {
          caption: x(
            'Choose the child and the dates, add a reason if you like, then tap Send request.',
            '选择孩子和日期，可填写原因，点「发送申请」。',
          ),
          screen: [
            parentBar,
            { kind: 'select', label: x('Child', '孩子'), value: ming },
            field('From', '从', x('May 6', '5月6日')),
            field('To', '至', x('May 7', '5月7日')),
            field(
              'Reason (optional)',
              '原因（选填）',
              x('Family trip', '家庭出行'),
            ),
            buttons(
              button('send', 'Send request', '发送申请'),
              button(undefined, 'Collapse', '收起', 'secondary'),
            ),
          ],
          tap: 'send',
        },
        {
          caption: x(
            'It counts as sent only when the school confirms receipt. Before it is answered you can edit the reason or withdraw it.',
            '收到园方确认才算送达。审批前可修改原因或撤回申请。',
          ),
          screen: [
            parentBar,
            note(
              'Request received; waiting for the school.',
              '申请已送达，等待园所审批。',
            ),
            row(
              ming,
              [x('May 6 to May 7 · Waiting', '5月6日 至 5月7日 · 等待审批')],
              'leave',
              button(undefined, 'Withdraw', '撤回', 'secondary'),
              undefined,
            ),
          ],
        },
      ],
    },
    {
      id: 'parent-leave-answer',
      title: x('See the school’s answer', '查看审批结果'),
      steps: [
        {
          caption: x(
            'With the bell turned on, a notification appears when the school answers a request. Tap it to open the app.',
            '打开铃铛通知后，园方处理请假申请时会弹出通知。点通知打开应用。',
          ),
          screen: [
            notice(
              'Your leave request has an answer',
              '您的请假申请有回复了',
              'notice',
            ),
          ],
          tap: 'notice',
        },
        {
          caption: x(
            'Open Leave to see My leave requests.',
            '点「请假」查看「我的请假申请」。',
          ),
          screen: [
            parentBar,
            buttons(button('ask', 'Leave', '请假', 'secondary')),
          ],
          tap: 'ask',
        },
        {
          caption: x(
            'Answered requests show Approved or Not approved with any reply, and can no longer be changed.',
            '处理后显示「已同意」或「未同意」及回复，不能再更改。',
          ),
          screen: [
            parentBar,
            heading('My leave requests', '我的请假申请'),
            row(
              ming,
              [
                x('May 6 to May 7 · Approved', '5月6日 至 5月7日 · 已同意'),
                x('Reply: Enjoy the trip', '回复：祝旅途愉快'),
              ],
              'leave',
              undefined,
              undefined,
            ),
          ],
        },
      ],
    },
  ],
};

// Ready, messages and notifications (owner, 2026-12-28).
const unreadOne = x('1 unread message', '1 条留言待读');
const staffTabs = (active: number, id?: string, unread?: number) =>
  tabs(
    active,
    {
      ...button(
        active === 0 ? id : undefined,
        'Drop-off and pickup',
        '送接',
        'secondary',
      ),
      ...(unread === 0 && { detail: unreadOne }),
    },
    {
      ...button(
        active === 1 ? id : undefined,
        'Attendance',
        '出勤',
        'secondary',
      ),
      ...(unread === 1 && { detail: unreadOne }),
    },
    button(undefined, 'Leave', '请假', 'secondary'),
  );
const message = (en: string, zh: string, adminOnly?: boolean): DemoBubble => ({
  tone: 'message',
  label: x('Message: ', '留言：'),
  text: x(en, zh),
  ...(adminOnly && { adminOnly }),
});
const ownMessage = (en: string, zh: string, adminOnly?: boolean): DemoNode => ({
  kind: 'bubble',
  tone: 'message',
  label: x('Your message: ', '您的留言：'),
  text: x(en, zh),
  ...(adminOnly && { adminOnly }),
});
const schoolReply = (en: string, zh: string): DemoNode => ({
  kind: 'bubble',
  tone: 'reply',
  label: x('School reply: ', '园方回复：'),
  text: x(en, zh),
});
const card = (
  name: DemoText,
  meta: DemoText | undefined,
  bubbles: DemoBubble[],
  actions?: DemoButton[],
  reply?: { value?: DemoText; id?: string },
): DemoNode => ({
  kind: 'card',
  name,
  meta,
  bubbles,
  buttons: actions,
  reply,
});
const inboxHead = (
  pickup: boolean,
  count: number,
  extra?: DemoButton,
): DemoNode => ({
  kind: 'inbox-head',
  text: pickup
    ? x('Unread pickup messages', '待读接领留言')
    : x('Unread attendance messages', '待读出勤留言'),
  count,
  button: extra,
});
// The header tools, with the bell in the toolbar (owner, 2026-12-28).
const header = (on: boolean, id?: string): DemoNode => ({
  kind: 'header',
  bell: on ? 'on' : 'off',
  id,
});

const readyDemo = (id: string, top: DemoNode[]): OperationDemoData => ({
  id,
  title: x('Mark a child ready for pickup', '标记孩子已就绪'),
  steps: [
    {
      caption: x(
        'On a checked-in child, tap Mark ready.',
        '在已签到的学员旁点「标记已就绪」。',
      ),
      screen: [
        ...top,
        row(
          ming,
          checkedIn('8:10 AM'),
          'in',
          button('ready', 'Mark ready', '标记已就绪', 'secondary'),
        ),
      ],
      tap: 'ready',
    },
    {
      caption: x(
        'Linked parents now see that Ming is ready in the app, and get a notification if they turned on the bell. Tap Undo ready to take it back; clock-out clears it.',
        '关联家长在应用里就能看到小明已准备好，打开了铃铛通知的还会收到通知。点「取消就绪」可撤回，签退后自动清除。',
      ),
      screen: [
        ...top,
        row(
          ming,
          [x('Ready for pickup · 3:45 PM', '已就绪 · 3:45 PM')],
          'in',
          button(undefined, 'Undo ready', '取消就绪', 'secondary'),
        ),
        note(
          'Still verify the pickup person in person.',
          '交接时仍须当面核验接领人身份。',
          'warn',
        ),
      ],
    },
  ],
});

const messagesDemo = (
  id: string,
  top: (tapId?: string, unread?: boolean) => DemoNode[],
  kind: 'attendance' | 'pickup',
): OperationDemoData => {
  const pickup = kind === 'pickup';
  const head = inboxHead(pickup, 1);
  const meta = pickup
    ? x('Mother', '妈妈')
    : x('Mother · expected at 8:15 AM', '妈妈 · 预计 8:15 AM 到园');
  const text_ = pickup
    ? message('Grandma will pick up', '奶奶来接')
    : message('Running 5 minutes late', '可能会迟到5分钟');
  const actions = (tap?: 'read' | 'reply' | 'delete') => [
    button(tap === 'read' ? 'read' : undefined, 'Read', '已读', 'secondary'),
    button(tap === 'reply' ? 'reply' : undefined, 'Reply', '回复', 'secondary'),
    button(
      tap === 'delete' ? 'delete' : undefined,
      'Delete',
      '删除',
      'secondary',
    ),
  ];
  return {
    id,
    title: pickup
      ? x(
          'Read, reply to or delete a pickup message',
          '阅读、回复或删除接领留言',
        )
      : x(
          'Read, reply to or delete an attendance message',
          '阅读、回复或删除出勤留言',
        ),
    steps: [
      {
        caption: pickup
          ? x(
              'The Drop-off and pickup button shows how many messages are unread. Open it; pickup messages are under Pickup.',
              '「送接」按钮下显示待读数。打开「送接」，接领留言在下方「接园」。',
            )
          : x(
              'The Drop-off and pickup button shows how many messages are unread. Open it; drop-off messages are under Drop-off.',
              '「送接」按钮下显示待读数。打开「送接」，出勤留言在上方「送园」。',
            ),
        screen: top('open', true),
        tap: 'open',
      },
      {
        caption: x(
          'Each message is a card with the buttons below it. Read the message, then tap Read: it closes on this device, and the parent sees “Read by the school, no reply yet”.',
          '每条留言是一张卡片，按钮在下方。阅读后点「已读」，该条即在本机收起，家长会看到「园方已读，暂未回复」。',
        ),
        screen: [...top(), head, card(hong, meta, [text_], actions('read'))],
        tap: 'read',
      },
      {
        caption: x(
          'To answer, tap Reply. Each message can have one reply.',
          '要回复家长，点「回复」。每条留言只能回复一次。',
        ),
        screen: [...top(), head, card(hong, meta, [text_], actions('reply'))],
        tap: 'reply',
      },
      {
        caption: x(
          'Write up to 20 characters, then tap Send.',
          '写下最多 20 字的回复，再点「发送」。',
        ),
        screen: [
          ...top(),
          head,
          card(
            hong,
            meta,
            [text_],
            [
              button(undefined, 'Read', '已读', 'secondary'),
              button(undefined, 'Delete', '删除', 'secondary'),
            ],
            { value: x('Got it, thank you', '收到，谢谢'), id: 'sendReply' },
          ),
        ],
        tap: 'sendReply',
      },
      {
        caption: x(
          'The message closes here, and the parent sees your reply under their message.',
          '这条留言在本机收起；家长会在自己的留言下看到您的回复。',
        ),
        screen: [
          parentBar,
          pickup
            ? ownMessage('Grandma will pick up', '奶奶来接')
            : ownMessage('Running 5 minutes late', '可能会迟到5分钟'),
          schoolReply('Got it, thank you', '收到，谢谢'),
        ],
      },
      {
        caption: x(
          'To remove a message for everyone, including the parent, tap Delete.',
          '要为所有人删除留言（家长那边也会消失），点「删除」。',
        ),
        screen: [...top(), head, card(hong, meta, [text_], actions('delete'))],
        tap: 'delete',
      },
      {
        caption: x(
          'Tap Confirm delete. Cancel keeps it.',
          '再点「确认删除」。点「取消」则保留。',
        ),
        screen: [
          ...top(),
          head,
          card(
            hong,
            meta,
            [text_],
            [
              button('confirm', 'Confirm delete', '确认删除', 'danger'),
              button(undefined, 'Cancel', '取消', 'secondary'),
            ],
          ),
        ],
        tap: 'confirm',
      },
      {
        caption: x(
          'The message is deleted and the list closes. A parent can send a new one.',
          '留言已删除，列表收起。家长可以重新发送。',
        ),
        screen: top(),
      },
    ],
  };
};

const notifyDemo = (
  id: string,
  top: DemoNode[],
  audience: 'staff' | 'parent' = 'staff',
): OperationDemoData => ({
  id,
  title: x('Turn on notifications', '开启留言通知'),
  steps: [
    {
      caption: x(
        'At the top of the page, tap the bell.',
        '点页面顶部的铃铛图标。',
      ),
      screen: [header(false, 'bell'), ...top],
      tap: 'bell',
    },
    {
      caption: x(
        'A panel below says what it is for. Turn on Notifications.',
        '下方弹出用途说明。打开「留言通知」开关。',
      ),
      screen: [
        header(false),
        { kind: 'notify-panel', audience, on: false, id: 'switch' },
        ...top,
      ],
      tap: 'switch',
    },
    {
      caption: x(
        'When the browser asks, tap Allow.',
        '浏览器询问时，点「允许」。',
      ),
      screen: [
        header(false),
        ...top,
        dialog(
          x('Show notifications?', '是否显示通知？'),
          [],
          button('allow', 'Allow', '允许'),
          button(undefined, 'Block', '阻止', 'secondary'),
        ),
      ],
      tap: 'allow',
    },
    {
      caption: x(
        'The bell turns green. Notifications show without names or text; tap one to open the app. They work only while the app is open or in the background.',
        '铃铛变成绿色。之后会弹出通知，不显示姓名和内容，点通知即可打开应用。只在应用打开或在后台时有效。',
      ),
      screen: [
        audience === 'staff'
          ? notice('1 new pickup message', '有 1 条新的接领留言')
          : notice('The school replied to your message', '园方回复了您的留言'),
        header(true),
        ...top,
      ],
    },
  ],
});

const adminViewTop =
  (zh: string, en: string) => (tapId?: string, unread?: boolean) => [
    adminBar,
    view(en, zh, tapId, unread ? unreadOne : undefined),
  ];
const teacherTop = (active: number) => (tapId?: string, unread?: boolean) => [
  teacherBar,
  staffTabs(active, tapId, unread ? active : undefined),
];

const manyMessagesDemo = (id: string, top: DemoNode[]): OperationDemoData => {
  const actions = [
    button(undefined, 'Read', '已读', 'secondary'),
    button(undefined, 'Reply', '回复', 'secondary'),
    button(undefined, 'Delete', '删除', 'secondary'),
  ];
  const cards = [
    card(
      hong,
      x('Mother', '妈妈'),
      [message('Running 5 minutes late', '可能会迟到5分钟')],
      actions,
    ),
    card(
      ming,
      x('Father', '爸爸'),
      [message('Brought medicine today', '今天带了药')],
      actions,
    ),
    card(
      an,
      x('Grandmother', '奶奶'),
      [message('Grandpa will pick up', '下午爷爷来接')],
      actions,
    ),
  ];
  const fourth = card(
    x('Lele', '乐乐'),
    x('Mother', '妈妈'),
    [message('A slight cough today', '孩子有点咳嗽')],
    actions,
  );
  return {
    id,
    title: x('Handle several messages at once', '处理多条留言'),
    steps: [
      {
        caption: x(
          'With more than three messages, the first three show. Tap Show more for the rest.',
          '超过 3 条时先显示 3 条，点「显示其余 N 条」查看其余留言。',
        ),
        screen: [
          ...top,
          inboxHead(
            false,
            4,
            button(undefined, 'Mark all read', '全部已读', 'secondary'),
          ),
          ...cards,
          buttons(button('more', 'Show 1 more', '显示其余 1 条', 'secondary')),
        ],
        tap: 'more',
      },
      {
        caption: x(
          'After reading them all, tap Mark all read beside the heading. Each one also has its own Read, Reply and Delete.',
          '全部看完后，点标题旁的「全部已读」。每条也可以单独点「已读」「回复」或「删除」。',
        ),
        screen: [
          ...top,
          inboxHead(
            false,
            4,
            button('all', 'Mark all read', '全部已读', 'secondary'),
          ),
          ...cards,
          fourth,
          buttons(button(undefined, 'Show fewer', '收起', 'secondary')),
        ],
        tap: 'all',
      },
      {
        caption: x(
          'The list closes on this device, and the parents see “Read by the school, no reply yet”. Other staff still see the messages until they read them.',
          '列表在本机收起，家长会看到「园方已读，暂未回复」。其他工作人员仍会看到，直到他们自己点「已读」。',
        ),
        screen: top,
      },
    ],
  };
};

const updateDemo = (id: string, top: DemoNode[]): OperationDemoData => ({
  id,
  title: x('Refresh for a new version', '刷新到新版本'),
  steps: [
    {
      caption: x(
        'A dark New version bar appears at the bottom of the page. Finish and save what you are doing first.',
        '页面底部出现深色的「有新版本」提示。请先完成并保存当前操作。',
      ),
      screen: [
        ...top,
        text('New version', '有新版本'),
        buttons(
          button('refresh', 'Refresh', '刷新'),
          button(undefined, '×', '×', 'secondary'),
        ),
      ],
      tap: 'refresh',
    },
    {
      caption: x(
        'The page reloads with the new version. Tap × instead to hide the bar for now.',
        '页面刷新后即为新版本。也可点「×」暂时隐藏提示。',
      ),
      screen: [...top, note('Updated', '已是最新版本')],
    },
  ],
});

const staffAdditions = {
  adminAttendance: [
    readyDemo('admin-ready', [adminBar, view('Attendance', '出勤')]),
    messagesDemo(
      'admin-attendance-messages',
      adminViewTop('送接', 'Drop-off and pickup'),
      'attendance',
    ),
    manyMessagesDemo('admin-many-messages', [
      adminBar,
      view('Drop-off and pickup', '送接'),
    ]),
  ],
  adminPickup: [
    messagesDemo(
      'admin-pickup-messages',
      adminViewTop('送接', 'Drop-off and pickup'),
      'pickup',
    ),
  ],
  adminFaq: [
    notifyDemo('admin-notify', [adminBar, view('Attendance', '出勤')]),
    updateDemo('admin-update', [adminBar]),
  ],
  teacherAttendance: [
    readyDemo('teacher-ready', [teacherBar, staffTabs(1)]),
    messagesDemo('teacher-attendance-messages', teacherTop(0), 'attendance'),
    manyMessagesDemo('teacher-many-messages', [teacherBar, staffTabs(0)]),
    notifyDemo('teacher-notify', [teacherBar, staffTabs(1)]),
  ],
  teacherPickup: [
    messagesDemo('teacher-pickup-messages', teacherTop(0), 'pickup'),
  ],
};

const adminOnlyBox = (checked: boolean, id?: string): DemoNode => ({
  kind: 'checks',
  items: [
    {
      text: x('Administrators only', '仅管理员可见'),
      checked,
      id,
    },
  ],
});

const parentAdditions: OperationDemoData[] = [
  {
    id: 'parent-dropoff',
    title: x(
      'Before check-in: arrival time and attendance message',
      '签到前：预计到园时间和出勤留言',
    ),
    steps: [
      {
        caption: x(
          'Before your child is checked in, choose how many minutes until you arrive. The time may show on the school display.',
          '孩子签到前，在「送园」区选择还有几分钟到园。预计时间可能显示在园内显示屏上。',
        ),
        screen: [
          parentBar,
          heading(
            'Drop-off: minutes until you arrive with Ming?',
            '送园：您还有几分钟送小明到园？',
          ),
          buttons(
            button(undefined, '5 min', '5 分钟', 'secondary'),
            button('ten', '10 min', '10 分钟', 'secondary'),
            button(undefined, '15 min', '15 分钟', 'secondary'),
          ),
        ],
        tap: 'ten',
      },
      {
        caption: x(
          'A box asks you to confirm. Tap Send; Cancel sends nothing.',
          '弹出确认框，点「确认发送」才会发送；点「取消」不发送。',
        ),
        screen: [
          parentBar,
          heading(
            'Drop-off: minutes until you arrive with Ming?',
            '送园：您还有几分钟送小明到园？',
          ),
          dialog(
            x(
              'Send: Ming arrives in about 10 min?',
              '确定发送：约 10 分钟后送小明到园吗？',
            ),
            [
              x(
                'Staff and the school display will see the estimated arrival time.',
                '老师和园内显示屏会看到预计到园时间。',
              ),
            ],
            button('confirm-ten', 'Send', '确认发送'),
            button(undefined, 'Cancel', '取消', 'secondary'),
          ),
        ],
        tap: 'confirm-ten',
      },
      {
        caption: x(
          'You can also write an attendance message of up to 20 characters, then tap Send message.',
          '也可以写一条最多 20 字的出勤留言，再点「发送留言」。',
        ),
        screen: [
          parentBar,
          text(
            'Estimated arrival sent: 8:15 AM',
            '已发送预计到园时间：8:15 AM',
          ),
          field(
            'Attendance message (optional)',
            '出勤留言（选填）',
            x('Brought medicine today', '今天带了药'),
          ),
          adminOnlyBox(false),
          buttons(button('send', 'Send message', '发送留言', 'secondary')),
        ],
        tap: 'send',
      },
      {
        caption: x(
          'The area folds and shows what you sent. Teachers and administrators can read it; other parents and the display cannot. Check-in clears it.',
          '区域收起，显示您发送的内容。老师和管理员能看到，其他家长和显示屏看不到。签到后自动清除。',
        ),
        screen: [
          parentBar,
          text('Sent: expected at 8:15 AM', '已发送：预计 8:15 AM 到园'),
          text(
            'Attendance message sent. Only teachers and administrators can read it.',
            '出勤留言已发送，仅本园老师和管理员可见。',
          ),
          ownMessage('Brought medicine today', '今天带了药'),
          buttons(
            button(undefined, 'Change', '修改', 'secondary'),
            button(undefined, 'Delete message', '删除留言', 'secondary'),
          ),
        ],
      },
      {
        caption: x(
          'If a teacher or administrator replies, the reply shows under your message. Changing or deleting the message removes the reply.',
          '老师或管理员回复后，回复显示在您的留言下方。修改或删除留言后，原回复会删除。',
        ),
        screen: [
          parentBar,
          text('Sent: expected at 8:15 AM', '已发送：预计 8:15 AM 到园'),
          text(
            'Attendance message sent. Only teachers and administrators can read it.',
            '出勤留言已发送，仅本园老师和管理员可见。',
          ),
          ownMessage('Brought medicine today', '今天带了药'),
          schoolReply('Got it, after lunch', '收到，午饭后给他吃'),
        ],
      },
    ],
  },
  {
    id: 'parent-ready',
    title: x('See that your child is ready', '查看孩子已就绪'),
    steps: [
      {
        caption: x(
          'With the bell turned on, a notification appears when staff mark your child ready. It shows no name. Tap it to open the app.',
          '打开铃铛通知后，老师标记已就绪时会弹出通知，不显示姓名。点通知打开应用。',
        ),
        screen: [
          notice(
            'Your child is ready for pickup',
            '孩子已准备好，可以来接了',
            'notice',
          ),
        ],
        tap: 'notice',
      },
      {
        caption: x(
          'The page shows which child is ready and since when.',
          '页面显示哪个孩子已就绪以及就绪时间。',
        ),
        screen: [
          parentBar,
          note(
            'Ming is ready for pickup (3:45 PM)',
            '小明已准备好，可以来接了（3:45 PM）',
          ),
          buttons(button('minutes', '10 min', '10 分钟', 'secondary')),
        ],
        tap: 'minutes',
      },
      {
        caption: x(
          'Send your arrival time as usual. Staff still verify you in person.',
          '照常发送预计到园时间。交接时工作人员仍会当面核验。',
        ),
        screen: [
          parentBar,
          row(ming, [x('Expected arrival 4:00 PM', '预计到园 4:00 PM')], 'in'),
        ],
      },
    ],
  },
  {
    id: 'parent-pickup-message',
    title: x('Leave a pickup message', '发送接领留言'),
    steps: [
      {
        caption: x(
          'After check-in, write a pickup message of up to 20 characters, such as who is coming.',
          '孩子签到后，写一条最多 20 字的接领留言，例如由谁来接。',
        ),
        screen: [
          parentBar,
          field(
            'Pickup message (optional)',
            '接领留言（选填）',
            x('Grandma will pick up', '奶奶来接'),
          ),
          adminOnlyBox(false, 'adminOnly'),
          buttons(button(undefined, 'Send message', '发送留言', 'secondary')),
        ],
        tap: 'adminOnly',
      },
      {
        caption: x(
          'Tick Administrators only to hide it from teachers, then tap Send message.',
          '勾选「仅管理员可见」可让老师看不到，再点「发送留言」。',
        ),
        screen: [
          parentBar,
          field(
            'Pickup message (optional)',
            '接领留言（选填）',
            x('Grandma will pick up', '奶奶来接'),
          ),
          adminOnlyBox(true),
          buttons(button('send', 'Send message', '发送留言', 'secondary')),
        ],
        tap: 'send',
      },
      {
        caption: x(
          'You see your message with the Administrators only tag, and can change or delete it. A message never replaces checking the pickup person in person.',
          '您会看到自己的留言和「仅管理员可见」标记，可修改或删除。留言不能代替当面核验接领人。',
        ),
        screen: [
          parentBar,
          heading('Pickup message', '接领留言'),
          ownMessage('Grandma will pick up', '奶奶来接', true),
          text(
            'Sent. Only administrators can read it.',
            '接领留言已发送，仅本园管理员可见。',
          ),
          buttons(
            button(undefined, 'Change message', '修改留言', 'secondary'),
            button(undefined, 'Delete message', '删除留言', 'secondary'),
          ),
        ],
      },
      {
        caption: x(
          'Once a teacher or administrator has read it, Read by the school, no reply yet shows below your message. It does not say who read it.',
          '老师或管理员读过后，您的留言下方显示「园方已读，暂未回复」，不显示是哪位读的。',
        ),
        screen: [
          parentBar,
          heading('Pickup message', '接领留言'),
          ownMessage('Grandma will pick up', '奶奶来接', true),
          { kind: 'seen' },
          text(
            'Sent. Only administrators can read it.',
            '接领留言已发送，仅本园管理员可见。',
          ),
          buttons(
            button(undefined, 'Change message', '修改留言', 'secondary'),
            button(undefined, 'Delete message', '删除留言', 'secondary'),
          ),
        ],
      },
      {
        caption: x(
          'When a teacher or administrator replies, the reply shows below your message instead.',
          '老师或管理员回复后，回复显示在您的留言下方，替代「园方已读」。',
        ),
        screen: [
          parentBar,
          heading('Pickup message', '接领留言'),
          ownMessage('Grandma will pick up', '奶奶来接', true),
          schoolReply('Got it, thank you', '收到，谢谢'),
        ],
      },
    ],
  },
];

const parentNotify = notifyDemo('parent-notify', [parentBar], 'parent');

const sampleNote = text(
  'Ming watered the flowers with a friend today.',
  '小明今天和同伴一起给花浇了水。',
);
const samplePost = text('Please bring a raincoat tomorrow.', '明天请带雨衣。');
const notesTab = heading('Teacher notes', '老师留言');
const announcementTab = heading('Announcements', '园所公告');
const studentSearch = button(
  'students',
  'View students',
  '查看学生',
  'secondary',
);
const pastNotes = button('past', 'Past notes', '往日留言', 'secondary');

const postAnnouncement: OperationDemoData = {
  id: 'admin-post-announcement',
  title: x('Publish an announcement', '发布园所公告'),
  steps: [
    {
      caption: x(
        'Open Announcements. Tap Add announcement to start writing.',
        '在「园所公告」点「添加园所公告」展开输入框。',
      ),
      screen: [
        adminBar,
        announcementTab,
        buttons(button('add', 'Add announcement', '添加园所公告')),
      ],
      tap: 'add',
    },
    {
      caption: x(
        'Check the text before posting. Every linked family can read it.',
        '核对内容，确认可以发给全园家长后点「发布」。',
      ),
      screen: [
        adminBar,
        field(
          'New announcement for all parents',
          '新公告（发给所有家长）',
          x('Please bring a raincoat tomorrow.', '明天请带雨衣。'),
        ),
        buttons(
          button('post', 'Post', '发布'),
          button(undefined, 'Cancel', '取消', 'secondary'),
        ),
      ],
      tap: 'post',
    },
    {
      caption: x(
        'Wait for confirmation. Open today’s post to check it or correct it.',
        '看到发布成功提示后，在今天的列表点开公告，核对或修改。',
      ),
      screen: [
        adminBar,
        note('Announcement posted.', '公告已发布。'),
        heading('Today', '今天'),
        samplePost,
        buttons(
          button(undefined, 'Change', '修改', 'secondary'),
          button(undefined, 'Delete', '删除', 'danger'),
        ),
      ],
    },
  ],
};

const writeNote: OperationDemoData = {
  id: 'teacher-write-note',
  title: x('Write a note from Attendance', '从出勤名单写老师留言'),
  steps: [
    {
      caption: x(
        'Find the child in Attendance. Check today’s count and tap Note.',
        '在「出勤」核对孩子姓名和今天已写的条数，点「写留言」。',
      ),
      screen: [
        teacherBar,
        heading('Attendance', '出勤'),
        row(ming, checkedIn('8:15 AM'), 'in'),
        buttons(
          button(undefined, 'Mark ready', '标记已就绪', 'secondary'),
          button('write', 'Note', '写留言'),
        ),
      ],
      tap: 'write',
    },
    {
      caption: x(
        'Check the name above the text. Write a short note, then tap Save.',
        '核对输入框上方的姓名，写好留言后点「保存」。',
      ),
      screen: [
        teacherBar,
        field(
          'Teacher note for Ming',
          '小明的老师留言',
          x(
            'Ming watered the flowers with a friend today.',
            '小明今天和同伴一起给花浇了水。',
          ),
        ),
        buttons(
          button('save', 'Save', '保存'),
          button(undefined, 'Cancel', '取消', 'secondary'),
        ),
      ],
      tap: 'save',
    },
    {
      caption: x(
        'Check the saved message. The child’s linked parents can now read it.',
        '看到保存成功后，孩子的关联家长就可以查看这条留言。',
      ),
      screen: [
        teacherBar,
        note('Saved. The parents can read it.', '已保存，家长可以看到。'),
        row(ming, checkedIn('8:15 AM'), 'in'),
        buttons({
          ...button(undefined, 'Note', '写留言'),
          detail: x('1 / 2', '1 / 2'),
        }),
      ],
    },
  ],
};

const findNote: OperationDemoData = {
  id: 'admin-find-note',
  title: x('Find a past note by student and teacher', '按学生和老师查往日留言'),
  steps: [
    {
      caption: x(
        'Open Teacher notes, then tap View notes.',
        '在「老师留言」点「查看留言」。',
      ),
      screen: [
        adminBar,
        notesTab,
        buttons(
          button(undefined, 'Add a note', '添加留言'),
          button('view', 'View notes', '查看留言', 'secondary'),
        ),
      ],
      tap: 'view',
    },
    {
      caption: x(
        'The list starts on today. Tap Past notes to include earlier dates.',
        '默认只显示今天，点「往日留言」查更早的日期。',
      ),
      screen: [
        adminBar,
        heading('Today', '今天'),
        buttons(
          studentSearch,
          button(undefined, 'View teachers', '查看老师', 'secondary'),
        ),
        buttons(pastNotes),
      ],
      tap: 'past',
    },
    {
      caption: x(
        'Tap View students to open the student search.',
        '点「查看学生」打开学生搜索框。',
      ),
      screen: [
        adminBar,
        heading('All past days', '全部历史日期'),
        buttons(
          studentSearch,
          button(undefined, 'View teachers', '查看老师', 'secondary'),
        ),
      ],
      tap: 'students',
    },
    {
      caption: x(
        'Type part of the name. Choose the matching student.',
        '输入部分姓名，再点选对应学生。',
      ),
      screen: [
        adminBar,
        field('Search all students', '搜索所有学生', x('Mi', '明')),
        buttons(button('child', ...ming)),
      ],
      tap: 'child',
    },
    {
      caption: x(
        'Keep the student selected and tap View teachers.',
        '保留已选学生，点「查看老师」。',
      ),
      screen: [
        adminBar,
        buttons(
          button(undefined, ...ming, 'secondary'),
          button('authors', 'View teachers', '查看老师', 'secondary'),
        ),
      ],
      tap: 'authors',
    },
    {
      caption: x(
        'Search for the author and choose a name.',
        '输入老师姓名并点选。',
      ),
      screen: [
        adminBar,
        field('Search by teacher name', '搜索老师姓名', x('Wang', '王')),
        buttons(button('choose', 'Ms. Wang', '王老师')),
      ],
      tap: 'choose',
    },
    {
      caption: x(
        'Check the filtered result. Open it to correct it. Reset filters returns to today.',
        '核对筛选结果，展开后可修改。点「重置筛选」回到今天。',
      ),
      screen: [
        adminBar,
        heading('Ming · Ms. Wang', '小明 · 王老师'),
        sampleNote,
        buttons(
          button(undefined, 'Change', '修改', 'secondary'),
          button(undefined, 'Reset filters', '重置筛选', 'secondary'),
        ),
      ],
    },
  ],
};

const readNote: OperationDemoData = {
  id: 'parent-read-note',
  title: x('Read an earlier note for one child', '查看一个孩子的往日留言'),
  steps: [
    {
      caption: x(
        'Tap Teacher notes on the home page.',
        '在首页点「老师留言」。',
      ),
      screen: [
        parentBar,
        buttons(
          button(undefined, 'Announcements', '园所公告', 'secondary'),
          button('notes', 'Teacher notes', '老师留言', 'secondary'),
          button(undefined, 'Leave', '请假', 'secondary'),
        ),
      ],
      tap: 'notes',
    },
    {
      caption: x(
        'If you have several children, select one under Child.',
        '有多个孩子时，点「孩子」下方的「所有孩子」。',
      ),
      screen: [
        parentBar,
        notesTab,
        {
          kind: 'select',
          id: 'children',
          label: x('Child', '孩子'),
          value: x('All children', '所有孩子'),
        },
      ],
      tap: 'children',
    },
    {
      caption: x('Choose a linked child.', '选择要查看的孩子。'),
      screen: [
        parentBar,
        buttons(
          button('ming', ...ming),
          button(undefined, ...hong, 'secondary'),
        ),
      ],
      tap: 'ming',
    },
    {
      caption: x(
        'Today is selected. Tap Past notes to see earlier notes for this child.',
        '默认显示今天。点「往日留言」查看这个孩子之前的留言。',
      ),
      screen: [
        parentBar,
        heading(...ming),
        text('No teacher notes today.', '今天暂无老师留言。'),
        buttons(pastNotes),
      ],
      tap: 'past',
    },
    {
      caption: x(
        'Tap the preview to read the full note.',
        '点开预览阅读全文。',
      ),
      screen: [
        parentBar,
        heading('Yesterday', '昨天'),
        buttons(
          button('open', 'Ming · Ms. Wang', '小明 · 王老师', 'secondary'),
        ),
      ],
      tap: 'open',
    },
    {
      caption: x(
        'Check the author and date. Reset filters returns to all children today.',
        '核对作者和日期。点「重置筛选」返回今天所有孩子的留言。',
      ),
      screen: [
        parentBar,
        heading('Ming · Ms. Wang', '小明 · 王老师'),
        sampleNote,
        buttons(button(undefined, 'Reset filters', '重置筛选', 'secondary')),
      ],
    },
  ],
};

/**
 * Demos for each guide section, keyed by `${guide}-${section}` (the ids the
 * user guides use).
 */
export const operationDemos: Readonly<
  Record<string, readonly OperationDemoData[]>
> = {
  'admin-board': [postAnnouncement],
  'admin-notes': [findNote],
  'teacher-notes': [writeNote],
  'parent-board': [readNote],
  'admin-attendance': [...adminAttendance, ...staffAdditions.adminAttendance],
  'admin-leave-requests': adminLeave,
  'admin-pickup': [...adminPickup, ...staffAdditions.adminPickup],
  'admin-faq': staffAdditions.adminFaq,
  'parent-message-privacy': [parentNotify],
  'parent-help': [updateDemo('parent-update', [parentBar])],
  'admin-reports': adminReports.slice(0, 1),
  'admin-report-view': adminReports.slice(1),
  'admin-students': adminStudents,
  'admin-teachers': adminTeachers,
  'admin-parents': adminParents,
  'admin-sign-in': adminSettings.filter(({ id }) => id === 'admin-password'),
  'admin-settings': adminSettings.filter(({ id }) => id !== 'admin-password'),
  ...Object.fromEntries(
    Object.entries(teacherDemos).map(([section, demos]) => [
      `teacher-${section}`,
      section === 'attendance'
        ? [...demos, ...staffAdditions.teacherAttendance]
        : section === 'pickup'
          ? [...demos, ...staffAdditions.teacherPickup]
          : demos,
    ]),
  ),
  ...Object.fromEntries(
    Object.entries(parentDemos).map(([section, demos]) => [
      `parent-${section}`,
      section === 'pickup' ? [...demos, ...parentAdditions] : demos,
    ]),
  ),
};
