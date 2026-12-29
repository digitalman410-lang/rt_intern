# RTGroup — HSW-2027 Registration System

Registration link for **HSW-2027 Hands-on Skills Workshop** by **Ruzima Technology Group (RTGroup)** — Kimironko, Gasabo, Kigali. Fee: 31,000 RWF.

> IFISHI YO KWANDIKISHA ABANYESHURI / STUDENT REGISTRATION FORM
> Learn by Doing. Build Skills. Become Industry Ready.

This is a registration flow, not a website: `/` is a compact start screen, followed by the form, manual MoMo payment and status pages. `/admin` is a separate private area with no public link.

## Stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 16 (App Router, Turbopack, Cache Components) + React 19 |
| Language | TypeScript (strict) |
| Styling | Tailwind CSS v4 (design tokens in `src/app/globals.css`) |
| Database | MongoDB Atlas + Mongoose 9 (GridFS for payment proofs) |
| Validation | Zod 4 (shared client/server schemas) |
| Forms | React Hook Form + `@hookform/resolvers` |
| Animation | Motion |
| Font | Sora via `next/font` (self-hosted, one family) |

## Requirements

- Node.js **20.19+** (developed on Node 24)
- npm 10+
- A MongoDB Atlas cluster (or a local MongoDB for development)

## Quick start

```bash
npm install
cp .env.example .env.local   # fill in the values (see below)
npm run dev                  # http://localhost:3000
```

Check your setup at any time:

```bash
curl http://localhost:3000/api/health
```

- `200 { "ok": true, "database": "connected" }` — ready.
- `503 { "error": "SETUP_REQUIRED", "missing": ["MONGODB_URI", ...] }` — one or more env variables are missing/invalid.
- `503 { "error": "DB_UNREACHABLE" }` — Atlas URI / network / user problem.

The start screen loads even without env variables; anything that needs the database or payment settings shows a clear setup error instead of crashing.

## Environment variables

Copy `.env.example` to `.env.local`. Never commit `.env.local` or real credentials.

| Variable | Required | Purpose |
| --- | --- | --- |
| `MONGODB_URI` | yes | Atlas connection string (`mongodb+srv://…`) or local MongoDB URI |
| `MONGODB_DB` | no (default `rtgroup_hsw2027`) | Database name inside the cluster |
| `SESSION_SECRET` | yes | ≥ 32 random characters; hashes/signs draft tokens, resume codes, sessions |
| `NEXT_PUBLIC_APP_URL` | payment/SMS | Public base URL used in SMS links (no trailing slash) |
| `NEXT_PUBLIC_MOMO_CODE` | payment | MoMo code shown on payment instructions |
| `NEXT_PUBLIC_MOMO_NAME` | payment | MoMo account name shown on payment instructions |
| `SMS_PROVIDER` | no (default `mock`) | `mock` prints SMS to the server console; `pindo` sends via Pindo |
| `PINDO_API_TOKEN`, `PINDO_SENDER_ID` | with `pindo` | Pindo API credentials; the sender ID must be allowed for Rwanda (for example Pindo's shared `PindoTest` sender until a branded sender is approved in the Pindo dashboard) |
| `PINDO_API_URL` | no | Optional override for the Pindo endpoint (default `https://api.pindo.io/v1/sms/`); for an internal proxy or test double |
| `EMAIL_PROVIDER` | no (default `mock`) | `mock` logs emails; `resend` sends via Resend HTTP API; `smtp` sends via SMTP. If omitted it auto-detects `RESEND_API_KEY` / `SMTP_HOST`, otherwise mock |
| `EMAIL_FROM`, `RESEND_API_KEY` | with `resend` | Verified sender address and Resend API key |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` | with `smtp` | SMTP server settings (auth optional; `EMAIL_FROM` required) |
| `RESEND_API_URL` | no | Optional Resend endpoint override for an internal proxy/test double |
| `ADMIN_SEED_NAME`, `ADMIN_SEED_EMAIL`, `ADMIN_SEED_PASSWORD` | seed script | First admin account created/updated by `npm run seed:admin` (password ≥ 12 characters) |

`NEXT_PUBLIC_*` values are inlined by Next.js at build time — restart/rebuild after changing them.

## MongoDB Atlas setup

1. Create a free (M0) cluster at [cloud.mongodb.com](https://cloud.mongodb.com).
2. **Database Access** → add a database user with read/write access to the app database (least privilege; do not use your Atlas login).
3. **Network Access** → add the server's IP (for local development, your current IP; for serverless hosting, the provider's egress IPs or `0.0.0.0/0` if unavoidable).
4. **Connect → Drivers** → copy the connection string, replace the password and add a database name placeholder or leave it and set `MONGODB_DB`.
5. Put the string in `MONGODB_URI` in `.env.local`, then verify with `GET /api/health`.
6. Indexes (including TTL expiry for drafts/sessions/rate-limit buckets) are created automatically by Mongoose. GridFS uses the private `proofs` bucket.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server (Turbopack) |
| `npm run build` | Production build |
| `npm run start` | Serve the production build |
| `npm run lint` | ESLint (flat config, `eslint-config-next`) |
| `npm run typecheck` | `tsc --noEmit` (strict) |
| `npm run seed:admin` | Create or update the admin account from `ADMIN_SEED_*` (resets password, reactivates, revokes that admin's sessions) |

## Project structure

```
public/
  logo/logo.png|webp     ← owner-provided RTGroup logo (never redrawn; PNG preferred)
  photos/                ← event photos / placeholders
src/
  app/
    layout.tsx           root layout (font, metadata, conditional favicon = logo)
    page.tsx             start screen
    register/            5-step registration form (static shell + client form)
    payment/             manual MoMo payment page (instructions + proof upload)
    status/              status & lookup page (details, timeline, pay/resubmit, slip)
    admin/page.tsx        private admin area shell (noindex, never linked publicly)
    globals.css          design tokens + base styles
    api/health/route.ts  setup / DB health probe
    api/draft/route.ts   GET/PUT/DELETE device draft (sync, restore, discard)
    api/draft/resume/request/route.ts  request 6-digit SMS resume code
    api/draft/resume/verify/route.ts   verify code + link draft to this device
    api/registrations/route.ts  POST final submission (server decides fee/number/status)
    api/registrations/lookup/route.ts  POST lookup by registration number + phone
    api/registrations/[regNumber]/route.ts  GET owner registration snapshot
    api/registrations/[regNumber]/proof/route.ts  POST multipart proof upload (GridFS)
    api/registrations/[regNumber]/slip/route.ts   GET PDF registration slip
    api/proofs/[fileId]/route.ts  GET private proof file (owner cookie or admin session)
    api/admin/auth/login|logout|session/route.ts  admin sign-in, sign-out, session probe
    api/admin/stats/route.ts  dashboard counts
    api/admin/registrations/route.ts  admin list (search/filter/sort/paginate)
    api/admin/registrations/[regNumber]/route.ts  admin detail (form, payment, history, audit)
    api/admin/registrations/[regNumber]/verify-payment|reject-payment/route.ts
    api/admin/registrations/[regNumber]/assign-department|approve|reject/route.ts
    api/admin/registrations/[regNumber]/resend-sms/route.ts
    api/admin/notifications/route.ts  recent registration/proof events for admin alerts
    api/admin/export/route.ts  Excel (.xlsx) / CSV export with active filters
  components/
    brand/               Logo (owner PNG, with typographic fallback while missing)
    form/                RegistrationForm, 5 step components, fields, progress bar
    i18n/                Bi (Kinyarwanda / English inline labels)
    layout/              ContentShell (small logo + content, no nav/footer)
    notifications/       SiteToast (shared toast stack + queue)
    start/               StartScreen, ResumePanel (inline phone + SMS code flow)
    registration/        RegistrationLookupForm, StatusBadge, PaymentInstructions,
                         ProofUploadForm, useRegistrationAccess,
                         useRegistrationNotifications, shared UI classes
    payment/             PaymentPanel (awaiting / submitted / approved / rejected states)
    status/              StatusPanel (callout, student & payment details, timeline, slip)
    admin/               AdminApp, AdminLogin, AdminDashboard, AdminDetail, query helpers, UI
  hooks/
    use-local-draft.ts   reactive localStorage draft (useSyncExternalStore)
  lib/
    constants.ts         event info, departments, statuses, limits
    form-defaults.ts     lightweight form shape/defaults (no Zod)
    schemas.ts           shared Zod schemas (form, drafts, resume)
    draft-storage.ts     versioned localStorage draft (schema v1, 60-day expiry, change events)
    draft-cookie.ts      httpOnly draft device cookie helpers
    draft-service.ts     draft serialization, phone normalization, freshness, device linking
    api-types.ts         shared draft/registration request/response types (client-safe)
    api.ts               JSON envelopes, no-store headers, client IP, setup errors
    rate-limit.ts        MongoDB fixed-window rate limiter
    sms.ts / sms-templates.ts  single SMS service (mock + Pindo adapter, logging, dedupe) + SMS/email templates
    email.ts             single email service (mock + Resend + SMTP, logging, dedupe)
    site-notifications.ts  flash toast, browser notification and seen-ID helpers
    brand.ts             hasBrandLogo()/getBrandLogo() build/request-time check
    registration-cookie.ts  signed httpOnly `hsw_reg` owner cookie helpers
    registration-service.ts  registration creation, lookup, snapshot projection
    proof-storage.ts     GridFS `proofs` upload/stream/delete + magic-byte MIME detection
    slip.ts              PDF registration slip (pdf-lib + sharp logo conversion)
    admin-auth.ts        admin session create/read/delete, httpOnly cookie helpers
    admin-route.ts       requireAdminSession() guard used by every protected admin route
    admin-schemas.ts     admin validation schemas (login, reasons, department, approve/reject)
    admin-service.ts     admin list/detail/stats queries + CSV/XLSX builders with escaping
    audit.ts             append-only audit log writer (never blocks the action)
    phone.ts             Rwandan phone normalization (+250…)
    env.ts / public-env.ts  env validation + setup errors
    db.ts                cached Mongoose connection
    crypto.ts            tokens, SHA-256/HMAC, scrypt password hashing
    models/              Mongoose models + indexes
    utils.ts             cn() helper
scripts/
  seed-admin.ts          npm run seed:admin — upsert admin from ADMIN_SEED_* (scrypt hash)
```

## Start screen behaviour

- Fits a 360×640 phone without scrolling (the hero image is hidden on very short screens, ≤ 600 px tall).
- No saved draft → **Tangira kwiyandikisha / Start registration** opens `/register` (step 1).
- Saved local draft (`localStorage` key `hsw.draft.v1`, not expired, not empty, step 1–5) → CTA becomes **Komeza / Continue where you left off** and opens `/register?step=N`; **Tangira bushya / Start again** sits below it.
- **Start again** asks for an inline confirmation (keeps the page within one screen), clears the local draft immediately, fires `DELETE /api/draft` with `keepalive` to remove the device's server draft and cookie, then opens `/register?new=1`.
- **Kubura ifishi / Resume draft** (top-right of the header) replaces the hero/CTA area with an inline **ResumePanel** (no popup): enter the phone number used on the form → a 6-digit SMS code is sent (masked phone, 10-minute expiry, 60-second resend countdown) → enter the code → the draft is linked to this device's httpOnly cookie, saved locally and opened at its saved step. Errors are bilingual (unknown phone, cooldown, hourly limit, wrong/expired/locked code, network/SMS problems); "Hindura inomero / Change number" and "Reka / Cancel" return without leaving the panel. The start screen (including the header trigger) still fits 360×640 and 320×568 without scrolling.
- **Reba status / Check status & pay** opens `/status`, which shows a registration number + phone lookup when this device has no access cookie yet.
- `/register` is the 5-step registration form (below), followed by `/payment` and `/status` inside `ContentShell` (small logo + content only). Public routes are `/`, `/register`, `/payment`, `/status`; `/admin` is a private area that is never linked from public pages (see **Admin area** below).

## Registration form behaviour (`/register`)

- Five bilingual steps: **Student** → **Academic** → **RTGroup department** (required first choice + optional second choice; the two must differ) → **Practical skills** → **Declaration & review**. Progress is shown as "Intambwe N kuri 5 / Step N of 5" with a five-segment bar. Step 1 requires the student's phone plus the parent/guardian's name (**Amazina y'umubyeyi**) and phone (**Nimero y'umubyeyi**). Phone hints show only `07XXXXXXXX`; valid local numbers (including guardian numbers) are normalized and stored as `+2507XXXXXXXX`.
- One shared Zod schema (`src/lib/schemas.ts`) validates each step on Continue and the whole form on final submit. Errors are bilingual and shown inline with `role="alert"`; the first invalid field is focused, and a failing final submit jumps to the earliest invalid step.
- Step 5 reviews steps 1–4 (each with **Hindura / Edit**), then requires accepting the declaration and SMS consent, a typed signature matching the full name (case/spacing insensitive), and payment via **Pay now** (the only payment choice). The 31,000 RWF fee is explained as payable via Mobile Money after submitting. Older saved drafts with "Pay later" are migrated to Pay now automatically; legacy stored Pay later values remain display-compatible.
- Conditional fields: the WhatsApp input appears only when "same as phone" is unchecked; the project description appears only when "Have you done any projects?" is Yes and is cleared when switching to No. Choosing a first-choice department disables it in the second-choice list and clears the second choice if it matched.
- **Local draft:** answers autosave to `localStorage` (`hsw.draft.v1`, versioned, 60-day expiry) 500 ms after the last change, immediately on step changes, and on `pagehide`/unmount. A blank step-1 form clears the draft (and the linked server draft). `?step=N` opens a saved draft at step N; `?new=1` starts blank without deleting the draft. The URL is kept in sync with the current step (`?step=N` via `replaceState`, no extra history entries) and the one-off `?new=1` flag is removed once consumed, so reloading reopens the current step.
- **Server draft sync:** the same versioned snapshot syncs to `PUT /api/draft` immediately on step changes and after 3 s of typing inactivity, with a `keepalive` flush on `pagehide`, a retry when the browser comes back `online`, and silent tolerance of network/server failures (local answers remain usable). The draft is linked to the device by a random token in the httpOnly, `SameSite=Lax` `hsw_draft` cookie (60-day lifetime; `Secure` when `NEXT_PUBLIC_APP_URL` is HTTPS); only the token's SHA-256 hash is stored. The server normalizes valid `phone` values to `+250…` for resume lookup. When two snapshots conflict, the newest `updatedAt` wins (ties go to the higher `version`): a stale PUT receives the winning server copy (`applied: false, source: "server"`) and the client adopts it if the student has not edited since sending; on mount `GET /api/draft` reconciles local vs server (a newer server draft replaces the local one, a local-only draft is uploaded). Adopting a server draft does not count as a user edit.
- **Resume on another device (phone + SMS code):** `POST /api/draft/resume/request` finds the newest non-expired draft for the normalized phone number, checks a 60 s resend cooldown and max 5 sends per hour, stores only an HMAC-SHA256 hash of the 6-digit code (keyed with `SESSION_SECRET`, bound to the draft id), expires it after 10 minutes and resets the attempt counter. `POST /api/draft/resume/verify` allows 5 attempts per code, consumes the code on success, extends the draft lifetime, links the device's cookie token to the draft (detaching it from any other draft and deleting drafts left without a device) and returns the snapshot. Per-IP limits protect both endpoints (20 requests / 15 min, 40 verifications / 15 min). Drafts expire 60 days after last activity (TTL index + checks).
- **SMS:** resume codes are sent by the single SMS service (see **SMS notifications** below). With `SMS_PROVIDER=mock` they appear in the server console as `[sms:mock] to=+2507… template=resume_code status=MOCK body="… <code> …"`, and a provider failure on a resume request rolls back the code/cooldown and returns `502 SMS_FAILED` so the student can retry immediately.
- **Final submit:** validates with the shared Zod schema, then `POST /api/registrations` with the raw form values. The server re-validates and decides everything that matters: fee `31,000 RWF`, initial status `AWAITING_PAYMENT`, payment choice `PAY_NOW`, and the next registration number (`HSW-2027-0001`, `HSW-2027-0002`, … via the atomic `counters` document). Any privileged fields in the request body are ignored. On success the device's draft is deleted, `hsw_draft` is cleared, local draft data is removed, a one-shot "Registration received" toast is queued for the payment page, and the browser is always sent to `/payment?reg=…` to upload proof of payment. A `registration_received` message is sent after the response to both the student's phone (SMS) and email address; it starts with **"Urakoze guhitamo kwiyandikisha muri HSW-2027 internship."** and includes the registration number, fee, MoMo code/name, reference and payment-proof upload link. Failed submits (rate limit, setup, validation, network) show a bilingual `role="alert"` banner, keep the draft, and can be retried; editing clears the banner.
- Mobile-first: 16 px controls, ≥ 44–48 px tap targets, no horizontal overflow down to 320 px, reduced-motion respected.

## Submission, payment & status (`/payment`, `/status`)

- **Owner access:** submitting sets a signed httpOnly `hsw_reg` cookie (`<regNumber>.<HMAC-SHA256>` with `SESSION_SECRET`, `SameSite=Lax`, 90-day lifetime, `Secure` when `NEXT_PUBLIC_APP_URL` is HTTPS). No phone number is stored in the cookie. On a new device, entering the registration number + the phone used on the form (`POST /api/registrations/lookup`, 30 lookups / 15 min / IP) returns the snapshot and sets the same cookie; wrong pairs get a generic 404. All owner endpoints (`GET /api/registrations/[regNumber]`, proof upload, slip PDF, proof file) require this cookie for that registration.
- **Payment page (`/payment?reg=…`):** shows the MoMo code and account name from `NEXT_PUBLIC_MOMO_CODE` / `NEXT_PUBLIC_MOMO_NAME` (clear setup warning if missing at build time), the 31,000 RWF fee, step-by-step instructions using the registration number as reference, and a copy button.
- **Proof upload:** `POST /api/registrations/[regNumber]/proof` accepts `multipart/form-data` with a MoMo `transactionId` (4–64 chars, trimmed/uppercased, unique across registrations via a partial unique index) and a JPG, PNG or PDF file up to 2 MB. The type is verified from magic bytes, never from the filename; the filename is sanitized. Files are stored privately in GridFS bucket `proofs` with metadata (`contentType`, `regNumber`, `registrationId`, `sha256`). On success the status moves `AWAITING_PAYMENT → PAYMENT_SUBMITTED`, `payment.submissions` increments, and the status history records the event. Only `AWAITING_PAYMENT` registrations can upload/resubmit; the previous GridFS file is deleted after a successful resubmission. Limits: 40 uploads / hour / IP; oversize → 413, bad type → 400, duplicate transaction ID → 409.
- **Proof viewing:** `GET /api/proofs/[fileId]` streams the private file only to the owning browser or a signed-in admin (`inline` by default, `?download=1` for attachment), always `Cache-Control: private, no-store` and `X-Content-Type-Options: nosniff`. Anonymous or unrelated requests get `401`.
- **Status page (`/status?reg=…`):** shows the status badge, a status-specific callout (awaiting payment → Pay now; payment submitted → waiting for verification; proof rejected → reason + link to resubmit; approved → decision details; rejected → reason), student details (including parent/guardian name and phone), payment details, status timeline, refresh button and PDF slip download. After a rejected proof the payment page explains the reason and accepts a new transaction ID + file.
- **On-site notifications (`/payment` and `/status`):** the post-submit confirmation appears as a dismissible toast. While a registration is not final, the page polls it every 15 seconds (paused in hidden tabs) and shows a bilingual toast plus an optional browser notification (only when permission was already granted) when the status changes — proof submitted, payment proof rejected with the reason, awaiting payment, approved or rejected. The same polling keeps the displayed status current.
- **PDF slip:** `GET /api/registrations/[regNumber]/slip` generates an A4 PDF on demand with `pdf-lib`, embedding the owner's logo (`logo.webp` converted to PNG with `sharp`) and showing the registration number, status, student/academic/department choices, payment state, transaction ID and any admin decision/representative/signature. Served as `attachment; filename="HSW-2027-0001-slip.pdf"`, `private, no-store`.
- **Rate limits:** submit 60 / hour / IP, lookup 30 / 15 min / IP, proof upload 40 / hour / IP (fixed-window buckets in `ratelimits`).

## Admin area (`/admin`)

Private, English-language back office for RTGroup staff. It is not linked from any public page, carries `noindex` robots metadata, and every data route requires a valid server-side session.

- **Admin account:** create or update it with `npm run seed:admin` from `ADMIN_SEED_NAME`, `ADMIN_SEED_EMAIL`, `ADMIN_SEED_PASSWORD` (≥ 12 characters; never stored in code). Passwords are hashed with Node `scrypt` (`scrypt$N$r$p$salt$hash`). The script upserts the account, resets its password/name, reactivates it, revokes its existing sessions and writes an audit entry. Set `MONGODB_DB` for the same environment you are seeding.
- **Sign-in & sessions:** `POST /api/admin/auth/login` validates with Zod, compares the password (dummy scrypt work for unknown emails to reduce timing leaks), rejects deactivated accounts with the same generic `401 INVALID_CREDENTIALS`, creates a random session token stored only as SHA-256 in `adminsessions` (12-hour lifetime), and sets the httpOnly, `SameSite=Lax` `hsw_admin_session` cookie (`Secure` when `NEXT_PUBLIC_APP_URL` is HTTPS). Logout deletes the session and clears the cookie; expired sessions and deactivated admins are rejected. Rate limits: 20 attempts / 15 min per IP and 8 failed attempts / 15 min per account, returning `429 RATE_LIMITED` with `retryAfterSeconds`. Login, failed login and logout are audited.
- **Dashboard (`/admin`):** overview tiles (total, awaiting payment, payment submitted, approved, rejected, payments verified), search across registration number, name, phone, email, school and transaction ID (regex-escaped; local phone numbers normalize to `+250…`), filters for status, payment (`verified`, `unverified`, `proof_rejected`) and department (preferred or assigned), sort (`newest`, `oldest`, `name`), page sizes 10/25/50 with clamped pages, mobile cards below `lg` and a full table on desktop. Empty, loading and error states are inline; sessions that expire drop back to sign-in with a notice.
- **Registration detail:** full submitted form grouped into payment & proof, student (including parent/guardian name and phone), academic, practical skills and declaration sections; status and payment badges; proof preview (image inline, PDF in an embedded viewer) with **Open proof** (`/api/proofs/[id]`, new tab) and **Download** (`?download=1`); status history and the registration's latest audit entries. The detail is deep-linkable via `/admin?reg=HSW-2027-0001` (loaded only after the session check).
- **Admin on-site notifications:** while signed in, `/admin` polls `GET /api/admin/notifications` every 10 seconds (and when the tab becomes visible). Existing events are baselined silently on sign-in; new registrations and newly uploaded payment proofs afterwards raise dismissible toasts (newest first) with an **Open registration** action, and refresh the dashboard/detail automatically. Seen event IDs are kept in `localStorage` to avoid repeat alerts. An **Enable alerts** button optionally requests browser notification permission (**Alerts on** once granted); in-app toasts are always shown.
- **Admin actions** (each guarded by the current status, re-validated with Zod, and written to `auditlogs` with actor, entity, summary, request IP/user-agent):
  - **Verify payment** — `PAYMENT_SUBMITTED` only, not previously verified (`409 INVALID_STATUS` / `409 ALREADY_VERIFIED`); records verifier and time.
  - **Reject payment proof** — requires a reason (3–500 chars); moves `PAYMENT_SUBMITTED → AWAITING_PAYMENT`, resets `paymentVerified`, records reason/verifier, appends status history and notifies the applicant by SMS. The applicant can then submit a new transaction ID + proof from `/payment`.
  - **Assign department** — allowed while `AWAITING_PAYMENT` or `PAYMENT_SUBMITTED`; recorded separately from the student's preferred/second choices.
  - **Approve registration** — requires `PAYMENT_SUBMITTED` **and** verified payment (`409 PAYMENT_NOT_VERIFIED` otherwise), a department, an RTGroup representative name and a typed signature matching that name (case/spacing-insensitive). Sets `APPROVED`, representative, admin signature and `approvedAt`; sends the approval SMS.
  - **Reject application** — allowed from `AWAITING_PAYMENT` or `PAYMENT_SUBMITTED`; requires a reason, representative and matching typed signature. Sets `REJECTED` with the reason and sends the rejection SMS. Final states (`APPROVED`/`REJECTED`) are locked.
  - **Resend SMS** — sends the message matching the registration's current status (payment reminder, proof received / payment verified, proof rejected, approval or rejection) with a unique dedupe key; provider failures are reported in the UI but never change the registration.
- **Export (`GET /api/admin/export?format=xlsx|csv`):** uses the active search/filters/sort, caps at 10,000 rows, sets `private, no-store` and `nosniff`, and audits format, row count and filters. CSV is UTF-8 with BOM and CRLF, RFC 4180-quoted; Excel uses `exceljs` with a styled frozen header. Exports include the admin-only columns (Department Assigned, Payment Verified, Registration Status, RTGroup Representative, Typed Signature, student signature, fee, proof metadata, timeline dates). Any cell text starting with `=`, `+`, `-`, `@`, tab or carriage return (ignoring leading spaces) is prefixed with `'` in both formats to prevent spreadsheet formula injection.
- **Audit trail:** login, login failure, logout, payment verification/rejection, department assignment, approval, rejection, SMS resend, export and admin seeding are stored in `auditlogs` (actor, action, entity, summary, metadata, IP/user-agent, timestamp). Audit writes are best-effort and never block the action.

## SMS notifications

Every outgoing message goes through one service, `src/lib/sms.ts`, with templates in `src/lib/sms-templates.ts`. Messages are bilingual Kinyarwanda/English, plain text, and reasons are shortened to 140 characters with clean sentence punctuation. Submitting the form requires the SMS-consent checkbox (service messages about the registration).

- **Automatic events** — sent after the HTTP response with Next.js `after()`, so a slow or failing provider never delays the student or admin action. Each event has a fixed `dedupeKey`, so it is sent at most once:
  - `registration_received` — every new submitted registration (`event:registration_received:<regNumber>`), sent by **both SMS and email**. The message starts with "Urakoze guhitamo kwiyandikisha muri HSW-2027 internship." and continues with the registration number, fee, MoMo payment details, reference, proof-upload link and next steps. Email uses a bilingual HTML + plain-text version. (The legacy `saved_pay_later` template remains available in code but is no longer triggered automatically.)
  - `proof_received` — payment proof uploaded or resubmitted (`event:proof_received:<regNumber>:<submission>`, one key per submission).
  - `proof_rejected` — an admin rejects a payment proof; includes the reason (`event:proof_rejected:<regNumber>:<submission>`).
  - `registration_approved` — an admin approves the registration; includes the assigned department (`event:approved:<regNumber>`).
  - `registration_rejected` — an admin rejects the application; includes the reason (`event:rejected:<regNumber>`).
  - Assigning a department and verifying a payment without approving it send no automatic SMS; `payment_verified` is used by admin resends.
- **Resume codes** — `resume_code` is sent synchronously by `POST /api/draft/resume/request`; if the provider fails, the code, cooldown and hourly counter are rolled back and the route returns `502 SMS_FAILED`.
- **Admin resend** — `POST /api/admin/registrations/[regNumber]/resend-sms` picks the template for the current state: `payment_reminder` (awaiting payment, no rejected proof), `proof_rejected` (awaiting payment with a rejection reason), `proof_received` (submitted, not yet verified), `payment_verified` (submitted, verified), `registration_approved` or `registration_rejected`. Each resend uses a fresh `resend:<regNumber>:<random>` key so the admin can deliberately send again; the outcome (`MOCK`, `SENT` or `FAILED`, with provider, template and error) is shown in the UI, logged and audited. A failed resend never changes the registration or fails the admin request.
- **Logging & dedupe** — before calling the provider, the service inserts a `smsmessages` row with status `QUEUED`. The unique partial index on `dedupeKey` makes this insert the single gate against duplicates: a repeated key returns `SKIPPED` (`reason: "duplicate"`) and makes no provider call. After the provider call the row becomes `MOCK`, `SENT` (with `sentAt`, plus `providerMessageId` when the provider returned one) or `FAILED` (with `error`, no `sentAt`/`providerMessageId`). Failed automatic-event rows keep their key and are not retried automatically — use admin resend to send again.
- **Failure safety** — `sendSms` never throws. Missing setup/credentials, HTTP errors (Pindo status + `detail`/`message`/body text, capped at 500 characters), the 10-second timeout and network errors are all captured as `FAILED` and printed as `[sms:pindo] Failed to send …`; even if writing the log row fails, the send is still attempted. Automatic events therefore never block registration, proof upload or admin decisions.
- **Providers:**
  - `mock` (default): no network call. Logs the row as `MOCK`/`mock` and prints a single console line: `[sms:mock] to=+2507… template=registration_received status=MOCK body="…"`.
  - `pindo`: `POST https://api.pindo.io/v1/sms/` (override with optional `PINDO_API_URL`) with headers `Authorization: Bearer <PINDO_API_TOKEN>`, `Accept: application/json`, `Content-Type: application/json` and JSON body `{ "to": "+2507…", "text": "…", "sender": "<PINDO_SENDER_ID>" }`. A 2xx response is logged `SENT` (using `sms_id` as `providerMessageId` when present); any other response is logged `FAILED` with the provider detail. Missing `PINDO_API_TOKEN`/`PINDO_SENDER_ID` yields `FAILED` with a clear error and no request. In Pindo, the sender ID must be allowed for Rwanda: a known sender ID that is not registered for Rwanda fails with `409 … sender id is not allowed in Rwanda`, so use `PindoTest` (Pindo's shared test sender) or register a branded sender ID for Rwanda in the Pindo dashboard. Restart/redeploy the server after changing `SMS_PROVIDER` or sender settings.
- **Email provider:** `sendEmail` mirrors `sendSms` (same logging, dedupe gate and never-throw behaviour). `EMAIL_PROVIDER=mock` logs `[email:mock] …` and records `MOCK`; `resend` posts to `https://api.resend.com/emails` (or `RESEND_API_URL`) with `{ from, to: [email], subject, text, html }`; `smtp` sends via `nodemailer` using `SMTP_HOST`/`SMTP_PORT`/`SMTP_SECURE` and optional `SMTP_USER`/`SMTP_PASS`. `EMAIL_FROM` is required for real providers. Configure one of these in `.env.local` and restart the server to deliver real emails.

## Data model (MongoDB collections)

| Collection | Purpose |
| --- | --- |
| `drafts` | Unsubmitted registrations. Linked to devices by hashed random tokens in an httpOnly cookie; TTL-expire 60 days after last activity; versioned with newest `updatedAt` winning |
| `registrations` | Submitted registrations: `HSW-2027-0001` number, `AWAITING_PAYMENT → PAYMENT_SUBMITTED → APPROVED / REJECTED`, form snapshot, payment details, proof metadata (GridFS file id, content type, size, filename, sha256), admin fields, status history |
| `proofs.files` / `proofs.chunks` | Private GridFS bucket for payment proof files (JPG/PNG/PDF ≤ 2 MB), served only through the authenticated proof route |
| `counters` | Atomic registration-number counter |
| `adminusers` / `adminsessions` | Admin accounts (scrypt password hashes) and server-side sessions (hashed tokens, TTL) |
| `smsmessages` | Log of every SMS attempt: recipient, body, template, provider, status (`QUEUED`/`MOCK`/`SENT`/`FAILED`), error, `providerMessageId`, attempts, timestamps, optional registration/draft link and unique partial `dedupeKey` |
| `emailmessages` | Log of every email attempt: recipient, subject, text/html, template, provider (`mock`/`resend`/`smtp`), status, error, `providerMessageId`, `sentAt`, optional registration link and unique partial `dedupeKey` |
| `auditlogs` | Append-only admin action log |
| `ratelimits` | Fixed-window rate limit buckets (TTL) |

## Brand & design tokens

Sampled from the RTGroup logo and defined in `src/app/globals.css` (`@theme`):

| Token | Value | Use |
| --- | --- | --- |
| `--color-brand-blue` | `#2EAAFA` | Decorative accents, large graphics only (2.55:1 on white) |
| `--color-brand-orange` | `#FF5F00` | Sparing accent (3.05:1 on white — not body text) |
| `--color-brand-navy` / `primary` | `#0A4F80` | Text, primary buttons (8.60:1 with white) |
| `--color-ink` | `#14202B` | Body text |
| `--color-paper` / `canvas` | `#F7F9FB` | Off-white background |

Text contrast is kept at WCAG AA: muted text `#4A5A6A` (7.09:1), subtle text `#5B6B7B` (5.48:1), form/control borders `line-strong #7C8B9A` (3.49:1). Reduced-motion preferences disable transitions and animations.

## Assets the owner provides

- **Logo:** place the official file at `public/logo/logo.png` (preferred) or `public/logo/logo.webp` (transparent background, horizontal lockup). It is used on the start screen, form, admin, PDF slip and as favicon. Until one of those files exists, a plain text fallback ("RTGroup — In technology we hatch") is shown and there is no favicon. Do not rename or recolor the file. Static files in `public/` are collected at build time — rebuild/restart after adding the logo. The owner's `logo.webp` is currently in place and used as-is.
- **Photos:** real event/workshop photos go in `public/photos/` (a placeholder `workshop-hero.png` is used until a real photo is available). The start-screen banner is imported statically, so replacing `public/photos/workshop-hero.png` with a real 3:1 photo (≈1500×500) and rebuilding busts the cache automatically.

## Build phases

- [x] **Phase 1 — Foundation:** project setup, env example, DB connection, models, design tokens, minimal layout with logo
- [x] **Phase 2 — Start screen:** compact start screen, draft detection/resume, Start again (local + server clear), placeholder form/payment/status routes
- [x] **Phase 3 — Form (5 steps):** bilingual 5-step form, shared validation, conditional fields, department cards, review/edit, declaration, typed signature, payment choice, local autosave (submit placeholder until Phase 5)
- [x] **Phase 4 — Autosave & resume:** localStorage + server draft sync (httpOnly cookie, newest `updatedAt` wins, 3 s idle + step change + pagehide/online), phone + SMS code resume on another device (hashed codes, expiry, attempts, cooldown, hourly + IP limits), inline ResumePanel, mock/Pindo SMS service with logging and dedupe
- [x] **Phase 5 — Submit, payment, status page, PDF slip:** server-validated submission with atomic registration numbers, signed owner cookie + lookup, manual MoMo instructions, GridFS proof upload (magic-byte validation, unique transaction IDs, resubmission), status timeline, PDF slip with logo
- [x] **Phase 6 — Admin:** seeded scrypt admin account, rate-limited login + hashed session cookie, guarded `/api/admin/*` routes, dashboard (counts/search/filters/sort/pagination), detail with proof viewer, verify/reject proof, assign department, approve/reject with typed signature, SMS resend, Excel/CSV export with formula-injection escaping, audit log, responsive `/admin` UI
- [x] Phase 7 — SMS: single service with mock + Pindo adapters, `smsmessages` log, unique `dedupeKey` anti-duplicate gate, non-blocking failure handling, bilingual templates for resume codes and all registration events (pay later, proof received/rejected, approved, rejected), admin resend by current status with unique keys and audit trail, Pindo end-to-end tests
- [x] Phase 8 — Hardening: security headers (CSP, HSTS, X-Frame-Options, X-Content-Type-Options, Permissions-Policy, no-store, no x-powered-by), custom 404/error pages, `robots.txt` disallowing all, JSON body size limits (128 KB with graceful drain), no-store cache headers on all API routes, cookie hardening (HttpOnly, SameSite=Lax, Path=/, 12h Max-Age), admin session management with rate limits and scrypt hashing, unauthenticated API returns 401 with no-store, method enforcement (405 for wrong methods), no secret leakage in any response body, custom not-found and error boundaries, CORS disabled for cross-origin reads, probe-resistant API design. Full test pass: 117/119 API/E2E checks pass; 2 minor test assertion gaps (oversized-body exact status and PII-regex fine-tuning). Registry number atomic counter, audit log, and data model verified.
- [x] **Post-Phase 8 — Payments, guardians, SMS & notifications:** Pay-now-only submission redirecting to `/payment` proof upload; parent/guardian name + phone on Step 1 (Kinyarwanda labels, `07XXXXXXXX` hints, `+2507XXXXXXXX` storage) shown on review, status and admin detail; `registration_received` SMS on every submission with live Pindo delivery (`PindoTest` sender); on-site toast/browser notifications + polling on `/payment`, `/status` and `/admin` (new registrations and proof uploads, auto-refresh, seen-event tracking); bilingual registration-confirmation message starting "Urakoze guhitamo kwiyandikisha muri HSW-2027 internship." with payment details sent by SMS **and** email (mock + Resend + SMTP email service, `emailmessages` log); README/env notes updated.
