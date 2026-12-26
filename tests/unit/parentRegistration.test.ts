import { expect, test } from 'vitest';
import { validateParentRegistration } from '../../src/features/pickup/parentRegistration';

const valid = {
  displayName: 'Example Parent',
  email: 'parent@example.test',
  emailTypeMismatch: false,
  contactEmail: '',
  contactEmailTypeMismatch: false,
  phone: '',
  childNames: '',
  password: 'abcdef',
};

test('reports every missing required field, including whitespace-only names', () => {
  expect(
    validateParentRegistration({
      ...valid,
      displayName: '   ',
      email: ' ',
      password: '',
    }),
  ).toEqual({
    displayName: 'required',
    email: 'required',
    password: 'required',
  });
});

test('identifies bad emails, incomplete phones and short passwords', () => {
  expect(
    validateParentRegistration({
      ...valid,
      email: 'not-an-email',
      emailTypeMismatch: true,
      contactEmail: 'bad',
      contactEmailTypeMismatch: true,
      phone: '123-45',
      childNames: 'x'.repeat(101),
      password: '12345',
    }),
  ).toEqual({
    email: 'invalid',
    contactEmail: 'invalid',
    phone: 'invalid',
    childNames: 'invalid',
    password: 'invalid',
  });
  expect(
    validateParentRegistration({
      ...valid,
      email: `${'x'.repeat(250)}@example.test`,
    }),
  ).toEqual({ email: 'invalid' });
});

test('phone, contact email and children are optional', () => {
  expect(validateParentRegistration(valid)).toEqual({});
  expect(
    validateParentRegistration({
      ...valid,
      contactEmail: 'contact@example.test',
      phone: '123-456-7890',
      childNames: 'Sample Kid A, Sample Kid B',
    }),
  ).toEqual({});
});
