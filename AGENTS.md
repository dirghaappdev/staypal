# Staypal (PGNest) — Project Knowledge Transfer & Agent Guide

> **Mandatory Agent Maintenance Rule**: Whenever any coding agent (OpenCode, Antigravity, Cursor, Claude Code, etc.) changes routes, auth/PIN rules, database tables or RPCs, migrations, environment variables, or build/deployment steps, it **must update this `AGENTS.md` file in the same change** before completing the task. Only document file paths, symbols, tables, and commands verified directly in the repository.

---

## 1. Project Overview

**Staypal** (also titled `PGNest` in metadata/defaults) is a mobile-first Paying Guest (PG) owner & manager web application:
- **Repository**: `https://github.com/dirghaappdev/staypal.git` (local GitHub Desktop mirror at `/Users/apple/Documents/GitHub/staypal`)
- **Architecture**: Static-export **Next.js 15 + React 19 + Tailwind CSS** frontend (`frontend/`) talking directly to **Supabase PostgreSQL + RLS + RPC** (project ref `exjvjyxxhchcnzuntysg`, region `ap-south-1`).
- **Legacy Note**: `backend/` holds an older FastAPI + SQLAlchemy backend; the live static web app does **not** use `backend/`—all data goes directly through `frontend/src/lib/api.ts` and `frontend/src/lib/supabase.ts`.

---

## 2. Authentication & Session Architecture (Daily Manager PIN)

Staypal uses a **zero-email-signup daily PIN** system verified inside PostgreSQL (no Supabase Auth email confirmation and no Edge Function dependency):

1. **Daily PIN Formula (`Asia/Kolkata`)**: `'5791' || DD` (2-digit day of month in IST, e.g., `579114` on the 14th).
   - Implemented in `public.verify_manager_pin(p_pin text)` inside [`supabase/migrations/20261214000001_pin_session_rls_and_docs.sql`](supabase/migrations/20261214000001_pin_session_rls_and_docs.sql).
   - Rate-limited via `private.pin_attempts` (15 failed attempts in 5 minutes temporarily locks verification).
2. **Session Token & Header Passing**:
   - Successful PIN verification inserts a 24-hour random token into `private.manager_sessions` and returns `{ ok: true, token, expires_at }`.
   - Frontend stores the token in `localStorage` under `staypal_manager_session_token` (`frontend/src/lib/supabase.ts`).
   - Custom `sessionAwareFetch` injects `x-staypal-session: <token>` on every Supabase PostgREST / RPC request (`persistSession: false`, `autoRefreshToken: false`).
   - All RLS policies call `private.has_valid_manager_session()`, which reads `request.headers::json->>'x-staypal-session'` and verifies it against `private.manager_sessions`.
   - Single-owner PG records use `DEFAULT_PG_OWNER_ID = "00000000-0000-0000-0000-000000000000"`.
3. **Auth Gate & Public Exception**:
   - [`frontend/src/components/AppShell.tsx`](frontend/src/components/AppShell.tsx) renders an animated splash screen ([`StaypalLogo`](frontend/src/components/StaypalLogo.tsx)) during session validation (`validate_manager_session`), then shows the 6-digit PIN screen unless unlocked or visiting `/pay`.
   - **`/pay` (`/pay?tenantId=...` / payment links)** intentionally bypasses the manager PIN gate (`isPayPage`) so residents can open shared rent payment links.

---

## 3. Database Schema & Migrations (`supabase/migrations/`)

Apply migrations sequentially via **Supabase CLI** (`supabase db push`) or the Supabase SQL Editor:

1. `20261213000001_initial_pg_management_schema.sql`: Core tables `rooms`, `beds`, `tenants`, `tenant_documents`, `rent_payments`, `pg_settings`.
2. `20261213000002_create_kyc_documents_bucket.sql`: Private `kyc-documents` Supabase Storage bucket.
3. `20261213000003_bed_categories_and_bed_codes.sql`: `public.bed_categories` (`code`, `name`, `description`, `default_rent`, `color`) plus `beds.bed_code` (`UNIQUE (owner_id, bed_code)`) and `beds.category_id`.
4. `20261213000004_manager_pin_rpc.sql`: Initial PIN helper RPC.
5. `20261214000001_pin_session_rls_and_docs.sql`: `private.manager_sessions`, `private.pin_attempts`, `private.has_valid_manager_session()`, `public.verify_manager_pin`, `public.validate_manager_session`, `public.logout_manager_session`, `public.tenant_document_files` (base64 KYC storage accessible under session RLS), and single-tenant PG RLS policies (`anon, authenticated`).
6. `20261214000002_catchy_bed_categories.sql`: Replaces starter `A1`–`E1` codes with descriptive catchy names (`BREEZE`, `HAVEN`, `SKYLINE`, `LOUNGE`, `COSY`) and updates matching `beds.bed_code` values (`101-BREEZE-1`, etc.).
7. `20261214000003_add_maharashtra_city.sql`: Adds nullable `city` column to `public.tenants` and `public.pg_settings`.
8. `20261215000001_tenant_police_verification.sql`: Adds `police_verification_status` (`pending` / `submitted` / `verified`), `police_station`, `police_verification_number`, `police_submitted_at`, `police_verified_at`, and `police_notes` to `public.tenants`, plus allows `'police_verification'` in `tenant_documents.doc_type`.

---

## 4. Frontend Structure & Key Flows (`frontend/src/`)

- **Static Export Constraint (`frontend/next.config.ts`)**: `output: "export"`, `trailingSlash: true`, `images: { unoptimized: true }`, optional `NEXT_PUBLIC_BASE_PATH` for GitHub Pages. Do **not** add server components requiring Node SSR or dynamic `[id]` path segments — pass IDs via query params (e.g., `/tenants/detail?id=<id>`).
- **Routes (`frontend/src/app/`)**:
  - `/` (`page.tsx`): Manager overview dashboard (occupancy, rent collected, pending dues, KYC alerts). Auto-redirects to `/configure?setup=1` if `total_rooms === 0`.
  - `/configure` (`configure/page.tsx`): Mobile-first 3-step **Setup PG** wizard:
    1. *Categories*: Catchy bed tier tags (`BREEZE`, `HAVEN`, `SKYLINE`, `LOUNGE`, `COSY`, etc.) and default rents.
    2. *Floors*: Floors, rooms per floor, beds per room — either **Same on All Floors** or **Per-Floor Mix (1BHK / 2BHK)** with different flat counts per floor and per-flat-type default bed counts — plus bed category mixing (rotate tiers, custom mix per room, or single tier) and PG city (`MaharashtraCitySelect`).
    3. *Beds & Cost*: Single-floor pill tabs + accordion room cards with category mix badges, editable unique `bed_code`, per-bed category picker, and per-bed `monthly_rent`.
  - `/rooms` (`rooms/page.tsx`): Floor/room/bed inventory, multi-category bed summary pills per room, **Add Room** modal with per-bed category & rent mixing, quick **Assign**, and **Move Resident Bed** transfer modal (optionally updates rent to target bed charge).
  - `/tenants` (`tenants/page.tsx`): Resident list with status/KYC/`Police Pending` filters and search by name, phone, `bed_code`, `bed_label`, city, bed category, or police reference.
  - `/tenants/register` (`tenants/register/page.tsx`): Resident onboarding with floor/room/bed picker, `MaharashtraCitySelect` (Tier 1/2/3 Maharashtra cities + Other), deposit/rent terms, initial police verification status, and queued KYC uploads (including Police Verification / NOC).
  - `/tenants/detail` (`tenants/detail/page.tsx`): Resident profile, **Police Verification** management card (status, station, PCC/ack reference, copyable intimation summary, and NOC upload shortcut), KYC vault viewer (`tenant_document_files`), bed transfer, checkout, and WhatsApp/SMS payment trigger.
  - `/payments` (`payments/page.tsx`) & `/pay` (`pay/page.tsx`): Billing records, UPI settings (`pg_settings`), and shareable payment page.
- **Data Access (`frontend/src/lib/api.ts`)**: Single typed `api` module wrapping all Supabase queries, demo seeders, config persistence (`applyPgConfig`, `saveBedCategoriesBulk`), tenant transfers, and KYC blob/document handling.

---

## 5. Development, Build & Deployment

### Environment Variables (`frontend/.env.local`)
- `NEXT_PUBLIC_SUPABASE_URL` (falls back to `https://exjvjyxxhchcnzuntysg.supabase.co` in `supabase.ts` and GitHub workflow)
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (public Supabase publishable key)
- `NEXT_PUBLIC_BASE_PATH` (set to `/<repo-name>` during GitHub Pages builds)

### Common Commands
```bash
cd frontend
npm install
npm run dev          # Local dev server on http://localhost:3000
npx tsc --noEmit     # TypeScript verification
npm run build        # Static export build -> frontend/out/
```

> **Next.js 15 Build Pitfall**: Running `npm run build` while `npm run dev` shares `frontend/.next` can cause a `/404.html` `<Html>` prerender collision. Always stop `next dev` and delete `frontend/.next` (`rm -rf frontend/.next`) before running `npm run build`.

### Hosting & CI/CD
- `.github/workflows/deploy-pages.yml` automatically installs dependencies, builds `frontend/out` with Node 22, and deploys to GitHub Pages whenever commits land on `main`.

---

## 6. How to Keep `AGENTS.md` Updated

1. **Before finishing any code/DB change**, check if your PR touched:
   - Routes or UI flows in `frontend/src/app/` or `AppShell.tsx`
   - Auth/PIN/RLS logic or migrations in `supabase/migrations/`
   - Env vars or CI/build settings in `frontend/` or `.github/workflows/`
2. **Update the matching section** in `AGENTS.md` (and `README.md` if setup steps changed) before committing.
3. **Portable workflow checklist**: Commit & push changes to `main` (GitHub triggers Pages deploy automatically), keep `frontend/.env.local` backed up securely outside Git, and let any new tool read `AGENTS.md` first before editing code.
