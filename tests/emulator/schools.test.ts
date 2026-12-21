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
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { afterAll, beforeEach, expect, test } from 'vitest';
import {
  createSchool,
  deleteSchool,
  loadAdminSchools,
  maxSchoolsPerAccount,
} from '../../src/features/admin/schools';
import { saveSchoolName } from '../../src/features/admin/schoolName';
import { schoolDayAt } from '../../src/features/pickup/schoolPickupTime';

const projectId = 'demo-sunflower-schools';
const [emulatorHost, emulatorPort] = (
  process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'
).split(':');
let environment: RulesTestEnvironment | undefined;
const home = 'school-home';
const other = 'school-other';
const today = schoolDayAt(Date.now());

function dbFor(uid: string, verified = true) {
  return environment!
    .authenticatedContext(uid, { email_verified: verified })
    .firestore() as unknown as Firestore;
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
  await environment.clearFirestore();
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const batch = writeBatch(db);
    for (const id of [home, other]) {
      const school = doc(db, 'schools', id);
      batch.set(school, {
        name: `Sample ${id}`,
        active: true,
        parentEnrollmentOpen: true,
        createdAt: Timestamp.fromMillis(Date.now() - 3 * 86_400_000),
      });
      for (const role of ['ADMIN', 'TEACHER', 'DISPLAY', 'PARENT'])
        batch.set(doc(school, 'members', `${id}-${role}`), {
          role,
          active: true,
        });
    }
    batch.set(doc(db, 'schools', home, 'members', 'OLD-ADMIN'), {
      role: 'ADMIN',
      active: false,
    });
    await batch.commit();
  });
});

afterAll(async () => {
  await environment?.cleanup();
});

const admin = `${home}-ADMIN`;

test('an administrator adds a school, becomes its administrator and sees it in the list', async () => {
  const db = dbFor(admin);
  const school = await createSchool(db, admin, home, '  Sample new school ');
  expect(school.id).toMatch(/^school-[a-z0-9]{12}$/);
  const saved = await assertSucceeds(getDoc(school));
  expect(saved.data()).toMatchObject({
    name: 'Sample new school',
    active: true,
    createdBy: admin,
    createdFrom: home,
  });
  // The new school works like any other: its administrator can rename it.
  await saveSchoolName(school, admin, 'Sample renamed school');
  const schools = await loadAdminSchools(db, admin, home);
  expect(schools.map(({ name }) => name).sort()).toEqual(
    [`Sample ${home}`, 'Sample renamed school'].sort(),
  );
  // Only the account reads its list.
  await assertFails(
    getDocs(
      collection(dbFor(`${home}-TEACHER`), 'users', admin, 'adminSchools'),
    ),
  );
});

test('nobody else can add a school or make themselves an administrator', async () => {
  const valid = (uid: string, from = home) => ({
    name: 'Sample school',
    timezone: 'America/Los_Angeles',
    active: true,
    parentEnrollmentOpen: true,
    createdBy: uid,
    createdAt: serverTimestamp(),
    createdFrom: from,
  });
  const attempt = (
    uid: string,
    fields: Record<string, unknown>,
    options: { verified?: boolean; id?: string; member?: boolean } = {},
  ) => {
    const db = dbFor(uid, options.verified ?? true);
    const school = doc(db, 'schools', options.id ?? 'school-abcdefghijkl');
    const batch = writeBatch(db);
    batch.set(doc(db, 'schoolCreationCounts', uid), { count: 1 });
    batch.set(school, fields);
    if (options.member !== false)
      batch.set(doc(school, 'members', uid), { role: 'ADMIN', active: true });
    return batch.commit();
  };
  for (const role of ['TEACHER', 'DISPLAY', 'PARENT'])
    await assertFails(attempt(`${home}-${role}`, valid(`${home}-${role}`)));
  await assertFails(attempt('OLD-ADMIN', valid('OLD-ADMIN')));
  await assertFails(attempt('outsider', valid('outsider')));
  await assertFails(attempt(admin, valid(admin), { verified: false }));
  // From a school the caller does not administer.
  await assertFails(attempt(admin, valid(admin, other)));
  // Bad id, impersonation, client time, extra or missing fields, closed.
  await assertFails(attempt(admin, valid(admin), { id: 'school-01x' }));
  await assertFails(attempt(admin, valid(other)));
  await assertFails(
    attempt(admin, { ...valid(admin), createdAt: Timestamp.now() }),
  );
  await assertFails(attempt(admin, { ...valid(admin), extra: true }));
  await assertFails(attempt(admin, { ...valid(admin), active: false }));
  await assertFails(attempt(admin, { ...valid(admin), name: ' ' }));
  // Without becoming its administrator in the same write.
  await assertFails(attempt(admin, valid(admin), { member: false }));
  await assertSucceeds(attempt(admin, valid(admin)));

  // Joining an existing school as administrator is refused.
  for (const id of [home, other, 'school-abcdefghijkl'])
    await assertFails(
      setDoc(doc(dbFor('outsider'), 'schools', id, 'members', 'outsider'), {
        role: 'ADMIN',
        active: true,
      }),
    );
  // A list entry needs a real administrator membership.
  await assertFails(
    setDoc(
      doc(dbFor('outsider'), 'users', 'outsider', 'adminSchools', home),
      {},
    ),
  );
  await assertFails(
    setDoc(doc(dbFor(admin), 'users', admin, 'adminSchools', other), {}),
  );
  await assertSucceeds(
    setDoc(doc(dbFor(admin), 'users', admin, 'adminSchools', home), {}),
  );
});

test(`an account opens at most ${maxSchoolsPerAccount} schools`, async () => {
  const db = dbFor(admin);
  await environment!.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'schoolCreationCounts', admin), {
      count: maxSchoolsPerAccount - 1,
    });
  });
  await createSchool(db, admin, home, 'Sample last school');
  await expect(
    createSchool(db, admin, home, 'Sample one too many'),
  ).rejects.toThrow();
  // The count cannot be lowered or reset.
  await assertFails(
    setDoc(doc(db, 'schoolCreationCounts', admin), { count: 1 }),
  );
  await assertFails(deleteDoc(doc(db, 'schoolCreationCounts', admin)));
});

async function fillSchool(id: string) {
  await environment!.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const school = doc(db, 'schools', id);
    const batch = writeBatch(db);
    const yesterday = schoolDayAt(Date.now() - 86_400_000);
    for (let index = 0; index < 230; index += 1)
      batch.set(doc(school, 'students', `kid-${index}`), {
        displayName: `Sample kid ${index}`,
        active: true,
      });
    batch.set(doc(school, 'settings', 'opening'), {
      openingTime: '08:00',
      closingTime: '17:00',
    });
    batch.set(doc(school, 'guardians', 'kid-1', 'grants', `${id}-PARENT`), {
      authorized: true,
    });
    batch.set(
      doc(school, 'members', `${id}-PARENT`, 'studentRefs', 'kid-gone'),
      { studentId: 'kid-gone' },
    );
    batch.set(doc(school, 'guardians', 'kid-gone', 'grants', `${id}-PARENT`), {
      authorized: true,
    });
    batch.set(doc(school, 'displayAttendanceDays', today, 'records', 'kid-1'), {
      status: 'checkedIn',
    });
    batch.set(
      doc(school, 'managementActivityDays', yesterday, 'events', 'event-1'),
      { kind: 'school-renamed' },
    );
    batch.set(doc(school, 'attendanceArchives', yesterday), { day: yesterday });
    batch.set(
      doc(school, 'attendanceArchives', yesterday, 'records', 'kid-1'),
      { status: 'clockedOut' },
    );
    batch.set(doc(school, 'pickupEstimateDays', today, 'owners', 'kid-1'), {
      owner: 'x',
    });
    await batch.commit();
  });
}

test('deleting a school closes it at once, then removes everything under it', async () => {
  await fillSchool(home);
  await fillSchool(other);
  const db = dbFor(admin);
  // Nobody can delete school data while the school is open.
  await assertFails(deleteDoc(doc(db, 'schools', home, 'students', 'kid-1')));
  // Teachers, other schools' administrators and inactive administrators
  // cannot start a deletion.
  for (const uid of [`${home}-TEACHER`, `${other}-ADMIN`, 'OLD-ADMIN'])
    await assertFails(
      updateDoc(doc(dbFor(uid), 'schools', home), {
        active: false,
        deleting: true,
      }),
    );
  // Closing must close: not only mark it.
  await assertFails(updateDoc(doc(db, 'schools', home), { deleting: true }));

  const phases = new Set<string>();
  const run = deleteSchool(doc(db, 'schools', home), admin, (progress) =>
    phases.add(progress.phase),
  );
  await run;
  expect([...phases]).toEqual(['closing', 'scanning', 'deleting']);

  await environment!.withSecurityRulesDisabled(async (context) => {
    const raw = context.firestore();
    const school = doc(raw, 'schools', home);
    expect((await getDoc(school)).exists()).toBe(false);
    for (const path of [
      ['students'],
      ['members'],
      ['settings'],
      ['guardians', 'kid-1', 'grants'],
      ['guardians', 'kid-gone', 'grants'],
      ['members', `${home}-PARENT`, 'studentRefs'],
      ['displayAttendanceDays', today, 'records'],
      ['attendanceArchives'],
      ['pickupEstimateDays', today, 'owners'],
    ])
      expect(
        (await getDocs(collection(raw, school.path, ...path))).size,
        path.join('/'),
      ).toBe(0);
    // The other school is untouched.
    const kept = doc(raw, 'schools', other);
    expect((await getDocs(collection(kept, 'students'))).size).toBe(230);
    expect((await getDoc(kept)).data()?.active).toBe(true);
  });
  expect(await loadAdminSchools(db, admin, home)).toEqual([]);
});

test('a closed school is out of reach for everyone but its administrators', async () => {
  await fillSchool(home);
  await environment!.withSecurityRulesDisabled(async (context) => {
    await updateDoc(doc(context.firestore(), 'schools', home), {
      active: false,
      deleting: true,
    });
  });
  for (const uid of [
    `${home}-TEACHER`,
    `${home}-DISPLAY`,
    `${home}-PARENT`,
    `${other}-ADMIN`,
    'OLD-ADMIN',
  ]) {
    const db = dbFor(uid);
    await assertFails(getDoc(doc(db, 'schools', home, 'students', 'kid-1')));
    await assertFails(deleteDoc(doc(db, 'schools', home, 'students', 'kid-1')));
  }
  await assertFails(
    deleteDoc(doc(dbFor(admin, false), 'schools', home, 'students', 'kid-1')),
  );
  // Its administrator can finish an interrupted deletion.
  await deleteSchool(doc(dbFor(admin), 'schools', home), admin);
  await environment!.withSecurityRulesDisabled(async (context) => {
    expect(
      (await getDoc(doc(context.firestore(), 'schools', home))).exists(),
    ).toBe(false);
  });
});
