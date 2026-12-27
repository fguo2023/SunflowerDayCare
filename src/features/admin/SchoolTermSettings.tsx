import type { DocumentReference } from 'firebase/firestore';
import { useId, useState } from 'react';
import { useLocale } from '../../app/locale';
import { PdfDownload } from '../attendance/AttendancePdfExport';
import type { SchoolStudent } from '../attendance/useStudentRoster';
import { SettingsHeading } from './SettingsHeading';
import { yearBefore } from './schoolStart';
import type { StudentPeriodSummary } from '../attendance/periodReport';
import {
  archiveRestoreInput,
  archivedDocumentDay,
  createTermArchive,
  maxArchiveBytes,
  parseTermArchive,
  type TermArchive,
} from './termArchive';
import {
  daysToTermEnd,
  deleteTermDocuments,
  prepareTermClearing,
  restoreProblem,
  restoreTermDocuments,
  saveTerm,
  schoolTermStatus,
  shiftDay,
  latestTermEnd,
  termProblem,
  termStartMaxDays,
  yearAfter,
  type ClearProgress,
  type Period,
  type RestoreProgress,
  type TermDocument,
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
            'Choose an opening day up to one year ago or 400 days ahead. The end day defaults to a year later and can be up to 18 months later. The weekend program and closure dates follow the term. From 15 days before the end, export and save both files, clear the history, then set the new dates here.',
            '开园日最早可选一年前，最晚可选 400 天后。结束日默认在一年后，最长可到 18 个月后。周末班和闭园日按这个周期设置。周期结束前 15 天起，按提醒导出并保存两个文件，清除历史数据，再回到这里设置新周期。',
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
                    max={start ? latestTermEnd(start) : undefined}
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
            'The end day must come after the opening day, not before today, and at most 18 months after the opening day.',
            '结束日须晚于开园日、不早于今天，且在开园日后 18 个月以内。',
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
  expanded,
  onToggle,
}: {
  school: DocumentReference;
  uid: string;
  today: string;
  state: SchoolTermState;
  schoolName: string;
  students: readonly SchoolStudent[];
  expanded: boolean;
  onToggle: () => void;
}) {
  const { t } = useLocale();
  const id = useId();
  const status = schoolTermStatus(state, today);
  const title = t('Export and clear term data', '导出与清除周期数据');
  return (
    <section
      id="school-term-data"
      className="panel school-settings school-term school-term-data"
      aria-labelledby={`${id}-data-heading`}
    >
      <SettingsHeading
        id={`${id}-data-heading`}
        title={title}
        heading={
          <button
            type="button"
            className="school-term-toggle"
            aria-controls={`${id}-actions`}
            aria-expanded={expanded}
            onClick={onToggle}
          >
            <span>{title}</span>
            <span className="leave-review-chevron" aria-hidden="true" />
          </button>
        }
      >
        <p>
          {t(
            'Step 1 makes the attendance PDF: a school summary and monthly attendance, absences and leave for each student. Export it again before each clearing.',
            '第 1 步生成出勤 PDF，包含园所汇总和每名学员的月度出勤、缺席与请假记录。每次清除前请重新导出。',
          )}
        </p>
        <p>
          {t(
            'Step 2 first makes the term archive file, holding every record it is about to delete and the PDF’s summary, then deletes once you have downloaded it. It removes attendance and archives, leave and requests, daily lists, pickup estimates and activity logs before today. Student profiles, accounts, parent links, teachers, closure days and settings stay. Clearing is available at any time; the days left until the term’s end day are shown first.',
            '第 2 步先生成周期存档文件（含即将删除的全部记录和 PDF 的汇总），下载后再删除。删除今天以前的出勤及归档、请假及申请、当日名单、接领预估和操作记录；学员档案、账号、家长关联、教师、闭园日和园所设置都会保留。随时可以清除，清除前会提示距周期结束日还有几天。',
          )}
        </p>
        <p>
          {t(
            'Step 3 opens a term archive file on this device: it recreates that term’s PDF, or writes its records back (never over existing ones). The app does not keep the PDF or the archive file. Set the new dates under New term in School settings.',
            '第 3 步在本机打开周期存档文件：重新生成该周期的 PDF，或把记录写回（不覆盖已有记录）。应用不保存 PDF 和存档文件。设置新周期请到园所设置的「新学期开园」。',
          )}
        </p>
      </SettingsHeading>
      <div className="school-term-end" id={`${id}-actions`} hidden={!expanded}>
        {status.kind === 'none' ? (
          <p role="status" className="pickup-status">
            {state.termStart
              ? t(
                  'No earlier records to export or clear.',
                  '暂无可导出或清除的历史记录。',
                )
              : t('No term set.', '尚未设置周期。')}
          </p>
        ) : (
          <TermEnd
            school={school}
            uid={uid}
            today={today}
            status={status}
            schoolName={schoolName}
            students={students}
          />
        )}
        <TermArchiveStep
          school={school}
          uid={uid}
          today={today}
          state={state}
        />
      </div>
    </section>
  );
}

type Clearing =
  | { phase: 'summarizing' }
  | ClearProgress
  | {
      phase: 'backup';
      resetBefore: string;
      documents: TermDocument[];
      file: File;
    }
  | { phase: 'done'; deleted: number }
  | { phase: 'failed' };

function TermEnd({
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
  status: Exclude<SchoolTermStatus, { kind: 'none' }>;
  schoolName: string;
  students: readonly SchoolStudent[];
}) {
  const { locale, t } = useLocale();
  const { day, range } = useTermWords();
  const [file, setFile] = useState<File>();
  // The PDF's summaries, kept for the archive file made before clearing.
  const [summaries, setSummaries] = useState<StudentPeriodSummary[]>();
  const [exporting, setExporting] = useState<
    { done: number; total: number } | 'building' | 'failed'
  >();
  const [downloaded, setDownloaded] = useState(false);
  // The clear button first asks whether the data was exported and saved.
  const confirmTitle = useId();
  const [confirming, setConfirming] = useState(false);
  const [clearing, setClearing] = useState<Clearing>();
  const [backupSaved, setBackupSaved] = useState(false);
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
    ['summarizing', 'scanning', 'deleting'].includes(clearing.phase);

  async function summarize(target: Period) {
    const { loadPeriodSummary } = await import('./schoolTermExport');
    return loadPeriodSummary(
      school,
      target,
      today,
      students,
      locale,
      (done, total) => setExporting({ done, total }),
    );
  }

  async function exportPeriod() {
    if (!period) return;
    setExporting({ done: 0, total: 1 });
    setFile(undefined);
    setDownloaded(false);
    try {
      const loaded = await summarize(period);
      setSummaries(loaded);
      setExporting('building');
      const { buildPeriodPdf } = await import('../attendance/attendancePdf');
      const pdf = await buildPeriodPdf(
        loaded,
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
      setExporting(undefined);
    } catch {
      setExporting('failed');
    }
  }

  // Finds the records, then offers them as the archive file before deleting.
  async function prepare() {
    setConfirming(false);
    setBackupSaved(false);
    try {
      let summary = summaries;
      if (!summary && period) {
        setClearing({ phase: 'summarizing' });
        summary = await summarize(period);
        setExporting(undefined);
      }
      setClearing({ phase: 'scanning', checked: 0, total: 1 });
      const { resetBefore, documents } = await prepareTermClearing(
        school,
        uid,
        today,
        setClearing,
      );
      const records = documents.map(({ ref, data }) => ({
        path: ref.path.slice(school.path.length + 1),
        data: data as Record<string, unknown>,
      }));
      const days = records.flatMap(
        (record) => archivedDocumentDay(record) ?? [],
      );
      const span = period ?? {
        startDate: days.reduce((a, b) => (a < b ? a : b), resetBefore),
        endDate: shiftDay(resetBefore, -1),
      };
      const archive = createTermArchive(
        { schoolName, startDate: span.startDate, endDate: span.endDate },
        summary ?? [],
        new Date(),
        {
          schoolId: school.id,
          clearedBefore: resetBefore,
          documents: records,
        },
      );
      setClearing({ phase: 'backup', resetBefore, documents, file: archive });
    } catch {
      setClearing({ phase: 'failed' });
    }
  }

  async function remove(resetBefore: string, documents: TermDocument[]) {
    setClearing({ phase: 'deleting', deleted: 0, total: documents.length });
    try {
      const deleted = await deleteTermDocuments(
        school,
        resetBefore,
        documents,
        setClearing,
      );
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
    <>
      {period && (
        <div className="school-term-step" data-step="export">
          <div>
            <h3>
              <span className="term-step-number">1</span>
              {t('Export attendance', '导出出勤')}
            </h3>
            <p className="pickup-status">{range(period)}</p>
          </div>
          <div className="attendance-export-actions">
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
          {exporting === 'failed' && (
            <p role="alert">
              {t(
                'Could not export. Check the connection and try again.',
                '导出失败，请检查网络后重试。',
              )}
            </p>
          )}
        </div>
      )}
      <div className="school-term-step" data-step="clear">
        <div>
          <h3>
            <span className="term-step-number">2</span>
            {status.kind === 'resetting'
              ? t('Finish clearing', '完成清除')
              : t('Archive and clear', '存档并清除')}
          </h3>
          <p className="pickup-status">
            {before !== undefined
              ? t(`Before ${day(before)}`, `${day(before)}以前`)
              : t('Cleared through yesterday', '已清除至昨天')}
          </p>
        </div>
        {clearing?.phase === 'backup' ? (
          <div className="school-term-backup">
            <p role="status">
              {t(
                `Found ${clearing.documents.length} records. Download the term archive file and keep it safe before deleting.`,
                `找到 ${clearing.documents.length} 条记录。请先下载周期存档文件并妥善保存，再删除。`,
              )}
            </p>
            <div className="attendance-export-actions">
              <PdfDownload
                file={clearing.file}
                label={t('Download term archive file', '下载周期存档文件')}
                onClick={() => setBackupSaved(true)}
              />
              <button
                className="secondary-button delete-school-button"
                type="button"
                disabled={!backupSaved}
                onClick={() =>
                  void remove(clearing.resetBefore, clearing.documents)
                }
              >
                {t('Saved — delete now', '已保存，开始删除')}
              </button>
            </div>
          </div>
        ) : (
          !confirming && (
            <button
              className="secondary-button delete-school-button"
              type="button"
              disabled={before === undefined || running || generating}
              onClick={() =>
                status.kind === 'resetting'
                  ? void prepare()
                  : setConfirming(true)
              }
            >
              {clearLabel}
            </button>
          )
        )}
        {clearing?.phase === 'summarizing' && (
          <p role="status">
            {t('Reading the attendance…', '正在读取出勤记录…')}
          </p>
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
      </div>
      {before !== undefined && confirming && (
        <div
          className="school-term-confirm"
          role="alertdialog"
          aria-labelledby={confirmTitle}
        >
          <h3 id={confirmTitle}>
            {t('Confirm permanent deletion', '确认永久清除')}
          </h3>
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
                )}
          </p>
          <p>
            {t(
              `Next, the records before ${day(before)} are gathered into a term archive file. Download it, then delete. Without that file the records cannot be recovered.`,
              `接下来会把${day(before)}以前的记录生成周期存档文件，下载后再删除。没有这个文件，记录将无法恢复。`,
            )}
          </p>
          <div className="school-settings-actions">
            <button
              className="primary-button delete-school-button"
              type="button"
              onClick={() => void prepare()}
            >
              {t('Make the archive file', '生成存档文件')}
            </button>
            <button
              className="secondary-button"
              type="button"
              autoFocus
              onClick={() => setConfirming(false)}
            >
              {t('Cancel', '取消')}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

/**
 * Opens an earlier term's archive file (owner, 2026-12-26): redraws its PDF,
 * or writes its records back. The file is read on this device only.
 */
function TermArchiveStep({
  school,
  uid,
  today,
  state,
}: {
  school: DocumentReference;
  uid: string;
  today: string;
  state: SchoolTermState;
}) {
  const { locale, t } = useLocale();
  const id = useId();
  const { day, range } = useTermWords();
  const [archive, setArchive] = useState<TermArchive>();
  const [reading, setReading] = useState<
    'reading' | 'invalid' | 'building' | 'failed'
  >();
  const [pdf, setPdf] = useState<File>();
  const [fileName, setFileName] = useState<string>();
  const [dragging, setDragging] = useState(false);
  const [restoring, setRestoring] = useState<
    | 'confirm'
    | RestoreProgress
    | { phase: 'done'; written: number }
    | { phase: 'failed' }
  >();
  const restore = archive && archiveRestoreInput(archive);
  const firstDay = restore?.documents
    .map(({ day: dated }) => dated)
    .reduce((a, b) => (a < b ? a : b));
  const problem =
    restore && firstDay
      ? restore.schoolId !== school.id
        ? 'school'
        : restoreProblem(
            state,
            { clearedBefore: restore.clearedBefore, firstDay },
            today,
          )
      : undefined;
  const busy =
    reading === 'reading' ||
    reading === 'building' ||
    (typeof restoring === 'object' &&
      (restoring.phase === 'checking' || restoring.phase === 'writing'));

  async function open(file: File | undefined) {
    setFileName(file?.name);
    setArchive(undefined);
    setPdf(undefined);
    setRestoring(undefined);
    if (!file) return setReading(undefined);
    if (file.size > maxArchiveBytes) return setReading('invalid');
    setReading('reading');
    const parsed = parseTermArchive(await file.text());
    setReading(parsed ? undefined : 'invalid');
    setArchive(parsed);
  }

  async function makePdf(source: TermArchive) {
    setReading('building');
    try {
      const { buildPeriodPdf } = await import('../attendance/attendancePdf');
      const made = await buildPeriodPdf(
        source.students,
        {
          schoolName: source.schoolName,
          startDate: source.startDate,
          endDate: source.endDate,
        },
        locale,
      );
      setPdf(
        new File(
          [made],
          `sunflower-attendance-${source.startDate}-${source.endDate}.pdf`,
          { type: made.type },
        ),
      );
      setReading(undefined);
    } catch {
      setReading('failed');
    }
  }

  async function write() {
    if (!restore) return;
    setRestoring({ phase: 'checking', checked: 0, total: 1 });
    try {
      const written = await restoreTermDocuments(
        school,
        uid,
        today,
        restore,
        setRestoring,
      );
      setRestoring({ phase: 'done', written });
    } catch {
      setRestoring({ phase: 'failed' });
    }
  }

  const problems = {
    school: t(
      'This archive is from another school.',
      '这个存档属于其他园所，不能恢复到本园。',
    ),
    clearing: t(
      'Finish the clearing in progress first.',
      '请先完成正在进行的清除。',
    ),
    'not-cleared': t(
      'These records have not been cleared here yet, so there is nothing to restore.',
      '这些记录在本园尚未清除，无需恢复。',
    ),
    'too-old': t(
      'Records older than about two years cannot be restored.',
      '约两年以前的记录无法恢复。',
    ),
  };

  return (
    <div className="school-term-step" data-step="archive">
      <h3>
        <span className="term-step-number">3</span>
        {t('Earlier terms', '以前周期')}
      </h3>
      <label
        className="school-term-file"
        htmlFor={`${id}-archive`}
        data-chosen={fileName ? '' : undefined}
        data-dragging={dragging ? '' : undefined}
        onDragOver={(event) => {
          if (busy) return;
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          if (!busy) void open(event.dataTransfer.files[0]);
        }}
      >
        <svg
          className="school-term-file-icon"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
          <path d="M14 3v5h5M12 18v-6M9.5 14.5 12 12l2.5 2.5" />
        </svg>
        <span className="school-term-file-text">
          <strong>
            {fileName ?? t('Choose a term archive file', '选择周期存档文件')}
          </strong>
          <span>
            {fileName
              ? t('Change file', '更换文件')
              : t(
                  'Or drop the .json file · not uploaded',
                  '或拖入 .json 文件 · 不会上传',
                )}
          </span>
        </span>
        <input
          id={`${id}-archive`}
          type="file"
          accept=".json,application/json"
          disabled={busy}
          onChange={(event) => void open(event.currentTarget.files?.[0])}
        />
      </label>
      {reading === 'reading' && <p role="status">{t('Reading…', '读取中…')}</p>}
      {reading === 'invalid' && (
        <p role="alert">
          {t(
            'This is not a term archive file from this app.',
            '这不是本应用的周期存档文件。',
          )}
        </p>
      )}
      {archive && (
        <>
          <p className="pickup-status">
            {range({ startDate: archive.startDate, endDate: archive.endDate })}
            {restore &&
              t(
                ` · ${restore.documents.length} records`,
                ` · ${restore.documents.length} 条记录`,
              )}
          </p>
          <div className="attendance-export-actions">
            {archive.students.length > 0 &&
              (pdf ? (
                <PdfDownload file={pdf} label={t('Download PDF', '下载 PDF')} />
              ) : (
                <button
                  className="primary-button"
                  type="button"
                  disabled={busy}
                  onClick={() => void makePdf(archive)}
                >
                  {reading === 'building'
                    ? t('Generating…', '生成中…')
                    : t('Recreate the PDF', '重新生成 PDF')}
                </button>
              ))}
            {restore && restoring === undefined && (
              <button
                className="secondary-button"
                type="button"
                disabled={busy || problem !== undefined}
                onClick={() => setRestoring('confirm')}
              >
                {t('Restore the records', '恢复数据')}
              </button>
            )}
          </div>
          {reading === 'failed' && (
            <p role="alert">
              {t(
                'Could not make the PDF. Try again.',
                '未能生成 PDF，请重试。',
              )}
            </p>
          )}
          {restore && problem && <p role="status">{problems[problem]}</p>}
          {!restore && (
            <p className="pickup-status">
              {t(
                'This older archive holds the PDF summary only; it cannot restore records.',
                '这是旧版存档，只含 PDF 汇总，不能恢复记录。',
              )}
            </p>
          )}
        </>
      )}
      {restore && firstDay && restoring === 'confirm' && (
        <div
          className="school-term-confirm"
          role="alertdialog"
          aria-label={t('Confirm restore', '确认恢复数据')}
        >
          <h3>{t('Restore the records?', '确认恢复数据？')}</h3>
          <p>
            {t(
              `${restore.documents.length} records from ${day(firstDay)} to before ${day(restore.clearedBefore)} are written back. Records that are there stay as they are. The next clearing deletes the restored records again.`,
              `将把 ${restore.documents.length} 条记录写回（${day(firstDay)}至${day(restore.clearedBefore)}以前）。已有的记录保持不变。下次清除时，恢复的记录会再次删除。`,
            )}
          </p>
          <div className="school-settings-actions">
            <button
              className="primary-button"
              type="button"
              onClick={() => void write()}
            >
              {t('Restore', '确认恢复')}
            </button>
            <button
              className="secondary-button"
              type="button"
              onClick={() => setRestoring(undefined)}
            >
              {t('Cancel', '取消')}
            </button>
          </div>
        </div>
      )}
      {typeof restoring === 'object' && restoring.phase === 'checking' && (
        <p role="status">
          {t(
            `Checking existing records… ${restoring.checked} / ${restoring.total}`,
            `正在检查已有记录… ${restoring.checked} / ${restoring.total}`,
          )}
        </p>
      )}
      {typeof restoring === 'object' && restoring.phase === 'writing' && (
        <p role="status">
          {t(
            `Writing… ${restoring.written} / ${restoring.total}`,
            `正在写回… ${restoring.written} / ${restoring.total}`,
          )}
        </p>
      )}
      {typeof restoring === 'object' && restoring.phase === 'done' && (
        <p role="status">
          {t(
            `Restored: ${restoring.written} records written back.`,
            `恢复完成，共写回 ${restoring.written} 条记录。`,
          )}
        </p>
      )}
      {typeof restoring === 'object' && restoring.phase === 'failed' && (
        <p role="alert">
          {t(
            'Restoring stopped. Open the file again later to write the rest.',
            '恢复中断，可稍后重新打开文件继续写回剩余记录。',
          )}
        </p>
      )}
    </div>
  );
}
