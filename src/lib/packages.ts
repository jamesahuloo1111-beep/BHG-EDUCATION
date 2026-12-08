import type { Course, CourseCategory, LevelTrack, ShsProgramme } from '../types/lms.ts';

export interface TuitionPackage {
  id: 'core-only' | 'core-plus-1' | 'core-plus-2' | 'core-plus-3' | 'core-plus-4' | 'core-plus-5';
  name: string;
  shortLabel: string;
  electivesCount: number;
  priceGhs: number;
  billingCycle: 'per month';
  summary: string;
  includesCore: boolean;
}

export const TUITION_PACKAGES: TuitionPackage[] = [
  {
    id: 'core-only',
    name: 'Core Subjects Only',
    shortLabel: 'Core Only',
    electivesCount: 0,
    priceGhs: 400,
    billingCycle: 'per month',
    summary: 'Core academic tuition (Mathematics, English Language, Integrated Science & Core Foundations).',
    includesCore: true,
  },
  {
    id: 'core-plus-1',
    name: 'Core Subject + 1 Elective',
    shortLabel: 'Core + 1 Elective',
    electivesCount: 1,
    priceGhs: 500,
    billingCycle: 'per month',
    summary: 'Full Core subject tuition paired with 1 elective subject of your choice.',
    includesCore: true,
  },
  {
    id: 'core-plus-2',
    name: 'Core Subject + 2 Electives',
    shortLabel: 'Core + 2 Electives',
    electivesCount: 2,
    priceGhs: 550,
    billingCycle: 'per month',
    summary: 'Full Core subject tuition paired with any 2 elective subjects.',
    includesCore: true,
  },
  {
    id: 'core-plus-3',
    name: 'Core Subject + 3 Electives',
    shortLabel: 'Core + 3 Electives',
    electivesCount: 3,
    priceGhs: 600,
    billingCycle: 'per month',
    summary: 'Full Core subject tuition paired with any 3 elective subjects.',
    includesCore: true,
  },
  {
    id: 'core-plus-4',
    name: 'Core Subject + 4 Electives',
    shortLabel: 'Core + 4 Electives',
    electivesCount: 4,
    priceGhs: 650,
    billingCycle: 'per month',
    summary: 'Full Core subject tuition paired with any 4 elective subjects.',
    includesCore: true,
  },
  {
    id: 'core-plus-5',
    name: 'All Electives (Core + 5 Electives)',
    shortLabel: 'All Electives',
    electivesCount: 5,
    priceGhs: 700,
    billingCycle: 'per month',
    summary: 'Complete Core subjects and all 5 elective subjects with full live & recorded access.',
    includesCore: true,
  },
];

export const SHS_PROGRAMMES: ShsProgramme[] = ['Science', 'Business', 'General Arts'];

export const TRACK_CURRICULUM: Record<
  LevelTrack,
  {
    label: string;
    shortDescription: string;
    core: string[];
    electives: string[];
    shsProgrammes?: Record<ShsProgramme, string[]>;
  }
> = {
  'Upper Primary': {
    label: 'Upper Primary (Basic 4–6)',
    shortDescription: 'Foundational numeracy, literacy, science, and early ICT & creative electives.',
    core: ['Mathematics', 'English Language', 'Integrated Science', 'Our World Our People'],
    electives: [
      'Computing & ICT',
      'Creative Arts & Design',
      'French',
      'Religious & Moral Education (R.M.E)',
      'Ghanaian Language',
    ],
  },
  'JHS / BECE': {
    label: 'JHS / BECE Candidates',
    shortDescription: 'Complete Junior High School core subjects and BECE electives.',
    core: ['Core Mathematics', 'English Language', 'Integrated Science', 'Social Studies'],
    electives: [
      'Computing & ICT',
      'Career Technology',
      'Religious & Moral Education (R.M.E)',
      'French',
      'Creative Arts & Design',
      'Ghanaian Language',
    ],
  },
  'SHS / WASSCE': {
    label: 'SHS / WAEC (WASSCE)',
    shortDescription: 'Senior High School core subjects with General Science, Business, and General Arts electives.',
    core: ['English Language', 'Core Mathematics', 'Social Studies', 'General Science'],
    electives: [
      'Elective Mathematics',
      'Physics',
      'Chemistry',
      'Biology',
      'Geography',
      'ICT / Computing',
      'General Agriculture',
      'Financial Accounting',
      'Business Management',
      'Economics',
      'Cost Accounting',
      'Clerical Office Duties',
      'Typewriting',
      'Literature-in-English',
      'Christian Religious Studies (CRS)',
      'Government',
      'History',
      'French',
      'Arabic',
      'Islamic Religious Studies',
      'Ghanaian Languages',
    ],
    shsProgrammes: {
      Science: [
        'Physics',
        'Chemistry',
        'Biology',
        'Elective Mathematics',
        'Geography',
        'ICT / Computing',
        'General Agriculture',
      ],
      Business: [
        'Business Management',
        'Accounting / Financial Accounting',
        'Cost Accounting',
        'Economics',
        'Elective Mathematics',
        'ICT / Computing',
        'Clerical Office Duties',
        'Typewriting',
      ],
      'General Arts': [
        'Geography',
        'Literature-in-English',
        'Christian Religious Studies (CRS)',
        'Government',
        'History',
        'Economics',
        'French',
        'Arabic',
        'Islamic Religious Studies',
        'Ghanaian Languages',
        'Elective Mathematics',
        'ICT / Computing',
      ],
    },
  },
};

export const ELECTIVE_SUBJECT_OPTIONS: string[] = Array.from(
  new Set([
    ...TRACK_CURRICULUM['Upper Primary'].electives,
    ...TRACK_CURRICULUM['JHS / BECE'].electives,
    ...TRACK_CURRICULUM['SHS / WASSCE'].electives,
  ])
);

export function resolveUserTrack(gradeLevel?: string): LevelTrack {
  const normalized = (gradeLevel || '').toLowerCase();
  if (normalized.includes('upper primary') || normalized.includes('basic')) {
    return 'Upper Primary';
  }
  if (normalized.includes('shs') || normalized.includes('wassce') || normalized.includes('waec')) {
    return 'SHS / WASSCE';
  }
  return 'JHS / BECE';
}

export function getElectivesForTrack(track: LevelTrack, programme?: ShsProgramme | 'All'): string[] {
  if (track === 'SHS / WASSCE') {
    const programmes = TRACK_CURRICULUM['SHS / WASSCE'].shsProgrammes!;
    if (programme && programme !== 'All' && programmes[programme]) {
      return programmes[programme];
    }
    return Array.from(
      new Set([...programmes.Science, ...programmes.Business, ...programmes['General Arts']])
    );
  }
  return TRACK_CURRICULUM[track].electives;
}

export function getCourseCategory(course: Pick<Course, 'id' | 'subject' | 'title' | 'category'>): CourseCategory {
  if (course.category === 'core' || course.category === 'elective') {
    return course.category;
  }
  const text = `${course.id} ${course.subject} ${course.title}`.toLowerCase();
  if (
    text.includes('elective') ||
    text.includes('computing') ||
    text.includes('ict') ||
    text.includes('accounting') ||
    text.includes('business') ||
    text.includes('economics') ||
    text.includes('literature') ||
    text.includes('geography') ||
    text.includes('government') ||
    text.includes('career') ||
    text.includes('creative') ||
    text.includes('french') ||
    text.includes('physics') ||
    text.includes('chemistry') ||
    text.includes('biology')
  ) {
    return 'elective';
  }
  return 'core';
}

export function getPackageById(id: string): TuitionPackage | undefined {
  return TUITION_PACKAGES.find((p) => p.id === id);
}
