import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api, ApiRequestError, registerUnauthorizedHandler, setAuthToken } from '../lib/api';
import type { Enrollment, PublicUser, ShsProgramme, TeacherAssignedSubject } from '../types/lms';

interface AuthContextValue {
  user: PublicUser | null;
  authLoading: boolean;
  sessionExpiredNotice: string;
  clearSessionExpiredNotice: () => void;
  enrollments: Enrollment[];
  login: (email: string, password: string, expectedRole?: 'student' | 'instructor') => Promise<PublicUser>;
  register: (payload: {
    name: string;
    email: string;
    password: string;
    gradeLevel: string;
    shsProgramme?: ShsProgramme;
    phone?: string;
    parentContact?: string;
    dateOfBirth?: string;
    birthdayVisibility?: boolean;
    tuitionPackageId?: string;
    selectedSubjects?: string[];
    role: 'student' | 'instructor';
    subjectSpecialization?: string;
    assignedSubjects?: TeacherAssignedSubject[];
  }) => Promise<PublicUser>;
  adminLogin: (passcode: string) => Promise<PublicUser>;
  claimAdmin: (payload: { name: string; email: string; passcode: string }) => Promise<PublicUser>;
  establishSession: (token: string, nextUser: PublicUser) => Promise<PublicUser>;
  logout: () => void;
  refreshMe: () => Promise<PublicUser | null>;
  refreshEnrollments: () => Promise<void>;
  upsertEnrollment: (enrollment: Enrollment) => void;
  enrollInCourse: (courseId: string) => Promise<Enrollment>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState<string>('');
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const userRef = useRef<PublicUser | null>(null);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const clearSessionExpiredNotice = useCallback(() => {
    setSessionExpiredNotice('');
  }, []);

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      if (!userRef.current) return;
      setAuthToken(null);
      setUser(null);
      setEnrollments([]);
      setSessionExpiredNotice('Your session has expired. Please sign in again to continue.');
    });
    return () => {
      registerUnauthorizedHandler(null);
    };
  }, []);

  const refreshEnrollments = useCallback(async () => {
    try {
      const res = await api.getEnrollments();
      setEnrollments(Array.isArray(res?.enrollments) ? res.enrollments : []);
    } catch {
      setEnrollments([]);
    }
  }, []);

  const refreshMe = useCallback(async () => {
    try {
      const res = await api.getMe();
      if (res.token) {
        setAuthToken(res.token);
      }
      setUser(res.user);
      setSessionExpiredNotice('');
      await refreshEnrollments();
      return res.user;
    } catch (err) {
      if (err instanceof ApiRequestError && (err.status === 401 || err.status === 403)) {
        const hadUser = Boolean(userRef.current);
        setAuthToken(null);
        setUser(null);
        setEnrollments([]);
        if (err.status === 403) {
          setSessionExpiredNotice(err.message);
        } else if (hadUser) {
          setSessionExpiredNotice('Your session has expired. Please sign in again to continue.');
        }
      }
      return null;
    }
  }, [refreshEnrollments]);

  useEffect(() => {
    let active = true;
    refreshMe().finally(() => {
      if (active) {
        setAuthLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [refreshMe]);

  const applySession = useCallback(async (token: string, nextUser: PublicUser) => {
    setAuthToken(token);
    setUser(nextUser);
    setSessionExpiredNotice('');
    setAuthLoading(false);
    try {
      const res = await api.getEnrollments();
      setEnrollments(Array.isArray(res?.enrollments) ? res.enrollments : []);
    } catch {
      setEnrollments([]);
    }
    return nextUser;
  }, []);

  const login = useCallback(
    async (email: string, password: string, expectedRole?: 'student' | 'instructor') => {
      const res = await api.login({ email, password, expectedRole });
      return applySession(res.token, res.user);
    },
    [applySession]
  );

  const register = useCallback(
    async (payload: {
      name: string;
      email: string;
      password: string;
      gradeLevel: string;
      shsProgramme?: ShsProgramme;
      phone?: string;
      parentContact?: string;
      dateOfBirth?: string;
      birthdayVisibility?: boolean;
      tuitionPackageId?: string;
      selectedSubjects?: string[];
      role: 'student' | 'instructor';
      subjectSpecialization?: string;
      assignedSubjects?: TeacherAssignedSubject[];
    }) => {
      const res = await api.register(payload);
      return applySession(res.token, res.user);
    },
    [applySession]
  );

  const adminLogin = useCallback(
    async (passcode: string) => {
      const res = await api.adminLogin({ passcode });
      return applySession(res.token, res.user);
    },
    [applySession]
  );

  const claimAdmin = useCallback(
    async (payload: { name: string; email: string; passcode: string }) => {
      const res = await api.claimAdmin(payload);
      return applySession(res.token, res.user);
    },
    [applySession]
  );

  const logout = useCallback(() => {
    setAuthToken(null);
    setUser(null);
    setEnrollments([]);
    setSessionExpiredNotice('');
    api.logout().catch(() => {});
  }, []);

  const upsertEnrollment = useCallback((enrollment: Enrollment) => {
    setEnrollments((prev) => {
      const exists = prev.some((e) => e.id === enrollment.id);
      return exists ? prev.map((e) => (e.id === enrollment.id ? enrollment : e)) : [...prev, enrollment];
    });
  }, []);

  const enrollInCourse = useCallback(
    async (courseId: string) => {
      const res = await api.enrollInCourse(courseId);
      upsertEnrollment(res.enrollment);
      return res.enrollment;
    },
    [upsertEnrollment]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        authLoading,
        sessionExpiredNotice,
        clearSessionExpiredNotice,
        enrollments,
        login,
        register,
        adminLogin,
        claimAdmin,
        establishSession: applySession,
        logout,
        refreshMe,
        refreshEnrollments,
        upsertEnrollment,
        enrollInCourse,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
