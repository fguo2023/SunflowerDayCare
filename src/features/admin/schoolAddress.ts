import {
  doc,
  onSnapshot,
  runTransaction,
  setDoc,
  type DocumentReference,
} from 'firebase/firestore';
import {
  formatPickupAddress,
  isPickupAddressFields,
  isPickupCoordinates,
  type PickupLocation,
} from '../pickup/pickupLocation';

export function watchSchoolPickupLocation(
  school: DocumentReference,
  onLocation: (location: PickupLocation | undefined) => void,
  onError: () => void,
) {
  return onSnapshot(
    doc(school, 'settings', 'pickup'),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites) return;
      if (snapshot.metadata.fromCache) {
        onLocation(undefined);
        return;
      }
      const data = snapshot.data();
      if (!data) {
        onLocation({ address: '' });
        return;
      }
      const { address, addressFields, coordinates, mapConfirmed } = data;
      if (
        typeof address !== 'string' ||
        (addressFields !== undefined &&
          (!isPickupAddressFields(addressFields) ||
            formatPickupAddress(addressFields) !== address)) ||
        (coordinates !== undefined && !isPickupCoordinates(coordinates)) ||
        (mapConfirmed !== undefined && typeof mapConfirmed !== 'boolean')
      ) {
        onError();
        return;
      }
      onLocation({
        address,
        ...(addressFields && { addressFields }),
        ...(coordinates && { coordinates }),
        ...(mapConfirmed !== undefined && { mapConfirmed }),
      });
    },
    onError,
  );
}

export async function saveSchoolPickupLocation(
  school: DocumentReference,
  location: PickupLocation,
) {
  await setDoc(doc(school, 'settings', 'pickup'), location);
}

export async function deleteSchoolPickupLocation(
  school: DocumentReference,
  expected: PickupLocation,
) {
  const reference = doc(school, 'settings', 'pickup');
  await runTransaction(school.firestore, async (transaction) => {
    const snapshot = await transaction.get(reference);
    if (!snapshot.exists()) return;
    const current = snapshot.data();
    if (
      current.address !== expected.address ||
      current.mapConfirmed !== expected.mapConfirmed ||
      current.coordinates?.latitude !== expected.coordinates?.latitude ||
      current.coordinates?.longitude !== expected.coordinates?.longitude ||
      current.addressFields?.street !== expected.addressFields?.street ||
      current.addressFields?.city !== expected.addressFields?.city ||
      current.addressFields?.state !== expected.addressFields?.state ||
      current.addressFields?.postalCode !== expected.addressFields?.postalCode
    )
      throw new Error('The pickup address changed.');
    transaction.delete(reference);
  });
}
