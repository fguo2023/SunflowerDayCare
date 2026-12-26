import { useLocale } from '../../app/locale';
import {
  guardianRelationships,
  maxRelationshipNoteLength,
  relationshipLabels,
  type GuardianRelationship,
  type RelationshipChoice,
} from './guardianRelationship';

/** Choose a relationship to the child; "Other" asks for a short note. */
export function RelationshipFields({
  value,
  onChange,
  disabled = false,
  label,
}: {
  value: RelationshipChoice | undefined;
  onChange: (value: RelationshipChoice) => void;
  disabled?: boolean;
  label?: string;
}) {
  const { t, localize } = useLocale();
  const current = value?.relationship;
  return (
    <>
      <label className="family-field">
        {label ?? t('Relationship to the child', '与孩子的关系')}
        <select
          name="relationship"
          required
          value={current === 'guardian' || current === undefined ? '' : current}
          disabled={disabled}
          onChange={(event) =>
            onChange({
              relationship: event.currentTarget.value as GuardianRelationship,
              relationshipNote: value?.relationshipNote ?? '',
            })
          }
        >
          <option value="" disabled>
            {t('Choose', '请选择')}
          </option>
          {guardianRelationships.map((relationship) => (
            <option key={relationship} value={relationship}>
              {localize(relationshipLabels[relationship])}
            </option>
          ))}
        </select>
      </label>
      {current === 'other' && (
        <label className="family-field">
          {t('Relationship (for example, aunt)', '关系（例如：姑姑、阿姨）')}
          <input
            name="relationshipNote"
            required
            maxLength={maxRelationshipNoteLength}
            value={value?.relationshipNote ?? ''}
            disabled={disabled}
            onChange={(event) =>
              onChange({
                relationship: 'other',
                relationshipNote: event.currentTarget.value,
              })
            }
          />
        </label>
      )}
    </>
  );
}
