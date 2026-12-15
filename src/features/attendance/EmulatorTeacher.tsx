import { browserSessionPersistence } from 'firebase/auth';
import { doc } from 'firebase/firestore';
import { useLocale } from '../../app/locale';
import {
  createEmulatorClient,
  localSchoolId,
} from '../../config/firebaseEmulator';
import EmulatorAccountAccess from '../pickup/EmulatorAccountAccess';
import { EmulatorAttendance } from './EmulatorAttendance';
import { useStudentRoster } from './useStudentRoster';

const teacherClient = createEmulatorClient(
  'sunflower-local-teacher',
  browserSessionPersistence,
);
const school = doc(teacherClient.firestore, 'schools', localSchoolId);

export default function EmulatorTeacher() {
  return (
    <EmulatorAccountAccess role="teacher" auth={teacherClient.auth}>
      {(uid) => <TeacherRoster key={uid} uid={uid} />}
    </EmulatorAccountAccess>
  );
}

function TeacherRoster({ uid }: { uid: string }) {
  const { t } = useLocale();
  const students = useStudentRoster(school);
  if (students === 'denied') {
    return (
      <p role="alert">
        {t(
          'Could not open the school roster. Sign in with the school’s teacher access code.',
          '无法打开学生名册，请使用本园的教师访问码登录。',
        )}
      </p>
    );
  }
  if (!students) {
    return (
      <p role="status">
        {t('Connecting to the school roster…', '正在连接本园学生名册…')}
      </p>
    );
  }
  return (
    <EmulatorAttendance
      school={school}
      role="teacher"
      students={students}
      actorUid={uid}
    />
  );
}
