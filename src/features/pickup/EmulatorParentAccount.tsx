import { collection, doc, onSnapshot } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { useMatch } from 'react-router';
import { useLocale } from '../../app/locale';
import {
  emulatorBrowser,
  localSchoolId,
} from '../../config/firebaseEmulatorBrowser';
import EmulatorAccountAccess from './EmulatorAccountAccess';
import {
  readParentChildren,
  saveParentAccount,
  submitParentApplication,
} from './parentAccountData';
import { ParentProfileForm, type ParentProfileDetails } from './ParentProfile';
import { PickupTimePicker } from './PickupTimePicker';

const db = emulatorBrowser.firestore;
const school = doc(db, 'schools', localSchoolId);

export default function EmulatorParentAccount() {
  return (
    <EmulatorAccountAccess role="parent">
      {(uid, email) => <ParentHome key={uid} uid={uid} email={email} />}
    </EmulatorAccountAccess>
  );
}

function ParentHome({ uid, email }: { uid: string; email: string }) {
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
            'The school can see your application and verified email. Linked children will appear here automatically.',
            '管理员已可查看您的申请和已验证邮箱。关联完成后，孩子会自动显示在此页。',
          )}
        </p>
      </section>
    );
  }
  return <ParentApplication uid={uid} email={email} />;
}

function ParentApplication({ uid, email }: { uid: string; email: string }) {
  const { t } = useLocale();
  const [status, setStatus] = useState<'sending' | 'failed'>();

  return (
    <section className="panel family-panel">
      <h2>{t('Request a child link', '申请关联孩子')}</h2>
      <p>
        {t(
          'The school administrator will receive your name and verified login email in the admin dashboard.',
          '您的姓名和已验证登录邮箱会出现在管理员的待关联列表。',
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
          />
        </label>
        <label className="family-field">
          {t('Verified email', '已验证邮箱')}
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
  const [profile, setProfile] = useState<ParentProfileDetails>();
  const [children, setChildren] =
    useState<Awaited<ReturnType<typeof readParentChildren>>>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let readVersion = 0;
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
    const stopChildren = onSnapshot(
      collection(school, 'members', uid, 'studentRefs'),
      { includeMetadataChanges: true },
      async (snapshot) => {
        const version = ++readVersion;
        if (snapshot.metadata.fromCache) {
          setChildren(undefined);
          return;
        }
        const ids = snapshot.docs.map(({ id }) => id);
        const currentIds = new Set(ids);
        setChildren((current) =>
          current?.filter(({ id }) => currentIds.has(id)),
        );
        try {
          const authorized = await readParentChildren(school, ids);
          if (version === readVersion) setChildren(authorized);
        } catch {
          if (version === readVersion) fail();
        }
      },
      fail,
    );
    return () => {
      readVersion += 1;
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
        <>
          <p className="pickup-status">
            {t(
              'Countdowns on this page are a local preview.',
              '此页的接领倒计时仅在当前页面试用。',
            )}
          </p>
          <div className="parent-pickup-cards">
            {children.map(({ id, name }) => (
              <ChildCountdown key={id} name={name} />
            ))}
          </div>
        </>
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

function ChildCountdown({ name }: { name: string }) {
  const [time, setTime] = useState<Date | null>(null);
  return (
    <section className="panel parent-panel" aria-label={name}>
      <h3>{name}</h3>
      <PickupTimePicker value={time} arrived={false} onSave={setTime} />
    </section>
  );
}
