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
import {
  listedCity,
  usStateCities,
  usStateCode,
  usStates,
} from '../pickup/usPlaces';

/**
 * A saved address in the form's terms: a state code where the saved state
 * is one (any case, or the full name), and the listed spelling of a listed
 * city. Anything else stays exactly as saved.
 */
export function editableFields(location: PickupLocation): PickupAddressFields {
  const fields = pickupAddressFields(location);
  const state = usStateCode(fields.state) ?? fields.state;
  return {
    ...fields,
    state,
    city: listedCity(state, fields.city) ?? fields.city,
  };
}

// The city select's value for a city typed by hand.
const otherCity = '__other';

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
  const [draft, setDraft] = useState(() => editableFields(location));
  // A city the state's list does not have is typed in (saved ones too).
  const [cityTyped, setCityTyped] = useState(
    () => !listedCity(draft.state, draft.city) && draft.city !== '',
  );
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

  // Any change to the address clears coordinates checked for the old one.
  function change(next: Partial<PickupAddressFields>) {
    setDraft((current) => ({ ...current, ...next }));
    setLatitude('');
    setLongitude('');
    setMapConfirmed(false);
    setConfirmingSave(false);
    setFeedback(null);
  }

  return (
    <section
      className="panel school-settings school-address-card"
      id="school-settings"
      aria-labelledby="school-settings-heading"
    >
      <header className="school-address-header">
        <h2 id="school-settings-heading">{t('School address', '园所地址')}</h2>
        {!editing && (
          <div className="school-settings-actions">
            <button
              className="secondary-button"
              type="button"
              disabled={saving || confirmingDelete}
              onClick={() => {
                const fields = editableFields(location);
                setDraft(fields);
                setCityTyped(
                  !listedCity(fields.state, fields.city) && fields.city !== '',
                );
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
            {location.address && (
              <button
                className="secondary-button"
                type="button"
                disabled={saving || confirmingDelete}
                onClick={() => {
                  setConfirmingDelete(true);
                  setFeedback(null);
                }}
              >
                {t('Delete address', '删除地址')}
              </button>
            )}
          </div>
        )}
      </header>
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
          <div className="school-address-fields">
            {fields
              .filter(({ field }) => field === 'street')
              .map(({ field, label, autoComplete }) => (
                <label key={field} className="family-field">
                  {label}
                  <input
                    name={field}
                    type="text"
                    autoComplete={`section-daycare ${autoComplete}`}
                    maxLength={300}
                    value={draft[field]}
                    disabled={saving}
                    onChange={(event) =>
                      change({ street: event.currentTarget.value })
                    }
                  />
                </label>
              ))}
            {/* State first: it decides the city list (owner, 2026-12-26). */}
            <label className="family-field">
              {t('State', '州')}
              <select
                name="state"
                autoComplete="section-daycare address-level1"
                value={draft.state}
                disabled={saving}
                onChange={(event) => {
                  const state = event.currentTarget.value;
                  // Keep a city the new state also lists, or one typed in.
                  const city = cityTyped
                    ? draft.city
                    : (listedCity(state, draft.city) ?? '');
                  change({ state, city });
                }}
              >
                <option value="">{t('Choose a state', '选择州')}</option>
                {draft.state && !usStateCode(draft.state) && (
                  <option value={draft.state}>
                    {t(`${draft.state} (as saved)`, `${draft.state}（已保存）`)}
                  </option>
                )}
                {usStates.map(({ code, name }) => (
                  <option key={code} value={code}>
                    {code} · {name}
                  </option>
                ))}
              </select>
            </label>
            <label className="family-field">
              {t('City', '城市')}
              <select
                name="city-choice"
                value={cityTyped ? otherCity : draft.city}
                disabled={saving || !draft.state}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  const typed = value === otherCity;
                  setCityTyped(typed);
                  change({ city: typed ? '' : value });
                }}
              >
                <option value="">
                  {draft.state
                    ? t('Choose a city', '选择城市')
                    : t('Choose the state first', '请先选择州')}
                </option>
                {usStateCities(draft.state).map((city) => (
                  <option key={city} value={city}>
                    {city}
                  </option>
                ))}
                <option value={otherCity}>
                  {t('Other (type it)', '其他（手动填写）')}
                </option>
              </select>
            </label>
            {fields
              .filter(({ field }) => field === 'postalCode')
              .map(({ field, label, autoComplete }) => (
                <label key={field} className="family-field">
                  {label}
                  <input
                    name={field}
                    type="text"
                    inputMode="numeric"
                    autoComplete={`section-daycare ${autoComplete}`}
                    maxLength={10}
                    value={draft[field]}
                    disabled={saving}
                    onChange={(event) =>
                      change({ postalCode: event.currentTarget.value })
                    }
                  />
                </label>
              ))}
            {cityTyped && (
              <label className="family-field school-address-city">
                {t('City name', '城市名称')}
                <input
                  name="city"
                  type="text"
                  autoComplete="section-daycare address-level2"
                  maxLength={100}
                  value={draft.city}
                  disabled={saving}
                  autoFocus={draft.city === ''}
                  onChange={(event) =>
                    change({ city: event.currentTarget.value })
                  }
                />
              </label>
            )}
          </div>
          {address && (
            <div className="school-address-map">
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
              'Optional: copy the coordinates after checking the address in Google Maps.',
              '可选：在 Google Maps 核对地址后复制经纬度。',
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
              <div className="school-address-details">
                <address className="school-address">{location.address}</address>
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
              </div>
              {location.mapConfirmed && location.coordinates && (
                <p className="pickup-status school-address-coordinates">
                  {t('Map checked by an administrator', '管理员已在地图上核对')}
                  {' · '}
                  {t('Latitude', '纬度')}: {location.coordinates.latitude}
                  {' · '}
                  {t('Longitude', '经度')}: {location.coordinates.longitude}
                </p>
              )}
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
