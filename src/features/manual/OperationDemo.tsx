import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useLocale } from '../../app/locale';
import type {
  DemoBubble,
  DemoButton,
  DemoNode,
  DemoText,
  OperationDemoData,
} from './operationDemos';
import './operationDemo.css';

type Phase = 'show' | 'move' | 'tap';

// How long each part of a step lasts, in milliseconds.
const showTime = 1300;
const moveTime = 850;
const tapTime = 650;
const readTime = 3200;

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Plays one operation as a short animation: each step shows a drawing of
 * the screen, the pointer moves to the button and taps it, then the next
 * screen follows. With reduced motion it waits for Next, and the button is
 * outlined instead.
 */
export function OperationDemo({ demo }: { demo: OperationDemoData }) {
  const { t } = useLocale();
  const tr = ([en, zh]: DemoText) => t(en, zh);
  const [step, setStep] = useState(0);
  const [phase, setPhase] = useState<Phase>('show');
  const [still] = useState(prefersReducedMotion);
  const [playing, setPlaying] = useState(!still);
  const stage = useRef<HTMLDivElement>(null);
  const [pointer, setPointer] = useState<{ x: number; y: number }>();
  const current = demo.steps[step];
  const last = step === demo.steps.length - 1;
  const finished = last && !playing;

  // Where the step's button is, inside the drawing. The pointer starts at
  // the lower right and stays where it last tapped between steps.
  useLayoutEffect(() => {
    if (!stage.current) return;
    const area = stage.current.getBoundingClientRect();
    setPointer(
      (value) => value ?? { x: area.width * 0.82, y: area.height * 0.9 },
    );
    if (!current.tap) return;
    const target = stage.current.querySelector<HTMLElement>(
      `[data-demo-target="${current.tap}"]`,
    );
    if (!target) return;
    const box = target.getBoundingClientRect();
    if (phase === 'move' || phase === 'tap')
      setPointer({
        x: box.left - area.left + box.width / 2,
        y: box.top - area.top + box.height / 2,
      });
  }, [current.tap, phase, step]);

  useEffect(() => {
    if (!playing) return;
    const advance = () => {
      if (last) {
        setPlaying(false);
        return;
      }
      setStep((value) => value + 1);
      setPhase('show');
    };
    const timer = window.setTimeout(
      () => {
        if (phase === 'show') {
          if (current.tap) setPhase('move');
          else advance();
        } else if (phase === 'move') setPhase('tap');
        else advance();
      },
      phase === 'show'
        ? current.tap
          ? showTime
          : readTime
        : phase === 'move'
          ? moveTime
          : tapTime,
    );
    return () => window.clearTimeout(timer);
  }, [current.tap, last, phase, playing]);

  function go(next: number) {
    setPlaying(false);
    setStep(Math.max(0, Math.min(demo.steps.length - 1, next)));
    setPhase('show');
  }

  function replay() {
    setStep(0);
    setPhase('show');
    setPointer(undefined);
    setPlaying(!still);
  }

  const active =
    current.tap && (still || !playing || phase !== 'show')
      ? current.tap
      : undefined;
  const dialog = current.screen.find(
    (node): node is Extract<DemoNode, { kind: 'dialog' }> =>
      node.kind === 'dialog',
  );

  return (
    <div className="operation-demo">
      <div
        className="operation-demo-stage"
        ref={stage}
        aria-hidden="true"
        data-dialog={dialog ? 'true' : undefined}
      >
        <div className="operation-demo-screen" key={step}>
          {current.screen.map((node, index) =>
            node.kind === 'dialog' ? null : (
              <DemoNodeView key={index} node={node} active={active} tr={tr} />
            ),
          )}
        </div>
        {dialog && (
          <div className="operation-demo-dialog">
            <strong>{tr(dialog.title)}</strong>
            {dialog.lines?.map((line) => (
              <p key={line[0]}>{tr(line)}</p>
            ))}
            <DemoButtons items={dialog.buttons} active={active} tr={tr} />
          </div>
        )}
        {!still && playing && pointer && (
          <span
            className="operation-demo-pointer"
            data-tapping={phase === 'tap' || undefined}
            style={{ transform: `translate(${pointer.x}px, ${pointer.y}px)` }}
          />
        )}
      </div>
      <p className="operation-demo-caption" aria-live="polite">
        <span className="operation-demo-count">
          {t(
            `Step ${step + 1} of ${demo.steps.length}`,
            `第 ${step + 1} / ${demo.steps.length} 步`,
          )}
        </span>
        {tr(current.caption)}
      </p>
      <div className="operation-demo-controls">
        <button
          type="button"
          className="secondary-button"
          disabled={step === 0}
          onClick={() => go(step - 1)}
        >
          {t('Back', '上一步')}
        </button>
        {finished ? (
          <button type="button" className="secondary-button" onClick={replay}>
            {t('Play again', '重新播放')}
          </button>
        ) : (
          !still && (
            <button
              type="button"
              className="secondary-button"
              aria-pressed={playing}
              onClick={() => {
                setPhase('show');
                setPlaying(!playing);
              }}
            >
              {playing ? t('Pause', '暂停') : t('Play', '播放')}
            </button>
          )
        )}
        <button
          type="button"
          className="secondary-button"
          disabled={last}
          onClick={() => go(step + 1)}
        >
          {t('Next', '下一步')}
        </button>
      </div>
    </div>
  );
}

function DemoButtons({
  items,
  active,
  tr,
}: {
  items: readonly DemoButton[];
  active?: string;
  tr: (text: DemoText) => string;
}) {
  return (
    <div className="operation-demo-buttons">
      {items.map((item, index) => (
        <DemoButtonView key={index} item={item} active={active} tr={tr} />
      ))}
    </div>
  );
}

function DemoButtonView({
  item,
  active,
  tr,
}: {
  item: DemoButton;
  active?: string;
  tr: (text: DemoText) => string;
}) {
  return (
    <span
      className="operation-demo-button"
      data-tone={item.tone ?? 'primary'}
      data-demo-target={item.id}
      data-active={(item.id !== undefined && item.id === active) || undefined}
    >
      {tr(item.text)}
      {item.detail && (
        <small className="operation-demo-detail">{tr(item.detail)}</small>
      )}
    </span>
  );
}

function target(id: string | undefined, active: string | undefined) {
  return {
    'data-demo-target': id,
    'data-active': (id !== undefined && id === active) || undefined,
  };
}

function BubbleView({
  bubble,
  tr,
}: {
  bubble: DemoBubble;
  tr: (text: DemoText) => string;
}) {
  return (
    <p className="operation-demo-bubble" data-tone={bubble.tone}>
      <span className="operation-demo-bubble-label">
        {tr(bubble.label)}
        {bubble.adminOnly && (
          <span className="operation-demo-admin-only">
            {tr(['Administrators only', '仅管理员可见'])}
          </span>
        )}
      </span>
      {tr(bubble.text)}
    </p>
  );
}

const bellPaths = (
  <>
    <path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9Z" />
    <path d="M10.3 20a2 2 0 0 0 3.4 0" />
  </>
);

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

function DemoNodeView({
  node,
  active,
  tr,
}: {
  node: DemoNode;
  active?: string;
  tr: (text: DemoText) => string;
}) {
  switch (node.kind) {
    case 'bar':
      return <div className="operation-demo-bar">{tr(node.text)}</div>;
    case 'select':
      return (
        <div
          className="operation-demo-select"
          data-demo-target={node.id}
          data-active={
            (node.id !== undefined && node.id === active) || undefined
          }
        >
          <small>{tr(node.label)}</small>
          <span>{tr(node.value)}</span>
        </div>
      );
    case 'tabs':
      return (
        <div className="operation-demo-tabs">
          {node.items.map((item, index) => (
            <span
              key={index}
              className="operation-demo-tab"
              data-selected={index === node.active || undefined}
              data-demo-target={item.id}
              data-active={
                (item.id !== undefined && item.id === active) || undefined
              }
            >
              {tr(item.text)}
              {item.detail && (
                <small className="operation-demo-detail">
                  {tr(item.detail)}
                </small>
              )}
            </span>
          ))}
        </div>
      );
    case 'heading':
      return (
        <strong className="operation-demo-heading">{tr(node.text)}</strong>
      );
    case 'text':
      return <p className="operation-demo-text">{tr(node.text)}</p>;
    case 'seen':
      return (
        <p className="message-seen">
          {tr(['Read by the school, no reply yet', '园方已读，暂未回复'])}
        </p>
      );
    case 'note':
      return (
        <p className="operation-demo-note" data-tone={node.tone ?? 'ok'}>
          {tr(node.text)}
        </p>
      );
    case 'row':
      return (
        <div className="operation-demo-row" data-status={node.status}>
          <div>
            <span className="operation-demo-row-title">
              {tr(node.title)}
              {node.badge && (
                <span className="operation-demo-badge">{tr(node.badge)}</span>
              )}
            </span>
            {node.lines?.map((line) => (
              <small key={line[0]}>{tr(line)}</small>
            ))}
          </div>
          {node.button && (
            <DemoButtonView item={node.button} active={active} tr={tr} />
          )}
        </div>
      );
    case 'field':
      return (
        <div
          className="operation-demo-field"
          data-demo-target={node.id}
          data-active={
            (node.id !== undefined && node.id === active) || undefined
          }
        >
          <small>{tr(node.label)}</small>
          <span data-empty={!node.value || undefined}>
            {node.value
              ? tr(node.value)
              : (node.placeholder && tr(node.placeholder)) || ' '}
          </span>
        </div>
      );
    case 'checks':
      return (
        <div className="operation-demo-checks">
          {node.items.map((item, index) => (
            <span
              key={index}
              className="operation-demo-check"
              data-checked={item.checked || undefined}
              data-demo-target={item.id}
              data-active={
                (item.id !== undefined && item.id === active) || undefined
              }
            >
              {tr(item.text)}
            </span>
          ))}
        </div>
      );
    case 'buttons':
      return <DemoButtons items={node.items} active={active} tr={tr} />;
    case 'header':
      return (
        <div className="operation-demo-header">
          <span>24h</span>
          <span>English</span>
          <span>{tr(['Text: Standard', '字号：标准'])}</span>
          <span
            className="operation-demo-icon"
            data-on={node.bell === 'on' || undefined}
            {...target(node.id, active)}
          >
            <Icon>
              {bellPaths}
              {node.bell === 'off' && <path d="M3 3l18 18" />}
            </Icon>
          </span>
          <span className="operation-demo-icon">
            <Icon>
              <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z" />
            </Icon>
          </span>
        </div>
      );
    case 'notify-panel':
      return (
        <div className="operation-demo-notify">
          <span
            className="operation-demo-switch"
            data-checked={node.on || undefined}
            {...target(node.id, active)}
          />
          <span>
            <strong>{tr(['Notifications', '留言通知'])}</strong>
            <small>
              {tr(
                node.audience === 'staff'
                  ? [
                      'When a parent sends a new attendance or pickup message, this device shows a notification.',
                      '开启后，家长发来新的出勤留言或接领留言时，本机会弹出通知。',
                    ]
                  : [
                      'When your child is marked ready for pickup, the school replies to your message or decides a leave request, this device shows a notification.',
                      '开启后，孩子被标记为已就绪、园方回复您的留言或处理您的请假申请时，本机会弹出通知。',
                    ],
              )}
            </small>
            <small>
              {tr([
                'Notifications show no names or text, and work only while the app is open or in the background.',
                '通知不显示姓名和内容；只在应用打开或在后台时有效，完全关闭后不会通知。',
              ])}
            </small>
          </span>
        </div>
      );
    case 'notice':
      return (
        <div className="operation-demo-notice" {...target(node.id, active)}>
          <span
            className="operation-demo-notice-icon"
            style={{
              backgroundImage: `url(${import.meta.env.BASE_URL}icons/sunflower-64.png)`,
            }}
          />
          <span>
            <strong>
              Sunflower Connect <small>{tr(['now', '现在'])}</small>
            </strong>
            {tr(node.text)}
          </span>
        </div>
      );
    case 'inbox-head':
      return (
        <div className="operation-demo-inbox-head">
          <strong>
            {tr(node.text)}
            <span className="operation-demo-count-badge">{node.count}</span>
          </strong>
          {node.button && (
            <DemoButtonView item={node.button} active={active} tr={tr} />
          )}
        </div>
      );
    case 'bubble':
      return <BubbleView bubble={node} tr={tr} />;
    case 'card':
      return (
        <div className="operation-demo-card">
          <span className="operation-demo-card-meta">
            <strong>{tr(node.name)}</strong>
            {node.meta && <> · {tr(node.meta)}</>}
          </span>
          {node.bubbles.map((bubble, index) => (
            <BubbleView key={index} bubble={bubble} tr={tr} />
          ))}
          {node.reply && (
            <div className="operation-demo-reply-form">
              <span className="operation-demo-input">
                {node.reply.value
                  ? tr(node.reply.value)
                  : tr(['Up to 20 characters', '最多 20 字'])}
              </span>
            </div>
          )}
          {/* As on the real card: Send and Cancel join Read and Delete in
              one row of equal buttons (owner, 2026-12-28). */}
          {(node.buttons || node.reply) && (
            <div className="operation-demo-buttons operation-demo-card-actions">
              {[
                ...(node.reply
                  ? [
                      {
                        id: node.reply.id,
                        text: ['Send', '发送'] as const,
                        tone: 'secondary' as const,
                      },
                      {
                        text: ['Cancel', '取消'] as const,
                        tone: 'secondary' as const,
                      },
                    ]
                  : []),
                ...(node.buttons ?? []),
              ].map((item, index) => (
                <DemoButtonView
                  key={index}
                  item={item}
                  active={active}
                  tr={tr}
                />
              ))}
            </div>
          )}
        </div>
      );
    case 'dialog':
      return null;
  }
}
