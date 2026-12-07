# Archfolio — Complete Project Guide

## Shared account and workspaces

One Supabase account gives access to the four modules from `/dashboard`:
architecture, contractor, home cost planner and material catalogue. Architect
and contractor profiles are separate and optional. Catalogue price entry requires
joining as a collector (or an administrator-assigned admin role).

Each module has its own sidebar with its relevant pages and links to switch
workspaces. The header's Back link returns to the relevant section or module
overview, including when a page is opened directly.

## Material catalogue setup

Apply the Supabase migrations in order before using `/catalogue`, `/variants`,
`/coverage`, or `/prices/new`. Migration `0003_material_catalogue.sql` replaces
the old `materials` table and removes references that cannot be matched to the
new catalogue variants; back up or migrate existing data before running it.
Do not rerun it on a database where it has already been applied.

Catalogue accounts are separate from sign-in accounts. Signed-in users can join
as collectors; an administrator must assign admin roles through a trusted
database connection. Admins can import the starter CSV from the catalogue
dashboard. Imported variants do not include price observations; record actual
material or labour prices using **Add prices**.

Migration `0005_shared_material_rate_basis.sql` keeps the shared `materials`
view read-only and replaces missing prices with null. Migration
`0006_restore_materials_contract.sql` restores its seven-column contract;
observation counts and quality flags come from `variant_rates` instead.
Deploy the updated architect and contractor screens before reviewing and
applying `0006`: older screens that depend on the extra `materials` columns
would otherwise show prices as unavailable. The new screens work with either
version of the view and do not treat missing prices as free materials.
When migrations are applied through the SQL editor, reconcile migration
history before using a migration runner.
The contractor quote continues to use the contractor's own rate; catalogue
ranges are reference-only. Quote prices are not fed back into the catalogue
until the required contractor consent and a separately reviewed migration exist.

Apply `supabase/migrations/0007_atomic_option_sheets.sql` before deploying the
updated option-sheet editor. It saves each sheet and its rooms, items and
options in one transaction, so a failed save does not remove existing data.
Apply `supabase/migrations/0008_atomic_quotes.sql` before deploying the updated
quote editor; quote details and lines are also saved together atomically.

## Home Cost Planner

The planner starts at `/home-cost`. `/explore`, `/estimate`, `/plan` and shared `/p/<share_id>`
pages are public. `/my-plans` requires the shared Supabase login. Planner users
can sign in with an email link; existing password logins remain available. A
browser draft is saved locally and carried over after sign-in. Opening a saved
plan replaces the browser draft after confirmation. Use **Start a new plan** on
the plan page to begin another one; save the current draft first if needed.
Public catalogue data is cached in the current browser tab for up to 30 seconds.
Saving a price or importing catalogue data in that tab clears the cache; changes
from other tabs or devices appear on a subsequent load after the cache expires.
Catalogue and saved-plan details are fetched in pages so server row limits do
not silently truncate them. If a page fails, the operation reports an error
instead of opening an incomplete plan. A changed row count between pages also
requires a retry; paging is not a database snapshot and cannot detect every
concurrent change.
The catalogue dashboard, variant directory, coverage checklist and price entry
share the tab-local active-variant and regional rate cache. The variant and
coverage lists render 20 matching records at a time; their filters still search
the complete loaded catalogue. Large catalogues may require multiple requests.

The private projects, option sheets, past jobs and quotes lists load 20 records
at a time. Project photos and quote lines are fetched only for the current page;
the lists provide previous/next controls and refresh after a deletion.
Public portfolio and material cards defer off-screen images, while public page
metadata and page rendering share matching database reads within each request.
Images are still served at their original resolution.
Apply `supabase/migrations/0009_home_plan_autosave.sql` before deploying the
updated planner. Signed-in users' complete changes are saved automatically
after a short delay; incomplete drafts and signed-out edits stay in the browser.
Saving pauses on errors or version conflicts. Retry, open the latest saved plan,
or save a new copy rather than overwriting work from another device. Drafts
from older versions without a revision must be reopened or saved as a new copy.
An existing unowned browser draft requires an explicit save to the signed-in
account before automatic syncing, to avoid attaching it to the wrong account.
The plan page can download a JSON backup and restore it as a new browser draft,
including incomplete choices. Backups exclude account and share identifiers;
they are unencrypted files, so keep them private. Restoring replaces the current
browser draft and does not overwrite the original account plan. Once signed in,
a complete restored draft is automatically saved as a new account plan.

**Fit to my budget** is a rule-based comparison, not generative AI. It starts
with the cheapest priced basic variant in the same catalogue material and unit
(or the cheapest priced variant when no basic variant exists), then tries higher
tier upgrades in line order against the budget's high
estimate. Review suitability before applying; ranges use current Islamabad and
Rawalpindi observations and are estimates, not quotes.

Review and apply `supabase/migrations/0004_home_cost_planner.sql` after the
earlier migrations, before enabling plan saving or sharing. It creates separate
homeowner and plan tables, owner-only RLS policies and the read-only sharing
function. It preserves existing catalogue admin and collector roles. The
planner only reads catalogue tables and rates; plans store choices rather than
prices. A line has no range until a material price has been recorded within
the catalogue's 365-day window for its variant and region. Use the line's
**Record a price** link to add a verified observation as a collector. Labour-only
observations cannot establish a material range. Catalogue variants without observations show no price range, and the
seeded package rates should be reviewed against actual local data before use.
Do not rerun this migration on a database where it has already been applied.
If it was applied through the SQL editor, reconcile the migration history before
using a migration runner.

Use the existing `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`
(or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) environment variables; never expose
a service-role key. Configure Supabase Auth's site URL and allowed redirect URLs
for the deployed and local `/auth/callback` URLs, and enable email magic links.
For public sign-ups, configure a custom SMTP provider in Supabase Auth; the
default sender is restricted to project team addresses and is not for
production. Configure the production site URL and redirect allowlist before
deployment, including the callback URL for each app origin.
To enable Google sign-in, create a Google Cloud OAuth **Web application**,
configure its consent screen and add the Supabase Google provider's callback
URL to its authorized redirect URIs. Enter the client ID and secret directly
in Supabase Auth's Google provider settings; do not put the secret in the app
or repository. Add each app's `/auth/callback` to the Supabase redirect
allowlist, then set `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=true` for the app and
restart or redeploy it. Until then the Google button stays disabled; existing
email/password and email-link sign-in are unchanged.
Open the email link in the same browser and device to carry over the local draft.
Referral codes supplied in `?ref=CODE` are retained in a cookie for 30 days
and recorded when a homeowner profile is first created.

From `ArchPolio`, run `npm install` and `npm run dev`. Run the regression suite
on Node.js 22.6 or newer with `npm test`.

> This document explains **everything** in this repository: what the product is, every file, what each file does, and how the files connect to each other. Read it top-to-bottom and you will be able to answer almost any technical question about the project.

---

## 1. What this project is

**Archfolio** is a web app for **architects and small architecture firms in Pakistan**. It has three jobs:

1. **Portfolio** — each architect gets a public page (`/a/<username>`) listing their published projects.
2. **Project library** — a private workspace to create, edit, publish/unpublish, and delete projects with photos.
3. **Material option sheets** — a private tool to build a client-facing sheet of rooms → items → up to 3 material choices each, with PKR cost ranges, then print it to PDF.

The package name in `package.json` is technically `architect-portfolio`, but the product brand shown in the UI is **archfolio**.

Not an e-commerce site, not a CAD tool. It is a **portfolio + proposal/estimate helper**.

---

## 2. Tech stack (exact versions)

From `package.json`:

| Layer | Technology | Version |
| --- | --- | --- |
| Framework | **Next.js** (App Router) | `16.4.6` |
| UI library | **React** / React DOM | `19.3.0` |
| Language | **TypeScript** | `^5` |
| Styling | **Tailwind CSS** + custom CSS | `^4` (via `@tailwindcss/turbopack`) |
| Auth / DB / Storage | **Supabase** (`@supabase/supabase-js`, `@supabase/ssr`) | `^2.117.3`, `^0.12.7` |
| Lint | **ESLint** + `eslint-config-next` | `^9` / `16.4.6` |
| Hosting (intended) | **Vercel** | — |

### Important framework note
This is **Next.js 16**, which has breaking changes from the Next.js most people know:

- The old `middleware.ts` file convention has been **renamed to `proxy.ts`**, and the exported function is now named `proxy` instead of `middleware`. This project follows the new convention in `src/proxy.ts`. (Confirmed against `node_modules/next/dist/docs/.../proxy.md`.)
- `cookies()` and dynamic `params` are **async** and must be awaited.
- Root layout uses the generated `LayoutProps<"/">` type; pages use the generated route types.

The `AGENTS.md` file warns agents to read `node_modules/next/dist/docs/` before writing code, because this Next.js differs from training-data knowledge.

---

## 3. High-level architecture

```
Browser (React client components)
        │
        │  1. Auth + data + file uploads over HTTPS
        ▼
Supabase (Postgres + Auth + Storage)  ◄── Row Level Security (RLS) enforces all access rules
        ▲
        │  2. Server-side reads for public pages
        │
Next.js server (App Router)
  ├─ src/proxy.ts        → runs before every request: refreshes session, redirects
  ├─ Server Components   → public portfolio pages (read-only via anon key + RLS)
  └─ Client Components   → dashboard, forms, uploads (via browser client)
```

Key idea: **there is no custom backend API.** The browser and server talk **directly to Supabase**. All security is enforced in the database by **Row Level Security policies** (in `supabase/migrations/0001_initial_schema.sql`). The app only ever uses the **public anon key**, never a service-role key.

Two Supabase client factories exist for two environments:
- Browser (Client Components) uses `src/lib/supabase/client.ts`.
- Server (Server Components / Route Handlers) uses `src/lib/supabase/server.ts`.
- The request-time session refresh + redirect logic lives in `src/lib/supabase/middleware.ts`, invoked by `src/proxy.ts`.

---

## 4. Directory tree (only meaningful files)

```
Artitect_Mvp/
├─ .env.example              # template for required env vars
├─ .env.local                # real secrets (gitignored, not committed)
├─ .gitignore                # ignores node_modules, .next, .env*, etc.
├─ AGENTS.md                 # instructions for AI agents about this Next.js version
├─ README.md                 # this document
├─ eslint.config.mjs         # ESLint flat config
├─ next.config.ts            # Next.js config (Turbopack + Tailwind loader)
├─ next-env.d.ts             # auto-generated Next types (gitignored)
├─ package.json              # scripts + dependencies
├─ package-lock.json         # locked dependency tree
├─ tsconfig.json             # TypeScript config + "@/*" path alias
├─ tsconfig.tsbuildinfo      # TS incremental build cache (gitignored)
├─ public/                   # static assets (default Next SVG placeholders)
│  ├─ file.svg, globe.svg, next.svg, vercel.svg, window.svg
├─ supabase/
│  ├─ migrations/
│  │  └─ 0001_initial_schema.sql   # tables, indexes, triggers, RLS, storage bucket
│  └─ seed.sql                     # 25 sample materials with PKR rates
└─ src/
   ├─ proxy.ts                     # Next 16 request interceptor (was "middleware")
   ├─ lib/
   │  ├─ utils.ts                  # shared constants + formatting/slug/URL helpers
   │  ├─ database.types.ts         # hand-written TypeScript types for all DB tables
   │  └─ supabase/
   │     ├─ client.ts              # browser Supabase client (singleton)
   │     ├─ server.ts              # server Supabase client (cookie-based)
   │     └─ middleware.ts          # session refresh + auth/profile redirect logic
   ├─ components/
   │  ├─ auth-form.tsx             # login / signup / reset shared form
   │  ├─ choice-group.tsx          # reusable multi-select checkbox group
   │  ├─ copy-link-button.tsx      # "copy link" button for public pages
   │  ├─ dashboard-shell.tsx       # sidebar + topbar wrapper for the workspace
   │  ├─ option-sheet-form.tsx     # the material option-sheet builder (biggest file)
   │  ├─ project-form.tsx          # create/edit a project with photo upload
   │  ├─ setup-notice.tsx          # shown when Supabase env vars are missing
   │  └─ theme-toggle.tsx          # light/dark mode switch
   └─ app/
      ├─ globals.css               # all styling (design tokens, layout, print, dark mode)
      ├─ layout.tsx                # root layout: metadata + ThemeToggle + <html>
      ├─ favicon.ico
      ├─ page.tsx                  # public marketing landing page "/"
      ├─ login/page.tsx            # "/login"
      ├─ signup/page.tsx           # "/signup"
      ├─ reset/page.tsx            # "/reset" (request password reset email)
      ├─ update-password/page.tsx  # "/update-password" (set new password)
      ├─ onboarding/page.tsx       # "/onboarding" (pick username)
      ├─ dashboard/page.tsx        # "/dashboard" overview
      ├─ profile/edit/page.tsx     # "/profile/edit"
      ├─ projects/
      │  ├─ page.tsx               # "/projects" list
      │  ├─ new/page.tsx           # "/projects/new"
      │  └─ [id]/page.tsx          # "/projects/<id>" edit
      ├─ sheets/
      │  ├─ page.tsx               # "/sheets" list
      │  ├─ new/page.tsx           # "/sheets/new"
      │  └─ [id]/page.tsx          # "/sheets/<id>" edit
      ├─ a/[username]/page.tsx     # public architect portfolio
      ├─ a/[username]/[slug]/page.tsx  # public project detail
      └─ auth/callback/route.ts    # OAuth/email-confirmation code exchange
```

---

## 5. Configuration files (root)

### `package.json`
Defines the project name (`architect-portfolio`), scripts, and dependencies.
Scripts:
- `npm run dev` → `next dev` (start dev server, Turbopack)
- `npm run build` → `next build`
- `npm run start` → `next start` (serve production build)
- `npm run lint` → `eslint`

### `next.config.ts`
Configures **Turbopack** (Next 16's bundler) with a rule that runs the `@tailwindcss/turbopack` loader on every `*.css` file. This is how Tailwind v4 is wired in — there is **no `tailwind.config.js`** and **no `postcss.config.js`** in this repo; Tailwind v4 is configuration-free and loaded through Turbopack.

### `tsconfig.json`
TypeScript settings. Key points:
- `strict: true`, `noEmit: true` (type-check only; Next compiles).
- Path alias `"@/*": ["./src/*"]` — this is why imports look like `@/lib/utils` and `@/components/...`.
- Includes `next-env.d.ts`, all `.ts/.tsx`, and `.next/types/**` (generated route types).

### `eslint.config.mjs`
ESLint **flat config**. Combines `eslint-config-next/core-web-vitals` and `eslint-config-next/typescript`, and ignores `.next`, `out`, `build`, `next-env.d.ts`.

### `.env.example`
Template for the two required environment variables:
```
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-supabase-publishable-key
```
Both are `NEXT_PUBLIC_` so they are available in the browser. A legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY` is also supported. Never use the service-role key.

### `.env.local`
The real local secrets (created by copying `.env.example`). Gitignored by the `.env*` rule.

### `.gitignore`
Ignores `node_modules`, `.next`, `out`, `build`, `.env*`, `*.tsbuildinfo`, `next-env.d.ts`, `.vercel`, OS files, logs.

### `AGENTS.md`
AI-agent instructions. Explains this is Next.js 16 with breaking changes and that the agent must read `node_modules/next/dist/docs/` before coding. It is auto-maintained by `next dev`.

### `next-env.d.ts`
Auto-generated TypeScript reference file for Next. Gitignored, not hand-edited.

---

## 6. Supabase layer — database, auth, storage

### `supabase/migrations/0001_initial_schema.sql`
The **entire database definition**, run once in the Supabase SQL Editor. In order, it:

1. **Enables `pgcrypto`** (for `gen_random_uuid()`).
2. **Creates 8 tables:**

| Table | Purpose | Key columns |
| --- | --- | --- |
| `architects` | One row per user = their profile | `id` (PK, = `auth.users.id`), `username` (unique, regex-checked), `full_name`, `firm_name`, `photo_path`, `city`, `bio` (≤500), `building_types[]`, `styles[]`, `software[]`, contact + social URLs |
| `projects` | Portfolio projects | `id`, `architect_id` (FK), `slug`, `title`, `building_type`, `city`, `year_completed`, `covered_area_sqft`, `styles[]`, `description` (≤1000), `materials[]`, `cover_photo_id`, `status` (`draft`/`published`), unique `(architect_id, slug)` |
| `project_photos` | Photos of a project | `id`, `project_id` (FK), `storage_path`, `position` |
| `materials` | Global catalog of materials | `id`, `name`, `category`, `unit`, `rate_low_pkr`, `rate_high_pkr`, unique `(name, category)` |
| `option_sheets` | A client-facing sheet | `id`, `architect_id` (FK), `client_name`, `project_name` |
| `sheet_rooms` | Rooms inside a sheet | `id`, `sheet_id` (FK), `name`, `position` |
| `sheet_items` | Items inside a room | `id`, `room_id` (FK), `item_name`, `quantity`, `unit`, `position` |
| `sheet_options` | Material choices per item | `id`, `item_id` (FK), `material_id` (FK), `is_recommended`, unique `(item_id, material_id)` |

   Note: `projects.cover_photo_id` initially has no FK, then a constraint `projects_cover_photo_fk` is added referencing `project_photos(id)` with `ON DELETE SET NULL` (a circular-ish relationship, added after both tables exist).

3. **Creates indexes** for the common query patterns (`projects_architect_status_idx`, `project_photos_project_position_idx`, `sheet_rooms_sheet_position_idx`, `sheet_items_room_position_idx`, `sheet_options_item_idx`).
4. **Creates a `set_updated_at()` trigger function** and attaches it to `architects`, `projects`, and `option_sheets` so `updated_at` auto-updates on every UPDATE.
5. **Enables Row Level Security (RLS)** on all 8 tables.
6. **Grants** table-level permissions: `anon` can SELECT architects/projects/project_photos; `authenticated` can also INSERT/UPDATE/DELETE their own rows; materials are SELECT-only for authenticated.
7. **Creates RLS policies:**
   - Architects: anyone can read profiles; only the owner can insert/update/delete their row (`id = auth.uid()`).
   - Projects: anyone can read a row if `status = 'published'` **or** it belongs to them; owner-only writes.
   - Project photos: readable when the parent project is published **or** owned; owner-only writes.
   - Materials: authenticated users can read; **no write policy** (catalog is read-only to the app).
   - Option sheets/rooms/items/options: only the owning architect, enforced through nested `EXISTS` joins up to `option_sheets.architect_id`.
8. **Creates the storage bucket** `architect-assets`: public read, 5 MB limit, MIME types `image/jpeg`, `image/png`, `image/webp`.
9. **Creates storage policies**: anyone can read; authenticated users may insert/update/delete **only inside their own folder**, enforced by `(storage.foldername(name))[1] = auth.uid()`. This is why every uploaded file path starts with the user's UUID.

### `supabase/seed.sql`
Legacy seed for the initial `materials` table, with indicative test values rather than real quotations. It is not compatible with the read-only view introduced by migration `0003`; use the catalogue import for the current schema.

### `src/lib/database.types.ts`
Hand-written TypeScript mirror of the SQL schema. Defines row types (`Architect`, `Project`, `ProjectPhoto`, `Material`, `OptionSheet`, `SheetRoom`, `SheetItem`, `SheetOption`) and a `Database` type mapping each table to a generic `Table<Row>` (`Row`, `Insert`, `Update`, `Relationships`). This `Database` type is passed as the generic parameter to every Supabase client, giving **type-safe queries** throughout the app (e.g. `supabase.from("projects").select("*")` returns typed rows). If you change the DB schema, you update this file too.

---

## 7. Supabase client helpers (`src/lib/supabase/`)

### `client.ts` — browser client
- Marked `"use client"`.
- `createClient()` reads `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or the legacy `_ANON_KEY`), throws a clear error if missing, and returns a **memoized singleton** `createBrowserClient<Database>(...)`.
- Used by every Client Component (`auth-form`, `dashboard-shell`, dashboard/projects/sheets/profile pages, etc.) for auth, queries, and file uploads.

### `server.ts` — server client
- `createClient()` (async) uses `createServerClient<Database>(...)` with Next's `cookies()` store.
- `getAll()` reads cookies; `setAll()` writes them, wrapped in try/catch because **Server Components cannot mutate cookies** (the proxy handles refresh instead).
- Used by public Server Components (`a/[username]` pages) and the auth callback route for read-only queries and the OAuth code exchange.

### `middleware.ts` — session + redirect engine
`updateSession(request)` is the brain of access control, called from `proxy.ts`. Steps:
1. Creates a server client bound to the incoming request/response cookies.
2. If env vars are missing, returns the response unchanged (app still boots).
3. Calls `supabase.auth.getUser()` to verify the session and (re)write refreshed auth cookies.
4. **Redirect rules:**
   - Protected prefixes (`/onboarding`, `/dashboard`, `/profile`, `/projects`, `/sheets`) + no user → redirect to `/login?next=<path>`.
   - Auth pages (`/login`, `/signup`, `/reset`) + user → redirect to `/dashboard`.
   - Signed-in user on a protected page **without an architects row** → redirect to `/onboarding`.
   - Signed-in user on `/onboarding` **with** an architects row → redirect to `/dashboard`.

---

## 8. `src/proxy.ts` — the Next 16 request interceptor

This is the **renamed Next.js `middleware`** (see §2). It exports:
- `proxy(request)` → delegates straight to `updateSession(request)`.
- `config.matcher` → runs on all routes **except** `_next/static`, `_next/image`, `favicon.ico`, and static image files (svg/png/jpg/jpeg/gif/webp).

So every page navigation first passes through Supabase session refresh and the redirect rules above. This is what actually **protects the workspace routes** at the edge before a page renders.

---

## 9. Shared utilities

### `src/lib/utils.ts`
The shared toolbox, imported by nearly every component:
- **Constants** (used to build form chip options): `BUILDING_TYPES`, `DESIGN_STYLES`, `SOFTWARE`, `MATERIAL_CATEGORIES`.
- `slugify(value)` → lowercase, spaces→hyphens, strip non-alphanumerics, collapse/trailing-trim hyphens, max 70 chars. Used for project URLs.
- `formatPKR(amount)` → `Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR" })`.
- `formatRange(low, high)` → `"PKR x – PKR y"`.
- `getMaterialRange(material, quantity)` → `{ low, high }` = `rate_low_pkr × qty`, `rate_high_pkr × qty`. This is the **cost calculation core** for option sheets.
- `getPublicImageUrl(path)` → builds a Supabase Storage public URL: `${NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/architect-assets/<path>`, URL-encoding each path segment. Returns `null` for empty path or missing env.
- `isValidWebUrl(value)` → empty is valid; otherwise must parse as `http:`/`https:`.

---

## 10. Reusable components (`src/components/`)

### `setup-notice.tsx`
Simple screen telling the developer to copy `.env.example` to `.env.local` and add Supabase credentials. Shown by pages when env vars are absent, so the app degrades gracefully instead of crashing. Relationships: used by `login`, `signup`, `reset`, `update-password` pages and by `dashboard-shell`.

### `theme-toggle.tsx`
Client component that toggles light/dark mode. Reads/writes `localStorage` key `archfolio-theme`, falls back to `prefers-color-scheme`, and sets `document.documentElement.dataset.theme`. Rendered once globally by `app/layout.tsx`. Relationship: CSS in `globals.css` reacts to `:root[data-theme="dark"]`.

### `choice-group.tsx`
Generic reusable **multi-select** checkbox group. Props: `label`, `options`, `selected`, `onChange`. Used by `profile/edit` (building types, styles, software) and `project-form` (design styles).

### `dashboard-shell.tsx`
The **workspace chrome**: left sidebar (brand, nav links to Overview/Projects/Option sheets/My profile, public-profile link, avatar/name, log out) and top bar. It:
- Verifies the user client-side and redirects to `/login` or `/onboarding` as needed.
- Loads the profile summary (`full_name`, `username`, `photo_path`).
- Renders `SetupNotice` if Supabase is unconfigured.
- Wraps `children` (the actual page content).
**Every authenticated page** (`dashboard`, `projects`, `sheets`, `profile/edit`, `onboarding`, `project-form`, `option-sheet-form`) wraps its content in `DashboardShell`.

### `auth-form.tsx`
One component handling **three modes** (`login` | `signup` | `reset`) for `login`, `signup`, and `reset` pages. Uses the browser client:
- `signup` → `auth.signUp` with `emailRedirectTo` = `/auth/callback?next=/onboarding`.
- `login` → `auth.signInWithPassword`, then `router.replace("/dashboard")`.
- `reset` → `auth.resetPasswordForEmail` with redirect to `/auth/callback?next=/update-password`.
Renders a split layout (aside marketing copy + form), inline errors/success, and cross-links between modes.

### `copy-link-button.tsx`
Client component that copies `window.location.href` to the clipboard (`navigator.clipboard`) and shows "Link copied ✓", with a `window.prompt` fallback. Used on the public portfolio and project pages.

### `project-form.tsx`
The create/edit project form. A large Client Component:
- Loads the architect profile and (when editing) the project + its photos.
- Fields: title, building type, city, year, covered area, materials (comma list), description, design styles (`ChoiceGroup`), status (draft/published), and photos.
- **Photo handling:** lets you pick 1–10 JPG/PNG/WebP images ≤5 MB, previews them via `URL.createObjectURL`, marks one as the **cover**, and stages deletions in-memory by prefixing ids with `removed:`.
- **On save:** checks slug collisions (appends `-2`, `-3`, …), inserts/updates the `projects` row, uploads each new file to `architect-assets/<userId>/<projectId>/<uuid>.<ext>`, inserts `project_photos` rows, sets `cover_photo_id`, then deletes removed photo rows + files. Includes **rollback cleanup** if a step throws.
- Wraps everything in `DashboardShell`. Used by `projects/new/page.tsx` and `projects/[id]/page.tsx`.

### `option-sheet-form.tsx`
The most complex file — the **material option-sheet builder**. A Client Component managing nested draft state:
- Types `RoomDraft → ItemDraft → OptionDraft`.
- Loads profile, all `materials`, and (when editing) the sheet with its rooms/items/options assembled from separate queries.
- New sheets default to one "Lounge" room with one Flooring item.
- Lets you add/remove rooms, add/remove items (category, quantity, unit), and add up to **3 material options** per item with exactly **one recommended**.
- Live **`useMemo` total**: sums only the **recommended** option of each item (quantity × rate range) → `formatRange`.
- **On save:** upserts `option_sheets`, deletes + re-inserts `sheet_rooms`/`sheet_items`/`sheet_options` (simplest reliable nested write), then navigates to `/sheets`.
- Renders a **print header/footer** with the architect's name, firm, city, contact email/phone and a disclaimer; the "Download PDF" button just calls `window.print()`. `no-print`/`print-header`/`print-*` CSS classes control what shows on paper.
- Wraps everything in `DashboardShell`. Used by `sheets/new/page.tsx` and `sheets/[id]/page.tsx`.

---

## 11. App routes (`src/app/`)

### `layout.tsx` (root layout)
Sets site metadata (title template `%s — Archfolio`, description) and renders `<html lang="en">` with `<body>` containing `{children}` plus the global `<ThemeToggle />`. Also imports `globals.css`. Uses the generated `LayoutProps<"/">` type.

### `globals.css`
**All styling.** ~430 lines. Contains:
- `@import "tailwindcss"` (Tailwind v4 entry) and an `@theme inline` block mapping design tokens.
- CSS variables for colors/typography (`--background`, `--foreground`, `--muted`, `--line`, `--green`, `--serif`).
- Custom classes for every UI region: landing page, hero, dashboard layout/sidebar/topbar, forms, cards, stats, public pages, option-sheet rooms/items/options, etc.
- Responsive `@media (max-width: 800px/700px/560px)` rules.
- `@media print` rules that hide sidebar/nav/buttons (`.no-print`) and reveal `.print-header`/`.print-footer` for the PDF output.
- `:root[data-theme="dark"]` rules powering dark mode (driven by `theme-toggle.tsx`).

### Public routes
- **`page.tsx` (`/`)** — marketing landing page. Fully static (hardcoded projects + Unsplash images). Links to `/login` and `/signup`. No Supabase.
- **`a/[username]/page.tsx`** — public architect portfolio. **Server Component** using the server Supabase client + RLS. Loads the architect by username, their **published** projects, and photos; renders avatar, bio, specialties, contact (WhatsApp/email), social links, and a project grid. Has `generateMetadata` for Open Graph/Twitter previews. Returns `notFound()` or an "unavailable" screen appropriately.
- **`a/[username]/[slug]/page.tsx`** — public project detail (Server Component). `loadPublicProject` fetches architect + published project + photos; renders a gallery (cover first) and details. Also has SEO `generateMetadata`.

### Auth routes
- **`login/page.tsx`**, **`signup/page.tsx`**, **`reset/page.tsx`** — thin Server Components: render `SetupNotice` if env is missing, otherwise `<AuthForm mode="…" />`.
- **`update-password/page.tsx`** — Client Component form to set a new password (`auth.updateUser`) after the reset email link; validates password match, then redirects to `/dashboard`.
- **`auth/callback/route.ts`** — Route Handler (GET). Reads `?code` and `?next` (defaults `/onboarding`), sanitizes `next` to a same-origin relative path, exchanges the code for a session via the server client, and redirects (to `/login?error=…` on failure). This is the landing point for email-confirmation and password-reset links.

### Workspace routes (all wrap `DashboardShell`)
- **`onboarding/page.tsx`** — pick a unique username. Validates regex `^[a-z0-9-]{3,30}$`, checks availability, inserts the `architects` row with defaults (`full_name: "Your name"`, `city: "Islamabad"`), handles duplicate-key error `23505`, then sends you to `/profile/edit`.
- **`dashboard/page.tsx`** — overview: loads profile, projects, and sheets; shows stat cards (projects / published / option sheets / portfolio status), onboarding prompts, and "recent" lists.
- **`profile/edit/page.tsx`** — full profile editor: photo/logo upload (JPG/PNG ≤2 MB) to `architect-assets/<userId>/profile-<uuid>.<ext>`, all profile fields, `ChoiceGroup`s for types/styles/software, contact and social URLs (validated with `isValidWebUrl`). Deletes the replaced old photo, with cleanup on failure.
- **`projects/page.tsx`** — lists your projects with cover thumbnails + status pills; delete removes storage files then the `projects` row (photos cascade).
- **`projects/new/page.tsx`** — renders `<ProjectForm />`.
- **`projects/[id]/page.tsx`** — awaits `params`, renders `<ProjectForm projectId={id} />`.
- **`sheets/page.tsx`** — lists your option sheets with updated dates; delete cascades to rooms/items/options.
- **`sheets/new/page.tsx`** — renders `<OptionSheetForm />`.
- **`sheets/[id]/page.tsx`** — awaits `params`, renders `<OptionSheetForm sheetId={id} />`.

---

## 12. How the pieces connect (relationships)

**Auth/session flow**
`login/signup/reset` pages → `AuthForm` → browser client → Supabase Auth → (email link) → `auth/callback/route.ts` → server client `exchangeCodeForSession` → cookies. On every subsequent request `proxy.ts` → `middleware.updateSession` refreshes those cookies and enforces redirects. `dashboard-shell` double-checks the session client-side and routes users to `/onboarding` vs `/dashboard`.

**Data flow (authenticated pages)**
Client Components call `createClient()` (browser) → Supabase Postgres directly → RLS decides what rows come back. There is no API layer.

**Data flow (public pages)**
Server Components call `createClient()` (server, cookie-based) → Supabase → reads published rows/anonymous-visible data per RLS. Type safety comes from `database.types.ts` passed as the client generic.

**Type/utility spine**
`database.types.ts` feeds types into every Supabase client and component. `utils.ts` supplies constants used to build forms and formatting functions used to render money, slugs, ranges, and image URLs — shared by `project-form`, `option-sheet-form`, `profile/edit`, the public pages, and `dashboard-shell`.

**Storage spine**
Every file path begins with the user's UUID so the storage RLS policy `(storage.foldername(name))[1] = auth.uid()` passes. `getPublicImageUrl()` turns the stored `storage_path` into a displayable URL everywhere images are shown.

**Styling spine**
`layout.tsx` imports `globals.css`; `theme-toggle.tsx` flips `data-theme` which the same stylesheet interprets; `no-print`/`print-*` classes in `option-sheet-form` are realized by the `@media print` block in `globals.css`.

**Database spine**
`0001_initial_schema.sql` creates everything and the RLS rules that make the whole no-backend design safe; `seed.sql` populates the `materials` catalog that `option-sheet-form` reads; `database.types.ts` mirrors that schema for the compiler.

---

## 13. Feature walkthroughs (quick answers)

- **"Where are costs calculated?"** In `utils.ts:getMaterialRange` (rate × quantity); the running total is the `useMemo` in `option-sheet-form.tsx`, summing only recommended options.
- **"How is a project made public?"** `status` is set to `published` in `project-form.tsx`; the RLS policy `Anyone can read published projects` then exposes it, and `projects/page.tsx` offers a public link.
- **"How is a PDF generated?"** No PDF library — `window.print()` on the option sheet, with `@media print` CSS and print-only header/footer. User picks "Save as PDF".
- **"Who can read whose data?"** Enforced entirely by RLS in the migration — e.g. sheet data is only readable by the owning architect; only published projects/photos are public.
- **"Why is there no `middleware.ts`?"** Next.js 16 renamed it to `proxy.ts`; the logic lives in `src/lib/supabase/middleware.ts` and is invoked by `src/proxy.ts`.
- **"How are images secured?"** Bucket is public-read but writes are restricted to the user's own folder; app-side checks (type/size) add a second layer.

---

## 14. Local setup (summary)

1. Create a Supabase project and review and apply the migrations in order. See the migration and deployment precautions above. The legacy `supabase/seed.sql` targets the old `materials` table and must not be run after migration `0003`; use the catalogue import instead.
2. In Supabase **Authentication → URL Configuration**, set Site URL `http://localhost:3000` and add `http://localhost:3000/auth/callback`. Enable email confirmation.
3. Add your Project URL and publishable key to `.env.local` as `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (**never** the service-role key). The legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY` is also supported.
4. `npm install` then `npm run dev` → http://localhost:3000. Without env vars, the landing page works and workspace pages show the setup notice.

### Development checks
```bash
npm run lint
npm test
npx tsc --noEmit
npm run build
```

---

## 15. One-paragraph summary

Archfolio is a Next.js 16 (App Router, React 19, Tailwind v4) TypeScript app that talks **directly** to Supabase for auth, Postgres, and file storage, with all authorization enforced by **Row Level Security** in the Supabase migrations. A request-level `src/proxy.ts` refreshes the session and enforces redirects. Public pages are **Server Components**; authenticated workspaces use typed Supabase clients and owner-scoped database policies.

## Contractor workspace

The shared signup/login now opens a module dashboard. One Supabase Auth account can create both an architect profile (`/a/{username}`) and a contractor profile (`/c/{username}`); each module keeps its own profile, jobs/projects and documents.

- Contractor profile, materials and public past jobs: `/contractor`, `/contractor/profile`, `/jobs`
- Private itemised quotes: `/quotes`; quote numbers are assigned in Postgres, draft lines can be edited, final quotes are locked, and final copies can be printed/saved as PDF.
- Apply `supabase/migrations/0001_initial_schema.sql` first, then `0002_contractor_workspace.sql`, then run `supabase/seed.sql`.
- The existing `public.materials` table is the read-only catalogue used by this project (each row acts as a selectable material variant with a PKR range). Public profile pages read names through `contractor_public_materials`; catalogue rate ranges are not exposed to anonymous users or printed on quotes.
- AI profile drafting and quote quick-fill still need the team's model/provider and server-side credentials before they can be safely enabled. Do not put an AI key in a `NEXT_PUBLIC_` variable.

---

## 16. Material Catalogue Workspace (Module 3)

The internal Material Catalogue provides standardised construction and finishing specifications with dynamic price ranges for Islamabad & Rawalpindi (`isb-rwp`).

### Migration
Apply `supabase/migrations/0003_material_catalogue.sql` in the Supabase SQL Editor.
- Enforces the 4-level hierarchy: `Stage` → `Item` (`catalogue_items`) → `Material` (`catalogue_materials`) → `Variant` (`catalogue_variants`).
- Views:
  - `variant_rates`: Calculates 90-day (or 365-day stale fallback) percentile ranges, 10th/90th percentile with 5+ observations or min/max with fewer, and installed rates with wastage percentage.
  - `materials`: Replaces the placeholder table with a shared view matching `id`, `name`, `category`, `unit`, `rate_low_pkr`, `rate_high_pkr`, `updated_on` so Architect option sheets and Contractor quotes continue working seamlessly.
  - `package_rates`: Pre-seeded with all 9 per sq ft rates for `isb-rwp` (grey structure, finishing, services across basic, standard, premium).
- Roles: `accounts` table stores user role (`admin` or `collector`). RLS policies restrict adding observations to authenticated `admin` and `collector` members.

### Routes
- `/catalogue`: Dashboard with variant counts, coverage health, package rates table, and in-browser CSV import.
- `/prices/new`: Phone-friendly rapid price entry with variant search, material/labour rates, shop area, and "Save and next" workflow.
- `/coverage`: Checklist of variants needing prices (<3 observations or >30 days without prices), sorted oldest first with direct "Add price" shortcuts.
- `/variants`: Full directory of all active variants with search, filters, installed price ranges, percentile breakdowns, and observation statistics.

### CSV Import
A 30-variant starter spreadsheet is provided in `catalogue-starter-30.csv` and `public/catalogue-starter-30.csv`.
Run via CLI:
```bash
npm run import-catalogue
# or
node scripts/import-catalogue.mjs catalogue-starter-30.csv
```
Or import directly through the browser UI on `/catalogue`.
