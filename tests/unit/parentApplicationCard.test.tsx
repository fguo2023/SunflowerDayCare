import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { LocaleProvider } from '../../src/app/locale';
import { ApplicationCard } from '../../src/features/admin/EmulatorParentApprovals';

test.each(['pending', 'linked'] as const)(
  '%s parents start collapsed with only a summary and Manage',
  (status) => {
    const html = renderToStaticMarkup(
      <LocaleProvider initialLocale="zh-CN">
        <ApplicationCard
          application={{
            uid: 'sample-guardian-number',
            displayName: 'Sample Guardian',
            email: 'demo@example.test',
            childNames: 'Sample Student',
            status,
          }}
          reviewerUid="demo-admin"
          students={[]}
        />
      </LocaleProvider>,
    );
    expect(html).toContain('Sample Guardian');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('管理');
    expect(html).not.toMatch(
      /sample-guardian-number|demo@example|Sample Student|<form|parent-card-body|<input|批准并关联/,
    );
    if (status === 'pending') expect(html).toContain('待关联孩子');
  },
);
