import type { ReactNode } from 'react';
import { useLocale } from './locale';

export function TestWorkspace({
  firstParent,
  secondParent,
  thirdParent,
  teacher,
  display,
  directory,
  onReset,
}: {
  firstParent: ReactNode;
  secondParent: ReactNode;
  thirdParent: ReactNode;
  teacher: ReactNode;
  display: ReactNode;
  directory: ReactNode;
  onReset: () => void;
}) {
  const { t } = useLocale();
  const panes = [
    { id: 'test-parent', label: t('Parent 1', '家长 1'), view: firstParent },
    { id: 'test-parent-2', label: t('Parent 2', '家长 2'), view: secondParent },
    { id: 'test-parent-3', label: t('Parent 3', '家长 3'), view: thirdParent },
    { id: 'test-teacher', label: t('Teacher', '教师端'), view: teacher },
    { id: 'test-display', label: t('TV', '电视显示端'), view: display },
  ];

  return (
    <>
      <header className="board-heading">
        <div>
          <h1>{t('Test workspace', '联调测试工作台')}</h1>
          <p className="page-intro">
            {t(
              'Each demo caregiver can select the same five children. The teacher and TV views share their pickup status.',
              '三位示例接领人都可选择这五名孩子，教师端和 TV 同步显示接领状态。',
            )}
          </p>
        </div>
        <button className="secondary-button" type="button" onClick={onReset}>
          {t('Reset test data', '重置测试数据')}
        </button>
      </header>
      <nav className="board-links" aria-label={t('Test views', '测试视图')}>
        {panes.map(({ id, label }) => (
          <a
            key={id}
            className="secondary-button settings-link"
            href={`#${id}`}
          >
            {label}
          </a>
        ))}
      </nav>
      <details className="panel test-directory admin-shell">
        <summary>{t('Test admin directory', '测试管理名册')}</summary>
        {directory}
      </details>
      <div className="test-panes">
        {panes.map(({ id, label, view }) => (
          <section
            id={id}
            className={
              id === 'test-teacher'
                ? 'test-pane teacher-shell'
                : id === 'test-display'
                  ? 'test-pane'
                  : 'test-pane parent-shell'
            }
            aria-label={label}
            key={id}
          >
            {view}
          </section>
        ))}
      </div>
    </>
  );
}
