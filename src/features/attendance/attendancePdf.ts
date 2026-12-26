import { PDFDocument, PageSizes } from 'pdf-lib';
import type { Locale } from '../../app/locale';
import {
  monthStart,
  shownAttendanceKinds,
  type MonthlyAttendanceReport,
  type PlannedAttendanceKind,
} from './attendanceReport';
import type { StudentPeriodSummary } from './periodReport';

const [pageWidth, pageHeight] = PageSizes.A4;
const margin = 42;
const contentWidth = pageWidth - 2 * margin;
const right = pageWidth - margin;
const scale = 2;

const copy = {
  en: {
    title: 'Monthly attendance',
    tableTitle: 'Daily attendance table',
    chartTitle: 'Attendance by student',
    siteTime: 'Los Angeles school dates',
    date: 'School date',
    checkedIn: 'Students checked in',
    missing: '- means no record is available in this preview session.',
    tracked: (count: number) =>
      `${count} ${count === 1 ? 'day' : 'days'} tracked this month`,
    days: (count: number) => `${count} ${count === 1 ? 'day' : 'days'}`,
    attended: (count: number) =>
      `Attended ${count} ${count === 1 ? 'day' : 'days'}`,
    ofDays: (count: number, total: number) =>
      `${count} / ${total} ${total === 1 ? 'day' : 'days'}`,
    classDays: (group: 'regular' | 'weekend', days: number, holidays: number) =>
      `${group === 'weekend' ? 'Weekend program' : 'Regular'} days this month (holidays excluded): ${days}` +
      (holidays > 0 ? ` · holidays: ${holidays}` : ''),
    kind: {
      regular: 'Regular',
      weekend: 'Weekend',
      holiday: 'Holiday',
    },
    group: { regular: 'Regular program', weekend: 'Weekend program' },
    students: (count: number) =>
      `${count} ${count === 1 ? 'student' : 'students'}`,
    empty: 'No students in the roster.',
    page: (page: number) => `Page ${page}`,
    student: {
      title: 'Student attendance',
      summary: 'Monthly summary',
      days: 'Days',
      status: 'Status',
      checkIn: 'Check-in',
      clockOut: 'Clock-out',
      absent: (count: number) =>
        `Absent ${count} ${count === 1 ? 'day' : 'days'}`,
      leave: (count: number) =>
        `On leave ${count} ${count === 1 ? 'day' : 'days'}`,
      absentOn: 'Absent on',
      leaveOn: 'On leave',
      none: 'None',
      state: { present: 'Attended', absent: 'Absent', leave: 'On leave' },
      kindTag: { regular: 'Regular', weekend: 'Weekend', holiday: 'Holiday' },
      group: { regular: 'Regular program', weekend: 'Weekend program' },
      noDays: 'No attendance, absence or leave recorded this month.',
      note: 'Absences count saved school days on which the student was expected and did not check in.',
    },
  },
  'zh-CN': {
    title: '月度出勤总结',
    tableTitle: '每日签到表',
    chartTitle: '学生出勤柱状图',
    siteTime: '洛杉矶园所日期',
    date: '园所日期',
    checkedIn: '签到人数',
    missing: '- 表示本次演示没有该日记录。',
    tracked: (count: number) => `本月已统计 ${count} 天`,
    days: (count: number) => `${count} 天`,
    attended: (count: number) => `出勤 ${count} 天`,
    ofDays: (count: number, total: number) => `${count} / ${total} 天`,
    classDays: (group: 'regular' | 'weekend', days: number, holidays: number) =>
      `本月${group === 'weekend' ? '周末班日' : '常规日（不含假期）'} ${days} 天` +
      (holidays > 0 ? ` · 假期日 ${holidays} 天` : ''),
    kind: { regular: '常规出勤', weekend: '周末出勤', holiday: '假期出勤' },
    group: { regular: '常规班统计', weekend: '周末班统计' },
    students: (count: number) => `${count} 人`,
    empty: '学生名册暂无记录。',
    page: (page: number) => `第 ${page} 页`,
    student: {
      title: '学员月度出勤',
      summary: '本月统计',
      days: '日期明细',
      status: '状态',
      checkIn: '签到',
      clockOut: '签退',
      absent: (count: number) => `缺席 ${count} 天`,
      leave: (count: number) => `请假 ${count} 天`,
      absentOn: '缺席日期',
      leaveOn: '请假日期',
      none: '无',
      state: { present: '出勤', absent: '缺席', leave: '请假' },
      kindTag: { regular: '常规', weekend: '周末', holiday: '假期' },
      group: { regular: '常规班', weekend: '周末班' },
      noDays: '本月没有出勤、缺席或请假记录。',
      note: '缺席指已保存的园所日中，学员应到而未签到的日期。',
    },
  },
};

const formatMonth = (locale: Locale, month: string) =>
  new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(monthStart(month));

// Draws report pages on a canvas and adds each one to the PDF as an image.
async function createPdfPages(
  locale: Locale,
  docTitle: string,
  // Text the pages draw: Chinese faces load per character range.
  preload = '',
) {
  const labels = copy[locale];
  const language = locale === 'en' ? 'en-US' : locale;
  const styles = getComputedStyle(document.documentElement);
  const theme = (name: string) => styles.getPropertyValue(name).trim();
  const fontFamily = theme('--font-interface');
  const headingFamily =
    locale === 'zh-CN' ? theme('--font-display-chinese') : fontFamily;
  const palette = {
    ink: theme('--ink'),
    muted: theme('--muted'),
    green: theme('--green'),
    border: theme('--border'),
    yellow: theme('--yellow'),
    pollen: theme('--pollen'),
    stripe: theme('--field'),
    dayTrack: theme('--attendance-bar-track'),
    bar: {
      regular: theme('--attendance-bar-regular'),
      weekend: theme('--attendance-bar-weekend'),
      holiday: theme('--attendance-bar-holiday'),
      leave: theme('--attendance-bar-leave'),
    },
    kind: {
      regular: theme('--attendance-plan-regular'),
      weekend: theme('--attendance-plan-weekend'),
      holiday: theme('--attendance-plan-holiday'),
    },
  };
  const dateFormat = new Intl.DateTimeFormat(language, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  const formatDate = (date: string) =>
    dateFormat.format(new Date(`${date}T00:00:00Z`));
  // A date without its weekday, for leave lists (owner, 2026-12-26).
  const dayFormat = new Intl.DateTimeFormat(language, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  const formatDay = (date: string) =>
    dayFormat.format(new Date(`${date}T00:00:00Z`));
  const pdf = await PDFDocument.create();
  pdf.setTitle(docTitle);
  pdf.setAuthor('Sunflower Connect');
  pdf.setLanguage(language);

  // Canvas keeps student names and report labels legible in both languages using device fonts.
  // Load the heading and body faces before drawing, so the first pages
  // do not fall back to another font.
  await Promise.all(
    [
      `400 28px ${headingFamily}`,
      `400 12px ${fontFamily}`,
      `800 12px ${fontFamily}`,
    ].map((font) =>
      document.fonts
        ?.load(font, `${docTitle}${preload}`)
        .catch(() => undefined),
    ),
  );
  await document.fonts?.ready;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(pageWidth * scale);
  canvas.height = Math.ceil(pageHeight * scale);
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('Attendance PDF requires a canvas context.');
  const ctx = context;
  ctx.scale(canvas.width / pageWidth, canvas.height / pageHeight);
  ctx.textBaseline = 'middle';

  function fill(
    color: string,
    x: number,
    y: number,
    width: number,
    height: number,
  ) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, width, height);
  }

  function text(
    value: string,
    x: number,
    y: number,
    size: number,
    options: {
      bold?: boolean;
      heading?: boolean;
      color?: string;
      align?: 'left' | 'right';
    } = {},
  ) {
    const family = options.heading ? headingFamily : fontFamily;
    const weight =
      options.bold && !(options.heading && locale === 'zh-CN') ? 800 : 400;
    ctx.font = `${weight} ${size}px ${family}`;
    ctx.fillStyle = options.color ?? palette.ink;
    ctx.textAlign = options.align ?? 'left';
    ctx.fillText(value, x, y);
  }

  function startPage(title: string, subtitle: string, section: string) {
    fill('#fff', 0, 0, pageWidth, pageHeight);
    fill(palette.yellow, margin, 40, 45, 4);
    text('Sunflower Connect', margin, 62, 12, {
      bold: true,
      color: palette.green,
    });
    text(title, margin, 93, 27, { bold: true, heading: true });
    text(subtitle, margin, 123, 16, { color: palette.muted });
    fill(palette.border, margin, 143, contentWidth, 1);
    text(section, margin, 163, 17, { bold: true, heading: true });
    fill(palette.border, margin, pageHeight - 47, contentWidth, 1);
    text(labels.siteTime, margin, pageHeight - 33, 10, {
      color: palette.muted,
    });
    text(labels.page(pdf.getPageCount() + 1), right, pageHeight - 33, 10, {
      color: palette.muted,
      align: 'right',
    });
  }

  async function savePage() {
    const png = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Unable to render the attendance report.'));
      }, 'image/png');
    });
    const image = await pdf.embedPng(await png.arrayBuffer());
    pdf
      .addPage(PageSizes.A4)
      .drawImage(image, { x: 0, y: 0, width: pageWidth, height: pageHeight });
  }

  async function finish() {
    return new Blob([new Uint8Array(await pdf.save())], {
      type: 'application/pdf',
    });
  }

  return {
    ctx,
    fontFamily,
    palette,
    fill,
    text,
    startPage,
    savePage,
    finish,
    formatDate,
    formatDay,
  };
}

// One table page and chart pages per month, in the order given.
export async function buildAttendancePdf(
  input: MonthlyAttendanceReport | MonthlyAttendanceReport[],
  locale: Locale,
) {
  const reports = Array.isArray(input) ? input : [input];
  if (reports.length === 0) throw new Error('No month to export.');
  const labels = copy[locale];
  const firstLabel = formatMonth(locale, reports[0].month);
  const lastLabel = formatMonth(locale, reports[reports.length - 1].month);
  const {
    ctx,
    fontFamily,
    palette,
    fill,
    text,
    startPage: startTitledPage,
    savePage,
    finish,
    formatDate,
  } = await createPdfPages(
    locale,
    reports.length === 1
      ? `${labels.title} ${firstLabel}`
      : `${labels.title} ${firstLabel} – ${lastLabel}`,
    JSON.stringify(labels),
  );
  let monthLabel = firstLabel;
  const startPage = (section: string) =>
    startTitledPage(labels.title, monthLabel, section);

  for (const report of reports) {
    monthLabel = formatMonth(locale, report.month);
    startPage(labels.tableTitle);
    fill(palette.pollen, margin, 184, contentWidth, 25);
    text(labels.date, margin + 11, 197, 12, { bold: true });
    text(labels.checkedIn, right - 11, 197, 12, { bold: true, align: 'right' });
    const dates = report.dates.filter(({ date }) => date <= report.today);
    let tableY = 209;
    dates.forEach(({ date, count }, index) => {
      if (index % 2 === 1)
        fill(palette.stripe, margin, tableY, contentWidth, 17);
      text(formatDate(date), margin + 11, tableY + 9, 11.5);
      text(
        count === undefined ? '-' : String(count),
        right - 11,
        tableY + 9,
        11.5,
        { align: 'right' },
      );
      tableY += 17;
    });
    if (dates.some(({ count }) => count === undefined)) {
      text(labels.missing, margin, tableY + 15, 10.5, { color: palette.muted });
    }
    await savePage();

    // Regular and weekend students each get their own chart pages, like the
    // groups on screen; without enrollments there is a single list.
    const sections = report.byProgram
      ? (['regular', 'weekend'] as const)
          .map((group) => ({
            group: group as 'regular' | 'weekend' | undefined,
            students: report.chartStudents.filter(
              (student) => student.group === group,
            ),
          }))
          .filter(({ students }) => students.length > 0)
      : [{ group: undefined, students: report.chartStudents }];
    if (sections.length === 0)
      sections.push({ group: undefined, students: [] });

    for (const section of sections) {
      const startChartPage = () => {
        startPage(
          section.group
            ? `${labels.chartTitle} · ${labels.group[section.group]}`
            : labels.chartTitle,
        );
        // Each class is measured against its own days in the whole month.
        text(
          section.group
            ? labels.classDays(
                section.group,
                report.kindDays[section.group],
                report.kindDays.holiday,
              )
            : labels.tracked(report.recordedDays),
          margin,
          188,
          12,
          { color: palette.muted },
        );
        if (section.group)
          text(labels.students(section.students.length), right, 188, 12, {
            color: palette.muted,
            align: 'right',
          });
        return 221;
      };

      let chartY = startChartPage();
      if (section.students.length === 0) text(labels.empty, margin, chartY, 12);

      for (const {
        name,
        count,
        group,
        attended,
        kindDays,
      } of section.students) {
        const kinds = shownAttendanceKinds(group, attended);
        ctx.font = `800 13px ${fontFamily}`;
        const lines = wrapName(ctx, name, contentWidth - 82);
        const rowHeight = lines.length * 17 + kinds.length * 15 + 10;
        if (chartY + rowHeight > pageHeight - 53) {
          await savePage();
          chartY = startChartPage();
        }

        lines.forEach((line, index) =>
          text(line, margin, chartY + index * 17, 13, { bold: true }),
        );
        text(labels.attended(count), right, chartY, 12, {
          bold: true,
          color: palette.green,
          align: 'right',
        });
        const labelWidth = 92;
        const trackWidth = contentWidth - labelWidth;
        kinds.forEach((kind, index) => {
          const rowY = chartY + lines.length * 17 + index * 15;
          text(
            `${labels.kind[kind]} ${labels.ofDays(attended[kind], kindDays[kind])}`,
            margin,
            rowY,
            10,
            { color: palette.muted },
          );
          fill(palette.dayTrack, margin + labelWidth, rowY - 3, trackWidth, 6);
          fill(
            palette.bar[kind],
            margin + labelWidth,
            rowY - 3,
            Math.min(1, attended[kind] / Math.max(1, kindDays[kind])) *
              trackWidth,
            6,
          );
        });
        chartY += rowHeight;
      }
      await savePage();
    }
  }
  return finish();
}

export type StudentAttendanceDay = {
  date: string;
  kind: PlannedAttendanceKind;
  status: 'present' | 'absent' | 'leave';
  /** Times already formatted for the school's time zone; a missing clock-out
   * is passed as its own wording. */
  checkIn?: string;
  checkOut?: string;
};

export type StudentAttendanceSummary = {
  name: string;
  month: string;
  /** The class the student is counted in, when programs are known. */
  group?: 'regular' | 'weekend';
  count: number;
  kinds: PlannedAttendanceKind[];
  attended: Record<PlannedAttendanceKind, number>;
  kindDays: Record<PlannedAttendanceKind, number>;
  absent: string[];
  leave: string[];
  days: StudentAttendanceDay[];
};

// One student's month: totals by type of day, absent and leave dates, and
// every attended, absent or leave day with its times.
export async function buildStudentAttendancePdf(
  student: StudentAttendanceSummary,
  locale: Locale,
) {
  const labels = copy[locale];
  const words = labels.student;
  const monthLabel = formatMonth(locale, student.month);
  const {
    ctx,
    fontFamily,
    palette,
    fill,
    text,
    startPage,
    savePage,
    finish,
    formatDate,
    formatDay,
  } = await createPdfPages(
    locale,
    `${words.title} ${student.name} ${monthLabel}`,
    JSON.stringify(labels),
  );
  const subtitle = student.group
    ? `${student.name} · ${words.group[student.group]} · ${monthLabel}`
    : `${student.name} · ${monthLabel}`;
  const pageBottom = pageHeight - 53;

  startPage(words.title, subtitle, words.summary);
  let y = 192;
  text(labels.attended(student.count), margin, y, 15, {
    bold: true,
    color: palette.green,
  });
  text(words.absent(student.absent.length), margin + 170, y, 15, {
    bold: true,
    color: palette.kind.holiday,
  });
  if (student.leave.length > 0)
    text(words.leave(student.leave.length), margin + 340, y, 15, {
      bold: true,
      color: palette.bar.leave,
    });
  y += 24;
  const labelWidth = 120;
  const trackWidth = contentWidth - labelWidth;
  for (const kind of student.kinds) {
    text(
      `${labels.kind[kind]} ${labels.ofDays(student.attended[kind], student.kindDays[kind])}`,
      margin,
      y,
      11,
      { color: palette.muted },
    );
    fill(palette.dayTrack, margin + labelWidth, y - 4, trackWidth, 8);
    fill(
      palette.bar[kind],
      margin + labelWidth,
      y - 4,
      Math.min(
        1,
        student.attended[kind] / Math.max(1, student.kindDays[kind]),
      ) * trackWidth,
      8,
    );
    y += 20;
  }

  // Absent and leave dates, wrapped across lines.
  ctx.font = `400 11px ${fontFamily}`;
  for (const [label, dates] of [
    [words.absentOn, student.absent],
    [words.leaveOn, student.leave],
  ] as const) {
    if (label === words.leaveOn && dates.length === 0) continue;
    y += 6;
    text(label, margin, y, 12, { bold: true });
    const lines =
      dates.length > 0
        ? wrapItems(
            ctx,
            dates.map(label === words.leaveOn ? formatDay : formatDate),
            '、',
            contentWidth - labelWidth,
          )
        : [words.none];
    lines.forEach((line, index) =>
      text(line, margin + labelWidth, y + index * 16, 11),
    );
    y += lines.length * 16 + 2;
  }
  text(words.note, margin, y + 6, 9.5, { color: palette.muted });
  y += 30;

  // Daily table: date, type of day, status, check-in and clock-out.
  const columns = [margin + 11, margin + 150, margin + 230, margin + 320];
  const tableHeader = () => {
    fill(palette.pollen, margin, y, contentWidth, 25);
    text(labels.date, columns[0], y + 13, 12, { bold: true });
    text(words.status, columns[1], y + 13, 12, { bold: true });
    text(words.checkIn, columns[2], y + 13, 12, { bold: true });
    text(words.clockOut, columns[3], y + 13, 12, { bold: true });
    y += 25;
  };
  text(words.days, margin, y, 14, { bold: true, heading: true });
  y += 14;
  if (student.days.length === 0) {
    text(words.noDays, margin, y + 10, 12);
  } else {
    tableHeader();
    for (const [index, day] of student.days.entries()) {
      if (y + 18 > pageBottom) {
        await savePage();
        startPage(words.title, subtitle, words.days);
        y = 184;
        tableHeader();
      }
      if (index % 2 === 1) fill(palette.stripe, margin, y, contentWidth, 18);
      fill(palette.kind[day.kind], margin + 3, y + 4, 3, 10);
      text(
        `${formatDate(day.date)} · ${words.kindTag[day.kind]}`,
        columns[0],
        y + 9,
        11,
      );
      text(words.state[day.status], columns[1], y + 9, 11, {
        bold: day.status !== 'present',
        color:
          day.status === 'absent'
            ? palette.kind.holiday
            : day.status === 'leave'
              ? palette.bar.leave
              : palette.ink,
      });
      if (day.status === 'present') {
        text(day.checkIn ?? '—', columns[2], y + 9, 11);
        text(day.checkOut ?? '—', columns[3], y + 9, 11);
      }
      y += 18;
    }
  }
  await savePage();
  return finish();
}

function wrapName(
  ctx: CanvasRenderingContext2D,
  name: string,
  maxWidth: number,
) {
  const lines: string[] = [];
  let line = '';
  for (const part of name) {
    // A comma or full stop never starts a line.
    if (
      line &&
      !'、，。,.)）'.includes(part) &&
      ctx.measureText(line + part).width > maxWidth
    ) {
      lines.push(line.trimEnd());
      line = part.trimStart();
    } else {
      line += part;
    }
  }
  lines.push(line);
  return lines;
}

/** Wraps a list so each item (a date) stays whole on one line. */
function wrapItems(
  ctx: CanvasRenderingContext2D,
  items: readonly string[],
  separator: string,
  maxWidth: number,
) {
  const lines: string[] = [];
  let line = '';
  items.forEach((item, index) => {
    const part = index < items.length - 1 ? item + separator : item;
    if (line && ctx.measureText(line + part).width > maxWidth) {
      lines.push(line);
      line = part;
    } else line += part;
  });
  lines.push(line);
  return lines;
}

const yearCopy = {
  en: {
    title: 'Term attendance',
    cover: 'Summary',
    student: 'Monthly attendance',
    students: (count: number) =>
      `${count} ${count === 1 ? 'student' : 'students'}`,
    period: (start: string, end: string) => `${start} – ${end}`,
    month: 'Month',
    columns: ['Expected', 'Regular', 'Weekend', 'Holiday', 'Absent', 'Leave'],
    chart: 'Attendance chart',
    chartAll: 'Attendance by student',
    legend: (group: string) =>
      `Bar length = expected ${group} days. Filled: attended · purple: leave · empty: absent.`,
    groupDays: { regular: 'regular-class', weekend: 'weekend-class' },
    barLabel: (present: number, expected: number) =>
      `${present} / ${expected} days`,
    total: 'Total',
    absentOn: 'Absent on',
    leaveOn: 'On leave',
    none: 'None',
    left: 'No longer enrolled',
    group: { regular: 'Regular program', weekend: 'Weekend program' },
    note: 'Expected: saved school days on which the student was expected — regular days for the regular class, weekend program days for the weekend class, plus any day lists the student was on. Days attended by type of day: regular days, weekend program days and holiday (closure or holiday program) days. Absences count saved school days on which the student was expected and did not check in. Made on this device; keep it private.',
    empty: 'No students in this period.',
  },
  'zh-CN': {
    title: '周期出勤报表',
    cover: '全部学员合计',
    student: '每月出勤',
    students: (count: number) => `${count} 名学员`,
    period: (start: string, end: string) => `${start} 至 ${end}`,
    month: '月份',
    columns: ['应出勤', '常规出勤', '周末班', '假期班', '缺席', '请假'],
    chart: '出勤柱状图',
    chartAll: '学员出勤柱状图',
    legend: (group: string) =>
      `柱长为${group}应出勤天数。实色：出勤 · 紫色：请假 · 空白：缺席。`,
    groupDays: { regular: '常规班', weekend: '周末班' },
    barLabel: (present: number, expected: number) =>
      `出勤 ${present} / 应出勤 ${expected} 天`,
    total: '合计',
    absentOn: '缺席日期',
    leaveOn: '请假日期',
    none: '无',
    left: '已不在读',
    group: { regular: '常规班', weekend: '周末班' },
    note: '应出勤：已保存的园所日中学员应到的天数，常规班按常规日、周末班按周末班日，并包括学员被加入当日名单的日子。出勤按日期类型统计：常规日、周末班日、假期日（闭园日或假期班）。缺席指已保存的园所日中，学员应到而未签到的日期。文件只在本设备生成，请妥善保管。',
    empty: '这段时间没有学员。',
  },
};

const yearKeys = [
  'expected',
  'regular',
  'weekend',
  'holiday',
  'absent',
  'leave',
] as const;

/**
 * The export before a new term: a summary page, then one page per student
 * with each month of the period, totals and the absent and leave dates.
 */
export async function buildPeriodPdf(
  students: StudentPeriodSummary[],
  {
    schoolName,
    startDate,
    endDate,
  }: { schoolName: string; startDate: string; endDate: string },
  locale: Locale,
) {
  const words = yearCopy[locale];
  const {
    ctx,
    fontFamily,
    palette,
    fill,
    text,
    startPage,
    savePage,
    finish,
    formatDate,
    formatDay,
  } = await createPdfPages(
    locale,
    `${words.title} ${schoolName} ${startDate}–${endDate}`,
    JSON.stringify(words) + students.map(({ name }) => name).join(''),
  );
  const subtitle = `${schoolName} · ${words.period(startDate, endDate)}`;
  const pageBottom = pageHeight - 53;
  const columns = [
    margin + 11,
    margin + 160,
    margin + 218,
    margin + 276,
    margin + 334,
    margin + 392,
    margin + 450,
  ];
  const monthName = (value: string) => {
    const [year, month] = value.split('-');
    return locale === 'zh-CN'
      ? `${year}年${Number(month)}月`
      : new Date(`${value}-01T00:00:00Z`).toLocaleDateString('en-US', {
          month: 'short',
          year: 'numeric',
          timeZone: 'UTC',
        });
  };
  /**
   * Stacked bars: the track is as long as the expected days (scaled to the
   * longest), filled with attended days, then leave; what stays empty is
   * absence. Starts a new page when the rows run out.
   */
  async function bars(
    title: string,
    legend: string,
    rows: {
      label: string;
      counts: StudentPeriodSummary['totals'];
      group?: 'regular' | 'weekend';
    }[],
    pageTitle: string,
  ) {
    const rowHeight = 17;
    const labelWidth = 120;
    const countWidth = 128;
    const trackWidth = contentWidth - labelWidth - countWidth - 8;
    const longest = Math.max(1, ...rows.map(({ counts }) => counts.expected));
    if (y + 60 > pageBottom) {
      await savePage();
      startPage(words.title, subtitle, pageTitle);
      y = 190;
    }
    text(title, margin, y, 12, { bold: true });
    y += 16;
    ctx.font = `400 9.5px ${fontFamily}`;
    for (const line of wrapName(ctx, legend, contentWidth)) {
      text(line, margin, y, 9.5, { color: palette.muted });
      y += 13;
    }
    y += 4;
    for (const { label, counts, group } of rows) {
      if (y + rowHeight > pageBottom) {
        await savePage();
        startPage(words.title, subtitle, pageTitle);
        y = 190;
      }
      ctx.font = `400 10.5px ${fontFamily}`;
      text(wrapName(ctx, label, labelWidth - 6)[0], margin, y + 6, 10.5);
      const x = margin + labelWidth;
      const unit = trackWidth / longest;
      if (counts.expected > 0) {
        fill(palette.dayTrack, x, y, counts.expected * unit, 11);
        fill(palette.bar[group ?? 'regular'], x, y, counts.present * unit, 11);
        fill(
          palette.bar.leave,
          x + counts.present * unit,
          y,
          counts.leave * unit,
          11,
        );
      }
      text(
        words.barLabel(counts.present, counts.expected),
        margin + contentWidth,
        y + 6,
        10,
        { align: 'right', color: palette.muted },
      );
      y += rowHeight;
    }
    y += 10;
  }

  // Summary page: every student's year totals.
  startPage(words.title, subtitle, words.cover);
  let y = 190;
  text(words.students(students.length), margin, y, 13, {
    color: palette.muted,
  });
  y += 18;
  const header = (first: string) => {
    fill(palette.pollen, margin, y, contentWidth, 25);
    text(first, columns[0], y + 13, 11, { bold: true });
    words.columns.forEach((label, index) =>
      text(label, columns[index + 1], y + 13, 11, { bold: true }),
    );
    y += 25;
  };
  if (students.length === 0) text(words.empty, margin, y + 10, 12);
  else {
    header(words.cover);
    for (const [index, student] of students.entries()) {
      if (y + 18 > pageBottom) {
        await savePage();
        startPage(words.title, subtitle, words.cover);
        y = 184;
        header(words.cover);
      }
      if (index % 2 === 1) fill(palette.stripe, margin, y, contentWidth, 18);
      ctx.font = `400 11px ${fontFamily}`;
      text(wrapName(ctx, student.name, 150)[0], columns[0], y + 9, 11);
      yearKeys.forEach((key, column) =>
        text(String(student.totals[key]), columns[column + 1], y + 9, 11),
      );
      y += 18;
    }
    // Each class against its own expected days.
    for (const group of ['regular', 'weekend'] as const) {
      const members = students.filter(
        (student) => (student.group ?? 'regular') === group,
      );
      if (members.length === 0) continue;
      y += 16;
      await bars(
        `${words.chartAll} · ${words.group[group]}`,
        words.legend(words.groupDays[group]),
        members.map((student) => ({
          label: student.name,
          counts: student.totals,
          group,
        })),
        words.cover,
      );
    }
  }
  await savePage();

  // One page per student.
  for (const student of students) {
    const detail = [
      student.name,
      student.group ? words.group[student.group] : undefined,
      student.active ? undefined : words.left,
    ]
      .filter(Boolean)
      .join(' · ');
    startPage(words.title, subtitle, `${detail} — ${words.student}`);
    y = 184;
    header(words.month);
    for (const [index, row] of student.months.entries()) {
      if (index % 2 === 1) fill(palette.stripe, margin, y, contentWidth, 18);
      text(monthName(row.month), columns[0], y + 9, 11);
      yearKeys.forEach((key, column) =>
        text(String(row[key]), columns[column + 1], y + 9, 11, {
          color: row[key] === 0 ? palette.muted : palette.ink,
        }),
      );
      y += 18;
    }
    fill(palette.border, margin, y, contentWidth, 1);
    y += 4;
    text(words.total, columns[0], y + 9, 11, { bold: true });
    yearKeys.forEach((key, column) =>
      text(String(student.totals[key]), columns[column + 1], y + 9, 11, {
        bold: true,
      }),
    );
    y += 30;
    await bars(
      words.chart,
      words.legend(words.groupDays[student.group ?? 'regular']),
      student.months.map((row) => ({
        label: monthName(row.month),
        counts: row,
        group: student.group,
      })),
      `${detail} — ${words.chart}`,
    );
    for (const [label, dates, format] of [
      [words.absentOn, student.absentDates, formatDate],
      [words.leaveOn, student.leaveDates, formatDay],
    ] as const) {
      ctx.font = `400 10.5px ${fontFamily}`;
      text(label, margin, y, 12, { bold: true });
      const lines =
        dates.length > 0
          ? wrapItems(ctx, dates.map(format), '、', contentWidth - 100)
          : [words.none];
      for (const line of lines) {
        if (y + 15 > pageBottom) {
          await savePage();
          startPage(words.title, subtitle, `${detail} — ${label}`);
          y = 190;
        }
        text(line, margin + 100, y, 10.5);
        y += 15;
      }
      y += 8;
    }
    if (y + 30 < pageBottom) {
      ctx.font = `400 9.5px ${fontFamily}`;
      for (const line of wrapName(ctx, words.note, contentWidth)) {
        text(line, margin, y, 9.5, { color: palette.muted });
        y += 13;
      }
    }
    await savePage();
  }
  return finish();
}
