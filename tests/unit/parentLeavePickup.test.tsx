import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { LocaleProvider } from '../../src/app/locale';
import {
  familyChild,
  ParentView,
  type ParentPickupChild,
} from '../../src/features/pickup/PickupDemo';

function render(pickup: Omit<ParentPickupChild, 'child' | 'pickupTime'>) {
  return renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <ParentView
        familyChildren={[familyChild]}
        pickupChildren={[{ child: familyChild, pickupTime: null, ...pickup }]}
        pickupLocation={{ address: '' }}
        onSaveProfile={() => {}}
        onArrive={() => {}}
        onCancel={() => {}}
        onSavePickupTime={() => {}}
      />
    </LocaleProvider>,
  );
}

test('on a leave day the parent cannot start pickup and is told to ask an administrator', () => {
  const paused = render({ status: undefined, onLeave: true, inSchool: false });
  expect(paused).toContain(
    `${familyChild.name}今天已请假。如需接送孩子，请联系管理员取消请假，或登记孩子提前返园。`,
  );
  expect(paused).toContain('今天暂停接送登记。');
  expect(paused).not.toContain('>向日葵到啦</button>');
  expect(paused).not.toContain('pickup-time-panel');

  // Once staff end or cancel the leave, pickup is back.
  const back = render({ status: undefined, onLeave: false, inSchool: true });
  expect(back).not.toContain('今天已请假');
  expect(back).toContain('>向日葵到啦</button>');
  expect(back).toContain('pickup-time-panel');
});

test('an arrival sent before the leave was recorded can still be cancelled', () => {
  const arrived = render({ status: 'arrived', onLeave: true, inSchool: true });
  expect(arrived).not.toContain('今天已请假');
  expect(arrived).toContain('取消到达登记');
});
