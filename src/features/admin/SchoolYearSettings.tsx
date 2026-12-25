import type { DocumentReference } from 'firebase/firestore';
import { useId, useState } from 'react';
import { useLocale } from '../../app/locale';
import { PdfDownload } from '../attendance/AttendancePdfExport';
import type { SchoolStudent } from '../attendance/useStudentRoster';
import {
  resetSchoolYear,
  saveSchoolYearStart,
  schoolYearOf,
  schoolYearStatus,
  type ResetProgress,
  type SchoolYear,
  type SchoolYearState,
  type SchoolYearStatus,
} from './schoolYear';

function useYearWords() {
  const { t } = useLocale();
  const day = (value: string) => {
    const [year, month, date] = value.split('-');
    return t(
      new Date(`${value}T00:00:00Z`).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
      }),
      `${year}年${Number(month)}月${Number(date)}日`,
    );
  };
  const monthDay = (value: string) => {
    const [month, date] = value.split('-');
    return t(
      new Date(`2001-${value}T00:00:00Z`).toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        timeZone: 'UTC',
      }),
      `${Number(month)}月${Number(date)}日`,
    );
  };
  const range = (year: SchoolYear) =>
    t(
      `${day(year.startDate)} – ${day(year.endDate)}`,
      `${day(year.startDate)}至${day(year.endDate)}`,
    );
  return { day, monthDay, range };
}

/**
 * Shown to every administrator on every admin page: a finished school year
 * waiting for its export and reset, a reset left unfinished, or a year ending
 * within 30 days.
 */
export function SchoolYearReminder({
  status,
  owner,
  onOpen,
}: {
  status: SchoolYearStatus;
  owner: boolean;
  onOpen?: () => void;
}) {
  const { t } = useLocale();
  const { day, range } = useYearWords();
  if (status.kind === 'none') return null;
  const message =
    status.kind === 'export'
      ? t(
          `The school year ${range(status.year)} has ended. Export its attendance as a PDF, then reset its data.`,
          `${range(status.year)}的学年已结束。请导出全年出勤 PDF，然后重置该学年数据。`,
        )
      : status.kind === 'resetting'
        ? t(
            `The reset of data before ${day(status.resetBefore)} is not finished.`,
            `${day(status.resetBefore)}以前的数据重置尚未完成。`,
          )
        : t(
            `This school year ends on ${day(status.year.endDate)} (${status.daysLeft} days). After that the owner exports its attendance and resets its data.`,
            `本学年将于${day(status.year.endDate)}结束（还有 ${status.daysLeft} 天）。结束后由主管理员导出全年出勤并重置数据。`,
          );
  return (
    <div
      className="panel school-year-reminder"
      data-kind={status.kind}
      role="status"
    >
      <p>{message}</p>
      {status.kind !== 'ending' &&
        (owner ? (
          onOpen && (
            <button className="primary-button" type="button" onClick={onOpen}>
              {status.kind === 'export'
                ? t('Export and reset', '导出并重置')
                : t('Continue the reset', '继续重置')}
            </button>
          )
        ) : (
          <p className="pickup-status">
            {t(
              'Only the school owner can export and reset.',
              '只有主管理员可以导出和重置。',
            )}
          </p>
        ))}
    </div>
  );
}

/** School settings: the school year, its export and its reset. */
export function SchoolYearSettings({
  school,
  uid,
  today,
  state,
  schoolName,
  students,
}: {
  school: DocumentReference;
  uid: string;
  today: string;
  state: SchoolYearState;
  schoolName: string;
  students: readonly SchoolStudent[];
}) {
  const { t } = useLocale();
  const { monthDay, range } = useYearWords();
  const id = useId();
  const owner = state.ownerUid === uid;
  const current = schoolYearOf(today, state.start);
  const status = schoolYearStatus(state, today);
  const [editing, setEditing] = useState(false);
  const [month, setMonth] = useState(state.start.slice(0, 2));
  const [date, setDate] = useState(state.start.slice(3));
  const [saving, setSaving] = useState<'saving' | 'failed' | 'saved'>();

  async function save() {
    setSaving('saving');
    try {
      await saveSchoolYearStart(school, uid, `${month}-${date}`);
      setSaving('saved');
      setEditing(false);
    } catch {
      setSaving('failed');
    }
  }

  return (
    <section
      id="school-year"
      className="panel school-settings school-year"
      aria-labelledby={`${id}-heading`}
    >
      <h2 id={`${id}-heading`}>{t('School year', '学年周期')}</h2>
      <p className="pickup-status">
        {t(
          'Attendance is kept by school year, usually starting in August or September. After a year ends the owner exports every student’s attendance as a PDF, then resets that year’s data. Students, accounts, parent links, teachers and settings stay.',
          '出勤数据按学年保存，通常从 8 月或 9 月入学开始。学年结束后，由主管理员导出每名学员的全年出勤 PDF，再重置该学年的数据。学员、账号、家长关联、教师和园所设置都会保留。',
        )}
      </p>
      <p>
        {t(
          `Starts each year on ${monthDay(state.start)}${state.startSaved ? '' : ' (default)'}. This school year: ${range(current)}.`,
          `每年${monthDay(state.start)}开始${state.startSaved ? '' : '（默认）'}。本学年：${range(current)}。`,
        )}
      </p>
      {owner ? (
        editing ? (
          <div className="school-year-start">
            <label className="family-field">
              {t('Month', '月份')}
              <select
                value={month}
                disabled={saving === 'saving'}
                onChange={(event) => setMonth(event.currentTarget.value)}
              >
                {Array.from({ length: 12 }, (_, index) =>
                  String(index + 1).padStart(2, '0'),
                ).map((value) => (
                  <option key={value} value={value}>
                    {t(value, `${Number(value)} 月`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="family-field">
              {t('Day', '日期')}
              <select
                value={date}
                disabled={saving === 'saving'}
                onChange={(event) => setDate(event.currentTarget.value)}
              >
                {Array.from({ length: 28 }, (_, index) =>
                  String(index + 1).padStart(2, '0'),
                ).map((value) => (
                  <option key={value} value={value}>
                    {t(value, `${Number(value)} 日`)}
                  </option>
                ))}
              </select>
            </label>
            <div className="school-settings-actions">
              <button
                className="primary-button"
                type="button"
                disabled={saving === 'saving'}
                onClick={() => void save()}
              >
                {saving === 'saving'
                  ? t('Saving…', '正在保存…')
                  : t('Save', '保存')}
              </button>
              <button
                className="secondary-button"
                type="button"
                disabled={saving === 'saving'}
                onClick={() => {
                  setEditing(false);
                  setSaving(undefined);
                }}
              >
                {t('Cancel', '取消')}
              </button>
            </div>
            <p className="pickup-status">
              {t(
                'Days 1–28 only, so the date exists every year. A change applies to the current and later years.',
                '只能选 1–28 日，保证每年都有这一天。修改对本学年及以后生效。',
              )}
            </p>
          </div>
        ) : (
          <button
            className="secondary-button"
            type="button"
            onClick={() => {
              setMonth(state.start.slice(0, 2));
              setDate(state.start.slice(3));
              setEditing(true);
              setSaving(undefined);
            }}
          >
            {t('Change start date', '更改学年开始日期')}
          </button>
        )
      ) : (
        <p className="pickup-status">
          {t(
            'Only the school owner can change the school year or export and reset it.',
            '只有主管理员可以更改学年周期，以及导出和重置数据。',
          )}
        </p>
      )}
      {saving === 'saved' && (
        <p role="status">{t('Start date saved.', '学年开始日期已保存。')}</p>
      )}
      {saving === 'failed' && (
        <p role="alert">
          {t(
            'Not saved. Check the connection and try again.',
            '未保存，请检查网络后重试。',
          )}
        </p>
      )}
      {owner && (status.kind === 'export' || status.kind === 'resetting') && (
        <YearEnd
          school={school}
          uid={uid}
          today={today}
          status={status}
          schoolName={schoolName}
          students={students}
        />
      )}
    </section>
  );
}

function YearEnd({
  school,
  uid,
  today,
  status,
  schoolName,
  students,
}: {
  school: DocumentReference;
  uid: string;
  today: string;
  status: Extract<SchoolYearStatus, { kind: 'export' | 'resetting' }>;
  schoolName: string;
  students: readonly SchoolStudent[];
}) {
  const { locale, t } = useLocale();
  const { day, range } = useYearWords();
  const [file, setFile] = useState<File>();
  const [exporting, setExporting] = useState<
    { done: number; total: number } | 'building' | 'failed'
  >();
  const [downloaded, setDownloaded] = useState(false);
  const [saved, setSaved] = useState(false);
  const [typed, setTyped] = useState('');
  const [reset, setReset] = useState<
    ResetProgress | { phase: 'done'; deleted: number } | { phase: 'failed' }
  >();
  const year = status.kind === 'export' ? status.year : undefined;
  // The first day of the next school year: everything dated before it goes.
  const resetBefore =
    status.kind === 'export'
      ? nextDay(status.year.endDate)
      : status.resetBefore;
  const running =
    reset !== undefined &&
    (reset.phase === 'scanning' || reset.phase === 'deleting');

  async function exportYear() {
    if (!year) return;
    setExporting({ done: 0, total: 1 });
    setFile(undefined);
    setDownloaded(false);
    setSaved(false);
    try {
      const { loadSchoolYearSummary } = await import('./schoolYearExport');
      const summaries = await loadSchoolYearSummary(
        school,
        year,
        today,
        students,
        locale,
        (done, total) => setExporting({ done, total }),
      );
      setExporting('building');
      const { buildSchoolYearPdf } =
        await import('../attendance/attendancePdf');
      const pdf = await buildSchoolYearPdf(
        summaries,
        { schoolName, startDate: year.startDate, endDate: year.endDate },
        locale,
      );
      setFile(
        new File(
          [pdf],
          `sunflower-school-year-${year.startDate}-${year.endDate}.pdf`,
          { type: pdf.type },
        ),
      );
      setExporting(undefined);
    } catch {
      setExporting('failed');
    }
  }

  async function runReset() {
    setReset({ phase: 'scanning', checked: 0, total: 1 });
    try {
      const deleted = await resetSchoolYear(school, uid, resetBefore, setReset);
      setReset({ phase: 'done', deleted });
    } catch {
      setReset({ phase: 'failed' });
    }
  }

  const exportReady =
    status.kind === 'resetting' || (file !== undefined && downloaded);
  const canReset =
    exportReady &&
    (status.kind === 'resetting' || saved) &&
    typed.trim() === schoolName.trim() &&
    !running;

  return (
    <div className="school-year-end">
      <h3>
        {year
          ? t(`Close the school year ${range(year)}`, `结束${range(year)}学年`)
          : t('Finish the reset', '完成数据重置')}
      </h3>
      {year && (
        <>
          <p className="pickup-status">
            {t(
              '1. Export: one PDF with a summary page and a page per student showing each month — regular days, weekend and holiday program days attended, absences and leave — with the absent and leave dates. The file is made on this device and is not stored by the app.',
              '第 1 步 导出：一个 PDF，首页为全部学员的全年合计，之后每名学员一页，按月列出常规出勤、周末班、假期班、缺席、请假天数，以及缺席和请假日期。文件只在本设备生成，应用不保存。',
            )}
          </p>
          <div className="attendance-export-actions" data-joined="true">
            {file ? (
              <PdfDownload
                file={file}
                label={t('Download PDF', '下载 PDF')}
                onClick={() => setDownloaded(true)}
              />
            ) : (
              <button
                className="primary-button"
                type="button"
                disabled={exporting !== undefined && exporting !== 'failed'}
                onClick={() => void exportYear()}
              >
                {exporting === 'building'
                  ? t('Generating…', '生成中…')
                  : exporting && exporting !== 'failed'
                    ? t(
                        `Reading month ${exporting.done} of ${exporting.total}…`,
                        `正在读取第 ${exporting.done} / ${exporting.total} 个月…`,
                      )
                    : exporting === 'failed'
                      ? t('Retry the export', '重新导出')
                      : t('Export school year PDF', '导出学年出勤 PDF')}
              </button>
            )}
          </div>
          {exporting === 'failed' && (
            <p role="alert">
              {t(
                'Could not export. Check the connection and try again.',
                '导出失败，请检查网络后重试。',
              )}
            </p>
          )}
        </>
      )}
      <p className="pickup-status">
        {status.kind === 'resetting'
          ? t(
              `The earlier reset stopped before it finished (for example at the daily limit of the free plan). Continue it to delete the rest of the data before ${day(resetBefore)}.`,
              `上次重置没有完成（例如达到免费套餐每日写入上限）。继续重置，删除${day(resetBefore)}以前剩余的数据。`,
            )
          : t(
              `2. Reset: permanently deletes attendance (daily records, archives and TV copies), leave, parent leave requests, day lists, pickup estimates and the activity log dated before ${day(resetBefore)}. Students, accounts, parent links, teachers, closure days and settings stay; graduate records keep their 10-year rule. It cannot be undone.`,
              `第 2 步 重置：永久删除${day(resetBefore)}以前的出勤（每日记录、归档和显示屏副本）、请假、家长请假申请、当日名单、接领预估和操作记录。学员、账号、家长关联、教师、闭园日和园所设置都会保留；毕业学员记录仍按 10 年规则保存。删除后无法恢复。`,
            )}
      </p>
      {status.kind === 'export' && !exportReady && (
        <p className="pickup-status">
          {t(
            'Reset becomes available after you export and download the PDF on this page.',
            '在本页导出并下载 PDF 后才能重置。',
          )}
        </p>
      )}
      {exportReady && (
        <div className="school-year-confirm">
          {status.kind === 'export' && (
            <label className="school-year-check">
              <input
                type="checkbox"
                checked={saved}
                disabled={running}
                onChange={(event) => setSaved(event.currentTarget.checked)}
              />
              {t(
                'I have opened the downloaded PDF and saved it somewhere safe. The app cannot check this.',
                '我已打开下载的 PDF 并妥善保存。应用无法替你确认文件已保存。',
              )}
            </label>
          )}
          <label className="family-field">
            {t(
              `Type the school name (${schoolName}) to confirm`,
              `输入园所名称（${schoolName}）确认`,
            )}
            <input
              value={typed}
              disabled={running}
              autoComplete="off"
              onChange={(event) => setTyped(event.currentTarget.value)}
            />
          </label>
          <button
            className="primary-button delete-school-button"
            type="button"
            disabled={!canReset}
            onClick={() => void runReset()}
          >
            {status.kind === 'resetting'
              ? t('Continue the reset', '继续重置')
              : t('Reset this school year', '重置该学年数据')}
          </button>
        </div>
      )}
      {reset?.phase === 'scanning' && (
        <p role="status">
          {t(
            `Finding records… ${reset.checked} / ${reset.total}`,
            `正在查找记录… ${reset.checked} / ${reset.total}`,
          )}
        </p>
      )}
      {reset?.phase === 'deleting' && (
        <p role="status">
          {t(
            `Deleting… ${reset.deleted} / ${reset.total}`,
            `正在删除… ${reset.deleted} / ${reset.total}`,
          )}
        </p>
      )}
      {reset?.phase === 'done' && (
        <p role="status">
          {t(
            `Reset finished: ${reset.deleted} records deleted.`,
            `重置完成，共删除 ${reset.deleted} 条记录。`,
          )}
        </p>
      )}
      {reset?.phase === 'failed' && (
        <p role="alert">
          {t(
            'The reset stopped. Nothing already kept was lost; continue later to delete the rest.',
            '重置中断。可稍后继续，删除剩余的数据。',
          )}
        </p>
      )}
    </div>
  );
}

function nextDay(day: string) {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date + 1))
    .toISOString()
    .slice(0, 10);
}
