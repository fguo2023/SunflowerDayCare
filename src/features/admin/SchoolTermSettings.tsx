import type { DocumentReference } from 'firebase/firestore';
import { useId, useState } from 'react';
import { useLocale } from '../../app/locale';
import { PdfDownload } from '../attendance/AttendancePdfExport';
import type { SchoolStudent } from '../attendance/useStudentRoster';
import { yearBefore } from './schoolStart';
import {
  clearBeforeTerm,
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

export type TermShortcut = 'settings' | 'students' | 'pending' | 'linked';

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
                `This term ends on ${day(status.termEnd)}: ${status.daysLeft} days left. Export and keep the data, clear the history, then set the new opening day and end day.`,
                `本周期将于${day(status.termEnd)}结束，还剩 ${status.daysLeft} 天。请导出并保存数据，清除历史数据，然后重新设置新的开园日与结束日。`,
              )
            : t(
                `This term ended on ${day(status.termEnd)}. Export and keep the data, clear the history, then set the new opening day and end day.`,
                `本周期已于${day(status.termEnd)}结束。请导出并保存数据，清除历史数据，然后重新设置新的开园日与结束日。`,
              )}
      </p>
      <div className="school-term-shortcuts">
        <button
          className="primary-button"
          type="button"
          onClick={() => onOpen('settings')}
        >
          {status.kind === 'ending'
            ? t('Export, clear and set the new term', '导出、清除并设置新周期')
            : t('Continue clearing', '继续清除')}
        </button>
        {status.kind === 'ending' && (
          <>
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

/** School settings: the next opening day, the export and the clearing. */
export function SchoolTermSettings({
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
      <h2 id={`${id}-heading`}>{t('New term', '新学期开园')}</h2>
      <p className="pickup-status">
        {t(
          'Set the term: the day it opens (up to a year back) and the day it ends, for example December 28 to December 28 the next year; the end day is a year after the opening day unless you change it. Closure days and the weekend program follow the term. From 15 days before the term ends, administrators are reminded: export and keep the data, clear the history, then set the new opening day and end day here. Students, accounts, parent links, teachers and settings stay.',
          '设置周期：开园日（最早可选一年前）和结束日，例如 12 月 28 日开园、来年 12 月 28 日结束；结束日默认为开园日一年后，可修改。假期（闭园日）和周末班都按这个周期。周期结束前 15 天起，管理员会看到提醒：导出并保存数据，清除历史数据，然后在这里重新设置新的开园日与结束日。学员、账号、家长关联、教师和园所设置都会保留。',
        )}
      </p>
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
            <p className="pickup-status">
              {t(
                'The weekend program takes the same dates.',
                '周末班的起止日期会一并改为这个周期。',
              )}
            </p>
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
          <div className="board-links">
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
          </div>
        ))}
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

/**
 * The term's export and clearing, as the last card of School settings
 * (owner, 2026-12-26). Shown once the term has an opening day.
 */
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
  if (status.kind === 'none') return null;
  return (
    <section
      id="school-term-data"
      className="panel school-settings school-term school-term-data"
      aria-labelledby={`${id}-data-heading`}
    >
      <h2 id={`${id}-data-heading`}>
        {t('Export and clear term data', '导出与清除周期数据')}
      </h2>
      {endOpen ? (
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
  // Clearing deletes before the opening day once it has come, or before
  // today when done early; undefined when today's early clearing is done.
  const before =
    status.kind === 'resetting' ? status.resetBefore : status.clearBefore;
  const early = status.kind === 'upcoming';
  const running =
    clearing !== undefined &&
    (clearing.phase === 'scanning' || clearing.phase === 'deleting');

  async function exportPeriod() {
    if (!period) return;
    setExporting({ done: 0, total: 1 });
    setFile(undefined);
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
  const clearLabel =
    status.kind === 'resetting'
      ? t('Continue clearing', '继续清除')
      : status.kind === 'ending'
        ? t('Clear the history before today', '清除今天以前的历史数据')
        : early
          ? t('Clear data before today', '提前清除今天以前的数据')
          : t('Clear data before the opening day', '清除开园日以前的数据');

  return (
    <div className="school-term-end">
      {period && (
        <>
          <h3>{t('1. Export', '第 1 步 导出')}</h3>
          <p className="pickup-status">
            {t(
              `One PDF for ${range(period)}: a summary page, then a page per student showing each month — regular days, weekend and holiday program days attended, absences and leave — with the absent and leave dates. Days still to come are not in it yet; export again before each clearing. The file is made on this device and is not stored by the app.`,
              `一个 PDF，范围为${range(period)}：首页为全部学员合计，之后每名学员一页，按月列出常规出勤、周末班、假期班、缺席、请假天数及缺席和请假日期。尚未到来的日子还没有记录，每次清除前请再导出一次。文件只在本设备生成，应用不保存。`,
            )}
          </p>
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
                disabled={exporting !== undefined && exporting !== 'failed'}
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
        </>
      )}
      <h3>
        {status.kind === 'resetting'
          ? t('Finish clearing', '完成清除')
          : t('2. Clear', '第 2 步 清除')}
      </h3>
      {status.kind === 'ending' && before === undefined ? (
        <p className="pickup-status">
          {t(
            'The history before today has been cleared. Now set the new opening day and end day above.',
            '今天以前的历史数据已清除。请在上方重新设置新的开园日与结束日。',
          )}
        </p>
      ) : before === undefined ? (
        <p className="pickup-status">
          {t(
            `The data before today has been cleared. The records from today up to the opening day (${day(status.kind === 'resetting' ? status.resetBefore : status.termStart)}) can be cleared later, at the latest on the opening day.`,
            `今天以前的数据已清除。今天起到开园日（${day(status.kind === 'resetting' ? status.resetBefore : status.termStart)}）前的记录，可以以后再清除，最晚在开园日清除。`,
          )}
        </p>
      ) : (
        <p className="pickup-status">
          {status.kind === 'resetting'
            ? t(
                `The earlier clearing stopped before it finished (for example at the daily limit of the free plan). Continue it to delete the rest of the data before ${day(before)}.`,
                `上次清除没有完成（例如达到免费套餐每日写入上限）。继续清除，删除${day(before)}以前剩余的数据。`,
              )
            : t(
                `Permanently deletes attendance (daily records, archives and TV copies), leave, parent leave requests, day lists, pickup estimates and the activity log dated before ${day(before)}. Students, accounts, parent links, teachers, closure days and settings stay; graduate records keep their 10-year rule. It cannot be undone.${early ? ` You can clear early, before the opening day: records from today up to the opening day stay, and are cleared on or after the opening day.` : ''}`,
                `永久删除${day(before)}以前的出勤（每日记录、归档和显示屏副本）、请假、家长请假申请、当日名单、接领预估和操作记录。学员、账号、家长关联、教师、闭园日和园所设置都会保留；毕业学员记录仍按 10 年规则保存。删除后无法恢复。${early ? '可以在开园日前提前清除：今天起到开园日前的记录会保留，到开园日后再清除。' : ''}`,
              )}
        </p>
      )}
      {before !== undefined && !confirming && (
        <button
          className="primary-button delete-school-button"
          type="button"
          disabled={running}
          onClick={() =>
            status.kind === 'resetting' ? void clear() : setConfirming(true)
          }
        >
          {clearLabel}
        </button>
      )}
      {before !== undefined && confirming && (
        <div className="school-term-confirm" role="alertdialog">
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
        disabled={running}
        onClick={onClose}
      >
        {t('Close export and clearing', '关闭导出与清除')}
      </button>
    </div>
  );
}
