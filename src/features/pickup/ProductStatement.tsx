import { CurrentVersion } from '../../app/CurrentVersion';
import { useLocale } from '../../app/locale';

export function ProductStatement() {
  const { t } = useLocale();
  return (
    <details className="panel product-statement">
      <summary>
        {t('About Sunflower Connect', '关于 Sunflower Connect')}
      </summary>
      <p>
        {t(
          'Sunflower Connect aims to make pickup more relaxed. Sharing the estimated arrival time and arrival status helps schools plan pickup flexibly, so teachers and children do not need to wait at the door and can spend more time together.',
          'Sunflower Connect 希望让接领更从容。通过共享家长的预计到达时间和到园状态，帮助园所灵活安排接领，让老师和孩子不必提前在门口等待，而能把更多时间留给陪伴与活动。',
        )}
      </p>
      <p>
        {t(
          'Arrival notifications are only a guide for planning pickup. Staff must verify the pickup person’s identity in person before handing over the child.',
          '到园通知仅供安排接领参考；交接前，工作人员仍须当面核验接领人身份。',
        )}
      </p>
      <p>
        {t('Feedback and technical support:', '反馈和技术支持：')}{' '}
        <a href="mailto:fguo81@gmail.com">fguo81@gmail.com</a>
      </p>
      <p>
        {t(
          'Please do not include children’s information, passwords, or other sensitive details in email.',
          '请勿在邮件中填写儿童信息、密码或其他敏感资料。',
        )}
      </p>
      <CurrentVersion />
    </details>
  );
}
