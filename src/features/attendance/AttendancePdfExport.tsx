import { useEffect, useRef, useState } from 'react';
import { useLocale } from '../../app/locale';
import type { MonthlyAttendanceReport } from './attendanceReport';
import type { StudentAttendanceSummary } from './attendancePdf';

export function PdfDownload({
  file,
  label,
  onClick,
}: {
  file: File;
  label: string;
  onClick?: () => void;
}) {
  const link = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    const element = link.current;
    if (!element) return;
    const url = URL.createObjectURL(file);
    element.href = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  return (
    <a
      ref={link}
      download={file.name}
      className="primary-button settings-link"
      onClick={onClick}
    >
      {label}
    </a>
  );
}

// Exports one student's month: totals, absent dates and each day's times.
// The file is made in the browser on request and never cached.
export function StudentAttendancePdfExport({
  summary,
}: {
  summary: StudentAttendanceSummary;
}) {
  const { locale, t } = useLocale();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [download, setDownload] = useState<{ key: string; file: File }>();
  const key = JSON.stringify([locale, summary]);

  async function generate() {
    setBusy(true);
    setFailed(false);
    setDownload(undefined);
    try {
      const { buildStudentAttendancePdf } = await import('./attendancePdf');
      const pdf = await buildStudentAttendancePdf(summary, locale);
      const safeName =
        summary.name.replace(/[\\/:*?"<>|\s]+/g, '-').replace(/^-|-$/g, '') ||
        'student';
      const file = new File(
        [pdf],
        `sunflower-attendance-${summary.month}-${safeName}.pdf`,
        { type: pdf.type },
      );
      setDownload({ key, file });
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const ready = download?.key === key ? download.file : undefined;
  return (
    <div
      className="attendance-export-actions history-student-export"
      role="group"
      aria-label={t('Student PDF', '学员 PDF')}
      // Framed like the month export control.
      data-joined="true"
    >
      {ready ? (
        <PdfDownload file={ready} label={t('Download PDF', '下载 PDF')} />
      ) : (
        <button
          className="primary-button"
          type="button"
          disabled={busy}
          onClick={() => void generate()}
        >
          {busy
            ? t('Generating…', '生成中…')
            : failed
              ? t('Retry PDF', '重新导出')
              : t('Export student PDF', '导出学员 PDF')}
        </button>
      )}
      {failed && (
        <span className="visually-hidden" role="alert">
          {t(
            'Could not generate the PDF. Try again.',
            '无法生成 PDF，请重试。',
          )}
        </span>
      )}
    </div>
  );
}

const allMonths = 'all';

// Exports the month on screen, another month, or every month up to now.
export function AttendancePdfExport({
  report,
  months = [],
  inTerm = false,
  loadReport,
}: {
  report: MonthlyAttendanceReport;
  // Months that can be exported, newest first.
  months?: string[];
  /** The months are the term's, so All months means the whole term. */
  inTerm?: boolean;
  loadReport?: (month: string) => Promise<MonthlyAttendanceReport>;
}) {
  const { locale, t } = useLocale();
  // Nothing is chosen at first: Export PDF waits for a month or all months.
  const [scope, setScope] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [download, setDownload] = useState<{ reportKey: string; file: File }>();
  const choices = loadReport ? months : [];
  // With a single month there is nothing to choose: the term's one month,
  // or else the one on screen.
  const selected =
    choices.length <= 1
      ? (choices[0] ?? report.month)
      : choices.includes(scope) || scope === allMonths
        ? scope
        : '';
  const reportKey = JSON.stringify([locale, selected, report]);
  const monthFormat = new Intl.DateTimeFormat(
    locale === 'en' ? 'en-US' : locale,
    { month: 'long', year: 'numeric', timeZone: 'UTC' },
  );
  const monthLabel = (month: string) =>
    monthFormat.format(new Date(`${month}-01T00:00:00Z`));

  async function reportsFor(choice: string) {
    if (choice === report.month || !loadReport) return [report];
    if (choice !== allMonths) return [await loadReport(choice)];
    // Oldest first; months before the first attendance are left out.
    const loaded: MonthlyAttendanceReport[] = [];
    for (const month of [...choices].reverse()) {
      const next = month === report.month ? report : await loadReport(month);
      const attended = next.dates.some(({ count }) => (count ?? 0) > 0);
      if (attended || loaded.length > 0) loaded.push(next);
    }
    return loaded.length > 0 ? loaded : [report];
  }

  async function generate() {
    setBusy(true);
    setFailed(false);
    setDownload(undefined);
    try {
      const reports = await reportsFor(selected);
      const { buildAttendancePdf } = await import('./attendancePdf');
      const pdf = await buildAttendancePdf(reports, locale);
      const first = reports[0].month;
      const last = reports[reports.length - 1].month;
      const name =
        first === last
          ? `sunflower-attendance-${first}.pdf`
          : `sunflower-attendance-${first}_to_${last}.pdf`;
      const file = new File([pdf], name, { type: pdf.type });
      setDownload({ reportKey, file });
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const ready = download?.reportKey === reportKey ? download.file : undefined;
  // One joined control: the months, then Export PDF, which becomes Download
  // PDF when ready.
  return (
    <div
      className="attendance-export-actions"
      role="group"
      aria-label={t('Export PDF', '导出 PDF')}
      data-joined={choices.length > 1}
    >
      {choices.length > 1 && (
        <select
          className="attendance-export-scope"
          aria-label={t('Months to export', '导出范围')}
          value={selected}
          disabled={busy}
          onChange={(event) => setScope(event.currentTarget.value)}
        >
          <option value="" disabled>
            {t('Choose months to export', '选择导出月份')}
          </option>
          <option value={allMonths}>
            {inTerm
              ? t('All months of this term', '本周期全部月份')
              : t('All months to date', '至今全部月份')}
          </option>
          {choices.map((month) => (
            <option key={month} value={month}>
              {monthLabel(month)}
            </option>
          ))}
        </select>
      )}
      {ready ? (
        <PdfDownload file={ready} label={t('Download PDF', '下载 PDF')} />
      ) : (
        <button
          className="primary-button"
          type="button"
          disabled={busy || !selected}
          title={
            selected
              ? undefined
              : t('Choose the months first.', '请先选择导出月份。')
          }
          onClick={() => void generate()}
        >
          {busy
            ? t('Generating…', '生成中…')
            : failed
              ? t('Retry PDF', '重新导出')
              : t('Export PDF', '导出 PDF')}
        </button>
      )}
      {failed && (
        <span className="visually-hidden" role="alert">
          {t(
            'Could not generate the PDF. Try again.',
            '无法生成 PDF，请重试。',
          )}
        </span>
      )}
    </div>
  );
}
