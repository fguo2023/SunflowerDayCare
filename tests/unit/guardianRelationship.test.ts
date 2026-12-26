import { expect, test } from 'vitest';
import {
  parseRelationship,
  relationshipComplete,
  relationshipFields,
  relationshipLabel,
  relationshipNoteFits,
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

test('only other keeps a note, cut to its limit', () => {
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

test('a Chinese note fits 6 characters; an English one fits 20', () => {
  expect(relationshipNoteFits('欧阳娜娜姑姑')).toBe(true);
  expect(relationshipNoteFits('欧阳娜娜的姑姑')).toBe(false);
  expect(relationshipNoteFits(" Christopher's uncle ")).toBe(true);
  expect(relationshipNoteFits('a'.repeat(21))).toBe(false);
  // Any Chinese character applies the shorter limit.
  expect(relationshipNoteFits('Amy 姑姑 aunt')).toBe(false);
  expect(
    relationshipFields({
      relationship: 'other',
      relationshipNote: '欧阳娜娜的姑姑',
    }).relationshipNote,
  ).toBe('欧阳娜娜的姑');
  expect(
    relationshipComplete({
      relationship: 'other',
      relationshipNote: '欧阳娜娜的姑姑',
    }),
  ).toBe(false);
});
