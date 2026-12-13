import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronRight, Phone } from 'lucide-react';
import { TuitionPackagesPanel } from '../components/TuitionPackagesPanel';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import type { Course, PaymentTransaction } from '../types/lms';

export const PackagesPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const defaultCourseId = searchParams.get('courseId') || undefined;
  const { user } = useAuth();
  const [courses, setCourses] = useState<Course[]>([]);
  const [myPayments, setMyPayments] = useState<PaymentTransaction[]>([]);

  useEffect(() => {
    api
      .getCourses()
      .then((res) => setCourses(Array.isArray(res?.courses) ? res.courses : []))
      .catch(() => {});
  }, [user?.id]);

  useEffect(() => {
    if (user?.role === 'student') {
      api
        .getMyPayments()
        .then((res) => setMyPayments(Array.isArray(res?.payments) ? res.payments : []))
        .catch(() => {});
    }
  }, [user?.id, user?.role]);

  return (
    <div className="pt-28 pb-20 px-6 min-h-screen bg-brand-offwhite">
      <div className="max-w-7xl mx-auto space-y-12">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-8 pb-8 border-b border-brand-navy/10">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-gold">
              Online Monthly Tuition Plans · Ghana Cedis (GHS)
            </p>
            <h1 className="font-serif text-4xl md:text-5xl font-bold text-brand-navy">
              Tuition Packages & Instant Payment Prompt
            </h1>
            <p className="text-brand-navy/70 text-base leading-relaxed">
              Select a monthly core and elective package below to send a Mobile Money payment prompt directly to your
              phone. Administration unlocks all included subjects immediately upon payment confirmation.
            </p>
          </div>
          <div className="bg-white rounded-xl border border-brand-navy/10 px-5 py-4 flex items-center gap-3 shrink-0">
            <Phone className="w-4 h-4 text-brand-gold shrink-0" />
            <div className="text-xs">
              <p className="font-semibold text-brand-navy">B.H.G Payment Support</p>
              <p className="text-brand-navy/65 tabular-nums">0205103678 / 0555284520</p>
            </div>
          </div>
        </div>

        <TuitionPackagesPanel
          courses={courses}
          defaultCourseId={defaultCourseId}
          onPaymentComplete={(payment) => setMyPayments((prev) => [payment, ...prev])}
        />

        {user?.role === 'student' && myPayments.length > 0 && (
          <section className="bg-white rounded-xl border border-brand-navy/10 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-2xl font-bold text-brand-navy">Your Payment Prompt History</h2>
              <Link
                to="/portal"
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand-gold hover:underline"
              >
                Open Student Portal <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            <div className="divide-y divide-brand-navy/10">
              {myPayments.map((p) => (
                <div key={p.id} className="py-4 flex flex-wrap items-center justify-between gap-4 text-sm">
                  <div>
                    <p className="font-semibold text-brand-navy">
                      {p.packageName} · <span className="tabular-nums">GHS {p.priceGhs}/mo</span>
                    </p>
                    <p className="text-xs text-brand-navy/65 font-mono tabular-nums mt-0.5">
                      Ref: {p.transactionRef} · {p.paymentMethod} ({p.payerPhone})
                    </p>
                    {p.selectedElectives.length > 0 && (
                      <p className="text-xs text-brand-navy/65 mt-0.5">
                        Electives: {p.selectedElectives.join(', ')}
                      </p>
                    )}
                  </div>
                  <span
                    className={`text-xs font-semibold ${
                      p.status === 'verified'
                        ? 'text-emerald-700'
                        : p.status === 'rejected'
                          ? 'text-red-700'
                          : 'text-amber-700'
                    }`}
                  >
                    {p.status === 'verified'
                      ? 'Verified & Unlocked'
                      : p.status === 'rejected'
                        ? 'Declined'
                        : 'Pending Admin Unlock'}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
