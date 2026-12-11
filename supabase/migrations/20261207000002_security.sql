-- =====================================================================
-- Boafo – helpers, triggers, privileges and Row Level Security
-- =====================================================================

-- ---------------------------------------------------------------------
-- Helper functions
-- ---------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.my_role()
returns text language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid();
$$;

-- Accepts 0XXXXXXXXX, 233XXXXXXXXX or +233XXXXXXXXX (spaces/dashes ignored). Returns +233XXXXXXXXX or null.
create or replace function public.normalize_phone(p text)
returns text language plpgsql immutable as $$
declare d text := regexp_replace(coalesce(p,''), '[\s\-()]', '', 'g');
begin
  if d ~ '^0[0-9]{9}$' then return '+233' || substring(d from 2); end if;
  if d ~ '^\+233[0-9]{9}$' then return d; end if;
  if d ~ '^233[0-9]{9}$' then return '+' || d; end if;
  return null;
end $$;

create or replace function public.haversine_km(lat1 double precision, lng1 double precision,
                                               lat2 double precision, lng2 double precision)
returns double precision language sql immutable as $$
  select 2 * 6371 * asin(sqrt(
           power(sin(radians(lat2 - lat1) / 2), 2) +
           cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)));
$$;

create or replace function public.is_booking_party(p_booking uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from bookings b
                 where b.id = p_booking and (b.customer_id = auth.uid() or b.provider_id = auth.uid()));
$$;

-- Can the current user see this request's photos / summary?
create or replace function public.can_view_request(p_request uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select is_admin()
      or exists (select 1 from service_requests r where r.id = p_request and r.customer_id = auth.uid())
      or exists (select 1 from job_offers o where o.request_id = p_request and o.provider_id = auth.uid() and o.response = 'pending')
      or exists (select 1 from bookings b where b.request_id = p_request and b.provider_id = auth.uid() and b.status <> 'cancelled');
$$;

-- Insert an in-app notification (realtime pushes it to the user)
create or replace function public.notify(p_user uuid, p_type text, p_title text, p_body text default null, p_link text default null)
returns void language sql security definer set search_path = public as $$
  insert into notifications (user_id, type, title, body, link) values (p_user, p_type, p_title, p_body, p_link);
$$;

create or replace function public.notify_admins(p_type text, p_title text, p_body text default null, p_link text default null)
returns void language sql security definer set search_path = public as $$
  insert into notifications (user_id, type, title, body, link)
  select id, p_type, p_title, p_body, p_link from profiles where role = 'admin' and account_status = 'active';
$$;

create or replace function public.log_admin(p_action text, p_target_type text, p_target_id text, p_details jsonb default null)
returns void language sql security definer set search_path = public as $$
  insert into admin_actions (admin_id, action, target_type, target_id, details)
  values (auth.uid(), p_action, p_target_type, p_target_id, p_details);
$$;

create or replace function public.format_cedi(n numeric)
returns text language sql immutable as $$
  select 'GH₵' || case when n = trunc(n) then to_char(n, 'FM999,999,990') else to_char(n, 'FM999,999,990.00') end;
$$;

-- ---------------------------------------------------------------------
-- New user → profile (role comes from sign-up metadata, never 'admin')
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_role  text := coalesce(new.raw_user_meta_data->>'role', 'customer');
  v_phone text := normalize_phone(new.raw_user_meta_data->>'phone');
  v_name  text := trim(coalesce(new.raw_user_meta_data->>'full_name', ''));
begin
  if v_role not in ('customer','provider') then v_role := 'customer'; end if;
  if v_phone is null then raise exception 'Use a Ghana number like 024 123 4567' using errcode = '22023'; end if;
  if exists (select 1 from profiles where phone = v_phone) then
    raise exception 'This phone number is already registered' using errcode = '23505';
  end if;
  if char_length(v_name) < 2 then v_name := split_part(new.email, '@', 1); end if;

  insert into profiles (id, role, full_name, phone) values (new.id, v_role, v_name, v_phone);
  if v_role = 'customer' then
    insert into customer_profiles (user_id) values (new.id);
  else
    insert into provider_profiles (user_id) values (new.id);
  end if;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Phone availability check used by the sign-up form (returns only true/false)
create or replace function public.phone_available(p_phone text)
returns boolean language sql stable security definer set search_path = public as $$
  select normalize_phone(p_phone) is not null
     and not exists (select 1 from profiles where phone = normalize_phone(p_phone) and id is distinct from auth.uid());
$$;

-- ---------------------------------------------------------------------
-- Profile guards
-- ---------------------------------------------------------------------
create or replace function public.profiles_before_update()
returns trigger language plpgsql as $$
begin
  if new.phone is distinct from old.phone then
    new.phone := normalize_phone(new.phone);
    if new.phone is null then raise exception 'Use a Ghana number like 024 123 4567' using errcode = '22023'; end if;
  end if;
  return new;
end $$;
create trigger profiles_before_update before update on public.profiles
  for each row execute function public.profiles_before_update();

-- Suspended / deactivated providers are forced offline
create or replace function public.profiles_after_status()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.account_status <> 'active' then
    update provider_profiles set is_online = false where user_id = new.id and is_online;
  end if;
  return new;
end $$;
create trigger profiles_after_status after update of account_status on public.profiles
  for each row execute function public.profiles_after_status();

create or replace function public.provider_profiles_before_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.is_online and not old.is_online then
    if new.verification_status <> 'approved' then
      raise exception 'You can go online once your verification is approved' using errcode = '42501';
    end if;
    if (select account_status from profiles where id = new.user_id) <> 'active' then
      raise exception 'Your account is not active' using errcode = '42501';
    end if;
    if new.latitude is null or new.longitude is null then
      raise exception 'Set your base location before going online' using errcode = '22023';
    end if;
  end if;
  if new.verification_status <> 'approved' then new.is_online := false; end if;
  return new;
end $$;
create trigger provider_profiles_before_update before update on public.provider_profiles
  for each row execute function public.provider_profiles_before_update();

-- Regulated skills added AFTER approval need admin review (and a certificate)
create or replace function public.provider_skills_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_status text; v_regulated boolean;
begin
  select verification_status into v_status from provider_profiles where user_id = new.provider_id;
  select requires_certificate into v_regulated from service_categories where id = new.category_id;
  if v_status = 'approved' and v_regulated then
    new.approved := false;
    if new.certificate_path is null then
      raise exception 'Upload a trade certificate to add this skill' using errcode = '22023';
    end if;
    perform notify_admins('skill_review', 'Skill needs review',
      (select full_name from profiles where id = new.provider_id) || ' added '
        || (select name from service_categories where id = new.category_id), '/admin/verifications');
  else
    new.approved := true;
  end if;
  return new;
end $$;
create trigger provider_skills_before_insert before insert on public.provider_skills
  for each row execute function public.provider_skills_before_insert();

create or replace function public.request_photos_limit()
returns trigger language plpgsql as $$
begin
  if (select count(*) from request_photos where request_id = new.request_id) >= 3 then
    raise exception 'You can add up to 3 photos' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger request_photos_limit before insert on public.request_photos
  for each row execute function public.request_photos_limit();

-- ---------------------------------------------------------------------
-- Booking audit trail: every status change is written to history
-- ---------------------------------------------------------------------
create or replace function public.bookings_status_history()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into booking_status_history (booking_id, status, changed_by)
    values (new.id, new.status, auth.uid());
  end if;
  return new;
end $$;
create trigger bookings_status_history after insert or update of status on public.bookings
  for each row execute function public.bookings_status_history();

-- ---------------------------------------------------------------------
-- Payments → commission owed (10%)
-- ---------------------------------------------------------------------
create or replace function public.payments_after_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update provider_profiles p set commission_owed = commission_owed + new.commission
  from bookings b where b.id = new.booking_id and p.user_id = b.provider_id;
  return new;
end $$;
create trigger payments_after_insert after insert on public.payments
  for each row execute function public.payments_after_insert();

-- ---------------------------------------------------------------------
-- Reviews → rating_avg / rating_count
-- ---------------------------------------------------------------------
create or replace function public.reviews_recalc()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_avg numeric; v_cnt int;
begin
  select round(avg(rating)::numeric, 2), count(*) into v_avg, v_cnt from reviews where reviewee_id = new.reviewee_id;
  update provider_profiles set rating_avg = v_avg, rating_count = v_cnt where user_id = new.reviewee_id;
  update customer_profiles set rating_avg = v_avg, rating_count = v_cnt where user_id = new.reviewee_id;
  return new;
end $$;
create trigger reviews_recalc after insert or update on public.reviews
  for each row execute function public.reviews_recalc();

-- ---------------------------------------------------------------------
-- New message → notify the other party
-- ---------------------------------------------------------------------
create or replace function public.messages_after_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare b bookings; v_to uuid; v_link text;
begin
  select * into b from bookings where id = new.booking_id;
  if new.sender_id = b.customer_id then v_to := b.provider_id; v_link := '/pro/jobs/' || b.id || '?tab=messages';
  else v_to := b.customer_id; v_link := '/app/bookings/' || b.id || '?tab=messages'; end if;
  perform notify(v_to, 'new_message', 'New message from ' || (select full_name from profiles where id = new.sender_id),
                 left(new.content, 120), v_link);
  return new;
end $$;
create trigger messages_after_insert after insert on public.messages
  for each row execute function public.messages_after_insert();

-- ---------------------------------------------------------------------
-- Category edits are logged as admin actions
-- ---------------------------------------------------------------------
create or replace function public.categories_audit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    perform log_admin(lower(tg_op) || '_category', 'service_category', new.id::text,
                      jsonb_build_object('old', case when tg_op = 'UPDATE' then to_jsonb(old) end, 'new', to_jsonb(new)));
  end if;
  return new;
end $$;
create trigger categories_audit after insert or update on public.service_categories
  for each row execute function public.categories_audit();

-- =====================================================================
-- Privileges: start from nothing, grant only what the client needs.
-- Everything else goes through SECURITY DEFINER functions.
-- =====================================================================
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon;

grant usage on schema public to anon, authenticated;

grant select on public.service_categories to anon, authenticated;
grant insert, update on public.service_categories to authenticated;          -- RLS: admins only

grant select on public.profiles to authenticated;
grant update (full_name, phone) on public.profiles to authenticated;          -- role/status: never

grant select on public.customer_profiles to authenticated;
grant update (home_address, community, latitude, longitude) on public.customer_profiles to authenticated;

grant select on public.provider_profiles to authenticated;
grant update (business_name, bio, years_experience, base_address, community, latitude, longitude,
              service_radius_km, is_online) on public.provider_profiles to authenticated;

grant select, insert, delete on public.provider_skills to authenticated;
grant update (years_in_skill) on public.provider_skills to authenticated;
grant select, insert, update, delete on public.availability_slots to authenticated;
grant select on public.verifications to authenticated;
grant select on public.service_requests to authenticated;
grant select, insert on public.request_photos to authenticated;
grant select on public.request_candidates to authenticated;
grant select on public.job_offers to authenticated;
grant select on public.bookings to authenticated;
grant select on public.booking_status_history to authenticated;
grant select on public.quotes to authenticated;
grant select on public.payments to authenticated;
grant select, insert on public.messages to authenticated;
grant select on public.reviews to authenticated;
grant select, insert, delete on public.favourite_providers to authenticated;
grant select, delete on public.notifications to authenticated;
grant update (is_read) on public.notifications to authenticated;
grant select on public.provider_strikes to authenticated;
grant select on public.problem_reports to authenticated;
grant select on public.admin_actions to authenticated;

-- =====================================================================
-- Row Level Security policies
-- =====================================================================

-- profiles
create policy "own profile or admin" on public.profiles for select to authenticated
  using (id = auth.uid() or is_admin());
create policy "update own profile" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- customer_profiles
create policy "own customer profile or admin" on public.customer_profiles for select to authenticated
  using (user_id = auth.uid() or is_admin());
create policy "update own customer profile" on public.customer_profiles for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- provider_profiles (public provider info is exposed only through RPCs that omit contact details)
create policy "own provider profile or admin" on public.provider_profiles for select to authenticated
  using (user_id = auth.uid() or is_admin());
create policy "update own provider profile" on public.provider_profiles for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- service_categories
create policy "read active categories" on public.service_categories for select to anon, authenticated
  using (is_active or is_admin());
create policy "admins insert categories" on public.service_categories for insert to authenticated
  with check (is_admin());
create policy "admins update categories" on public.service_categories for update to authenticated
  using (is_admin()) with check (is_admin());

-- provider_skills
create policy "own skills or admin" on public.provider_skills for select to authenticated
  using (provider_id = auth.uid() or is_admin());
create policy "add own skills" on public.provider_skills for insert to authenticated
  with check (provider_id = auth.uid());
create policy "update own skills" on public.provider_skills for update to authenticated
  using (provider_id = auth.uid()) with check (provider_id = auth.uid());
create policy "remove own skills" on public.provider_skills for delete to authenticated
  using (provider_id = auth.uid());

-- availability_slots
create policy "own availability or admin" on public.availability_slots for select to authenticated
  using (provider_id = auth.uid() or is_admin());
create policy "manage own availability" on public.availability_slots for insert to authenticated
  with check (provider_id = auth.uid());
create policy "update own availability" on public.availability_slots for update to authenticated
  using (provider_id = auth.uid()) with check (provider_id = auth.uid());
create policy "delete own availability" on public.availability_slots for delete to authenticated
  using (provider_id = auth.uid());

-- verifications (inserted only via submit_verification)
create policy "own verifications or admin" on public.verifications for select to authenticated
  using (provider_id = auth.uid() or is_admin());

-- service_requests: customer, admin, or the provider of a live booking (exact address only after accepting)
create policy "requests visible to owner, booked provider, admin" on public.service_requests for select to authenticated
  using (customer_id = auth.uid() or is_admin()
         or exists (select 1 from bookings b where b.request_id = service_requests.id
                    and b.provider_id = auth.uid() and b.status <> 'cancelled'));

-- request_photos
create policy "photos visible to allowed users" on public.request_photos for select to authenticated
  using (can_view_request(request_id));
create policy "customer adds photos to own open request" on public.request_photos for insert to authenticated
  with check (exists (select 1 from service_requests r where r.id = request_id
                      and r.customer_id = auth.uid() and r.status in ('open','matching')));

-- request_candidates
create policy "candidates visible to request owner or admin" on public.request_candidates for select to authenticated
  using (is_admin() or exists (select 1 from service_requests r where r.id = request_id and r.customer_id = auth.uid()));

-- job_offers
create policy "offers visible to provider, request owner, admin" on public.job_offers for select to authenticated
  using (provider_id = auth.uid() or is_admin()
         or exists (select 1 from service_requests r where r.id = request_id and r.customer_id = auth.uid()));

-- bookings
create policy "bookings visible to parties and admin" on public.bookings for select to authenticated
  using (customer_id = auth.uid() or provider_id = auth.uid() or is_admin());

create policy "history visible to parties and admin" on public.booking_status_history for select to authenticated
  using (is_booking_party(booking_id) or is_admin());

create policy "quotes visible to parties and admin" on public.quotes for select to authenticated
  using (is_booking_party(booking_id) or is_admin());

create policy "payments visible to parties and admin" on public.payments for select to authenticated
  using (is_booking_party(booking_id) or is_admin());

-- messages: only the two parties, only once a booking exists
create policy "messages visible to parties and admin" on public.messages for select to authenticated
  using (is_booking_party(booking_id) or is_admin());
create policy "parties send messages" on public.messages for insert to authenticated
  with check (sender_id = auth.uid() and is_booking_party(booking_id));

-- reviews
create policy "reviews visible to the two parties and admin" on public.reviews for select to authenticated
  using (reviewer_id = auth.uid() or reviewee_id = auth.uid() or is_admin());

-- favourites
create policy "own favourites" on public.favourite_providers for select to authenticated
  using (customer_id = auth.uid() or is_admin());
create policy "add favourite after a paid job" on public.favourite_providers for insert to authenticated
  with check (customer_id = auth.uid()
              and exists (select 1 from bookings b where b.customer_id = auth.uid()
                          and b.provider_id = favourite_providers.provider_id and b.status in ('paid','closed')));
create policy "remove own favourite" on public.favourite_providers for delete to authenticated
  using (customer_id = auth.uid());

-- notifications
create policy "own notifications" on public.notifications for select to authenticated
  using (user_id = auth.uid());
create policy "mark own notifications read" on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "delete own notifications" on public.notifications for delete to authenticated
  using (user_id = auth.uid());

-- strikes, problem reports, admin log
create policy "own strikes or admin" on public.provider_strikes for select to authenticated
  using (provider_id = auth.uid() or is_admin());
create policy "own reports or admin" on public.problem_reports for select to authenticated
  using (reporter_id = auth.uid() or is_admin());
create policy "admins read admin log" on public.admin_actions for select to authenticated
  using (is_admin());
