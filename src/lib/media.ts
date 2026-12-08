import heroCampusImg from '../assets/images/bhg_hero_campus_1796062627386.jpg';
import studentPortraitImg from '../assets/images/bhg_student_portrait_1796062628786.jpg';
import courseMathImg from '../assets/images/bhg_course_mathematics_1796062628993.jpg';
import courseScienceImg from '../assets/images/bhg_course_science_1796062629123.jpg';
import virtualClassroomImg from '../assets/images/bhg_virtual_classroom_1796062629326.jpg';
import type { Course } from '../types/lms';

export const MEDIA_ASSETS = {
  brandLogo: '/assets/aistudio/Screenshot_20260915_050752_WhatsAppBusiness_e753a2e1.jpg',
  heroCampus: heroCampusImg,
  studentPortrait: studentPortraitImg,
  courseMath: courseMathImg,
  courseScience: courseScienceImg,
  virtualClassroom: virtualClassroomImg,
} as const;

export function getCourseCoverSrc(coverKey: Course['coverKey']): string | null {
  switch (coverKey) {
    case 'math':
      return courseMathImg;
    case 'science':
      return courseScienceImg;
    case 'campus':
      return heroCampusImg;
    case 'virtual':
      return virtualClassroomImg;
    default:
      return null;
  }
}
