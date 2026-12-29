import { useId, useState } from 'react';
import { useLocale } from '../../app/locale';
import { LeaveDetails } from './LeaveDetails';
import type { StudentLeave } from './studentLeaves';
import { FunTitle } from '../../app/FunTitle';

export function TeacherLeaveToday({
  students,
  leaves,
  day,
}: {
  students: readonly { id: string; name: string; active: boolean }[];
  leaves: ReadonlyMap<string, StudentLeave> | 'failed' | undefined;
  day: string;
}) {
  const { t } = useLocale();
  const listId = useId();
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const rows = students.flatMap(({ id, name, active }) => {
    if (!active || !leaves || leaves === 'failed') return [];
    const leave = leaves.get(id);
    return leave ? [{ name, leave }] : [];
  });
  const allOpen = rows.every(({ leave }) => expanded.has(leave.studentId));

  function toggleStudent(id: string) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <section className="panel family-panel teacher-today-leave">
      <div className="teacher-leave-heading">
        <h2>
          <FunTitle emoji="🍃">{t('On leave today', '今日葵籽请假')}</FunTitle>
        </h2>
        {rows.length > 0 && (
          <button
            className="secondary-button"
            type="button"
            aria-controls={listId}
            onClick={() =>
              setExpanded(
                allOpen
                  ? new Set()
                  : new Set(rows.map(({ leave }) => leave.studentId)),
              )
            }
          >
            {allOpen
              ? t('Collapse all', '全部收起')
              : t('Expand all', '全部展开')}
          </button>
        )}
      </div>
      {leaves === 'failed' ? (
        <p role="alert">
          {t('Could not load today’s leave.', '无法读取今日请假记录。')}
        </p>
      ) : leaves === undefined ? (
        <p role="status">{t('Loading…', '正在读取…')}</p>
      ) : rows.length === 0 ? (
        <p className="pickup-status">
          {t('No students are on leave today.', '今天没有学员请假。')}
        </p>
      ) : (
        <ul id={listId} role="list" className="teacher-leave-grid">
          {rows.map(({ name, leave }) => {
            const open = expanded.has(leave.studentId);
            const detailsId = listId + '-' + leave.id;
            return (
              <li
                key={leave.studentId}
                className="teacher-leave-card"
                data-expanded={open}
              >
                <button
                  type="button"
                  aria-expanded={open}
                  aria-controls={detailsId}
                  onClick={() => toggleStudent(leave.studentId)}
                >
                  {name}
                  {open && <span aria-hidden="true">−</span>}
                </button>
                <div id={detailsId} hidden={!open}>
                  {open && (
                    <LeaveDetails
                      leave={leave}
                      today={day}
                      studentName={name}
                    />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
