import { expect, test } from 'vitest';
import {
  parseRelationship,
  relationshipComplete,
  relationshipFields,
  relationshipLabel,
} from '../../src/features/pickup/guardianRelationship';

const zh = (text: readonly [string, string]) => text[1];

test('stored relationships read back; unknown or legacy ones read as parent', () => {
  expect(parseRelationship({ relationship: 'mother' })).toEqual({
    relationship: 'mother',
    relationshipNote: '',
  });
  expect(parseRelationship({})).toEqual({
    relationship: 'guardian',
    relationshipNote: '',
  });
  expect(parseRelationship({ relationship: 'boss' }).relationship).toBe(
    'guardian',
  );
  expect(
    parseRelationship({ relationship: 'other', relationshipNote: ' ' })
      .relationship,
  ).toBe('guardian');
});

test('labels use the note for other and the fixed name otherwise', () => {
  expect(
    relationshipLabel({ relationship: 'mother', relationshipNote: '' }, zh),
  ).toBe('妈妈');
  expect(
    relationshipLabel(
      { relationship: 'maternal-grandmother', relationshipNote: '' },
      zh,
    ),
  ).toBe('外婆');
  expect(
    relationshipLabel({ relationship: 'other', relationshipNote: '姑姑' }, zh),
  ).toBe('姑姑');
  expect(
    relationshipLabel({ relationship: 'guardian', relationshipNote: '' }, zh),
  ).toBe('家长');
});

test('only other keeps a note, trimmed to 20 characters', () => {
  expect(
    relationshipFields({ relationship: 'father', relationshipNote: 'x' }),
  ).toEqual({
    relationship: 'father',
    relationshipNote: '',
  });
  expect(
    relationshipFields({
      relationship: 'other',
      relationshipNote: ` ${'a'.repeat(30)} `,
    }).relationshipNote,
  ).toHaveLength(20);
  expect(
    relationshipComplete({ relationship: 'other', relationshipNote: ' ' }),
  ).toBe(false);
  expect(
    relationshipComplete({ relationship: 'mother', relationshipNote: '' }),
  ).toBe(true);
});
