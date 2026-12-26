import { useEffect, useId, useRef } from 'react';
import { useLocale } from '../../app/locale';
import {
  guardianRelationships,
  maxChineseRelationshipNoteLength,
  maxRelationshipNoteLength,
  relationshipLabels,
  relationshipNoteFits,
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
  const hintId = useId();
  const note = value?.relationshipNote ?? '';
  const tooLong = current === 'other' && !relationshipNoteFits(note);
  const noteInput = useRef<HTMLInputElement>(null);
  const limitText = t(
    `Up to ${maxChineseRelationshipNoteLength} Chinese characters or ${maxRelationshipNoteLength} English letters, for example "Christopher's uncle".`,
    `中文最多 ${maxChineseRelationshipNoteLength} 个字（例如「欧阳娜娜姑姑」），英文最多 ${maxRelationshipNoteLength} 个字母（例如 Christopher's uncle）。`,
  );
  // Text is not cut while typing, so Chinese input methods keep working;
  // an over-long note blocks the form instead.
  useEffect(() => {
    noteInput.current?.setCustomValidity(tooLong ? limitText : '');
  }, [tooLong, limitText]);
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
            ref={noteInput}
            aria-describedby={hintId}
            aria-invalid={tooLong || undefined}
            value={note}
            disabled={disabled}
            onChange={(event) =>
              onChange({
                relationship: 'other',
                relationshipNote: event.currentTarget.value,
              })
            }
          />
          <small
            id={hintId}
            className="relationship-note-hint"
            data-invalid={tooLong || undefined}
          >
            {limitText}
          </small>
        </label>
      )}
    </>
  );
}
