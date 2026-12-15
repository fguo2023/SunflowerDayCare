import { doc, onSnapshot } from 'firebase/firestore';
import { useEffect, useRef, useState } from 'react';
import { useMatch } from 'react-router';
import { useLocale } from '../../app/locale';
import {
  emulatorBrowser,
  localSchoolId,
} from '../../config/firebaseEmulatorBrowser';
import EmulatorAccountAccess from './EmulatorAccountAccess';
import { useSchoolDay } from '../attendance/useSchoolDay';
import {
  maximumPickupMinutes,
  submitPickupEstimate,
  watchPickupEstimate,
} from './firebasePickupEstimates';
import {
  saveParentAccount,
  submitParentApplication,
  watchParentChildren,
  type FamilyChild,
} from './parentAccountData';
import { ParentProfileForm, type ParentProfileDetails } from './ParentProfile';
import { PickupTimePicker } from './PickupTimePicker';

const db = emulatorBrowser.firestore;
const school = doc(db, 'schools', localSchoolId);

export default function EmulatorParentAccount() {
  return (
    <EmulatorAccountAccess role="parent">
      {(uid, email, displayName) => (
        <ParentHome
          key={uid}
          uid={uid}
          email={email}
          displayName={displayName}
        />
      )}
    </EmulatorAccountAccess>
  );
}

function ParentHome({
  uid,
  email,
  displayName,
}: {
  uid: string;
  email: string;
  displayName: string | null;
}) {
  const { t } = useLocale();
  const [membership, setMembership] = useState<'parent' | 'other' | 'none'>();
  const [application, setApplication] = useState<
    'pending' | 'linked' | 'none'
  >();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const fail = () => setFailed(true);
    const stopMembership = onSnapshot(
      doc(school, 'members', uid),
      { includeMetadataChanges: true },
      (snapshot) => {
        const member = snapshot.data();
        setMembership(
          snapshot.metadata.fromCache
            ? undefined
            : member?.active === true && member.role === 'PARENT'
              ? 'parent'
              : member
                ? 'other'
                : 'none',
        );
      },
      fail,
    );
    const stopApplication = onSnapshot(
      doc(school, 'parentApplications', uid),
      { includeMetadataChanges: true },
      (snapshot) => {
        if (snapshot.metadata.hasPendingWrites) return;
        const status = snapshot.data()?.status;
        setApplication(
          snapshot.metadata.fromCache
            ? undefined
            : status === 'pending' || status === 'linked'
              ? status
              : 'none',
        );
      },
      fail,
    );
    return () => {
      stopMembership();
      stopApplication();
    };
  }, [uid, attempt]);

  if (failed) {
    return (
      <section className="panel family-panel">
        <p role="alert">
          {t(
            'Could not load access. Check the emulator connection.',
            '无法读取账号权限，请检查模拟器连接。',
          )}
        </p>
        <div className="board-links">
          <button
            className="secondary-button"
            type="button"
            onClick={() => {
              setFailed(false);
              setMembership(undefined);
              setApplication(undefined);
              setAttempt((current) => current + 1);
            }}
          >
            {t('Retry', '重试')}
          </button>
        </div>
      </section>
    );
  }
  if (!membership || !application) {
    return (
      <p role="status">{t('Checking school access…', '正在检查园所权限…')}</p>
    );
  }
  if (membership === 'parent')
    return <ParentChildren uid={uid} email={email} />;
  if (membership === 'other' || application === 'linked') {
    return (
      <p role="status">
        {t(
          'This account has no active parent access. Contact the school.',
          '此账号没有有效的家长权限，请联系园方。',
        )}
      </p>
    );
  }
  if (application === 'pending') {
    return (
      <section className="panel family-panel">
        <h2>
          {t('Waiting for the school to link children', '等待园方关联孩子')}
        </h2>
        <p role="status">
          {t(
            'The school has received your application. Show the administrator this application number when they confirm your account.',
            '园方已收到您的申请。请在管理员核验身份时出示此申请编号。',
          )}
        </p>
        <p className="application-number">
          {t('Application number', '申请编号')} <strong>{uid}</strong>
        </p>
      </section>
    );
  }
  const registrationName = displayName?.trim() ?? '';
  return (
    <ParentApplication
      uid={uid}
      email={email}
      registrationName={registrationName.length <= 100 ? registrationName : ''}
    />
  );
}

function ParentApplication({
  uid,
  email,
  registrationName,
}: {
  uid: string;
  email: string;
  registrationName: string;
}) {
  const { t } = useLocale();
  const [status, setStatus] = useState<'sending' | 'failed'>();

  useEffect(() => {
    if (!registrationName) return;
    let active = true;
    void submitParentApplication(school, uid, registrationName, email).catch(
      () => {
        if (active) setStatus('failed');
      },
    );
    return () => {
      active = false;
    };
  }, [uid, email, registrationName]);

  if (registrationName && status === undefined) {
    return (
      <p role="status">
        {t(
          'Sending your application to the school…',
          '正在向园方提交关联申请…',
        )}
      </p>
    );
  }

  return (
    <section className="panel family-panel">
      <h2>{t('Request a child link', '申请关联孩子')}</h2>
      <p>
        {t(
          'The school administrator will receive your name and login email in the admin dashboard.',
          '您的姓名和登录邮箱会出现在管理员的待审核列表。',
        )}
      </p>
      <form
        className="family-form"
        onSubmit={async (event) => {
          event.preventDefault();
          const name = String(
            new FormData(event.currentTarget).get('name') ?? '',
          ).trim();
          if (!name || status === 'sending') return;
          setStatus('sending');
          try {
            await submitParentApplication(school, uid, name, email);
          } catch {
            setStatus('failed');
          }
        }}
      >
        <label className="family-field">
          {t('Name (required)', '姓名（必填）')}
          <input
            name="name"
            autoComplete="name"
            maxLength={100}
            required
            pattern=".*\S.*"
            defaultValue={registrationName}
          />
        </label>
        <label className="family-field">
          {t('Login email', '登录邮箱')}
          <input type="email" value={email} readOnly />
        </label>
        <button
          className="primary-button"
          disabled={status === 'sending'}
          type="submit"
        >
          {status === 'sending'
            ? t('Submitting…', '正在提交…')
            : t('Submit to school', '提交给园方')}
        </button>
        {status === 'failed' && (
          <p role="alert">
            {t(
              'Could not submit the application. Please try again.',
              '无法提交申请，请重试。',
            )}
          </p>
        )}
      </form>
    </section>
  );
}

function ParentChildren({ uid, email }: { uid: string; email: string }) {
  const { t } = useLocale();
  const profileRoute = useMatch('/profile');
  const day = useSchoolDay();
  const [profile, setProfile] = useState<ParentProfileDetails>();
  const [children, setChildren] = useState<FamilyChild[]>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const fail = () => setFailed(true);
    const stopProfile = onSnapshot(
      doc(db, 'users', uid),
      { includeMetadataChanges: true },
      (snapshot) => {
        if (snapshot.metadata.hasPendingWrites) return;
        const data = snapshot.metadata.fromCache ? undefined : snapshot.data();
        setProfile(
          data
            ? { name: data.displayName ?? '', email: data.contactEmail ?? '' }
            : undefined,
        );
      },
      fail,
    );
    const stopChildren = watchParentChildren(school, uid, setChildren, fail);
    return () => {
      stopProfile();
      stopChildren();
    };
  }, [uid]);

  if (failed) {
    return (
      <p role="alert">
        {t(
          'Could not load authorized children. Refresh this page to try again.',
          '无法读取获授权的孩子，请刷新页面重试。',
        )}
      </p>
    );
  }
  if (!children) {
    return (
      <p role="status">
        {t('Loading linked children…', '正在读取已关联的孩子…')}
      </p>
    );
  }

  return (
    <>
      {profile && (
        <details
          className="panel family-panel"
          open={profileRoute ? true : undefined}
        >
          <summary>{t('Profile', '个人资料')}</summary>
          <p className="pickup-status">{email}</p>
          <ParentProfileForm
            profile={profile}
            serverBacked
            onSave={(details) => saveParentAccount(db, uid, details)}
          />
        </details>
      )}
      <h2>{t('My children', '我的孩子')}</h2>
      {children.length ? (
        <div className="parent-pickup-cards">
          {children.map(({ id, name }) => (
            <ChildCountdown
              key={`${day}:${id}`}
              id={id}
              name={name}
              day={day}
            />
          ))}
        </div>
      ) : (
        <p role="status">
          {t(
            'The school has not linked any children to this account. Contact the administrator.',
            '园方尚未关联孩子，请联系管理员。',
          )}
        </p>
      )}
    </>
  );
}

function ChildCountdown({ id, name, day }: FamilyChild & { day: string }) {
  const { t } = useLocale();
  const [time, setTime] = useState<Date | null>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<'saving' | 'saved' | 'failed'>();
  const saving = useRef(false);

  useEffect(
    () =>
      watchPickupEstimate(school, day, id, setTime, () => setLoadFailed(true)),
    [day, id, attempt],
  );

  async function save(minutes: number) {
    if (saving.current) return;
    saving.current = true;
    setStatus('saving');
    try {
      await submitPickupEstimate(school, day, id, minutes);
      setStatus('saved');
    } catch {
      setStatus('failed');
    } finally {
      saving.current = false;
    }
  }

  return (
    <section className="panel parent-panel" aria-label={name}>
      <h3>{name}</h3>
      {loadFailed ? (
        <div className="family-panel">
          <p role="alert">
            {t('Could not load the pickup countdown.', '无法读取接领倒计时。')}
          </p>
          <div className="board-links">
            <button
              className="secondary-button"
              type="button"
              onClick={() => {
                setLoadFailed(false);
                setTime(undefined);
                setAttempt((current) => current + 1);
              }}
            >
              {t('Retry', '重试')}
            </button>
          </div>
        </div>
      ) : time === undefined ? (
        <p role="status">
          {t('Connecting to the pickup countdown…', '正在连接接领倒计时…')}
        </p>
      ) : (
        <PickupTimePicker
          value={time}
          arrived={false}
          busy={status === 'saving'}
          maxMinutes={maximumPickupMinutes}
          onSave={(_, minutes) => void save(minutes)}
        />
      )}
      {status === 'saving' && (
        <p role="status">
          {t('Saving pickup countdown…', '正在保存接领倒计时…')}
        </p>
      )}
      {status === 'saved' && (
        <p role="status">{t('Pickup time saved.', '预计到园时间已保存。')}</p>
      )}
      {status === 'failed' && (
        <p role="alert">
          {t(
            'Could not save the pickup time. Check the connection and try again.',
            '无法保存预计到园时间，请检查连接后重试。',
          )}
        </p>
      )}
    </section>
  );
}
