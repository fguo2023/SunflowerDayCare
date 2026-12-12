export type DirectoryRole = 'teacher' | 'parent' | 'student';

type TeacherDetails = {
  role: 'teacher';
  name: string;
};

type ParentDetails = {
  role: 'parent';
  name: string;
  email: string;
};

type StudentDetails = {
  role: 'student';
  firstName: string;
  lastName: string;
  classroom: string;
  guardianIds?: string[];
};

export type DirectoryDetails = TeacherDetails | ParentDetails | StudentDetails;
export type DirectoryEntry = DirectoryDetails & { id: string; active: boolean };

export const demoParents = {
  first: {
    id: 'demo-parent',
    name: 'Jordan Lane',
    email: 'family@example.test',
  },
  second: {
    id: 'demo-parent-2',
    name: 'Taylor Oak',
    email: 'oak@example.test',
  },
  third: {
    id: 'demo-parent-3',
    name: 'Alex Chen',
    email: 'chen@example.test',
  },
};

const demoStudentGuardians: Record<string, string[]> = {
  avery: [demoParents.first.id, demoParents.second.id, demoParents.third.id],
  river: [demoParents.first.id],
  blair: [demoParents.second.id],
  finley: [demoParents.third.id],
  harper: [demoParents.third.id],
};

export function createDemoDirectory(
  students: (Omit<StudentDetails, 'role'> & { id: string })[],
): DirectoryEntry[] {
  return [
    {
      id: 'demo-teacher',
      role: 'teacher',
      name: 'Jamie Rivera',
      active: true,
    },
    ...Object.values(demoParents).map((parent) => ({
      ...parent,
      role: 'parent' as const,
      active: true,
    })),
    ...students.map(({ id, firstName, lastName, classroom }) => ({
      id,
      role: 'student' as const,
      firstName,
      lastName,
      classroom,
      guardianIds: demoStudentGuardians[id] ?? [],
      active: true,
    })),
  ];
}

export function authorizedDemoStudentIds(
  directory: DirectoryEntry[],
  guardianId: string,
) {
  if (
    !directory.some(
      ({ id, role, active }) =>
        id === guardianId && role === 'parent' && active,
    )
  ) {
    return new Set<string>();
  }

  return new Set(
    directory.flatMap((entry) =>
      entry.role === 'student' &&
      entry.active &&
      entry.guardianIds?.includes(guardianId)
        ? [entry.id]
        : [],
    ),
  );
}

export function directoryName(entry: DirectoryDetails) {
  return entry.role === 'student'
    ? [entry.firstName, entry.lastName].filter(Boolean).join(' ')
    : entry.name;
}

export function saveDirectoryEntry(
  directory: DirectoryEntry[],
  id: string,
  details: DirectoryDetails,
) {
  const existing = directory.find((entry) => entry.id === id);
  if (existing && existing.role !== details.role) return directory;
  const guardianIds =
    details.role === 'student' ? details.guardianIds : undefined;
  const record =
    details.role === 'student' && guardianIds
      ? {
          ...details,
          guardianIds: directory.flatMap((entry) =>
            entry.role === 'parent' && guardianIds.includes(entry.id)
              ? [entry.id]
              : [],
          ),
        }
      : details;
  if (!existing) return [...directory, { ...record, id, active: true }];
  return directory.map((entry) =>
    entry.id === id ? { ...record, id, active: entry.active } : entry,
  );
}

export function updateDirectoryStatus(
  directory: DirectoryEntry[],
  id: string,
  active: boolean,
) {
  return directory.map((entry) =>
    entry.id === id && entry.active !== active ? { ...entry, active } : entry,
  );
}
