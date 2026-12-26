/**
 * Who checked the child in or clocked them out, for administrators. The
 * administrator's own account reads "Administrator" (owner, 2026-12-26: a
 * school has one administrator), others their saved name. Records from
 * before the names were saved have none and show nothing.
 */
export function attendanceStaffLabel(
  kind: 'in' | 'out',
  staff: { name: string; uid?: string },
  adminUid: string | undefined,
  t: (en: string, zh: string) => string,
) {
  const name =
    adminUid !== undefined && staff.uid === adminUid
      ? t('Administrator', '管理员')
      : staff.name.trim();
  if (kind === 'in')
    return name
      ? t(`checked in by ${name}`, `签到人：${name}`)
      : t('checked in by an account with no name', '签到人：账号未设姓名');
  return name
    ? t(`by ${name}`, `签退人：${name}`)
    : t('by an account with no name', '签退人：账号未设姓名');
}

export function clockOutStaffLabel(
  byName: string,
  t: (en: string, zh: string) => string,
  byUid?: string,
  adminUid?: string,
) {
  return attendanceStaffLabel('out', { name: byName, uid: byUid }, adminUid, t);
}
