import { useState } from 'react';
import { Link } from 'react-router';
import { renderSVG } from 'uqr';
import { useLocale } from '../../app/locale';
import { isLoopbackHost, readPreviewOrigin } from '../../app/previewAccess';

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
  const { t, localize } = useLocale();
  const [address, setAddress] = useState(initialOrigin);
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
      : t(
          'Use this preview address on the same network as the phones and TV.',
          '请让手机和电视连接到能够访问此预览地址的网络。',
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
      <div className="role-access-grid">
        {qrEntries.map(({ path, title, open }) => {
          const url = origin ? new URL(path, origin).href : null;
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
                    src={`data:image/svg+xml,${encodeURIComponent(renderSVG(url, { border: 4, ecc: 'M' }))}`}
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
            <a
              className="role-access-url"
              href={new URL('/display', origin).href}
            >
              {new URL('/display', origin).href}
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
