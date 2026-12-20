export type ParentRegistrationField =
  | 'displayName'
  | 'email'
  | 'contactEmail'
  | 'phone'
  | 'password';

export type ParentRegistrationErrors = Partial<
  Record<ParentRegistrationField, 'required' | 'invalid' | 'server'>
>;

export function validateParentRegistration(values: {
  displayName: string;
  email: string;
  emailTypeMismatch: boolean;
  contactEmail: string;
  contactEmailTypeMismatch: boolean;
  phone: string;
  password: string;
}): ParentRegistrationErrors {
  const errors: ParentRegistrationErrors = {};
  if (!values.displayName.trim()) errors.displayName = 'required';
  else if (values.displayName.trim().length > 100)
    errors.displayName = 'invalid';
  if (!values.email.trim()) errors.email = 'required';
  else if (values.emailTypeMismatch || values.email.trim().length > 254)
    errors.email = 'invalid';
  if (
    values.contactEmail.trim() &&
    (values.contactEmailTypeMismatch || values.contactEmail.trim().length > 254)
  )
    errors.contactEmail = 'invalid';
  if (!values.phone.trim()) errors.phone = 'required';
  else if (!/^[0-9]{3}-[0-9]{3}-[0-9]{4}$/.test(values.phone.trim()))
    errors.phone = 'invalid';
  if (!values.password) errors.password = 'required';
  else if (values.password.length < 6) errors.password = 'invalid';
  return errors;
}
