# Security Summary

**Reviewed Files**: 12
**Issues Resolved**: 5 (Administrator Authentication Security Audit) + 8 (Prior Full-App Audit)

### Issues Resolved (Administrator Authentication Security Audit)
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Dual Administrator Credential Coexistence | `server.ts` & `src/server/db.ts` | 996, 956 | When `ADMIN_PASSCODE` was configured in server environment variables after an earlier UI claim, the database's `adminConfig.claimedHash` and `claimedSalt` remained stored in Upstash Redis. Across environments (e.g., Production vs Preview) or if `ADMIN_PASSCODE` was unset, two different passcodes could unlock the same `admin-root` account. | Critical | Fixed | Enforced exclusive single-source precedence (`ADMIN_PASSCODE` overrides DB claims), automatically purged dormant `claimedHash`/`claimedSalt` from `adminConfig` on authorized env login (preserving admin profile metadata), and blocked console passcode creation while `ADMIN_PASSCODE` is set (`409`). |
| Duplicate Admin Login via User Directory | `server.ts` | 900 | `POST /api/auth/login` authenticated any record in `db.users` without blocking `role === 'admin'`, allowing a legacy duplicate admin user record with its own password to receive a valid admin token outside the Administration Console flow. | High | Fixed | Explicitly blocked `role === 'admin'` in `POST /api/auth/login` (`403`) and `GET /api/auth/me` (`401`), and restricted `isAuthorizedAdminSession` to the canonical `admin-root` identity without deleting any existing records. |
| Unbound Admin Sessions & Missing Rotation | `server.ts` & `src/server/db.ts` | 186, 995 | Administrator session tokens were not tied to the active credential or version, so changing passcodes or switching auth sources did not invalidate prior administrator sessions, and there was no authenticated passcode change workflow. | High | Fixed | Bound every administrator session token to a deterministic HMAC `adminAuthTag` derived from the active credential and version; added `GET /api/admin/security-status`, `POST /api/admin/change-passcode`, and the Admin Security modal in `AdminConsolePage.tsx` so rotating credentials immediately revokes old passcodes and prior sessions. |
| Stale Local Fallback on Remote Auth Reads | `src/server/db.ts` & `server.ts` | 775, 1000 | If Upstash Redis experienced a transient read error during administrator login, `hydrateDbFromRemote` silently fell back to a potentially stale local `/tmp` file that could still hold a previous passcode hash. | High | Fixed | Added `isRemoteHydrationHealthy()` tracking and refused database-backed administrator login, claim, or passcode rotation (`503`) whenever configured remote storage fails to hydrate cleanly. |
| Plaintext Env Passcode Comparison | `src/server/db.ts` | 965 | `ADMIN_PASSCODE` was checked using UTF-8 length-checked string comparison rather than salted memory-hard hashing, leaking passcode length timing differences. | Medium | Fixed | Added `verifyEnvAdminPasscode`, which derives an in-memory per-process salted `scrypt` verifier keyed strictly to the current `ADMIN_PASSCODE` digest and verifies submissions via 64-byte `crypto.timingSafeEqual`. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Passwords & Passcode Hashing | `src/server/db.ts` | Uses per-credential random 16-byte salts with `crypto.scryptSync` (64-byte output) and constant-time `crypto.timingSafeEqual` for students, teachers, database-claimed admin credentials, and `ADMIN_PASSCODE`. |
| Session Cookies & CSRF | `server.ts` | Issues HMAC-SHA256 signed session tokens in `HttpOnly; Secure; SameSite=None; Partitioned` cookies (on HTTPS) using `SESSION_SECRET` / shared Upstash secret, with origin/custom-header checks on cookie mutations. |
| Role-Based Access Control | `server.ts` | `requireAdmin`, `requireVerifiedStaff`, and `extractBearer` enforce `isAuthorizedAdminSession` across all admin and staff endpoints while keeping student and teacher authentication isolated. |
| Production Dependency Check | `package-lock.json` | Ran `npm audit --omit=dev` (4 transitive dev/build-tooling advisories in `esbuild`/`nanoid`/`postcss`/`source-map-js`; no runtime auth vulnerabilities). |

---

## PoC Verification

### Dual Administrator Passcode & Session Revocation Verification

#### Summary
| Field | Value |
|---|---|
| Issue Type | Conflicting Administrator Credential Sources & Stale Session Persistence |
| Impact | Critical |
| Affected Files | `server.ts:186-278`, `server.ts:900-1150`, `src/server/db.ts:953-1065` |
| Test Scenario | Full 21-case isolated test suite against the compiled production server (`api/_server.mjs`) testing DB-claimed login, passcode rotation, `ADMIN_PASSCODE` override + dormant hash purge, env rotation, legacy duplicate `db.users` admin blocking, and student/teacher role isolation. |

#### How It Was Fixed
Enforced a single authoritative administrator credential per deployment (`ADMIN_PASSCODE` exclusively when set, automatically purging dormant database hashes; otherwise `db.adminConfig.claimedHash` with atomic rotation), bound admin tokens to `adminAuthTag`, and blocked `role === 'admin'` records from `/api/auth/login`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Admin claims console with Passcode A, then rotates to Passcode B via `POST /api/admin/change-passcode`. | Passcode A login returns `401`; old session `tokenA` returns `401` on `/api/admin/overview` and `/api/auth/me`; Passcode B & `tokenB` return `200`. |
| 2 | `ADMIN_PASSCODE` is set to Passcode C while Passcode B hash still sits in DB. | Passcode B login returns `401`; `tokenB` returns `401`; Passcode C returns `200` and permanently removes `claimedHash`/`claimedSalt` from DB while keeping admin name/email. |
| 3 | `ADMIN_PASSCODE` is rotated to Passcode D, then later unset. | Passcode C & `tokenC` immediately fail (`401`); Passcode D succeeds (`200`); unsetting `ADMIN_PASSCODE` returns `400 ADMIN_NOT_CLAIMED` instead of resurrecting Passcode B. |
| 4 | Legacy `role: 'admin'` user in `db.users` attempts `POST /api/auth/login` and forged token; students & teachers attempt `/api/admin/*`. | Legacy admin login blocked (`403`), forged non-root admin token blocked (`401`), student/teacher admin requests blocked (`403`), while student/teacher logins continue succeeding (`200`) and real `data/bhg-lms.json` remains unchanged. |

#### Conclusion
**Fix Verified** — Only the single authorized administrator credential unlocks the B.H.G Administration Console, prior passcodes and older sessions fail immediately after any credential change, and all student/teacher accounts and existing records remain intact.
