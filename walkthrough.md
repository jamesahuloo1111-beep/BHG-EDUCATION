# Security Summary

**Reviewed Files**: 28
**Issues Resolved**: 8

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Vulnerable Packages | `package.json` | 14 | `express@4.21.2` (`proxy-addr`, `body-parser`, `qs`), `react-router-dom@7.15.1`, and `vite@6.2.3` had known security advisories. | High | Fixed | Upgraded to `express@5.3.0`, `@types/express@5.0.6`, `react-router-dom@7.18.7`, and `vite@6.4.6`, and synced `package-lock.json`. |
| Tuition Package Enforcement | `server.ts` | 2229 | `POST /api/payments/checkout` checked track membership on submitted `courseIds` but did not verify that elective `courseIds` matched the purchased package's elective limit. | High | Fixed | Added server-side validation enforcing that elective courses cannot exceed `pkg.electivesCount` and must match `selectedElectives` (unless `electivesCount >= 5`), plus aligned client default course selection in `src/components/TuitionPackagesPanel.tsx`. |
| Unbounded Auth Requests | `server.ts` | 333 | Login, admin login, admin claim, registration, and password reset endpoints lacked per-IP/account sliding-window throttling against brute-force attempts. | High | Fixed | Added sliding-window rate limiting returning `429 Too Many Requests` on `/api/auth/login`, `/api/auth/admin-login`, `/api/auth/claim-admin`, `/api/auth/register`, and `/api/auth/reset-password` (using `trust proxy` for accurate client IP detection). |
| Lesson & Live Track Isolation | `server.ts` | 1588 | `POST /api/courses/:courseId/lessons/:lessonId/discussions` and `POST /api/live-sessions/:sessionId/messages` did not verify target existence, student level track alignment, or unlocked lesson access. | Medium | Fixed | Added existence (`404`) checks and student track/access (`403`) checks before allowing discussion comments or live classroom chat submissions. |
| Cross-Window OAuth Origin Check | `server.ts` | 3171 | Zoom OAuth callback sent `window.opener.postMessage(..., '*')`, and `AdminConsolePage.tsx` / `TeacherSchedulePage.tsx` used substring matching (`includes('localhost')`) when checking `event.origin`. | Medium | Fixed | Bound the signed OAuth state token to the initiating origin, replaced `'*'` with the exact expected origin in `server.ts`, and restricted frontend listeners to `event.origin === window.location.origin`. |
| Serverless OAuth State & Session Warning | `src/server/db.ts` | 162 | Zoom OAuth state was kept in an unshared in-memory `Map`, and missing `SESSION_SECRET` in production silently used a random process secret without warning. | Medium | Fixed | Added HMAC-SHA256 signed stateless OAuth state tokens (`signOAuthStateToken` / `verifyOAuthStateToken`) and logged a clear production warning when `SESSION_SECRET` is unset (`Needs Follow-Up` for external env var configuration on Vercel). |
| Well-Known Probe Masking | `server.ts` & `vercel.json` | 5172 | Catch-all SPA routing would disguise nonexistent `/.well-known/openid-configuration` or `/.well-known/apple-app-site-association` probes as `200 OK` HTML in production instead of `404`. | Low | Fixed | Added explicit `/.well-known/security.txt` (RFC 9116), returned honest `404` for unsupported `/.well-known/*` and missing static extensions in `server.ts`, and excluded them from SPA rewrites in `vercel.json`. |
| External Production Persistence & Env Secrets | `src/server/db.ts` & `.env.example` | 113 | File-based JSON storage (`data/bhg-lms.json`) writes to ephemeral `/tmp` in Vercel serverless instances unless migrated to durable external storage, and `SESSION_SECRET` / `ADMIN_PASSCODE` must be set in Vercel secrets. | Medium | Needs Follow-Up | Added read-only bundle fallback to writable `/tmp/bhg-data` on Vercel and documented `SESSION_SECRET`, `ADMIN_PASSCODE`, `APP_URL`, and storage requirements in `.env.example`. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Passwords & Recovery | `src/server/db.ts` | Uses per-user random 16-byte salts with `crypto.scryptSync` and timing-safe comparisons (`crypto.timingSafeEqual`). |
| Path Traversal Prevention | `server.ts` | Supporting teacher document downloads enforce `path.basename` + canonical prefix containment inside `DOCS_DIR`. |
| Quiz Answer Key Stripping | `server.ts` | Strips `correctIndex` and `explanation` from public/locked course payloads and grades answers server-side. |
| Role-Based Access Control | `server.ts` | Middleware (`requireAuth`, `requireVerifiedStaff`, `requireAdmin`) separates students, verified teachers, pending/suspended teachers, and administrators across all protected endpoints. |

---

## PoC Verification

### Unchecked Elective Courses in Package Checkout

#### Summary
| Field | Value |
|---|---|
| Issue Type | Insufficient Server-Side Business Rule Validation |
| Impact | High |
| Affected File | `server.ts:2229-2244` |
| Test Scenario | Authenticated Upper Primary student submits `POST /api/payments/checkout` with `packageId: "core-only"` (0 electives allowed) while injecting an elective `courseIds: ["computing-digital-literacy"]`. |

#### How It Was Fixed
Added strict validation comparing requested elective courses against `pkg.electivesCount` and `selectedElectives` for packages with fewer than 5 electives.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/payments/checkout` verifies bearer session and resolves `core-only` (`electivesCount = 0`). | Student track confirmed as `Upper Primary` |
| 2 | Resolves `requestedTargets` for `["computing-digital-literacy"]` and detects `getCourseCategory(c) === 'elective'` exceeding `pkg.electivesCount` (`1 > 0`). | Rejected at `server.ts:2236` with HTTP `400` |
| 3 | Final response returned | **Handled Safely (`400` error, no payment or pending access created)** |

#### Conclusion
**Fix Verified** - Students cannot attach elective courses beyond their selected tuition package tier.

---

### Brute-Force Login Throttling & Cross-Track Isolation

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Authentication Rate Limiting & Track Authorization |
| Impact | High |
| Affected File | `server.ts:333-360`, `server.ts:612-616`, `server.ts:1596-1619`, `server.ts:1753-1767` |
| Test Scenario | Repeated `POST /api/auth/admin-login` requests from an external IP (`14` consecutive attempts) and cross-track `POST` requests from an Upper Primary student targeting a `JHS / BECE` course discussion and live chat session. |

#### How It Was Fixed
Added sliding-window `checkRateLimit` guards on auth/reset routes and course/session track checks on discussion and live chat creation routes.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | 13th/14th `POST /api/auth/admin-login` attempt hits `checkRateLimit` (`12` max per 15 min window). | Rejected with HTTP `429 Too Many Requests` |
| 2 | Upper Primary student posts to JHS discussion and live session chat endpoints. | Rejected with HTTP `403` track restriction before modifying DB |
| 3 | Final result | **Handled Safely** |

#### Conclusion
**Fix Verified** - Brute-force auth attempts are throttled and students cannot post into courses or live classrooms outside their assigned level track.
