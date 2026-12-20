import { useState } from 'react';
import { useLocale } from '../../app/locale';
import {
  checkPickupAddress,
  formatPickupAddress,
  isPickupCoordinates,
  pickupAddressFields,
  pickupMapUrl,
  type PickupAddressFields,
  type PickupLocation,
} from '../pickup/pickupLocation';

export function SchoolSettings({
  location,
  onSave,
  onDelete,
  serverBacked = false,
}: {
  location: PickupLocation;
  onSave: (location: PickupLocation) => void | Promise<void>;
  onDelete: (location: PickupLocation) => void | Promise<void>;
  serverBacked?: boolean;
}) {
  const { t } = useLocale();
  const [editing, setEditing] = useState(!location.address);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [confirmingSave, setConfirmingSave] = useState(false);
  const [draft, setDraft] = useState(() => pickupAddressFields(location));
  const [latitude, setLatitude] = useState(
    () => location.coordinates?.latitude.toString() ?? '',
  );
  const [longitude, setLongitude] = useState(
    () => location.coordinates?.longitude.toString() ?? '',
  );
  const [mapConfirmed, setMapConfirmed] = useState(
    () => location.mapConfirmed === true,
  );
  const [feedback, setFeedback] = useState<
    | 'saved'
    | 'tooLong'
    | 'invalidCoordinates'
    | 'unconfirmed'
    | 'saving'
    | 'failed'
    | 'deleting'
    | 'deleted'
    | 'deleteUnconfirmed'
    | null
  >(null);
  const addressFields = {
    street: draft.street.trim(),
    city: draft.city.trim(),
    state: draft.state.trim(),
    postalCode: draft.postalCode.trim(),
  };
  const address = formatPickupAddress(addressFields);
  const addressCheck = checkPickupAddress(addressFields);
  const saving = feedback === 'saving' || feedback === 'deleting';
  const fields = [
    {
      field: 'street',
      label: t('Street address', '门牌和街道'),
      autoComplete: 'address-line1',
    },
    { field: 'city', label: t('City', '城市'), autoComplete: 'address-level2' },
    { field: 'state', label: t('State', '州'), autoComplete: 'address-level1' },
    {
      field: 'postalCode',
      label: t('ZIP code', 'ZIP 邮编'),
      autoComplete: 'postal-code',
    },
  ] as const satisfies ReadonlyArray<{
    field: keyof PickupAddressFields;
    label: string;
    autoComplete: string;
  }>;

  return (
    <section
      className="panel school-settings"
      id="school-settings"
      aria-labelledby="school-settings-heading"
    >
      <h2 id="school-settings-heading">{t('School settings', '园所设置')}</h2>
      <h3>{t('Daycare pickup address', '园所接领地址')}</h3>
      {editing ? (
        <form
          className="school-settings"
          onSubmit={async (event) => {
            event.preventDefault();
            if (saving || !address) return;
            if (address.length > 300) {
              setFeedback('tooLong');
              return;
            }
            const hasCoordinates =
              latitude.trim() !== '' || longitude.trim() !== '';
            const coordinates = {
              latitude: Number(latitude),
              longitude: Number(longitude),
            };
            if (
              hasCoordinates &&
              (!latitude.trim() ||
                !longitude.trim() ||
                !isPickupCoordinates(coordinates))
            ) {
              setFeedback('invalidCoordinates');
              return;
            }
            if (hasCoordinates && !mapConfirmed) {
              setFeedback('unconfirmed');
              return;
            }
            if (!confirmingSave) {
              setFeedback(null);
              setConfirmingSave(true);
              return;
            }
            setFeedback('saving');
            try {
              await onSave({
                address,
                addressFields,
                ...(hasCoordinates && { coordinates, mapConfirmed: true }),
              });
              setEditing(false);
              setConfirmingSave(false);
              setFeedback('saved');
            } catch {
              setFeedback('failed');
            }
          }}
        >
          <p className="pickup-status">
            {t(
              'You can skip this or save an unverified address.',
              '可以稍后填写，也可以先保存未核对的地址。',
            )}
          </p>
          <div className="school-address-fields">
            {fields.map(({ field, label, autoComplete }) => (
              <label key={field} className="family-field">
                {label}
                <input
                  name={field}
                  type="text"
                  autoComplete={`section-daycare ${autoComplete}`}
                  maxLength={300}
                  value={draft[field]}
                  disabled={saving}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    setDraft((current) => ({ ...current, [field]: value }));
                    setLatitude('');
                    setLongitude('');
                    setMapConfirmed(false);
                    setConfirmingSave(false);
                    setFeedback(null);
                  }}
                />
              </label>
            ))}
          </div>
          {address && (
            <div>
              <p className="pickup-status">
                {t(
                  'Opening Google Maps sends this address to Google.',
                  '打开 Google Maps 会将此地址发送给 Google。',
                )}
              </p>
              <a
                href={pickupMapUrl({ address }, 'search')}
                target="_blank"
                rel="noreferrer"
              >
                {t('Look up address in Google Maps', '在 Google Maps 查看地址')}
              </a>
            </div>
          )}
          <p className="pickup-status">
            {t(
              'Optional: after checking the address in Google Maps, copy its latitude and longitude here. The app does not verify them automatically.',
              '可选：在 Google Maps 核对地址后，将纬度和经度复制到此处。应用不会自动核对。',
            )}
          </p>
          <div className="school-coordinate-fields">
            <label className="family-field">
              {t('Latitude', '纬度')}
              <input
                type="number"
                step="any"
                min="-90"
                max="90"
                value={latitude}
                disabled={saving}
                onChange={(event) => {
                  setLatitude(event.currentTarget.value);
                  setMapConfirmed(false);
                  setConfirmingSave(false);
                  setFeedback(null);
                }}
              />
            </label>
            <label className="family-field">
              {t('Longitude', '经度')}
              <input
                type="number"
                step="any"
                min="-180"
                max="180"
                value={longitude}
                disabled={saving}
                onChange={(event) => {
                  setLongitude(event.currentTarget.value);
                  setMapConfirmed(false);
                  setConfirmingSave(false);
                  setFeedback(null);
                }}
              />
            </label>
          </div>
          {(latitude !== '' || longitude !== '') && (
            <label>
              <input
                type="checkbox"
                checked={mapConfirmed}
                disabled={saving}
                onChange={(event) => {
                  setMapConfirmed(event.currentTarget.checked);
                  setConfirmingSave(false);
                  setFeedback(null);
                }}
              />{' '}
              {t(
                'I checked these coordinates against the address in Google Maps.',
                '我已在 Google Maps 核对坐标与地址。',
              )}
            </label>
          )}
          {feedback === 'invalidCoordinates' && (
            <p role="alert">
              {t(
                'Enter a valid latitude and longitude.',
                '请输入有效的纬度和经度。',
              )}
            </p>
          )}
          {feedback === 'unconfirmed' && (
            <p role="alert">
              {t(
                'Confirm the coordinates before saving.',
                '保存前请确认已核对坐标。',
              )}
            </p>
          )}
          {feedback === 'tooLong' && (
            <p role="alert">
              {t(
                'Use 300 characters or fewer for the full address.',
                '完整地址请限制在 300 个字符以内。',
              )}
            </p>
          )}
          {feedback === 'failed' && (
            <p role="alert">
              {t(
                'Could not save the address. Try again.',
                '无法保存地址，请重试。',
              )}
            </p>
          )}
          {confirmingSave && (
            <div role="status">
              <p>
                {t('Review address before saving:', '保存前请确认地址：')}{' '}
                <strong>{address}</strong>
              </p>
              {addressCheck.missing.length > 0 && (
                <p>
                  {t('Missing:', '尚未填写：')}{' '}
                  {fields
                    .filter(({ field }) => addressCheck.missing.includes(field))
                    .map(({ label }) => label)
                    .join('、')}
                </p>
              )}
              {addressCheck.invalidPostalCode && (
                <p>
                  {t(
                    'ZIP code normally has 5 digits or 5+4 digits (12345-6789).',
                    'ZIP 邮编通常为 5 位数字或 5+4 位数字（12345-6789）。',
                  )}
                </p>
              )}
              <p>
                {t(
                  'These checks do not verify that the address exists. You may still save it as entered.',
                  '这些检查不能确认地址真实存在，您仍可按原样保存。',
                )}
              </p>
            </div>
          )}
          <div className="school-settings-actions">
            <button
              className="primary-button"
              type="submit"
              disabled={saving || !address}
            >
              {saving
                ? t('Saving…', '正在保存…')
                : confirmingSave
                  ? t('Confirm save', '确认保存')
                  : t('Save address', '保存地址')}
            </button>
            {confirmingSave && (
              <button
                className="secondary-button"
                type="button"
                disabled={saving}
                onClick={() => setConfirmingSave(false)}
              >
                {t('Back to editing', '返回修改')}
              </button>
            )}
            <button
              className="secondary-button"
              type="button"
              disabled={saving}
              onClick={() => {
                setEditing(false);
                setConfirmingSave(false);
                setFeedback(null);
              }}
            >
              {location.address
                ? t('Cancel', '取消')
                : t('Skip for now', '稍后填写')}
            </button>
          </div>
        </form>
      ) : (
        <>
          {location.address ? (
            <>
              <address className="school-address">{location.address}</address>
              <p className="pickup-status">
                {location.mapConfirmed
                  ? t('Map checked by an administrator', '管理员已在地图上核对')
                  : t('Address unverified', '地址未核对')}
              </p>
              {location.mapConfirmed && location.coordinates && (
                <p>
                  {t('Latitude', '纬度')}: {location.coordinates.latitude}
                  {' · '}
                  {t('Longitude', '经度')}: {location.coordinates.longitude}
                </p>
              )}
              <p className="pickup-status">
                {t(
                  'Opening Google Maps sends this address or its coordinates to Google.',
                  '打开 Google Maps 会将此地址或坐标发送给 Google。',
                )}
              </p>
              <a
                href={pickupMapUrl(
                  location.mapConfirmed
                    ? location
                    : { address: location.address },
                  'search',
                )}
                target="_blank"
                rel="noreferrer"
              >
                {t('View in Google Maps', '在 Google Maps 查看')}
              </a>
            </>
          ) : (
            <p className="pickup-status">
              {t('No pickup address set.', '尚未设置接领地址。')}
            </p>
          )}
          {feedback === 'saved' && (
            <p role="status">
              {serverBacked
                ? t('Pickup address saved.', '接领地址已保存。')
                : t(
                    'Pickup address saved for this demo tab.',
                    '接领地址已保存到当前演示标签页。',
                  )}
            </p>
          )}
          {feedback === 'deleted' && (
            <p role="status">
              {t('Pickup address deleted.', '接领地址已删除。')}
            </p>
          )}
          {feedback === 'deleteUnconfirmed' && (
            <p role="alert">
              {t(
                'Deletion could not be confirmed. Check the current address before retrying.',
                '无法确认是否删除，请检查当前地址后再重试。',
              )}
            </p>
          )}
          <button
            className="secondary-button"
            type="button"
            disabled={saving || confirmingDelete}
            onClick={() => {
              setDraft(pickupAddressFields(location));
              setLatitude(location.coordinates?.latitude.toString() ?? '');
              setLongitude(location.coordinates?.longitude.toString() ?? '');
              setMapConfirmed(location.mapConfirmed === true);
              setEditing(true);
              setConfirmingSave(false);
              setFeedback(null);
            }}
          >
            {location.address
              ? t('Edit address', '更改地址')
              : t('Add address', '填写地址')}
          </button>
          {location.address && !confirmingDelete && (
            <button
              className="secondary-button"
              type="button"
              disabled={saving}
              onClick={() => {
                setConfirmingDelete(true);
                setFeedback(null);
              }}
            >
              {t('Delete address', '删除地址')}
            </button>
          )}
          {location.address && confirmingDelete && (
            <div>
              <p>
                {t('Delete the address and coordinates?', '删除地址及坐标？')}
              </p>
              <div className="confirm-actions">
                <button
                  className="primary-button"
                  type="button"
                  disabled={saving}
                  onClick={async () => {
                    if (saving) return;
                    setFeedback('deleting');
                    try {
                      await onDelete(location);
                      setConfirmingDelete(false);
                      setFeedback('deleted');
                    } catch {
                      setConfirmingDelete(false);
                      setFeedback('deleteUnconfirmed');
                    }
                  }}
                >
                  {saving
                    ? t('Deleting…', '正在删除…')
                    : t('Confirm deletion', '确认删除')}
                </button>
                <button
                  className="secondary-button"
                  type="button"
                  disabled={saving}
                  onClick={() => setConfirmingDelete(false)}
                >
                  {t('Cancel', '取消')}
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
