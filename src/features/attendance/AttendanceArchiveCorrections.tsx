import {
  collection,
  doc,
  getDocsFromServer,
  serverTimestamp,
  setDoc,
  Timestamp,
  type DocumentReference,
} from 'firebase/firestore';
import { useEffect, useRef, useState } from 'react';
import { useLocale } from '../../app/locale';
import { SchoolTime } from '../pickup/SchoolTime';
import { schoolTimeZone } from '../pickup/schoolPickupTime';
import type { SchoolStudent } from './useStudentRoster';

const localTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: schoolTimeZone,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export async function saveAttendanceCorrection(
  school: DocumentReference,
  day: string,
  recordId: string,
  clockOutAt: Timestamp,
  reason: string,
  actorUid: string,
) {
  await setDoc(
    doc(school, 'attendanceArchives', day, 'corrections', recordId),
    {
      clockOutAt,
      recordedAt: serverTimestamp(),
      recordedBy: actorUid,
      reason: reason.trim(),
    },
  );
}

type AuditRow = {
  id: string;
  studentId: string;
  clockInAt: number;
  correction?: {
    clockOutAt: Timestamp;
    recordedAt: Timestamp;
    recordedBy: string;
    reason: string;
  };
};

export function AttendanceArchiveCorrections({
  school,
  day,
  students,
  actorUid,
  onSaved,
}: {
  school: DocumentReference;
  day: string;
  students: SchoolStudent[];
  actorUid: string;
  onSaved: () => void;
}) {
  const { t } = useLocale();
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [selected, setSelected] = useState('');
  const [time, setTime] = useState('');
  const [reason, setReason] = useState('');
  const [offset, setOffset] = useState('');
  const panel = useRef<HTMLDetailsElement>(null);
  const [status, setStatus] = useState<
    'loading' | 'load-failed' | 'ready' | 'saving' | 'saved' | 'save-failed'
  >('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const archive = doc(school, 'attendanceArchives', day);
    void Promise.all([
      getDocsFromServer(collection(archive, 'records')),
      getDocsFromServer(collection(archive, 'corrections')),
    ]).then(
      ([records, corrections]) => {
        if (!active) return;
        const correctionsById = new Map(
          corrections.docs.map((entry) => [
            entry.id,
            entry.data() as AuditRow['correction'],
          ]),
        );
        setRows(
          records.docs.flatMap((record) => {
            const { studentId, clockInAt, clockOutAt } = record.data();
            const correction = correctionsById.get(record.id);
            if (
              typeof studentId !== 'string' ||
              !(clockInAt instanceof Timestamp) ||
              (clockOutAt !== null && !correction)
            )
              return [];
            return [
              {
                id: record.id,
                studentId,
                clockInAt: clockInAt.toMillis(),
                correction,
              },
            ];
          }),
        );
        setStatus('ready');
      },
      () => {
        if (active) setStatus('load-failed');
      },
    );
    return () => {
      active = false;
    };
  }, [school, day, attempt]);

  const row = rows.find(({ id }) => id === selected);
  const options =
    time && row
      ? ['-07:00', '-08:00']
          .map((zone) => ({
            zone,
            at: Date.parse(`${day}T${time}:00${zone}`),
          }))
          .filter(
            ({ at }) => Number.isFinite(at) && localTime.format(at) === time,
          )
      : [];
  const chosen =
    options.length === 1
      ? options[0]
      : options.find(({ zone }) => zone === offset);

  async function save() {
    if (!row || !chosen || !reason.trim()) return;
    setStatus('saving');
    try {
      await saveAttendanceCorrection(
        school,
        day,
        row.id,
        Timestamp.fromMillis(chosen.at),
        reason,
        actorUid,
      );
      setSelected('');
      setTime('');
      setReason('');
      setStatus('saved');
      setAttempt((value) => value + 1);
      onSaved();
    } catch {
      setStatus('save-failed');
    }
  }

  const name = (id: string) =>
    students.find((student) => student.id === id)?.name ?? id;
  return (
    <details className="attendance-history" ref={panel}>
      <summary>{t('Archived clock-out corrections', '归档签退补记')}</summary>
      {status === 'loading' && (
        <p role="status">
          {t('Loading archived attendance…', '正在读取归档出勤…')}
        </p>
      )}
      {status === 'load-failed' && (
        <button
          type="button"
          className="secondary-button"
          onClick={() => {
            setStatus('loading');
            setAttempt((value) => value + 1);
          }}
        >
          {t('Retry loading archived records', '重试读取归档记录')}
        </button>
      )}
      {status !== 'loading' &&
        status !== 'load-failed' &&
        rows.length === 0 && (
          <p>
            {t(
              'No missing clock-outs in this archive.',
              '此日期的归档里没有遗漏的签退。',
            )}
          </p>
        )}
      {rows.some(({ correction }) => !correction) && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <p>
            {t(
              'Verify the actual handoff before recording the clock-out. The original archive and pickup history are retained.',
              '请核实实际交接后再补记签退。原始归档和接领历史会保留。',
            )}
          </p>
          <label className="family-field">
            {t('Archived check-in', '归档签到记录')}
            <select
              required
              value={selected}
              onChange={(event) => setSelected(event.target.value)}
            >
              <option value="">{t('Select a record', '选择一条记录')}</option>
              {rows
                .filter(({ correction }) => !correction)
                .map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {name(entry.studentId)} ·{' '}
                    {localTime.format(entry.clockInAt)}
                  </option>
                ))}
            </select>
          </label>
          <label className="family-field">
            {t('Actual clock-out time (Los Angeles)', '实际签退时间（洛杉矶）')}
            <input
              type="time"
              required
              value={time}
              onChange={(event) => {
                setTime(event.target.value);
                setOffset('');
              }}
            />
          </label>
          {options.length > 1 && (
            <label className="family-field">
              {t(
                'Choose which occurrence of this time',
                '请选择重复时段中的一次',
              )}
              <select
                required
                value={offset}
                onChange={(event) => setOffset(event.target.value)}
              >
                <option value="">
                  {t('Choose a time offset', '选择时区偏移')}
                </option>
                {options.map(({ zone }) => (
                  <option key={zone} value={zone}>
                    UTC{zone}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="family-field">
            {t('Reason', '补记原因')}
            <input
              required
              maxLength={200}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <button
            type="submit"
            className="secondary-button"
            disabled={
              !chosen ||
              chosen.at < (row?.clockInAt ?? 0) ||
              chosen.at > Date.now() ||
              !reason.trim() ||
              status === 'saving'
            }
          >
            {t('Save correction', '保存补记')}
          </button>
          <button
            type="button"
            className="secondary-button"
            disabled={status === 'saving'}
            onClick={() => {
              setSelected('');
              setTime('');
              setOffset('');
              setReason('');
              if (panel.current) panel.current.open = false;
            }}
          >
            {t('Cancel', '取消')}
          </button>
        </form>
      )}
      {status === 'save-failed' && (
        <p role="alert">
          {t('Could not save the correction.', '未能保存补记。')}
        </p>
      )}
      {rows.map(
        ({ id, studentId, correction }) =>
          correction && (
            <p key={id}>
              {name(studentId)} · {t('Corrected clock-out', '补记签退')}{' '}
              <SchoolTime at={correction.clockOutAt.toMillis()} /> ·{' '}
              {correction.reason}
              {' · '}
              {t('Recorded by', '记录人')} {correction.recordedBy}{' '}
              {new Intl.DateTimeFormat(undefined, {
                timeZone: schoolTimeZone,
                dateStyle: 'short',
                timeStyle: 'short',
              }).format(correction.recordedAt.toMillis())}
            </p>
          ),
      )}
    </details>
  );
}
