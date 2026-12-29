import { readFileSync } from 'node:fs';
import {
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  doc,
  getDoc,
  writeBatch,
  serverTimestamp,
  setDoc,
  deleteDoc,
} from 'firebase/firestore';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { holidayDays } from '../../src/features/admin/schoolCalendar';
import { shiftDay } from '../../src/features/admin/schoolTerm';
import { addToSavedWeekendLists } from '../../src/features/attendance/studentPrograms';
import { schoolDayAt } from '../../src/features/pickup/schoolPickupTime';

const projectId = 'demo-sunflower-weekend-lists';
const today = schoolDayAt(Date.now());
const [emulatorHost, emulatorPort] = (
  process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'
).split(':');
let environment: RulesTestEnvironment | undefined;
let schoolId = '';
let schoolCount = 0;

// Every day is a weekend program day for the first week, so the test does
// not depend on today's weekday; a holiday program follows.
const holidayPrograms = {
  weekend: {
    name: 'Weekend',
    startDate: today,
    endDate: shiftDay(today, 6),
    openingTime: '09:00',
    closingTime: '15:00',
    kind: 'weekend',
    weekdays: [0, 1, 2, 3, 4, 5, 6],
  },
  winter: {
    name: 'Winter',
    startDate: shiftDay(today, 10),
    endDate: shiftDay(today, 11),
    openingTime: '09:00',
    closingTime: '15:00',
  },
};
const closed = shiftDay(today, 4);

beforeEach(async () => {
  environment ??= await initializeTestEnvironment({
    projectId,
    firestore: {
      host: emulatorHost,
      port: Number(emulatorPort),
      rules: readFileSync('firestore.rules', 'utf8'),
    },
  });
  schoolId = `weekend-lists-school-${++schoolCount}`;
  await environment.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    const batch = writeBatch(context.firestore());
    batch.set(school, { active: true, name: 'Sample School' });
    batch.set(doc(school, 'members', 'ADMIN'), { role: 'ADMIN', active: true });
    for (const id of ['kid-a', 'kid-new'])
      batch.set(doc(school, 'students', id), {
        displayName: `Sample ${id}`,
        active: true,
      });
    batch.set(doc(school, 'settings', 'opening'), {
      openingTime: '08:00',
      closingTime: '18:00',
      closures: { [closed]: 'Sample closure' },
      holidayPrograms,
      holidayDays: holidayDays(holidayPrograms as never),
    });
    // Saved lists: today, day 3 (already has the student), the closure and
    // the holiday program. Day 2 has no list.
    const list = (day: string, studentId: string) =>
      batch.set(doc(school, 'programEnrollments', `${day}_${studentId}`), {
        day,
        studentId,
        addedBy: 'ADMIN',
      });
    list(today, 'kid-a');
    list(shiftDay(today, 3), 'kid-a');
    list(shiftDay(today, 3), 'kid-new');
    list(closed, 'kid-a');
    list(shiftDay(today, 10), 'kid-a');
    list(shiftDay(today, -1), 'kid-a');
    await batch.commit();
  });
});

afterAll(async () => {
  await environment?.cleanup();
});

test('staff cannot edit today’s extra roster after archiving; a future list remains editable', async () => {
  const school = doc(
    environment!
      .authenticatedContext('ADMIN', { email_verified: true })
      .firestore(),
    'schools',
    schoolId,
  );
  await environment!.withSecurityRulesDisabled(async (c) => {
    await setDoc(
      doc(c.firestore(), 'schools', schoolId, 'attendanceArchives', today),
      { frozen: true, scheduledAt: serverTimestamp() },
    );
  });
  const entry = (day: string) =>
    doc(school, 'programEnrollments', day + '_kid-a');
  await expect(deleteDoc(entry(today))).rejects.toMatchObject({
    code: 'permission-denied',
  });
  await expect(
    addToSavedWeekendLists(school, 'ADMIN', 'kid-new', today),
  ).rejects.toThrow();
  expect((await getDoc(entry(today))).exists()).toBe(true);
  await deleteDoc(entry(shiftDay(today, 3)));
});

test('a new weekend student joins the weekend lists already saved from today on, and no others', async () => {
  const school = doc(
    environment!
      .authenticatedContext('ADMIN', { email_verified: true })
      .firestore(),
    'schools',
    schoolId,
  );
  expect(
    await addToSavedWeekendLists(school, 'ADMIN', 'kid-new', today),
  ).toEqual([today]);
  await environment!.withSecurityRulesDisabled(async (context) => {
    const saved = doc(context.firestore(), 'schools', schoolId);
    const listed = async (day: string) =>
      (
        await getDoc(doc(saved, 'programEnrollments', `${day}_kid-new`))
      ).exists();
    expect(await listed(today)).toBe(true);
    // A day without a list expects weekend students already.
    expect(await listed(shiftDay(today, 2))).toBe(false);
    // Closures, holiday programs and past days stay as staff saved them.
    expect(await listed(closed)).toBe(false);
    expect(await listed(shiftDay(today, 10))).toBe(false);
    expect(await listed(shiftDay(today, -1))).toBe(false);
  });
  // Running it again adds nothing.
  expect(
    await addToSavedWeekendLists(school, 'ADMIN', 'kid-new', today),
  ).toEqual([]);
});

test('someone outside the school cannot add students to the lists', async () => {
  const outsider = doc(
    environment!
      .authenticatedContext('STRANGER', { email_verified: true })
      .firestore(),
    'schools',
    schoolId,
  );
  await expect(
    addToSavedWeekendLists(outsider, 'STRANGER', 'kid-new', today),
  ).rejects.toThrow();
});
