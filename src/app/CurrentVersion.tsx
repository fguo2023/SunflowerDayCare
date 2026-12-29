import { version } from '../../package.json';
import { useLocale } from './locale';

export function CurrentVersion() {
  const { t } = useLocale();
  return (
    <p className="pickup-status">
      {t('Current version', '当前版本')} {version}
    </p>
  );
}
