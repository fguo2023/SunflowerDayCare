/** Line icons for the teacher views (owner, 2026-12-28). Decorative only. */
export type TeacherTab =
  | 'pickup'
  | 'attendance'
  | 'leave'
  | 'leaveRequests'
  | 'announcements'
  | 'evaluations';

const paths: Record<TeacherTab, string> = {
  // The sun on the horizon, morning and evening: drop-off and pickup.
  pickup:
    'M3 18h18 M7 18a5 5 0 0 1 10 0 M12 4v3 M5 9.5l2 2 M19 9.5l-2 2 M8 21h8',
  // A clipboard with a tick: check-in.
  attendance: 'M9 3h6v3H9z M7 4.5H5V21h14V4.5h-2 M8.5 13.5l2.5 2.5 5-5',
  // The same calendar as the families' leave tab.
  leave:
    'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z M8 3v4m8-4v4M3 10h18m-12 5 2 2 4-4',
  // The families' megaphone.
  leaveRequests:
    'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z M3 13h5l2 3h4l2-3h5 M8 8h8',
  announcements: 'M4 8h4l11-4v16L8 16H4z M8 8v8m-3 0 2 5h3l-2-5 M21 10v4',
  // The families' speech bubble.
  evaluations:
    'M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H10l-5 3v-3a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z M8 9h8m-8 4h5',
};

export function TeacherTabIcon({ tab }: { tab: TeacherTab }) {
  return (
    <svg className="teacher-tab-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={paths[tab]} />
    </svg>
  );
}
