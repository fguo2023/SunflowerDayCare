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
};

export type DirectoryDetails = TeacherDetails | ParentDetails | StudentDetails;
export type DirectoryEntry = DirectoryDetails & { id: string; active: boolean };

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
    {
      id: 'demo-parent',
      role: 'parent',
      name: 'Jordan Lane',
      email: 'family@example.test',
      active: true,
    },
    ...students.map(({ id, firstName, lastName, classroom }) => ({
      id,
      role: 'student' as const,
      firstName,
      lastName,
      classroom,
      active: true,
    })),
  ];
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
  if (!existing) return [...directory, { ...details, id, active: true }];
  if (existing.role !== details.role) return directory;
  return directory.map((entry) =>
    entry.id === id ? { ...details, id, active: entry.active } : entry,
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
