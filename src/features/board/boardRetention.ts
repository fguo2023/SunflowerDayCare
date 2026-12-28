/** Calendar dates in school time, including the publication day.
 * Shared by the browser and the unattended Node cleanup script.
 * The equivalent rules use request.time (13 or 6 prior dates). */
export const boardWindows = { announcements: 14, evaluations: 7 } as const;

/** Access can be shorter than physical retention. */
export const boardReadWindows = {
  ...boardWindows,
  readerAnnouncements: 7,
} as const;
export type BoardWindow = keyof typeof boardReadWindows;

export function boardCutoff(today: string, part: BoardWindow) {
  const date = new Date(today + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + 1 - boardReadWindows[part]);
  return date.toISOString().slice(0, 10);
}
