import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import App from './app/App';
import { LocaleProvider } from './app/locale';
import { isLoopbackHost } from './app/previewAccess';
import '@fontsource-variable/nunito';
import './app/theme.css';
import './app/app.css';
import './app/page-templates.css';

const root = document.getElementById('root');
const loopback = isLoopbackHost(window.location.hostname);
const firebaseAccounts =
  import.meta.env.DEV &&
  import.meta.env.MODE === 'firebase-emulator' &&
  loopback;
const ParentAccount = firebaseAccounts
  ? lazy(() => import('./features/pickup/EmulatorParentAccount'))
  : undefined;
const AdminAccounts = firebaseAccounts
  ? lazy(() => import('./features/admin/EmulatorParentApprovals'))
  : undefined;
const FirebaseDisplay = firebaseAccounts
  ? lazy(() => import('./features/attendance/EmulatorDisplayRoster'))
  : undefined;
const FirebaseTeacher = firebaseAccounts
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
          allowManagementPreviews={loopback}
          adminAccount={
            AdminAccounts && (
              <Suspense>
                <AdminAccounts />
              </Suspense>
            )
          }
          firebaseDisplay={
            FirebaseDisplay && (
              <Suspense>
                <FirebaseDisplay />
              </Suspense>
            )
          }
          firebaseTeacher={
            FirebaseTeacher && (
              <Suspense>
                <FirebaseTeacher />
              </Suspense>
            )
          }
          parentAccount={
            ParentAccount && (
              <Suspense>
                <ParentAccount />
              </Suspense>
            )
          }
          previewOrigin={
            import.meta.env.VITE_PREVIEW_ACCESS_ORIGIN || window.location.origin
          }
        />
      </LocaleProvider>
    </BrowserRouter>
  </StrictMode>,
);
