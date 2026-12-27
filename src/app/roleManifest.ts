import { useEffect } from 'react';
import { useLocation } from 'react-router';

const roles = ['parent', 'teacher', 'admin', 'display'] as const;

/**
 * Each role installs as its own app. Android Chrome tells installed apps apart
 * by the manifest `id` and keeps one app per scope, so a shared manifest (or
 * none, which Chrome treats as the whole site) allowed only one of them.
 */
export function roleManifestPath(pathname: string) {
  const first = (pathname.split('/')[1] ?? '').toLowerCase();
  // The parent sign-in and profile pages belong to the parent app.
  if (first === '' || first === 'login' || first === 'profile')
    return '/manifests/parent.webmanifest';
  return (roles as readonly string[]).includes(first)
    ? `/manifests/${first}.webmanifest`
    : undefined;
}

export function useRoleManifest() {
  const { pathname } = useLocation();
  const href = roleManifestPath(pathname);
  useEffect(() => {
    let link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (!href) {
      link?.remove();
      return;
    }
    if (!link) {
      link = document.createElement('link');
      link.rel = 'manifest';
      document.head.append(link);
    }
    if (link.getAttribute('href') !== href) link.setAttribute('href', href);
  }, [href]);
}
