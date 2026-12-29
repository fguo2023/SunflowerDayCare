import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { SchoolStudent } from '../attendance/useStudentRoster';
import { useLocale } from '../../app/locale';

type Person = { id: string; name: string };

/** The roster's display name can be a nickname. Keep the registered name
 * searchable and visible for staff who need to distinguish two students. */
export function noteStudentName(
  student: Pick<SchoolStudent, 'name' | 'englishName'>,
) {
  const registered = student.englishName?.trim();
  if (
    !registered ||
    normalizedName(student.name) === normalizedName(registered)
  )
    return student.name;
  return student.name + ' (' + registered + ')';
}
type Group = 'student' | 'teacher';

function normalizedName(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/\s+/gu, '');
}

export function matchesName(name: string, query: string) {
  return normalizedName(name).includes(normalizedName(query));
}

export type NameSelection = {
  studentId: string;
  search?: string;
  authorUid?: string;
  authorSearch?: string;
};

/** The two selectors share one search area so the active filter is clear on
 * small screens. Teachers get the student selector only (owner, 2026-12-28):
 * View students opens a search over every student. */
export function StaffNoteFilters({
  date,
  students,
  teachers,
  selection,
  onChange,
}: {
  date: ReactNode;
  students: readonly Person[];
  teachers?: readonly Person[];
  selection: NameSelection;
  onChange: (next: NameSelection) => void;
}) {
  const { t } = useLocale();
  const [active, setActive] = useState<Group>();
  const panelId = useId();
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const student = {
    label: t('Student', '学生'),
    all: t('All students', '全部学生'),
    idle: t('View students', '查看学生'),
    search: t('Search all students', '搜索所有学生'),
    items: students,
    id: selection.studentId,
    query: selection.search ?? '',
    change: (id: string, query: string) =>
      onChange({ ...selection, studentId: id, search: query }),
  };
  const teacher = {
    label: t('Teacher', '老师'),
    all: t('All teachers', '全部老师'),
    idle: t('View teachers', '查看老师'),
    search: t('Search by teacher name', '搜索老师姓名'),
    items: teachers ?? [],
    id: selection.authorUid ?? '',
    query: selection.authorSearch ?? '',
    change: (id: string, query: string) =>
      onChange({ ...selection, authorUid: id, authorSearch: query }),
  };
  const field = active === 'student' ? student : teacher;
  const matches = active
    ? field.items.filter((item) => matchesName(item.name, field.query))
    : [];

  useEffect(() => {
    if (!active) return;
    input.current?.focus();
    function dismiss(event: Event) {
      if (
        event.target instanceof Node &&
        !container.current?.contains(event.target)
      )
        setActive(undefined);
    }
    // Closing on pointerdown would move the result or reset button before its click.
    document.addEventListener('click', dismiss);
    return () => document.removeEventListener('click', dismiss);
  }, [active]);

  function close() {
    setActive(undefined);
    trigger.current?.focus({ preventScroll: true });
  }
  function choose(id: string) {
    field.change(id, '');
    close();
  }
  function selector(group: Group, entry: typeof student) {
    const selected = entry.items.find((item) => item.id === entry.id);
    const value =
      selected?.name ||
      entry.query.trim() ||
      (entry.id ? entry.label : entry.idle);
    return (
      <div className="note-select">
        <span>{entry.label}</span>
        <button
          type="button"
          className="note-select-trigger"
          title={value}
          aria-expanded={active === group}
          aria-controls={active === group ? panelId : undefined}
          data-filtered={Boolean(entry.id || entry.query.trim())}
          onClick={(event) => {
            trigger.current = event.currentTarget;
            setActive(active === group ? undefined : group);
          }}
        >
          <span>{value}</span>
        </button>
      </div>
    );
  }
  return (
    <div
      className="board-filters note-toolbar"
      data-fields={teachers ? 3 : 2}
      onChange={(event) => {
        if (event.target instanceof HTMLSelectElement) setActive(undefined);
      }}
      ref={container}
      onKeyDown={(event) => {
        if (active && event.key === 'Tab') {
          const toolbar = event.currentTarget;
          requestAnimationFrame(() => {
            if (!toolbar.contains(document.activeElement)) setActive(undefined);
          });
        }
        if (
          active &&
          event.key === 'Escape' &&
          !event.nativeEvent.isComposing
        ) {
          event.preventDefault();
          close();
        }
      }}
    >
      {date}
      {selector('student', student)}
      {teachers && selector('teacher', teacher)}
      {active && (
        <div
          className="note-options"
          id={panelId}
          role="group"
          aria-label={field.search}
        >
          <input
            key={active}
            ref={input}
            type="search"
            autoComplete="off"
            enterKeyHint="search"
            placeholder={field.search}
            aria-label={field.search}
            value={field.query}
            onChange={(event) => field.change('', event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                if (matches.length === 1) choose(matches[0].id);
                else close();
              }
            }}
          />
          <div className="note-matches">
            <button
              type="button"
              aria-pressed={!field.id && !field.query.trim()}
              onClick={() => choose('')}
            >
              {field.all}
            </button>
            {matches.map((item) => (
              <button
                type="button"
                key={item.id}
                aria-pressed={item.id === field.id}
                onClick={() => choose(item.id)}
              >
                {item.name}
              </button>
            ))}
          </div>
          {!matches.length && (
            <p role="status">
              {t('No matching names.', '没有找到匹配的姓名。')}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
