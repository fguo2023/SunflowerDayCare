import {
  doc,
  onSnapshot,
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
