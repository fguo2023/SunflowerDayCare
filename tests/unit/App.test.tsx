import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';
import App from '../../src/app/App';
import {
  createDemoPickupPlans,
  createDemoPickups,
  createFamilyChild,
  PickupBoard,
} from '../../src/features/pickup/PickupDemo';

function renderRoute(path: string) {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

test.each([
  ['/login', 'Choose a demo view'],
  ['/parent', 'School pickup'],
  ['/teacher', 'Pickup queue'],
  ['/display', 'Pickup arrivals'],
  ['/admin', 'School settings'],
  ['/not-found', 'Page not found'],
])('renders the heading for %s', (path, heading) => {
  const markup = renderRoute(path);
  expect(markup).toMatch(new RegExp(`<h1[^>]*>${heading}</h1>`));
});

test('limits the display to abbreviated names and read-only arrival and countdown rows', () => {
  const markup = renderRoute('/display');
  expect(markup).toContain('Rowan P.');
  expect(markup).not.toContain('Rowan Park');
  expect(markup).not.toContain('Avery Lane');
  expect(markup).toContain('Time remaining for Casey R.');
  expect(markup).not.toContain('Casey Rivers');
  expect(markup).not.toContain('Sunflower Room');
  expect(markup).not.toContain('Daycare pickup address');
  expect(markup).not.toContain('<button');
});

test('offers a school address editor from the teacher page', () => {
  expect(renderRoute('/teacher')).toContain('href="/admin"');
  expect(renderRoute('/admin')).toContain('Daycare pickup address');
  expect(renderRoute('/admin')).toContain('Save address');
  expect(renderRoute('/parent')).not.toContain('Save address');
});

test('offers clock-in only on staff pages', () => {
  expect(renderRoute('/teacher')).toContain('Clock in Avery Lane');
  expect(renderRoute('/admin')).toContain('Clock in Avery Lane');
  expect(renderRoute('/parent')).not.toContain('Clock in Avery Lane');
  expect(renderRoute('/display')).not.toContain('Clock in Avery Lane');
});

test('shows a separate preparation countdown on the teacher route', () => {
  const teacher = renderRoute('/teacher');
  expect(teacher).toContain('Expected pickups');
  expect(teacher).toContain('Time remaining for Casey Rivers');
  expect(teacher).not.toContain('Time remaining for Rowan Park');
  expect(teacher).toContain('Mark ready for Casey Rivers');
  expect(teacher).toContain('Mark ready for Rowan Park');
});

test('shows the ready status on the TV board with an abbreviated name and no edits', () => {
  const upcoming = createDemoPickupPlans();
  const markup = renderToStaticMarkup(
    <PickupBoard
      queue={createDemoPickups()}
      upcoming={upcoming}
      readyChildren={[upcoming[0].child.id]}
    />,
  );
  expect(markup).toContain('Casey R.');
  expect(markup).toContain('>Ready</span>');
  expect(markup).not.toContain('Casey Rivers');
  expect(markup).not.toContain('<button');
});

test('places the expected pickup time editor on the parent route only', () => {
  const parent = renderRoute('/parent');
  expect(parent).toContain('Expected pickup time');
  expect(parent).toContain('Pickup with a time');
  expect(parent).toContain('Pickup with my location');
  expect(parent).toContain('Pacific Time');
  expect(renderRoute('/teacher')).not.toContain('Expected pickup time');
  expect(renderRoute('/display')).not.toContain('Expected pickup time');
});

test('shows the family roster and keeps submitted surnames abbreviated on TV', () => {
  const parent = renderRoute('/parent');
  expect(parent).toContain('Add child');
  expect(parent).toContain('Select child');
  expect(
    createFamilyChild('demo-1', {
      firstName: 'Robin',
      lastName: 'Brook',
      classroom: 'Clover Room',
    }),
  ).toMatchObject({
    name: 'Robin Brook',
    displayName: 'Robin B.',
    initials: 'RB',
  });
  expect(
    createFamilyChild('demo-2', {
      firstName: 'Cedar',
      lastName: '',
      classroom: '',
    }),
  ).toMatchObject({
    name: 'Cedar',
    displayName: 'Cedar',
    initials: 'C',
  });
});
