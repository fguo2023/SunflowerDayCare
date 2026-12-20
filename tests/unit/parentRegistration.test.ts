import { expect, test } from 'vitest';
import { validateParentRegistration } from '../../src/features/pickup/parentRegistration';

const valid = {
  displayName: 'Example Parent',
  email: 'parent@example.test',
  emailTypeMismatch: false,
  contactEmail: '',
  contactEmailTypeMismatch: false,
  phone: '123-456-7890',
  password: 'abcdef',
};

test('reports every missing registration field, including whitespace-only names', () => {
  expect(
    validateParentRegistration({
      ...valid,
      displayName: '   ',
      email: '',
      phone: '',
      password: '',
    }),
  ).toEqual({
    displayName: 'required',
    email: 'required',
    phone: 'required',
    password: 'required',
  });
});

test('identifies malformed emails, incomplete phones and short passwords', () => {
  expect(
    validateParentRegistration({
      ...valid,
      email: 'bad',
      emailTypeMismatch: true,
      contactEmail: 'bad',
      contactEmailTypeMismatch: true,
      phone: '123-45',
      password: '12345',
    }),
  ).toEqual({
    email: 'invalid',
    contactEmail: 'invalid',
    phone: 'invalid',
    password: 'invalid',
  });
});

test('accepts valid details and an optional contact email', () => {
  expect(validateParentRegistration(valid)).toEqual({});
  expect(
    validateParentRegistration({
      ...valid,
      contactEmail: 'contact@example.test',
    }),
  ).toEqual({});
});
