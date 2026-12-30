/**
 * Wording packs (owner, 2026-12-28): the plain names and three sunflower
 * versions — v1 light and unified (the default), v2 picture-book, v3 short
 * for narrow screens. Each child is a sunflower (向日葵 / 花朵) and the school
 * its sunflower field (花田 / 花海), not seeds (owner, 2026-12-29); teachers
 * are gardeners (园丁), parents flower guardians (护花使者). Numbers (#)
 * follow the owner's list. English never changes.
 *
 * Kept plain in every pack (#45–#50): check-in and clock-out, confirming a
 * pickup, Read / Reply / Delete / Save / Cancel / Post / Edit, settings
 * fields, errors and results, and the names 向日葵幼儿园 and 向日葵园丁.
 */
export const wordings = ['plain', 'v1', 'v2', 'v3'] as const;
export type Wording = (typeof wordings)[number];
export const defaultWording: Wording = 'v1';

type Text = string | ((value: string) => string);
type Entry = { en: Text; plain: Text; v1: Text; v2?: Text; v3?: Text };

const entries = {
  // 家长端
  /** #1 */
  parentTitle: {
    en: 'Drop-off and pickup',
    plain: '送园与接园',
    v1: '花朵送接',
    v2: '花海送接',
    v3: '花田送接',
  },
  /** #2 */
  parentIntro: {
    en: 'Morning drop-off, evening pickup. Set a countdown, then tap I’m here at the school.',
    plain: '早上送园、傍晚接园都在这里。设个倒计时，到园后点「我到了」。',
    v1: '清晨追光入园，傍晚星光接园。设个倒计时，到园后点「我到了」。',
    v3: '早送晚接入口，可设倒计时，到园点「我到了」。',
  },
  /** #3, #10 */
  dropoff: { en: 'Drop-off', plain: '送园', v1: '追光入园' },
  /** #11 */
  pickup: { en: 'Pickup', plain: '接园', v1: '星光接园' },
  /** #4 */
  parentBoard: {
    en: 'Sunflower news',
    plain: '家园信息与请假',
    v1: '花田动态',
    v2: '花海动态',
  },
  parentBoardCollapse: {
    en: 'Collapse sunflower news',
    plain: '收起家园信息与请假',
    v1: '收起花田动态',
    v2: '收起花海动态',
  },
  parentBoardExpand: {
    en: 'Expand sunflower news',
    plain: '展开家园信息与请假',
    v1: '展开花田动态',
    v2: '展开花海动态',
  },
  /** #18 */
  pickupCountdown: {
    en: 'Pickup countdown',
    plain: '接领倒计时',
    v1: '星光倒计时',
    v2: '追光返程计时',
    v3: '离园计时',
  },
  /** #19 */
  imHere: {
    en: 'I’m here',
    plain: '我到了',
    v1: '向日葵到啦',
    v2: '叮！向日葵报到啦',
    v3: '我到啦',
  },
  /** #20 */
  dropoffMessage: {
    en: 'Attendance message',
    plain: '出勤留言',
    v1: '入园叮嘱',
    v2: '早晨悄悄话',
  },
  sendDropoffMessage: {
    en: 'Send message',
    plain: '发送留言',
    v1: '发叮嘱',
    v2: '召唤小蜜蜂',
  },
  /** #21 */
  pickupMessage: {
    en: 'Pickup message',
    plain: '接领留言',
    v1: '接娃叮嘱',
    v2: '晚间小叮嘱',
  },
  /** #22 */
  askLeave: {
    en: 'Ask for leave',
    plain: '申请请假',
    v1: '报备请假',
    v2: '今天在家充电',
    v3: '写假条',
  },
  myLeave: {
    en: 'My requests',
    plain: '我的请假申请',
    v1: '我的请假条',
    v2: '我的小憩记录',
    v3: '我的假条',
  },
  /** #23 */
  profile: {
    en: 'Profile',
    plain: '个人资料',
    v1: '护花档案',
    v2: '护花人小档案',
    v3: '我的资料',
  },
  /** #24 */
  waitingLink: {
    en: 'Waiting for the school to link children',
    plain: '等待园方关联孩子',
    v1: '等待认领向日葵',
    v2: '等待绑定向日葵',
    v3: '待绑向日葵',
  },
  requestLink: {
    en: 'Request a child link',
    plain: '申请关联孩子',
    v1: '认领向日葵',
    v2: '寻找我的向日葵',
    v3: '绑定向日葵',
  },
  /** #25 */
  parentSignIn: {
    en: 'Parent sign-in',
    plain: '家长登录',
    v1: '护花使者登录',
    v2: '回到向日葵花海',
    v3: '家长入园',
  },

  // 老师端
  /** #26 */
  unreadDropoffMessages: {
    en: 'Unread attendance messages',
    plain: '待读出勤留言',
    v1: '待读叮嘱',
    v2: '待读早安叮嘱',
  },
  expectedDropoffs: {
    en: 'Expected this morning',
    plain: '今天预计到园',
    v1: '今日待入园',
    v2: '今日待绽放',
    v3: '待入园',
  },
  offList: {
    en: 'Not on today’s list',
    plain: '今日名单外',
    v1: '临时报到',
    v2: '今日惊喜嘉宾',
    v3: '临时入园',
  },
  /** #27 */
  pickupQueue: {
    en: 'Pickup queue',
    plain: '接领队列',
    v1: '接娃队列',
    v2: '接娃小分队',
    v3: '接娃队',
  },
  pickupArrived: {
    en: 'Pickup arrived',
    plain: '接领人已到园',
    v1: '家人已到',
    v2: '家人已在花门口',
  },
  pickupExpected: {
    en: 'Expected pickups',
    plain: '预计接领',
    v1: '预计离园',
    v2: '即将出发回家',
    v3: '待离园',
  },
  unreadPickupMessages: {
    en: 'Unread pickup messages',
    plain: '待读接领留言',
    v1: '待读接娃叮嘱',
    v2: '待读晚安叮嘱',
    v3: '接娃叮嘱',
  },
  /** #28 */
  markReady: {
    en: 'Mark ready',
    plain: '标记已就绪',
    v1: '已准备好出发',
    v2: '背好小书包啦',
    v3: '已备好',
  },
  /** #29 */
  filterWaiting: {
    en: 'Awaiting clock-in',
    plain: '等待签到',
    v1: '等入园',
    v2: '盼阳光',
    v3: '待来',
  },
  filterCheckedIn: {
    en: 'Checked in',
    plain: '已签到',
    v1: '已入园',
    v2: '沐光中',
    v3: '在园',
  },
  filterClockedOut: {
    en: 'Clocked out',
    plain: '已签退',
    v1: '已离园',
    v2: '已归巢',
    v3: '已走',
  },
  filterLeave: { en: 'On leave', plain: '请假', v1: '请假', v2: '歇一歇' },
  /** #30 */
  todayAttendance: {
    en: 'Today’s attendance',
    plain: '今日出勤',
    v1: '今日花朵点名',
    v2: '今日阳光点名册',
    v3: '今日点名',
  },
  /** #31 */
  programRoster: {
    en: 'Weekend / holiday attendance list',
    plain: '周末班 / 假期班出勤名单',
    v1: '周末阳光班 / 假期打卡册',
    v2: '假日阳光屋',
    v3: '假日班',
  },
  /** #32 */
  teacherApplication: {
    en: 'Teacher application',
    plain: '教师申请',
    v1: '园丁报到',
    v2: '加入追光园丁',
    v3: '园丁申请',
  },
  applyTeacher: {
    en: 'Apply for teacher access',
    plain: '申请教师账号',
    v1: '申请成为园丁',
    v2: '申请园丁工牌',
    v3: '园丁申请',
  },

  // 管理员端
  /** #33 */
  adminTitle: {
    en: 'School administration',
    plain: '园所管理',
    v1: '花田总管',
    v2: '花海守望人',
    v3: '花田管理',
  },
  /** #33: keeps 管理员 in sight beside the playful title. */
  adminRoleHint: {
    en: '',
    plain: '',
    v1: '首席园丁 · 管理员',
    v2: '花海馆长 · 管理员',
    v3: '园丁长 · 管理员',
  },
  /** #9, #34, #44 */
  attendance: {
    en: 'Attendance',
    plain: '出勤',
    v1: '向日葵打卡',
    v2: '阳光足迹',
    v3: '花朵出勤',
  },
  /** #35 */
  leaveRequests: {
    en: 'Leave requests',
    plain: '请假消息',
    v1: '请假小纸条',
    v2: '歇一歇通知',
    v3: '请假单',
  },
  /** #36 */
  schoolSettings: {
    en: 'School settings',
    plain: '园所设置',
    v1: '花田设置',
    v2: '花海规矩',
    v3: '园所设置',
  },
  /** #37 */
  teachers: {
    en: 'Teachers',
    plain: '教师名单',
    v1: '园丁名册',
    v2: '园丁团队',
    v3: '园丁名单',
  },
  /** #38 */
  students: {
    en: 'Students',
    plain: '学生名册',
    v1: '向日葵名册',
    v2: '向日葵花册',
  },
  /** #39 */
  pendingParents: {
    en: 'Pending parents',
    plain: '待关联家长',
    v1: '待认领家长',
    v2: '待匹配护花人',
    v3: '待绑定',
  },
  linkedParents: {
    en: 'Linked parents',
    plain: '已关联家长',
    v1: '已认领家长',
    v2: '已匹配护花人',
    v3: '已绑定',
  },
  /** #40 */
  reports: {
    en: 'Reports',
    plain: '出勤报表',
    v1: '追光报表',
    v2: '绽放能量表',
    v3: '出勤统计',
  },
  dailyRecords: {
    en: 'Attendance history',
    plain: '每日签到记录',
    v1: '每日打卡',
    v2: '每日露珠',
    v3: '日记录',
  },
  monthlySummary: {
    en: 'Monthly attendance',
    plain: '月度出勤总结',
    v1: '月度小结',
    v2: '月度成长',
    v3: '月总结',
  },
  studentChart: {
    en: 'Attendance by student',
    plain: '学生出勤柱状图',
    v1: '出勤柱状图',
    v2: '能量柱状图',
    v3: '趋势图',
  },
  /** #41 */
  activityLog: {
    en: 'Activity log',
    plain: '操作记录',
    v1: '园丁日志',
    v2: '花海大事记',
  },
  /** #42 */
  todo: {
    en: 'Waiting for you',
    plain: '待处理',
    v1: '待办事项',
    v2: '今日待浇水',
    v3: '待办',
  },
  /** #43 */
  printLinks: {
    en: 'Print role links',
    plain: '打印各端入口',
    v1: '打印入口码',
    v2: '打印魔法传送门',
    v3: '入口码',
  },
  guide: {
    en: 'Guide',
    plain: '使用手册',
    v1: '护花指南',
    v2: '葵园小百科',
    v3: '使用手册',
  },

  // 电视显示屏 #44
  tvAttendance: {
    en: 'Attendance',
    plain: '出勤',
    v1: '向日葵打卡',
    v2: '今日沐光榜',
    v3: '在园情况',
  },
  tvArrived: {
    en: 'Pickup arrived',
    plain: '接领人已到园',
    v1: '家人已到园',
    v2: '家人已在花门口',
    v3: '家人已到',
  },
  tvCountdown: {
    en: 'Pickup countdown',
    plain: '接领倒计时',
    v1: '归巢倒计时',
    v2: '回家倒计时',
    v3: '离园计时',
  },

  // 共享
  /** #8 */
  sendPickupTab: {
    en: 'Drop-off and pickup',
    plain: '送接',
    v1: '花朵送接',
    v2: '花海送接',
    v3: '花田送接',
  },
  /** #5, #16 */
  announcements: { en: 'Announcements', plain: '园所公告', v1: '向阳播报' },
  /** The teacher tab is shorter in plain wording. */
  announcementsTab: { en: 'Notices', plain: '公告', v1: '向阳播报' },
  addAnnouncement: {
    en: 'Add announcement',
    plain: '添加园所公告',
    v1: '添加向阳播报',
    v3: '添加公告',
  },
  /** #6, #17 */
  notes: {
    en: 'Teacher notes',
    plain: '老师留言',
    v1: '园丁传信',
    v2: '园丁悄悄话',
  },
  /** The short word: 写传信, 查看传信, 传信已满, 共 N 条传信. */
  noteWord: { en: 'note', plain: '留言', v1: '传信', v2: '悄悄话' },
  /** #7 */
  leave: { en: 'Leave', plain: '请假', v1: '向日葵请假', v3: '请假' },
  leaveToday: {
    en: 'On leave today',
    plain: '今日请假',
    v1: '今日请假',
  },
  /** #12 */
  newNote: {
    en: 'New teacher note',
    plain: '写老师留言',
    v1: '派蜜蜂送信',
    v3: '写传信',
  },
  /** #13 */
  addNote: {
    en: 'Add a note',
    plain: '添加留言',
    v1: '写传信',
    v2: '写悄悄话',
  },
  /** #14 */
  noteFor: {
    en: (name) => `Teacher note for ${name}`,
    plain: (name) => `${name}的老师留言`,
    v1: (name) => `给${name}向日葵的悄悄话`,
    v3: (name) => `给${name}留言`,
  },
} satisfies Record<string, Entry>;

export type WordKey = keyof typeof entries;

/** Section emoji, shown with v1 and v2 only. */
export const wordEmoji: Partial<Record<WordKey, string>> = {
  parentTitle: '🌻',
  dropoff: '☀️',
  pickup: '🌙',
  announcements: '📢',
  notes: '💌',
  leaveToday: '🍃',
  newNote: '🐝',
};

export function wordText(
  key: WordKey,
  locale: 'en' | 'zh-CN',
  wording: Wording,
  value = '',
) {
  const entry: Entry = entries[key];
  const text =
    locale === 'en'
      ? entry.en
      : wording === 'plain'
        ? entry.plain
        : (entry[wording] ?? entry.v1);
  return typeof text === 'function' ? text(value) : text;
}
