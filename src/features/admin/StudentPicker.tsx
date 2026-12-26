import { useState } from 'react';
import { useLocale } from '../../app/locale';
import { ProgramBadge } from '../attendance/ProgramBadge';
import {
  enrollmentOf,
  type EnrollmentMap,
} from '../attendance/studentPrograms';

type PickerFilter = 'all' | 'regular' | 'weekend';

/**
 * Chooses one student for a roster action, shown as an open list: search by
 * name, narrow to the regular or the weekend program, and see each student's
 * program tag. Choosing a student calls onChange; the caller hides the list.
 */
export function StudentPicker({
  students,
  programs,
  onChange,
  emptyLabel,
  searchText,
}: {
  students: { id: string; name: string }[];
  /** Undefined while loading: no tags are shown and nobody is filtered out. */
  programs: EnrollmentMap | undefined;
  onChange: (studentId: string) => void;
  /** Shown when there is nobody to choose. */
  emptyLabel: string;
  /** Supply a search field in the surrounding toolbar instead of the panel. */
  searchText?: string;
}) {
  const { t } = useLocale();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<PickerFilter>('all');
  // Older records without a weekend enrollment list as regular, as in the
  // roster, so nobody is missing from both filters.
  const inFilter = (studentId: string, kind: PickerFilter) =>
    kind === 'all' ||
    !programs ||
    (kind === 'weekend') === enrollmentOf(programs, studentId).weekend;
  const filterCount = (kind: PickerFilter) =>
    students.filter((student) => inFilter(student.id, kind)).length;
  // A program with no students cannot be chosen.
  const activeFilter = filterCount(filter) > 0 ? filter : 'all';
  const search = (searchText ?? query).trim().toLocaleLowerCase();
  const shown = students.filter(
    (student) =>
      inFilter(student.id, activeFilter) &&
      (!search || student.name.toLocaleLowerCase().includes(search)),
  );
  const filters: { key: PickerFilter; label: string }[] = [
    { key: 'all', label: t('All students', '全部学员') },
    { key: 'regular', label: t('Regular', '常规班') },
    { key: 'weekend', label: t('Weekend', '周末班') },
  ];

  if (students.length === 0)
    return <p className="pickup-status">{emptyLabel}</p>;

  return (
    <div
      className="student-picker-panel"
      role="group"
      aria-label={t('Choose a student', '选择学员')}
    >
      {searchText === undefined && (
        <input
          type="search"
          className="student-picker-search"
          value={query}
          autoFocus
          placeholder={t('Search by name', '搜索学员姓名')}
          aria-label={t('Search by name', '搜索学员姓名')}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
      )}
      <div
        className="student-picker-filters"
        role="group"
        aria-label={t('Program', '班型')}
      >
        {filters.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            aria-pressed={activeFilter === key}
            disabled={filterCount(key) === 0}
            onClick={() => setFilter(key)}
          >
            {label} <strong>{filterCount(key)}</strong>
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="pickup-status">
          {t('No matching students.', '没有符合的学员。')}
        </p>
      ) : (
        <ul className="student-picker-list">
          {shown.map((student) => (
            <li key={student.id}>
              <button
                type="button"
                className="student-picker-option"
                onClick={() => onChange(student.id)}
              >
                <span className="student-picker-name">{student.name}</span>
                <ProgramBadge programs={programs} studentId={student.id} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
