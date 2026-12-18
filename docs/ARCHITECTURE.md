# Kolpi Pickleball Club — Architecture & Features

This document is the detailed handoff and technical reference for **Kolpi** (`kolpi`). For everyday agent rules, commands, and invariants, see [`AGENTS.md`](../AGENTS.md).

---

## 1. Project Overview

**Kolpi Pickleball Club** (`Kolpi Court`) is a mobile-first, PWA-ready web application for managing pickleball court memberships. It provides:

- **Player self-registration** that assigns a unique membership ID (`PB-XXXXXX`) and scannable QR pass immediately, starting in `pending` approval status.
- **Digital membership passes** with an enlarged high-contrast QR modal and real-time approval status and benefits display.
- **Court manager workflows** for reviewing, approving, declining, or revoking member registrations and configuring club member benefits.
- **Admin account management** for provisioning pre-approved `member`, `manager`, and `admin` accounts and viewing the full club directory.

---

## 2. Tech Stack

| Layer | Technology | Notes |
| --- | --- | --- |
| **Frontend** | React 19, TypeScript 7, Vite 6 | SPA built with `tsc -b && vite build` |
| **Routing** | `react-router-dom` v7 | `BrowserRouter` with role-guarded routes |
| **Styling & UI** | Tailwind CSS v4 (`@tailwindcss/vite`), `lucide-react`, `motion`, Kokonut UI (`SlotPicker`) | Mobile-first layout, bottom tab bar on mobile/tablet, top pill nav on desktop (`lg:`), `@/` path alias + `cn()` |
| **QR Codes** | `qrcode.react` (`QRCodeSVG`) | Generates `kolpi:member:<memberCode>` QR passes |
| **Backend & DB** | Convex (`convex` ~1.48) | Real-time reactive queries, mutations, and typed schema |
| **Authentication** | `@convex-dev/auth` v2.1 + `@auth/core` | Component-based username/password auth (`auth`, `authPassword`, `authUsername`) |
| **Hosting** | Vercel + Convex Cloud | `vercel.json` rewrites all routes to `/index.html` for SPA routing |

---

## 3. Repository Structure

```text
kolpi/
├── AGENTS.md                        # Lean agent rules, commands, invariants, and pointers
├── CLAUDE.md                        # Convex stub + pointer to AGENTS.md
├── docs/
│   └── ARCHITECTURE.md              # This file: architecture, schema, API, features, and planned work
├── index.html                       # App shell HTML, PWA meta tags, theme color (#065f46)
├── package.json                     # Dependencies and npm scripts (dev, build, preview)
├── components.json                  # shadcn / @kokonutui registry & path alias config
├── vercel.json                      # Catch-all SPA rewrite to /index.html
├── vite.config.ts                   # Vite + React + Tailwind v4 plugin config
├── public/
│   ├── icon.svg                     # Club icon / PWA maskable icon
│   └── manifest.webmanifest         # Standalone PWA manifest ("Kolpi Court")
├── convex/
│   ├── convex.config.ts             # Registers @convex-dev/auth (+ password/username), @convex-dev/rate-limiter, @convex-dev/resend & typed env
│   ├── auth.config.ts               # Convex auth provider config (convexAuthProvider)
│   ├── auth.ts                      # Exports signOut, refreshSession, isAuthenticated, signUp/signIn/changePassword
│   ├── schema.ts                    # Tables (users, memberBenefits, courts, bookings, courtBlocks), validators, and indexes
│   ├── users.ts                     # Auth user-creation callback, registration availability/profile, getCurrentUser, login resolver
│   ├── manager.ts                   # Manager/Admin member listing, approveMember, rejectMember
│   ├── admin.ts                     # Admin-only listAllUsers and createUserAccount
│   ├── benefits.ts                  # Active/all benefit queries, CRUD, toggle, reorder, starter benefit seeding
│   ├── bookings.ts                  # Courts, availability (with blocks), guest/member/staff booking, lookup, payment/check-in, cancel, Resend receipts
│   ├── courtBlocks.ts               # Manager/Admin single-date & weekly recurring court blocks (Open Play, maintenance, tournaments)
│   ├── seed.ts                      # CLI-only internal mutation to bootstrap the first Admin account
│   ├── lib/
│   │   ├── bookingCode.ts           # BK-XXXXXX generator, phone normalization, Manila UTC+8 clock, 2h cutoff, block matching
│   │   ├── memberCode.ts            # Unique PB-XXXXXX code generator + username/email normalization
│   │   ├── rateLimit.ts             # @convex-dev/rate-limiter config for guest bookings & booking lookups
│   │   └── receiptEmail.ts          # HTML/text receipt builder + @convex-dev/resend durable sender
│   └── _generated/                  # Convex generated types, API, server helpers, and AI guidelines
└── src/
    ├── main.tsx                     # Root mount: ConvexAuthProvider + BrowserRouter
    ├── App.tsx                      # Route table and HomeRedirect based on auth/role
    ├── index.css                    # Tailwind v4 import, Inter font stack, iOS safe-area helpers (.safe-pt, .safe-pb)
    ├── components/
    │   ├── kokonutui/
    │   │   └── slot-picker.tsx      # Adapted Kokonut UI SlotPicker (hourly 8 AM–11 PM, 2-week switcher, Club Block styling)
    │   ├── AppShell.tsx             # Responsive header, desktop nav, mobile bottom tab bar, live pending badge, Sign Out
    │   ├── GuestBookingLookup.tsx   # Public read-only "Find My Booking" lookup (BK-XXXXXX + phone)
    │   ├── StaffBookingDesk.tsx     # Manager/Admin desk: Reservations search/pay/check-in, Walk-In Booking, Court Blocks
    │   ├── ProtectedRoute.tsx       # Auth & role route guard, LoadingScreen, defaultRouteForRole()
    │   ├── MemberPassCard.tsx       # Digital membership card, QR code, copy ID, fullscreen QR modal, status banners
    │   ├── MemberBenefitsList.tsx   # Dual-variant benefits display ("preview" on /register, "pass" on /card)
    │   └── StatusBadge.tsx          # UserRole/UserStatus types + RoleBadge & StatusBadge pills
    ├── lib/
    │   ├── benefitIcons.ts          # Maps 6 schema icon keys to Lucide icons & selector metadata
    │   ├── booking.ts               # Court booking helpers: SlotDay/busy math, pricing preview, formatting, guest session receipts
    │   ├── format.ts                # QR payload formatter, date/datetime formatters, ConvexError message extractor
    │   └── utils.ts                 # cn() Tailwind class merging helper (clsx + tailwind-merge)
    └── pages/
        ├── BookingPage.tsx          # Public court booking (/book) for Court 1 & Court 2 (members Php 400/hr, non-members Php 450/hr)
        ├── LoginPage.tsx            # Sign in with username or email + password (supports ?next= redirect)
        ├── RegisterPage.tsx         # Self-registration form + included member perks preview
        ├── MemberCardPage.tsx       # Authenticated user's pass (/card) + benefits list
        ├── ManagerQueuePage.tsx     # Member approval queue (/manager) with status tabs, search, approve/decline/revoke
        ├── BenefitsManagePage.tsx   # Club perks CRUD, show/hide, reorder, starter seeding (/benefits)
        └── AdminAccountsPage.tsx    # Create Member/Manager/Admin accounts + searchable full directory (/admin)
```

---

## 4. Application Architecture

### 4.1 Frontend Runtime & Reactivity
- `src/main.tsx` instantiates `ConvexReactClient(import.meta.env.VITE_CONVEX_URL)` and wraps `<BrowserRouter>` inside `<ConvexAuthProvider>`, binding `api.auth.refreshSession`, `api.auth.signOut`, and `api.auth.isAuthenticated`.
- Screens subscribe to live Convex queries (`useQuery`), so changes propagate instantaneously across clients:
  - Approving a member on `/manager` updates their `/card` badge, status banner, and unlocks their benefits in real time.
  - New self-registrations automatically increment the amber `Approvals` badge count in `AppShell` for managers and admins.
  - Editing, hiding, or reordering benefits on `/benefits` immediately updates `/card` and `/register`.

### 4.2 Authentication & Identity Architecture
- **Convex Auth Components (`convex/convex.config.ts`)**: Uses component-based `@convex-dev/auth` v2:
  - `auth` — core session/token management
  - `authPassword` — password hashing, validation, and rate limiting
  - `authUsername` — username uniqueness and lookup
- **Dual Username/Email Sign-In (`LoginPage.tsx` + `api.users.resolveLoginUsername`)**:
  - If the input contains `@`, `resolveLoginUsername` looks up `users.by_email` and resolves it to `usernameLower`.
  - Otherwise it lowercases the input directly and passes it to `signInWithUsernamePassword`.
- **Two-Step Player Self-Registration (`RegisterPage.tsx`)**:
  1. Client validates fields and calls `api.users.checkRegistrationAvailability` (checks `users.by_email`, `users.by_usernameLower`, and `components.authUsername.public.getUserIdByUsername`).
  2. Client calls `signUpWithUsernamePassword({ username: cleanUsername.toLowerCase(), password })`.
     - Convex Auth automatically invokes `internal.users.createUserFromAuth`, inserting a `users` document with `role: "member"`, `status: "pending"`, and a server-generated unique `memberCode`.
  3. Client immediately calls `api.users.completeRegistrationProfile` to save `fullName`, `username`, `usernameLower`, `email`, and `phoneNumber` (never accepts `role` or `status`).
  4. `RegisterPage` holds off auto-redirect until `currentUser.fullName` is set and `!saving`, then navigates to `/card`.
- **Admin Provisioning & CLI Bootstrap (`convex/admin.ts`, `convex/seed.ts`)**:
  - Directly inserts into `users` with `status: "approved"`, then registers credentials via `components.authUsername.public.setUsername` and `components.authPassword.public._internal_dangerous_setPassword`.
- **Validation Rules**:
  - **Username**: 3–24 chars matching `/^[a-zA-Z0-9._-]{3,24}$/`; display casing stored in `username`, lowercase stored in `usernameLower` and `authUsername`.
  - **Email**: trimmed and lowercased (`normalizeEmail`).
  - **Phone**: trimmed, minimum 7 characters.
  - **Password**: minimum 10 characters (`MIN_PASSWORD_LENGTH = 10`), no surrounding whitespace, rejects overly common passwords.

### 4.3 Role-Based Access Control (RBAC)
Three roles (`member`, `manager`, `admin`) and three statuses (`pending`, `approved`, `rejected`) govern both routing and backend authorization:

| Route | Allowed Roles | Default Landing For | Component |
| --- | --- | --- | --- |
| `/` | Public / Redirect | Redirects to `/login` or role default | `HomeRedirect` (`src/App.tsx`) |
| `/book` | Public (guests & signed-in users) | — | `BookingPage` |
| `/login` | Public | Unauthenticated users | `LoginPage` |
| `/register` | Public | New player sign-ups | `RegisterPage` |
| `/card` | Any authenticated user | `member` | `MemberCardPage` |
| `/manager` | `manager`, `admin` | `manager` | `ManagerQueuePage` |
| `/benefits` | `manager`, `admin` | — | `BenefitsManagePage` |
| `/admin` | `admin` | `admin` | `AdminAccountsPage` |
| `*` | Fallback | Redirects to `/` | `Navigate` |

- **Server-side enforcement**: Every privileged query/mutation verifies `getAuthUserId(ctx)`, loads the caller's `users` document, and asserts `caller.status === "approved"` along with the required role (`manager`/`admin` in `convex/manager.ts` and `convex/benefits.ts`; `admin` only in `convex/admin.ts`).

### 4.4 Unique Member Code & QR Payload
- **Generator (`convex/lib/memberCode.ts`)**: Generates `PB-XXXXXX` using `crypto.getRandomValues` over a 31-character unambiguous uppercase alphabet (`23456789ABCDEFGHJKMNPQRSTUVWXYZ`, excluding `0, O, 1, I, L`), checked against `users.by_memberCode` (up to 15 retries).
- **QR Payload (`src/lib/format.ts`)**: Encoded as `kolpi:member:${memberCode}` (e.g., `kolpi:member:PB-7K3M9Q`) using `QRCodeSVG` at error correction level `M`.

---

## 5. Database Schema (`convex/schema.ts`)

### `users` Table
Stores application profile, role, approval lifecycle, and membership code (linked by `_id` to `@convex-dev/auth` user records).

| Field | Type | Description |
| --- | --- | --- |
| `fullName` | `string` | Member or staff display name |
| `username` | `string` | Display username (preserves user casing) |
| `usernameLower` | `string` | Lowercase canonical username (matches `authUsername`) |
| `email` | `string` | Normalized lowercase email address |
| `phoneNumber` | `string` | Contact phone number |
| `role` | `"member" \| "manager" \| "admin"` | Access role (`userRoleValidator`) |
| `status` | `"pending" \| "approved" \| "rejected"` | Approval state (`userStatusValidator`) |
| `memberCode` | `string` | Unique code (`PB-XXXXXX`) |
| `approvedBy` | `optional(id("users"))` | Staff user ID who approved/declined/created the account |
| `approvedAt` | `optional(number)` | Timestamp (ms) of approval/decision |
| `createdBy` | `optional(id("users"))` | Admin user ID if provisioned via `/admin` |
| `createdAt` | `number` | Creation timestamp (ms) |

**Indexes**: `by_email` (`[email]`), `by_usernameLower` (`[usernameLower]`), `by_memberCode` (`[memberCode]`), `by_role_status` (`[role, status]`).

### `memberBenefits` Table
Stores configurable club perks displayed on `/card` and previewed on `/register`.

| Field | Type | Description |
| --- | --- | --- |
| `title` | `string` | Perk headline (2–80 chars) |
| `description` | `string` | Perk details / redemption instructions (5–240 chars) |
| `badgeText` | `optional(string)` | Optional highlight pill (up to 30 chars, e.g. `"Free Gear"`) |
| `icon` | `"percent" \| "sparkles" \| "award" \| "users" \| "gift" \| "clock"` | Icon key (`benefitIconValidator`) |
| `isActive` | `boolean` | Controls visibility to members and registrants |
| `sortOrder` | `number` | Ascending display order (normalized sequentially on reorder) |
| `createdBy` | `optional(id("users"))` | Staff user ID who created the benefit |
| `createdAt` | `number` | Creation timestamp (ms) |
| `updatedAt` | `number` | Last modification timestamp (ms) |

**Indexes**: `by_sortOrder` (`[sortOrder]`), `by_isActive_and_sortOrder` (`[isActive, sortOrder]`).

### `courts` Table
Stores bookable club courts, daily operating hours, and hourly rates.

| Field | Type | Description |
| --- | --- | --- |
| `slug` | `"court-1" \| "court-2"` | Stable court identifier (`courtSlugValidator`) |
| `name` | `string` | Display name (`"Court 1"`, `"Court 2"`) |
| `subtitle` | `string` | Court description |
| `surface` | `string` | Court surface label |
| `openMinutes` | `number` | Opening time in minutes from midnight (`480` = 8:00 AM) |
| `closeMinutes` | `number` | Closing time in minutes from midnight (`1380` = 11:00 PM) |
| `memberHourlyRate` | `number` | Approved member hourly rate (`400` PHP) |
| `nonMemberHourlyRate` | `number` | Non-member / guest hourly rate (`450` PHP) |
| `isActive` | `boolean` | Controls bookability |
| `sortOrder` | `number` | Ascending display order |
| `createdAt` / `updatedAt` | `number` | Timestamps (ms) |

**Indexes**: `by_slug` (`[slug]`), `by_isActive_and_sortOrder` (`[isActive, sortOrder]`).

### `bookings` Table
Stores guest and member court reservations with server-computed pricing and payment-gateway-ready lifecycle fields.

| Field | Type | Description |
| --- | --- | --- |
| `bookingCode` | `string` | Unique server-generated reference (`BK-XXXXXX`) |
| `courtId` | `id("courts")` | Linked `courts` document ID |
| `courtSlug` / `courtName` | `string` | Denormalized court slug and name snapshot |
| `date` | `string` | Club local date `"YYYY-MM-DD"` (Asia/Manila UTC+8) |
| `startMinutes` / `endMinutes` | `number` | Whole-hour start (`480`–`1320`) and end (`540`–`1380`) |
| `durationMinutes` | `number` | `60 \| 120 \| 180 \| 240` |
| `userId` | `optional(id("users"))` | Linked `users._id` for signed-in users; omitted for guests |
| `bookerName` / `bookerPhone` / `bookerPhoneNormalized` / `bookerEmail` | `string` / `optional(string)` | Contact snapshot + normalized digits phone for lookup & anti-spam caps |
| `memberCode` | `optional(string)` | `PB-XXXXXX` snapshot for approved member bookings |
| `pricingTier` | `"member" \| "non-member"` | Server-computed rate tier (`bookingPricingTierValidator`) |
| `ratePerHour` / `totalAmount` / `currency` | `number` / `"PHP"` | Server-computed pricing snapshot |
| `status` | `"pending_payment" \| "confirmed" \| "cancelled" \| "expired"` | Lifecycle status (`confirmed` directly for now) |
| `paymentStatus` | `"unpaid" \| "pending" \| "paid" \| "failed" \| "refunded"` | Payment status (`unpaid` by default; `paid` triggers Resend receipt) |
| `paymentMethod` / `paymentProvider` / `paymentReference` / `holdExpiresAt` / `paidAt` | `optional(...)` | Payment metadata (`pay_at_court`, `cash`, `gcash_desk`, `bank_transfer`; gateway fields reserved) |
| `checkInStatus` / `checkedInAt` / `checkedInBy` | `optional(...)` | Front-desk attendance (`pending`, `checked_in`, `no_show`) |
| `createdByStaffId` | `optional(id("users"))` | Set when staff creates a walk-in/phone booking on behalf of a player |
| `receiptEmailId` / `receiptEmailSentAt` | `optional(string)` / `optional(number)` | `@convex-dev/resend` receipt tracking & duplicate prevention |
| `cancelledAt` / `cancelledBy` | `optional(number)` / `optional(id("users"))` | Soft-cancellation audit metadata |
| `createdAt` / `updatedAt` | `number` | Timestamps (ms) |

**Indexes**: `by_bookingCode` (`[bookingCode]`), `by_courtId_and_date` (`[courtId, date]`), `by_date_and_startMinutes` (`[date, startMinutes]`), `by_userId_and_date` (`[userId, date]`), `by_bookerPhoneNormalized_and_date` (`[bookerPhoneNormalized, date]`), `by_status_and_date` (`[status, date]`).

### `courtBlocks` Table
Stores single-date and recurring weekly court blocks (Open Play, Maintenance, Tournament, Private Event).

| Field | Type | Description |
| --- | --- | --- |
| `title` | `string` | Display label shown on the slot picker rail (2–60 chars) |
| `reason` | `"open_play" \| "maintenance" \| "tournament" \| "private_event"` | Block category (`courtBlockReasonValidator`) |
| `courtTarget` | `"court-1" \| "court-2" \| "both"` | Affected court(s) (`courtBlockTargetValidator`) |
| `scheduleType` | `"single" \| "weekly"` | One-off date or recurring weekly days (`courtBlockScheduleTypeValidator`) |
| `date` | `optional(string)` | `"YYYY-MM-DD"` when `scheduleType === "single"` |
| `daysOfWeek` | `optional(array(number))` | `0` (Sun) through `6` (Sat) when `scheduleType === "weekly"` |
| `startMinutes` / `endMinutes` | `number` | Whole-hour bounds within `480`–`1380` |
| `isActive` | `boolean` | Controls whether block actively hides slots |
| `createdBy` / `createdAt` / `updatedAt` | `id("users")` / `number` | Staff creator and timestamps |

**Indexes**: `by_isActive_and_scheduleType` (`[isActive, scheduleType]`), `by_date` (`[date]`).

---

## 6. Convex Backend API Reference

| Module | Function | Kind | Access | Purpose |
| --- | --- | --- | --- | --- |
| `auth` | `signUpWithUsernamePassword`, `signInWithUsernamePassword`, `changePassword`, `signOut`, `refreshSession`, `isAuthenticated` | Auth exports | Public / Auth | Session & credential lifecycle via `@convex-dev/auth` |
| `users` | `createUserFromAuth` | `internalMutation` | Auth callback | Creates pending `member` stub with unique `memberCode` on sign-up |
| `users` | `checkRegistrationAvailability` | `query` | Public | Pre-checks email & username availability across `users` and `authUsername` |
| `users` | `completeRegistrationProfile` | `mutation` | Authenticated | Saves profile fields after sign-up (cannot alter `role`/`status`) |
| `users` | `getCurrentUser` | `query` | Public (returns `null` if unauth) | Returns sanitized profile of the currently signed-in user |
| `users` | `resolveLoginUsername` | `query` | Public | Resolves email or username input to `usernameLower` for login |
| `manager` | `listMembers` | `query` | Approved Manager/Admin | Lists `member` accounts filtered by status (`pending`, `approved`, `rejected`, `all`) + counts |
| `manager` | `approveMember` | `mutation` | Approved Manager/Admin | Sets a `member` to `approved`, recording `approvedBy` and `approvedAt` |
| `manager` | `rejectMember` | `mutation` | Approved Manager/Admin | Sets a `member` to `rejected` (decline or revoke), recording `approvedBy` and `approvedAt` |
| `admin` | `listAllUsers` | `query` | Approved Admin | Lists all accounts across roles (`all`, `member`, `manager`, `admin`) + counts |
| `admin` | `createUserAccount` | `mutation` | Approved Admin | Provisions a pre-approved `member`, `manager`, or `admin` with unique `memberCode` and credentials |
| `benefits` | `listActiveBenefits` | `query` | Public | Lists active benefits sorted by `sortOrder` (max 50) for `/card` and `/register` |
| `benefits` | `listAllBenefits` | `query` | Approved Manager/Admin | Lists all active & hidden benefits sorted by `sortOrder` + active/hidden counts |
| `benefits` | `createBenefit` | `mutation` | Approved Manager/Admin | Adds a new active benefit at the end of the sort order (max 50 total) |
| `benefits` | `updateBenefit` | `mutation` | Approved Manager/Admin | Updates title, description, badge, icon, and visibility |
| `benefits` | `toggleBenefitActive` | `mutation` | Approved Manager/Admin | Flips `isActive` between visible and hidden |
| `benefits` | `moveBenefitOrder` | `mutation` | Approved Manager/Admin | Moves a benefit `up` or `down` and normalizes sequential `sortOrder` indices |
| `benefits` | `deleteBenefit` | `mutation` | Approved Manager/Admin | Permanently deletes a benefit |
| `benefits` | `seedStarterBenefits` | `mutation` | Approved Manager/Admin | Inserts 4 default pickleball perks if `memberBenefits` is empty |
| `benefits` | `seedStarterBenefitsInternal` | `internalMutation` | CLI only | CLI equivalent for seeding the 4 starter benefits |
| `bookings` | `listCourts` | `query` | Public | Lists active courts ordered by `sortOrder` (falls back to default Court 1 & Court 2 until seeded) |
| `bookings` | `listAvailability` | `query` | Public | Privacy-safe busy intervals (bookings + expanded active `courtBlocks`) for up to 14 days; never exposes other players' PII |
| `bookings` | `listMyBookings` | `query` | Authenticated | Lists the currently signed-in user's reservations |
| `bookings` | `listBookingsByDate` | `query` | Approved Manager/Admin | Lists all bookings for a date with full player contact details and payment/status info |
| `bookings` | `listDeskBookings` | `query` | Approved Manager/Admin | Date schedule or search by `BK-XXXXXX`, name, phone, or `PB` code + summary counts |
| `bookings` | `searchApprovedMembers` | `query` | Approved Manager/Admin | Lists approved members for staff walk-in booking lookup |
| `bookings` | `createBooking` | `mutation` | Public (guests & signed-in) | Enforces 14d/7d windows, rate limits, 2-booking & 4h/day caps, court blocks, overlap, and Php 400/450 pricing server-side |
| `bookings` | `createStaffBooking` | `mutation` | Approved Manager/Admin | Books for walk-in guest (`Php 450/hr`) or approved member (`Php 400/hr`) with optional immediate Cash/GCash payment + Resend receipt |
| `bookings` | `markBookingPayment` | `mutation` | Approved Manager/Admin | Marks booking `paid` (Cash/GCash/Bank) or `unpaid`; auto-sends Resend receipt email once when confirmed + paid |
| `bookings` | `resendBookingReceipt` | `mutation` | Approved Manager/Admin | Manually resends a confirmed + paid booking's receipt email via Resend |
| `bookings` | `updateCheckInStatus` | `mutation` | Approved Manager/Admin | Records front-desk attendance (`checked_in`, `no_show`, `pending`) |
| `bookings` | `lookupGuestBooking` | `mutation` | Public (rate-limited) | Read-only guest lookup by `BK-XXXXXX` + normalized phone number |
| `bookings` | `cancelBooking` | `mutation` | Owner (>=2h) or Approved Manager/Admin | Soft-cancels an active reservation (`status: "cancelled"`), enforcing 2-hour cutoff for players |
| `bookings` | `seedDefaultCourtsInternal` | `internalMutation` | CLI only | Idempotently seeds `Court 1` and `Court 2` in `courts` |
| `courtBlocks` | `listCourtBlocks`, `createCourtBlock`, `toggleCourtBlock`, `deleteCourtBlock` | `query` / `mutation` | Approved Manager/Admin | CRUD and pause/resume for single-date and recurring weekly court blocks |
| `seed` | `createInitialAdmin` | `internalMutation` | CLI only | Bootstraps the first approved `admin` account (fails if one already exists) |

---

## 7. Implemented Features

### 7.1 Authentication & Player Self-Registration (`/login`, `/register`)
- Sign in with **username** or **email** plus password, with visibility toggle and rate-limit/credential error handling.
- Self-registration capturing Full Name, Username, Email, Phone Number, Password (min 10 chars), and Confirm Password.
- Live **"Included Member Perks"** preview card (`MemberBenefitsList variant="preview"`) displayed above the registration form whenever active benefits exist.
- Creates a `pending` `member` account with a server-generated `PB-XXXXXX` ID and redirects directly to `/card`.

### 7.2 Digital Membership Pass & QR Code (`/card`)
- Accessible to all authenticated users (members, managers, and admins all receive a pass).
- Emerald gradient club pass displaying full name, `@username`, status badge (`Pending Approval`, `Approved`, `Declined`), role badge, scannable QR code (`kolpi:member:PB-XXXXXX`), and monospace Member ID with one-tap copy-to-clipboard.
- **Tap-to-enlarge QR modal**: High-contrast fullscreen dialog (`256px` QR code) optimized for front-desk scanning.
- **Status-aware guidance banners**: Explains pending approval, active desk usage, or declined registration.
- **Reactive Member Benefits section** (`MemberBenefitsList variant="pass"`): Shows active club perks with visual states for `Active` (approved), `Unlocks on Approval` (pending), or `Locked` (declined).

### 7.3 Member Approval Queue (`/manager`)
- Accessible to `manager` and `admin` roles; surfaced in `AppShell` with a real-time amber badge showing pending registration count.
- Filter tabs for **Pending**, **Approved**, **Declined**, and **All** with live counts.
- Instant client-side search across full name, `@username`, email, phone number, and `memberCode`.
- Per-member actions:
  - `pending`: **Approve** or **Decline**
  - `rejected`: **Approve** (re-approve previously declined members)
  - `approved`: shows approval timestamp and **Revoke** action (sets status to `rejected`)

### 7.4 Member Benefits Management (`/benefits`)
- Accessible to `manager` and `admin` roles; supports up to 50 benefits (`MAX_BENEFITS`) with live `Active` and `Hidden` counts.
- **One-click Starter Seeding**: When empty, offers **"Load 4 Starter Benefits"**:
  1. *Member Court & Open-Play Rate* (`Member Rate`, `percent`)
  2. *Free Paddle & Ball Rental* (`Free Gear`, `sparkles`)
  3. *Loyalty Stamp Card* (`Play 10, Get 1 Free`, `award`)
  4. *Monthly Guest Pass* (`1x / Month`, `users`)
- Inline **Create / Edit** form with title (2–80 chars), optional highlight tag (<= 30 chars), description (5–240 chars with live counter), 6-option icon picker, and visibility toggle.
- List actions: **Move Up / Down** reorder controls, **Show / Hide** toggle, **Edit**, and two-step inline **Delete** confirmation.

### 7.5 Admin Account Management & Roster (`/admin`)
- Accessible to `admin` role only, split into two tabs:
  - **Create Account**: Visual role selector (`Member`, `Manager`, `Admin`) + profile & initial password fields. Admin-created accounts are immediately `approved`, assigned a unique `PB-XXXXXX` ID, and confirmed via a summary banner.
  - **All Accounts**: Club-wide user directory with role filter pills (`All`, `Members`, `Managers`, `Admins`) + counts and instant search across name, `@username`, email, phone, and `memberCode`.

### 7.6 Public Court Booking & Staff Desk (`/book`)
- Publicly accessible to guests and signed-in members; approved **Managers & Admins** visiting `/book` are taken directly to the **Court Staff Desk** (they do not self-book—`api.bookings.createBooking` also rejects manager/admin callers server-side since staff use Walk-In Booking or Court Blocks).
- Backed by Convex (`courts`, `bookings`, `courtBlocks`, `@convex-dev/rate-limiter`, `@convex-dev/resend`) with real-time availability (`api.bookings.listAvailability`), transactional overlap prevention, and Asia/Manila (UTC+8) server-side time checks.
- **Tiered Windows & Pricing**: Approved signed-in members receive **Php 400/hr** pricing and a **14-day** advance window (with 2-week switcher in `SlotPicker`); guests and pending/rejected accounts pay **Php 450/hr** with a **7-day** advance window.
- **Guardrails & Self-Service**: Per-player/phone caps (**max 2 active upcoming bookings**, **4 hrs/day**), rate-limited guest bookings & read-only **"Find My Booking"** (`BK-XXXXXX` + phone), **2-hour player cancellation cutoff**, 1-click **Copy Details** & **Add to Calendar (`.ics`)**, and automated **Resend email receipts** once a booking is confirmed and paid.
- **Court Staff Desk (`/book` for Manager/Admin)**: 3-tab desk workspace for **Reservations** (date & search, Mark Paid Cash/GCash, Resend Receipt, Check-In, No-Show, Cancel override), **Walk-In Booking** (guest or approved member lookup), and **Court Blocks** (single-date or weekly recurring Open Play / maintenance / tournament blocks).

### 7.7 Responsive Navigation & PWA Setup
- `AppShell` renders role-appropriate links (`Accounts` for admin, `Approvals` + `Benefits` + `Desk` for manager/admin, `Book` for members, `My Pass` for all roles) as top navigation pills on desktop (`lg:`) and a fixed bottom tab bar with iOS safe-area insets on mobile/tablet.
- Configured with `public/manifest.webmanifest` (`display: "standalone"`, `theme_color: "#065f46"`) and iOS web-app meta tags in `index.html`.

---

## 8. Known Gaps & Planned Work

### Current Gaps (Code-Verified)
- **No automated tests or linter yet**: `package.json` only defines `dev`, `build` (`tsc -b && vite build`), and `preview`.
- **No built-in QR camera scanner**: Passes generate `kolpi:member:<memberCode>`, but managers currently verify members manually via search on `/manager`.
- **No password change UI**: `api.auth.changePassword` is exported from `convex/auth.ts`, but no frontend screen or modal exposes it yet (and there is no forgot-password / admin password-reset flow).
- **Client-side collection filtering**: `api.manager.listMembers` and `api.admin.listAllUsers` use `.collect()` and filter search queries in the browser, which is fine for small club rosters but should move to paginated/indexed server queries if the roster grows large.

### Planned Features
- **Online Payment Gateway for Court Bookings**: Integrate a Philippine payment gateway (e.g., PayMongo / Maya / GCash / Card) into the existing `bookings` lifecycle (`pending_payment` with `holdExpiresAt` slot hold → webhook confirmation to `confirmed` / `paid` with `paymentProvider`, `paymentReference`, and `paidAt`).
- **QR Scanner & Desk Check-In Workflow**: Allow court managers/admins to scan `kolpi:member:<memberCode>` QR passes directly in-app to verify approval status and log court check-ins.
- **Digital Loyalty Stamp Tracking**: Track member visits in Convex to power the *Loyalty Stamp Card* perk (e.g., 10 check-ins unlock 1 free open-play session) and display stamp progress on `/card`.
- **Account Self-Service (Password & Profile)**: Expose `changePassword` in the UI, add admin/self password reset, and allow users to edit profile fields (full name, phone, email) safely while keeping auth indexes synchronized.
