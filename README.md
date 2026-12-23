# PlotandPopcorn admin

The private back office for PlotandPopcorn, built from the admin PRD (v1.1).
Next.js 16 (App Router, Cache Components) + TypeScript + Supabase (Postgres, Auth) + Sanity (image files only) + Tailwind CSS.

**Status: Phase 0 (foundation).** Login, password reset, invite flow, the admin layout and navigation, the Users screen, the database foundation (profiles, settings, categories, platforms, media, sources, audit log) with RLS on every table, and the Sanity clients. Everything else in the sidebar shows "Coming in Phase N".

## One-time setup

### 1. Supabase

1. Create a Supabase project.
2. Apply the migrations in `supabase/migrations/` in order: either `npx supabase link --project-ref <ref>` then `npx supabase db push`, or paste each file into the SQL editor.
3. **Authentication > Sign In / Providers:** turn **off** "Allow new users to sign up". Keep email + password on.
4. **Authentication > URL Configuration:** set the Site URL to the admin's URL (for example `http://localhost:3000` locally, the Vercel URL in production) and add `<site-url>/admin/auth/confirm` to the redirect URLs.
5. **Email (custom SMTP, then templates):** on the free plan, Supabase's built-in email sender only delivers to members of your Supabase organisation, is heavily rate-limited, and doesn't allow template changes. Password reset for your own account works with it (the reset link comes back as `?code=` to `/admin/auth/confirm`), but **inviting anyone else needs custom SMTP**. Set it up under **Authentication > Emails > SMTP settings** (for example Resend or Brevo), then uncomment the `template` block in `supabase/config.jsonc` and run `npx supabase config push`. The templates in `supabase/templates/` send the link to `/admin/auth/confirm`, which verifies it on the server.
6. **Authentication > Policies (password):** minimum length 12.
7. Create the first admin: follow the steps at the top of `scripts/bootstrap-admin.sql`.
8. Check RLS: run `tests/sql/rls_enabled.sql` in the SQL editor; it must return zero rows.

### 2. Sanity (image storage only)

1. Create a Sanity project and a dataset (for example `production`). No Studio or schemas are needed.
2. **API > Tokens:** create a token with **Editor** permission. It goes in `SANITY_API_WRITE_TOKEN` (server only).
3. **API > CORS origins:** add only the site's own domains; don't allow credentials for other origins.

### 3. Environment

Copy `.env.example` to `.env.local` and fill it in. On Vercel, add the same variables in the project settings.

## Running

```bash
npm install
npm run dev            # http://localhost:3000/admin
```

## Checks

| Command | What it checks |
|---------|----------------|
| `npm run typecheck` | TypeScript |
| `npm run lint` | ESLint |
| `npm run check:no-dialogs` | No `window.confirm` / `alert` / `prompt` in app code (PRD rule A10) |
| `npm run check:sanity` | A server-side upload reaches Sanity and is served from `cdn.sanity.io`; the test image is deleted afterwards |
| `npm run build && npm run check:bundle` | Server secrets (Sanity token, service role key, ...) are not in the browser bundle |
| `tests/sql/rls_enabled.sql` | Every table in `public` has RLS enabled |

## Phase 0 acceptance criteria (PRD 15)

- [ ] `/admin/login` shows Email and Password and a **Sign in** button on one page; wrong credentials show inline text; no CAPTCHA, no remember-me box.
- [ ] Signed-out requests to any `/admin/*` page redirect to login; deactivated users are signed out.
- [ ] Public sign-up is disabled in Supabase Auth settings (setup step 1.3).
- [ ] An admin can invite an editor; the editor can sign in and sees no Settings section.
- [ ] RLS is enabled on every table (`tests/sql/rls_enabled.sql` returns zero rows).
- [ ] The sidebar shows all sections in the order of PRD section 7.
- [ ] `npm run check:sanity` passes, and `npm run check:bundle` finds no secrets.

## Where things are

```
proxy.ts                         session refresh + redirect to login (Next 16's name for middleware)
app/admin/login, forgot-password, set-password, auth/confirm
app/admin/(panel)/layout.tsx     sidebar + header (search box, account, Sign out)
app/admin/(panel)/settings/users Users screen
app/admin/(panel)/[...section]   "Coming in Phase N" for unbuilt sections
lib/auth.ts                      getStaff / requireStaff / requireAdminPage
lib/nav.ts                       sidebar order and phases
lib/supabase/                    server (user session) and service (service role) clients
lib/sanity/                      write client (server only) and image URL helpers
components/admin/                Field, StatusBanner, SubmitButton, ...
supabase/migrations/             schema, RLS, triggers, reference data
```

## Notes

- Every admin write uses the signed-in user's Supabase session, so RLS applies and the audit log records who did it. The service role is used only to send invites, to log failed sign-ins (there is no session yet) and, later, for cron and preview lookups.
- A user needs a row in `profiles` to get in. There is no automatic profile for new auth users, so even an accidentally created account has no access.
- Staff can read every profile (display names are needed for the audit log); the PRD's draft policy allowed only your own row or admins.
