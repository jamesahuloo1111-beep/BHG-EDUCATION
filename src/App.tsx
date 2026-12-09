import React from 'react';
import { BrowserRouter as Router, Link, Route, Routes } from 'react-router-dom';
import { AppErrorBoundary } from './components/ErrorBoundary';
import { IncomingCallBanner } from './components/IncomingCallBanner';
import { Footer, Navbar, ScrollToTop } from './components/Layout';
import { SeoManager } from './components/SeoManager';
import { AuthProvider } from './context/AuthContext';
import { FirebaseProvider } from './context/FirebaseContext';
import { AdminConsolePage } from './pages/AdminConsolePage';
import { CourseDetailPage } from './pages/CourseDetailPage';
import { CoursePlayerPage } from './pages/CoursePlayerPage';
import { CoursesPage } from './pages/CoursesPage';
import { HomePage } from './pages/HomePage';
import { LeadershipPage } from './pages/LeadershipPage';
import { LiveClassroomPage } from './pages/LiveClassroomPage';
import { LoginPage } from './pages/LoginPage';
import { MeetingsPage } from './pages/MeetingsPage';
import { PackagesPage } from './pages/PackagesPage';
import { BECERegistrationPage, HomeTuitionPage, OnlineTuitionPage } from './pages/ServiceForms';
import { StudentPortalPage } from './pages/StudentPortalPage';
import { TeacherApplicationPage } from './pages/TeacherApplicationPage';
import { TeacherDashboardPage } from './pages/TeacherDashboardPage';
import { TeacherSchedulePage } from './pages/TeacherSchedulePage';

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

export default function App() {
  return (
    <AppErrorBoundary>
      <AuthProvider>
        <FirebaseProvider>
          <Router>
            <SeoManager />
            <div className="min-h-screen selection:bg-brand-gold selection:text-white bg-brand-offwhite flex flex-col">
              <ScrollToTop />
              <Navbar />
              <IncomingCallBanner />
              <main className="flex-grow">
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
              </main>
              <Footer />
            </div>
          </Router>
        </FirebaseProvider>
      </AuthProvider>
    </AppErrorBoundary>
  );
}
