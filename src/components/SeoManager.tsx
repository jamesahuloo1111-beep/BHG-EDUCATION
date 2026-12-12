import React, { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

interface RouteSeoMeta {
  title: string;
  description: string;
  ogType?: 'website' | 'profile';
}

const DEFAULT_SEO: RouteSeoMeta = {
  title: 'B.H.G Education Consult — Led by CEO James Nii Trebi Ahuloo',
  description:
    'By His Grace (B.H.G) Education Consult, led by CEO James Nii Trebi Ahuloo, provides BECE, WASSCE, and Upper Primary online courses, live classes, and home tuition in Ghana.',
  ogType: 'website',
};

const ROUTE_SEO_MAP: Record<string, RouteSeoMeta> = {
  '/': DEFAULT_SEO,
  '/leadership': {
    title: 'James Nii Trebi Ahuloo — CEO of B.H.G Education Consult',
    description:
      'Official executive profile of James Nii Trebi Ahuloo, Chief Executive Officer (CEO) of By His Grace (B.H.G) Education Consult in Ghana.',
    ogType: 'profile',
  },
  '/ceo/james-nii-trebi-ahuloo': {
    title: 'James Nii Trebi Ahuloo — Chief Executive Officer, B.H.G Education Consult',
    description:
      'James Nii Trebi Ahuloo serves as Chief Executive Officer (CEO) of By His Grace (B.H.G) Education Consult, leading Upper Primary, BECE, and WASSCE academic programmes in Ghana.',
    ogType: 'profile',
  },
  '/courses': {
    title: 'Course Catalog — B.H.G Education Consult',
    description:
      'Explore Upper Primary, JHS / BECE, and SHS / WASSCE online courses curated by B.H.G Education Consult under CEO James Nii Trebi Ahuloo.',
  },
  '/packages': {
    title: 'Online Monthly Tuition Plans — B.H.G Education Consult',
    description:
      'View Online Monthly Tuition Plans (Core and Electives, GHS 400–700) at By His Grace (B.H.G) Education Consult, led by CEO James Nii Trebi Ahuloo.',
  },
  '/become-a-teacher': {
    title: 'Become a Teacher on BHG — B.H.G Education Consult',
    description:
      'Apply to join verified teaching faculty at By His Grace (B.H.G) Education Consult under Chief Executive Officer James Nii Trebi Ahuloo.',
  },
  '/service/bece': {
    title: 'BECE Private Registration — B.H.G Education Consult',
    description:
      'Apply for BECE Private Registration and intensive exam preparation with B.H.G Education Consult.',
  },
  '/service/home-tuition': {
    title: 'Nationwide Home Tuition — B.H.G Education Consult',
    description:
      'Request vetted one-on-one home tutors nationwide across all 16 regions of Ghana through By His Grace (B.H.G) Education Consult.',
  },
  '/classroom': {
    title: 'Live Virtual Classroom — B.H.G Education Consult',
    description:
      'Join live interactive B.H.G Virtual Classrooms with two-way video, audio-only mode, interactive whiteboard, and shared lesson notes.',
  },
  '/meetings': {
    title: 'Group Video Calls & Meetings — B.H.G Education Consult',
    description:
      'Host instant group video calls, staff meetings, and student consultations with live ringing alerts on B.H.G Education Consult.',
  },
  '/service/online-tuition': {
    title: 'Online Virtual Admission — B.H.G Education Consult',
    description:
      'Apply for structured live online tuition and interactive courses at B.H.G Education Consult.',
  },
  '/portal': {
    title: 'Student Learning Portal — B.H.G Education Consult',
    description:
      'Access your enrolled B.H.G subjects, online examinations, live classes, study routine, and certificates.',
  },
  '/teacher': {
    title: 'Teacher Studio — B.H.G Education Consult',
    description:
      'Manage B.H.G classes, online examinations, lesson materials, and student grading from the Teacher Studio.',
  },
  '/teacher/schedule': {
    title: 'Teacher Schedule & Virtual Classrooms — B.H.G Education Consult',
    description:
      'Schedule and host live B.H.G Virtual Classrooms and manage class reminders.',
  },
  '/login': {
    title: 'Sign In — B.H.G Education Consult',
    description:
      'Sign in to your B.H.G Education Consult Student Portal, Teacher Studio, or Administration Console.',
  },
  '/admin': {
    title: 'Administration Console — B.H.G Education Consult',
    description: 'B.H.G Education Consult Administration Console.',
  },
};

function upsertMetaTag(attr: 'name' | 'property', key: string, content: string): void {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonicalLink(href: string): void {
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

export const SeoManager: React.FC = () => {
  const { pathname } = useLocation();

  useEffect(() => {
    const origin = window.location.origin;
    const canonicalUrl = `${origin}${pathname}`;
    const logoUrl = `${origin}/assets/aistudio/Screenshot_20260915_050752_WhatsAppBusiness_e753a2e1.jpg`;
    const isPrivateWorkspace =
      pathname === '/admin' || pathname.startsWith('/exams/') || pathname.startsWith('/learn/');
    const meta: RouteSeoMeta = pathname.startsWith('/exams/')
      ? {
          title: 'Online Examination — B.H.G Education Consult',
          description: 'B.H.G Education Consult timed online examination session.',
        }
      : ROUTE_SEO_MAP[pathname] || DEFAULT_SEO;

    document.title = meta.title;
    upsertMetaTag('name', 'description', meta.description);
    upsertMetaTag('name', 'robots', isPrivateWorkspace ? 'noindex, nofollow' : 'index, follow');
    upsertMetaTag('property', 'og:type', meta.ogType || 'website');
    upsertMetaTag('property', 'og:title', meta.title);
    upsertMetaTag('property', 'og:description', meta.description);
    upsertMetaTag('property', 'og:url', canonicalUrl);
    upsertMetaTag('property', 'og:image', logoUrl);
    upsertMetaTag('name', 'twitter:title', meta.title);
    upsertMetaTag('name', 'twitter:description', meta.description);
    upsertMetaTag('name', 'twitter:image', logoUrl);
    upsertCanonicalLink(canonicalUrl);

    const orgId = `${origin}/#organization`;
    const ceoId = `${origin}/#ceo-james-nii-trebi-ahuloo`;
    const leadershipUrl = `${origin}/leadership`;
    const isLeadershipRoute = pathname === '/leadership' || pathname === '/ceo/james-nii-trebi-ahuloo';

    const graphNodes: Record<string, unknown>[] = [
      {
        '@type': 'EducationalOrganization',
        '@id': orgId,
        name: 'By His Grace Education Consult',
        alternateName: ['B.H.G Education Consult', 'BHG Education Consult', 'BHG', 'B.H.G'],
        url: origin,
        logo: logoUrl,
        image: logoUrl,
        slogan: 'Unique Elegance in Academic Mastery',
        email: 'bhgeduconsult7@gmail.com',
        telephone: ['+233205103678', '+233555284520'],
        areaServed: {
          '@type': 'Country',
          name: 'Ghana',
        },
        address: {
          '@type': 'PostalAddress',
          addressRegion: 'Nationwide (All 16 Regions)',
          addressCountry: 'GH',
        },
        founder: { '@id': ceoId },
        employee: { '@id': ceoId },
        member: { '@id': ceoId },
      },
      {
        '@type': 'Person',
        '@id': ceoId,
        name: 'James Nii Trebi Ahuloo',
        alternateName: [
          'James Ahuloo',
          'James Nii Trebi Ahuloo BHG',
          'James Nii Trebi Ahuloo CEO B.H.G Education Consult',
        ],
        jobTitle: 'Chief Executive Officer (CEO)',
        url: leadershipUrl,
        mainEntityOfPage: leadershipUrl,
        description:
          'James Nii Trebi Ahuloo is the Chief Executive Officer (CEO) of By His Grace (B.H.G) Education Consult, leading nationwide Upper Primary, BECE, and WASSCE academic programmes and online tuition across Ghana.',
        worksFor: { '@id': orgId },
        affiliation: { '@id': orgId },
        memberOf: { '@id': orgId },
        email: 'bhgeduconsult7@gmail.com',
        workLocation: {
          '@type': 'Country',
          name: 'Ghana (Nationwide)',
        },
        knowsAbout: [
          'Educational Leadership',
          'BECE Preparation',
          'WASSCE Preparation',
          'Upper Primary Tuition',
          'Online Learning Platforms',
          'Academic Consultancy in Ghana',
        ],
      },
      {
        '@type': isLeadershipRoute ? 'ProfilePage' : 'WebPage',
        '@id': `${canonicalUrl}#webpage`,
        url: canonicalUrl,
        name: meta.title,
        description: meta.description,
        isPartOf: {
          '@type': 'WebSite',
          '@id': `${origin}/#website`,
          name: 'B.H.G Education Consult',
          alternateName: ['By His Grace Education Consult', 'BHG Education Consult'],
          url: origin,
          publisher: { '@id': orgId },
        },
        ...(isLeadershipRoute
          ? { mainEntity: { '@id': ceoId }, about: [{ '@id': ceoId }, { '@id': orgId }] }
          : { about: [{ '@id': orgId }, { '@id': ceoId }], mentions: [{ '@id': ceoId }] }),
      },
    ];

    let script = document.getElementById('bhg-dynamic-jsonld') as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement('script');
      script.id = 'bhg-dynamic-jsonld';
      script.type = 'application/ld+json';
      document.head.appendChild(script);
    }
    script.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': graphNodes,
    });
  }, [pathname]);

  return null;
};
