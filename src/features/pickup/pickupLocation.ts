export type PickupCoordinates = {
  latitude: number;
  longitude: number;
};

export type PickupAddressFields = {
  street: string;
  city: string;
  state: string;
  postalCode: string;
};

export type PickupLocation = {
  address: string;
  addressFields?: PickupAddressFields;
  coordinates?: PickupCoordinates;
  mapConfirmed?: boolean;
};

export function isPickupAddressFields(
  value: unknown,
): value is PickupAddressFields {
  if (!value || typeof value !== 'object') return false;
  const { street, city, state, postalCode } =
    value as Partial<PickupAddressFields>;
  return [street, city, state, postalCode].every(
    (part) => typeof part === 'string',
  );
}

export function isPickupCoordinates(
  value: unknown,
): value is PickupCoordinates {
  if (!value || typeof value !== 'object') return false;
  const { latitude, longitude } = value as Partial<PickupCoordinates>;
  return (
    typeof latitude === 'number' &&
    Math.abs(latitude) <= 90 &&
    typeof longitude === 'number' &&
    Math.abs(longitude) <= 180
  );
}

export function formatPickupAddress({
  street,
  city,
  state,
  postalCode,
}: PickupAddressFields) {
  const region = [state, postalCode].filter(Boolean).join(' ');
  return [street, city, region].filter(Boolean).join(', ');
}

export function checkPickupAddress(fields: PickupAddressFields) {
  const missing = (['street', 'city', 'state', 'postalCode'] as const).filter(
    (field) => !fields[field].trim(),
  );
  const postalCode = fields.postalCode.trim();
  return {
    missing,
    invalidPostalCode:
      postalCode !== '' && !/^\d{5}(?:-\d{4})?$/.test(postalCode),
  };
}

export function pickupAddressFields(
  location: PickupLocation,
): PickupAddressFields {
  if (location.addressFields) return location.addressFields;
  const lines = location.address
    .split(/[,\n]/)
    .map((part) => part.trim())
    .filter(Boolean);
  const region = lines[lines.length - 1]?.match(
    /^([A-Z]{2})(?:\s+(\d{5}(?:-\d{4})?))?$/i,
  );
  if (lines.length >= 3 && region) {
    return {
      street: lines.slice(0, -2).join(', '),
      city: lines[lines.length - 2],
      state: region[1],
      postalCode: region[2] ?? '',
    };
  }
  return {
    street: location.address.replace(/\r?\n/g, ', '),
    city: '',
    state: '',
    postalCode: '',
  };
}

export function pickupMapUrl(
  { address, coordinates }: PickupLocation,
  action: 'search' | 'directions',
) {
  const directions = action === 'directions';
  const url = new URL(
    directions
      ? 'https://www.google.com/maps/dir/'
      : 'https://www.google.com/maps/search/',
  );
  url.searchParams.set('api', '1');
  url.searchParams.set(
    directions ? 'destination' : 'query',
    coordinates ? `${coordinates.latitude},${coordinates.longitude}` : address,
  );
  return url.toString();
}
