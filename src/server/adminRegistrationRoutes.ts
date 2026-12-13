import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Express, NextFunction, Request, Response } from 'express';
import {
  getDb,
  hashPassword,
  isRemoteStorageConfigured,
  pushAdminNotification,
  recordAdminAuditLog,
  resolveWritableDataDir,
  safeCompareStrings,
  sanitizeText,
  saveDb,
  toPublicUser,
  type SessionPayload,
  type StoredStudentDocument,
  type StoredTeacherApplication,
  type StoredUser,
} from './db.ts';
import { isEmailDeliveryConfigured, sendPasswordResetEmail } from './mailer.ts';
import { parseDateOfBirthInput } from './birthdays.ts';
import { loadPersistedBlob, savePersistedBlob } from './storage.ts';
import { getPackageById, resolveUserTrack, SHS_PROGRAMMES } from '../lib/packages.ts';
import type {
  AdminDashboardSummary,
  AdminRegistrationCentreData,
  Course,
  PublicUser,
  RecentRegistrationItem,
  RegisteredEmailEntry,
  ShsProgramme,
  StudentAdmissionStatus,
  SubmittedDocumentEntry,
  TeacherApplication,
  TeacherDocumentRef,
} from '../types/lms.ts';

interface AdminRouteAuthRequest extends Request {
  authUser?: SessionPayload;
}

interface RegisterAdminRegistrationDeps {
  requireAuth: (req: AdminRouteAuthRequest, res: Response, next: NextFunction) => void;
  requireAdmin: (req: AdminRouteAuthRequest, res: Response, next: NextFunction) => void;
  enrichPublicUser: (user: StoredUser, courses: Course[]) => PublicUser;
  toPublicTeacherApplication: (app: StoredTeacherApplication) => TeacherApplication;
  resolvePublicBaseUrl: (req: Request) => string;
  hashRecoverySecret: (raw: string) => string;
  isValidEmail: (email: string) => boolean;
}

const VALID_STUDENT_ADMISSION_STATUSES: StudentAdmissionStatus[] = [
  'pending_review',
  'approved',
  'enrolled',
  'waitlisted',
  'suspended',
];

function getStudentDocsDir(): string {
  const dir = path.join(resolveWritableDataDir(), 'student-docs');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function resolveSafeStudentDocPath(storageFileName: string): string {
  const baseDir = path.resolve(getStudentDocsDir());
  const cleaned = path.basename(storageFileName);
  const resolved = path.resolve(baseDir, cleaned);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Invalid document path.');
  }
  return resolved;
}

function generateUniqueStudentCode(existingUsers: StoredUser[]): string {
  const year = new Date().getFullYear();
  const used = new Set(existingUsers.map((u) => u.studentCode).filter(Boolean));
  for (let i = 0; i < 40; i++) {
    const candidate = `BHG-STU-${year}-${crypto.randomInt(1000, 9999)}`;
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  return `BHG-STU-${year}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

async function validateAndPersistStudentDocument(input: {
  originalName: unknown;
  mimeType: unknown;
  base64Data: unknown;
}): Promise<
  | {
      ok: true;
      originalName: string;
      mimeType: 'application/pdf' | 'image/png' | 'image/jpeg';
      sizeBytes: number;
      storageFileName: string;
    }
  | { ok: false; error: string }
> {
  const originalName = sanitizeText(input.originalName, 140) || 'student_document';
  const rawMime = sanitizeText(input.mimeType, 60).toLowerCase();
  const normalizedMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  if (
    normalizedMime !== 'application/pdf' &&
    normalizedMime !== 'image/png' &&
    normalizedMime !== 'image/jpeg'
  ) {
    return { ok: false, error: `Unsupported file type for "${originalName}". Upload PDF, PNG, or JPG.` };
  }

  const b64 = typeof input.base64Data === 'string' ? input.base64Data.trim() : '';
  if (!b64 || !/^[A-Za-z0-9+/=]+$/.test(b64)) {
    return { ok: false, error: `Invalid file encoding for "${originalName}".` };
  }

  const buf = Buffer.from(b64, 'base64');
  if (buf.length < 16 || buf.length > 3 * 1024 * 1024) {
    return { ok: false, error: `"${originalName}" must be between 16 bytes and 3 MB.` };
  }

  const isPdf = buf.subarray(0, 5).toString('ascii') === '%PDF-';
  const isPng =
    buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isJpeg = buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;

  if (
    (normalizedMime === 'application/pdf' && !isPdf) ||
    (normalizedMime === 'image/png' && !isPng) ||
    (normalizedMime === 'image/jpeg' && !isJpeg)
  ) {
    return { ok: false, error: `"${originalName}" file content does not match ${normalizedMime}.` };
  }

  const ext = normalizedMime === 'application/pdf' ? 'pdf' : normalizedMime === 'image/png' ? 'png' : 'jpg';
  const docId = `sdoc_${crypto.randomUUID()}`;
  const storageFileName = `${docId}.${ext}`;
  const targetPath = resolveSafeStudentDocPath(storageFileName);
  fs.writeFileSync(targetPath, buf);

  if (isRemoteStorageConfigured()) {
    const persisted = await savePersistedBlob('student-docs', storageFileName, buf);
    if (!persisted) {
      try {
        fs.unlinkSync(targetPath);
      } catch {
        // ignore cleanup error
      }
      return {
        ok: false,
        error: `Unable to persist "${originalName}" to production storage. Please retry.`,
      };
    }
  }

  return {
    ok: true,
    originalName,
    mimeType: normalizedMime,
    sizeBytes: buf.length,
    storageFileName,
  };
}

export function registerAdminRegistrationRoutes(
  app: Express,
  deps: RegisterAdminRegistrationDeps
): void {
  const {
    requireAuth,
    requireAdmin,
    enrichPublicUser,
    toPublicTeacherApplication,
    resolvePublicBaseUrl,
    hashRecoverySecret,
    isValidEmail,
  } = deps;

  function buildStudentInvitation(
    req: Request,
    student: StoredUser,
    issuedByName: string
  ): {
    token: string;
    activationCode: string;
    inviteUrl: string;
    expiresAt: string;
  } {
    const db = getDb();
    const nowIso = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const token = crypto.randomBytes(24).toString('hex');
    const activationCode = String(crypto.randomInt(100000, 999999));

    for (const r of db.passwordResets) {
      if (r.userId === student.id && !r.used) {
        r.used = true;
      }
    }

    db.passwordResets.unshift({
      id: `pwr_${crypto.randomUUID()}`,
      userId: student.id,
      userName: student.name,
      email: student.email,
      role: 'student',
      purpose: 'student_invite',
      deliveryMode: isEmailDeliveryConfigured() ? 'email' : 'admin_assist',
      tokenHash: hashRecoverySecret(token),
      codeHash: hashRecoverySecret(activationCode),
      expiresAt,
      attempts: 0,
      used: false,
      issuedByName,
      createdAt: nowIso,
    });
    if (db.passwordResets.length > 200) {
      db.passwordResets = db.passwordResets.slice(0, 200);
    }

    student.invitationStatus = 'invited';
    student.invitedAt = nowIso;

    const baseUrl = resolvePublicBaseUrl(req);
    const inviteUrl = `${baseUrl}/login?tab=student&resetToken=${encodeURIComponent(token)}&email=${encodeURIComponent(
      student.email
    )}&invite=1`;

    return { token, activationCode, inviteUrl, expiresAt };
  }

  const inviteLookupRateMap = new Map<string, number[]>();
  function checkInviteLookupLimit(req: Request): boolean {
    const xff = req.headers['x-forwarded-for'];
    const ip = typeof xff === 'string' && xff.trim() ? xff.split(',')[0].trim() : req.ip || 'unknown';
    const now = Date.now();
    const windowMs = 15 * 60 * 1000;
    const recent = (inviteLookupRateMap.get(ip) || []).filter((ts) => now - ts < windowMs);
    if (recent.length >= 30) {
      inviteLookupRateMap.set(ip, recent);
      return false;
    }
    recent.push(now);
    inviteLookupRateMap.set(ip, recent);
    if (inviteLookupRateMap.size > 1000) {
      for (const [k, list] of inviteLookupRateMap.entries()) {
        if (list.every((ts) => now - ts >= windowMs)) inviteLookupRateMap.delete(k);
      }
    }
    return true;
  }

  // --- Public Safe Check for Student Invitation Link ---
  app.get('/api/auth/invite-info', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    if (!checkInviteLookupLimit(req)) {
      res.status(429).json({ valid: false, error: 'Too many invitation checks. Please wait 15 minutes and try again.' });
      return;
    }
    const email = sanitizeText(req.query.email, 120).toLowerCase();
    const token = sanitizeText(req.query.token, 160);
    if (!isValidEmail(email) || !token) {
      res.status(400).json({ valid: false, error: 'Invalid invitation link.' });
      return;
    }
    const db = getDb();
    const user = db.users.find((u) => u.email === email && u.role === 'student');
    const nowMs = Date.now();
    const record = user
      ? db.passwordResets.find(
          (r) =>
            r.userId === user.id &&
            !r.used &&
            new Date(r.expiresAt).getTime() > nowMs &&
            Boolean(r.tokenHash) &&
            safeCompareStrings(hashRecoverySecret(token), r.tokenHash!)
        )
      : undefined;

    if (!user || !record) {
      res.status(404).json({
        valid: false,
        error: 'This invitation link is invalid or has expired. Contact B.H.G Administration for a fresh link.',
      });
      return;
    }

    res.json({
      valid: true,
      studentName: user.name,
      studentCode: user.studentCode,
      gradeLevel: user.gradeLevel,
      expiresAt: record.expiresAt,
    });
  });

  // --- Unified Registration & Applications Centre Feed (Admin Only) ---
  app.get('/api/admin/registration-centre', requireAdmin, (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const db = getDb();

    const safeTimestamp = (iso: string | undefined): number => {
      const t = iso ? new Date(iso).getTime() : 0;
      return Number.isFinite(t) ? t : 0;
    };

    const students = db.users
      .filter((u) => u.role === 'student')
      .map((u) => enrichPublicUser(u, db.courses))
      .sort((a, b) => safeTimestamp(b.createdAt) - safeTimestamp(a.createdAt));

    const teachers = db.users
      .filter((u) => u.role === 'instructor')
      .map((u) => enrichPublicUser(u, db.courses))
      .sort((a, b) => safeTimestamp(b.createdAt) - safeTimestamp(a.createdAt));

    const teacherApplications = [...db.teacherApplications]
      .sort((a, b) => {
        const order: Record<string, number> = { 'Pending Verification': 0, Verified: 1, Rejected: 2 };
        const diff = (order[a.status] ?? 9) - (order[b.status] ?? 9);
        if (diff !== 0) return diff;
        return safeTimestamp(b.createdAt) - safeTimestamp(a.createdAt);
      })
      .map(toPublicTeacherApplication);

    const admissions = [...db.admissions]
      .map((adm) => ({
        ...adm,
        referenceCode: adm.referenceCode || adm.id,
        type: adm.type || 'online-tuition',
        applicantName: adm.applicantName || 'Applicant',
        subjects: Array.isArray(adm.subjects) ? adm.subjects : [],
        status: adm.status || 'pending_review',
      }))
      .sort((a, b) => safeTimestamp(b.createdAt) - safeTimestamp(a.createdAt));

    const payments = [...db.payments].sort(
      (a, b) => safeTimestamp(b.createdAt) - safeTimestamp(a.createdAt)
    );

    // Unified Submitted Documents (Teacher Applications + Student Documents)
    const documents: SubmittedDocumentEntry[] = [];
    for (const appRecord of db.teacherApplications) {
      const typedAssets: Array<{
        asset: NonNullable<typeof appRecord.cvDocument>;
        category: string;
      }> = [];
      if (appRecord.cvDocument) {
        typedAssets.push({ asset: appRecord.cvDocument, category: 'Teacher Curriculum Vitae (CV)' });
      }
      if (appRecord.profilePhoto) {
        typedAssets.push({ asset: appRecord.profilePhoto, category: 'Teacher Profile Photograph' });
      }
      if (appRecord.introVideo) {
        typedAssets.push({ asset: appRecord.introVideo, category: 'Teacher Introduction Video' });
      }
      for (const { asset, category } of typedAssets) {
        documents.push({
          id: asset.id,
          ownerType: 'teacher',
          ownerUserId: appRecord.userId,
          applicationId: appRecord.id,
          applicantName: appRecord.fullName || 'Teacher Applicant',
          applicantEmail: appRecord.email || '',
          originalName: asset.originalName || 'document',
          mimeType: asset.mimeType || 'application/pdf',
          sizeBytes: Number.isFinite(Number(asset.sizeBytes)) ? Number(asset.sizeBytes) : 0,
          uploadedAt: asset.uploadedAt || appRecord.createdAt,
          verified: Boolean(asset.verified || appRecord.documentsVerified),
          category,
          downloadPath: `/api/teacher-applications/${encodeURIComponent(appRecord.id)}/media/${encodeURIComponent(
            asset.id
          )}`,
        });
      }
      const supportingDocs = Array.isArray(appRecord.documents) ? appRecord.documents : [];
      for (const doc of supportingDocs) {
        if (!doc || !doc.id) continue;
        const pubDoc: TeacherDocumentRef = {
          id: doc.id,
          originalName: doc.originalName || 'certificate',
          mimeType: doc.mimeType || 'application/pdf',
          sizeBytes: Number.isFinite(Number(doc.sizeBytes)) ? Number(doc.sizeBytes) : 0,
          uploadedAt: doc.uploadedAt || appRecord.createdAt,
          verified: Boolean(doc.verified),
        };
        documents.push({
          id: pubDoc.id,
          ownerType: 'teacher',
          ownerUserId: appRecord.userId,
          applicationId: appRecord.id,
          applicantName: appRecord.fullName || 'Teacher Applicant',
          applicantEmail: appRecord.email || '',
          originalName: pubDoc.originalName,
          mimeType: pubDoc.mimeType,
          sizeBytes: pubDoc.sizeBytes,
          uploadedAt: pubDoc.uploadedAt,
          verified: Boolean(pubDoc.verified || appRecord.documentsVerified),
          category: 'Teacher Supporting Certificate',
          downloadPath: `/api/teacher-applications/${encodeURIComponent(appRecord.id)}/documents/${encodeURIComponent(
            pubDoc.id
          )}`,
        });
      }
    }
    for (const sdoc of Array.isArray(db.studentDocuments) ? db.studentDocuments : []) {
      if (!sdoc || !sdoc.id) continue;
      documents.push({
        id: sdoc.id,
        ownerType: 'student',
        ownerUserId: sdoc.ownerUserId,
        applicantName: sdoc.applicantName || 'Student',
        applicantEmail: sdoc.applicantEmail || '',
        originalName: sdoc.originalName || 'student_document',
        mimeType: sdoc.mimeType || 'application/pdf',
        sizeBytes: Number.isFinite(Number(sdoc.sizeBytes)) ? Number(sdoc.sizeBytes) : 0,
        uploadedAt: sdoc.uploadedAt,
        verified: Boolean(sdoc.verified),
        category: sdoc.category || 'Student Record Document',
        downloadPath: `/api/documents/student/${encodeURIComponent(sdoc.id)}`,
      });
    }
    documents.sort((a, b) => safeTimestamp(b.uploadedAt) - safeTimestamp(a.uploadedAt));

    // Unified All Registered Email Addresses Directory (deduplicated by email)
    const emailMap = new Map<string, RegisteredEmailEntry>();
    if (db.adminConfig?.claimedEmail) {
      const normalized = db.adminConfig.claimedEmail.toLowerCase();
      emailMap.set(normalized, {
        id: 'email_admin_primary',
        email: normalized,
        name: db.adminConfig.claimedName || 'B.H.G Administrator',
        accountType: 'Administrator',
        status: 'Active',
        registeredAt: db.adminConfig.claimedAt || '2026-01-01T00:00:00.000Z',
        gradeOrRole: 'Administrator',
      });
    }
    for (const u of db.users) {
      const normalized = (u.email || '').trim().toLowerCase();
      if (!normalized) continue;
      const accountType: RegisteredEmailEntry['accountType'] =
        u.role === 'instructor' ? 'Teacher' : u.role === 'admin' ? 'Administrator' : 'Student';
      const status = u.isSuspended
        ? 'Suspended'
        : u.role === 'instructor'
          ? u.teacherStatus || 'Pending Verification'
          : u.requiresPasswordSetup
            ? 'Invited (Setup Pending)'
            : u.admissionStatus === 'pending_review'
              ? 'Pending Review'
              : 'Active';
      emailMap.set(normalized, {
        id: `email_${u.id}`,
        email: normalized,
        name: u.name || 'B.H.G Member',
        accountType,
        status,
        registeredAt: u.createdAt,
        userId: u.id,
        phone: u.phone,
        gradeOrRole: u.role === 'instructor' ? u.subjectSpecialization || 'Faculty Tutor' : u.gradeLevel,
      });
    }
    for (const adm of admissions) {
      if (!adm.contactEmail) continue;
      const normalized = adm.contactEmail.trim().toLowerCase();
      if (!normalized) continue;
      if (!emailMap.has(normalized)) {
        emailMap.set(normalized, {
          id: `email_${adm.id}`,
          email: normalized,
          name: adm.applicantName || 'Applicant',
          accountType: 'Applicant',
          status: (adm.status || 'pending_review').replace(/_/g, ' '),
          registeredAt: adm.createdAt,
          phone: adm.contactPhone,
          gradeOrRole: adm.gradeLevel || adm.type,
        });
      }
    }
    const emails = Array.from(emailMap.values()).sort(
      (a, b) => safeTimestamp(b.registeredAt) - safeTimestamp(a.registeredAt)
    );

    // Recent Registrations & Submissions feed (newest 25)
    const recentItems: RecentRegistrationItem[] = [
      ...students.map((s): RecentRegistrationItem => ({
        id: `rec_stu_${s.id}`,
        kind: 'student_account',
        name: s.name || 'Student',
        email: s.email || '',
        detail: `${s.gradeLevel || 'Student'}${s.tuitionPackageName ? ` · ${s.tuitionPackageName}` : ''}${
          s.registrationSource === 'admin_manual' ? ' · Direct Admin Enrollment' : ''
        }`,
        status: s.isSuspended
          ? 'Suspended'
          : s.requiresPasswordSetup
            ? 'Invited'
            : s.admissionStatus || ((Array.isArray(s.grantedCourseIds) ? s.grantedCourseIds.length : 0) > 0 ? 'Active' : 'Registered'),
        createdAt: s.createdAt,
        targetId: s.id,
      })),
      ...teacherApplications.map((t): RecentRegistrationItem => ({
        id: `rec_tch_${t.id}`,
        kind: 'teacher_application',
        name: t.fullName || 'Teacher Applicant',
        email: t.email || '',
        detail: `${(Array.isArray(t.subjectsTaught) ? t.subjectsTaught : []).map((s) => s?.subjectName).filter(Boolean).slice(0, 3).join(', ') || 'Faculty Application'} · ${(Array.isArray(t.documents) ? t.documents : []).length} doc(s)`,
        status: t.status || 'Pending Verification',
        createdAt: t.createdAt,
        targetId: t.id,
      })),
      ...admissions.map((a): RecentRegistrationItem => ({
        id: `rec_adm_${a.id}`,
        kind: 'student_admission',
        name: a.applicantName || 'Applicant',
        email: a.contactEmail || 'No email provided',
        detail: `${(a.type || 'admission').replace(/-/g, ' ').toUpperCase()} · ${a.gradeLevel || a.location || a.referenceCode}`,
        status: (a.status || 'pending_review').replace(/_/g, ' '),
        createdAt: a.createdAt,
        targetId: a.id,
      })),
      ...payments.map((p): RecentRegistrationItem => ({
        id: `rec_pay_${p.id}`,
        kind: 'package_request',
        name: p.userName || 'Student',
        email: p.userEmail || '',
        detail: `${p.packageName || 'Tuition Package'} · GHS ${p.priceGhs ?? 0} (${p.paymentMethod || 'Payment'})`,
        status: (p.status || 'pending_verification').replace(/_/g, ' '),
        createdAt: p.createdAt,
        targetId: p.id,
      })),
    ]
      .sort((a, b) => safeTimestamp(b.createdAt) - safeTimestamp(a.createdAt))
      .slice(0, 25);

    const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const recentSubmissionsCount = recentItems.filter(
      (item) => new Date(item.createdAt).getTime() >= sevenDaysAgoMs
    ).length;

    const summary: AdminDashboardSummary = {
      totalRegisteredStudents: students.length,
      totalRegisteredTeachers: teachers.length,
      pendingStudentApplications:
        admissions.filter((a) => a.status === 'pending_review').length +
        students.filter((s) => s.admissionStatus === 'pending_review').length,
      pendingTeacherApplications: teacherApplications.filter((a) => a.status === 'Pending Verification').length,
      verifiedTeachers: teachers.filter((t) => t.teacherStatus === 'Verified' && !t.isSuspended).length,
      totalRegisteredEmails: emails.length,
      pendingPackageRequests: payments.filter((p) => p.status === 'pending_verification').length,
      recentSubmissionsCount,
      unreadNotificationsCount: db.adminNotifications.filter((n) => !n.reviewed).length,
    };

    const payload: AdminRegistrationCentreData = {
      summary,
      students,
      admissions,
      teacherApplications,
      teachers,
      payments,
      enrollments: db.enrollments,
      documents,
      emails,
      recentRegistrations: recentItems,
      notifications: db.adminNotifications.slice(0, 100),
      auditLogs: db.adminAuditLogs.slice(0, 100),
    };

    res.json(payload);
  });

  // --- Part 3: Administrator Direct Student Enrollment (Admin Only) ---
  app.post('/api/admin/students', requireAdmin, async (req: AdminRouteAuthRequest, res) => {
    const name = sanitizeText(req.body?.name, 100);
    const email = sanitizeText(req.body?.email, 120).toLowerCase();
    const phone = sanitizeText(req.body?.phone, 40);
    const parentContact = sanitizeText(req.body?.parentContact, 100);
    const academicCategory = sanitizeText(req.body?.academicCategory, 60);
    const gradeLevel = sanitizeText(req.body?.gradeLevel, 40) || 'JHS 3 / BECE';
    const shsProgrammeRaw = sanitizeText(req.body?.shsProgramme, 30);
    const shsProgramme: ShsProgramme | undefined = SHS_PROGRAMMES.includes(shsProgrammeRaw as ShsProgramme)
      ? (shsProgrammeRaw as ShsProgramme)
      : undefined;
    const academicYear = sanitizeText(req.body?.academicYear, 30) || `${new Date().getFullYear()}/${new Date().getFullYear() + 1}`;
    const academicTerm = sanitizeText(req.body?.academicTerm, 30) || 'Term 1';
    const tuitionPackageId = sanitizeText(req.body?.tuitionPackageId, 40);
    const admissionStatusRaw = sanitizeText(req.body?.admissionStatus, 30) as StudentAdmissionStatus;
    const admissionStatus: StudentAdmissionStatus = VALID_STUDENT_ADMISSION_STATUSES.includes(admissionStatusRaw)
      ? admissionStatusRaw
      : 'enrolled';

    if (name.length < 2) {
      res.status(400).json({ error: 'Please enter the student full name (at least 2 characters).' });
      return;
    }
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Please enter a valid student Gmail or email address.' });
      return;
    }

    const db = getDb();
    if (
      db.users.some((u) => u.email.toLowerCase() === email) ||
      (db.adminConfig?.claimedEmail && db.adminConfig.claimedEmail.toLowerCase() === email)
    ) {
      res.status(409).json({
        error: 'An account with this email address already exists on B.H.G Education.',
      });
      return;
    }

    const resolvedTrack = resolveUserTrack(gradeLevel);
    const validCourseIds = new Set(db.courses.filter((c) => c.level === resolvedTrack).map((c) => c.id));
    const selectedCourseIds: string[] = Array.isArray(req.body?.selectedCourseIds)
      ? Array.from(
          new Set<string>(
            req.body.selectedCourseIds
              .map((id: unknown) => sanitizeText(id, 80))
              .filter((id: string) => validCourseIds.has(id))
          )
        )
      : [];

    const selectedSubjectsInput: string[] = Array.isArray(req.body?.selectedSubjects)
      ? req.body.selectedSubjects.map((s: unknown) => sanitizeText(s, 80)).filter((s: string) => Boolean(s))
      : [];
    const derivedSubjects: string[] =
      selectedSubjectsInput.length > 0
        ? Array.from(new Set<string>(selectedSubjectsInput)).slice(0, 20)
        : db.courses
            .filter((c) => selectedCourseIds.includes(c.id))
            .map((c) => c.subjectName || c.subject);

    const pkg = tuitionPackageId ? getPackageById(tuitionPackageId) : undefined;
    const nowIso = new Date().toISOString();
    const studentId = `usr_${crypto.randomUUID()}`;
    const studentCode = generateUniqueStudentCode(db.users);
    // Unreachable random temporary password until student completes secure invitation password setup
    const { hash, salt } = hashPassword(crypto.randomBytes(24).toString('hex'));

    const subjectAccess: StoredUser['subjectAccess'] = {};
    for (const cId of selectedCourseIds) {
      subjectAccess[cId] = {
        courseId: cId,
        status: 'pending',
        requestedAt: nowIso,
        note: pkg
          ? `Assigned via Direct Admin Enrollment (${pkg.name}) — awaiting payment / admin access unlock`
          : 'Assigned via Direct Admin Enrollment — awaiting payment / admin access unlock',
      };
    }

    const parsedDob = parseDateOfBirthInput(req.body?.dateOfBirth);
    if (parsedDob.error) {
      res.status(400).json({ error: parsedDob.error });
      return;
    }
    const birthdayVisibility =
      typeof req.body?.birthdayVisibility === 'boolean' ? req.body.birthdayVisibility : true;

    const newStudent: StoredUser = {
      id: studentId,
      studentCode,
      name,
      email,
      role: 'student',
      gradeLevel,
      academicCategory: academicCategory || resolvedTrack,
      academicYear,
      academicTerm,
      shsProgramme: resolvedTrack === 'SHS / WASSCE' ? shsProgramme || 'Science' : undefined,
      phone: phone || undefined,
      parentContact: parentContact || undefined,
      dateOfBirth: parsedDob.value,
      birthdayVisibility,
      selectedSubjects: derivedSubjects,
      selectedCourseIds,
      tuitionPackageId: pkg?.id,
      tuitionPackageName: pkg?.name,
      admissionStatus,
      registrationSource: 'admin_manual',
      requiresPasswordSetup: true,
      invitationStatus: 'invited',
      invitedAt: nowIso,
      isSuspended: admissionStatus === 'suspended',
      // Payment & subject-access controls remain strictly enforced — never auto-marked paid
      grantedCourseIds: [],
      subjectAccess,
      passwordHash: hash,
      salt,
      createdAt: nowIso,
    };

    db.users.push(newStudent);

    const invite = buildStudentInvitation(req, newStudent, req.authUser!.name);

    pushAdminNotification(db, {
      type: 'student_manual_enrolled',
      title: 'Direct Student Enrollment Created',
      message: `${name} (${studentCode}) was enrolled in ${gradeLevel} by ${req.authUser!.name}. Invitation setup link generated.`,
      targetType: 'student',
      targetId: studentId,
      applicantName: name,
      applicantEmail: email,
    });

    recordAdminAuditLog(db, {
      adminUserId: req.authUser!.userId,
      adminName: req.authUser!.name,
      action: 'direct_student_enrolled',
      targetType: 'student',
      targetId: studentId,
      targetLabel: `${name} (${email})`,
      details: `Code: ${studentCode} · Class: ${gradeLevel} · Package: ${pkg?.name || 'None'} · Subjects: ${derivedSubjects.length} · Payment Status: Unpaid (Access controls preserved)`,
    });

    saveDb(db);

    let emailSent = false;
    if (isEmailDeliveryConfigured()) {
      const sent = await sendPasswordResetEmail({
        toEmail: email,
        recipientName: name,
        roleLabel: 'Student',
        code: invite.activationCode,
        resetUrl: invite.inviteUrl,
      }).catch(() => ({ delivered: false }));
      emailSent = Boolean(sent.delivered);
    }

    res.status(201).json({
      student: enrichPublicUser(newStudent, db.courses),
      studentCode,
      invitation: {
        inviteUrl: invite.inviteUrl,
        activationCode: invite.activationCode,
        expiresAt: invite.expiresAt,
        emailSent,
      },
    });
  });

  // --- Part 4: Edit Student Profile, Class/Grade, Subjects, Tuition Package ---
  app.patch('/api/admin/students/:studentId', requireAdmin, (req: AdminRouteAuthRequest, res) => {
    const db = getDb();
    const student = db.users.find((u) => u.id === req.params.studentId && u.role === 'student');
    if (!student) {
      res.status(404).json({ error: 'Student account not found.' });
      return;
    }

    const changes: string[] = [];

    if (typeof req.body?.name === 'string') {
      const nextName = sanitizeText(req.body.name, 100);
      if (nextName.length < 2) {
        res.status(400).json({ error: 'Student name must be at least 2 characters.' });
        return;
      }
      if (nextName !== student.name) {
        student.name = nextName;
        changes.push(`name="${nextName}"`);
      }
    }

    if (typeof req.body?.phone === 'string') {
      student.phone = sanitizeText(req.body.phone, 40) || undefined;
      changes.push('phone updated');
    }
    if (typeof req.body?.parentContact === 'string') {
      student.parentContact = sanitizeText(req.body.parentContact, 100) || undefined;
      changes.push('parent contact updated');
    }
    if ('dateOfBirth' in (req.body || {})) {
      const parsedDob = parseDateOfBirthInput(req.body.dateOfBirth);
      if (parsedDob.error) {
        res.status(400).json({ error: parsedDob.error });
        return;
      }
      student.dateOfBirth = parsedDob.value;
      changes.push('date of birth updated');
    }
    if (typeof req.body?.birthdayVisibility === 'boolean') {
      student.birthdayVisibility = req.body.birthdayVisibility;
      changes.push(`birthdayVisibility=${req.body.birthdayVisibility}`);
    }
    if (typeof req.body?.academicCategory === 'string') {
      student.academicCategory = sanitizeText(req.body.academicCategory, 60) || undefined;
    }
    if (typeof req.body?.academicYear === 'string') {
      student.academicYear = sanitizeText(req.body.academicYear, 30) || undefined;
    }
    if (typeof req.body?.academicTerm === 'string') {
      student.academicTerm = sanitizeText(req.body.academicTerm, 30) || undefined;
    }
    if (typeof req.body?.gradeLevel === 'string') {
      const nextGrade = sanitizeText(req.body.gradeLevel, 40);
      if (nextGrade) {
        student.gradeLevel = nextGrade;
        const nextTrack = resolveUserTrack(nextGrade);
        if (!student.academicCategory || ['Upper Primary', 'JHS / BECE', 'SHS / WASSCE'].includes(student.academicCategory)) {
          student.academicCategory = nextTrack;
        }
        changes.push(`class="${nextGrade}"`);
      }
    }
    if (typeof req.body?.shsProgramme === 'string') {
      const prog = sanitizeText(req.body.shsProgramme, 30);
      student.shsProgramme = SHS_PROGRAMMES.includes(prog as ShsProgramme) ? (prog as ShsProgramme) : undefined;
    }
    if (typeof req.body?.tuitionPackageId === 'string') {
      const pkgId = sanitizeText(req.body.tuitionPackageId, 40);
      if (!pkgId) {
        student.tuitionPackageId = undefined;
        student.tuitionPackageName = undefined;
      } else {
        const pkg = getPackageById(pkgId);
        if (pkg) {
          student.tuitionPackageId = pkg.id;
          student.tuitionPackageName = pkg.name;
          changes.push(`package="${pkg.name}"`);
        }
      }
    }
    if (typeof req.body?.admissionStatus === 'string') {
      const nextStatus = sanitizeText(req.body.admissionStatus, 30) as StudentAdmissionStatus;
      if (VALID_STUDENT_ADMISSION_STATUSES.includes(nextStatus)) {
        student.admissionStatus = nextStatus;
        if (nextStatus === 'suspended') {
          student.isSuspended = true;
        } else if (student.isSuspended) {
          student.isSuspended = false;
          student.suspensionReason = undefined;
        }
        changes.push(`status="${nextStatus}"`);
      }
    }
    if (Array.isArray(req.body?.selectedCourseIds)) {
      const track = resolveUserTrack(student.gradeLevel);
      const validIds = new Set(db.courses.filter((c) => c.level === track).map((c) => c.id));
      const nextIds: string[] = Array.from(
        new Set<string>(
          req.body.selectedCourseIds
            .map((x: unknown) => sanitizeText(x, 80))
            .filter((x: string) => validIds.has(x))
        )
      );
      student.selectedCourseIds = nextIds;
      student.selectedSubjects = db.courses
        .filter((c) => nextIds.includes(c.id))
        .map((c) => c.subjectName || c.subject);
      changes.push(`subjects=${nextIds.length}`);
    } else if (Array.isArray(req.body?.selectedSubjects)) {
      student.selectedSubjects = Array.from(
        new Set<string>(
          req.body.selectedSubjects.map((s: unknown) => sanitizeText(s, 80)).filter((s: string) => Boolean(s))
        )
      ).slice(0, 20);
      changes.push(`subjects=${student.selectedSubjects.length}`);
    }

    if (!student.studentCode) {
      student.studentCode = generateUniqueStudentCode(db.users);
    }

    recordAdminAuditLog(db, {
      adminUserId: req.authUser!.userId,
      adminName: req.authUser!.name,
      action: 'update_student_profile',
      targetType: 'student',
      targetId: student.id,
      targetLabel: `${student.name} (${student.email})`,
      details: changes.join(', ') || 'Profile updated',
    });

    saveDb(db);
    res.json({ student: enrichPublicUser(student, db.courses) });
  });

  // --- Part 4: Activate or Suspend Student Account ---
  app.patch('/api/admin/students/:studentId/status', requireAdmin, (req: AdminRouteAuthRequest, res) => {
    const db = getDb();
    const student = db.users.find((u) => u.id === req.params.studentId && u.role === 'student');
    if (!student) {
      res.status(404).json({ error: 'Student account not found.' });
      return;
    }

    const suspended = Boolean(req.body?.suspended);
    const reason = sanitizeText(req.body?.reason, 300);
    student.isSuspended = suspended;
    student.suspensionReason = suspended
      ? reason || 'Account suspended by B.H.G Administration.'
      : undefined;
    student.admissionStatus = suspended
      ? 'suspended'
      : student.admissionStatus === 'suspended'
        ? 'enrolled'
        : student.admissionStatus || 'enrolled';

    recordAdminAuditLog(db, {
      adminUserId: req.authUser!.userId,
      adminName: req.authUser!.name,
      action: suspended ? 'suspend_student_account' : 'activate_student_account',
      targetType: 'student',
      targetId: student.id,
      targetLabel: `${student.name} (${student.email})`,
      details: suspended ? student.suspensionReason : 'Account reactivated',
    });

    saveDb(db);
    res.json({ student: enrichPublicUser(student, db.courses) });
  });

  // --- Part 3/4: Issue / Re-issue Student Account Invitation ---
  app.post('/api/admin/students/:studentId/invite', requireAdmin, async (req: AdminRouteAuthRequest, res) => {
    const db = getDb();
    const student = db.users.find((u) => u.id === req.params.studentId && u.role === 'student');
    if (!student) {
      res.status(404).json({ error: 'Student account not found.' });
      return;
    }

    const invite = buildStudentInvitation(req, student, req.authUser!.name);

    recordAdminAuditLog(db, {
      adminUserId: req.authUser!.userId,
      adminName: req.authUser!.name,
      action: 'issue_student_invitation',
      targetType: 'student',
      targetId: student.id,
      targetLabel: `${student.name} (${student.email})`,
      details: `Invitation expires ${invite.expiresAt}`,
    });

    saveDb(db);

    let emailSent = false;
    if (isEmailDeliveryConfigured()) {
      const sent = await sendPasswordResetEmail({
        toEmail: student.email,
        recipientName: student.name,
        roleLabel: 'Student',
        code: invite.activationCode,
        resetUrl: invite.inviteUrl,
      }).catch(() => ({ delivered: false }));
      emailSent = Boolean(sent.delivered);
    }

    res.json({
      student: enrichPublicUser(student, db.courses),
      invitation: {
        inviteUrl: invite.inviteUrl,
        activationCode: invite.activationCode,
        expiresAt: invite.expiresAt,
        emailSent,
      },
    });
  });

  // --- Part 2C: Upload & Securely Download Student Documents ---
  app.post('/api/admin/documents/student', requireAdmin, async (req: AdminRouteAuthRequest, res) => {
    const db = getDb();
    const studentId = sanitizeText(req.body?.studentId, 80);
    const category = sanitizeText(req.body?.category, 80) || 'Student Admission Document';
    const student = db.users.find((u) => u.id === studentId && u.role === 'student');
    if (!student) {
      res.status(404).json({ error: 'Target student account was not found.' });
      return;
    }

    const result = await validateAndPersistStudentDocument({
      originalName: req.body?.originalName,
      mimeType: req.body?.mimeType,
      base64Data: req.body?.base64Data,
    });
    if (result.ok === false) {
      res.status(400).json({ error: result.error });
      return;
    }

    const doc: StoredStudentDocument = {
      id: `sdoc_${crypto.randomUUID()}`,
      ownerUserId: student.id,
      applicantName: student.name,
      applicantEmail: student.email,
      originalName: result.originalName,
      mimeType: result.mimeType,
      sizeBytes: result.sizeBytes,
      category,
      storageFileName: result.storageFileName,
      verified: true,
      uploadedByName: req.authUser!.name,
      uploadedAt: new Date().toISOString(),
    };

    db.studentDocuments.unshift(doc);

    pushAdminNotification(db, {
      type: 'document_submitted',
      title: 'Student Document Uploaded',
      message: `${result.originalName} was attached to ${student.name}'s student file.`,
      targetType: 'document',
      targetId: doc.id,
      applicantName: student.name,
      applicantEmail: student.email,
    });

    recordAdminAuditLog(db, {
      adminUserId: req.authUser!.userId,
      adminName: req.authUser!.name,
      action: 'upload_student_document',
      targetType: 'document',
      targetId: doc.id,
      targetLabel: `${result.originalName} (${student.name})`,
      details: category,
    });

    saveDb(db);

    const entry: SubmittedDocumentEntry = {
      id: doc.id,
      ownerType: 'student',
      ownerUserId: doc.ownerUserId,
      applicantName: doc.applicantName,
      applicantEmail: doc.applicantEmail,
      originalName: doc.originalName,
      mimeType: doc.mimeType,
      sizeBytes: doc.sizeBytes,
      uploadedAt: doc.uploadedAt,
      verified: doc.verified,
      category: doc.category,
      downloadPath: `/api/documents/student/${encodeURIComponent(doc.id)}`,
    };
    res.status(201).json({ document: entry });
  });

  app.get('/api/documents/student/:docId', requireAuth, async (req: AdminRouteAuthRequest, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const db = getDb();
    const doc = db.studentDocuments.find((d) => d.id === req.params.docId);
    if (!doc) {
      res.status(404).json({ error: 'Student document not found.' });
      return;
    }

    const session = req.authUser!;
    if (session.role !== 'admin' && session.userId !== doc.ownerUserId) {
      res.status(403).json({ error: 'Access denied to private student document.' });
      return;
    }

    try {
      const safePath = resolveSafeStudentDocPath(doc.storageFileName);
      const safeFileName = doc.originalName.replace(/["\\\r\n]/g, '_');
      const disposition = req.query.inline === '1' ? 'inline' : 'attachment';
      res.setHeader('Content-Type', doc.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Disposition', `${disposition}; filename="${safeFileName}"`);

      if (fs.existsSync(safePath)) {
        res.sendFile(safePath);
        return;
      }

      const remoteBuf = await loadPersistedBlob('student-docs', doc.storageFileName);
      if (remoteBuf) {
        res.send(remoteBuf);
        return;
      }

      res.status(404).json({ error: 'Document file is unavailable on server storage.' });
    } catch {
      res.status(400).json({ error: 'Invalid document reference.' });
    }
  });

  // --- Part 6: Admin Notifications Review Controls ---
  app.post('/api/admin/notifications/:notificationId/read', requireAdmin, (req: AdminRouteAuthRequest, res) => {
    const db = getDb();
    const item = db.adminNotifications.find((n) => n.id === req.params.notificationId);
    if (!item) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    item.reviewed = true;
    item.reviewedAt = new Date().toISOString();
    item.reviewedBy = req.authUser!.name;
    saveDb(db);
    res.json({ notification: item });
  });

  app.post('/api/admin/notifications/read-all', requireAdmin, (req: AdminRouteAuthRequest, res) => {
    const db = getDb();
    const nowIso = new Date().toISOString();
    let updatedCount = 0;
    for (const n of db.adminNotifications) {
      if (!n.reviewed) {
        n.reviewed = true;
        n.reviewedAt = nowIso;
        n.reviewedBy = req.authUser!.name;
        updatedCount += 1;
      }
    }
    saveDb(db);
    res.json({ ok: true, updatedCount });
  });
}
