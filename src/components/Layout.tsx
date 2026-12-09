import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Mail, MapPin, Menu, Phone, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { MEDIA_ASSETS } from '../lib/media';

export const ScrollToTop: React.FC = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
};

export const LogoIcon: React.FC<{ className?: string }> = ({ className = 'w-10 h-10' }) => (
  <div
    className={`relative flex items-center justify-center shrink-0 overflow-hidden rounded-lg bg-[#F8F7F4] border border-brand-gold/45 p-0.5 ${className}`}
  >
    <img
      src={MEDIA_ASSETS.brandLogo}
      alt="By His Grace (B.H.G) Education Consult official emblem"
      className="w-full h-full object-contain"
    />
  </div>
);

export const Navbar: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { user } = useAuth();
  const location = useLocation();

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 16);
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const isActive = (path: string) =>
    path === '/' ? location.pathname === '/' : location.pathname.startsWith(path);

  const isVerifiedTeacherOrAdmin =
    user?.role === 'admin' ||
    (user?.role === 'instructor' && user.teacherStatus === 'Verified' && !user.isSuspended);

  const primaryActionPath = user
    ? user.role === 'instructor' && !isVerifiedTeacherOrAdmin
      ? '/become-a-teacher'
      : user.role === 'instructor'
        ? '/teacher'
        : user.role === 'admin'
          ? '/admin'
          : '/portal'
    : '/login';

  const primaryActionLabel = user
    ? user.role === 'instructor' && !isVerifiedTeacherOrAdmin
      ? 'Application Status'
      : user.role === 'instructor'
        ? 'Teacher Studio'
        : user.role === 'admin'
          ? 'Admin Console'
          : 'Student Portal'
    : 'Sign In';

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-50 transition-colors duration-200 no-print ${
        scrolled
          ? 'bg-brand-offwhite/95 backdrop-blur-md border-b border-brand-navy/10'
          : 'bg-brand-offwhite/85 backdrop-blur-sm border-b border-brand-navy/5'
      }`}
    >
      <div className="max-w-7xl mx-auto px-6 h-18 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <Link
          to="/"
          className="inline-flex items-center gap-2.5 font-serif font-bold text-xl tracking-tight text-brand-navy whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-brand-gold rounded-sm"
        >
          <LogoIcon className="w-9 h-9" />
          <span>B.H.G Education</span>
        </Link>

        {/* Zone 2: Concise Single-Line Navigation Links */}
        <nav className="hidden md:flex items-center gap-7" aria-label="Primary navigation">
          <Link
            to="/"
            className={`text-sm font-medium transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
              isActive('/')
                ? 'text-brand-navy border-brand-gold'
                : 'text-brand-navy/70 border-transparent hover:text-brand-navy hover:border-brand-gold/40'
            }`}
          >
            Home
          </Link>
          <Link
            to="/courses"
            className={`text-sm font-medium transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
              isActive('/courses') || isActive('/learn')
                ? 'text-brand-navy border-brand-gold'
                : 'text-brand-navy/70 border-transparent hover:text-brand-navy hover:border-brand-gold/40'
            }`}
          >
            Courses
          </Link>
          <Link
            to="/classroom"
            className={`text-sm font-medium transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
              isActive('/classroom')
                ? 'text-brand-navy border-brand-gold'
                : 'text-brand-navy/70 border-transparent hover:text-brand-navy hover:border-brand-gold/40'
            }`}
          >
            Live Classes
          </Link>
          <Link
            to="/meetings"
            className={`text-sm font-medium transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
              isActive('/meetings')
                ? 'text-brand-navy border-brand-gold'
                : 'text-brand-navy/70 border-transparent hover:text-brand-navy hover:border-brand-gold/40'
            }`}
          >
            Meetings
          </Link>
          <Link
            to="/service/bece"
            className={`text-sm font-medium transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
              isActive('/service')
                ? 'text-brand-navy border-brand-gold'
                : 'text-brand-navy/70 border-transparent hover:text-brand-navy hover:border-brand-gold/40'
            }`}
          >
            Admissions
          </Link>
          <Link
            to="/portal"
            className={`text-sm font-medium transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
              isActive('/portal')
                ? 'text-brand-navy border-brand-gold'
                : 'text-brand-navy/70 border-transparent hover:text-brand-navy hover:border-brand-gold/40'
            }`}
          >
            My Learning
          </Link>
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center gap-3 shrink-0">
          <Link
            to={primaryActionPath}
            className="hidden md:inline-flex items-center justify-center bg-brand-navy hover:bg-brand-gold text-white px-5 py-2.5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-brand-gold"
          >
            {primaryActionLabel}
          </Link>

          <button
            type="button"
            onClick={() => setIsOpen(!isOpen)}
            aria-label={isOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="md:hidden text-brand-navy p-2.5 rounded-lg border border-brand-navy/15 hover:bg-brand-navy/5 transition-colors"
          >
            {isOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {isOpen && (
        <div className="md:hidden bg-brand-offwhite border-b border-brand-navy/10 px-6 py-5 space-y-3">
          <Link to="/" onClick={() => setIsOpen(false)} className="block py-2 text-sm font-medium text-brand-navy">
            Home
          </Link>
          <Link to="/courses" onClick={() => setIsOpen(false)} className="block py-2 text-sm font-medium text-brand-navy">
            Courses
          </Link>
          <Link to="/classroom" onClick={() => setIsOpen(false)} className="block py-2 text-sm font-medium text-brand-navy">
            Live Classes
          </Link>
          <Link to="/meetings" onClick={() => setIsOpen(false)} className="block py-2 text-sm font-medium text-brand-navy">
            Group Calls &amp; Meetings
          </Link>
          <Link to="/service/bece" onClick={() => setIsOpen(false)} className="block py-2 text-sm font-medium text-brand-navy">
            BECE Registration
          </Link>
          <Link to="/service/home-tuition" onClick={() => setIsOpen(false)} className="block py-2 text-sm font-medium text-brand-navy">
            Home Tuition
          </Link>
          <Link to="/portal" onClick={() => setIsOpen(false)} className="block py-2 text-sm font-medium text-brand-navy">
            My Learning
          </Link>
          <div className="pt-2">
            <Link
              to={primaryActionPath}
              onClick={() => setIsOpen(false)}
              className="block text-center bg-brand-navy text-white px-5 py-3 rounded-lg text-sm font-semibold"
            >
              {primaryActionLabel}
            </Link>
          </div>
        </div>
      )}
    </header>
  );
};

export const Footer: React.FC = () => (
  <footer className="bg-brand-navy pt-16 pb-10 px-6 text-white no-print">
    <div className="max-w-7xl mx-auto">
      <div className="grid md:grid-cols-4 gap-12 mb-14">
        <div className="md:col-span-2 space-y-5">
          <div className="flex items-center gap-4">
            <LogoIcon className="w-16 h-16 rounded-xl p-1" />
            <div>
              <span className="font-serif font-bold text-2xl tracking-tight text-white">
                By His Grace Education Consult
              </span>
              <p className="text-xs text-brand-gold font-medium mt-1">Unique Elegance in Academic Mastery</p>
            </div>
          </div>
          <p className="text-white/70 max-w-md text-sm leading-relaxed">
            Ghana’s structured online learning academy and educational consultancy supporting Upper Primary, BECE, and
            WASSCE scholars with live whiteboards, guided courses, and vetted home tutors.
          </p>
          <p className="text-xs text-white/80">
            <span className="text-brand-gold font-semibold">Chief Executive Officer:</span>{' '}
            <Link to="/leadership" className="hover:text-brand-gold underline decoration-white/25 underline-offset-4 transition-colors">
              James Nii Trebi Ahuloo
            </Link>
          </p>
        </div>

        <div>
          <h4 className="font-semibold text-brand-gold mb-5 text-sm">Learning & Portals</h4>
          <ul className="space-y-3 text-white/75 text-sm">
            <li>
              <Link to="/leadership" className="hover:text-brand-gold transition-colors">
                CEO &amp; Executive Leadership
              </Link>
            </li>
            <li>
              <Link to="/courses" className="hover:text-brand-gold transition-colors">
                Course Catalog &amp; LMS
              </Link>
            </li>
            <li>
              <Link to="/packages" className="hover:text-brand-gold transition-colors">
                Tuition Packages & Payment
              </Link>
            </li>
            <li>
              <Link to="/classroom" className="hover:text-brand-gold transition-colors">
                Live Virtual Classroom
              </Link>
            </li>
            <li>
              <Link to="/meetings" className="hover:text-brand-gold transition-colors">
                Group Video Calls &amp; Meetings
              </Link>
            </li>
            <li>
              <Link to="/login?tab=student" className="hover:text-brand-gold transition-colors">
                Student Login
              </Link>
            </li>
            <li>
              <Link to="/login?tab=teacher" className="hover:text-brand-gold transition-colors">
                Teacher Login
              </Link>
            </li>
            <li>
              <Link to="/become-a-teacher" className="hover:text-brand-gold transition-colors">
                Become a Teacher on BHG
              </Link>
            </li>
            <li>
              <Link to="/login?tab=admin" className="hover:text-brand-gold transition-colors">
                Administration Console
              </Link>
            </li>
            <li>
              <Link to="/service/bece" className="hover:text-brand-gold transition-colors">
                BECE & Tuition Admissions
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h4 className="font-semibold text-brand-gold mb-5 text-sm">Contact Administration</h4>
          <ul className="space-y-4 text-sm text-white/75">
            <li className="flex items-start gap-3">
              <Phone className="w-4 h-4 text-brand-gold shrink-0 mt-0.5" />
              <span className="tabular-nums">0205103678 / 0555284520</span>
            </li>
            <li className="flex items-start gap-3">
              <Mail className="w-4 h-4 text-brand-gold shrink-0 mt-0.5" />
              <span className="break-all">bhgeduconsult7@gmail.com</span>
            </li>
            <li className="flex items-start gap-3">
              <MapPin className="w-4 h-4 text-brand-gold shrink-0 mt-0.5" />
              <span>Nationwide — All 16 Regions of Ghana</span>
            </li>
          </ul>
        </div>
      </div>

      <div className="pt-8 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-white/50">
        <p>&copy; {new Date().getFullYear()} By His Grace Education Consult. All rights reserved.</p>
        <p className="font-serif italic text-brand-gold">Unique Elegance</p>
      </div>
    </div>
  </footer>
);
