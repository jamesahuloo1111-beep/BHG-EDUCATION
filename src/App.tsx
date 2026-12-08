import React from 'react';
import { BrowserRouter as Router, Route, Routes } from 'react-router-dom';
import { Footer, Navbar, ScrollToTop } from './components/Layout';
import { SeoManager } from './components/SeoManager';
import { AuthProvider } from './context/AuthContext';
import { AdminConsolePage } from './pages/AdminConsolePage';
import { CourseDetailPage } from './pages/CourseDetailPage';
import { CoursePlayerPage } from './pages/CoursePlayerPage';
import { CoursesPage } from './pages/CoursesPage';
import { HomePage } from './pages/HomePage';
import { LeadershipPage } from './pages/LeadershipPage';
import { LiveClassroomPage } from './pages/LiveClassroomPage';
import { LoginPage } from './pages/LoginPage';
import { PackagesPage } from './pages/PackagesPage';
import { BECERegistrationPage, HomeTuitionPage, OnlineTuitionPage } from './pages/ServiceForms';
import { StudentPortalPage } from './pages/StudentPortalPage';
import { TeacherApplicationPage } from './pages/TeacherApplicationPage';
import { TeacherDashboardPage } from './pages/TeacherDashboardPage';
import { TeacherSchedulePage } from './pages/TeacherSchedulePage';

export default function App() {
  return (
    <AuthProvider>
      <Router>
        <SeoManager />
        <div className="min-h-screen selection:bg-brand-gold selection:text-white bg-brand-offwhite flex flex-col">
          <ScrollToTop />
          <Navbar />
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
              <Route path="/portal" element={<StudentPortalPage />} />
              <Route path="/admin" element={<AdminConsolePage />} />
              <Route path="/teacher" element={<TeacherDashboardPage />} />
              <Route path="/teacher/schedule" element={<TeacherSchedulePage />} />
              <Route path="/become-a-teacher" element={<TeacherApplicationPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/service/bece" element={<BECERegistrationPage />} />
              <Route path="/service/home-tuition" element={<HomeTuitionPage />} />
              <Route path="/service/online-tuition" element={<OnlineTuitionPage />} />
            </Routes>
          </main>
          <Footer />
        </div>
      </Router>
    </AuthProvider>
  );
}
