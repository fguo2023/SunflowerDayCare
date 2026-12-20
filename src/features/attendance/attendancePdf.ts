import { PDFDocument, PageSizes } from 'pdf-lib';
import type { Locale } from '../../app/locale';
import { monthStart, type MonthlyAttendanceReport } from './attendanceReport';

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
    empty: 'No students in the roster.',
    page: (page: number) => `Page ${page}`,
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
    empty: '学生名册暂无记录。',
    page: (page: number) => `第 ${page} 页`,
  },
};

// One table page and chart pages per month, in the order given.
export async function buildAttendancePdf(
  input: MonthlyAttendanceReport | MonthlyAttendanceReport[],
  locale: Locale,
) {
  const reports = Array.isArray(input) ? input : [input];
  if (reports.length === 0) throw new Error('No month to export.');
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
    dayTrack: theme('--leaf-light'),
  };
  const dateFormat = new Intl.DateTimeFormat(language, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  const monthFormat = new Intl.DateTimeFormat(language, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const formatMonth = (month: string) => monthFormat.format(monthStart(month));
  const firstLabel = formatMonth(reports[0].month);
  const lastLabel = formatMonth(reports[reports.length - 1].month);
  const pdf = await PDFDocument.create();
  pdf.setTitle(
    reports.length === 1
      ? `${labels.title} ${firstLabel}`
      : `${labels.title} ${firstLabel} – ${lastLabel}`,
  );
  let monthLabel = firstLabel;
  pdf.setAuthor('Sunflower Connect');
  pdf.setLanguage(language);

  // Canvas keeps student names and report labels legible in both languages using device fonts.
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

  function startPage(section: string) {
    fill('#fff', 0, 0, pageWidth, pageHeight);
    fill(palette.yellow, margin, 40, 45, 4);
    text('Sunflower Connect', margin, 62, 12, {
      bold: true,
      color: palette.green,
    });
    text(labels.title, margin, 93, 27, { bold: true, heading: true });
    text(monthLabel, margin, 123, 16, { color: palette.muted });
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

  for (const report of reports) {
    monthLabel = formatMonth(report.month);
    startPage(labels.tableTitle);
    fill(palette.pollen, margin, 184, contentWidth, 25);
    text(labels.date, margin + 11, 197, 12, { bold: true });
    text(labels.checkedIn, right - 11, 197, 12, { bold: true, align: 'right' });
    const dates = report.dates.filter(({ date }) => date <= report.today);
    let tableY = 209;
    dates.forEach(({ date, count }, index) => {
      if (index % 2 === 1)
        fill(palette.stripe, margin, tableY, contentWidth, 17);
      text(
        dateFormat.format(new Date(`${date}T00:00:00Z`)),
        margin + 11,
        tableY + 9,
        11.5,
      );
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

    function startChartPage() {
      startPage(labels.chartTitle);
      text(labels.tracked(report.recordedDays), margin, 188, 12, {
        color: palette.muted,
      });
      return 221;
    }

    let chartY = startChartPage();
    if (report.chartStudents.length === 0)
      text(labels.empty, margin, chartY, 12);

    for (const { name, count } of report.chartStudents) {
      ctx.font = `800 13px ${fontFamily}`;
      const lines = wrapName(ctx, name, contentWidth - 82);
      const rowHeight = lines.length * 17 + 23;
      if (chartY + rowHeight > pageHeight - 53) {
        await savePage();
        chartY = startChartPage();
      }

      lines.forEach((line, index) =>
        text(line, margin, chartY + index * 17, 13, { bold: true }),
      );
      text(labels.days(count), right, chartY, 12, {
        bold: true,
        color: palette.green,
        align: 'right',
      });
      const trackY = chartY + lines.length * 17 - 2;
      fill(palette.dayTrack, margin, trackY, contentWidth, 7);
      fill(
        palette.green,
        margin,
        trackY,
        (count / Math.max(1, report.recordedDays)) * contentWidth,
        7,
      );
      chartY += rowHeight;
    }
    await savePage();
  }
  return new Blob([new Uint8Array(await pdf.save())], {
    type: 'application/pdf',
  });
}

function wrapName(
  ctx: CanvasRenderingContext2D,
  name: string,
  maxWidth: number,
) {
  const lines: string[] = [];
  let line = '';
  for (const part of name) {
    if (line && ctx.measureText(line + part).width > maxWidth) {
      lines.push(line.trimEnd());
      line = part.trimStart();
    } else {
      line += part;
    }
  }
  lines.push(line);
  return lines;
}
