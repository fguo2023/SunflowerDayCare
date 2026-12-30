import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  validSchoolHours,
  type SchoolHours,
} from '../features/admin/openingTime';
import { hoursOnDay } from '../features/admin/schoolCalendar';
import {
  useSchoolDay,
  useSchoolMinute,
} from '../features/attendance/useSchoolDay';
import { formatClockTime, type ClockFormat } from './clockFormat';
import { useLocale } from './locale';

/**
 * Today's opening and closing times sit in the parent, teacher and admin
 * headers and on the display (owner, 2026-12-30). A signed-in page offers the school hours it watches;
 * the header follows every change the server confirms and shows nothing
 * until then.
 */
type Slot = {
  hours: SchoolHours | undefined;
  setHours: (hours: SchoolHours | undefined) => void;
};

const SlotContext = createContext<Slot | null>(null);

export function TodayClosingSlotProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [hours, setHours] = useState<SchoolHours>();
  return (
    <SlotContext.Provider value={{ hours, setHours }}>
      {children}
    </SlotContext.Provider>
  );
}

/** Shows today's hours in the header while this page is open. */
export function useTodayClosingInHeader(hours: SchoolHours | undefined) {
  const setHours = useContext(SlotContext)?.setHours;
  useEffect(() => {
    if (!setHours) return;
    setHours(hours);
    return () => setHours(undefined);
  }, [setHours, hours]);
}

export type TodayClosing =
  | { kind: 'closed'; name: string }
  | { kind: 'open'; openingTime: string; closingTime: string; past: boolean };

/**
 * A closure day that stays closed, or the hours that apply today:
 * the closure day's own hours, a holiday or weekend program, or the regular
 * hours. `time` is the school's HH:MM; nothing shows without valid hours.
 */
export function todayClosing(
  hours: SchoolHours | undefined,
  day: string,
  time: string,
): TodayClosing | undefined {
  const today = hoursOnDay(hours, day);
  if (!today) return undefined;
  if (today.closed && !today.calendar?.closureHours?.[day])
    return { kind: 'closed', name: today.closed };
  if (!validSchoolHours(today)) return undefined;
  return {
    kind: 'open',
    openingTime: today.openingTime,
    closingTime: today.closingTime,
    past: time >= today.closingTime,
  };
}

function formatSchoolTime(time: string, format: ClockFormat) {
  const [hour, minute] = time.split(':').map(Number);
  return formatClockTime(Date.UTC(2000, 0, 1, hour, minute), format, {
    timeZone: 'UTC',
  });
}

export function TodayClosingBadge() {
  return <TodayHoursBadge hours={useContext(SlotContext)?.hours} />;
}

/** Today's hours for pages without the shared header, such as the display. */
export function TodayHoursBadge({ hours }: { hours: SchoolHours | undefined }) {
  const { t, clockFormat } = useLocale();
  const day = useSchoolDay();
  const time = useSchoolMinute();
  const closing = todayClosing(hours, day, time);
  if (!closing) return null;
  if (closing.kind === 'closed')
    return (
      <p className="today-closing" data-state="closed">
        <span>{t('Closed today', '今日闭园')}</span>
        <strong>{closing.name}</strong>
      </p>
    );
  return (
    <p className="today-closing" data-state={closing.past ? 'past' : 'open'}>
      <span>
        {closing.past
          ? t('Done for today', '今日已毕园')
          : t('Open today', '今日开园')}
      </span>
      <strong>
        <time dateTime={closing.openingTime}>
          {formatSchoolTime(closing.openingTime, clockFormat)}
        </time>
        –
        <time dateTime={closing.closingTime}>
          {formatSchoolTime(closing.closingTime, clockFormat)}
        </time>
      </strong>
    </p>
  );
}
