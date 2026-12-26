import type { DocumentReference } from 'firebase/firestore';
import { useId, useState } from 'react';
import { useLocale } from '../../app/locale';
import { PdfDownload } from '../attendance/AttendancePdfExport';
import type { SchoolStudent } from '../attendance/useStudentRoster';
import { SettingsHeading } from './SettingsHeading';
import { yearBefore } from './schoolStart';
import {
  createTermArchive,
  maxArchiveBytes,
  parseTermArchive,
} from './termArchive';
import {
  clearBeforeTerm,
  daysToTermEnd,
  saveTerm,
  schoolTermStatus,
  shiftDay,
  termMaxDays,
  termProblem,
  termStartMaxDays,
  yearAfter,
  type ClearProgress,
  type Period,
  type SchoolTermState,
  type SchoolTermStatus,
} from './schoolTerm';

export function useTermWords() {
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
  const range = (period: Period) =>
    t(
      `${day(period.startDate)} – ${day(period.endDate)}`,
      `${day(period.startDate)}至${day(period.endDate)}`,
    );
  return { day, range };
}

export type TermShortcut =
  'reports' | 'settings' | 'students' | 'pending' | 'linked';

/**
 * Every admin page (owner's decision, 2026-12-24): from 15 days before the
 * term ends, export and keep the data, clear the history, then set the new
 * opening and end days; or finish a clearing that stopped.
 */
export function SchoolTermReminder({
  status,
  onOpen,
}: {
  status: SchoolTermStatus;
  onOpen: (view: TermShortcut) => void;
}) {
  const { t } = useLocale();
  const { day } = useTermWords();
  if (status.kind !== 'ending' && status.kind !== 'resetting') return null;
  return (
    <div
      className="panel school-term-reminder"
      data-kind={status.kind}
      role="status"
    >
      <p>
        {status.kind === 'resetting'
          ? t(
              `Clearing the data before ${day(status.resetBefore)} is not finished.`,
              `${day(status.resetBefore)}以前的数据尚未清除完。`,
            )
          : status.daysLeft >= 0
            ? t(
                `This term ends on ${day(status.termEnd)}: ${status.daysLeft} days left.`,
                `本周期将于${day(status.termEnd)}结束，还剩 ${status.daysLeft} 天。`,
              )
            : t(
                `This term ended on ${day(status.termEnd)}.`,
                `本周期已于${day(status.termEnd)}结束。`,
              )}
      </p>
      <div className="school-term-shortcuts">
        <button
          className="primary-button"
          type="button"
          onClick={() => onOpen('reports')}
        >
          {status.kind === 'ending'
            ? t('Export and clear', '导出并清除')
            : t('Continue clearing', '继续清除')}
        </button>
        {status.kind === 'ending' && (
          <>
            <button
              className="secondary-button"
              type="button"
              onClick={() => onOpen('settings')}
            >
              {t('Set the new term', '设置新周期')}
            </button>
            <button
              className="secondary-button"
              type="button"
              onClick={() => onOpen('students')}
            >
              {t('Update students', '更新学生名册')}
            </button>
            <button
              className="secondary-button"
              type="button"
              onClick={() => onOpen('pending')}
            >
              {t('Pending parents', '待关联家长')}
            </button>
            <button
              className="secondary-button"
              type="button"
              onClick={() => onOpen('linked')}
            >
              {t('Linked parents', '已关联家长')}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/** School settings: edit the term or jump to its data in Reports. */
export function SchoolTermSettings({
  school,
  uid,
  today,
  state,
  onOpenData,
}: {
  school: DocumentReference;
  uid: string;
  today: string;
  state: SchoolTermState;
  onOpenData: () => void;
}) {
  const { t } = useLocale();
  const { day } = useTermWords();
  const id = useId();
  const status = schoolTermStatus(state, today);
  const [editing, setEditing] = useState(false);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [saving, setSaving] = useState<
    'saving' | 'failed' | 'saved' | 'invalid' | 'end'
  >();
  const ending = status.kind === 'ending';
  const earliest = [yearBefore(today), state.resetBefore ?? ''].sort().at(-1)!;

  async function save() {
    const problem = termProblem(start, end, today, state.resetBefore);
    if (problem) {
      setSaving(problem === 'end' ? 'end' : 'invalid');
      return;
    }
    setSaving('saving');
    try {
      await saveTerm(school, uid, start, end, today);
      setSaving('saved');
      setEditing(false);
    } catch {
      setSaving('failed');
    }
  }

  function openEditor() {
    // A new term opens where this one ends (or today); a first one today.
    const from = ending
      ? [status.termEnd, earliest, today].sort().at(-1)!
      : (state.termStart ?? today);
    setStart(from);
    // The end day defaults to a year later.
    setEnd((!ending && state.termEnd) || yearAfter(from));
    setEditing(true);
    setSaving(undefined);
  }

  // A stopped clearing must finish before the term changes.
  const changeable = status.kind !== 'resetting';
  const busy = saving === 'saving';
  return (
    <section
      id="school-term"
      className="panel school-settings school-term"
      aria-labelledby={`${id}-heading`}
    >
      <SettingsHeading id={`${id}-heading`} title={t('New term', '新学期开园')}>
        <p className="pickup-status">
          {t(
            'Choose an opening day up to one year ago or 400 days ahead. The end day defaults to a year later. The weekend program and closure dates follow the term. From 15 days before the end, export and save both files, clear the history, then set the new dates here.',
            '开园日最早可选一年前，最晚可选 400 天后。结束日默认在一年后。周末班和闭园日按这个周期设置。周期结束前 15 天起，按提醒导出并保存两个文件，清除历史数据，再回到这里设置新周期。',
          )}
        </p>
      </SettingsHeading>
      <dl className="school-term-list">
        <div>
          <dt>{t('Current term', '当前周期')}</dt>
          <dd>
            {state.termStart && state.termEnd
              ? t(
                  `${day(state.termStart)} – ${day(state.termEnd)}`,
                  `${day(state.termStart)}至${day(state.termEnd)}`,
                )
              : state.termStart
                ? t(
                    `Opens ${day(state.termStart)}; no end day yet`,
                    `开园日${day(state.termStart)}，尚未设置结束日`,
                  )
                : t('Not set', '尚未设置')}
          </dd>
        </div>
      </dl>
      {(ending || state.resetCompletedBefore) && (
        <p>
          {ending &&
            (status.daysLeft >= 0
              ? t(
                  `${status.daysLeft} days left in this term. `,
                  `本周期还剩 ${status.daysLeft} 天。`,
                )
              : t('This term has ended. ', '本周期已结束。'))}
          {state.resetCompletedBefore &&
            t(
              `Data before ${day(state.resetCompletedBefore)} was cleared.`,
              `${day(state.resetCompletedBefore)}以前的数据已清除。`,
            )}
        </p>
      )}
      <div className="school-settings-actions school-term-controls">
        {changeable &&
          (editing ? (
            <div className="school-term-start">
              <div className="school-term-dates">
                <label className="family-field">
                  {t('Opening day', '开园日')}
                  <input
                    type="date"
                    value={start}
                    min={earliest}
                    max={shiftDay(today, termStartMaxDays)}
                    disabled={busy}
                    onChange={(event) => {
                      const value = event.currentTarget.value;
                      setStart(value);
                      // The end day defaults to a year later.
                      if (value) setEnd(yearAfter(value));
                      setSaving(undefined);
                    }}
                  />
                </label>
                <label className="family-field">
                  {t('End day', '结束日')}
                  <input
                    type="date"
                    value={end}
                    min={start && start >= today ? shiftDay(start, 1) : today}
                    max={start ? shiftDay(start, termMaxDays) : undefined}
                    disabled={busy}
                    onChange={(event) => {
                      setEnd(event.currentTarget.value);
                      setSaving(undefined);
                    }}
                  />
                </label>
              </div>
              {start && start <= today && start !== state.termStart && (
                <p className="pickup-status">
                  {t(
                    'This opening day has already come: after saving, export the data before it, then clear it.',
                    '这个开园日已经过了：保存后，请导出开园日以前的数据，然后清除。',
                  )}
                </p>
              )}
              <div className="school-settings-actions">
                <button
                  className="primary-button"
                  type="button"
                  disabled={busy || !start || !end}
                  onClick={() => void save()}
                >
                  {busy ? t('Saving…', '正在保存…') : t('Save', '保存')}
                </button>
                <button
                  className="secondary-button"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setEditing(false);
                    setSaving(undefined);
                  }}
                >
                  {t('Cancel', '取消')}
                </button>
              </div>
            </div>
          ) : (
            <button
              className={ending ? 'primary-button' : 'secondary-button'}
              type="button"
              onClick={openEditor}
            >
              {ending
                ? t(
                    'Set the new opening and end days',
                    '设置新的开园日与结束日',
                  )
                : state.termStart
                  ? t('Change the current term', '更改当前周期')
                  : t('Set the term', '设置周期')}
            </button>
          ))}
        {!editing && (
          <button
            type="button"
            className="secondary-button"
            onClick={onOpenData}
          >
            {t('Export and clear term data', '导出与清除周期数据')}
          </button>
        )}
      </div>
      {saving === 'invalid' && (
        <p role="alert">
          {t(
            `Choose an opening day from ${day(earliest)} up to 400 days ahead.`,
            `请选择${day(earliest)}起、400 天以内的开园日。`,
          )}
        </p>
      )}
      {saving === 'end' && (
        <p role="alert">
          {t(
            'The end day must come after the opening day, not before today, and at most 400 days after the opening day.',
            '结束日须晚于开园日、不早于今天，且在开园日后 400 天以内。',
          )}
        </p>
      )}
      {saving === 'saved' && (
        <p role="status">{t('Term saved.', '周期已保存。')}</p>
      )}
      {saving === 'failed' && (
        <p role="alert">
          {t(
            'Not saved. Check the connection and try again.',
            '未保存，请检查网络后重试。',
          )}
        </p>
      )}
    </section>
  );
}

/** The reminder and the shortcut in School settings both lead here. */
export function SchoolTermDataPanel({
  school,
  uid,
  today,
  state,
  schoolName,
  students,
  openRequest = 0,
}: {
  school: DocumentReference;
  uid: string;
  today: string;
  state: SchoolTermState;
  schoolName: string;
  students: readonly SchoolStudent[];
  /** Raised by the reminder to open the export and clearing again. */
  openRequest?: number;
}) {
  const { t } = useLocale();
  const id = useId();
  const status = schoolTermStatus(state, today);
  const [endOpen, setEndOpen] = useState(true);
  const [seenRequest, setSeenRequest] = useState(openRequest);
  if (seenRequest !== openRequest) {
    setSeenRequest(openRequest);
    setEndOpen(true);
  }
  return (
    <section
      id="school-term-data"
      className="panel school-settings school-term school-term-data"
      tabIndex={-1}
      aria-labelledby={`${id}-data-heading`}
    >
      <SettingsHeading
        id={`${id}-data-heading`}
        title={t('Export and clear term data', '导出与清除周期数据')}
      >
        <p>
          {t(
            'Export again before each clearing. The PDF shows a school summary and monthly attendance, absences and leave for each student. Download both the PDF and the archive file. The app keeps neither file.',
            '每次清除前请重新导出，下载并妥善保存 PDF 和周期存档文件。PDF 包含园所汇总和每名学员的月度出勤、缺席与请假记录。应用不保存这两个文件。',
          )}
        </p>
        <p>
          {t(
            'Clearing permanently removes attendance and archives, leave and requests, daily lists, pickup estimates and activity logs before the date shown. Student profiles, accounts, parent links, teachers, closure days and settings stay.',
            '清除会永久删除所示日期以前的出勤及归档、请假及申请、当日名单、接领预估和操作记录。学员档案、账号、家长关联、教师、闭园日和园所设置都会保留。',
          )}
        </p>
        <p>
          {t(
            'Clearing is available at any time and removes the records before today; today’s and later records stay. Before clearing, the days left until the term’s end day are shown. Set the new dates under New term in School settings.',
            '随时可以清除，删除今天以前的记录，今天及以后的记录保留。清除前会提示距周期结束日还有几天。设置新周期请到园所设置的「新学期开园」。',
          )}
        </p>
      </SettingsHeading>
      {status.kind === 'none' ? (
        <p role="status" className="pickup-status">
          {state.termStart
            ? t(
                'No earlier records to export or clear.',
                '暂无可导出或清除的历史记录。',
              )
            : t('No term set.', '尚未设置周期。')}
        </p>
      ) : endOpen ? (
        <TermEnd
          school={school}
          uid={uid}
          today={today}
          status={status}
          schoolName={schoolName}
          students={students}
          onClose={() => setEndOpen(false)}
        />
      ) : (
        <button
          className="secondary-button"
          type="button"
          onClick={() => setEndOpen(true)}
        >
          {t('Open export and clearing', '打开导出与清除')}
        </button>
      )}
      <TermArchivePdf />
    </section>
  );
}

function TermEnd({
  school,
  uid,
  today,
  status,
  schoolName,
  students,
  onClose,
}: {
  school: DocumentReference;
  uid: string;
  today: string;
  status: Exclude<SchoolTermStatus, { kind: 'none' }>;
  schoolName: string;
  students: readonly SchoolStudent[];
  onClose: () => void;
}) {
  const { locale, t } = useLocale();
  const { day, range } = useTermWords();
  const [file, setFile] = useState<File>();
  // The term archive file, made from the same summaries as the PDF.
  const [archive, setArchive] = useState<File>();
  const [exporting, setExporting] = useState<
    { done: number; total: number } | 'building' | 'failed'
  >();
  const [downloaded, setDownloaded] = useState(false);
  // The clear button first asks whether the data was exported and saved.
  const [confirming, setConfirming] = useState(false);
  const [clearing, setClearing] = useState<
    ClearProgress | { phase: 'done'; deleted: number } | { phase: 'failed' }
  >();
  const period = status.kind === 'resetting' ? undefined : status.period;
  // Clearing deletes the data before today (owner, 2026-12-26); undefined
  // once today's clearing is done.
  const before =
    status.kind === 'resetting' ? status.resetBefore : status.clearBefore;
  // Shown before clearing: how far the term's end day is.
  const termEnd = status.kind === 'resetting' ? undefined : status.termEnd;
  const endsIn =
    termEnd === undefined ? undefined : daysToTermEnd(termEnd, today);
  const running =
    clearing !== undefined &&
    (clearing.phase === 'scanning' || clearing.phase === 'deleting');

  async function exportPeriod() {
    if (!period) return;
    setExporting({ done: 0, total: 1 });
    setFile(undefined);
    setArchive(undefined);
    setDownloaded(false);
    try {
      const { loadPeriodSummary } = await import('./schoolTermExport');
      const summaries = await loadPeriodSummary(
        school,
        period,
        today,
        students,
        locale,
        (done, total) => setExporting({ done, total }),
      );
      setExporting('building');
      const { buildPeriodPdf } = await import('../attendance/attendancePdf');
      const pdf = await buildPeriodPdf(
        summaries,
        { schoolName, startDate: period.startDate, endDate: period.endDate },
        locale,
      );
      setFile(
        new File(
          [pdf],
          `sunflower-attendance-${period.startDate}-${period.endDate}.pdf`,
          { type: pdf.type },
        ),
      );
      setArchive(
        createTermArchive(
          { schoolName, startDate: period.startDate, endDate: period.endDate },
          summaries,
        ),
      );
      setExporting(undefined);
    } catch {
      setExporting('failed');
    }
  }

  async function clear() {
    setConfirming(false);
    setClearing({ phase: 'scanning', checked: 0, total: 1 });
    try {
      const deleted = await clearBeforeTerm(school, uid, today, setClearing);
      setClearing({ phase: 'done', deleted });
    } catch {
      setClearing({ phase: 'failed' });
    }
  }

  const exported = file !== undefined && downloaded;
  const generating = exporting !== undefined && exporting !== 'failed';
  const clearLabel =
    status.kind === 'resetting'
      ? t('Continue clearing', '继续清除')
      : t('Clear the history before today', '清除今天以前的历史数据');

  return (
    <div className="school-term-end">
      {period && (
        <>
          <div className="school-term-step">
            <div>
              <h3>{t('1. Export', '第 1 步 导出')}</h3>
              <p className="pickup-status">{range(period)}</p>
            </div>
            <div className="attendance-export-actions">
              {file ? (
                <>
                  <PdfDownload
                    file={file}
                    label={t('Download PDF', '下载 PDF')}
                    onClick={() => setDownloaded(true)}
                  />
                  {archive && (
                    <PdfDownload
                      file={archive}
                      label={t(
                        'Download term archive file',
                        '下载周期存档文件',
                      )}
                    />
                  )}
                </>
              ) : (
                <button
                  className="primary-button"
                  type="button"
                  disabled={running || generating}
                  onClick={() => void exportPeriod()}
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
                        : t('Export attendance PDF', '导出出勤 PDF')}
                </button>
              )}
            </div>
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
      <div className="school-term-step">
        <div>
          <h3>
            {status.kind === 'resetting'
              ? t('Finish clearing', '完成清除')
              : t('2. Clear', '第 2 步 清除')}
          </h3>
          {before !== undefined && (
            <p className="pickup-status">
              {t(`Before ${day(before)}`, `${day(before)}以前`)}
            </p>
          )}
        </div>
        {/* Keep the action visible after today’s clearing. */}
        {!confirming && (
          <button
            className="primary-button delete-school-button"
            type="button"
            disabled={before === undefined || running || generating}
            onClick={() =>
              status.kind === 'resetting' ? void clear() : setConfirming(true)
            }
          >
            {clearLabel}
          </button>
        )}
        {before === undefined && clearing?.phase !== 'done' && (
          <span role="status">
            {t('Cleared through yesterday', '已清除至昨天')}
          </span>
        )}
      </div>
      {before !== undefined && confirming && (
        <div
          className="school-term-confirm"
          role="alertdialog"
          aria-label={t('Confirm permanent deletion', '确认永久清除')}
        >
          {endsIn !== undefined && termEnd !== undefined && (
            <p className="school-term-ends-in" role="alert">
              <strong>
                {endsIn > 0
                  ? t(
                      `This term ends on ${day(termEnd)}: ${endsIn} days from now.`,
                      `本周期于${day(termEnd)}结束，距今还有 ${endsIn} 天。`,
                    )
                  : endsIn === 0
                    ? t(
                        `This term ends today (${day(termEnd)}).`,
                        `本周期今天（${day(termEnd)}）结束。`,
                      )
                    : t(
                        `This term ended on ${day(termEnd)}, ${-endsIn} days ago.`,
                        `本周期已于${day(termEnd)}结束（${-endsIn} 天前）。`,
                      )}
              </strong>{' '}
              {status.kind !== 'ending' &&
                endsIn > 0 &&
                t(
                  'The term is not ending yet: this term’s attendance, leave and other records before today are deleted too, and the reports start again from today.',
                  '周期尚未结束：本周期今天以前的出勤、请假等记录也会一并删除，出勤报表将从今天起重新统计。',
                )}
            </p>
          )}
          <p>
            <strong>
              {t(
                'Have you exported the data and saved the PDF?',
                '是否已经导出数据并保存 PDF？',
              )}
            </strong>{' '}
            {exported
              ? t(
                  'You downloaded the PDF on this page; make sure it is saved somewhere safe.',
                  '本页已下载 PDF，请确认文件已妥善保存。',
                )
              : t(
                  'No PDF was downloaded on this page. If it was not exported earlier, cancel and export it first.',
                  '本页尚未下载 PDF。如果之前也没有导出，请取消并先导出。',
                )}{' '}
            {t(
              `Data before ${day(before)} will be deleted permanently and cannot be recovered.`,
              `${day(before)}以前的数据将被永久删除，无法恢复。`,
            )}
          </p>
          <p>
            {t(
              'Keep the term archive file too. It can recreate the PDF only, not restore daily records.',
              '请同时保存周期存档文件。存档只能重新生成 PDF，无法恢复每日明细。',
            )}
          </p>
          <div className="school-settings-actions">
            <button
              className="primary-button delete-school-button"
              type="button"
              onClick={() => void clear()}
            >
              {t('Exported and saved — clear', '已导出并保存，确认清除')}
            </button>
            <button
              className="secondary-button"
              type="button"
              onClick={() => setConfirming(false)}
            >
              {t('Cancel', '取消')}
            </button>
          </div>
        </div>
      )}
      {clearing?.phase === 'scanning' && (
        <p role="status">
          {t(
            `Finding records… ${clearing.checked} / ${clearing.total}`,
            `正在查找记录… ${clearing.checked} / ${clearing.total}`,
          )}
        </p>
      )}
      {clearing?.phase === 'deleting' && (
        <p role="status">
          {t(
            `Deleting… ${clearing.deleted} / ${clearing.total}`,
            `正在删除… ${clearing.deleted} / ${clearing.total}`,
          )}
        </p>
      )}
      {clearing?.phase === 'done' && (
        <p role="status">
          {t(
            `Cleared: ${clearing.deleted} records deleted.`,
            `清除完成，共删除 ${clearing.deleted} 条记录。`,
          )}
        </p>
      )}
      {clearing?.phase === 'failed' && (
        <p role="alert">
          {t(
            'Clearing stopped. Continue later to delete the rest.',
            '清除中断，可稍后继续删除剩余的数据。',
          )}
        </p>
      )}
      <button
        className="secondary-button"
        type="button"
        disabled={running || generating}
        onClick={onClose}
      >
        {t('Close export and clearing', '关闭导出与清除')}
      </button>
    </div>
  );
}

/**
 * Redraws an earlier term's PDF from its archive file (owner, 2026-12-26).
 * The file is read on this device only; nothing is uploaded or saved.
 */
function TermArchivePdf() {
  const { locale, t } = useLocale();
  const id = useId();
  const [state, setState] = useState<
    | { kind: 'reading' }
    | { kind: 'invalid' }
    | { kind: 'failed' }
    | { kind: 'ready'; file: File; range: string }
  >();
  const { range } = useTermWords();

  async function open(file: File | undefined) {
    if (!file) return;
    if (file.size > maxArchiveBytes) {
      setState({ kind: 'invalid' });
      return;
    }
    setState({ kind: 'reading' });
    const archive = parseTermArchive(await file.text());
    if (!archive) {
      setState({ kind: 'invalid' });
      return;
    }
    try {
      const { buildPeriodPdf } = await import('../attendance/attendancePdf');
      const pdf = await buildPeriodPdf(
        archive.students,
        {
          schoolName: archive.schoolName,
          startDate: archive.startDate,
          endDate: archive.endDate,
        },
        locale,
      );
      setState({
        kind: 'ready',
        range: range({
          startDate: archive.startDate,
          endDate: archive.endDate,
        }),
        file: new File(
          [pdf],
          `sunflower-attendance-${archive.startDate}-${archive.endDate}.pdf`,
          { type: pdf.type },
        ),
      });
    } catch {
      setState({ kind: 'failed' });
    }
  }

  return (
    <details className="school-term-archive">
      <summary>{t('Earlier term PDFs', '以前周期的 PDF')}</summary>
      <p className="pickup-status">
        {t(
          'Choose a term archive to recreate its attendance PDF on this device. The file stays on this device.',
          '选择周期存档文件，在本机重新生成出勤 PDF。文件不会上传。',
        )}
      </p>
      <label className="family-field" htmlFor={`${id}-archive`}>
        {t('Term archive file', '周期存档文件')}
        <input
          id={`${id}-archive`}
          type="file"
          accept=".json,application/json"
          disabled={state?.kind === 'reading'}
          onChange={(event) => void open(event.currentTarget.files?.[0])}
        />
      </label>
      {state?.kind === 'reading' && (
        <p role="status">{t('Generating…', '生成中…')}</p>
      )}
      {state?.kind === 'invalid' && (
        <p role="alert">
          {t(
            'This is not a term archive file from this app.',
            '这不是本应用的周期存档文件。',
          )}
        </p>
      )}
      {state?.kind === 'failed' && (
        <p role="alert">
          {t('Could not make the PDF. Try again.', '未能生成 PDF，请重试。')}
        </p>
      )}
      {state?.kind === 'ready' && (
        <div className="attendance-export-actions">
          <PdfDownload
            file={state.file}
            label={t(
              `Download PDF (${state.range})`,
              `下载 PDF（${state.range}）`,
            )}
          />
        </div>
      )}
    </details>
  );
}
