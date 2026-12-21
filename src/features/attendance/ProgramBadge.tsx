import { useLocale } from '../../app/locale';
import {
  enrollmentOf,
  type EnrollmentMap,
  type StudentEnrollment,
} from './studentPrograms';

export type ProgramBadgeKind = 'regular' | 'weekend' | 'both' | 'holiday';

export function programBadgeKind({
  regular,
  weekend,
}: StudentEnrollment): ProgramBadgeKind {
  if (regular && weekend) return 'both';
  if (weekend) return 'weekend';
  return regular ? 'regular' : 'holiday';
}

/**
 * What a student enrolled in, coloured as on the roster. Nothing is shown
 * until the enrollments have loaded, so no one is mislabelled as regular.
 */
export function ProgramBadge({
  programs,
  studentId,
}: {
  programs: EnrollmentMap | undefined;
  studentId: string;
}) {
  const { t } = useLocale();
  if (!programs) return null;
  const kind = programBadgeKind(enrollmentOf(programs, studentId));
  const labels: Record<ProgramBadgeKind, string> = {
    regular: t('Regular', '常规班'),
    weekend: t('Weekend', '周末班'),
    both: t('Regular + weekend', '常规班 + 周末班'),
    holiday: t('Holiday only', '仅假期班'),
  };
  return (
    <span className="student-program-badge" data-program={kind}>
      {labels[kind]}
    </span>
  );
}
