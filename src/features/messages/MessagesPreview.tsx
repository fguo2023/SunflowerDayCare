import { useEffect, useRef, useState } from 'react';
import { useLocale, type LocalizedText } from '../../app/locale';
import { SchoolTime } from '../pickup/SchoolTime';

const characterLimit = 1_000;

type SampleMessage = {
  id: string;
  fromParent: boolean;
  text: string | LocalizedText;
  at: Date;
};
type SampleThread = {
  id: string;
  name: string;
  role: LocalizedText;
  unread: boolean;
  messages: SampleMessage[];
};

function sampleThreads(): SampleThread[] {
  const now = Date.now();
  return [
    {
      id: 'teacher',
      name: 'Jamie Rivera',
      role: ['Classroom teacher', '班级教师'],
      unread: false,
      messages: [
        {
          id: 'welcome',
          fromParent: false,
          text: [
            'Avery’s rain jacket is ready by the classroom door.',
            'Avery 的雨衣已经放在教室门口了。',
          ],
          at: new Date(now - 12 * 60_000),
        },
        {
          id: 'reply',
          fromParent: true,
          text: [
            'Thanks! I’ll pick it up when I arrive.',
            '谢谢！我到了就去拿。',
          ],
          at: new Date(now - 8 * 60_000),
        },
      ],
    },
    {
      id: 'office',
      name: 'Morgan Lee',
      role: ['School office', '园所办公室'],
      unread: true,
      messages: [
        {
          id: 'office-note',
          fromParent: false,
          text: [
            'Please use the main entrance for afternoon pickup today.',
            '今天下午接孩子时，请从正门进入。',
          ],
          at: new Date(now - 4 * 60_000),
        },
      ],
    },
  ];
}

export function MessagesPreview() {
  const { t, localize } = useLocale();
  const [threads, setThreads] = useState(sampleThreads);
  const [selected, setSelected] = useState('teacher');
  const [draft, setDraft] = useState('');
  const [empty, setEmpty] = useState(false);
  const [added, setAdded] = useState(false);
  const historyRef = useRef<HTMLOListElement>(null);
  const active = threads.find(({ id }) => id === selected) ?? threads[0];

  useEffect(() => {
    const history = historyRef.current;
    if (history) history.scrollTop = history.scrollHeight;
  }, [active]);

  return (
    <>
      <h1>{t('Messages', '消息')}</h1>
      <p className="page-intro">
        {t(
          'Try a one-to-one conversation with sample messages.',
          '使用示例消息体验一对一对话。',
        )}
      </p>
      <div className="message-layout">
        <section
          className="panel message-list"
          aria-labelledby="conversations-heading"
        >
          <h2 id="conversations-heading">{t('Conversations', '对话')}</h2>
          <ul>
            {threads.map((thread) => (
              <li key={thread.id}>
                <button
                  type="button"
                  aria-pressed={thread.id === active.id}
                  onClick={() => {
                    if (thread.id === active.id) return;
                    setSelected(thread.id);
                    setDraft('');
                    setEmpty(false);
                    setAdded(false);
                    setThreads((current) =>
                      current.map((item) =>
                        item.id === thread.id
                          ? { ...item, unread: false }
                          : item,
                      ),
                    );
                  }}
                >
                  <span>
                    <strong>{thread.name}</strong>
                    <span className="thread-role">{localize(thread.role)}</span>
                  </span>
                  {thread.unread && (
                    <span className="thread-unread">{t('Unread', '未读')}</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section
          className="panel message-thread"
          aria-labelledby="message-thread-heading"
        >
          <header>
            <h2 id="message-thread-heading">{active.name}</h2>
            <p className="page-intro">
              {localize(active.role)} ·{' '}
              {t('Planned history window: 7 days', '消息计划保留 7 天')}
            </p>
          </header>
          <ol
            className="message-history"
            ref={historyRef}
            aria-label={t('Conversation history', '对话记录')}
            aria-live="polite"
          >
            {active.messages.map((message) => (
              <li key={message.id} data-from-parent={message.fromParent}>
                <p>
                  {typeof message.text === 'string'
                    ? message.text
                    : localize(message.text)}
                </p>
                <span className="message-meta">
                  {message.fromParent ? t('You', '你') : active.name} ·{' '}
                  <SchoolTime at={message.at} />
                </span>
              </li>
            ))}
          </ol>
          <form
            className="message-composer"
            onSubmit={(event) => {
              event.preventDefault();
              const text = draft.trim();
              if (!text) {
                setEmpty(true);
                return;
              }
              const at = new Date();
              setThreads((current) =>
                current.map((thread) =>
                  thread.id === active.id
                    ? {
                        ...thread,
                        messages: [
                          ...thread.messages,
                          {
                            id: `preview-${thread.messages.length}`,
                            fromParent: true,
                            text,
                            at,
                          },
                        ],
                      }
                    : thread,
                ),
              );
              setDraft('');
              setEmpty(false);
              setAdded(true);
            }}
          >
            <label className="family-field" htmlFor="preview-message">
              {t('Demo message', '演示消息')}
            </label>
            <textarea
              id="preview-message"
              rows={3}
              maxLength={characterLimit}
              value={draft}
              onChange={(event) => {
                setDraft(event.currentTarget.value);
                setEmpty(false);
                setAdded(false);
              }}
              aria-describedby="message-character-count"
              aria-invalid={empty}
              placeholder={t(
                'Write a message for this preview',
                '输入一条演示消息',
              )}
            />
            {empty && (
              <p role="alert">
                {t('Enter a message to try the composer.', '请输入一条消息。')}
              </p>
            )}
            {added && (
              <p className="pickup-status" role="status">
                {t('Message added to this preview.', '已添加到当前演示。')}
              </p>
            )}
            <div className="message-composer-actions">
              <p className="pickup-status" id="message-character-count">
                {t(
                  `${draft.length} / ${characterLimit} characters`,
                  `${draft.length} / ${characterLimit} 字符`,
                )}
              </p>
              <button className="primary-button" type="submit">
                {t('Add demo message', '添加演示消息')}
              </button>
            </div>
          </form>
        </section>
      </div>
    </>
  );
}
