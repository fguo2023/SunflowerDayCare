import { awaitingClockOut, type DemoAttendance } from './demoAttendance';

export const attendanceGroups = [
  { key: 'awaitingClockOut', label: ['Awaiting clock-out', '待签退'] },
  { key: 'checkedIn', label: ['Checked in', '已签到'] },
  { key: 'needsCheckIn', label: ['Needs check-in', '待补签到'] },
  { key: 'pickedUp', label: ['Picked up', '已接走'] },
  // Live pages never say absent (owner, 2026-12-29); reports count it.
  { key: 'notArrived', label: ['Awaiting check-in', '待签到'] },
] as const;

export type AttendanceStatus = (typeof attendanceGroups)[number]['key'];

const groupOrder: Record<AttendanceStatus, number> = {
  awaitingClockOut: 0,
  checkedIn: 0,
  needsCheckIn: 0,
  pickedUp: 1,
  notArrived: 2,
};

export function buildAttendanceRoster<Child extends { id: string }>(
  roster: Child[],
  records: DemoAttendance,
  arrivals: { child: NoInfer<Child>; arrivedAt: Date }[],
  upcoming: { child: { id: string }; expectedAt: Date }[],
  now: number,
) {
  const arrivalsByChild = new Map(
    arrivals.map(({ child, arrivedAt }) => [child.id, arrivedAt]),
  );
  const estimatesByChild = new Map(
    upcoming.map(({ child, expectedAt }) => [child.id, expectedAt]),
  );
  const children = new Map(roster.map((child) => [child.id, child]));
  const rosterIds = new Set(children.keys());
  for (const { child } of arrivals) {
    if (!children.has(child.id)) children.set(child.id, child);
  }

  const byStatus: Record<AttendanceStatus, Child[]> = {
    awaitingClockOut: [],
    checkedIn: [],
    needsCheckIn: [],
    pickedUp: [],
    notArrived: [],
  };
  for (const child of children.values()) {
    const entry = records[child.id];
    if (entry?.clockInAt !== undefined) {
      const status = entry.clockOut
        ? 'pickedUp'
        : awaitingClockOut(
              entry,
              arrivalsByChild.has(child.id),
              estimatesByChild.get(child.id),
              now,
            )
          ? 'awaitingClockOut'
          : 'checkedIn';
      byStatus[status].push(child);
    } else {
      const hasPickup =
        arrivalsByChild.has(child.id) ||
        estimatesByChild.has(child.id) ||
        entry?.parentCollectedAt !== undefined;
      const status =
        rosterIds.has(child.id) && hasPickup ? 'needsCheckIn' : 'notArrived';
      byStatus[status].push(child);
    }
  }

  function comparePickupOrder(a: Child, b: Child) {
    const noPickup = Number.MAX_SAFE_INTEGER;
    const reportA = records[a.id]?.parentCollectedAt ?? noPickup;
    const reportB = records[b.id]?.parentCollectedAt ?? noPickup;
    if (reportA !== reportB) return reportA - reportB;
    const arrivalA = arrivalsByChild.get(a.id)?.getTime() ?? noPickup;
    const arrivalB = arrivalsByChild.get(b.id)?.getTime() ?? noPickup;
    if (arrivalA !== arrivalB) return arrivalA - arrivalB;

    const estimateA = estimatesByChild.get(a.id)?.getTime() ?? noPickup;
    const estimateB = estimatesByChild.get(b.id)?.getTime() ?? noPickup;
    return estimateA - estimateB;
  }

  const rows = attendanceGroups
    .flatMap((group) => byStatus[group.key].map((child) => ({ group, child })))
    .sort(
      (a, b) =>
        groupOrder[a.group.key] - groupOrder[b.group.key] ||
        comparePickupOrder(a.child, b.child),
    );

  return { rows, byStatus, arrivalsByChild, estimatesByChild };
}
