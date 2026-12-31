import type { DocumentReference } from 'firebase/firestore';
import { useEffect, useRef, useState } from 'react';
import { useLocale } from '../../app/locale';
import {
  adminAttendanceResetEnabled,
  attendanceArchiveEnabled,
  manualAttendanceResetEnabled,
} from '../../config/firebaseEmulator';
import { AttendanceDaySave } from './EmulatorAttendanceReports';
import { isExpectedToday, useAbsenceWindow } from './absenceWindow';
import { clearTodayForTesting } from './testDayClear';
import { useMessageNotifications } from '../../app/messageNotifications';
import { useNotificationBell } from '../../app/MessageNotificationToggle';
import { usePendingTitle } from '../admin/AdminTodos';
import { DropoffMessageInbox, DropoffReminder } from './DropoffMessageInbox';
import { useDropoffMessages } from './useDropoffMessages';
import {
  clearPickupReady,
  markPickupReady,
  watchPickupReady,
} from './pickupReady';
import {
  watchDropoffEstimates,
  type DropoffEstimate,
} from '../pickup/dropoffEstimates';
import {
  watchPickupMessages,
  type PickupMessage,
} from '../pickup/pickupMessages';
import {
  deletePrivateMessage,
  replyToMessage,
  markMessageSeen,
  watchStaffReplies,
  type MessageReply,
} from '../pickup/privateMessages';
import { useStudentEnrollments } from './ProgramDayPanel';
import { ProgramAttendanceRoster } from './ProgramAttendanceRoster';
import { ClockOutAllAction } from './ClockOutAllAction';
import {
  watchDisplayPickupEstimates,
  type DisplayPickupEstimate,
} from '../pickup/firebasePickupEstimates';
import {
  watchActivePickups,
  watchPickupGuardians,
  type ActivePickup,
} from '../pickup/firebasePickupRequests';
import {
  createFamilyChild,
  PickupBoard,
  type DemoChild,
  type DemoPickup,
  type DemoPickupPlan,
} from '../pickup/PickupDemo';
import { AttendancePanel } from './AttendancePanel';
import { ExpectedDropoffs, expectedDropoffRows } from './ExpectedDropoffs';
import { SendPickupSection, sendPickupAutoOpen } from './SendPickupSection';
import { TeacherLeaveRecords } from './AdminLeaveRequests';
import { AdminLeaveActions, useStudentLeaves } from './StudentLeavePanel';
import {
  pendingWithinDays,
  TeacherLeaveToday,
  TeacherLeaveUpcoming,
} from './TeacherLeaveToday';
import { watchPendingLeaveRequests, type LeaveRequest } from './leaveRequests';
import {
  leavesForDay,
  returnFromLeave,
  upcomingLeaves,
  updateLeaveReason,
} from './studentLeaves';
import { AttendanceResetAction } from './AttendanceResetAction';
import { TeacherAttendance, TeacherClosingNotice } from './TeacherAttendance';
import type { DemoAttendance } from './demoAttendance';
import {
  archiveAndResetAttendance,
  backfillDisplayAttendanceTimes,
  saveAttendance,
  teacherCheckInClosedAt,
  watchAttendance,
  watchAttendanceSaveState,
  type AttendanceSaveState,
} from './firebaseAttendance';
import { useSchoolDay } from './useSchoolDay';
import type { SchoolStudent } from './useStudentRoster';
import {
  BoardUnread,
  EvaluationPanel,
  RosterEvaluation,
  TeacherAnnouncements,
} from '../board/BoardViews';
import {
  clearExpiredBoard,
  watchAnnouncements,
  notesOf,
  watchStaffEvaluations,
  type Announcement,
  type Evaluation,
} from '../board/boardData';
import { announcementKey, useBoardReadMarks } from '../board/useBoardReadMarks';
import { TeacherTabIcon, type TeacherTab } from './TeacherTabIcon';

type AttendanceProps = {
  school: DocumentReference;
  students: SchoolStudent[];
  role: 'admin' | 'teacher';
  actorUid: string;
  onUnreadDropoffs?: (count: number) => void;
  /** Unread pickup messages, for the Pickup button (owner, 2026-12-28). */
  onUnreadPickupMessages?: (count: number) => void;
  adminView?: 'pickup' | 'attendance' | 'evaluations';
  reviewClockOuts?: boolean;
};

function demoChild(student: SchoolStudent): DemoChild {
  const [firstName = '', ...lastNames] = student.name.trim().split(/\s+/);
  return createFamilyChild(student.id, {
    firstName,
    lastName: lastNames.join(' '),
    classroom: '',
  });
}

export function EmulatorAttendance(props: AttendanceProps) {
  const day = useSchoolDay();
  return (
    <DayAttendance
      key={JSON.stringify([day, props.school.path, props.actorUid])}
      day={day}
      {...props}
    />
  );
}

function focusClockOuts(panel: HTMLDivElement | null) {
  const target = panel?.querySelector<HTMLButtonElement>(
    '.clock-out-all button:enabled, .attendance-filters button:enabled',
  );
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: 'center' });
}

function DayAttendance({
  school,
  students,
  role,
  actorUid,
  onUnreadDropoffs,
  onUnreadPickupMessages,
  adminView = 'pickup',
  reviewClockOuts,
  day,
}: AttendanceProps & { day: string }) {
  const { t, w } = useLocale();
  const attendanceRef = useRef<HTMLDivElement>(null);
  const [records, setRecords] = useState<DemoAttendance>();
  const [pickups, setPickups] = useState<ActivePickup[]>();
  // Who reported each arrival; staff only (owner, 2026-12-25).
  const [guardians, setGuardians] =
    useState<ReadonlyMap<string, { guardianName: string }>>();
  const [estimates, setEstimates] =
    useState<ReadonlyMap<string, DisplayPickupEstimate>>();
  // Ready for pickup and parents' drop-off estimates (owner, 2026-12-27).
  // A drop-off error leaves the attendance controls available.
  const [ready, setReady] = useState<ReadonlyMap<string, number>>();
  const [dropoffs, setDropoffs] =
    useState<ReadonlyMap<string, DropoffEstimate>>();
  const [dropoffsFailed, setDropoffsFailed] = useState(false);
  // Parents' pickup messages (owner, 2026-12-28); staff only.
  const [pickupMessages, setPickupMessages] =
    useState<ReadonlyMap<string, PickupMessage>>();
  const [pickupMessagesFailed, setPickupMessagesFailed] = useState(false);
  // One staff reply per message (owner, 2026-12-28).
  const [dropoffReplies, setDropoffReplies] =
    useState<ReadonlyMap<string, MessageReply>>();
  const [pickupReplies, setPickupReplies] =
    useState<ReadonlyMap<string, MessageReply>>();
  const inbox = useDropoffMessages(
    school.path,
    actorUid,
    day,
    dropoffs,
    students,
  );
  // Pickup messages have their own read marks and count (owner, 2026-12-28).
  const pickupInbox = useDropoffMessages(
    school.path,
    actorUid,
    day,
    pickupMessages &&
      new Map(
        [...pickupMessages].map(
          ([id, { message, relationship, adminOnly, submittedAt }]) => [
            id,
            {
              message,
              relationship,
              messageAt: submittedAt,
              ...(adminOnly && { adminOnly }),
            },
          ],
        ),
      ),
    students,
    'pickup',
  );
  // Drop-off messages count on Attendance, pickup messages on Pickup.
  const unreadCount = inbox.unread.length;
  const unreadPickupCount = pickupInbox.unread.length;
  useEffect(() => {
    onUnreadDropoffs?.(unreadCount);
  }, [onUnreadDropoffs, unreadCount]);
  useEffect(() => {
    onUnreadPickupMessages?.(unreadPickupCount);
  }, [onUnreadPickupMessages, unreadPickupCount]);
  // Notifications for new messages (owner, 2026-12-28). Keys stay unset
  // until the first server snapshot, so waiting messages do not notify.
  // The switch is the header bell (owner, 2026-12-28).
  const notifyOn = useNotificationBell(actorUid, 'staff');
  const home = role === 'admin' ? '/admin' : '/teacher';
  useMessageNotifications(
    notifyOn,
    'attendance',
    dropoffs && inbox.unread.map(([id, { message }]) => `${id}\n${message}`),
    home,
  );
  useMessageNotifications(
    notifyOn,
    'pickup',
    pickupMessages &&
      pickupInbox.unread.map(([id, { message }]) => `${id}\n${message}`),
    home,
  );
  // The administrator page counts messages with its other waiting items.
  usePendingTitle(
    role === 'teacher' ? unreadCount + unreadPickupCount : undefined,
  );
  const [denied, setDenied] = useState(false);
  const [programListOpen, setProgramListOpen] = useState<boolean>();
  const [hasOpenedProgramList, setHasOpenedProgramList] = useState(false);
  // Attendance and the read-only teacher list share one subscription.
  const staffLeaves = useStudentLeaves(school);
  const [pendingActions, setPendingActions] = useState(
    () => new Map<string, 'in' | 'out'>(),
  );
  const [confirmedClockOuts, setConfirmedClockOuts] = useState(
    () => new Map<string, number>(),
  );
  const [updateFailed, setUpdateFailed] = useState(false);
  const [closedAt, setClosedAt] = useState<string>();
  const [teacherTab, setTeacherTab] = useState<TeacherTab>('pickup');
  // Teachers see parents' requests still awaiting approval, read only.
  const [pendingRequests, setPendingRequests] = useState<
    LeaveRequest[] | 'failed'
  >();
  const watchPending = role === 'teacher' && teacherTab === 'leave';
  useEffect(() => {
    if (!watchPending) return;
    setPendingRequests(undefined);
    return watchPendingLeaveRequests(school, setPendingRequests, () =>
      setPendingRequests('failed'),
    );
  }, [school, watchPending]);
  // A tap on 追光入园 or 星光接园 holds until what is waiting changes; then
  // each half opens or folds by itself again (owner, 2026-12-28).
  const [dropoffChoice, setDropoffChoice] = useState<{
    when: string;
    open: boolean;
  }>();
  const [pickupChoice, setPickupChoice] = useState<{
    when: string;
    open: boolean;
  }>();
  // The board (owner, 2026-12-28): teachers read announcements; teachers
  // and administrators write today's reports.
  const [announcements, setAnnouncements] = useState<Announcement[]>();
  const [announcementsFailed, setAnnouncementsFailed] = useState(false);
  const [evaluations, setEvaluations] =
    useState<ReadonlyMap<string, Evaluation>>();
  const [evaluationsFailed, setEvaluationsFailed] = useState(false);
  const announcementMarks = useBoardReadMarks(
    `${school.path}/announcements`,
    actorUid,
    role === 'teacher' ? announcements?.map(announcementKey) : undefined,
  );
  useEffect(() => {
    const stopEvaluations = watchStaffEvaluations(
      school,
      day,
      (next) => {
        setEvaluations(next);
        setEvaluationsFailed(false);
      },
      () => setEvaluationsFailed(true),
    );
    const stopAnnouncements =
      role === 'teacher'
        ? watchAnnouncements(
            school,
            day,
            'teacher',
            (next) => {
              setAnnouncements(next);
              setAnnouncementsFailed(false);
            },
            () => setAnnouncementsFailed(true),
          )
        : undefined;
    // Only the administrator may read expired data for cleanup.
    if (role === 'admin') void clearExpiredBoard(school, day).catch(() => {});
    return () => {
      stopEvaluations();
      stopAnnouncements?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- school.path stands for school: a new reference to the same school must not resubscribe.
  }, [school.path, day, role]);
  const saving = useRef(new Set<string>());
  const resetting = useRef(false);
  const absenceWindow = useAbsenceWindow(school, day);
  // Wait for the server even on a new tab or after reconnecting.
  const [saveState, setSaveState] = useState<AttendanceSaveState | 'error'>();
  useEffect(
    () => watchAttendanceSaveState(school, day, setSaveState),
    [school, day],
  );
  const locked = !saveState || saveState === 'error' || saveState.saved;
  // Each student's program badge; none if the enrollments cannot be read.
  const enrollments = useStudentEnrollments(school);
  const programs = enrollments === 'failed' ? undefined : enrollments;
  const needsBackfill = useRef(true);
  const backfilled = useRef(new Set<string>());
  const mounted = useRef(false);
  const [backfillFailed, setBackfillFailed] = useState(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    const fail = () => setDenied(true);
    const stopAttendance = watchAttendance(school, day, setRecords, fail);
    const stopPickups = watchActivePickups(school, day, setPickups, fail);
    // A missing name never blocks the board: the relationship still shows.
    const stopGuardians = watchPickupGuardians(school, day, setGuardians, () =>
      setGuardians(undefined),
    );
    const stopEstimates = watchDisplayPickupEstimates(
      school,
      day,
      setEstimates,
      fail,
    );
    const stopReady = watchPickupReady(school, day, setReady, () =>
      setReady(undefined),
    );
    // Teachers do not receive messages marked for administrators only.
    const includeAdminOnly = role === 'admin';
    const stopDropoffs = watchDropoffEstimates(
      school,
      day,
      setDropoffs,
      () => {
        setDropoffs(undefined);
        setDropoffsFailed(true);
      },
      includeAdminOnly,
    );
    const stopMessages = watchPickupMessages(
      school,
      day,
      (messages) => {
        setPickupMessages(messages);
        if (messages) setPickupMessagesFailed(false);
      },
      () => {
        setPickupMessages(undefined);
        setPickupMessagesFailed(true);
      },
      includeAdminOnly,
    );
    const stopDropoffReplies = watchStaffReplies(
      school,
      'dropoffEstimateDays',
      day,
      includeAdminOnly,
      setDropoffReplies,
    );
    const stopPickupReplies = watchStaffReplies(
      school,
      'pickupMessageDays',
      day,
      includeAdminOnly,
      setPickupReplies,
    );
    return () => {
      stopAttendance();
      stopPickups();
      stopGuardians();
      stopEstimates();
      stopReady();
      stopDropoffs();
      stopMessages();
      stopDropoffReplies();
      stopPickupReplies();
    };
  }, [school, day, role]);

  useEffect(() => {
    if (!records) {
      needsBackfill.current = true;
      return;
    }
    if (!needsBackfill.current) return;
    needsBackfill.current = false;
    void (async () => {
      // All legacy time repairs share the same attendance revision.
      for (const [id, record] of Object.entries(records)) {
        if (!mounted.current) return;
        if (record?.clockInAt === undefined) continue;
        const key = `${id}:${record.clockInAt}:${record.clockOut?.at ?? ''}`;
        if (backfilled.current.has(key)) continue;
        backfilled.current.add(key);
        try {
          await backfillDisplayAttendanceTimes(school, day, id);
        } catch {
          backfilled.current.delete(key);
          if (mounted.current) setBackfillFailed(true);
        }
      }
    })();
  }, [records, school, day]);

  async function toggleReady(studentId: string, mark: boolean) {
    if (mark) await markPickupReady(school, day, studentId, actorUid);
    else await clearPickupReady(school, day, studentId);
  }

  async function update(
    studentId: string,
    action: 'in' | 'out',
    checkInAt?: number,
  ) {
    if (
      locked ||
      resetting.current ||
      saving.current.has(studentId) ||
      !records
    )
      return;
    const expected = records[studentId];
    if (
      action === 'out' &&
      (expected?.clockInAt === undefined ||
        expected.clockOut ||
        confirmedClockOuts.get(studentId) === expected.clockInAt)
    )
      return;
    // No check-in, first or again, while on leave (owner, 2026-12-27).
    if (
      action === 'in' &&
      (!students.some(({ id, active }) => id === studentId && active) ||
        absenceWindow.onLeave?.has(studentId) === true)
    )
      return;
    saving.current.add(studentId);
    setPendingActions((current) => new Map(current).set(studentId, action));
    setUpdateFailed(false);
    try {
      await saveAttendance(
        school,
        day,
        studentId,
        action,
        expected,
        actorUid,
        checkInAt,
      );
      const clockInAt = expected?.clockInAt;
      if (action === 'out' && clockInAt !== undefined) {
        setConfirmedClockOuts((current) =>
          new Map(current).set(studentId, clockInAt),
        );
      }
    } catch (error) {
      if (role === 'teacher' && action === 'in') {
        const closingTime = teacherCheckInClosedAt(error, absenceWindow.hours);
        if (closingTime) {
          setClosedAt(closingTime);
          return 'closed';
        }
      }
      setUpdateFailed(true);
    } finally {
      saving.current.delete(studentId);
      setPendingActions((current) => {
        const next = new Map(current);
        next.delete(studentId);
        return next;
      });
    }
  }

  // TEST ONLY, remove before launch (owner, 2026-12-27).
  async function clearToday() {
    if (resetting.current || saving.current.size > 0)
      throw new Error('Attendance is busy.');
    resetting.current = true;
    try {
      await clearTodayForTesting(school, day);
      setConfirmedClockOuts(new Map());
    } finally {
      resetting.current = false;
    }
  }

  async function resetToday() {
    if (resetting.current || saving.current.size > 0 || !records)
      throw new Error('Attendance is not ready to reset.');
    resetting.current = true;
    try {
      await archiveAndResetAttendance(school, day, actorUid);
      setConfirmedClockOuts(new Map());
    } finally {
      resetting.current = false;
    }
  }

  if (denied) {
    return (
      <p role="alert">
        {t(
          'Could not load school attendance or pickups. Refresh to try again.',
          '无法读取本园出勤或接领信息，请刷新页面重试。',
        )}
      </p>
    );
  }
  if (!records || !pickups || !estimates) {
    return (
      <p role="status">
        {t(
          'Connecting to attendance and pickup updates…',
          '正在连接出勤和接领更新…',
        )}
      </p>
    );
  }

  const studentsById = new Map(
    students.map((student) => [student.id, student]),
  );
  const saveLeaveReason = (leaveId: string, reason: string) =>
    updateLeaveReason(school, leaveId, reason);
  const setReturnDate = (studentId: string, returnDay: string) =>
    returnFromLeave(
      school,
      studentId,
      Array.isArray(staffLeaves) ? staffLeaves : [],
      day,
      returnDay,
    );
  const todayLeaves = Array.isArray(staffLeaves)
    ? leavesForDay(staffLeaves, day)
    : staffLeaves;
  const childById = new Map(
    students.map((student) => [student.id, demoChild(student)]),
  );
  const arrivals: DemoPickup[] = pickups.flatMap((pickup) => {
    const child = childById.get(pickup.studentId);
    return child && pickup.status === 'arrived' && pickup.arrivedAt
      ? [
          {
            child,
            arrivedAt: pickup.arrivedAt,
            status: 'arrived',
            relationship: pickup.relationship,
            guardianName: guardians?.get(pickup.requestId)?.guardianName,
          },
        ]
      : [];
  });
  const reportedPickups = pickups.flatMap((pickup) => {
    const child = childById.get(pickup.studentId);
    return child && pickup.parentCollectedAt !== undefined
      ? [{ child, reportedAt: pickup.parentCollectedAt }]
      : [];
  });
  const activePickupIds = new Set(pickups.map(({ studentId }) => studentId));
  const withReports: DemoAttendance = { ...records };
  for (const pickup of pickups) {
    if (pickup.parentCollectedAt === undefined) continue;
    withReports[pickup.studentId] = {
      ...withReports[pickup.studentId],
      parentCollectedAt: pickup.parentCollectedAt,
    };
  }
  const roster = students.filter(
    ({ id, active }) =>
      active ||
      (records[id]?.clockInAt !== undefined && !records[id]?.clockOut),
  );
  const upcoming: DemoPickupPlan[] = [...estimates].flatMap(
    ([studentId, estimate]) => {
      const child = childById.get(studentId);
      return child &&
        studentsById.get(studentId)?.active &&
        !activePickupIds.has(studentId) &&
        !records[studentId]?.clockOut
        ? [{ child, ...estimate }]
        : [];
    },
  );
  const pendingCheckInIds = new Set(
    [...arrivals, ...reportedPickups, ...upcoming]
      .map(({ child }) => child.id)
      .filter(
        (id) =>
          studentsById.get(id)?.active && records[id]?.clockInAt === undefined,
      ),
  );
  // Students still checked in and not yet clocked out, for "clock out all".
  const remaining = roster.filter(({ id }) => {
    const entry = records[id];
    return (
      entry?.clockInAt !== undefined &&
      !entry.clockOut &&
      confirmedClockOuts.get(id) !== entry.clockInAt &&
      !pendingActions.has(id)
    );
  });
  async function clockOutAll(ids: string[]) {
    // One at a time: each clock-out is its own checked transaction.
    for (const id of ids) await update(id, 'out');
  }
  async function clockInAll(ids: string[]) {
    // One at a time, like clock-out all: each check-in is checked alone.
    for (const id of ids) {
      if ((await update(id, 'in')) === 'closed') break;
    }
  }
  // Only the administrator's attendance view offers the program list.
  // A program day or a closure day (holiday): both use the day's list.
  const programDay =
    absenceWindow.hours?.programName ?? absenceWindow.hours?.closed;
  // Today's expected students: weekend students count on a weekend day
  // without being added.
  const expectedCount = students.filter(
    ({ id, active }) => active && isExpectedToday(absenceWindow, id),
  ).length;
  const listOpen =
    programListOpen ?? (programDay !== undefined && expectedCount === 0);
  const programList = !locked && role === 'admin' && (
    <details
      className="panel family-panel today-program-list"
      open={listOpen}
      onToggle={(event) => {
        const open = event.currentTarget.open;
        setProgramListOpen(open);
        if (open) setHasOpenedProgramList(true);
      }}
    >
      <summary>
        <h2>
          {w('programRoster')}
          {programDay !== undefined && (
            <span>
              {t(`Today: ${expectedCount}`, `今日 ${expectedCount} 人`)}
            </span>
          )}
        </h2>
      </summary>
      {!locked && (listOpen || hasOpenedProgramList) && (
        <ProgramAttendanceRoster
          school={school}
          actorUid={actorUid}
          students={students}
          today={day}
        />
      )}
    </details>
  );
  const dropoffNotices = dropoffsFailed ? (
    <p role="alert">
      {t(
        'Could not load drop-off times and messages. Refresh to retry.',
        '无法读取送园时间和留言，请刷新重试。',
      )}
    </p>
  ) : (
    <ExpectedDropoffs
      roster={roster}
      records={withReports}
      absenceWindow={absenceWindow}
      dropoffs={dropoffs}
      unreadMessages={new Set(inbox.unread.map(([id]) => id))}
    />
  );
  const clockOutAllAction = !locked && (
    <ClockOutAllAction students={remaining} onConfirm={clockOutAll} />
  );
  const pickupClockOut = {
    records: withReports,
    onClockOut: (id: string) => void update(id, 'out'),
    allowMakeUpOnConfirm: false,
    pendingActions,
    confirmedClockOuts,
  };
  const pickupBoard = (
    <PickupBoard
      subheading
      collapsible={role === 'teacher'}
      queue={arrivals}
      upcoming={upcoming}
      reportedPickups={reportedPickups}
      makeUpCheckIn={
        locked
          ? undefined
          : {
              ids: pendingCheckInIds,
              onCheckIn: (id, at) => void update(id, 'in', at),
            }
      }
      pickupClockOut={locked ? undefined : pickupClockOut}
    />
  );

  // Each message shows once, both on 花朵送接 (owner, 2026-12-28): drop-off
  // messages under 追光入园, pickup messages under 星光接园. Staff may delete one for everyone (owner, 2026-12-28).
  // Read also tells the sender, once the server has it (owner, 2026-12-28).
  // The read marks on this device still apply if that fails.
  function tellSenders(
    kind: 'dropoffEstimateDays' | 'pickupMessageDays',
    entries: typeof inbox.unread,
  ) {
    if (locked) return;
    for (const [id, { messageAt }] of entries)
      if (messageAt !== undefined)
        void markMessageSeen(school, kind, day, id, actorUid, messageAt).catch(
          () => undefined,
        );
  }
  const dropoffInbox = (
    <DropoffMessageInbox
      readOnly={locked}
      {...inbox}
      markSeen={(entries) => {
        if (locked) return;
        inbox.markSeen(entries);
        tellSenders('dropoffEstimateDays', entries);
      }}
      onDelete={(id) =>
        deletePrivateMessage(school, 'dropoffEstimateDays', day, id)
      }
      replies={dropoffReplies}
      onReply={(id, messageAt, reply) =>
        replyToMessage(
          school,
          'dropoffEstimateDays',
          day,
          id,
          actorUid,
          messageAt,
          reply,
        )
      }
    />
  );
  // Teacher notes (owner, 2026-12-28): only for a child who came today,
  // checked in or since clocked out, as the rules require.
  const cameToday = (id: string) =>
    studentsById.get(id)?.active === true &&
    records?.[id]?.clockInAt !== undefined;
  function evaluationAction(student: { id: string; name: string }) {
    if (evaluationsFailed || !evaluations || !cameToday(student.id))
      return null;
    return (
      <RosterEvaluation
        key={day}
        notes={notesOf(evaluations, student.id)}
        school={school}
        today={day}
        actorUid={actorUid}
        isAdmin={role === 'admin'}
        student={student}
      />
    );
  }
  const evaluationPanel = (
    <EvaluationPanel
      key={day}
      school={school}
      today={day}
      actorUid={actorUid}
      isAdmin={role === 'admin'}
      students={students}
      writable={
        new Set(students.flatMap(({ id }) => (cameToday(id) ? [id] : [])))
      }
      evaluations={evaluations}
      failed={evaluationsFailed}
    />
  );
  const pickupMessagesAlert = pickupMessagesFailed && (
    <p role="alert">
      {t(
        'Could not load pickup messages. Refresh to retry.',
        '无法读取接领留言，请刷新重试。',
      )}
    </p>
  );
  const pickupMessageInbox = pickupMessagesAlert || (
    <DropoffMessageInbox
      readOnly={locked}
      {...pickupInbox}
      markSeen={(entries) => {
        if (locked) return;
        pickupInbox.markSeen(entries);
        tellSenders('pickupMessageDays', entries);
      }}
      kind="pickup"
      onDelete={(id) =>
        deletePrivateMessage(school, 'pickupMessageDays', day, id)
      }
      replies={pickupReplies}
      onReply={(id, messageAt, reply) =>
        replyToMessage(
          school,
          'pickupMessageDays',
          day,
          id,
          actorUid,
          messageAt,
          reply,
        )
      }
    />
  );
  // 花朵送接 (owner, 2026-12-28): the morning drop-off above, the evening
  // pickup below, for teachers and administrators alike. Check-in and
  // clock-out stay on the attendance list.
  const dropoffRows = expectedDropoffRows({
    roster,
    records: withReports,
    absenceWindow,
    dropoffs,
  });
  const pendingDropoffs = dropoffRows.length;
  const arrivedDropoffs = dropoffRows.filter(
    ({ estimate }) => estimate.arrived,
  ).length;
  const arrivedPickups = arrivals.length + reportedPickups.length;
  const autoOpen = sendPickupAutoOpen({
    pendingDropoffs,
    unreadDropoffs: unreadCount,
    arrivedPickups,
    unreadPickups: unreadPickupCount,
  });
  const foldWhen = autoOpen.key;
  const dropoffOpen =
    dropoffChoice?.when === foldWhen ? dropoffChoice.open : autoOpen.dropoff;
  const pickupOpen =
    pickupChoice?.when === foldWhen ? pickupChoice.open : autoOpen.pickup;
  const pickupSummary = [
    arrivedPickups > 0 &&
      t(`${arrivedPickups} arrived`, `${arrivedPickups} 人已到园`),
    upcoming.length > 0 &&
      t(`${upcoming.length} expected`, `${upcoming.length} 人预计接领`),
  ].filter(Boolean);
  const dropoffAndPickup = (
    <>
      <SendPickupSection
        id="dropoff-part"
        className="dropoff-part"
        emoji="☀️"
        title={w('dropoff')}
        summary={
          arrivedDropoffs > 0
            ? t(
                `${arrivedDropoffs} arrived · ${pendingDropoffs} awaiting check-in`,
                `${arrivedDropoffs} 人已到园 · 共 ${pendingDropoffs} 人待签到`,
              )
            : pendingDropoffs > 0
              ? t(
                  `${pendingDropoffs} expected`,
                  `${pendingDropoffs} 人预计到园`,
                )
              : t('No one on the way', '暂无待到园')
        }
        unread={unreadCount}
        open={dropoffOpen}
        onToggle={() =>
          setDropoffChoice({ when: foldWhen, open: !dropoffOpen })
        }
      >
        {dropoffInbox}
        {dropoffNotices}
      </SendPickupSection>
      <SendPickupSection
        id="pickup-part"
        emoji="🌙"
        title={w('pickup')}
        summary={
          pickupSummary.length > 0
            ? pickupSummary.join(' · ')
            : t('No pickups yet', '暂无接领')
        }
        unread={unreadPickupCount}
        open={pickupOpen}
        onToggle={() => setPickupChoice({ when: foldWhen, open: !pickupOpen })}
      >
        {pickupMessageInbox}
        {pickupBoard}
      </SendPickupSection>
    </>
  );

  return (
    <div
      className="family-panel"
      ref={reviewClockOuts ? focusClockOuts : attendanceRef}
      aria-busy={pendingActions.size > 0}
    >
      {locked && (
        <p
          className="pickup-status"
          role={saveState === 'error' ? 'alert' : 'status'}
        >
          {saveState === 'error'
            ? t(
                'Cannot verify today’s archive. Refresh before taking attendance.',
                '无法核实今日归档状态，请刷新后再操作。',
              )
            : !saveState
              ? t('Checking today’s archive…', '正在核对今日归档状态…')
              : role === 'admin'
                ? t(
                    'Attendance is locked. Reopen today’s archive in Attendance reports to make changes.',
                    '今日出勤已归档，签到和签退已锁定。如需修改，请在「出勤报表」撤销归档。',
                  )
                : t(
                    'Attendance is locked. Ask an administrator to reopen today’s archive.',
                    '今日出勤已归档，签到和签退已锁定。如需修改，请联系管理员撤销归档。',
                  )}
        </p>
      )}
      {pendingActions.size > 0 &&
        (role === 'teacher' ? teacherTab : adminView) === 'attendance' && (
          <p role="status">{t('Saving attendance…', '正在保存出勤…')}</p>
        )}
      {updateFailed && (
        <p role="alert">
          {t(
            'Attendance could not be updated. Check the current status and try again.',
            '出勤更新未完成，请查看当前状态后重试。',
          )}
        </p>
      )}
      {closedAt && (
        <dialog
          ref={(dialog) => {
            if (dialog && !dialog.open) dialog.showModal();
          }}
          className="attendance-confirmation-dialog"
          role="alertdialog"
          aria-labelledby="teacher-closed-title"
          aria-describedby="teacher-closed-message"
          onClose={() => setClosedAt(undefined)}
        >
          <h3 id="teacher-closed-title">
            {t('School has closed', '已到关园时间')}
          </h3>
          <p id="teacher-closed-message">
            {t(
              `School closed at ${closedAt} PT today. Teachers can no longer check students in. Contact an administrator for a missed check-in.`,
              `今天已于 ${closedAt}（洛杉矶时间）关园，老师无法继续签到。如需补签到，请联系管理员。`,
            )}
          </p>
          <form method="dialog" className="confirm-actions">
            <button className="primary-button" type="submit">
              {t('Got it', '知道了')}
            </button>
          </form>
        </dialog>
      )}
      {backfillFailed && (
        <p role="alert">
          {t(
            'Could not synchronize earlier attendance times to the display. Refresh to retry.',
            '无法同步已有签到和签退时间到显示屏，请刷新后重试。',
          )}
        </p>
      )}
      {role === 'teacher' ? (
        <>
          <nav
            className="teacher-views"
            aria-label={t('Teacher views', '教师视图')}
          >
            <button
              className="secondary-button"
              type="button"
              aria-pressed={teacherTab === 'pickup'}
              onClick={() => setTeacherTab('pickup')}
            >
              {/* Playful names and line icons for teachers (owner,
                  2026-12-28). */}
              <TeacherTabIcon tab="pickup" />
              {w('sendPickupTab')}
              <DropoffReminder count={unreadCount + unreadPickupCount} />
            </button>
            <button
              className="secondary-button"
              type="button"
              aria-pressed={teacherTab === 'attendance'}
              onClick={() => setTeacherTab('attendance')}
            >
              <TeacherTabIcon tab="attendance" />
              {w('attendance')}
            </button>
            <button
              className="secondary-button"
              type="button"
              aria-pressed={teacherTab === 'leave'}
              onClick={() => setTeacherTab('leave')}
            >
              <TeacherTabIcon tab="leave" />
              {w('leave')}
            </button>
            <button
              className="secondary-button"
              type="button"
              aria-pressed={teacherTab === 'announcements'}
              onClick={() => setTeacherTab('announcements')}
            >
              <TeacherTabIcon tab="announcements" />
              {w('announcementsTab')}
              <BoardUnread count={announcementMarks.unreadCount} />
            </button>
            <button
              className="secondary-button"
              type="button"
              aria-pressed={teacherTab === 'evaluations'}
              onClick={() => setTeacherTab('evaluations')}
            >
              <TeacherTabIcon tab="evaluations" />
              {w('notes')}
            </button>
          </nav>
          {(teacherTab === 'pickup' || teacherTab === 'attendance') && (
            <TeacherClosingNotice hours={absenceWindow.hours} />
          )}
          {teacherTab === 'pickup' && dropoffAndPickup}
          {teacherTab === 'attendance' && (
            <>
              {attendanceArchiveEnabled && !locked && (
                <AttendanceResetAction onReset={resetToday} />
              )}
              {clockOutAllAction}
              <TeacherAttendance
                locked={locked}
                evaluationAction={evaluationAction}
                roster={roster}
                records={withReports}
                arrivals={arrivals}
                upcoming={upcoming}
                onClockIn={(id, at) => void update(id, 'in', at)}
                onClockOut={(id) => void update(id, 'out')}
                onClockInAll={
                  !locked &&
                  absenceWindow.onLeave &&
                  absenceWindow.programs &&
                  absenceWindow.enrolled
                    ? clockInAll
                    : undefined
                }
                absenceWindow={absenceWindow}
                programs={programs}
                ready={ready}
                onToggleReady={locked ? undefined : toggleReady}
                dropoffs={dropoffs}
              />
              {/* Teachers save today too (owner, 2026-12-25); only an
                  administrator can reset the save. */}
              {manualAttendanceResetEnabled && (
                <AttendanceDaySave
                  school={school}
                  day={day}
                  actorUid={actorUid}
                  students={students}
                  state={saveState}
                  expectedOn={(id) => isExpectedToday(absenceWindow, id)}
                  onLeave={(id) => absenceWindow?.onLeave?.has(id) === true}
                  canReset={false}
                  collapsible
                  onReviewClockOuts={() =>
                    focusClockOuts(attendanceRef.current)
                  }
                />
              )}
            </>
          )}
          {teacherTab === 'announcements' && (
            <TeacherAnnouncements
              announcements={announcements}
              failed={announcementsFailed}
              today={day}
              marks={announcementMarks}
            />
          )}
          {teacherTab === 'evaluations' && evaluationPanel}
          {teacherTab === 'leave' && (
            <>
              <TeacherLeaveToday
                students={students}
                leaves={todayLeaves}
                day={day}
              />
              <TeacherLeaveUpcoming
                students={students}
                leaves={
                  Array.isArray(staffLeaves)
                    ? upcomingLeaves(staffLeaves, day)
                    : staffLeaves
                }
                pending={
                  Array.isArray(pendingRequests)
                    ? pendingWithinDays(pendingRequests, day)
                    : pendingRequests
                }
                day={day}
              />
              {/* One leave tab, nearest first: today, the next 7 days, then
                  the folded records (owner, 2026-12-29). */}
              <TeacherLeaveRecords
                school={school}
                today={day}
                students={students}
                studentName={(id) =>
                  students.find((student) => student.id === id)?.name ??
                  t('Removed student', '已删除的学生')
                }
              />
            </>
          )}
        </>
      ) : adminView === 'evaluations' ? (
        evaluationPanel
      ) : adminView === 'pickup' ? (
        dropoffAndPickup
      ) : (
        <>
          {clockOutAllAction}
          <AttendancePanel
            pendingCheckInIds={pendingCheckInIds}
            locked={locked}
            evaluationAction={evaluationAction}
            initialFilter={reviewClockOuts ? 'checkedIn' : 'all'}
            showClockOutStaff
            adminUid={actorUid}
            // Students on leave leave the list, as on the teacher's page
            // (owner, 2026-12-27), until the leave is deleted. One who
            // still came and was checked in stays, to be clocked out.
            roster={roster
              .filter(
                ({ id }) =>
                  (isExpectedToday(absenceWindow, id) &&
                    absenceWindow.onLeave?.has(id) !== true) ||
                  records[id] !== undefined,
              )
              .map((student) => ({ ...student, classroom: '' }))}
            records={withReports}
            programs={programs}
            leaves={todayLeaves === 'failed' ? undefined : todayLeaves}
            onSaveLeaveReason={locked ? undefined : saveLeaveReason}
            // The administrator can also delete the leave (owner, 2026-12-25).
            leaveActions={
              locked
                ? undefined
                : (leave, studentName) => (
                    <AdminLeaveActions
                      school={school}
                      actorUid={actorUid}
                      leave={leave}
                      studentName={studentName}
                      editReason={false}
                    />
                  )
            }
            onReturnFromLeave={locked ? undefined : setReturnDate}
            today={day}
            onClockIn={(id, at) => void update(id, 'in', at)}
            onClockOut={(id) => void update(id, 'out')}
            onClockInAll={locked ? undefined : clockInAll}
            ready={ready}
            onToggleReady={locked ? undefined : toggleReady}
            dropoffs={dropoffs}
            // TEST ONLY, remove before launch (owner, 2026-12-27).
            onClearTodayForTesting={
              adminAttendanceResetEnabled && !locked ? clearToday : undefined
            }
          />
          {/* The program calendar follows the attendance list. */}
          {programList}
        </>
      )}
    </div>
  );
}
