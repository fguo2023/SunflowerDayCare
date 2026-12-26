/**
 * Who clocked the child out, for administrators. Records from before the
 * name was saved have none and show nothing.
 */
export function clockOutStaffLabel(
  byName: string,
  t: (en: string, zh: string) => string,
) {
  return byName.trim()
    ? t(`by ${byName}`, `签退人：${byName}`)
    : t('by an account with no name', '签退人：账号未设姓名');
}
