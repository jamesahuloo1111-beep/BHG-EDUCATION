import React from 'react';
import { Link } from 'react-router-dom';
import { Award, BookOpen, Building2, ChevronRight, GraduationCap, Mail, MapPin, Phone, ShieldCheck } from 'lucide-react';
import { LogoIcon } from '../components/Layout';

export const LeadershipPage: React.FC = () => {
  return (
    <div className="pt-26 pb-20 px-6 min-h-screen bg-brand-offwhite">
      <div className="max-w-5xl mx-auto space-y-10">
        {/* Executive Profile Card with Schema.org Microdata */}
        <article
          itemScope
          itemType="https://schema.org/Person"
          className="bg-white rounded-2xl border border-brand-navy/10 p-8 md:p-12 space-y-8"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 border-b border-brand-navy/10 pb-8">
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-brand-gold">
                Executive Leadership · B.H.G Education Consult
              </p>
              <h1
                itemProp="name"
                className="font-serif text-3xl md:text-5xl font-bold text-brand-navy leading-tight"
              >
                James Nii Trebi Ahuloo
              </h1>
              <p className="text-base md:text-lg text-brand-navy/80 font-medium">
                <span itemProp="jobTitle">Chief Executive Officer (CEO)</span> —{' '}
                <span
                  itemProp="worksFor"
                  itemScope
                  itemType="https://schema.org/EducationalOrganization"
                  className="font-semibold text-brand-navy"
                >
                  <span itemProp="name">By His Grace (B.H.G) Education Consult</span>
                </span>
              </p>
              <meta itemProp="alternateName" content="James Ahuloo" />
              <meta itemProp="alternateName" content="James Nii Trebi Ahuloo BHG" />
            </div>

            <div className="flex items-center gap-4 bg-brand-offwhite px-5 py-4 rounded-xl border border-brand-gold/35 shrink-0">
              <LogoIcon className="w-14 h-14 rounded-lg p-1" />
              <div>
                <p className="font-serif font-bold text-brand-navy text-sm">B.H.G Education Consult</p>
                <p className="text-xs text-brand-gold font-semibold">Unique Elegance in Academic Mastery</p>
              </div>
            </div>
          </div>

          <div className="grid lg:grid-cols-12 gap-10">
            <div className="lg:col-span-7 space-y-5 text-brand-navy/80 text-base leading-relaxed">
              <h2 className="font-serif text-2xl font-bold text-brand-navy">
                Leadership &amp; Institutional Affiliation with B.H.G
              </h2>
              <p itemProp="description">
                <strong>James Nii Trebi Ahuloo</strong> is the Chief Executive Officer (CEO) of{' '}
                <strong>By His Grace (B.H.G) Education Consult</strong>, a structured online learning academy and
                educational consultancy operating nationwide across all 16 regions of Ghana.
              </p>
              <p>
                Under his executive leadership, B.H.G Education Consult delivers WAEC- and GES-aligned academic tuition
                for scholars across <strong>Upper Primary (Basic 4–6)</strong>,{' '}
                <strong>Junior High School (JHS / BECE)</strong>, and{' '}
                <strong>Senior High School (SHS / WASSCE)</strong>—combining live interactive virtual classrooms,
                guided study modules, vetted nationwide home tutors, and BECE private candidate registration.
              </p>

              <div className="grid sm:grid-cols-2 gap-4 pt-4">
                <div className="p-4 rounded-xl bg-brand-offwhite border border-brand-navy/10 space-y-1.5">
                  <div className="flex items-center gap-2 text-brand-navy font-semibold text-sm">
                    <GraduationCap className="w-4 h-4 text-brand-gold" />
                    Academic Oversight
                  </div>
                  <p className="text-xs text-brand-navy/70 leading-relaxed">
                    Oversees structured Upper Primary, BECE, and WASSCE curriculum standards and examiner-aligned
                    assessments across B.H.G.
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-brand-offwhite border border-brand-navy/10 space-y-1.5">
                  <div className="flex items-center gap-2 text-brand-navy font-semibold text-sm">
                    <ShieldCheck className="w-4 h-4 text-brand-gold" />
                    Faculty &amp; Student Standards
                  </div>
                  <p className="text-xs text-brand-navy/70 leading-relaxed">
                    Champions vetted teacher verification, personalized nationwide home tuition, and digital classroom
                    excellence across all 16 regions of Ghana.
                  </p>
                </div>
              </div>
            </div>

            <aside
              itemProp="affiliation"
              itemScope
              itemType="https://schema.org/EducationalOrganization"
              className="lg:col-span-5 bg-brand-offwhite rounded-xl border border-brand-navy/10 p-6 space-y-5 h-fit"
            >
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-gold">
                  Verified Affiliation Record
                </p>
                <h3 itemProp="name" className="font-serif text-xl font-bold text-brand-navy mt-1">
                  By His Grace Education Consult
                </h3>
                <p className="text-xs text-brand-navy/65 mt-0.5">
                  Commonly known as <strong itemProp="alternateName">B.H.G Education Consult</strong> /{' '}
                  <strong itemProp="alternateName">BHG</strong>
                </p>
              </div>

              <dl className="space-y-3.5 text-sm border-t border-brand-navy/10 pt-4">
                <div className="flex items-start gap-3">
                  <Award className="w-4 h-4 text-brand-gold shrink-0 mt-0.5" />
                  <div>
                    <dt className="text-xs text-brand-navy/60 font-medium">Executive Role</dt>
                    <dd className="font-semibold text-brand-navy">
                      Chief Executive Officer (CEO) — James Nii Trebi Ahuloo
                    </dd>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Building2 className="w-4 h-4 text-brand-gold shrink-0 mt-0.5" />
                  <div>
                    <dt className="text-xs text-brand-navy/60 font-medium">Academic Tracks</dt>
                    <dd className="font-semibold text-brand-navy">Upper Primary · JHS / BECE · SHS / WASSCE</dd>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <MapPin className="w-4 h-4 text-brand-gold shrink-0 mt-0.5" />
                  <div>
                    <dt className="text-xs text-brand-navy/60 font-medium">Coverage Area</dt>
                    <dd className="font-semibold text-brand-navy">Nationwide — All 16 Regions of Ghana</dd>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Mail className="w-4 h-4 text-brand-gold shrink-0 mt-0.5" />
                  <div>
                    <dt className="text-xs text-brand-navy/60 font-medium">Official Office Email</dt>
                    <dd itemProp="email" className="font-semibold text-brand-navy break-all">
                      bhgeduconsult7@gmail.com
                    </dd>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Phone className="w-4 h-4 text-brand-gold shrink-0 mt-0.5" />
                  <div>
                    <dt className="text-xs text-brand-navy/60 font-medium">Administration Contact</dt>
                    <dd itemProp="telephone" className="font-semibold text-brand-navy tabular-nums">
                      0205103678 / 0555284520
                    </dd>
                  </div>
                </div>
              </dl>

              <div className="pt-4 border-t border-brand-navy/10 flex flex-col gap-2.5">
                <Link
                  to="/courses"
                  className="min-h-11 inline-flex items-center justify-between bg-brand-navy hover:bg-brand-gold text-white px-4 py-2.5 rounded-lg text-xs font-semibold transition-colors"
                >
                  <span className="inline-flex items-center gap-2">
                    <BookOpen className="w-4 h-4" /> Explore B.H.G Course Catalog
                  </span>
                  <ChevronRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/become-a-teacher"
                  className="min-h-11 inline-flex items-center justify-between border border-brand-navy/20 hover:border-brand-navy bg-white text-brand-navy px-4 py-2.5 rounded-lg text-xs font-semibold transition-colors"
                >
                  <span>Become a Teacher on BHG</span>
                  <ChevronRight className="w-4 h-4" />
                </Link>
              </div>
            </aside>
          </div>
        </article>
      </div>
    </div>
  );
};
