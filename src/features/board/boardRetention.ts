/** Calendar dates in school time, including the publication day.
 * Shared by the browser and the unattended Node cleanup script.
 * The equivalent rules use request.time (13 or 6 prior dates). */
export const boardWindows = { announcements: 14, evaluations: 7 } as const;

export function boardCutoff(today: string, part: keyof typeof boardWindows) {
  const date = new Date(today + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + 1 - boardWindows[part]);
  return date.toISOString().slice(0, 10);
}
