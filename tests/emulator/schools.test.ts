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
import {
  acceptInvitation,
  disableAdministrator,
  inviteAdministrator,
  revokeInvitation,
} from '../../src/features/admin/schoolAdmins';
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
        ownerUid: `${id}-ADMIN`,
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

function adminDb(uid: string, verified = true) {
  return environment!
    .authenticatedContext(uid, {
      email_verified: verified,
      email: uid.toLowerCase() + '@example.test',
    })
    .firestore() as unknown as Firestore;
}

// One school with one administrator for now (owner's decision, 2026-12-24).
// The multi-school and multi-administrator tests below are kept for the
// plan in tasks/13-future-multi-school.md and skipped until it is taken up.
test('adding a school and inviting administrators are turned off for now', async () => {
  const db = dbFor(admin);
  await assertFails(createSchool(db, admin, home, 'Sample second school'));
  const school = doc(adminDb(admin), 'schools', home);
  await assertFails(inviteAdministrator(school, admin, 'new@example.test'));
  await assertFails(
    inviteAdministrator(school, admin, 'new@example.test', 'new'),
  );
  // Nobody makes themselves an administrator either.
  await assertFails(
    setDoc(doc(dbFor('outsider'), 'schools', home, 'members', 'outsider'), {
      role: 'ADMIN',
      active: true,
    }),
  );
});

test.skip('only the owner can invite; the verified recipient joins once in this school only', async () => {
  const site = (uid: string, verified = true) =>
    doc(adminDb(uid, verified), 'schools', home);
  const school = site(admin);
  const invite = await inviteAdministrator(school, admin, 'New@Example.test');
  const candidate = site('new');
  await assertFails(getDoc(doc(candidate, 'students', 'one')));
  await assertFails(getDoc(doc(site('new', false), 'adminInvites', invite.id)));
  await assertFails(getDoc(doc(site('stranger'), 'adminInvites', invite.id)));
  await assertFails(getDocs(collection(candidate, 'adminInvites')));
  await assertFails(
    updateDoc(doc(candidate, 'adminInvites', invite.id), {
      status: 'accepted',
      resolvedAt: serverTimestamp(),
      resolvedBy: 'new',
    }),
  );
  await assertFails(
    setDoc(doc(candidate, 'members', 'new'), {
      role: 'ADMIN',
      active: true,
      adminEmail: 'new@example.test',
      joinedAt: serverTimestamp(),
      inviteId: invite.id,
    }),
  );
  await assertSucceeds(acceptInvitation(candidate, invite.id, 'new'));
  expect(
    (await loadAdminSchools(candidate.firestore, 'new', other)).map((s) => [
      s.id,
      s.owner,
    ]),
  ).toEqual([[home, false]]);
  await assertFails(getDoc(doc(candidate.firestore, 'schools', other)));
  await assertFails(inviteAdministrator(candidate, 'new', 'next@example.test'));
  await assertFails(createSchool(candidate.firestore, 'new', home, 'Extra'));
  await assertFails(updateDoc(candidate, { active: false, deleting: true }));
  await assertFails(
    updateDoc(candidate, {
      ownerUid: 'new',
      ownerSince: serverTimestamp(),
      handoverId: invite.id,
    }),
  );
  await assertFails(disableAdministrator(candidate, 'new', admin));
  await assertFails(disableAdministrator(school, admin, admin));
  await assertFails(getDocs(collection(candidate, 'members')));
  await assertFails(updateDoc(invite, { status: 'pending' }));
  const stale = await inviteAdministrator(school, admin, 'new@example.test');
  await assertSucceeds(disableAdministrator(school, admin, 'new'));
  await assertFails(getDoc(candidate));
  await assertFails(acceptInvitation(candidate, invite.id, 'new'));
  await assertFails(acceptInvitation(candidate, stale.id, 'new'));
  const again = await inviteAdministrator(school, admin, 'new@example.test');
  await assertSucceeds(acceptInvitation(candidate, again.id, 'new'));
  await assertSucceeds(getDoc(candidate));
});

test.skip('an invitation cannot overwrite another role, survive cancellation, or outlast seven days', async () => {
  const owner = doc(adminDb(admin), 'schools', home);
  const join = (uid: string, id: string) =>
    acceptInvitation(doc(adminDb(uid), 'schools', home), id, uid);
  const teacher = home + '-TEACHER';
  const conflict = await inviteAdministrator(
    owner,
    admin,
    teacher + '@example.test',
  );
  await assertFails(join(teacher, conflict.id));
  const revoked = await inviteAdministrator(
    owner,
    admin,
    'invitee@example.test',
  );
  await revokeInvitation(revoked, admin);
  await assertFails(join('invitee', revoked.id));
  const expired = await inviteAdministrator(
    owner,
    admin,
    'invitee@example.test',
  );
  await environment!.withSecurityRulesDisabled(async (ctx) => {
    await updateDoc(doc(ctx.firestore(), expired.path), {
      createdAt: Timestamp.fromMillis(Date.now() - 8 * 86400000),
    });
  });
  await assertFails(join('invitee', expired.id));
  await assertFails(updateDoc(owner, { ownerUid: 'invitee' }));
});

test.skip('a handover requires the active recipient to accept and invalidates old invitations', async () => {
  const school = doc(adminDb(admin), 'schools', home);
  const recipient = doc(adminDb('successor'), 'schools', home);
  const first = await inviteAdministrator(
    school,
    admin,
    'successor@example.test',
  );
  await acceptInvitation(recipient, first.id, 'successor');
  const old = await inviteAdministrator(school, admin, 'late@example.test');
  const change = await inviteAdministrator(
    school,
    admin,
    'successor@example.test',
    'successor',
  );
  await assertFails(
    updateDoc(recipient, {
      ownerUid: 'successor',
      ownerSince: serverTimestamp(),
      handoverId: change.id,
    }),
  );
  await assertFails(updateDoc(school, { ownerUid: 'successor' }));
  expect((await getDoc(school)).data()?.ownerUid).toBe(admin);
  await assertSucceeds(acceptInvitation(recipient, change.id, 'successor'));
  expect((await getDoc(school)).data()?.ownerUid).toBe('successor');
  await assertFails(disableAdministrator(school, admin, 'successor'));
  await assertFails(updateDoc(school, { active: false, deleting: true }));
  await assertFails(
    acceptInvitation(doc(adminDb('late'), 'schools', home), old.id, 'late'),
  );
  await assertSucceeds(
    createSchool(recipient.firestore, 'successor', home, 'New campus'),
  );
  await assertSucceeds(disableAdministrator(recipient, 'successor', admin));
  await assertFails(getDoc(school));
});

test.skip('an administrator adds a school, becomes its administrator and sees it in the list', async () => {
  const db = dbFor(admin);
  const school = await createSchool(db, admin, home, '  Sample new school ');
  expect(school.id).toMatch(/^school-[a-z0-9]{12}$/);
  const saved = await assertSucceeds(getDoc(school));
  expect(saved.data()).toMatchObject({
    name: 'Sample new school',
    active: true,
    createdBy: admin,
    ownerUid: admin,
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

test.skip('nobody else can add a school or make themselves an administrator', async () => {
  const valid = (uid: string, from = home) => ({
    name: 'Sample school',
    timezone: 'America/Los_Angeles',
    active: true,
    parentEnrollmentOpen: true,
    createdBy: uid,
    ownerUid: uid,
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

test.skip(`an account opens at most ${maxSchoolsPerAccount} schools`, async () => {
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
    batch.set(doc(school, 'leaveRequests', 'request-1'), {
      studentId: 'kid-1',
      parentUid: `${id}-PARENT`,
      status: 'pending',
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
      ['leaveRequests'],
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
