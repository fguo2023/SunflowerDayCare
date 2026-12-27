import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { writeManagementActivity } from '../../src/features/admin/managementActivity';
import {
  archiveRestoreInput,
  createTermArchive,
  parseTermArchive,
} from '../../src/features/admin/termArchive';
import {
  clearBeforeTerm,
  deleteTermDocuments,
  prepareTermClearing,
  restoreTermDocuments,
  saveTerm,
  shiftDay,
  watchSchoolTerm,
  yearAfter,
} from '../../src/features/admin/schoolTerm';
import { schoolDayAt } from '../../src/features/pickup/schoolPickupTime';

const projectId = 'demo-sunflower-school-term';
const today = schoolDayAt(Date.now());
const old = shiftDay(today, -1);
const [emulatorHost, emulatorPort] = (
  process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'
).split(':');
let environment: RulesTestEnvironment | undefined;
let schoolId = '';
let schoolCount = 0;

function schoolFor(uid: string) {
  const db = environment!
    .authenticatedContext(uid, { email_verified: true })
    .firestore();
  return doc(db, 'schools', schoolId);
}

beforeEach(async () => {
  environment ??= await initializeTestEnvironment({
    projectId,
    firestore: {
      host: emulatorHost,
      port: Number(emulatorPort),
      rules: readFileSync('firestore.rules', 'utf8'),
    },
  });
  schoolId = `school-term-school-${++schoolCount}`;
  await environment.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    const batch = writeBatch(context.firestore());
    batch.set(school, {
      active: true,
      name: 'Sample School',
      // Only the last weeks are scanned, which keeps the test quick.
      resetCompletedBefore: shiftDay(today, -20),
    });
    batch.set(doc(school, 'members', 'ADMIN'), { role: 'ADMIN', active: true });
    batch.set(doc(school, 'members', 'TEACHER'), {
      role: 'TEACHER',
      active: true,
    });
    batch.set(doc(school, 'students', 'kid-a'), {
      displayName: 'Sample A',
      active: true,
    });
    for (const day of [old, today]) {
      batch.set(doc(school, 'attendanceArchives', day), { day });
      batch.set(doc(school, 'attendanceArchives', day, 'records', 'g0_kid-a'), {
        studentId: 'kid-a',
      });
      batch.set(doc(school, 'attendanceDays', day, 'records', 'kid-a'), {
        status: 'clockedOut',
      });
      batch.set(doc(school, 'displayAttendanceDays', day, 'records', 'kid-a'), {
        status: 'clockedOut',
      });
      batch.set(doc(school, 'managementActivityDays', day, 'events', 'e1'), {
        kind: 'school-renamed',
      });
      for (const name of ['studentLeaves', 'displayLeaves', 'leaveRequests'])
        batch.set(doc(school, name, `leave-${day}`), {
          studentId: 'kid-a',
          startDate: day,
          endDate: day,
        });
      batch.set(doc(school, 'programEnrollments', `${day}_kid-a`), {
        day,
        studentId: 'kid-a',
      });
    }
    await batch.commit();
  });
});

afterAll(async () => {
  await environment?.cleanup();
});

function withActivity(
  uid: string,
  kind: 'term-start-saved' | 'term-data-cleared' | 'term-data-restored',
  change: Record<string, string>,
  name: string,
  previousName: string,
  relatedName?: string,
) {
  const school = schoolFor(uid);
  return runTransaction(school.firestore, async (transaction) => {
    transaction.update(school, change);
    writeManagementActivity(transaction, school, uid, {
      kind,
      subjectId: 'school',
      name,
      previousName,
      ...(relatedName !== undefined && { relatedName }),
    });
  });
}

/** A year-long term from the given opening day, saved by the administrator. */
function saveYear(start: string) {
  return saveTerm(schoolFor('ADMIN'), 'ADMIN', start, yearAfter(start), today);
}

/** Puts the opening day at today, as if it had been set in advance. */
async function openToday() {
  await environment!.withSecurityRulesDisabled(async (context) => {
    await updateDoc(doc(context.firestore(), 'schools', schoolId), {
      termStart: today,
    });
  });
}

test('the administrator sets the term, from up to a year back, with an activity entry', async () => {
  const next = shiftDay(today, 15);
  await assertSucceeds(saveYear(next));
  let data = (await getDoc(schoolFor('ADMIN'))).data();
  expect(data?.termStart).toBe(next);
  expect(data?.termEnd).toBe(yearAfter(next));
  // An opening day that has already come, within a year, is allowed too.
  const past = shiftDay(today, -300);
  await assertSucceeds(
    saveTerm(schoolFor('ADMIN'), 'ADMIN', past, shiftDay(today, 30), today),
  );
  data = (await getDoc(schoolFor('ADMIN'))).data();
  expect(data?.termStart).toBe(past);
  const end = shiftDay(today, 30);
  const term = (start: string, termEnd: string) =>
    withActivity(
      'ADMIN',
      'term-start-saved',
      { termStart: start, termEnd },
      start,
      past,
      termEnd,
    );
  // A teacher, more than a year back, too far ahead, a bad date, an end day
  // not after the opening day or before today, no end day, no activity or a
  // wrong activity entry: refused.
  await assertFails(
    withActivity(
      'TEACHER',
      'term-start-saved',
      { termStart: next, termEnd: end },
      next,
      past,
      end,
    ),
  );
  for (const [start, termEnd] of [
    [shiftDay(today, -370), end],
    [shiftDay(today, 401), shiftDay(today, 500)],
    ['2027-13-01', end],
    [next, next],
    [next, shiftDay(next, -1)],
    [shiftDay(today, -10), old],
    // Past 18 months (550 days at most) after the opening day.
    [next, shiftDay(next, 551)],
  ])
    await assertFails(term(start, termEnd));
  await assertFails(
    withActivity(
      'ADMIN',
      'term-start-saved',
      { termStart: next },
      next,
      past,
      '',
    ),
  );
  await assertFails(
    updateDoc(schoolFor('ADMIN'), { termStart: next, termEnd: end }),
  );
  await assertFails(
    withActivity(
      'ADMIN',
      'term-start-saved',
      { termStart: next, termEnd: end },
      next,
      past,
      shiftDay(end, 1),
    ),
  );
  await assertSucceeds(term(next, end));
  // An 18-month term, even one opening 400 days ahead.
  const far = shiftDay(today, 400);
  const farEnd = shiftDay(far, 550);
  await assertSucceeds(
    withActivity(
      'ADMIN',
      'term-start-saved',
      { termStart: far, termEnd: farEnd },
      far,
      next,
      farEnd,
    ),
  );
});

test('saving the term moves the weekend program onto it, and nothing else', async () => {
  const opening = (uid: string) => doc(schoolFor(uid), 'settings', 'opening');
  await environment!.withSecurityRulesDisabled(async (context) => {
    await setDoc(
      doc(context.firestore(), 'schools', schoolId, 'settings', 'opening'),
      {
        openingTime: '07:30',
        closingTime: '18:00',
        closures: {},
        holidayPrograms: {
          weekend: {
            name: 'Weekend',
            startDate: shiftDay(today, -100),
            endDate: shiftDay(today, -50),
            openingTime: '09:00',
            closingTime: '15:00',
            kind: 'weekend',
            weekdays: [6, 0],
          },
        },
      },
    );
  });
  const next = shiftDay(today, 15);
  await assertSucceeds(saveYear(next));
  const program = (await getDoc(opening('ADMIN'))).data()?.holidayPrograms
    .weekend;
  expect(program.startDate).toBe(next);
  expect(program.endDate).toBe(yearAfter(next));
  expect(
    Object.keys((await getDoc(opening('ADMIN'))).data()?.holidayDays).length,
  ).toBeGreaterThan(90);
  // A term entry does not cover other changes to the hours.
  const school = schoolFor('ADMIN');
  await assertFails(
    runTransaction(school.firestore, async (transaction) => {
      const start = shiftDay(today, 16);
      transaction.update(school, {
        termStart: start,
        termEnd: yearAfter(start),
      });
      transaction.update(doc(school, 'settings', 'opening'), {
        openingTime: '06:00',
      });
      writeManagementActivity(transaction, school, 'ADMIN', {
        kind: 'term-start-saved',
        subjectId: 'school',
        name: start,
        previousName: next,
        relatedName: yearAfter(start),
      });
    }),
  );
});

test('clearing needs an opening day, stops at it, and only removes what is dated before it', async () => {
  // Without an opening day nothing can be cleared.
  await assertFails(
    withActivity(
      'ADMIN',
      'term-data-cleared',
      { resetBefore: today },
      today,
      '',
    ),
  );
  await expect(
    clearBeforeTerm(schoolFor('ADMIN'), 'ADMIN', today),
  ).rejects.toThrow();
  // Before the opening day, an early clearing stops at today, never at the
  // opening day itself.
  const next = shiftDay(today, 15);
  await saveYear(next);
  await assertFails(
    withActivity('ADMIN', 'term-data-cleared', { resetBefore: next }, next, ''),
  );
  await openToday();
  // Only the opening day itself, by the administrator, with activity.
  await assertFails(
    withActivity('ADMIN', 'term-data-cleared', { resetBefore: old }, old, ''),
  );
  await assertFails(
    withActivity(
      'TEACHER',
      'term-data-cleared',
      { resetBefore: today },
      today,
      '',
    ),
  );
  await assertFails(updateDoc(schoolFor('ADMIN'), { resetBefore: today }));
  // Nothing old can be deleted before the clearing starts.
  await assertFails(
    deleteDoc(doc(schoolFor('ADMIN'), 'attendanceArchives', old)),
  );
  await assertSucceeds(
    withActivity(
      'ADMIN',
      'term-data-cleared',
      { resetBefore: today },
      today,
      '',
    ),
  );
  // Then only dated records before it, and only by the administrator.
  await assertFails(
    deleteDoc(doc(schoolFor('TEACHER'), 'attendanceArchives', old)),
  );
  await assertFails(
    deleteDoc(doc(schoolFor('ADMIN'), 'attendanceArchives', today)),
  );
  await assertFails(
    deleteDoc(doc(schoolFor('ADMIN'), 'studentLeaves', `leave-${today}`)),
  );
  await assertFails(deleteDoc(doc(schoolFor('ADMIN'), 'students', 'kid-a')));
  await assertFails(
    updateDoc(schoolFor('ADMIN'), { resetCompletedBefore: old }),
  );
  await assertSucceeds(
    deleteDoc(
      doc(schoolFor('ADMIN'), 'attendanceArchives', old, 'records', 'g0_kid-a'),
    ),
  );
});

test('from the opening day the administrator clears the older data; the rest stays', async () => {
  await openToday();
  const deleted = await clearBeforeTerm(schoolFor('ADMIN'), 'ADMIN', today);
  // Archive and its record, day record, display record, event, three leave
  // kinds and the day list.
  expect(deleted).toBe(9);
  await environment!.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    const data = (await getDoc(school)).data();
    expect(data?.resetBefore).toBe(today);
    expect(data?.resetCompletedBefore).toBe(today);
    for (const [parent, id] of [
      ['attendanceArchives', old],
      ['studentLeaves', `leave-${old}`],
      ['leaveRequests', `leave-${old}`],
      ['programEnrollments', `${old}_kid-a`],
    ])
      expect((await getDoc(doc(school, parent, id))).exists()).toBe(false);
    for (const [parent, child] of [
      ['attendanceArchives', 'records'],
      ['attendanceDays', 'records'],
      ['displayAttendanceDays', 'records'],
    ]) {
      expect((await getDocs(collection(school, parent, old, child))).size).toBe(
        0,
      );
      expect(
        (await getDocs(collection(school, parent, today, child))).size,
      ).toBe(1);
    }
    for (const [parent, id] of [
      ['attendanceArchives', today],
      ['studentLeaves', `leave-${today}`],
      ['programEnrollments', `${today}_kid-a`],
      ['students', 'kid-a'],
      ['members', 'TEACHER'],
    ])
      expect((await getDoc(doc(school, parent, id))).exists()).toBe(true);
    // Today's log keeps its seeded entry and the clearing itself.
    const kinds = (
      await getDocs(
        collection(school, 'managementActivityDays', today, 'events'),
      )
    ).docs.map((event) => event.data().kind);
    expect(kinds).toEqual(
      expect.arrayContaining(['school-renamed', 'term-data-cleared']),
    );
  });
});

test('the administrator can clear early; the days up to the opening day wait for it', async () => {
  const next = shiftDay(today, 15);
  await saveYear(next);
  const deleted = await clearBeforeTerm(schoolFor('ADMIN'), 'ADMIN', today);
  expect(deleted).toBe(9);
  await environment!.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    const data = (await getDoc(school)).data();
    // The cutoff is today; the opening day stays set for later.
    expect(data?.resetBefore).toBe(today);
    expect(data?.resetCompletedBefore).toBe(today);
    expect(data?.termStart).toBe(next);
    expect(
      (await getDoc(doc(school, 'attendanceArchives', old))).exists(),
    ).toBe(false);
    expect(
      (await getDoc(doc(school, 'attendanceArchives', today))).exists(),
    ).toBe(true);
  });
  // Today's records cannot be deleted until a later clearing moves the cutoff.
  await assertFails(
    deleteDoc(doc(schoolFor('ADMIN'), 'attendanceArchives', today)),
  );
  // Nothing new to clear again today.
  await expect(
    clearBeforeTerm(schoolFor('ADMIN'), 'ADMIN', today),
  ).rejects.toThrow();
  // The opening day can still move, but not to or before the cleared day.
  await assertSucceeds(saveYear(shiftDay(today, 20)));
});

test('after the opening day the next one can be set before clearing; the old data is still cleared', async () => {
  await openToday();
  const next = shiftDay(today, 200);
  await assertSucceeds(saveYear(next));
  // Before the new opening day the cutoff is today, so the data before the
  // old opening day is cleared too.
  const deleted = await clearBeforeTerm(schoolFor('ADMIN'), 'ADMIN', today);
  expect(deleted).toBe(9);
  await environment!.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    const data = (await getDoc(school)).data();
    expect(data?.termStart).toBe(next);
    expect(data?.resetBefore).toBe(today);
    expect(data?.resetCompletedBefore).toBe(today);
  });
  // A teacher still cannot set it.
  await assertFails(
    updateDoc(schoolFor('TEACHER'), { termStart: shiftDay(today, 210) }),
  );
});

test('with a term set, only the history before today can be cleared, at any time', async () => {
  // Mid-term, 20 days before the end (owner, 2026-12-26): the cutoff is
  // today, not the opening day or any later day.
  await saveTerm(
    schoolFor('ADMIN'),
    'ADMIN',
    shiftDay(today, -100),
    shiftDay(today, 20),
    today,
  );
  for (const day of [shiftDay(today, -100), shiftDay(today, 1)])
    await assertFails(
      withActivity('ADMIN', 'term-data-cleared', { resetBefore: day }, day, ''),
    );
  // 10 days before the end: the history before today.
  await saveTerm(
    schoolFor('ADMIN'),
    'ADMIN',
    shiftDay(today, -100),
    shiftDay(today, 10),
    today,
  );
  await assertFails(
    withActivity(
      'ADMIN',
      'term-data-cleared',
      { resetBefore: shiftDay(today, -100) },
      shiftDay(today, -100),
      '',
    ),
  );
  const deleted = await clearBeforeTerm(schoolFor('ADMIN'), 'ADMIN', today);
  expect(deleted).toBe(9);
  expect((await getDoc(schoolFor('ADMIN'))).data()?.resetBefore).toBe(today);
  // Then the new term opens from today on.
  await assertFails(
    withActivity(
      'ADMIN',
      'term-start-saved',
      { termStart: shiftDay(today, -1), termEnd: shiftDay(today, 300) },
      shiftDay(today, -1),
      shiftDay(today, -100),
      shiftDay(today, 300),
    ),
  );
  await assertSucceeds(
    saveTerm(
      schoolFor('ADMIN'),
      'ADMIN',
      shiftDay(today, 10),
      yearAfter(shiftDay(today, 10)),
      today,
    ),
  );
});

/** Clears as the page does, returning the archive file's restore input. */
async function clearWithArchive() {
  const school = schoolFor('ADMIN');
  const { resetBefore, documents } = await prepareTermClearing(
    school,
    'ADMIN',
    today,
  );
  const file = createTermArchive(
    { schoolName: 'Sample School', startDate: old, endDate: old },
    [],
    new Date(),
    {
      schoolId,
      clearedBefore: resetBefore,
      documents: documents.map(({ ref, data }) => ({
        path: ref.path.slice(school.path.length + 1),
        data,
      })),
    },
  );
  await deleteTermDocuments(school, resetBefore, documents);
  const archive = parseTermArchive(await file.text());
  return archiveRestoreInput(archive!)!;
}

test('the archive file restores the cleared records, without overwriting, and the next clearing removes them', async () => {
  await openToday();
  const restore = await clearWithArchive();
  expect(restore.documents).toHaveLength(9);
  // A teacher cannot open the days or write the records back.
  await assertFails(updateDoc(schoolFor('TEACHER'), { restoredFrom: old }));
  await expect(
    restoreTermDocuments(schoolFor('TEACHER'), 'TEACHER', today, restore),
  ).rejects.toThrow();
  // Nor can the administrator write before the days are opened.
  await assertFails(
    setDoc(doc(schoolFor('ADMIN'), 'attendanceArchives', old), { day: old }),
  );
  // One record is back already: it stays as it is.
  await environment!.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    await setDoc(doc(school, 'studentLeaves', `leave-${old}`), {
      studentId: 'kid-a',
      startDate: old,
      endDate: old,
      kept: true,
    });
  });
  const written = await restoreTermDocuments(
    schoolFor('ADMIN'),
    'ADMIN',
    today,
    restore,
  );
  expect(written).toBe(8);
  await environment!.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    const data = (await getDoc(school)).data();
    expect(data?.restoredFrom).toBe(old);
    expect(
      (
        await getDoc(
          doc(school, 'attendanceArchives', old, 'records', 'g0_kid-a'),
        )
      ).data(),
    ).toEqual({ studentId: 'kid-a' });
    expect(
      (await getDoc(doc(school, 'studentLeaves', `leave-${old}`))).data()?.kept,
    ).toBe(true);
    const kinds = (
      await getDocs(
        collection(school, 'managementActivityDays', today, 'events'),
      )
    ).docs.map((event) => event.data().kind);
    expect(kinds).toContain('term-data-restored');
  });
  // Running it again writes nothing more.
  expect(
    await restoreTermDocuments(schoolFor('ADMIN'), 'ADMIN', today, restore),
  ).toBe(0);

  // Only the clearable collections, only the opened days, never today on.
  const admin = schoolFor('ADMIN');
  await assertFails(
    setDoc(doc(admin, 'attendanceArchives', old, 'other', 'x'), {}),
  );
  await assertFails(
    setDoc(doc(admin, 'attendanceArchives', shiftDay(old, -3)), {}),
  );
  await assertFails(
    setDoc(doc(admin, 'attendanceDays', today, 'records', 'x'), {}),
  );
  await assertFails(
    setDoc(doc(admin, 'leaveRequests', 'fake'), { endDate: today }),
  );
  await assertFails(setDoc(doc(admin, 'leaveRequests', 'fake'), {}));
  // restoredFrom only moves back, before the cleared day, with its entry.
  await assertFails(updateDoc(admin, { restoredFrom: today }));
  await assertFails(updateDoc(admin, { restoredFrom: shiftDay(old, -3) }));
  await assertFails(
    withActivity(
      'ADMIN',
      'term-data-cleared',
      { restoredFrom: shiftDay(old, -3) },
      shiftDay(old, -3),
      old,
    ),
  );

  // The next clearing deletes the restored records again.
  await environment!.withSecurityRulesDisabled(async (context) => {
    await updateDoc(doc(context.firestore(), 'schools', schoolId), {
      resetBefore: old,
      resetCompletedBefore: old,
      restoredFrom: shiftDay(old, -1),
    });
  });
  expect(await clearBeforeTerm(schoolFor('ADMIN'), 'ADMIN', today)).toBe(9);
  await environment!.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    const data = (await getDoc(school)).data();
    expect(data?.resetCompletedBefore).toBe(today);
    expect(data && 'restoredFrom' in data).toBe(false);
    expect(
      (await getDoc(doc(school, 'attendanceArchives', old))).exists(),
    ).toBe(false);
  });
});

test('no restore while a clearing is unfinished', async () => {
  await openToday();
  const restore = await clearWithArchive();
  await environment!.withSecurityRulesDisabled(async (context) => {
    await updateDoc(doc(context.firestore(), 'schools', schoolId), {
      resetBefore: shiftDay(today, 1),
    });
  });
  await expect(
    restoreTermDocuments(schoolFor('ADMIN'), 'ADMIN', today, restore),
  ).rejects.toThrow();
  await assertFails(
    withActivity('ADMIN', 'term-data-restored', { restoredFrom: old }, old, ''),
  );
});

test('the open page hears the saved term at once', async () => {
  const school = schoolFor('ADMIN');
  const seen: (string | undefined)[] = [];
  const stop = watchSchoolTerm(
    school,
    (state) => seen.push(state.termEnd),
    () => seen.push('error'),
  );
  await new Promise((resolve) => setTimeout(resolve, 500));
  const end = shiftDay(today, 6);
  await saveTerm(school, 'ADMIN', shiftDay(today, -100), end, today);
  await new Promise((resolve) => setTimeout(resolve, 1500));
  stop();
  expect(seen.at(-1)).toBe(end);
});
