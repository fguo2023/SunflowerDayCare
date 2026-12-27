import { useState } from 'react';
import { Link } from 'react-router';
import { useLocale } from '../../app/locale';
import {
  isLoopbackHost,
  mobileAccountOrigin,
  readPreviewOrigin,
} from '../../app/previewAccess';
import { printRoleAccessGuide, roleQrSource, roleUrl } from './RoleAccessGuide';

const qrEntries = [
  {
    path: '/teacher',
    title: ['Teacher QR code', '教师端二维码'],
    open: ['Open teacher view', '打开教师端'],
  },
  {
    path: '/parent',
    title: ['Parent QR code', '家长端二维码'],
    open: ['Open parent view', '打开家长端'],
  },
] as const;

export function RoleAccess({ initialOrigin }: { initialOrigin: string }) {
  const { t, locale, localize } = useLocale();
  const [address, setAddress] = useState(initialOrigin);
  const [printing, setPrinting] = useState(false);
  const [printFailed, setPrintFailed] = useState(false);
  const origin = readPreviewOrigin(address);
  const hint = !origin
    ? t(
        'Enter an HTTP or HTTPS site address without a page path.',
        '请输入以 HTTP 或 HTTPS 开头、不含页面路径的网站地址。',
      )
    : isLoopbackHost(origin.hostname)
      ? t(
          'This address opens on this computer. For phones or a TV, enter the preview address reachable from those devices.',
          '此地址仅供本机使用。手机或电视请使用这些设备能够访问的预览地址。',
        )
      : mobileAccountOrigin(origin) !== origin
        ? t(
            'Parent and teacher QR codes use port 5176. The display stays on 5175.',
            '家长和教师二维码使用 5176 登录，显示屏继续使用 5175。',
          )
        : t(
            'Open the links on connected devices and sign in with the corresponding accounts.',
            '请在联网的手机和电视上打开对应入口，用各自的账号登录。',
          );

  return (
    <section
      className="panel role-access"
      id="role-access"
      aria-labelledby="role-access-heading"
    >
      <h2 id="role-access-heading">{t('Role access', '各端入口')}</h2>
      <label className="family-field role-access-address">
        {t('Preview site address', '预览网站地址')}
        <input
          type="url"
          maxLength={512}
          value={address}
          aria-invalid={!origin}
          aria-describedby="role-access-hint"
          onChange={(event) => setAddress(event.currentTarget.value)}
        />
      </label>
      <p className="pickup-status" id="role-access-hint">
        {hint}
      </p>
      <div className="role-access-print-actions">
        <button
          className="primary-button"
          type="button"
          disabled={!origin || printing}
          onClick={() => {
            if (!origin || printing) return;
            setPrinting(true);
            setPrintFailed(false);
            void printRoleAccessGuide(origin, locale)
              .catch(() => setPrintFailed(true))
              .finally(() => setPrinting(false));
          }}
        >
          {printing
            ? t('Preparing guide…', '正在准备说明…')
            : t('Print PDF user guides', '打印 PDF 使用说明')}
        </button>
        <p className="pickup-status">
          {t(
            'Print separate parent and teacher guides with QR codes and bilingual English-Chinese instructions. Choose your printer or Save as PDF in the print dialog.',
            '打印家长、教师双语使用说明（各一页，含二维码，中英文并列）。在打印窗口选择打印机或保存为 PDF。',
          )}
        </p>
        {printFailed && (
          <p role="alert">
            {t(
              'Could not open the print guide. Allow pop-ups for this site and try again.',
              '无法打开打印说明，请允许本站弹出窗口后重试。',
            )}
          </p>
        )}
      </div>
      <div className="role-access-grid">
        {qrEntries.map(({ path, title, open }) => {
          const url = origin ? roleUrl(path, origin) : null;
          return (
            <section className="role-access-card" key={path}>
              <h3>{localize(title)}</h3>
              {url && (
                <>
                  <img
                    className="role-code"
                    alt={localize(title)}
                    width={176}
                    height={176}
                    src={roleQrSource(url)}
                  />
                  <a href={url} className="role-access-url">
                    {url}
                  </a>
                </>
              )}
              <Link className="secondary-button settings-link" to={path}>
                {localize(open)}
              </Link>
            </section>
          );
        })}
        <section className="role-access-card">
          <h3>{t('TV display', '电视显示屏')}</h3>
          <p className="pickup-status">
            {t(
              'Open this address in the TV browser.',
              '在电视浏览器打开此地址。',
            )}
          </p>
          {origin && (
            <a className="role-access-url" href={roleUrl('/display', origin)}>
              {roleUrl('/display', origin)}
            </a>
          )}
          <Link className="secondary-button settings-link" to="/display">
            {t('Open TV display', '打开电视显示屏')}
          </Link>
        </section>
      </div>
    </section>
  );
}
