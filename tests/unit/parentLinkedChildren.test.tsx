import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { LocaleProvider, type Locale } from '../../src/app/locale';
import {
  ParentView,
  createFamilyChild,
} from '../../src/features/pickup/PickupDemo';
import type { RelationshipChoice } from '../../src/features/pickup/guardianRelationship';

const child = createFamilyChild('kid-a', {
  firstName: 'Sample',
  lastName: '',
  classroom: '',
});

function render(
  locale: Locale,
  linkedChildren?: {
    id: string;
    name: string;
    relationship?: RelationshipChoice;
  }[],
) {
  return renderToStaticMarkup(
    <LocaleProvider initialLocale={locale}>
      <ParentView
        familyChildren={[child]}
        pickupChildren={[{ child, status: undefined, pickupTime: null }]}
        pickupLocation={{ address: '' }}
        signedInEmail="parent@example.test"
        linkedChildren={linkedChildren}
        onSaveProfile={() => {}}
        onArrive={() => {}}
        onCancel={() => {}}
        onSavePickupTime={() => {}}
      />
    </LocaleProvider>,
  );
}

test('names each linked child with the relationship, beside the title', () => {
  const markup = render('zh-CN', [
    {
      id: 'kid-a',
      name: '样例甲',
      relationship: {
        relationship: 'maternal-grandmother',
        relationshipNote: '',
      },
    },
    {
      id: 'kid-b',
      name: '样例乙',
      relationship: { relationship: 'other', relationshipNote: '姑姑' },
    },
    { id: 'kid-c', name: '样例丙' },
  ]);
  expect(markup).toMatch(
    /<\/h1>(?:<button class="board-info-toggle"[\s\S]*?<\/button>)?<ul class="parent-account-children" aria-label="已关联的孩子"><li><span class="parent-account-child-name">样例甲<\/span><span class="parent-account-relationship">外婆<\/span><\/li><li><span class="parent-account-child-name">样例乙<\/span><span class="parent-account-relationship">姑姑<\/span><\/li><li><span class="parent-account-child-name">样例丙<\/span><\/li><\/ul>/,
  );
  expect(
    render('en', [
      {
        id: 'kid-a',
        name: 'Sample A',
        relationship: { relationship: 'guardian', relationshipNote: '' },
      },
    ]),
  ).toContain(
    'Sample A</span><span class="parent-account-relationship">Parent</span>',
  );
});

test('shows nothing before any child is linked', () => {
  expect(render('zh-CN', [])).not.toContain('parent-account-children');
  expect(render('zh-CN')).not.toContain('parent-account-children');
});
