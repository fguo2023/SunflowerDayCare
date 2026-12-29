import { Link } from 'react-router';
import { CurrentVersion } from './CurrentVersion';
import {
  ParentProfileForm,
  type ParentProfileDetails,
} from '../features/pickup/ParentProfile';
import { useLocale } from './locale';

const screens = [
  {
    path: '/login',
    name: ['Sign in', '登录'],
    detail: ['Invite-only account entry', '仅限受邀账号登录'],
    layout: 'login',
  },
  {
    path: '/parent',
    name: ['Parent pickup', '家长接领'],
    detail: [
      'Children, estimated times and arrival',
      '孩子资料、预计时间和到达登记',
    ],
    layout: 'parent',
  },
  {
    path: '/teacher',
    name: ['Teacher', '教师端'],
    detail: [
      'Clock in, clock out and view pickups',
      '签到、签退和查看接领队列',
    ],
    layout: 'teacher',
  },
  {
    path: '/display',
    name: ['TV display', '电视显示屏'],
    detail: [
      'Read-only attendance and pickup countdowns',
      '只读出勤和接领倒计时',
    ],
    layout: 'display',
  },
  {
    path: '/profile',
    name: ['Profile', '个人资料'],
    detail: ['Account, school and linked children', '账号、园所和关联孩子'],
    layout: 'profile',
  },
  {
    path: '/admin',
    name: ['Admin', '管理端'],
    detail: [
      'Teachers, parents, students and school settings',
      '教师、家长、学生及园所设置',
    ],
    layout: 'admin',
  },
] as const;

export function ScreenPreviews() {
  const { t, localize } = useLocale();
  return (
    <>
      <section
        className="pickup-hero preview-hero"
        aria-labelledby="preview-heading"
      >
        <h1 id="preview-heading">{t('Screen previews', '页面预览')}</h1>
        <p>
          {t(
            'Open any screen to try it with sample data.',
            '打开任意页面，使用示例资料体验。',
          )}
        </p>
        <p>
          <Link to="/test" target="_blank" rel="noreferrer">
            {t('Open the test workspace', '打开联调测试工作台')}
          </Link>
        </p>
      </section>

      <ul
        className="preview-grid"
        aria-label={t('All screen previews', '全部页面预览')}
      >
        {screens.map(({ path, name, detail, layout }) => (
          <li key={path}>
            <Link className="preview-card" to={path}>
              <div
                className={`preview-art preview-art-${layout}`}
                aria-hidden="true"
              >
                <div className="preview-window">
                  <div className="preview-toolbar">
                    <span />
                    <span />
                  </div>
                  <div className="preview-sketch">
                    <span />
                    <span />
                    <span />
                  </div>
                </div>
              </div>
              <div className="preview-card-body">
                <div>
                  <h2>{localize(name)}</h2>
                  <p>{localize(detail)}</p>
                </div>
                <span className="preview-arrow" aria-hidden="true">
                  ↗
                </span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

export function SignInPreview() {
  const { t } = useLocale();
  return (
    <section
      className="panel sign-in-preview"
      aria-labelledby="sign-in-heading"
    >
      <div className="sign-in-art" aria-hidden="true">
        <img
          src={`${import.meta.env.BASE_URL}icons/sunflower-192.png`}
          alt=""
          width={112}
          height={112}
        />
      </div>
      <div className="sign-in-content">
        <h1 id="sign-in-heading">{t('Sign in', '登录')}</h1>
        <p className="page-intro">
          {t(
            'Use the sample account to preview the family experience.',
            '使用示例账号体验家长端。',
          )}
        </p>
        <div
          className="sign-in-fields"
          aria-label={t('Sample sign-in fields', '示例登录信息')}
          role="group"
        >
          <label className="family-field">
            {t('Email address', '电子邮箱')}
            <input type="email" value="family@example.test" readOnly />
          </label>
          <label className="family-field">
            {t('Password', '密码')}
            <input type="password" placeholder="••••••••" readOnly />
          </label>
        </div>
        <Link className="primary-button template-button" to="/parent">
          {t('Continue as demo parent', '以演示家长身份继续')}
        </Link>
        <Link to="/preview">{t('Browse all previews', '浏览全部预览')}</Link>
      </div>
    </section>
  );
}

export function ProfilePreview({
  childrenList,
  schoolAddress,
  profile,
  onSaveProfile,
}: {
  childrenList: { id: string; name: string; classroom: string }[];
  schoolAddress: string;
  profile?: ParentProfileDetails;
  onSaveProfile: (profile: ParentProfileDetails) => void;
}) {
  const { t } = useLocale();
  return (
    <>
      <h1>{t('Profile', '个人资料')}</h1>
      <section
        className="panel preview-profile"
        aria-labelledby="account-heading"
      >
        <h2 id="account-heading">{t('Demo parent account', '演示家长账号')}</h2>
        {profile && (
          <ParentProfileForm profile={profile} onSave={onSaveProfile} />
        )}
        <dl className="profile-details">
          <div>
            <dt>{t('School', '园所')}</dt>
            <dd>{t('Sunflower Daycare', '向日葵幼儿园')}</dd>
          </div>
          <div>
            <dt>{t('School time zone', '园所时区')}</dt>
            <dd>{t('Pacific Time', '太平洋时间')}</dd>
          </div>
          {schoolAddress && (
            <div>
              <dt>{t('Pickup address', '接领地址')}</dt>
              <dd className="school-address">{schoolAddress}</dd>
            </div>
          )}
        </dl>
        <CurrentVersion />
      </section>

      <section
        className="panel preview-profile"
        aria-labelledby="profile-children-heading"
      >
        <h2 id="profile-children-heading">
          {t('Linked children', '关联孩子')}
        </h2>
        <ul className="profile-children">
          {childrenList.map(({ id, name, classroom }) => (
            <li key={id}>
              <strong>{name}</strong>
              {classroom && <span>{classroom}</span>}
            </li>
          ))}
        </ul>
        <div className="board-links">
          <Link className="secondary-button settings-link" to="/parent">
            {t('Manage demo children', '管理演示孩子资料')}
          </Link>
        </div>
      </section>
    </>
  );
}
