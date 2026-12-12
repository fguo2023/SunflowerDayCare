import { StrictMode } from 'react';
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

if (!root) {
  throw new Error('The application root is missing.');
}

createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <LocaleProvider>
        <App
          allowManagementPreviews={isLoopbackHost(window.location.hostname)}
          previewOrigin={
            import.meta.env.VITE_PREVIEW_ACCESS_ORIGIN || window.location.origin
          }
        />
      </LocaleProvider>
    </BrowserRouter>
  </StrictMode>,
);
