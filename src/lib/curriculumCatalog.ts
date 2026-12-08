import type { Course, LevelTrack, PublicUser, ShsProgramme, TeacherAssignedSubject } from '../types/lms.ts';
import { getCourseCategory } from './packages.ts';

export type AcademicCategoryKey =
  | 'upper_primary_all'
  | 'jhs_core'
  | 'jhs_other'
  | 'shs_core'
  | 'shs_elective';

export type ShsProgrammeKey = 'General Science Programme' | 'General Arts Programme' | 'Business Programme';

export type BusinessOptionKey = 'All Business Subjects' | 'Accounting Option' | 'Secretarial Option';

export interface OrganizedSubjectOption {
  subjectName: string;
  level: LevelTrack;
  categoryLabel: string;
  programmeLabel?: string;
  businessOption?: string;
  linkedCourseId: string;
  courseTitle?: string;
}

export const LEVEL_META: Record<
  LevelTrack,
  {
    shortLabel: string;
    sectionHeading: string;
    classes: string[];
    description: string;
  }
> = {
  'Upper Primary': {
    shortLabel: 'Upper Primary',
    sectionHeading: 'UPPER PRIMARY – BASIC 4, BASIC 5 AND BASIC 6',
    classes: ['Basic 4', 'Basic 5', 'Basic 6'],
    description: 'Primary numeracy, literacy, science, civic, and creative skills.',
  },
  'JHS / BECE': {
    shortLabel: 'Junior High School (JHS)',
    sectionHeading: 'JUNIOR HIGH SCHOOL – JHS 1, JHS 2 AND JHS 3',
    classes: ['JHS 1', 'JHS 2', 'JHS 3 (BECE)'],
    description: 'Divided cleanly into JHS Core Subjects and JHS Other Subjects.',
  },
  'SHS / WASSCE': {
    shortLabel: 'Senior High School (SHS) / WASSCE',
    sectionHeading: 'SHS / WASSCE SUBJECTS',
    classes: ['SHS 1', 'SHS 2', 'SHS 3 (WASSCE)'],
    description: 'Separated into WASSCE Core Subjects and WASSCE Elective Programmes.',
  },
};

export const UPPER_PRIMARY_SUBJECTS: Array<{ name: string; defaultCourseId: string }> = [
  { name: 'English Language', defaultCourseId: 'upper-primary-foundations' },
  { name: 'Mathematics', defaultCourseId: 'upper-primary-foundations' },
  { name: 'Science', defaultCourseId: 'upper-primary-science-owop' },
  { name: 'Ghanaian Language', defaultCourseId: 'upper-primary-creative-french' },
  { name: 'History', defaultCourseId: 'upper-primary-science-owop' },
  { name: 'Creative Arts', defaultCourseId: 'upper-primary-creative-french' },
  { name: 'Religious and Moral Education (RME)', defaultCourseId: 'upper-primary-creative-french' },
  { name: 'Computing', defaultCourseId: 'computing-digital-literacy' },
  { name: 'Physical Education', defaultCourseId: 'upper-primary-foundations' },
  { name: 'Our World Our People (OWOP)', defaultCourseId: 'upper-primary-science-owop' },
];

export const JHS_CORE_SUBJECTS: Array<{ name: string; defaultCourseId: string }> = [
  { name: 'English Language', defaultCourseId: 'bece-english-mastery' },
  { name: 'Mathematics', defaultCourseId: 'bece-core-math' },
  { name: 'Science', defaultCourseId: 'bece-integrated-science' },
  { name: 'Social Studies', defaultCourseId: 'bece-social-studies' },
];

export const JHS_OTHER_SUBJECTS: Array<{ name: string; defaultCourseId: string }> = [
  { name: 'French', defaultCourseId: 'bece-career-tech-rme' },
  { name: 'Ghanaian Language', defaultCourseId: 'bece-english-mastery' },
  { name: 'Religious and Moral Education (RME)', defaultCourseId: 'bece-career-tech-rme' },
  { name: 'Computing', defaultCourseId: 'bece-computing-ict' },
  { name: 'Creative Arts and Design', defaultCourseId: 'bece-career-tech-rme' },
  { name: 'Career Technology', defaultCourseId: 'bece-career-tech-rme' },
  { name: 'Physical Education and Health', defaultCourseId: 'bece-integrated-science' },
  { name: 'Arabic', defaultCourseId: 'bece-career-tech-rme' },
];

export const WASSCE_CORE_SUBJECTS: Array<{ name: string; defaultCourseId: string }> = [
  { name: 'English Language', defaultCourseId: 'wassce-core-math-english' },
  { name: 'Core Mathematics', defaultCourseId: 'wassce-core-math-english' },
  { name: 'Social Studies', defaultCourseId: 'wassce-core-science-social' },
  { name: 'General Science', defaultCourseId: 'wassce-core-science-social' },
];

export const SHS_GENERAL_SCIENCE_ELECTIVES: Array<{ name: string; defaultCourseId: string }> = [
  { name: 'Physics', defaultCourseId: 'wassce-science-electives' },
  { name: 'Chemistry', defaultCourseId: 'wassce-science-electives' },
  { name: 'Biology', defaultCourseId: 'wassce-science-electives' },
  { name: 'Elective Mathematics', defaultCourseId: 'wassce-elective-math' },
  { name: 'Geography', defaultCourseId: 'wassce-science-electives' },
  { name: 'ICT / Computing', defaultCourseId: 'wassce-science-electives' },
  { name: 'General Agriculture', defaultCourseId: 'wassce-science-electives' },
];

export const SHS_GENERAL_ARTS_ELECTIVES: Array<{ name: string; defaultCourseId: string }> = [
  { name: 'Geography', defaultCourseId: 'wassce-general-arts-electives' },
  { name: 'Literature-in-English', defaultCourseId: 'wassce-general-arts-electives' },
  { name: 'Christian Religious Studies (CRS)', defaultCourseId: 'wassce-general-arts-electives' },
  { name: 'Government', defaultCourseId: 'wassce-general-arts-electives' },
  { name: 'History', defaultCourseId: 'wassce-general-arts-electives' },
  { name: 'Economics', defaultCourseId: 'wassce-general-arts-electives' },
  { name: 'French', defaultCourseId: 'wassce-general-arts-electives' },
  { name: 'Arabic', defaultCourseId: 'wassce-general-arts-electives' },
  { name: 'Islamic Religious Studies', defaultCourseId: 'wassce-general-arts-electives' },
  { name: 'Ghanaian Languages', defaultCourseId: 'wassce-general-arts-electives' },
  { name: 'Elective Mathematics', defaultCourseId: 'wassce-elective-math' },
  { name: 'ICT / Computing', defaultCourseId: 'wassce-general-arts-electives' },
];

export const SHS_BUSINESS_ELECTIVES: Array<{
  name: string;
  defaultCourseId: string;
  option: 'Accounting Option' | 'Secretarial Option' | 'Both';
}> = [
  { name: 'Business Management', defaultCourseId: 'wassce-business-electives', option: 'Both' },
  { name: 'Accounting / Financial Accounting', defaultCourseId: 'wassce-business-electives', option: 'Accounting Option' },
  { name: 'Cost Accounting', defaultCourseId: 'wassce-business-electives', option: 'Accounting Option' },
  { name: 'Economics', defaultCourseId: 'wassce-business-electives', option: 'Both' },
  { name: 'Elective Mathematics', defaultCourseId: 'wassce-elective-math', option: 'Accounting Option' },
  { name: 'ICT / Computing', defaultCourseId: 'wassce-business-electives', option: 'Both' },
  { name: 'Clerical Office Duties', defaultCourseId: 'wassce-business-electives', option: 'Secretarial Option' },
  { name: 'Typewriting', defaultCourseId: 'wassce-business-electives', option: 'Secretarial Option' },
];

const SEEDED_DEFAULT_COURSE_IDS = new Set([
  'bece-core-math',
  'bece-integrated-science',
  'bece-english-mastery',
  'computing-digital-literacy',
  'wassce-elective-math',
  'upper-primary-foundations',
  'upper-primary-science-owop',
  'upper-primary-creative-french',
  'bece-social-studies',
  'bece-computing-ict',
  'bece-career-tech-rme',
  'wassce-core-math-english',
  'wassce-core-science-social',
  'wassce-science-electives',
  'wassce-business-electives',
  'wassce-general-arts-electives',
]);

function mapShsProgrammeKeyToCourseProgramme(programme: ShsProgrammeKey): ShsProgramme {
  if (programme === 'General Science Programme') return 'Science';
  if (programme === 'Business Programme') return 'Business';
  return 'General Arts';
}

function resolveCourseForSubject(
  courses: Course[],
  level: LevelTrack,
  subjectName: string,
  defaultCourseId: string,
  programme?: ShsProgrammeKey
): Course | undefined {
  const levelCourses = courses.filter((c) => c.level === level);
  const targetLower = subjectName.toLowerCase();

  const exact = levelCourses.find((c) => {
    const cSubj = (c.subjectName || c.subject).toLowerCase();
    const cTitle = c.title.toLowerCase();
    if (programme) {
      const mappedProg = mapShsProgrammeKeyToCourseProgramme(programme);
      if (c.shsProgramme && c.shsProgramme !== mappedProg) return false;
    }
    return cSubj === targetLower || cTitle.includes(targetLower);
  });
  if (exact) return exact;

  const mappedDefault = levelCourses.find((c) => c.id === defaultCourseId);
  if (mappedDefault) return mappedDefault;

  return levelCourses[0];
}

export function getOrganizedSubjects(params: {
  courses: Course[];
  level: LevelTrack;
  category: AcademicCategoryKey;
  programme?: ShsProgrammeKey;
  businessOption?: BusinessOptionKey;
}): OrganizedSubjectOption[] {
  const { courses, level, category, programme = 'General Science Programme', businessOption = 'All Business Subjects' } =
    params;

  const list: OrganizedSubjectOption[] = [];
  const seenNames = new Set<string>();

  const appendCustomCourses = (
    filterFn: (c: Course) => boolean,
    categoryLabel: string,
    programmeLabel?: string
  ) => {
    for (const c of courses) {
      if (c.level !== level) continue;
      if (SEEDED_DEFAULT_COURSE_IDS.has(c.id)) continue;
      if (!filterFn(c)) continue;
      const name = c.subjectName || c.subject || c.title;
      const key = name.toLowerCase();
      if (seenNames.has(key)) continue;
      seenNames.add(key);
      list.push({
        subjectName: name,
        level,
        categoryLabel,
        programmeLabel,
        linkedCourseId: c.id,
        courseTitle: c.title,
      });
    }
  };

  if (level === 'Upper Primary') {
    for (const item of UPPER_PRIMARY_SUBJECTS) {
      const course = resolveCourseForSubject(courses, level, item.name, item.defaultCourseId);
      if (!course) continue;
      seenNames.add(item.name.toLowerCase());
      list.push({
        subjectName: item.name,
        level,
        categoryLabel: 'Upper Primary Subjects',
        linkedCourseId: course.id,
        courseTitle: course.title,
      });
    }
    appendCustomCourses(() => true, 'Upper Primary Subjects');
    return list;
  }

  if (level === 'JHS / BECE') {
    if (category === 'jhs_core') {
      for (const item of JHS_CORE_SUBJECTS) {
        const course = resolveCourseForSubject(courses, level, item.name, item.defaultCourseId);
        if (!course) continue;
        seenNames.add(item.name.toLowerCase());
        list.push({
          subjectName: item.name,
          level,
          categoryLabel: 'JHS Core Subjects',
          linkedCourseId: course.id,
          courseTitle: course.title,
        });
      }
      appendCustomCourses((c) => getCourseCategory(c) === 'core', 'JHS Core Subjects');
    } else {
      for (const item of JHS_OTHER_SUBJECTS) {
        const course = resolveCourseForSubject(courses, level, item.name, item.defaultCourseId);
        if (!course) continue;
        seenNames.add(item.name.toLowerCase());
        list.push({
          subjectName: item.name,
          level,
          categoryLabel: 'JHS Other Subjects',
          linkedCourseId: course.id,
          courseTitle: course.title,
        });
      }
      appendCustomCourses((c) => getCourseCategory(c) !== 'core', 'JHS Other Subjects');
    }
    return list;
  }

  if (category === 'shs_core') {
    for (const item of WASSCE_CORE_SUBJECTS) {
      const course = resolveCourseForSubject(courses, level, item.name, item.defaultCourseId);
      if (!course) continue;
      seenNames.add(item.name.toLowerCase());
      list.push({
        subjectName: item.name,
        level,
        categoryLabel: 'WASSCE Core Subjects',
        linkedCourseId: course.id,
        courseTitle: course.title,
      });
    }
    appendCustomCourses((c) => getCourseCategory(c) === 'core', 'WASSCE Core Subjects');
    return list;
  }

  const mappedProg = mapShsProgrammeKeyToCourseProgramme(programme);

  if (programme === 'General Science Programme') {
    for (const item of SHS_GENERAL_SCIENCE_ELECTIVES) {
      const course = resolveCourseForSubject(courses, level, item.name, item.defaultCourseId, programme);
      if (!course) continue;
      seenNames.add(item.name.toLowerCase());
      list.push({
        subjectName: item.name,
        level,
        categoryLabel: 'WASSCE Elective Subjects',
        programmeLabel: programme,
        linkedCourseId: course.id,
        courseTitle: course.title,
      });
    }
    appendCustomCourses(
      (c) => getCourseCategory(c) === 'elective' && (c.shsProgramme === mappedProg || !c.shsProgramme),
      'WASSCE Elective Subjects',
      programme
    );
    return list;
  }

  if (programme === 'General Arts Programme') {
    for (const item of SHS_GENERAL_ARTS_ELECTIVES) {
      const course = resolveCourseForSubject(courses, level, item.name, item.defaultCourseId, programme);
      if (!course) continue;
      seenNames.add(item.name.toLowerCase());
      list.push({
        subjectName: item.name,
        level,
        categoryLabel: 'WASSCE Elective Subjects',
        programmeLabel: programme,
        linkedCourseId: course.id,
        courseTitle: course.title,
      });
    }
    appendCustomCourses(
      (c) => getCourseCategory(c) === 'elective' && c.shsProgramme === mappedProg,
      'WASSCE Elective Subjects',
      programme
    );
    return list;
  }

  for (const item of SHS_BUSINESS_ELECTIVES) {
    if (
      businessOption !== 'All Business Subjects' &&
      item.option !== 'Both' &&
      item.option !== businessOption
    ) {
      continue;
    }
    const course = resolveCourseForSubject(courses, level, item.name, item.defaultCourseId, programme);
    if (!course) continue;
    seenNames.add(item.name.toLowerCase());
    list.push({
      subjectName: item.name,
      level,
      categoryLabel: 'WASSCE Elective Subjects',
      programmeLabel: programme,
      businessOption:
        businessOption !== 'All Business Subjects'
          ? businessOption
          : item.option === 'Both'
            ? 'Core Business'
            : item.option,
      linkedCourseId: course.id,
      courseTitle: course.title,
    });
  }
  appendCustomCourses(
    (c) => getCourseCategory(c) === 'elective' && c.shsProgramme === mappedProg,
    'WASSCE Elective Subjects',
    programme
  );
  return list;
}

export function inferCategoryKeyForMeeting(params: {
  level: LevelTrack;
  category?: string;
}): AcademicCategoryKey {
  if (params.level === 'Upper Primary') return 'upper_primary_all';
  if (params.level === 'JHS / BECE') {
    return params.category?.toLowerCase().includes('other') ? 'jhs_other' : 'jhs_core';
  }
  return params.category?.toLowerCase().includes('core') ? 'shs_core' : 'shs_elective';
}

export function inferProgrammeKey(programme?: string): ShsProgrammeKey {
  const lower = (programme || '').toLowerCase();
  if (lower.includes('arts')) return 'General Arts Programme';
  if (lower.includes('business')) return 'Business Programme';
  return 'General Science Programme';
}

export function makeTeacherSubjectKey(item: {
  level: LevelTrack;
  category?: string;
  programme?: string;
  subjectName: string;
}): string {
  return `${item.level}::${item.category || ''}::${item.programme || ''}::${item.subjectName.toLowerCase()}`;
}

export function getAllCatalogSubjects(courses: Course[]): TeacherAssignedSubject[] {
  const batches: OrganizedSubjectOption[] = [
    ...getOrganizedSubjects({ courses, level: 'Upper Primary', category: 'upper_primary_all' }),
    ...getOrganizedSubjects({ courses, level: 'JHS / BECE', category: 'jhs_core' }),
    ...getOrganizedSubjects({ courses, level: 'JHS / BECE', category: 'jhs_other' }),
    ...getOrganizedSubjects({ courses, level: 'SHS / WASSCE', category: 'shs_core' }),
    ...getOrganizedSubjects({
      courses,
      level: 'SHS / WASSCE',
      category: 'shs_elective',
      programme: 'General Science Programme',
    }),
    ...getOrganizedSubjects({
      courses,
      level: 'SHS / WASSCE',
      category: 'shs_elective',
      programme: 'General Arts Programme',
    }),
    ...getOrganizedSubjects({
      courses,
      level: 'SHS / WASSCE',
      category: 'shs_elective',
      programme: 'Business Programme',
      businessOption: 'All Business Subjects',
    }),
  ];

  const dedup = new Map<string, TeacherAssignedSubject>();
  for (const item of batches) {
    const entry: TeacherAssignedSubject = {
      subjectName: item.subjectName,
      level: item.level,
      category: item.categoryLabel,
      programme: item.programmeLabel,
      businessOption: item.businessOption,
      linkedCourseId: item.linkedCourseId,
    };
    const key = makeTeacherSubjectKey(entry);
    if (!dedup.has(key)) {
      dedup.set(key, entry);
    }
  }
  return Array.from(dedup.values());
}

const SPECIALIZATION_MATCH_RULES: Array<{
  trigger: RegExp;
  matchSubject: (s: TeacherAssignedSubject) => boolean;
}> = [
  {
    trigger: /\bmath|mathematics\b/i,
    matchSubject: (s) => s.subjectName.toLowerCase().includes('math'),
  },
  {
    trigger: /\b(integrated science|general science|science)\b/i,
    matchSubject: (s) =>
      s.subjectName.toLowerCase() === 'science' ||
      s.subjectName.toLowerCase() === 'general science' ||
      s.subjectName.toLowerCase() === 'physics' ||
      s.subjectName.toLowerCase() === 'chemistry' ||
      s.subjectName.toLowerCase() === 'biology',
  },
  {
    trigger: /\benglish\b/i,
    matchSubject: (s) => s.subjectName.toLowerCase().includes('english'),
  },
  {
    trigger: /\b(computing|ict)\b/i,
    matchSubject: (s) => s.subjectName.toLowerCase().includes('computing') || s.subjectName.toLowerCase().includes('ict'),
  },
  {
    trigger: /\bsocial studies\b/i,
    matchSubject: (s) => s.subjectName.toLowerCase() === 'social studies',
  },
  {
    trigger: /\b(r\.?m\.?e|religious|ghanaian)\b/i,
    matchSubject: (s) =>
      s.subjectName.toLowerCase().includes('religious') || s.subjectName.toLowerCase().includes('ghanaian'),
  },
  {
    trigger: /\bgeneral primary studies\b/i,
    matchSubject: (s) => s.level === 'Upper Primary',
  },
  {
    trigger: /\bbusiness|accounting|economics\b/i,
    matchSubject: (s) =>
      s.programme === 'Business Programme' ||
      s.subjectName.toLowerCase().includes('accounting') ||
      s.subjectName.toLowerCase().includes('business') ||
      s.subjectName.toLowerCase() === 'economics',
  },
];

export function resolveTeacherAssignedSubjects(
  user: Pick<PublicUser, 'assignedSubjects' | 'subjectSpecialization' | 'name' | 'role'> | null | undefined,
  courses: Course[]
): TeacherAssignedSubject[] {
  if (!user) return [];
  const allCatalog = getAllCatalogSubjects(courses);

  if (Array.isArray(user.assignedSubjects) && user.assignedSubjects.length > 0) {
    const courseIds = new Set(courses.map((c) => c.id));
    return user.assignedSubjects.map((item) => {
      if (courseIds.has(item.linkedCourseId)) return item;
      const fallback = allCatalog.find(
        (cat) =>
          cat.level === item.level && cat.subjectName.toLowerCase() === item.subjectName.toLowerCase()
      );
      return fallback ? { ...item, linkedCourseId: fallback.linkedCourseId } : item;
    });
  }

  const result = new Map<string, TeacherAssignedSubject>();
  const specRaw = (user.subjectSpecialization || '').trim();

  if (specRaw) {
    const parts = specRaw
      .split(/[,;|/]+/)
      .map((p) => p.trim())
      .filter((p) => p.length >= 2);

    for (const catalogItem of allCatalog) {
      const subjLower = catalogItem.subjectName.toLowerCase();
      let matched = parts.some((part) => {
        const partLower = part.toLowerCase();
        return subjLower === partLower || subjLower.includes(partLower) || partLower.includes(subjLower);
      });

      if (!matched) {
        matched = SPECIALIZATION_MATCH_RULES.some(
          (rule) => rule.trigger.test(specRaw) && rule.matchSubject(catalogItem)
        );
      }

      if (matched) {
        result.set(makeTeacherSubjectKey(catalogItem), catalogItem);
      }
    }
  }

  // Also include subjects from courses directly taught by this teacher's name
  const teacherLower = user.name.trim().toLowerCase();
  if (teacherLower) {
    for (const c of courses) {
      if (c.instructorName.trim().toLowerCase() === teacherLower) {
        const matchingCatalog = allCatalog.filter((cat) => cat.linkedCourseId === c.id);
        for (const item of matchingCatalog) {
          result.set(makeTeacherSubjectKey(item), item);
        }
      }
    }
  }

  return Array.from(result.values());
}

export function isSubjectAssignedToTeacher(
  user: Pick<PublicUser, 'assignedSubjects' | 'subjectSpecialization' | 'name' | 'role'> | null | undefined,
  target: { courseId: string; subjectName?: string; level?: LevelTrack },
  courses: Course[]
): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  const assigned = resolveTeacherAssignedSubjects(user, courses);
  if (assigned.length === 0) return false;

  const targetSubj = (target.subjectName || '').trim().toLowerCase();
  return assigned.some((item) => {
    if (targetSubj && item.level === (target.level || item.level)) {
      if (item.subjectName.toLowerCase() === targetSubj) return true;
    }
    if (!targetSubj && item.linkedCourseId === target.courseId) return true;
    // Also match when subjectName is a custom course whose subject/title matches linkedCourseId
    if (
      item.linkedCourseId === target.courseId &&
      targetSubj &&
      (targetSubj.includes(item.subjectName.toLowerCase()) || item.subjectName.toLowerCase().includes(targetSubj))
    ) {
      return true;
    }
    return false;
  });
}

export interface TeacherSubjectLevelGroup {
  level: LevelTrack;
  sectionHeading: string;
  categories: {
    categoryLabel: string;
    subjects: TeacherAssignedSubject[];
  }[];
}

export function groupTeacherSubjectsByLevelAndCategory(
  subjects: TeacherAssignedSubject[]
): TeacherSubjectLevelGroup[] {
  const levels: LevelTrack[] = ['Upper Primary', 'JHS / BECE', 'SHS / WASSCE'];
  const groups: TeacherSubjectLevelGroup[] = [];

  for (const lvl of levels) {
    const lvlSubjects = subjects.filter((s) => s.level === lvl);
    if (lvlSubjects.length === 0) continue;

    const categoryMap = new Map<string, TeacherAssignedSubject[]>();
    for (const s of lvlSubjects) {
      const label =
        s.level === 'SHS / WASSCE' && s.programme
          ? `${s.category} — ${s.programme}`
          : s.category || 'General Subjects';
      const existing = categoryMap.get(label) || [];
      existing.push(s);
      categoryMap.set(label, existing);
    }

    groups.push({
      level: lvl,
      sectionHeading: LEVEL_META[lvl].sectionHeading,
      categories: Array.from(categoryMap.entries()).map(([categoryLabel, list]) => ({
        categoryLabel,
        subjects: list,
      })),
    });
  }

  return groups;
}

