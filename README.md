# Boafo – home services marketplace for Ghana (v1)

Boafo ("helper" in Twi) connects households with **verified** artisans. A customer requests a service and
gets matched with nearby verified providers. The provider inspects the job and sends a quote in the app. The customer
accepts the quote before any work starts, and the job ends with a cash payment that the provider records in the app.

- **Front end:** React 18, TypeScript, Vite, Tailwind, shadcn/ui-style components, lucide-react, sonner toasts
- **Back end:** Supabase (Auth, Postgres + Row Level Security, Storage, Realtime, Edge Functions, pg_cron)
- **Locale:** GH₵, Africa/Accra, British English. Mobile-first (360–430 px); the admin console is designed for desktop.

All business rules run in Postgres as `SECURITY DEFINER` functions. Row Level Security is enabled on every table, so
the rules still hold if someone calls the API without the UI (see "Security checks" below).

---

## 1. Project layout

```
supabase/
  migrations/
    …0001_schema.sql               tables, constraints, indexes, RLS enabled on every table
    …0002_security.sql             helpers, triggers (sign-up, audit trail, ratings, commission), grants, RLS policies
    …0003_business_logic.sql       matching (rank_providers), all RPCs for customers, providers, admins, scheduled jobs
    …0004_storage_realtime_cron.sql private buckets + policies, realtime publication, pg_cron schedule
    …0005_categories_and_nudge.sql launch categories and prices, nudge_request
  seed.sql                         DEMO DATA (clearly marked) – 1 admin, 2 customers, 8 providers
  delete_demo_data.sql             removes all demo data
  functions/verification-email/    Edge Function: "approved / rejected" email to providers
  tests/                           SQL end-to-end tests (run against any scratch Postgres)
  config.toml                      Supabase CLI settings for local dev
src/
  lib/        supabase client, types, formatting (GH₵, dates, phone), image compression/upload, geolocation
  hooks/      auth, notifications (realtime + toasts), realtime subscriptions, countdown
  components/ UI primitives (components/ui), layouts and route guards, timeline, chat, provider card…
  pages/      auth/, customer/, provider/, admin/, shared/
```

## 2. Environment variables

Copy `.env.example` to `.env`:

| Variable | Where to find it |
|---|---|
| `VITE_SUPABASE_URL` | Supabase dashboard → Project Settings → API → Project URL |
| `VITE_SUPABASE_ANON_KEY` | Same page → `anon` `public` key |

Edge Function secrets (optional, only for the provider approval/rejection emails):

| Secret | Purpose |
|---|---|
| `RESEND_API_KEY` | API key from resend.com. If it isn't set, the function logs the email and skips sending |
| `EMAIL_FROM` | e.g. `Boafo <no-reply@yourdomain.com>` (the domain must be verified in Resend) |
| `APP_URL` | Public URL of the app, e.g. `https://boafo.app` |

`SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are provided to Edge Functions automatically.
**Never** put the service role key in the front-end `.env`.

## 3. Setup with a hosted Supabase project

1. **Create a project** at supabase.com. Choose a region close to Ghana (e.g. eu-west / Frankfurt).
2. **Enable pg_cron**: Dashboard → Database → Extensions → enable `pg_cron`.
3. **Run the migrations** in order, either:
   - with the CLI: `npx supabase link --project-ref <ref>` then `npx supabase db push`, or
   - by pasting each file from `supabase/migrations/` into the SQL editor, in filename order.
4. **Auth settings** (Dashboard → Authentication):
   - *Sign In / Providers → Email*: enabled, **Confirm email ON** (users must verify before logging in).
   - *Password*: minimum length **8**.
   - *URL Configuration*: Site URL = your app URL (e.g. `https://boafo.app`); add `https://boafo.app/**` and
     `http://localhost:8080/**` to Redirect URLs (needed for verification and password-reset links).
   - *Emails*: Supabase sends verification and password-reset emails. For production, set up custom SMTP
     (Authentication → Emails → SMTP) so emails aren't rate-limited.
5. **Deploy the Edge Function** (optional):
   ```bash
   npx supabase functions deploy verification-email
   npx supabase secrets set RESEND_API_KEY=… EMAIL_FROM="Boafo <no-reply@yourdomain.com>" APP_URL=https://boafo.app
   ```
6. **Run the front end**:
   ```bash
   npm install
   cp .env.example .env   # fill in the two values
   npm run dev            # http://localhost:8080
   npm run build          # production build in dist/
   ```

Storage buckets (`verification-docs`, `request-photos`), their policies, the realtime publication and the
every-minute scheduled job are all created by the migrations, so there is nothing to click for those.

### Local development with the Supabase CLI

```bash
npx supabase start        # applies migrations and seed.sql (see supabase/config.toml)
npx supabase status       # shows the local API URL and anon key for .env
npm run dev
```
Local emails (verification, reset) are caught by Inbucket at http://localhost:54324.

## 4. Seed (demo) data

`supabase/seed.sql` is **demo data only**. Every demo account has an `@demo.boafo.app` email, and all of them use the
password **`BoafoDemo2026!`**.

| Role | Email | Notes |
|---|---|---|
| Admin | admin@demo.boafo.app | |
| Customer | ama@demo.boafo.app | Tema Community 5 |
| Customer | kwame@demo.boafo.app | East Legon |
| Provider | kofi@ · yaw@ · akosua@ · kwabena@ · efua@ · kojo@ · abena@ · nana@demo.boafo.app | Approved, online, spread around Accra/Tema, covering all 8 categories |

Run it:
- **CLI (local):** it runs automatically on `supabase start` / `supabase db reset`.
- **Hosted:** paste `supabase/seed.sql` into the SQL editor and run it once.

The seed creates the verification records but **not** the image files, so in the admin console the demo providers'
documents show "Not available". To test the full verification flow, sign up as a new provider.

**Remove all demo data** by running `supabase/delete_demo_data.sql` in the SQL editor. The categories stay.

## 5. Make a user an admin

Admins cannot sign up through the app. Create a normal account first (sign up and verify the email), then run this in
the SQL editor:

```sql
-- Promote an existing account to admin
update public.profiles set role = 'admin' where id = (select id from auth.users where email = 'you@example.com');
-- Remove the role-specific profile created at sign-up
delete from public.customer_profiles where user_id = (select id from auth.users where email = 'you@example.com');
delete from public.provider_profiles  where user_id = (select id from auth.users where email = 'you@example.com')
  and not exists (select 1 from public.bookings b where b.provider_id = provider_profiles.user_id);
```
Log out and in again; you'll land on `/admin`.

## 6. How it works

### Roles and routing
Sign-up asks "I need a service" (customer) or "I offer a service" (provider). The sign-up trigger
(`handle_new_user`) creates the profile from the sign-up metadata. If that metadata asks for `admin`, the account is
created as a customer. Phone numbers are normalised to `+233XXXXXXXXX` and are unique across all users. After login,
customers go to `/app` and admins to `/admin`. Providers go to `/pro`, or to `/pro/onboarding` until they are approved.
Every route is guarded by role, and the database enforces the same rules.

### Request → match → booking
1. `create_request` takes a snapshot of the category's call-out fee and estimate, then builds a ranked shortlist with
   `rank_providers(request_id)`.
2. The customer picks a provider (or a favourite under "Book again"). `choose_provider` sends **one** offer at a time,
   and each offer lasts 5 minutes.
3. If the provider declines, or the offer times out (pg_cron runs every minute, and the waiting screen also calls
   `nudge_request` the moment the timer hits 0), the offer goes automatically to the next provider in rank order.
4. Once all 5 have been tried, the radius widens by 5 km and the list is rebuilt, for up to 3 rounds. After that the
   request expires and the customer can "Try again later" (a fresh cycle) or cancel.
5. `accept_offer` creates the booking, marks the request booked and withdraws any other pending offer.

**Ranking** (`rank_providers`). A provider is eligible when they are approved, active and online, have an approved
skill in the category, are within `service_radius_km` (+ widening), and haven't already been offered this request in
the current cycle. Score = 30% distance + 25% rating (new providers count as 4.0) + 15% reliability (accepted ÷
answered offers over the last 60 days; new providers count as 0.8) + 15% experience (completed jobs in the category,
capped at 100, plus years in the skill) + 15% badge and standing (certified 1.0, standard 0.7, minus 0.2 per strike in
the last 90 days).

### Booking lifecycle
`booked → en_route → inspecting → quote_submitted → quote_accepted → in_progress → completed → confirmed → paid → closed`

- The quote total is labour + materials + the call-out fee (a generated column). If the total is more than 1.5× the
  category's maximum estimate, the customer sees an amber warning.
- Work can't start until a quote is accepted. "Job is bigger than expected" creates a new quote version, marks the old
  one superseded and returns the booking to `quote_submitted`.
- If the customer declines the quote, only the call-out fee is due. The provider records it and the booking closes.
- If the customer cancels before `en_route`, it's free. From `en_route` onwards, the call-out fee is due and the
  provider can record it.
- If the provider cancels after accepting, they get a strike, and the request goes back to matching and is sent to the
  next provider automatically.
- Jobs left in `completed` confirm themselves after 24 hours. If a booking is still `booked` 30 minutes after the
  preferred time, both sides get a warning.
- Every payment adds 10% commission to `provider_profiles.commission_owed`.
- Every status change writes a row to `booking_status_history`. Changes made by the system have `changed_by = null`.

### Privacy
- Customers never get direct read access to `provider_profiles`. Public provider info (name, badge, rating, jobs,
  experience, distance) comes from `provider_public` / `get_shortlist`, and neither returns a phone number or email.
- Before accepting, a provider sees an offer through `get_my_offers`. It shows the area and distance but **not** the
  address or coordinates. They can only select the `service_requests` row once they have a live booking.
- The `verification-docs` and `request-photos` buckets are private. Files are read through 5-minute signed URLs, and
  storage policies limit who can sign them (the owner and admins for documents; the customer, admins and the
  offered or booked provider for job photos).
- Images must be JPG or PNG. They are compressed on the phone (max 1600 px, under 5 MB) before upload.

## 7. Tests

### Database tests (business rules + RLS)
`supabase/tests/10_end_to_end.sql` acts as real users (role `authenticated` with a JWT `sub`). It covers matching,
timeouts, radius widening, the full happy path with a revised quote, the decline and cancellation fees, provider
cancellation and rematch, strikes, private messaging, suspension, storage policies, the sign-up trigger, onboarding,
admin review and the scheduled jobs.

Run it against any scratch Postgres 15+ (it installs small stand-ins for Supabase's `auth`, `storage` and `cron`
schemas):
```bash
PSQL="psql -h localhost -p 5432 -U postgres" npm run db:test   # → ALL TESTS PASSED
```

### Security checks against the live API (quality checklist item 7)
Log in as a customer in the browser, then copy the access token from DevTools (Application → Local Storage →
`sb-…-auth-token` → `access_token`):

```bash
URL=https://<ref>.supabase.co; KEY=<anon key>; TOKEN=<customer access token>
H=(-H "apikey: $KEY" -H "Authorization: Bearer $TOKEN")

curl "$URL/rest/v1/profiles?select=id,phone" "${H[@]}"            # only your own row
curl "$URL/rest/v1/provider_profiles?select=*" "${H[@]}"           # []  (no provider contact details)
curl "$URL/rest/v1/bookings?select=*" "${H[@]}"                    # only your own bookings
curl -X PATCH "$URL/rest/v1/profiles?id=eq.<your id>" "${H[@]}" -H "Content-Type: application/json" \
     -d '{"role":"admin"}'                                          # 401/403 permission denied
curl -X POST "$URL/rest/v1/rpc/admin_overview" "${H[@]}"           # "Admins only"
```
As a provider with a pending offer:
```bash
curl -X POST "$URL/rest/v1/rpc/get_my_offers" "${H[@]}"            # area + distance, no address/coordinates
curl "$URL/rest/v1/service_requests?select=address" "${H[@]}"      # [] until you accept
```
Storage: `curl "$URL/storage/v1/object/public/verification-docs/<path>"` fails (bucket is private).

## 8. Quality checklist – where each item lives

| # | Item | Where |
|---|---|---|
| 1 | Sign-up, email verification, role-based landing | `pages/auth/*`, `handle_new_user`, `RequireRole` / `homeFor` |
| 2 | Onboarding → admin queue → approve → go online | `pages/provider/Onboarding.tsx`, `submit_verification`, `pages/admin/Verification*.tsx`, `admin_review_verification` |
| 3 | Ranked providers within range only | `rank_providers`, `get_shortlist`, `pages/customer/RequestDetail.tsx` |
| 4 | Realtime offer; moves on after 5 min | `get_my_offers` + realtime on `job_offers`, `expire_offers` (pg_cron) + `nudge_request` |
| 5 | Full flow across two browsers, timestamped | `provider_advance_booking`, `submit_quote`, `respond_quote`, `confirm_booking`, `record_payment`, `submit_review`, `booking_status_history` |
| 6 | Decline/cancel fees | `respond_quote(false)`, `customer_cancel_booking`, `record_payment` |
| 7 | No contact leaks, address hidden before accept | RLS policies + RPCs; see "Security checks" |
| 8 | Private documents via signed URLs only | migration 0004 storage policies, `lib/image.ts` |
| 9 | 360 px Android | mobile-first layouts, 44 px tap targets, native selects, lazy-loaded routes, compressed images |

## 9. Not built yet (shown as "Coming soon" in the app)
AI troubleshooting assistant and AI search, Mobile Money/card payments (cash only for now), full dispute workflow
(only "Report a problem" for now), warranty claims, urgent requests, SMS notifications, native apps.

## 10. Decisions and notes
- **Call-out fee snapshot:** fees are copied onto the request when it is created, and the booking copies them from
  the request. Admin price changes therefore only affect new requests.
- **Declining a revised quote** follows the spec rule that a declined quote means only the call-out fee is due. If
  work had already started on the original quote, settle the difference through "Report a problem" until the
  dispute workflow exists.
- **Regulated skills added after approval** (electrical, plumbing, appliance repair) need a trade certificate. They
  wait in the admin "Skill reviews" list and are not used for matching until approved. Other skills are active
  straight away.
- **Duplicate phone check:** phone numbers are unique by database constraint. The admin duplicate check also flags
  the same 9-digit number written in a different format, and the same Ghana Card number on another account.
- **Admin actions** (verification decisions, skill reviews, suspensions, report resolutions, category edits) are
  logged in `admin_actions`.
- **Timezone:** Africa/Accra is UTC+0 all year. Dates are displayed with `timeZone: "Africa/Accra"`.
=======
# boafo_works
>>>>>>> origin/main
