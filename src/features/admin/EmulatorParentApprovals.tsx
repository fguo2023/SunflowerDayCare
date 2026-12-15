import { collection, doc, onSnapshot } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { useLocale } from '../../app/locale';
import {
  emulatorBrowser,
  localSchoolId,
} from '../../config/firebaseEmulatorBrowser';
import EmulatorAccountAccess from '../pickup/EmulatorAccountAccess';
import { linkParentStudent } from '../pickup/parentAccountData';

const db = emulatorBrowser.firestore;
const school = doc(db, 'schools', localSchoolId);
type Student = { id: string; name: string };
type Application = {
  uid: string;
  displayName: string;
  email: string;
  status: 'pending' | 'linked';
};

export default function EmulatorParentApprovals() {
  return (
    <EmulatorAccountAccess role="admin">
      {(uid) => <Approvals key={uid} />}
    </EmulatorAccountAccess>
  );
}

function Approvals() {
  const { t } = useLocale();
  const [applications, setApplications] = useState<Application[]>();
  const [students, setStudents] = useState<Student[]>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const fail = () => setFailed(true);
    const stopApplications = onSnapshot(
      collection(school, 'parentApplications'),
      { includeMetadataChanges: true },
      (snapshot) =>
        setApplications(
          snapshot.metadata.fromCache
            ? undefined
            : snapshot.docs.map((record) => {
                const { displayName, email, status } = record.data();
                return { uid: record.id, displayName, email, status };
              }),
        ),
      fail,
    );
    const stopStudents = onSnapshot(
      collection(school, 'students'),
      { includeMetadataChanges: true },
      (snapshot) =>
        setStudents(
          snapshot.metadata.fromCache
            ? undefined
            : snapshot.docs.flatMap((record) => {
                const { active, displayName } = record.data();
                return active === true && typeof displayName === 'string'
                  ? [{ id: record.id, name: displayName }]
                  : [];
              }),
        ),
      fail,
    );
    return () => {
      stopApplications();
      stopStudents();
    };
  }, []);

  if (failed) {
    return (
      <p role="alert">
        {t(
          'Could not open the dashboard. Sign in with an active administrator account for this school.',
          '无法打开管理界面，请使用本园有效的管理员账号登录。',
        )}
      </p>
    );
  }
  if (!applications || !students) {
    return (
      <p role="status">
        {t('Loading parent applications…', '正在读取家长申请…')}
      </p>
    );
  }

  const sorted = (status: Application['status']) =>
    applications
      .filter((application) => application.status === status)
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  const pending = sorted('pending');
  const linked = sorted('linked');

  return (
    <>
      <h2>{t('Parents waiting for a child link', '待关联学生的家长')}</h2>
      <p className="pickup-status">
        {t(
          'Verify the caregiver with the school before linking a student.',
          '关联学生前，请先由园方核验接领人身份。',
        )}
      </p>
      {pending.length === 0 && (
        <p>{t('No pending applications.', '暂无待关联申请。')}</p>
      )}
      {pending.map((application) => (
        <ApplicationCard
          key={application.uid}
          application={application}
          students={students}
        />
      ))}
      <h2>{t('Linked parents', '已关联的家长')}</h2>
      {linked.length === 0 && (
        <p>{t('No linked applications yet.', '暂无已关联的申请。')}</p>
      )}
      {linked.map((application) => (
        <ApplicationCard
          key={application.uid}
          application={application}
          students={students}
        />
      ))}
    </>
  );
}

function ApplicationCard({
  application,
  students,
}: {
  application: Application;
  students: Student[];
}) {
  const { t } = useLocale();
  const [linkedIds, setLinkedIds] = useState<string[]>();
  const [status, setStatus] = useState<'saving' | 'failed' | 'saved'>();
  const [loadFailed, setLoadFailed] = useState(false);
  const { uid, displayName, email } = application;

  useEffect(
    () =>
      onSnapshot(
        collection(school, 'members', uid, 'studentRefs'),
        { includeMetadataChanges: true },
        (snapshot) => {
          if (snapshot.metadata.hasPendingWrites) return;
          setLinkedIds(
            snapshot.metadata.fromCache
              ? undefined
              : snapshot.docs.map(({ id }) => id),
          );
        },
        () => setLoadFailed(true),
      ),
    [uid],
  );

  const linked = students.filter(({ id }) => linkedIds?.includes(id));
  const options = students.filter(({ id }) => !linkedIds?.includes(id));

  return (
    <article className="panel family-panel" aria-label={displayName}>
      <h3>{displayName}</h3>
      <p>{email}</p>
      {linked.length > 0 && (
        <ul className="profile-children">
          {linked.map(({ id, name }) => (
            <li key={id}>{name}</li>
          ))}
        </ul>
      )}
      {loadFailed && (
        <p role="alert">
          {t('Could not verify existing links.', '无法读取现有的学生关联。')}
        </p>
      )}
      {!loadFailed && linkedIds && options.length === 0 && (
        <p className="pickup-status">
          {t(
            'No additional active students to link.',
            '暂无其他可关联的在园学生。',
          )}
        </p>
      )}
      {!loadFailed && linkedIds && options.length > 0 && (
        <form
          className="family-form"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const studentId = String(new FormData(form).get('student') ?? '');
            if (!studentId || status === 'saving') return;
            setStatus('saving');
            try {
              await linkParentStudent(school, uid, studentId);
              form.reset();
              setStatus('saved');
            } catch {
              setStatus('failed');
            }
          }}
        >
          <label className="family-field">
            {t('Student', '学生')}
            <select
              name="student"
              defaultValue=""
              required
              disabled={status === 'saving'}
            >
              <option value="">{t('Choose a student', '选择学生')}</option>
              {options.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <button
            className="primary-button"
            type="submit"
            disabled={status === 'saving'}
          >
            {status === 'saving'
              ? t('Linking…', '正在关联…')
              : t('Link student', '关联学生')}
          </button>
        </form>
      )}
      {status === 'saved' && (
        <p role="status">{t('Student linked.', '学生已关联。')}</p>
      )}
      {status === 'failed' && (
        <p role="alert">
          {t(
            'Could not link the student. Please try again.',
            '无法关联学生，请重试。',
          )}
        </p>
      )}
    </article>
  );
}
