export type ParentRegistrationField =
  | 'displayName'
  | 'email'
  | 'contactEmail'
  | 'phone'
  | 'childNames'
  | 'password';

export type ParentRegistrationErrors = Partial<
  Record<ParentRegistrationField, 'required' | 'invalid' | 'server'>
>;

/** Children's names as the parent writes them; the school confirms links. */
export const maxChildNamesLength = 100;

export function validateParentRegistration(values: {
  displayName: string;
  email: string;
  emailTypeMismatch: boolean;
  contactEmail: string;
  contactEmailTypeMismatch: boolean;
  phone: string;
  childNames: string;
  password: string;
}): ParentRegistrationErrors {
  const errors: ParentRegistrationErrors = {};
  if (!values.displayName.trim()) errors.displayName = 'required';
  else if (values.displayName.trim().length > 100)
    errors.displayName = 'invalid';
  // Parents sign in with their email, so they can reset a forgotten
  // password themselves (owner, 2026-12-25).
  if (!values.email.trim()) errors.email = 'required';
  else if (values.emailTypeMismatch || values.email.trim().length > 254)
    errors.email = 'invalid';
  if (
    values.contactEmail.trim() &&
    (values.contactEmailTypeMismatch || values.contactEmail.trim().length > 254)
  )
    errors.contactEmail = 'invalid';
  // Optional (owner, 2026-12-25): the administrator can add it later.
  if (
    values.phone.trim() &&
    !/^[0-9]{3}-[0-9]{3}-[0-9]{4}$/.test(values.phone.trim())
  )
    errors.phone = 'invalid';
  // Required (owner, 2026-12-29): the school needs to know whom to link.
  if (!values.childNames.trim()) errors.childNames = 'required';
  else if (values.childNames.trim().length > maxChildNamesLength)
    errors.childNames = 'invalid';
  if (!values.password) errors.password = 'required';
  else if (values.password.length < 6) errors.password = 'invalid';
  return errors;
}
