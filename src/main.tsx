import { lazy, StrictMode, Suspense } from 'react';
import { AccountPending } from './app/AccountPending';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import App from './app/App';
import { LocaleProvider, useLocale } from './app/locale';
import { ParentConnectionStatus } from './features/pickup/ParentConnectionStatus';
import {
  emulatorPreviewAccess,
  mobileAccountOrigin,
} from './app/previewAccess';
import '@fontsource-variable/nunito';
import './app/theme.css';
import './app/app.css';
import './app/page-templates.css';
import { installKeyboardFocus } from './app/keyboardFocus';

installKeyboardFocus();

function MobileParentAccess({ href }: { href: string }) {
  const { t, w } = useLocale();
  return (
    <section className="panel family-panel">
      <h1>{w('parentSignIn')}</h1>
      <p>
        {t(
          'Open the family page on the same Wi-Fi to sign in.',
          '请连接园所 Wi-Fi，再打开家长登录页。',
        )}
      </p>
      <a className="primary-button" href={href}>
        {t('Open parent sign-in', '打开家长登录页')}
      </a>
      <p className="pickup-status">
        {t(
          'If the page does not open, ask the school to start the LAN account site on port 5176.',
          '如果打不开，请联系园方确认已启动 5176 端口的局域网账号服务。',
        )}
      </p>
    </section>
  );
}

const root = document.getElementById('root');
const access = emulatorPreviewAccess(
  import.meta.env.DEV,
  import.meta.env.MODE,
  window.location.hostname,
);
const ParentAccount = access.accounts
  ? lazy(() => import('./features/pickup/EmulatorParentAccount'))
  : undefined;
const AdminAccounts = access.admin
  ? lazy(() => import('./features/admin/EmulatorParentApprovals'))
  : undefined;
const FirebaseDisplay = access.display
  ? lazy(() => import('./features/attendance/EmulatorDisplayRoster'))
  : undefined;
const FirebaseTeacher = access.accounts
  ? lazy(() => import('./features/attendance/EmulatorTeacher'))
  : undefined;

if (!root) {
  throw new Error('The application root is missing.');
}

createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <LocaleProvider>
        <App
          allowManagementPreviews={access.management}
          lanAccountTest={access.lanAccounts}
          adminAccount={
            AdminAccounts && (
              <Suspense fallback={<AccountPending withHero />}>
                <AdminAccounts />
              </Suspense>
            )
          }
          firebaseDisplay={
            FirebaseDisplay && (
              <Suspense fallback={<AccountPending withHero />}>
                <FirebaseDisplay />
              </Suspense>
            )
          }
          firebaseTeacher={
            FirebaseTeacher && (
              <Suspense fallback={<AccountPending withHero />}>
                <FirebaseTeacher allowAdminSignIn={access.management} />
              </Suspense>
            )
          }
          parentAccount={
            ParentAccount ? (
              <Suspense
                fallback={
                  <AccountPending withHero>
                    <ParentConnectionStatus>
                      Sunflower Connect…
                    </ParentConnectionStatus>
                  </AccountPending>
                }
              >
                <ParentAccount />
              </Suspense>
            ) : access.display && window.location.port === '5175' ? (
              <MobileParentAccess
                href={
                  new URL(
                    '/parent',
                    mobileAccountOrigin(new URL(window.location.origin)),
                  ).href
                }
              />
            ) : undefined
          }
          previewOrigin={
            import.meta.env.VITE_PREVIEW_ACCESS_ORIGIN || window.location.origin
          }
        />
      </LocaleProvider>
    </BrowserRouter>
  </StrictMode>,
);
