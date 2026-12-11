-- =====================================================================
-- Boafo – schema
-- All tables live in "public" and have Row Level Security enabled.
-- Multi-step business actions are SECURITY DEFINER functions (see 0003).
-- =====================================================================

create extension if not exists pgcrypto;

set timezone to 'Africa/Accra';

-- ---------------------------------------------------------------------
-- Profiles
-- ---------------------------------------------------------------------
create table public.profiles (
  id              uuid primary key references auth.users(id) on delete cascade,
  role            text not null check (role in ('customer','provider','admin')),
  full_name       text not null check (char_length(full_name) between 2 and 120),
  phone           text not null unique check (phone ~ '^\+233[0-9]{9}$'),
  account_status  text not null default 'active' check (account_status in ('active','suspended','deactivated')),
  status_reason   text,
  created_at      timestamptz not null default now()
);

create table public.customer_profiles (
  user_id       uuid primary key references public.profiles(id) on delete cascade,
  home_address  text,
  community     text,
  latitude      double precision check (latitude between -90 and 90),
  longitude     double precision check (longitude between -180 and 180),
  rating_avg    numeric(3,2),
  rating_count  int not null default 0
);

create table public.provider_profiles (
  user_id             uuid primary key references public.profiles(id) on delete cascade,
  business_name       text,
  bio                 text,
  years_experience    int check (years_experience between 0 and 60),
  base_address        text,
  community           text,
  latitude            double precision check (latitude between -90 and 90),
  longitude           double precision check (longitude between -180 and 180),
  service_radius_km   int not null default 10 check (service_radius_km between 1 and 50),
  verification_status text not null default 'not_submitted'
                      check (verification_status in ('not_submitted','pending','approved','rejected')),
  trust_badge         text not null default 'none' check (trust_badge in ('none','standard','certified')),
  is_online           boolean not null default false,
  rating_avg          numeric(3,2),
  rating_count        int not null default 0,
  completed_jobs      int not null default 0,
  strike_count        int not null default 0,
  commission_owed     numeric(12,2) not null default 0
);

-- ---------------------------------------------------------------------
-- Catalogue
-- ---------------------------------------------------------------------
create table public.service_categories (
  id                     uuid primary key default gen_random_uuid(),
  slug                   text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name                   text not null,
  description            text,
  icon                   text not null default 'wrench',
  callout_fee            numeric(10,2) not null check (callout_fee >= 0),
  estimate_min           numeric(10,2) not null check (estimate_min >= 0),
  estimate_max           numeric(10,2) not null,
  requires_certificate   boolean not null default false,  -- electrical, plumbing, appliance repair
  is_active              boolean not null default true,
  sort_order             int not null default 100,
  check (estimate_max >= estimate_min)
);

create table public.provider_skills (
  provider_id       uuid not null references public.provider_profiles(user_id) on delete cascade,
  category_id       uuid not null references public.service_categories(id),
  years_in_skill    int not null default 0 check (years_in_skill between 0 and 60),
  -- false while a regulated skill added after approval waits for admin review
  approved          boolean not null default true,
  certificate_path  text,
  created_at        timestamptz not null default now(),
  primary key (provider_id, category_id)
);

create table public.availability_slots (
  id           uuid primary key default gen_random_uuid(),
  provider_id  uuid not null references public.provider_profiles(user_id) on delete cascade,
  day_of_week  int not null check (day_of_week between 0 and 6),
  start_time   time not null,
  end_time     time not null,
  check (end_time > start_time)
);

create table public.verifications (
  id                      uuid primary key default gen_random_uuid(),
  provider_id             uuid not null references public.provider_profiles(user_id) on delete cascade,
  ghana_card_number       text not null check (ghana_card_number ~ '^GHA-[0-9]{9}-[0-9]$'),
  ghana_card_image_path   text not null,
  selfie_image_path       text not null,
  selfie_consent_at       timestamptz not null,
  proof_of_address_path   text not null,
  trade_certificate_path  text,
  reference_letter_path   text,
  status                  text not null default 'pending' check (status in ('pending','approved','rejected')),
  rejection_reason        text,
  reviewed_by             uuid references public.profiles(id),
  reviewed_at             timestamptz,
  created_at              timestamptz not null default now(),
  check (trade_certificate_path is not null or reference_letter_path is not null)
);
create index on public.verifications (ghana_card_number);
create index on public.verifications (provider_id, created_at desc);

-- ---------------------------------------------------------------------
-- Requests and matching
-- ---------------------------------------------------------------------
create table public.service_requests (
  id                   uuid primary key default gen_random_uuid(),
  customer_id          uuid not null references public.profiles(id),
  category_id          uuid not null references public.service_categories(id),
  description          text not null check (char_length(description) >= 15),
  steps_already_tried  text,
  address              text not null,
  area                 text,          -- community / neighbourhood: shown to providers before they accept
  latitude             double precision not null,
  longitude            double precision not null,
  preferred_time       text not null,  -- 'As soon as possible' | 'Today' | ISO datetime
  preferred_at         timestamptz,    -- machine-readable version used for late warnings
  callout_fee          numeric(10,2) not null,  -- snapshot of category at request time
  estimate_min         numeric(10,2) not null,
  estimate_max         numeric(10,2) not null,
  match_round          int not null default 1 check (match_round between 1 and 3),
  status               text not null default 'open' check (status in ('open','matching','booked','expired','cancelled')),
  created_at           timestamptz not null default now()
);
create index on public.service_requests (customer_id, created_at desc);

create table public.request_photos (
  id          uuid primary key default gen_random_uuid(),
  request_id  uuid not null references public.service_requests(id) on delete cascade,
  path        text not null,
  created_at  timestamptz not null default now()
);

-- Ranked shortlist for each matching round (output of rank_providers)
create table public.request_candidates (
  request_id   uuid not null references public.service_requests(id) on delete cascade,
  provider_id  uuid not null references public.provider_profiles(user_id),
  round        int not null,
  rank         int not null check (rank between 0 and 5),  -- 0 = favourite chosen via "Book again"
  score        numeric(6,4) not null,
  distance_km  numeric(6,2) not null,
  created_at   timestamptz not null default now(),
  primary key (request_id, provider_id)
);

create table public.job_offers (
  id            uuid primary key default gen_random_uuid(),
  request_id    uuid not null references public.service_requests(id) on delete cascade,
  provider_id   uuid not null references public.provider_profiles(user_id),
  rank          int not null check (rank between 0 and 5),
  round         int not null default 1,
  distance_km   numeric(6,2),
  sent_at       timestamptz not null default now(),
  expires_at    timestamptz not null default now() + interval '5 minutes',
  response      text not null default 'pending' check (response in ('pending','accepted','declined','timed_out','withdrawn')),
  responded_at  timestamptz,
  unique (request_id, provider_id)
);
-- Only ONE live offer per request at a time
create unique index job_offers_one_pending on public.job_offers (request_id) where response = 'pending';
create index on public.job_offers (provider_id, sent_at desc);

-- ---------------------------------------------------------------------
-- Bookings
-- ---------------------------------------------------------------------
create table public.bookings (
  id             uuid primary key default gen_random_uuid(),
  request_id     uuid not null references public.service_requests(id),
  customer_id    uuid not null references public.profiles(id),
  provider_id    uuid not null references public.provider_profiles(user_id),
  callout_fee    numeric(10,2) not null,
  status         text not null default 'booked' check (status in (
                   'booked','en_route','inspecting','quote_submitted','quote_accepted','quote_declined',
                   'in_progress','completed','confirmed','paid','closed','cancelled')),
  cancelled_by   text check (cancelled_by in ('customer','provider')),
  cancel_reason  text,
  callout_due    boolean not null default false,   -- customer cancelled after provider set off
  completed_at   timestamptz,
  confirmed_at   timestamptz,
  late_warned_at timestamptz,
  created_at     timestamptz not null default now()
);
-- A request can only have one live booking at a time
create unique index bookings_one_live on public.bookings (request_id) where status <> 'cancelled';
create index on public.bookings (customer_id, created_at desc);
create index on public.bookings (provider_id, created_at desc);

create table public.booking_status_history (
  id          bigint generated always as identity primary key,
  booking_id  uuid not null references public.bookings(id) on delete cascade,
  status      text not null,
  changed_by  uuid references public.profiles(id),   -- null = system (scheduled job)
  changed_at  timestamptz not null default clock_timestamp()
);
create index on public.booking_status_history (booking_id, changed_at);

create table public.quotes (
  id              uuid primary key default gen_random_uuid(),
  booking_id      uuid not null references public.bookings(id) on delete cascade,
  version         int not null,
  findings        text not null,
  labour_cost     numeric(10,2) not null check (labour_cost >= 0),
  materials_cost  numeric(10,2) not null check (materials_cost >= 0),
  callout_fee     numeric(10,2) not null,
  total           numeric(10,2) generated always as (labour_cost + materials_cost + callout_fee) stored,
  status          text not null default 'submitted' check (status in ('submitted','accepted','declined','superseded')),
  submitted_at    timestamptz not null default now(),
  responded_at    timestamptz,
  unique (booking_id, version)
);

create table public.payments (
  id            uuid primary key default gen_random_uuid(),
  booking_id    uuid not null references public.bookings(id),
  payment_type  text not null check (payment_type in ('callout_fee','final_payment')),
  amount        numeric(10,2) not null check (amount >= 0),
  method        text not null default 'cash' check (method in ('cash')),
  commission    numeric(10,2) generated always as (round(amount * 0.10, 2)) stored,
  recorded_by   uuid not null references public.profiles(id),
  recorded_at   timestamptz not null default now(),
  unique (booking_id, payment_type)
);

create table public.messages (
  id          uuid primary key default gen_random_uuid(),
  booking_id  uuid not null references public.bookings(id) on delete cascade,
  sender_id   uuid not null references public.profiles(id),
  content     text not null check (char_length(content) between 1 and 2000),
  created_at  timestamptz not null default now()
);
create index on public.messages (booking_id, created_at);

create table public.reviews (
  id           uuid primary key default gen_random_uuid(),
  booking_id   uuid not null references public.bookings(id),
  reviewer_id  uuid not null references public.profiles(id),
  reviewee_id  uuid not null references public.profiles(id),
  rating       int not null check (rating between 1 and 5),
  comment      text check (char_length(comment) <= 1000),
  created_at   timestamptz not null default now(),
  unique (booking_id, reviewer_id)
);

create table public.favourite_providers (
  customer_id  uuid not null references public.profiles(id) on delete cascade,
  provider_id  uuid not null references public.provider_profiles(user_id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (customer_id, provider_id)
);

create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  type        text not null,
  title       text not null,
  body        text,
  link        text,
  is_read     boolean not null default false,
  created_at  timestamptz not null default now()
);
create index on public.notifications (user_id, created_at desc);

-- ---------------------------------------------------------------------
-- Supporting tables
-- ---------------------------------------------------------------------
create table public.provider_strikes (
  id           uuid primary key default gen_random_uuid(),
  provider_id  uuid not null references public.provider_profiles(user_id) on delete cascade,
  booking_id   uuid references public.bookings(id),
  reason       text,
  created_at   timestamptz not null default now()
);

create table public.problem_reports (
  id               uuid primary key default gen_random_uuid(),
  booking_id       uuid not null references public.bookings(id),
  reporter_id      uuid not null references public.profiles(id),
  description      text not null check (char_length(description) >= 5),
  status           text not null default 'open' check (status in ('open','resolved')),
  resolution_note  text,
  resolved_by      uuid references public.profiles(id),
  resolved_at      timestamptz,
  created_at       timestamptz not null default now()
);

create table public.admin_actions (
  id           bigint generated always as identity primary key,
  admin_id     uuid references public.profiles(id),
  action       text not null,
  target_type  text not null,
  target_id    text,
  details      jsonb,
  created_at   timestamptz not null default now()
);

-- Enable RLS everywhere
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;
