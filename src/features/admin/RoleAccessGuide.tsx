import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { renderSVG } from 'uqr';
import type { Locale, LocalizedText } from '../../app/locale';
import { isLoopbackHost, mobileAccountOrigin } from '../../app/previewAccess';
import printStyles from './roleAccessGuide.css?inline';

const guides = [
  {
    path: '/parent',
    title: ['Parent pickup guide', '家长接领使用说明'],
    steps: [
      [
        'Scan the QR code with your phone camera and open the link in Safari or Chrome.',
        '用手机相机扫描二维码，在 Safari 或 Chrome 中打开链接。',
      ],
      [
        'Register a parent account: your name, login email, password and children’s names are required (the login email is how you sign in and reset your password); contact email and phone number are optional. Wait for the school to verify your identity and link your children.',
        '注册家长账号：姓名、登录邮箱、密码和孩子姓名为必填（登录邮箱用于登录和找回密码）；联系邮箱和联系电话为选填。等待园方核验身份并关联孩子。',
      ],
      [
        'Change your password under Profile with your current password. If you forget it, choose Forgot password? on the sign-in page and a reset link is sent to your login email.',
        '可在「个人资料」中用当前密码更改密码。忘记密码时，在登录页点「忘记密码？」，输入登录邮箱，系统会发送重置密码链接。',
      ],
      [
        'Sign in and select the number of minutes until you arrive. Confirm the time to start the countdown. You can update your estimate as needed.',
        '登录后为孩子选择预计几分钟到园，确认后开始倒计时。途中可重新选择并确认时间。',
      ],
      [
        'Choose Drop-off or Pickup, then tap “I’m here” on your child’s card. If your child is at school but still awaiting check-in, use Pickup and tell staff. Wait for staff to verify your identity in person and complete the handoff.',
        '先选「送园」或「接园」，再在孩子的卡片上点「我到了」。孩子已在园却显示未签到时，仍可选「接园」，请提醒老师核实并补签到。请等待工作人员当面核验身份并完成交接。',
      ],
      [
        'Use your own account. If you cannot sign in or a child is missing from your account, contact the school.',
        '请使用自己的账号。如果无法登录或找不到已关联的孩子，请联系园方。',
      ],
    ],
    reminder: [
      'An arrival notification does not authorize a child’s release. Follow the school’s in-person pickup procedure.',
      '到园通知不能作为接走孩子的依据。请遵守园方的当面身份核验及交接流程。',
    ],
  },
  {
    path: '/teacher',
    title: ['Teacher pickup and attendance guide', '教师接领与出勤使用说明'],
    steps: [
      [
        'Scan the QR code with your phone or tablet camera and open the link in Safari or Chrome.',
        '用手机或平板相机扫描二维码，在 Safari 或 Chrome 中打开链接。',
      ],
      [
        'Sign in with the username and password assigned by the school. If you need an account, apply for teacher access and ask the administrator to approve it. Use Edit profile on your account card to change your name or password. If you forget your username or password, select Forgot username or password? and send a request. Show the number to the administrator in person. Sign in with the new username and password, then change the password under Edit profile. Teachers cannot change parents’ contact details or accounts; pass such requests to the administrator.',
        '使用园方分配的教师登录名和密码登录。如需账号，可申请教师账号并联系管理员审批。可在账号卡片的「更改资料」中修改姓名和密码。点「忘记登录名或密码？」填写教师姓名，可留言给管理员。发送后当面出示请求编号，领取新登录名和一次性密码，登录后在「更改资料」中设置自己的密码。教师不能修改家长的联系方式或账号，相关请求请转交管理员。',
      ],
      [
        'In Attendance, select All then Clock in remaining students. Verify every child listed is present before confirming. Open Leave and tap a name for today’s leave details. Ask an administrator to make changes.',
        '打开「出勤」→「全部」，点「签到剩余学员」，逐一核对名单，确认都已到园后再签到。在「请假」页点学员姓名，查看今日请假详情。如需更改，请联系管理员。',
      ],
      [
        'Check drop-off arrivals under Drop-off and caregivers under Pickup. For a missing check-in at pickup, verify attendance, choose Make up check-in and enter the actual time or leave it blank for now.',
        '在「送园」查看到达通知，见到孩子后再签到。在「接园」查看接领人到达通知。若孩子漏签，先核实孩子确实在园，点「补签到」，可填实际签到时间，留空用当前时间。',
      ],
      [
        'Verify the authorized pickup person in person. After the handoff, confirm the pickup and clock the child out. Report any account or attendance problems to the administrator.',
        '当面核验接领人的身份与授权，实际交接后确认接领并为孩子签退。如遇账号或出勤问题，请联系管理员。',
      ],
    ],
    reminder: [
      'Always verify the pickup person in person before releasing a child. A countdown or arrival notification is not sufficient authorization.',
      '交接孩子前必须当面核验接领人的身份。倒计时或到园通知不能作为放行依据。',
    ],
  },
] as const;

export function roleQrSource(url: string) {
  return `data:image/svg+xml,${encodeURIComponent(renderSVG(url, { border: 4, ecc: 'M' }))}`;
}

export function RoleAccessGuide({
  origin,
  locale,
  onPrint,
}: {
  origin: URL;
  locale: Locale;
  onPrint: () => void;
}) {
  const bilingual = (value: LocalizedText) => (
    <span className="guide-bilingual">
      <span lang="en">{value[0]}</span>
      <span lang="zh-CN">{value[1]}</span>
    </span>
  );
  const loopback = isLoopbackHost(origin.hostname);
  return (
    <main className="role-guide" lang={locale}>
      <div className="guide-print-toolbar">
        <button type="button" onClick={onPrint}>
          {bilingual(['Print / Save as PDF', '打印 / 保存为 PDF'])}
        </button>
      </div>
      {guides.map(({ path, title, steps, reminder }) => {
        const url = roleUrl(path, origin);
        return (
          <article className="guide-sheet" key={path}>
            <header className="guide-header">
              <p className="guide-brand">Sunflower Connect</p>
              <h1>{bilingual(title)}</h1>
            </header>
            <div className="guide-access">
              <img
                src={roleQrSource(url)}
                width={160}
                height={160}
                alt="Scan to open / 扫码打开对应页面"
              />
              <div>
                <h2>{bilingual(['Scan to get started', '扫码进入'])}</h2>
                <p>
                  {bilingual([
                    'Or open this address in your browser:',
                    '或在浏览器中打开此地址：',
                  ])}
                </p>
                <a href={url}>{url}</a>
                {loopback && (
                  <p className="guide-address-warning">
                    {bilingual([
                      'This is a local computer address. Ask the school for an address your device can reach.',
                      '此地址仅供本机使用，请向园方索取您的设备能够访问的地址。',
                    ])}
                  </p>
                )}
              </div>
            </div>
            <h2>{bilingual(['How to use', '使用步骤'])}</h2>
            <ol className="guide-steps">
              {steps.map((step) => (
                <li key={step[0]}>{bilingual(step)}</li>
              ))}
            </ol>
            <aside className="guide-reminder">
              <h2>{bilingual(['Pickup safety', '接领安全'])}</h2>
              <p>{bilingual(reminder)}</p>
              {path === '/teacher' && (
                <p className="guide-voice-note">
                  <strong>
                    {bilingual([
                      'Display voice announcements',
                      '显示屏语音播报',
                    ])}
                  </strong>
                  {bilingual([
                    'Enable voice on a staff-only display. People nearby may hear the abbreviated names. Only voices the device reports as local in the selected language are used. Check the device voice settings and volume if needed. The display remembers whether sound and voice were on; after a reload, tap the screen once to bring them back.',
                    '请在仅供工作人员使用的显示屏上开启语音。附近人员可能听到姓名简写。系统仅选择设备标记为本机、与界面语言相符的语音；必要时请检查设备语音设置和音量。显示屏会记住提示音和语音是否开启；刷新后点击屏幕一次即可恢复。',
                  ])}
                </p>
              )}
            </aside>
            <p className="guide-demo-note">
              {bilingual([
                'Use fictional data in preview mode. Enter real information only after the school confirms the service is ready for use.',
                '演示模式请使用虚构数据。园方正式通知启用后，再填写真实资料。',
              ])}
            </p>
          </article>
        );
      })}
    </main>
  );
}

/** A role page address. There is one school, so it names none. */
export function roleUrl(path: string, origin: URL) {
  const accounts = path === '/parent' || path === '/teacher';
  return new URL(path, accounts ? mobileAccountOrigin(origin) : origin).href;
}

export async function printRoleAccessGuide(origin: URL, locale: Locale) {
  const preview = window.open('', '_blank');
  if (!preview) throw new Error('The print preview window was blocked.');

  try {
    preview.opener = null;
    const doc = preview.document;
    doc.title =
      locale === 'en'
        ? 'Sunflower Connect - User guides'
        : 'Sunflower Connect - 使用说明';
    doc.documentElement.lang = locale;
    const styles = doc.createElement('style');
    styles.textContent = printStyles;
    doc.head.append(styles);
    const mount = doc.createElement('div');
    doc.body.append(mount);
    const root = createRoot(mount);
    flushSync(() =>
      root.render(
        <RoleAccessGuide
          origin={origin}
          locale={locale}
          onPrint={() => preview.print()}
        />,
      ),
    );
    await Promise.all(Array.from(doc.images, (img) => img.decode()));
    await doc.fonts.ready;
    if (!preview.closed) {
      preview.focus();
      preview.print();
    }
  } catch (error) {
    preview.close();
    throw error;
  }
}
