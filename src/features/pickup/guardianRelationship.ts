/**
 * How a parent account is related to a child (owner, 2026-12-25). The
 * parent states it when applying; the administrator confirms or changes it
 * for each linked child. Staff see it, with the parent's name, when that
 * account reports an arrival; the classroom display shows the relationship
 * only. It is never proof of a handoff: staff still verify the adult in
 * person.
 */
export const guardianRelationships = [
  'mother',
  'father',
  'paternal-grandmother',
  'paternal-grandfather',
  'maternal-grandmother',
  'maternal-grandfather',
  'other',
] as const;
export type GuardianRelationship = (typeof guardianRelationships)[number];
/** Links made before relationships existed read as "parent". */
export type StoredRelationship = GuardianRelationship | 'guardian';
/** "Other" notes: Chinese is denser, so its limit is shorter. */
export const maxRelationshipNoteLength = 20;
export const maxChineseRelationshipNoteLength = 6;
const chinese = /\p{Script=Han}/u;

export function relationshipNoteLimit(note: string) {
  return chinese.test(note)
    ? maxChineseRelationshipNoteLength
    : maxRelationshipNoteLength;
}

/** Whether a trimmed note fits its limit, counting whole characters. */
export function relationshipNoteFits(note: string) {
  const trimmed = note.trim();
  return Array.from(trimmed).length <= relationshipNoteLimit(trimmed);
}

/** Cuts a note to its limit, counting whole characters. */
export function limitRelationshipNote(note: string) {
  const characters = Array.from(note);
  return characters.slice(0, relationshipNoteLimit(note)).join('');
}

export type RelationshipChoice = {
  relationship: StoredRelationship;
  /** Only for "other": the relationship in the parent's words. */
  relationshipNote: string;
};

export const legacyRelationship: RelationshipChoice = {
  relationship: 'guardian',
  relationshipNote: '',
};

export const relationshipLabels: Record<
  StoredRelationship,
  readonly [string, string]
> = {
  mother: ['Mother', '妈妈'],
  father: ['Father', '爸爸'],
  'paternal-grandmother': ['Grandmother (father’s side)', '奶奶'],
  'paternal-grandfather': ['Grandfather (father’s side)', '爷爷'],
  'maternal-grandmother': ['Grandmother (mother’s side)', '外婆'],
  'maternal-grandfather': ['Grandfather (mother’s side)', '外公'],
  other: ['Other', '其他'],
  guardian: ['Parent', '家长'],
};

const stored = [...guardianRelationships, 'guardian'] as readonly string[];

/** Reads a stored relationship; anything unknown reads as "parent". */
export function parseRelationship(data: {
  relationship?: unknown;
  relationshipNote?: unknown;
}): RelationshipChoice {
  if (
    typeof data.relationship !== 'string' ||
    !stored.includes(data.relationship)
  )
    return legacyRelationship;
  const relationship = data.relationship as StoredRelationship;
  const note =
    relationship === 'other' && typeof data.relationshipNote === 'string'
      ? data.relationshipNote.trim()
      : '';
  return relationship === 'other' && !note
    ? legacyRelationship
    : { relationship, relationshipNote: note };
}

/** What is written: the note only for "other", trimmed. */
export function relationshipFields(choice: RelationshipChoice) {
  return {
    relationship: choice.relationship,
    relationshipNote:
      choice.relationship === 'other'
        ? limitRelationshipNote(choice.relationshipNote.trim())
        : '',
  };
}

export function relationshipComplete(choice: RelationshipChoice) {
  return (
    choice.relationship !== 'other' ||
    (choice.relationshipNote.trim() !== '' &&
      relationshipNoteFits(choice.relationshipNote))
  );
}

export function relationshipLabel(
  choice: RelationshipChoice,
  localize: (text: readonly [string, string]) => string,
) {
  return choice.relationship === 'other' && choice.relationshipNote
    ? choice.relationshipNote
    : localize(relationshipLabels[choice.relationship]);
}
