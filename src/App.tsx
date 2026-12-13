import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Link, Route, Routes, useLocation } from 'react-router-dom';
import { AppErrorBoundary, SectionErrorBoundary } from './components/ErrorBoundary';
import { IncomingCallBanner } from './components/IncomingCallBanner';
import { Footer, Navbar, ScrollToTop } from './components/Layout';
import { SeoManager } from './components/SeoManager';
import { AuthProvider } from './context/AuthContext';
import { FirebaseProvider } from './context/FirebaseContext';
import { attemptChunkReloadOnce, isChunkLoadError, reportClientError } from './lib/errorReporting';
import { HomePage } from './pages/HomePage';

function lazyNamed<T extends Record<string, React.ComponentType<unknown>>, K extends keyof T>(
  loader: () => Promise<T>,
  exportName: K
) {
  return lazy(async () => {
    try {
      const mod = await loader();
      const Component = mod?.[exportName];
      if (!Component) {
        throw new Error(`Module export "${String(exportName)}" was unavailable.`);
      }
      return { default: Component };
    } catch (firstErr) {
      // Retry once after a short delay to absorb transient network/CDN hiccups
      await new Promise((resolve) => window.setTimeout(resolve, 350));
      try {
        const mod = await loader();
        const Component = mod?.[exportName];
        if (!Component) {
          throw new Error(`Module export "${String(exportName)}" was unavailable.`);
        }
        return { default: Component };
      } catch (retryErr) {
        const chunkErr = isChunkLoadError(retryErr) || isChunkLoadError(firstErr);
        reportClientError({
          origin: chunkErr ? 'chunk_load' : 'frontend',
          component: String(exportName),
          operation: 'lazy.import',
          message: retryErr instanceof Error ? retryErr.message : String(retryErr || 'Failed to load page module'),
        });
        if (chunkErr && attemptChunkReloadOnce()) {
          // Keep Suspense spinner active while the browser reloads to the latest build
          return new Promise<never>(() => {});
        }
        throw retryErr;
      }
    }
  });
}

const AdminConsolePage = lazyNamed(() => import('./pages/AdminConsolePage'), 'AdminConsolePage');
const CourseDetailPage = lazyNamed(() => import('./pages/CourseDetailPage'), 'CourseDetailPage');
const CoursePlayerPage = lazyNamed(() => import('./pages/CoursePlayerPage'), 'CoursePlayerPage');
const CoursesPage = lazyNamed(() => import('./pages/CoursesPage'), 'CoursesPage');
const LeadershipPage = lazyNamed(() => import('./pages/LeadershipPage'), 'LeadershipPage');
const LiveClassroomPage = lazyNamed(() => import('./pages/LiveClassroomPage'), 'LiveClassroomPage');
const LoginPage = lazyNamed(() => import('./pages/LoginPage'), 'LoginPage');
const MeetingsPage = lazyNamed(() => import('./pages/MeetingsPage'), 'MeetingsPage');
const PackagesPage = lazyNamed(() => import('./pages/PackagesPage'), 'PackagesPage');
const BECERegistrationPage = lazyNamed(() => import('./pages/ServiceForms'), 'BECERegistrationPage');
const HomeTuitionPage = lazyNamed(() => import('./pages/ServiceForms'), 'HomeTuitionPage');
const OnlineTuitionPage = lazyNamed(() => import('./pages/ServiceForms'), 'OnlineTuitionPage');
const StudentExamRunnerPage = lazyNamed(() => import('./pages/StudentExamRunnerPage'), 'StudentExamRunnerPage');
const StudentPortalPage = lazyNamed(() => import('./pages/StudentPortalPage'), 'StudentPortalPage');
const TeacherApplicationPage = lazyNamed(() => import('./pages/TeacherApplicationPage'), 'TeacherApplicationPage');
const TeacherDashboardPage = lazyNamed(() => import('./pages/TeacherDashboardPage'), 'TeacherDashboardPage');
const TeacherSchedulePage = lazyNamed(() => import('./pages/TeacherSchedulePage'), 'TeacherSchedulePage');

const RouteLoadingFallback: React.FC = () => (
  <div className="pt-36 pb-24 px-6 min-h-[70vh] bg-brand-offwhite flex items-center justify-center">
    <div className="flex flex-col items-center gap-3 text-center">
      <div className="w-8 h-8 rounded-full border-2 border-brand-navy/20 border-t-brand-gold animate-spin" />
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-navy/60">
        Loading B.H.G Education Consult...
      </p>
    </div>
  </div>
);

const NotFoundPage: React.FC = () => (
  <div className="pt-36 pb-24 px-6 min-h-[75vh] bg-brand-offwhite flex items-center justify-center">
    <div className="max-w-lg w-full bg-white rounded-2xl border border-brand-navy/10 p-8 sm:p-10 text-center space-y-5">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-gold">
        B.H.G Education Consult
      </p>
      <h1 className="font-serif text-3xl sm:text-4xl font-bold text-brand-navy">Page Not Found</h1>
      <p className="text-sm text-brand-navy/70 leading-relaxed">
        The link you opened does not match an active page on B.H.G Education Consult. You can return to the homepage
        or browse our tuition programmes below.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
        <Link
          to="/"
          className="px-6 py-2.5 rounded-lg bg-brand-navy hover:bg-brand-gold text-white text-xs font-semibold transition-colors"
        >
          Back to Homepage
        </Link>
        <Link
          to="/courses"
          className="px-6 py-2.5 rounded-lg border border-brand-navy/20 hover:border-brand-gold text-brand-navy text-xs font-semibold transition-colors"
        >
          Explore Courses
        </Link>
      </div>
    </div>
  </div>
);

const RoutedAppContent: React.FC = () => {
  const location = useLocation();
  const routeKey = `${location.pathname}${location.search}`;

  return (
    <>
      <SeoManager />
      <div className="min-h-screen selection:bg-brand-gold selection:text-white bg-brand-offwhite flex flex-col">
        <ScrollToTop />
        <Navbar />
        <SectionErrorBoundary sectionName="Incoming Call Banner" silent resetKey={routeKey}>
          <IncomingCallBanner />
        </SectionErrorBoundary>
        <main className="flex-grow">
          <AppErrorBoundary resetKey={routeKey}>
            <Suspense fallback={<RouteLoadingFallback />}>
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/leadership" element={<LeadershipPage />} />
                <Route path="/ceo/james-nii-trebi-ahuloo" element={<LeadershipPage />} />
                <Route path="/courses" element={<CoursesPage />} />
                <Route path="/packages" element={<PackagesPage />} />
                <Route path="/courses/:courseId" element={<CourseDetailPage />} />
                <Route path="/learn/:courseId" element={<CoursePlayerPage />} />
                <Route path="/classroom" element={<LiveClassroomPage />} />
                <Route path="/meetings" element={<MeetingsPage />} />
                <Route path="/portal" element={<StudentPortalPage />} />
                <Route path="/exams/:examId" element={<StudentExamRunnerPage />} />
                <Route path="/admin" element={<AdminConsolePage />} />
                <Route path="/teacher" element={<TeacherDashboardPage />} />
                <Route path="/teacher/schedule" element={<TeacherSchedulePage />} />
                <Route path="/become-a-teacher" element={<TeacherApplicationPage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/service/bece" element={<BECERegistrationPage />} />
                <Route path="/service/home-tuition" element={<HomeTuitionPage />} />
                <Route path="/service/online-tuition" element={<OnlineTuitionPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Routes>
            </Suspense>
          </AppErrorBoundary>
        </main>
        <Footer />
      </div>
    </>
  );
};

export default function App() {
  return (
    <AppErrorBoundary sectionName="ApplicationRoot">
      <AuthProvider>
        <FirebaseProvider>
          <Router>
            <RoutedAppContent />
          </Router>
        </FirebaseProvider>
      </AuthProvider>
    </AppErrorBoundary>
  );
}
