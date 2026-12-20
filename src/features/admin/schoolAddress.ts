import {
  doc,
  onSnapshot,
  runTransaction,
  type DocumentData,
  type DocumentReference,
} from 'firebase/firestore';
import {
  formatPickupAddress,
  isPickupAddressFields,
  isPickupCoordinates,
  type PickupLocation,
} from '../pickup/pickupLocation';
import { writeManagementActivity } from './managementActivity';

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
  actorUid: string,
  location: PickupLocation,
) {
  const reference = doc(school, 'settings', 'pickup');
  await runTransaction(school.firestore, async (transaction) => {
    const current = (await transaction.get(reference)).data();
    if (current && samePickupLocation(current, location)) return;
    transaction.set(reference, location);
    writeManagementActivity(transaction, school, actorUid, {
      kind: 'pickup-address-saved',
      subjectId: 'pickup',
    });
  });
}

function samePickupLocation(current: DocumentData, expected: PickupLocation) {
  return (
    current.address === expected.address &&
    current.mapConfirmed === expected.mapConfirmed &&
    current.coordinates?.latitude === expected.coordinates?.latitude &&
    current.coordinates?.longitude === expected.coordinates?.longitude &&
    current.addressFields?.street === expected.addressFields?.street &&
    current.addressFields?.city === expected.addressFields?.city &&
    current.addressFields?.state === expected.addressFields?.state &&
    current.addressFields?.postalCode === expected.addressFields?.postalCode
  );
}

export async function deleteSchoolPickupLocation(
  school: DocumentReference,
  actorUid: string,
  expected: PickupLocation,
) {
  const reference = doc(school, 'settings', 'pickup');
  await runTransaction(school.firestore, async (transaction) => {
    const snapshot = await transaction.get(reference);
    if (!snapshot.exists()) return;
    const current = snapshot.data();
    if (!samePickupLocation(current, expected))
      throw new Error('The pickup address changed.');
    transaction.delete(reference);
    writeManagementActivity(transaction, school, actorUid, {
      kind: 'pickup-address-deleted',
      subjectId: 'pickup',
    });
  });
}
