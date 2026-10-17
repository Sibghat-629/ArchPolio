# Archfolio — Complete Project Guide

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
| Framework | **Next.js** (App Router) | `16.4.0` |
| UI library | **React** / React DOM | `19.3.0` |
| Language | **TypeScript** | `^5` |
| Styling | **Tailwind CSS** + custom CSS | `^4` (via `@tailwindcss/turbopack`) |
| Auth / DB / Storage | **Supabase** (`@supabase/supabase-js`, `@supabase/ssr`) | `^2.117.3`, `^0.12.7` |
| Lint | **ESLint** + `eslint-config-next` | `^9` / `16.4.0` |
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
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
```
Both are `NEXT_PUBLIC_` so they are available in the browser. Only the **anon public key** is used — never the service-role key.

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
Inserts **25 sample materials** across 5 categories (Flooring, Walls, Ceilings, Kitchen, Bathroom) with indicative PKR rate ranges and units (`sq ft`, `running ft`, `each`, `set`). Uses `on conflict (name, category) do update` so it is idempotent. These are **test values, not real quotations**.

### `src/lib/database.types.ts`
Hand-written TypeScript mirror of the SQL schema. Defines row types (`Architect`, `Project`, `ProjectPhoto`, `Material`, `OptionSheet`, `SheetRoom`, `SheetItem`, `SheetOption`) and a `Database` type mapping each table to a generic `Table<Row>` (`Row`, `Insert`, `Update`, `Relationships`). This `Database` type is passed as the generic parameter to every Supabase client, giving **type-safe queries** throughout the app (e.g. `supabase.from("projects").select("*")` returns typed rows). If you change the DB schema, you update this file too.

---

## 7. Supabase client helpers (`src/lib/supabase/`)

### `client.ts` — browser client
- Marked `"use client"`.
- `createClient()` reads `NEXT_PUBLIC_SUPABASE_URL`/`_ANON_KEY`, throws a clear error if missing, and returns a **memoized singleton** `createBrowserClient<Database>(...)`.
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

1. Create a Supabase project. In the SQL Editor run `supabase/migrations/0001_initial_schema.sql`, then `supabase/seed.sql`.
2. In Supabase **Authentication → URL Configuration**, set Site URL `http://localhost:3000` and add `http://localhost:3000/auth/callback`. Enable email confirmation.
3. Copy `.env.example` → `.env.local` and paste your Project URL + anon key (**never** the service-role key).
4. `npm install` then `npm run dev` → http://localhost:3000. Without env vars, the landing page works and workspace pages show the setup notice.

### Development checks
```bash
npm run lint
npx tsc --noEmit
npm run build
```

---

## 15. One-paragraph summary

Archfolio is a Next.js 16 (App Router, React 19, Tailwind v4) TypeScript app that talks **directly** to Supabase for auth, Postgres, and file storage, with all authorization enforced by **Row Level Security** in `supabase/migrations/0001_initial_schema.sql`. A request-level `src/proxy.ts` (Next 16's renamed middleware) refreshes the session and enforces redirects. Public portfolio pages are **Server Components**; the authenticated workspace (dashboard, projects, profile, option sheets) is built from **Client Components** sharing a `DashboardShell`, typed by `src/lib/database.types.ts`, and using helpers and constants from `src/lib/utils.ts`. The two signature features are the **project portfolio** (`project-form.tsx` + storage uploads) and the **material option sheets** (`option-sheet-form.tsx` + `getMaterialRange` + print-to-PDF), backed by a seeded `materials` catalog and a strictly owner-scoped database design.
