import crypto from 'node:crypto';
import type { Express, NextFunction, Request, Response } from 'express';
import { getPackageById, resolveUserTrack, TUITION_PACKAGES } from '../lib/packages.ts';
import type {
  AdminUserManagementLiveStats,
  AdminUserManagementOverviewResponse,
  ManagedStudentRecord,
  ManagedTeacherRecord,
  ShsProgramme,
  StudentAdmissionStatus,
  StudentApprovalCategory,
  StudentPackageStatus,
  TeacherApplicationStatus,
  TeacherVerificationCategory,
  TeacherVerificationStatus,
} from '../types/lms.ts';
import {
  buildSchedulingCatalog,
  createNotification,
  getTeacherAuthorizedSubjects,
  isStudentApproved,
  isTeacherVerifiedAndApproved,
  resolveEffectivePackageStatus,
  syncStudentLegacyFields,
} from './classScheduling.ts';
import { parseDateOfBirthInput } from './birthdays.ts';
import {
  getDb,
  hashPassword,
  pushAdminNotification,
  recordAdminAuditLog,
  saveDb,
  type LmsDatabase,
  type SessionPayload,
  type StoredUser,
} from './db.ts';

export interface UserManagementAuthRequest extends Request {
  authUser?: SessionPayload;
}

export interface UserManagementRouteDeps {
  requireAdmin: (req: UserManagementAuthRequest, res: Response, next: NextFunction) => void;
  isValidEmail: (email: string) => boolean;
}

const VALID_ADMISSION_STATUSES: StudentAdmissionStatus[] = [
  'pending_review',
  'approved',
  'enrolled',
  'waitlisted',
  'rejected',
  'suspended',
];

const VALID_PACKAGE_STATUSES: StudentPackageStatus[] = [
  'not_registered',
  'pending',
  'active',
  'expired',
  'suspended',
];

const VALID_TEACHER_STATUSES: TeacherVerificationStatus[] = [
  'Pending Verification',
  'Verified',
  'Rejected',
];

const VALID_SHS_PROGRAMMES: ShsProgramme[] = ['Science', 'Business', 'General Arts'];

function cleanText(value: unknown, maxLen = 400): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, maxLen);
}

function classifyStudentApproval(student: StoredUser): StudentApprovalCategory {
  if (student.isSuspended || student.admissionStatus === 'suspended') return 'suspended';
  if (student.admissionStatus === 'rejected') return 'rejected';
  if (student.admissionStatus === 'pending_review' || student.admissionStatus === 'waitlisted') {
    return 'pending';
  }
  return 'approved';
}

function classifyTeacherVerification(teacher: StoredUser): TeacherVerificationCategory {
  if (teacher.isSuspended) return 'suspended';
  if (teacher.teacherStatus === 'Rejected') return 'rejected';
  if (teacher.teacherStatus === 'Verified') return 'approved';
  return 'pending';
}

function buildStudentRecord(
  db: LmsDatabase,
  student: StoredUser
): ManagedStudentRecord {
  const approvalCategory = classifyStudentApproval(student);
  const admissionStatus: StudentAdmissionStatus = student.isSuspended
    ? 'suspended'
    : student.admissionStatus || (approvalCategory === 'approved' ? 'approved' : 'pending_review');
  const packageStatus = resolveEffectivePackageStatus(db, student);
  const assignedSubjects = db.studentSubjectEnrollments.filter(
    (e) => e.studentId === student.id && e.status === 'active'
  );
  const payments = db.payments
    .filter((p) => p.userId === student.id)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const latestPayment = payments[0];
  const auditHistory = db.adminAuditLogs
    .filter((log) => log.targetId === student.id)
    .slice(0, 20);

  return {
    id: student.id,
    studentCode: student.studentCode || student.id.slice(0, 8).toUpperCase(),
    name: student.name,
    email: student.email,
    phone: student.phone,
    parentContact: student.parentContact,
    gradeLevel: student.gradeLevel || 'JHS 1',
    academicCategory: resolveUserTrack(student.gradeLevel),
    shsProgramme: student.shsProgramme,
    dateOfBirth: student.dateOfBirth,
    applicationDate: student.createdAt,
    admissionStatus,
    approvalCategory,
    approvalRejectionReason: student.approvalRejectionReason,
    suspensionReason: student.suspensionReason,
    approvedAt: student.approvedAt,
    approvedBy: student.approvedBy,
    isSuspended: Boolean(student.isSuspended),
    packageStatus,
    tuitionPackageId: student.tuitionPackageId || latestPayment?.packageId,
    tuitionPackageName: student.tuitionPackageName || latestPayment?.packageName,
    packageExpiresAt: student.packageExpiresAt,
    packageUpdatedAt: student.packageUpdatedAt || latestPayment?.verifiedAt || latestPayment?.createdAt,
    assignedSubjects,
    paymentsCount: payments.length,
    latestPaymentRef: latestPayment?.transactionRef,
    latestPaymentStatus: latestPayment?.status,
    auditHistory,
  };
}

function buildTeacherRecord(
  db: LmsDatabase,
  teacher: StoredUser,
  catalog: ReturnType<typeof buildSchedulingCatalog>
): ManagedTeacherRecord {
  const nowMs = Date.now();
  const verificationCategory = classifyTeacherVerification(teacher);
  const app = db.teacherApplications.find(
    (a) =>
      a.id === teacher.teacherApplicationId ||
      a.userId === teacher.id ||
      a.email.trim().toLowerCase() === teacher.email.trim().toLowerCase()
  );

  const qualifiedSubjects = getTeacherAuthorizedSubjects(teacher, db, catalog);
  const activeSubjectAssignments = db.teacherSubjectAssignments.filter(
    (a) => a.teacherId === teacher.id && a.isActive
  );
  const assignedLessons = db.classSchedules
    .filter((s) => s.teacherId === teacher.id && s.status !== 'cancelled')
    .sort((a, b) => Date.parse(a.startTimeIso) - Date.parse(b.startTimeIso));
  const upcomingLessonsCount = assignedLessons.filter(
    (s) => s.status === 'published' && Date.parse(s.endTimeIso) >= nowMs
  ).length;

  const auditHistory = db.adminAuditLogs
    .filter((log) => log.targetId === teacher.id || (app && log.targetId === app.id))
    .slice(0, 20);

  return {
    id: teacher.id,
    applicationId: app?.id || teacher.teacherApplicationId,
    applicationReference: app?.referenceCode,
    name: teacher.name,
    email: teacher.email,
    phone: teacher.phone || app?.phone,
    location: app?.location,
    schoolOrInstitution: teacher.schoolOrInstitution || app?.schoolOrInstitution,
    qualifications: teacher.qualifications || app?.qualifications,
    highestQualification: app?.highestQualification,
    yearsExperience: app?.yearsExperience,
    dateOfBirth: teacher.dateOfBirth || app?.dateOfBirth,
    subjectSpecialization: teacher.subjectSpecialization,
    createdAt: app?.createdAt || teacher.createdAt,
    teacherStatus: teacher.teacherStatus || 'Pending Verification',
    applicationStatus: app?.applicationStatus,
    verificationCategory,
    isSuspended: Boolean(teacher.isSuspended),
    suspensionReason: teacher.suspensionReason,
    adminNote: app?.adminNote,
    documentsVerified: Boolean(app?.documentsVerified),
    profilePhoto: app?.profilePhoto
      ? {
          id: app.profilePhoto.id,
          kind: app.profilePhoto.kind,
          originalName: app.profilePhoto.originalName,
          mimeType: app.profilePhoto.mimeType,
          sizeBytes: app.profilePhoto.sizeBytes,
          uploadedAt: app.profilePhoto.uploadedAt,
          verified: app.profilePhoto.verified,
        }
      : undefined,
    cvDocument: app?.cvDocument
      ? {
          id: app.cvDocument.id,
          kind: app.cvDocument.kind,
          originalName: app.cvDocument.originalName,
          mimeType: app.cvDocument.mimeType,
          sizeBytes: app.cvDocument.sizeBytes,
          uploadedAt: app.cvDocument.uploadedAt,
          verified: app.cvDocument.verified,
        }
      : undefined,
    introVideo: app?.introVideo
      ? {
          id: app.introVideo.id,
          kind: app.introVideo.kind,
          originalName: app.introVideo.originalName,
          mimeType: app.introVideo.mimeType,
          sizeBytes: app.introVideo.sizeBytes,
          uploadedAt: app.introVideo.uploadedAt,
          verified: app.introVideo.verified,
        }
      : undefined,
    documents: Array.isArray(app?.documents)
      ? app!.documents.map((d) => ({
          id: d.id,
          originalName: d.originalName,
          mimeType: d.mimeType,
          sizeBytes: d.sizeBytes,
          uploadedAt: d.uploadedAt,
          verified: d.verified,
          kind: d.kind,
        }))
      : [],
    qualifiedSubjects,
    activeSubjectAssignments,
    assignedLessons,
    assignedLessonsCount: assignedLessons.length,
    upcomingLessonsCount,
    auditHistory,
  };
}

function computeLiveStats(
  students: ManagedStudentRecord[],
  teachers: ManagedTeacherRecord[]
): AdminUserManagementLiveStats {
  return {
    students: {
      totalRegistered: students.length,
      totalPending: students.filter((s) => s.approvalCategory === 'pending').length,
      totalApproved: students.filter((s) => s.approvalCategory === 'approved').length,
      totalRejected: students.filter((s) => s.approvalCategory === 'rejected').length,
      totalSuspended: students.filter((s) => s.approvalCategory === 'suspended').length,
      totalActivePackage: students.filter((s) => s.packageStatus === 'active').length,
    },
    teachers: {
      totalRegistered: teachers.length,
      totalPendingApplications: teachers.filter((t) => t.verificationCategory === 'pending').length,
      totalApprovedVerified: teachers.filter((t) => t.verificationCategory === 'approved').length,
      totalRejected: teachers.filter((t) => t.verificationCategory === 'rejected').length,
      totalSuspended: teachers.filter((t) => t.verificationCategory === 'suspended').length,
      totalWithActiveAssignments: teachers.filter(
        (t) =>
          t.verificationCategory === 'approved' &&
          (t.activeSubjectAssignments.length > 0 || t.assignedLessonsCount > 0)
      ).length,
    },
  };
}

export function registerUserManagementRoutes(
  app: Express,
  deps: UserManagementRouteDeps
): void {
  const { requireAdmin, isValidEmail } = deps;

  // ==========================================================================
  // 1. LIVE STATISTICS & FULL STUDENT / TEACHER MANAGEMENT OVERVIEW
  // ==========================================================================

  app.get(
    '/api/admin/user-management/overview',
    requireAdmin,
    (_req: UserManagementAuthRequest, res: Response) => {
      const db = getDb();
      const catalog = buildSchedulingCatalog(db);

      const students = db.users
        .filter((u) => u.role === 'student')
        .map((u) => buildStudentRecord(db, u))
        .sort((a, b) => Date.parse(b.applicationDate) - Date.parse(a.applicationDate));

      const teachers = db.users
        .filter((u) => u.role === 'instructor')
        .map((u) => buildTeacherRecord(db, u, catalog))
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

      const existingStudentEmails = new Set(students.map((s) => s.email.trim().toLowerCase()));
      const standaloneAdmissions = db.admissions
        .filter((a) => !a.contactEmail || !existingStudentEmails.has(a.contactEmail.trim().toLowerCase()))
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

      const stats = computeLiveStats(students, teachers);

      const payload: AdminUserManagementOverviewResponse = {
        stats,
        students,
        teachers,
        standaloneAdmissions,
        catalogSubjects: catalog,
        packages: TUITION_PACKAGES.map((p) => ({
          id: p.id,
          name: p.name,
          shortLabel: p.shortLabel,
          electivesCount: p.electivesCount,
          priceGhs: p.priceGhs,
          summary: p.summary,
        })),
        recentAuditLogs: db.adminAuditLogs.slice(0, 60),
      };

      res.json(payload);
    }
  );

  // ==========================================================================
  // 2. STUDENT APPROVAL, REJECTION, SUSPENSION & REINSTATEMENT
  // ==========================================================================

  app.post(
    '/api/admin/user-management/students/:studentId/status',
    requireAdmin,
    (req: UserManagementAuthRequest, res: Response) => {
      const db = getDb();
      const studentId = cleanText(req.params.studentId, 120);
      const action = cleanText(req.body?.action, 30);
      const reason = cleanText(req.body?.reason, 500);

      if (!['approve', 'reject', 'suspend', 'reinstate'].includes(action)) {
        res.status(400).json({ error: 'Action must be approve, reject, suspend, or reinstate.' });
        return;
      }

      const student = db.users.find((u) => u.id === studentId && u.role === 'student');
      if (!student) {
        res.status(404).json({ error: 'Student account not found.' });
        return;
      }

      const nowIso = new Date().toISOString();
      let auditAction = '';
      let notifTitle = '';
      let notifMessage = '';
      let notifType: 'student_approved' | 'student_status_updated' = 'student_status_updated';

      if (action === 'approve') {
        student.admissionStatus = 'approved';
        student.isSuspended = false;
        student.suspensionReason = undefined;
        student.approvalRejectionReason = undefined;
        student.approvedAt = nowIso;
        student.approvedBy = req.authUser!.name;
        // CRITICAL: Keep package status separate from approval — never mark unpaid package as active!
        if (!student.packageStatus) {
          student.packageStatus = resolveEffectivePackageStatus(db, student);
        }
        auditAction = 'Approved student registration';
        notifType = 'student_approved';
        notifTitle = 'Your B.H.G Student Account Has Been Approved!';
        notifMessage =
          'Congratulations! B.H.G Administration has approved your student application. You can now view your allocated subjects and register for your learning package.';
      } else if (action === 'reject') {
        student.admissionStatus = 'rejected';
        student.isSuspended = false;
        student.approvalRejectionReason = reason || 'Application did not meet admission requirements.';
        auditAction = 'Rejected student application';
        notifTitle = 'Update on Your B.H.G Student Application';
        notifMessage = `Your student application was not approved at this time.${reason ? ` Reason: ${reason}` : ''}`;
      } else if (action === 'suspend') {
        student.admissionStatus = 'suspended';
        student.isSuspended = true;
        student.suspensionReason = reason || 'Suspended by B.H.G Administration';
        auditAction = 'Suspended student account';
        notifTitle = 'Account Access Suspended';
        notifMessage = `Your B.H.G student account has been suspended.${reason ? ` Reason: ${reason}` : ' Please contact B.H.G Administration.'}`;
      } else {
        student.admissionStatus = 'approved';
        student.isSuspended = false;
        student.suspensionReason = undefined;
        student.approvalRejectionReason = undefined;
        auditAction = 'Reinstated student account';
        notifTitle = 'Account Access Reinstated';
        notifMessage = 'Your B.H.G student account has been reinstated and restored to Approved status.';
      }

      // Sync any matching admission request by email
      for (const adm of db.admissions) {
        if (
          adm.contactEmail &&
          adm.contactEmail.trim().toLowerCase() === student.email.trim().toLowerCase()
        ) {
          if (action === 'approve' || action === 'reinstate') {
            adm.status = 'approved';
            adm.updatedAt = nowIso;
          }
        }
      }

      createNotification(db, {
        recipientUserId: student.id,
        recipientRole: 'student',
        type: notifType,
        title: notifTitle,
        message: notifMessage,
      });

      recordAdminAuditLog(db, {
        adminUserId: req.authUser!.userId,
        adminName: req.authUser!.name,
        action: auditAction,
        targetType: 'student',
        targetId: student.id,
        targetLabel: `${student.name} (${student.email})`,
        details: reason || undefined,
      });

      saveDb(db);
      res.json({ student: buildStudentRecord(db, student) });
    }
  );

  // ==========================================================================
  // 3. EDIT STUDENT INFORMATION (FULL PROFILE + SUBJECTS + PACKAGE ALLOCATION)
  // ==========================================================================

  app.patch(
    '/api/admin/user-management/students/:studentId',
    requireAdmin,
    (req: UserManagementAuthRequest, res: Response) => {
      const db = getDb();
      const studentId = cleanText(req.params.studentId, 120);
      const student = db.users.find((u) => u.id === studentId && u.role === 'student');
      if (!student) {
        res.status(404).json({ error: 'Student account not found.' });
        return;
      }

      const changes: string[] = [];
      const nowIso = new Date().toISOString();

      if (typeof req.body?.name === 'string') {
        const nextName = cleanText(req.body.name, 120);
        if (nextName.length < 2) {
          res.status(400).json({ error: 'Student full name must be at least 2 characters.' });
          return;
        }
        if (nextName !== student.name) {
          changes.push(`Name: "${student.name}" → "${nextName}"`);
          student.name = nextName;
          // Keep denormalized names synced on enrollments
          for (const enr of db.studentSubjectEnrollments) {
            if (enr.studentId === student.id) enr.studentName = nextName;
          }
        }
      }

      if (typeof req.body?.email === 'string') {
        const nextEmail = cleanText(req.body.email, 160).toLowerCase();
        if (!isValidEmail(nextEmail)) {
          res.status(400).json({ error: 'Please provide a valid email address.' });
          return;
        }
        if (nextEmail !== student.email.toLowerCase()) {
          const duplicate = db.users.find(
            (u) => u.id !== student.id && u.email.trim().toLowerCase() === nextEmail
          );
          if (duplicate) {
            res.status(409).json({
              error: `Another account already uses ${nextEmail}. Duplicate accounts are not allowed.`,
            });
            return;
          }
          changes.push(`Email: "${student.email}" → "${nextEmail}"`);
          student.email = nextEmail;
          for (const enr of db.studentSubjectEnrollments) {
            if (enr.studentId === student.id) enr.studentEmail = nextEmail;
          }
        }
      }

      if (typeof req.body?.phone === 'string') {
        const nextPhone = cleanText(req.body.phone, 40) || undefined;
        if (nextPhone !== student.phone) {
          changes.push(`Phone updated`);
          student.phone = nextPhone;
        }
      }

      if (typeof req.body?.parentContact === 'string') {
        const nextParent = cleanText(req.body.parentContact, 120) || undefined;
        if (nextParent !== student.parentContact) {
          changes.push(`Parent contact updated`);
          student.parentContact = nextParent;
        }
      }

      if (typeof req.body?.gradeLevel === 'string') {
        const nextLevel = cleanText(req.body.gradeLevel, 60);
        if (nextLevel && nextLevel !== student.gradeLevel) {
          changes.push(`Level: "${student.gradeLevel}" → "${nextLevel}"`);
          student.gradeLevel = nextLevel;
          student.academicCategory = resolveUserTrack(nextLevel);
          for (const enr of db.studentSubjectEnrollments) {
            if (enr.studentId === student.id) enr.studentGradeLevel = nextLevel;
          }
        }
      }

      if (typeof req.body?.shsProgramme === 'string') {
        const nextProg = cleanText(req.body.shsProgramme, 40) as ShsProgramme;
        if (!nextProg) {
          student.shsProgramme = undefined;
        } else if (VALID_SHS_PROGRAMMES.includes(nextProg) && nextProg !== student.shsProgramme) {
          changes.push(`SHS Programme: "${student.shsProgramme || 'None'}" → "${nextProg}"`);
          student.shsProgramme = nextProg;
        }
      }

      if (typeof req.body?.dateOfBirth === 'string') {
        const parsed = parseDateOfBirthInput(req.body.dateOfBirth);
        if (parsed.error) {
          res.status(400).json({ error: parsed.error });
          return;
        }
        if (parsed.value !== student.dateOfBirth) {
          changes.push(`Date of birth updated`);
          student.dateOfBirth = parsed.value;
        }
      }

      if (typeof req.body?.admissionStatus === 'string') {
        const nextStatus = cleanText(req.body.admissionStatus, 30) as StudentAdmissionStatus;
        if (!VALID_ADMISSION_STATUSES.includes(nextStatus)) {
          res.status(400).json({ error: 'Invalid student approval/enrollment status.' });
          return;
        }
        if (nextStatus !== student.admissionStatus) {
          changes.push(`Approval Status: "${student.admissionStatus || 'enrolled'}" → "${nextStatus}"`);
          student.admissionStatus = nextStatus;
          student.isSuspended = nextStatus === 'suspended';
          if (nextStatus === 'approved' || nextStatus === 'enrolled') {
            student.approvedAt = student.approvedAt || nowIso;
            student.approvedBy = student.approvedBy || req.authUser!.name;
            student.approvalRejectionReason = undefined;
            student.suspensionReason = undefined;
          }
        }
      }

      // Package allocation & status update (remains independent of approval unless explicitly updated)
      let packageChanged = false;
      if (typeof req.body?.tuitionPackageId === 'string') {
        const pkgId = cleanText(req.body.tuitionPackageId, 50);
        if (!pkgId) {
          if (student.tuitionPackageId) {
            changes.push(`Package cleared`);
            student.tuitionPackageId = undefined;
            student.tuitionPackageName = undefined;
            packageChanged = true;
          }
        } else {
          const pkg = getPackageById(pkgId);
          if (!pkg) {
            res.status(400).json({ error: 'Selected learning package is invalid.' });
            return;
          }
          if (student.tuitionPackageId !== pkg.id) {
            changes.push(`Package: "${student.tuitionPackageName || 'None'}" → "${pkg.name}"`);
            student.tuitionPackageId = pkg.id;
            student.tuitionPackageName = pkg.name;
            packageChanged = true;
          }
        }
      }

      if (typeof req.body?.packageStatus === 'string') {
        const nextPkgStatus = cleanText(req.body.packageStatus, 30) as StudentPackageStatus;
        if (!VALID_PACKAGE_STATUSES.includes(nextPkgStatus)) {
          res.status(400).json({ error: 'Invalid package status.' });
          return;
        }
        if (nextPkgStatus === 'active' && !isStudentApproved(student)) {
          res.status(403).json({
            error: 'Student must be approved before their learning package can be activated.',
          });
          return;
        }
        const prevPkgStatus = resolveEffectivePackageStatus(db, student);
        if (nextPkgStatus !== prevPkgStatus || student.packageStatus !== nextPkgStatus) {
          changes.push(`Package Status: "${prevPkgStatus}" → "${nextPkgStatus}"`);
          student.packageStatus = nextPkgStatus;
          student.packageUpdatedAt = nowIso;
          packageChanged = true;
        }
      }

      if (typeof req.body?.packageExpiresAt === 'string') {
        const nextExp = cleanText(req.body.packageExpiresAt, 40) || undefined;
        if (nextExp !== student.packageExpiresAt) {
          student.packageExpiresAt = nextExp;
          changes.push(`Package expiry updated`);
          packageChanged = true;
        }
      }

      // Optional inline subject allocation update
      let subjectsChanged = false;
      if (Array.isArray(req.body?.subjectKeys)) {
        if (!isStudentApproved(student)) {
          res.status(403).json({
            error: 'Only approved students can have subjects allocated.',
          });
          return;
        }
        const catalog = buildSchedulingCatalog(db);
        const catalogByKey = new Map(catalog.map((c) => [c.subjectKey, c]));
        const desiredKeys: string[] = Array.from(
          new Set<string>(
            (req.body.subjectKeys as unknown[])
              .filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
              .map((k) => k.trim())
          )
        );
        const invalidKeys = desiredKeys.filter((k) => !catalogByKey.has(k));
        if (invalidKeys.length > 0) {
          res.status(400).json({ error: `Unknown subject key(s): ${invalidKeys.join(', ')}` });
          return;
        }

        const added: string[] = [];
        const removed: string[] = [];
        for (const existing of db.studentSubjectEnrollments) {
          if (existing.studentId === student.id && existing.status === 'active') {
            if (!desiredKeys.includes(existing.subjectKey)) {
              existing.status = 'removed';
              existing.updatedAt = nowIso;
              removed.push(existing.subjectName);
            }
          }
        }
        for (const key of desiredKeys) {
          const subj = catalogByKey.get(key)!;
          const hasActive = db.studentSubjectEnrollments.some(
            (e) => e.studentId === student.id && e.subjectKey === key && e.status === 'active'
          );
          if (!hasActive) {
            db.studentSubjectEnrollments.push({
              id: `sse-${crypto.randomBytes(6).toString('hex')}`,
              studentId: student.id,
              studentName: student.name,
              studentEmail: student.email,
              studentGradeLevel: student.gradeLevel || 'JHS 1',
              subjectKey: subj.subjectKey,
              subjectName: subj.subjectName,
              level: subj.level,
              category: subj.category,
              programme: subj.programme,
              businessOption: subj.businessOption,
              linkedCourseId: subj.linkedCourseId,
              status: 'active',
              assignedByAdminId: req.authUser!.userId,
              assignedByAdminName: req.authUser!.name,
              assignedAt: nowIso,
              updatedAt: nowIso,
            });
            added.push(subj.subjectName);
          }
        }
        if (added.length > 0 || removed.length > 0) {
          subjectsChanged = true;
          if (added.length > 0) changes.push(`Subjects Added: ${added.join(', ')}`);
          if (removed.length > 0) changes.push(`Subjects Removed: ${removed.join(', ')}`);
          syncStudentLegacyFields(db, student);
        }
      }

      if (changes.length > 0) {
        if (packageChanged) {
          createNotification(db, {
            recipientUserId: student.id,
            recipientRole: 'student',
            type: 'package_updated',
            title: 'Your Learning Package Status Was Updated',
            message: `Package: ${student.tuitionPackageName || 'Standard Plan'} · Status: ${(
              student.packageStatus || 'not_registered'
            )
              .replace('_', ' ')
              .toUpperCase()}.`,
          });
        }
        if (subjectsChanged) {
          createNotification(db, {
            recipientUserId: student.id,
            recipientRole: 'student',
            type: 'enrollment_updated',
            title: 'Your Allocated Subjects Have Been Updated',
            message: `B.H.G Administration updated your allocated subjects. Open My Subjects in your dashboard to review them.`,
          });
        }
        if (!packageChanged && !subjectsChanged) {
          createNotification(db, {
            recipientUserId: student.id,
            recipientRole: 'student',
            type: 'student_status_updated',
            title: 'Your Student Enrollment Profile Was Updated',
            message: `B.H.G Administration updated your student profile (${changes.slice(0, 3).join('; ')}).`,
          });
        }

        recordAdminAuditLog(db, {
          adminUserId: req.authUser!.userId,
          adminName: req.authUser!.name,
          action: 'Edited student profile & enrollment',
          targetType: 'student',
          targetId: student.id,
          targetLabel: `${student.name} (${student.email})`,
          details: changes.join(' | '),
        });

        saveDb(db);
      }

      res.json({ student: buildStudentRecord(db, student), changes });
    }
  );

  // Quick Package Access Control (Activate / Deactivate / Suspend / Update Package)
  app.patch(
    '/api/admin/user-management/students/:studentId/package',
    requireAdmin,
    (req: UserManagementAuthRequest, res: Response) => {
      const db = getDb();
      const studentId = cleanText(req.params.studentId, 120);
      const student = db.users.find((u) => u.id === studentId && u.role === 'student');
      if (!student) {
        res.status(404).json({ error: 'Student account not found.' });
        return;
      }

      const nextStatus = cleanText(req.body?.packageStatus, 30) as StudentPackageStatus;
      const packageId = cleanText(req.body?.tuitionPackageId, 50);
      const packageExpiresAt = cleanText(req.body?.packageExpiresAt, 40) || undefined;

      if (!VALID_PACKAGE_STATUSES.includes(nextStatus)) {
        res.status(400).json({ error: 'Invalid package status.' });
        return;
      }
      if (nextStatus === 'active' && !isStudentApproved(student)) {
        res.status(403).json({
          error: 'Only approved students can have an active learning package. Approve the student first.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      if (packageId) {
        const pkg = getPackageById(packageId);
        if (!pkg) {
          res.status(400).json({ error: 'Selected learning package is invalid.' });
          return;
        }
        student.tuitionPackageId = pkg.id;
        student.tuitionPackageName = pkg.name;
      }

      student.packageStatus = nextStatus;
      student.packageUpdatedAt = nowIso;
      if (typeof req.body?.packageExpiresAt === 'string') {
        student.packageExpiresAt = packageExpiresAt;
      }

      // Keep course access aligned when activating a package for enrolled subjects
      if (nextStatus === 'active') {
        syncStudentLegacyFields(db, student);
      }

      createNotification(db, {
        recipientUserId: student.id,
        recipientRole: 'student',
        type: 'package_updated',
        title: `Learning Package ${nextStatus === 'active' ? 'Activated' : nextStatus === 'suspended' ? 'Suspended' : 'Updated'}`,
        message: `Your learning package (${student.tuitionPackageName || 'B.H.G Tuition Package'}) status is now ${nextStatus.replace('_', ' ').toUpperCase()}.`,
      });

      recordAdminAuditLog(db, {
        adminUserId: req.authUser!.userId,
        adminName: req.authUser!.name,
        action: `Updated student package status to ${nextStatus}`,
        targetType: 'student',
        targetId: student.id,
        targetLabel: `${student.name} (${student.email})`,
        details: `${student.tuitionPackageName || 'Unassigned package'} → ${nextStatus}`,
      });

      saveDb(db);
      res.json({ student: buildStudentRecord(db, student) });
    }
  );

  // Convert a standalone Admission Application into an Approved Student Account (prevents duplicates)
  app.post(
    '/api/admin/user-management/admissions/:admissionId/approve',
    requireAdmin,
    (req: UserManagementAuthRequest, res: Response) => {
      const db = getDb();
      const admissionId = cleanText(req.params.admissionId, 120);
      const adm = db.admissions.find((a) => a.id === admissionId);
      if (!adm) {
        res.status(404).json({ error: 'Admission application not found.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const normalizedEmail = (adm.contactEmail || '').trim().toLowerCase();
      if (!normalizedEmail || !isValidEmail(normalizedEmail)) {
        res.status(400).json({
          error: 'This admission application does not have a valid email address to link a student account.',
        });
        return;
      }

      let student = db.users.find(
        (u) => u.email.trim().toLowerCase() === normalizedEmail && u.role === 'student'
      );

      if (!student) {
        const tempSecret = crypto.randomBytes(24).toString('hex');
        const { hash, salt } = hashPassword(tempSecret);
        student = {
          id: `usr_${crypto.randomUUID()}`,
          studentCode: `BHG-STU-${new Date().getFullYear()}-${crypto.randomInt(1000, 9999)}`,
          name: adm.applicantName,
          email: normalizedEmail,
          role: 'student',
          gradeLevel: adm.gradeLevel || 'JHS 1',
          academicCategory: resolveUserTrack(adm.gradeLevel),
          phone: adm.contactPhone,
          parentContact: adm.contactPhone,
          dateOfBirth: adm.dateOfBirth,
          admissionStatus: 'approved',
          approvedAt: nowIso,
          approvedBy: req.authUser!.name,
          packageStatus: 'not_registered',
          registrationSource: 'admin_manual',
          requiresPasswordSetup: true,
          invitationStatus: 'none',
          isSuspended: false,
          grantedCourseIds: [],
          subjectAccess: {},
          passwordHash: hash,
          salt,
          createdAt: adm.createdAt || nowIso,
        };
        db.users.push(student);
      } else {
        student.admissionStatus = 'approved';
        student.isSuspended = false;
        student.approvedAt = nowIso;
        student.approvedBy = req.authUser!.name;
      }

      adm.status = 'approved';
      adm.updatedAt = nowIso;

      recordAdminAuditLog(db, {
        adminUserId: req.authUser!.userId,
        adminName: req.authUser!.name,
        action: 'Approved standalone admission into Approved Students',
        targetType: 'student',
        targetId: student.id,
        targetLabel: `${student.name} (${student.email})`,
        details: `Admission Ref: ${adm.referenceCode}`,
      });

      saveDb(db);
      res.json({ student: buildStudentRecord(db, student) });
    }
  );

  // ==========================================================================
  // 4. TEACHER APPROVAL, REJECTION, SUSPENSION, FULL EDIT & SUBJECT ALLOCATION
  // ==========================================================================

  app.post(
    '/api/admin/user-management/teachers/:teacherId/status',
    requireAdmin,
    (req: UserManagementAuthRequest, res: Response) => {
      const db = getDb();
      const teacherId = cleanText(req.params.teacherId, 120);
      const action = cleanText(req.body?.action, 30);
      const reason = cleanText(req.body?.reason, 500);

      if (!['approve', 'reject', 'suspend', 'reinstate'].includes(action)) {
        res.status(400).json({ error: 'Action must be approve, reject, suspend, or reinstate.' });
        return;
      }

      const teacher = db.users.find((u) => u.id === teacherId && u.role === 'instructor');
      if (!teacher) {
        res.status(404).json({ error: 'Teacher account not found.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const appRecord = db.teacherApplications.find(
        (a) =>
          a.id === teacher.teacherApplicationId ||
          a.userId === teacher.id ||
          a.email.trim().toLowerCase() === teacher.email.trim().toLowerCase()
      );

      let auditAction = '';
      let notifType: 'teacher_approved' | 'teacher_status_updated' = 'teacher_status_updated';
      let notifTitle = '';
      let notifMessage = '';

      if (action === 'approve') {
        teacher.teacherStatus = 'Verified';
        teacher.isSuspended = false;
        teacher.suspensionReason = undefined;
        teacher.approvedAt = nowIso;
        teacher.approvedBy = req.authUser!.name;
        if (appRecord) {
          appRecord.status = 'Verified';
          appRecord.applicationStatus = 'Approved';
          appRecord.documentsVerified = true;
          appRecord.reviewedBy = req.authUser!.name;
          appRecord.reviewedAt = nowIso;
          if (reason) appRecord.adminNote = reason;
          appRecord.updatedAt = nowIso;
        }
        auditAction = 'Approved & verified teacher';
        notifType = 'teacher_approved';
        notifTitle = 'Your B.H.G Teacher Account Is Approved & Verified!';
        notifMessage =
          'Congratulations! Your B.H.G teacher application has been verified and approved. You now have full access to your Teacher Dashboard, Assigned Classes, and teaching tools.';
      } else if (action === 'reject') {
        teacher.teacherStatus = 'Rejected';
        teacher.isSuspended = false;
        if (appRecord) {
          appRecord.status = 'Rejected';
          appRecord.applicationStatus = 'Rejected';
          appRecord.reviewedBy = req.authUser!.name;
          appRecord.reviewedAt = nowIso;
          if (reason) appRecord.adminNote = reason;
          appRecord.updatedAt = nowIso;
        }
        auditAction = 'Rejected teacher application';
        notifTitle = 'Update on Your B.H.G Teacher Application';
        notifMessage = `Your teacher verification application was not approved.${reason ? ` Note: ${reason}` : ''}`;
      } else if (action === 'suspend') {
        teacher.isSuspended = true;
        teacher.suspensionReason = reason || 'Suspended by B.H.G Administration';
        auditAction = 'Suspended teacher account';
        notifTitle = 'Teaching Access Suspended';
        notifMessage = `Your B.H.G teacher access has been suspended.${reason ? ` Reason: ${reason}` : ' Contact Administration for assistance.'}`;
      } else {
        teacher.isSuspended = false;
        teacher.suspensionReason = undefined;
        teacher.teacherStatus = 'Verified';
        if (appRecord) {
          appRecord.status = 'Verified';
          appRecord.applicationStatus = 'Approved';
          appRecord.updatedAt = nowIso;
        }
        auditAction = 'Reinstated teacher account';
        notifTitle = 'Teaching Access Reinstated';
        notifMessage = 'Your B.H.G verified teacher access has been reinstated.';
      }

      createNotification(db, {
        recipientUserId: teacher.id,
        recipientRole: 'instructor',
        type: notifType,
        title: notifTitle,
        message: notifMessage,
      });

      pushAdminNotification(db, {
        type: 'teacher_assigned',
        title: `${auditAction}: ${teacher.name}`,
        message: `${teacher.name} (${teacher.email}) status updated by ${req.authUser!.name}.`,
        targetType: 'teacher',
        targetId: teacher.id,
      });

      recordAdminAuditLog(db, {
        adminUserId: req.authUser!.userId,
        adminName: req.authUser!.name,
        action: auditAction,
        targetType: 'teacher',
        targetId: teacher.id,
        targetLabel: `${teacher.name} (${teacher.email})`,
        details: reason || undefined,
      });

      saveDb(db);
      const catalog = buildSchedulingCatalog(db);
      res.json({ teacher: buildTeacherRecord(db, teacher, catalog) });
    }
  );

  // Full Edit Teacher Profile
  app.patch(
    '/api/admin/user-management/teachers/:teacherId',
    requireAdmin,
    (req: UserManagementAuthRequest, res: Response) => {
      const db = getDb();
      const teacherId = cleanText(req.params.teacherId, 120);
      const teacher = db.users.find((u) => u.id === teacherId && u.role === 'instructor');
      if (!teacher) {
        res.status(404).json({ error: 'Teacher account not found.' });
        return;
      }

      const appRecord = db.teacherApplications.find(
        (a) =>
          a.id === teacher.teacherApplicationId ||
          a.userId === teacher.id ||
          a.email.trim().toLowerCase() === teacher.email.trim().toLowerCase()
      );

      const changes: string[] = [];
      const nowIso = new Date().toISOString();

      if (typeof req.body?.name === 'string') {
        const nextName = cleanText(req.body.name, 120);
        if (nextName.length < 2) {
          res.status(400).json({ error: 'Teacher full name must be at least 2 characters.' });
          return;
        }
        if (nextName !== teacher.name) {
          changes.push(`Name: "${teacher.name}" → "${nextName}"`);
          teacher.name = nextName;
          if (appRecord) appRecord.fullName = nextName;
          for (const asgn of db.teacherSubjectAssignments) {
            if (asgn.teacherId === teacher.id) asgn.teacherName = nextName;
          }
          for (const sched of db.classSchedules) {
            if (sched.teacherId === teacher.id) sched.teacherName = nextName;
          }
        }
      }

      if (typeof req.body?.email === 'string') {
        const nextEmail = cleanText(req.body.email, 160).toLowerCase();
        if (!isValidEmail(nextEmail)) {
          res.status(400).json({ error: 'Please provide a valid email address.' });
          return;
        }
        if (nextEmail !== teacher.email.toLowerCase()) {
          const duplicate = db.users.find(
            (u) => u.id !== teacher.id && u.email.trim().toLowerCase() === nextEmail
          );
          if (duplicate) {
            res.status(409).json({
              error: `Another account already uses ${nextEmail}. Duplicate accounts are not allowed.`,
            });
            return;
          }
          changes.push(`Email: "${teacher.email}" → "${nextEmail}"`);
          teacher.email = nextEmail;
          if (appRecord) appRecord.email = nextEmail;
          for (const asgn of db.teacherSubjectAssignments) {
            if (asgn.teacherId === teacher.id) asgn.teacherEmail = nextEmail;
          }
          for (const sched of db.classSchedules) {
            if (sched.teacherId === teacher.id) sched.teacherEmail = nextEmail;
          }
        }
      }

      if (typeof req.body?.phone === 'string') {
        const nextPhone = cleanText(req.body.phone, 40) || undefined;
        if (nextPhone !== teacher.phone) {
          changes.push('Phone updated');
          teacher.phone = nextPhone;
          if (appRecord && nextPhone) appRecord.phone = nextPhone;
        }
      }

      if (typeof req.body?.schoolOrInstitution === 'string') {
        const nextSchool = cleanText(req.body.schoolOrInstitution, 160) || undefined;
        if (nextSchool !== teacher.schoolOrInstitution) {
          changes.push('School/Institution updated');
          teacher.schoolOrInstitution = nextSchool;
          if (appRecord && nextSchool) appRecord.schoolOrInstitution = nextSchool;
        }
      }

      if (typeof req.body?.qualifications === 'string') {
        const nextQual = cleanText(req.body.qualifications, 400) || undefined;
        if (nextQual !== teacher.qualifications) {
          changes.push('Qualifications updated');
          teacher.qualifications = nextQual;
          if (appRecord && nextQual) appRecord.qualifications = nextQual;
        }
      }

      if (typeof req.body?.subjectSpecialization === 'string') {
        const nextSpec = cleanText(req.body.subjectSpecialization, 240) || undefined;
        if (nextSpec !== teacher.subjectSpecialization) {
          changes.push('Subject specialization updated');
          teacher.subjectSpecialization = nextSpec;
        }
      }

      if (typeof req.body?.dateOfBirth === 'string') {
        const parsed = parseDateOfBirthInput(req.body.dateOfBirth);
        if (parsed.error) {
          res.status(400).json({ error: parsed.error });
          return;
        }
        if (parsed.value !== teacher.dateOfBirth) {
          changes.push('Date of birth updated');
          teacher.dateOfBirth = parsed.value;
          if (appRecord) appRecord.dateOfBirth = parsed.value;
        }
      }

      if (typeof req.body?.teacherStatus === 'string') {
        const nextStatus = cleanText(req.body.teacherStatus, 40) as TeacherVerificationStatus;
        if (!VALID_TEACHER_STATUSES.includes(nextStatus)) {
          res.status(400).json({ error: 'Invalid teacher verification status.' });
          return;
        }
        if (nextStatus !== teacher.teacherStatus) {
          changes.push(`Verification Status: "${teacher.teacherStatus}" → "${nextStatus}"`);
          teacher.teacherStatus = nextStatus;
          if (appRecord) {
            appRecord.status = nextStatus;
            const mappedAppStatus: TeacherApplicationStatus =
              nextStatus === 'Verified'
                ? 'Approved'
                : nextStatus === 'Rejected'
                  ? 'Rejected'
                  : 'Pending Review';
            appRecord.applicationStatus = mappedAppStatus;
            appRecord.updatedAt = nowIso;
          }
        }
      }

      if (typeof req.body?.isSuspended === 'boolean' && req.body.isSuspended !== Boolean(teacher.isSuspended)) {
        teacher.isSuspended = req.body.isSuspended;
        teacher.suspensionReason = req.body.isSuspended
          ? cleanText(req.body?.suspensionReason, 400) || 'Suspended by Administration'
          : undefined;
        changes.push(req.body.isSuspended ? 'Account suspended' : 'Suspension lifted');
      }

      if (appRecord && changes.length > 0) {
        appRecord.updatedAt = nowIso;
      }

      if (changes.length > 0) {
        createNotification(db, {
          recipientUserId: teacher.id,
          recipientRole: 'instructor',
          type: 'teacher_status_updated',
          title: 'Your Teacher Profile Was Updated',
          message: `B.H.G Administration updated your teacher profile (${changes.slice(0, 3).join('; ')}).`,
        });

        recordAdminAuditLog(db, {
          adminUserId: req.authUser!.userId,
          adminName: req.authUser!.name,
          action: 'Edited teacher profile',
          targetType: 'teacher',
          targetId: teacher.id,
          targetLabel: `${teacher.name} (${teacher.email})`,
          details: changes.join(' | '),
        });

        saveDb(db);
      }

      const catalog = buildSchedulingCatalog(db);
      res.json({ teacher: buildTeacherRecord(db, teacher, catalog), changes });
    }
  );

  // Full Teacher Subject Allocation (Assign / Change / Remove any BHG catalog subjects for verified teachers)
  app.put(
    '/api/admin/user-management/teachers/:teacherId/subjects',
    requireAdmin,
    (req: UserManagementAuthRequest, res: Response) => {
      const db = getDb();
      const teacherId = cleanText(req.params.teacherId, 120);
      const teacher = db.users.find((u) => u.id === teacherId && u.role === 'instructor');
      if (!teacher) {
        res.status(404).json({ error: 'Teacher account not found.' });
        return;
      }
      if (!isTeacherVerifiedAndApproved(teacher)) {
        res.status(403).json({
          error: 'Only approved and verified teachers can be allocated teaching subjects.',
        });
        return;
      }

      const rawKeys: unknown[] | null = Array.isArray(req.body?.subjectKeys)
        ? req.body.subjectKeys
        : Array.isArray(req.body?.subjects)
          ? req.body.subjects.map((item: { subjectKey?: unknown }) => item?.subjectKey)
          : null;
      if (!rawKeys) {
        res.status(400).json({ error: 'subjectKeys array is required.' });
        return;
      }

      const catalog = buildSchedulingCatalog(db);
      const catalogByKey = new Map(catalog.map((c) => [c.subjectKey, c]));
      const desiredKeys: string[] = Array.from(
        new Set<string>(
          rawKeys
            .filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
            .map((k) => k.trim())
        )
      );

      const invalidKeys = desiredKeys.filter((k) => !catalogByKey.has(k));
      if (invalidKeys.length > 0) {
        res.status(400).json({ error: `Unknown subject key(s): ${invalidKeys.join(', ')}` });
        return;
      }

      const nowIso = new Date().toISOString();
      const added: string[] = [];
      const removed: string[] = [];

      // Deactivate removed teacherSubjectAssignments
      for (const existing of db.teacherSubjectAssignments) {
        if (existing.teacherId === teacher.id && existing.isActive) {
          if (!desiredKeys.includes(existing.subjectKey)) {
            existing.isActive = false;
            existing.updatedAt = nowIso;
            removed.push(existing.subjectName);
          }
        }
      }

      // Activate/add new teacherSubjectAssignments
      for (const key of desiredKeys) {
        const subj = catalogByKey.get(key)!;
        const alreadyActive = db.teacherSubjectAssignments.some(
          (a) => a.teacherId === teacher.id && a.subjectKey === key && a.isActive
        );
        if (!alreadyActive) {
          db.teacherSubjectAssignments.push({
            id: `tsa-${crypto.randomBytes(6).toString('hex')}`,
            teacherId: teacher.id,
            teacherName: teacher.name,
            teacherEmail: teacher.email,
            subjectKey: subj.subjectKey,
            subjectName: subj.subjectName,
            level: subj.level,
            category: subj.category,
            programme: subj.programme,
            businessOption: subj.businessOption,
            linkedCourseId: subj.linkedCourseId,
            isActive: true,
            assignedByAdminId: req.authUser!.userId,
            assignedByAdminName: req.authUser!.name,
            assignedAt: nowIso,
            updatedAt: nowIso,
          });
          added.push(subj.subjectName);
        }
      }

      // Keep teacher.assignedSubjects strictly aligned with Admin's allocated subjects
      teacher.assignedSubjects = desiredKeys.map((k) => {
        const s = catalogByKey.get(k)!;
        return {
          subjectName: s.subjectName,
          level: s.level,
          category: s.category,
          programme: s.programme,
          businessOption: s.businessOption,
          linkedCourseId: s.linkedCourseId,
        };
      });
      teacher.subjectSpecialization = Array.from(
        new Set(teacher.assignedSubjects.map((s) => s.subjectName))
      ).join(', ');

      const appRecord = db.teacherApplications.find(
        (a) => a.id === teacher.teacherApplicationId || a.userId === teacher.id
      );
      if (appRecord) {
        appRecord.subjectsTaught = [...teacher.assignedSubjects];
        appRecord.updatedAt = nowIso;
      }

      if (added.length > 0 || removed.length > 0) {
        const summaryParts: string[] = [];
        if (added.length > 0) summaryParts.push(`Assigned: ${added.join(', ')}`);
        if (removed.length > 0) summaryParts.push(`Removed: ${removed.join(', ')}`);

        createNotification(db, {
          recipientUserId: teacher.id,
          recipientRole: 'instructor',
          type: 'teacher_subjects_updated',
          title: 'Your Assigned Teaching Subjects Have Been Updated',
          message: `${summaryParts.join(' · ')}. You can now manage classes and schedules for your assigned subjects.`,
        });

        recordAdminAuditLog(db, {
          adminUserId: req.authUser!.userId,
          adminName: req.authUser!.name,
          action: 'Updated teacher subject allocation',
          targetType: 'teacher',
          targetId: teacher.id,
          targetLabel: `${teacher.name} (${teacher.email})`,
          details: summaryParts.join(' | '),
        });
      }

      saveDb(db);
      res.json({
        teacher: buildTeacherRecord(db, teacher, catalog),
        addedSubjects: added,
        removedSubjects: removed,
      });
    }
  );
}
