-- =====================================================================
-- Boafo – business logic (SECURITY DEFINER RPCs)
-- Every function checks who is calling; the client cannot bypass rules.
-- =====================================================================

alter table public.service_requests add column matching_started_at timestamptz not null default now();
alter table public.job_offers drop constraint job_offers_request_id_provider_id_key;
create index on public.job_offers (request_id, provider_id);

-- Small helper to raise readable errors
create or replace function public.fail(p_msg text, p_code text default 'P0001')
returns void language plpgsql as $$ begin raise exception '%', p_msg using errcode = p_code; end $$;

-- =====================================================================
-- MATCHING
-- =====================================================================

-- Distance (km) if this provider may receive an offer for this request, else null
create or replace function public.provider_distance_if_eligible(p_provider uuid, p_request uuid, p_extra_km int default 0)
returns numeric language sql stable security definer set search_path = public as $$
  select round(haversine_km(p.latitude, p.longitude, r.latitude, r.longitude)::numeric, 2)
  from service_requests r
  join provider_skills s on s.category_id = r.category_id and s.provider_id = p_provider and s.approved
  join provider_profiles p on p.user_id = p_provider
  join profiles pr on pr.id = p_provider
  where r.id = p_request
    and p.verification_status = 'approved' and pr.account_status = 'active' and p.is_online
    and p.latitude is not null and p.longitude is not null
    and p.user_id <> r.customer_id
    and haversine_km(p.latitude, p.longitude, r.latitude, r.longitude) <= p.service_radius_km + p_extra_km
    -- not already offered in this matching cycle (declined / timed out / withdrawn)
    and not exists (select 1 from job_offers o where o.request_id = r.id and o.provider_id = p_provider
                    and o.sent_at >= r.matching_started_at)
    -- never re-offer to a provider who cancelled this request
    and not exists (select 1 from bookings b where b.request_id = r.id and b.provider_id = p_provider
                    and b.cancelled_by = 'provider');
$$;

-- Ranks eligible providers for a request. p_extra_km widens every provider's radius (5 km per round).
create or replace function public.rank_providers(p_request uuid, p_extra_km int default 0)
returns table (provider_id uuid, score numeric, distance_km numeric)
language sql stable security definer set search_path = public as $$
  with r as (select * from service_requests where id = p_request),
  elig as (
    select p.user_id,
           (p.service_radius_km + p_extra_km)::double precision as radius,
           haversine_km(p.latitude, p.longitude, r.latitude, r.longitude) as dist,
           p.rating_avg, p.trust_badge, s.years_in_skill, r.category_id
    from r
    join provider_skills s on s.category_id = r.category_id and s.approved
    join provider_profiles p on p.user_id = s.provider_id
    join profiles pr on pr.id = p.user_id
    where p.verification_status = 'approved' and pr.account_status = 'active' and p.is_online
      and p.latitude is not null and p.longitude is not null
      and p.user_id <> r.customer_id
      and not exists (select 1 from job_offers o where o.request_id = r.id and o.provider_id = p.user_id
                      and o.sent_at >= r.matching_started_at)
      and not exists (select 1 from bookings b where b.request_id = r.id and b.provider_id = p.user_id
                      and b.cancelled_by = 'provider')
  ),
  stats as (
    select e.*,
      (select count(*) filter (where o.response = 'accepted')::numeric
              / nullif(count(*) filter (where o.response in ('accepted','declined','timed_out')), 0)
         from job_offers o where o.provider_id = e.user_id and o.sent_at > now() - interval '60 days') as reliability,
      (select count(*) from bookings b join service_requests rr on rr.id = b.request_id
         where b.provider_id = e.user_id and rr.category_id = e.category_id and b.status in ('paid','closed')) as cat_jobs,
      (select count(*) from provider_strikes st
         where st.provider_id = e.user_id and st.created_at > now() - interval '90 days') as strikes
    from elig e
    where e.dist <= e.radius
  )
  select user_id,
         round((
             0.30 * greatest(0, 1 - dist / radius)                                   -- distance
           + 0.25 * coalesce(rating_avg, 4.0) / 5                                    -- rating (new = 4.0)
           + 0.15 * coalesce(reliability, 0.8)                                       -- reliability (new = 0.8)
           + 0.15 * (0.5 * least(cat_jobs, 100) / 100.0 + 0.5 * least(years_in_skill, 20) / 20.0)  -- experience
           + 0.15 * greatest(0, (case trust_badge when 'certified' then 1.0 when 'standard' then 0.7 else 0.5 end)
                                - 0.2 * strikes)                                     -- badge & standing
         )::numeric, 4) as score,
         round(dist::numeric, 2) as distance_km
  from stats
  order by score desc, distance_km asc
  limit 5;
$$;

-- Builds the shortlist for the request's current round. Returns number of candidates added.
create or replace function public.build_candidates(p_request uuid)
returns int language plpgsql security definer set search_path = public as $$
declare v_round int; v_count int;
begin
  select match_round into v_round from service_requests where id = p_request;
  insert into request_candidates (request_id, provider_id, round, rank, score, distance_km)
  select p_request, rp.provider_id, v_round, row_number() over (order by rp.score desc, rp.distance_km), rp.score, rp.distance_km
  from rank_providers(p_request, (v_round - 1) * 5) rp
  on conflict (request_id, provider_id) do update
    set round = excluded.round, rank = excluded.rank, score = excluded.score,
        distance_km = excluded.distance_km, created_at = now();
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- Finds a shortlist, widening the radius by 5 km per round (max 3 rounds). Expires the request if nobody is found.
create or replace function public.ensure_candidates(p_request uuid)
returns int language plpgsql security definer set search_path = public as $$
declare v_count int; r service_requests;
begin
  loop
    v_count := build_candidates(p_request);
    if v_count > 0 then return v_count; end if;
    select * into r from service_requests where id = p_request;
    if r.match_round >= 3 then
      update service_requests set status = 'expired' where id = p_request;
      perform notify(r.customer_id, 'no_provider', 'No provider available',
        'We could not find an available provider nearby. You can try again later.', '/app/requests/' || p_request);
      return 0;
    end if;
    update service_requests set match_round = match_round + 1 where id = p_request;
  end loop;
end $$;

create or replace function public.create_offer(p_request uuid, p_provider uuid, p_rank int, p_distance numeric)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; r service_requests; v_cat text;
begin
  select * into r from service_requests where id = p_request;
  select name into v_cat from service_categories where id = r.category_id;
  insert into job_offers (request_id, provider_id, rank, round, distance_km)
  values (p_request, p_provider, p_rank, r.match_round, p_distance) returning id into v_id;
  update service_requests set status = 'matching' where id = p_request;
  perform notify(p_provider, 'job_offer', 'New job offer: ' || v_cat,
    coalesce(r.area, 'Nearby') || ' · ' || p_distance || ' km · respond within 5 minutes', '/pro');
  return v_id;
end $$;

-- Sends the offer to the next eligible provider; widens the radius when a round is exhausted.
-- Returns true if an offer was sent, false if the request expired.
create or replace function public.send_next_offer(p_request uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare r service_requests; c record; v_dist numeric; v_added int;
begin
  select * into r from service_requests where id = p_request for update;
  if r.status not in ('open','matching') then return false; end if;
  if exists (select 1 from job_offers where request_id = p_request and response = 'pending') then return true; end if;

  loop
    for c in
      select rc.* from request_candidates rc
      where rc.request_id = p_request and rc.round = r.match_round
        and not exists (select 1 from job_offers o where o.request_id = p_request and o.provider_id = rc.provider_id
                        and o.sent_at >= r.matching_started_at)
      order by rc.rank
    loop
      v_dist := provider_distance_if_eligible(c.provider_id, p_request, (r.match_round - 1) * 5);
      if v_dist is not null then
        perform create_offer(p_request, c.provider_id, c.rank, v_dist);
        perform notify(r.customer_id, 'offer_moved', 'Offer sent to '
          || (select full_name from profiles where id = c.provider_id),
          'Waiting for them to accept.', '/app/requests/' || p_request);
        return true;
      end if;
    end loop;

    -- Round exhausted → widen
    if r.match_round >= 3 then
      update service_requests set status = 'expired' where id = p_request;
      perform notify(r.customer_id, 'no_provider', 'No provider available',
        'Nobody accepted your request. You can try again later or cancel.', '/app/requests/' || p_request);
      return false;
    end if;
    update service_requests set match_round = match_round + 1 where id = p_request returning * into r;
    v_added := build_candidates(p_request);
  end loop;
end $$;

-- =====================================================================
-- CUSTOMER: requests and matching
-- =====================================================================
create or replace function public.create_request(
  p_category uuid, p_description text, p_steps_tried text, p_address text, p_area text,
  p_latitude double precision, p_longitude double precision, p_preferred_time text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_cat service_categories; v_pref timestamptz;
begin
  if my_role() is distinct from 'customer' then perform fail('Only customers can request a service', '42501'); end if;
  if (select account_status from profiles where id = auth.uid()) <> 'active' then
    perform fail('Your account is suspended. You cannot create new requests.', '42501');
  end if;
  select * into v_cat from service_categories where id = p_category and is_active;
  if not found then perform fail('That service is not available'); end if;
  if char_length(trim(coalesce(p_description, ''))) < 15 then perform fail('Describe the problem in at least 15 characters'); end if;
  if coalesce(trim(p_address), '') = '' then perform fail('Enter the address'); end if;
  if p_latitude is null or p_longitude is null then perform fail('Set the location on the map or use your current location'); end if;
  if (select count(*) from service_requests where customer_id = auth.uid() and status in ('open','matching')) >= 3 then
    perform fail('You already have 3 requests waiting for a provider');
  end if;

  v_pref := case
    when p_preferred_time = 'As soon as possible' then now()
    when p_preferred_time = 'Today' then (date_trunc('day', now() at time zone 'Africa/Accra') + interval '18 hours') at time zone 'Africa/Accra'
    else p_preferred_time::timestamptz end;

  insert into service_requests (customer_id, category_id, description, steps_already_tried, address, area,
                                latitude, longitude, preferred_time, preferred_at, callout_fee, estimate_min, estimate_max)
  values (auth.uid(), p_category, trim(p_description), nullif(trim(p_steps_tried), ''), trim(p_address), nullif(trim(p_area), ''),
          p_latitude, p_longitude, p_preferred_time, v_pref, v_cat.callout_fee, v_cat.estimate_min, v_cat.estimate_max)
  returning id into v_id;

  perform ensure_candidates(v_id);
  return v_id;
end $$;

-- Public provider card info (NO phone, NO email)
create or replace function public.provider_public(p_ids uuid[])
returns table (id uuid, full_name text, business_name text, trust_badge text, rating_avg numeric, rating_count int,
               completed_jobs int, years_experience int, community text)
language sql stable security definer set search_path = public as $$
  select p.id, p.full_name, pp.business_name, pp.trust_badge, pp.rating_avg, pp.rating_count,
         pp.completed_jobs, pp.years_experience, pp.community
  from profiles p join provider_profiles pp on pp.user_id = p.id
  where p.id = any(p_ids) and auth.uid() is not null
    and (pp.verification_status = 'approved' or is_admin()
         or exists (select 1 from bookings b where b.provider_id = p.id and b.customer_id = auth.uid()));
$$;

-- Everything the customer's shortlist / waiting screen needs
create or replace function public.get_shortlist(p_request uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r service_requests; v jsonb;
begin
  select * into r from service_requests where id = p_request;
  if not found or (r.customer_id <> auth.uid() and not is_admin()) then perform fail('Request not found', '42501'); end if;

  select jsonb_build_object(
    'request', to_jsonb(r) || jsonb_build_object('category', (select to_jsonb(c) from service_categories c where c.id = r.category_id)),
    'booking_id', (select id from bookings where request_id = r.id and status <> 'cancelled' limit 1),
    'candidates', coalesce((
      select jsonb_agg(jsonb_build_object(
               'provider', to_jsonb(pp), 'rank', rc.rank, 'distance_km', rc.distance_km, 'round', rc.round,
               'offer', (select jsonb_build_object('id', o.id, 'response', o.response, 'expires_at', o.expires_at)
                         from job_offers o where o.request_id = r.id and o.provider_id = rc.provider_id
                           and o.sent_at >= r.matching_started_at order by o.sent_at desc limit 1))
             order by rc.rank)
      from request_candidates rc
      join lateral provider_public(array[rc.provider_id]) pp on true
      where rc.request_id = r.id and rc.round = r.match_round), '[]'::jsonb),
    'favourites', coalesce((
      select jsonb_agg(jsonb_build_object('provider', to_jsonb(pp), 'distance_km', d.dist))
      from favourite_providers f
      cross join lateral (select provider_distance_if_eligible(f.provider_id, r.id, (r.match_round - 1) * 5) as dist) d
      join lateral provider_public(array[f.provider_id]) pp on true
      where f.customer_id = r.customer_id and d.dist is not null), '[]'::jsonb),
    'pending_offer', (select jsonb_build_object('id', o.id, 'provider_id', o.provider_id, 'sent_at', o.sent_at,
                              'expires_at', o.expires_at, 'provider_name', p.full_name)
                      from job_offers o join profiles p on p.id = o.provider_id
                      where o.request_id = r.id and o.response = 'pending' limit 1),
    'first_offer_at', (select min(sent_at) from job_offers where request_id = r.id),
    'server_now', now()
  ) into v;
  return v;
end $$;

-- Customer picks a provider from the shortlist (or a favourite via "Book again")
create or replace function public.choose_provider(p_request uuid, p_provider uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare r service_requests; v_rank int; v_dist numeric;
begin
  select * into r from service_requests where id = p_request for update;
  if not found or r.customer_id <> auth.uid() then perform fail('Request not found', '42501'); end if;
  if r.status <> 'open' then perform fail('An offer is already in progress for this request'); end if;
  if (select account_status from profiles where id = auth.uid()) <> 'active' then perform fail('Your account is suspended', '42501'); end if;

  v_dist := provider_distance_if_eligible(p_provider, p_request, (r.match_round - 1) * 5);
  if v_dist is null then perform fail('This provider is no longer available. Please choose another.'); end if;

  select rank into v_rank from request_candidates where request_id = p_request and provider_id = p_provider and round = r.match_round;
  if v_rank is null then
    if not exists (select 1 from favourite_providers where customer_id = auth.uid() and provider_id = p_provider) then
      perform fail('Choose a provider from the list');
    end if;
    v_rank := 0;
    insert into request_candidates (request_id, provider_id, round, rank, score, distance_km)
    values (p_request, p_provider, r.match_round, 0, 1, v_dist)
    on conflict (request_id, provider_id) do update set round = excluded.round, rank = 0;
  end if;
  return create_offer(p_request, p_provider, v_rank, v_dist);
end $$;

create or replace function public.cancel_request(p_request uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r service_requests;
begin
  select * into r from service_requests where id = p_request for update;
  if not found or r.customer_id <> auth.uid() then perform fail('Request not found', '42501'); end if;
  if r.status not in ('open','matching','expired') then
    perform fail('This request is already booked. Cancel the booking instead.');
  end if;
  update job_offers set response = 'withdrawn', responded_at = now() where request_id = p_request and response = 'pending';
  update service_requests set status = 'cancelled' where id = p_request;
end $$;

-- "Try again" after a request expired: starts a fresh matching cycle
create or replace function public.retry_request(p_request uuid)
returns int language plpgsql security definer set search_path = public as $$
declare r service_requests;
begin
  select * into r from service_requests where id = p_request for update;
  if not found or r.customer_id <> auth.uid() then perform fail('Request not found', '42501'); end if;
  if r.status <> 'expired' then perform fail('Only expired requests can be retried'); end if;
  if (select account_status from profiles where id = auth.uid()) <> 'active' then perform fail('Your account is suspended', '42501'); end if;
  delete from request_candidates where request_id = p_request;
  update service_requests set status = 'open', match_round = 1, matching_started_at = now() where id = p_request;
  return ensure_candidates(p_request);
end $$;

-- =====================================================================
-- PROVIDER: offers
-- =====================================================================
create or replace function public.get_my_offers()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', o.id, 'request_id', r.id, 'sent_at', o.sent_at, 'expires_at', o.expires_at, 'distance_km', o.distance_km,
    'category', jsonb_build_object('name', c.name, 'icon', c.icon, 'estimate_min', r.estimate_min, 'estimate_max', r.estimate_max),
    'description', r.description, 'steps_already_tried', r.steps_already_tried,
    'area', coalesce(r.area, 'Area not given'),          -- exact address is NOT included before acceptance
    'preferred_time', r.preferred_time,
    'callout_fee', r.callout_fee,
    'customer_rating', cp.rating_avg, 'customer_rating_count', cp.rating_count,
    'photos', (select coalesce(jsonb_agg(path), '[]'::jsonb) from request_photos where request_id = r.id),
    'server_now', now()) order by o.sent_at), '[]'::jsonb)
  from job_offers o
  join service_requests r on r.id = o.request_id
  join service_categories c on c.id = r.category_id
  join customer_profiles cp on cp.user_id = r.customer_id
  where o.provider_id = auth.uid() and o.response = 'pending' and o.expires_at > now();
$$;

create or replace function public.accept_offer(p_offer uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare o job_offers; r service_requests; v_booking uuid; v_cat text; v_name text;
begin
  select * into o from job_offers where id = p_offer for update;
  if not found or o.provider_id <> auth.uid() then perform fail('Offer not found', '42501'); end if;
  if o.response <> 'pending' then perform fail('This offer is no longer available'); end if;
  if o.expires_at <= now() then perform fail('This offer has expired'); end if;
  if not exists (select 1 from provider_profiles pp join profiles p on p.id = pp.user_id
                 where pp.user_id = auth.uid() and pp.verification_status = 'approved' and p.account_status = 'active') then
    perform fail('Your account cannot accept jobs right now', '42501');
  end if;

  select * into r from service_requests where id = o.request_id for update;
  if r.status not in ('open','matching') then perform fail('This request is no longer available'); end if;

  update job_offers set response = 'accepted', responded_at = now() where id = p_offer;
  update job_offers set response = 'withdrawn', responded_at = now()
    where request_id = r.id and response = 'pending' and id <> p_offer;
  update service_requests set status = 'booked' where id = r.id;

  insert into bookings (request_id, customer_id, provider_id, callout_fee)
  values (r.id, r.customer_id, auth.uid(), r.callout_fee) returning id into v_booking;

  select name into v_cat from service_categories where id = r.category_id;
  select full_name into v_name from profiles where id = auth.uid();
  perform notify(r.customer_id, 'booking_created', v_name || ' accepted your request',
                 v_cat || ' – they will let you know when they set off.', '/app/bookings/' || v_booking);
  perform notify(auth.uid(), 'booking_created', 'Booking confirmed: ' || v_cat,
                 'Open the job to see the address.', '/pro/jobs/' || v_booking);
  return v_booking;
end $$;

create or replace function public.decline_offer(p_offer uuid)
returns void language plpgsql security definer set search_path = public as $$
declare o job_offers;
begin
  select * into o from job_offers where id = p_offer for update;
  if not found or o.provider_id <> auth.uid() then perform fail('Offer not found', '42501'); end if;
  if o.response <> 'pending' then return; end if;
  update job_offers set response = 'declined', responded_at = now() where id = p_offer;
  perform send_next_offer(o.request_id);
end $$;

-- =====================================================================
-- BOOKING LIFECYCLE
-- =====================================================================
create or replace function public.provider_advance_booking(p_booking uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
declare b bookings; v_name text;
begin
  select * into b from bookings where id = p_booking for update;
  if not found or b.provider_id <> auth.uid() then perform fail('Booking not found', '42501'); end if;
  if not ((b.status = 'booked' and p_status = 'en_route')
       or (b.status = 'en_route' and p_status = 'inspecting')
       or (b.status = 'quote_accepted' and p_status = 'in_progress')
       or (b.status = 'in_progress' and p_status = 'completed')) then
    perform fail(format('Cannot move a job from %s to %s', b.status, p_status));
  end if;

  update bookings set status = p_status,
         completed_at = case when p_status = 'completed' then now() else completed_at end
  where id = p_booking;

  select full_name into v_name from profiles where id = b.provider_id;
  case p_status
    when 'en_route' then
      perform notify(b.customer_id, 'provider_en_route', v_name || ' is on the way', null, '/app/bookings/' || p_booking);
    when 'inspecting' then
      perform notify(b.customer_id, 'provider_arrived', v_name || ' has arrived', 'Inspection has started.', '/app/bookings/' || p_booking);
    when 'in_progress' then
      perform notify(b.customer_id, 'work_started', 'Work has started', null, '/app/bookings/' || p_booking);
    when 'completed' then
      perform notify(b.customer_id, 'job_completed', 'Job completed – please confirm',
        'Check the work and tap "Confirm job is done". It confirms automatically after 24 hours.', '/app/bookings/' || p_booking);
    else null;
  end case;
end $$;

create or replace function public.submit_quote(p_booking uuid, p_findings text, p_labour numeric, p_materials numeric)
returns uuid language plpgsql security definer set search_path = public as $$
declare b bookings; v_version int; v_id uuid; v_revised boolean;
begin
  select * into b from bookings where id = p_booking for update;
  if not found or b.provider_id <> auth.uid() then perform fail('Booking not found', '42501'); end if;
  if b.status not in ('inspecting','quote_submitted','in_progress') then
    perform fail('You can submit a quote after you arrive and inspect, or revise it during work');
  end if;
  if char_length(trim(coalesce(p_findings, ''))) < 5 then perform fail('Describe what you found'); end if;
  if p_labour is null or p_labour < 0 or p_materials is null or p_materials < 0 then perform fail('Enter valid amounts'); end if;

  v_revised := exists (select 1 from quotes where booking_id = p_booking);
  update quotes set status = 'superseded' where booking_id = p_booking and status in ('submitted','accepted');
  select coalesce(max(version), 0) + 1 into v_version from quotes where booking_id = p_booking;
  insert into quotes (booking_id, version, findings, labour_cost, materials_cost, callout_fee)
  values (p_booking, v_version, trim(p_findings), round(p_labour, 2), round(p_materials, 2), b.callout_fee)
  returning id into v_id;

  update bookings set status = 'quote_submitted' where id = p_booking;
  perform notify(b.customer_id, case when v_revised then 'quote_revised' else 'quote_submitted' end,
    case when v_revised then 'Revised quote – please review' else 'Quote ready for you' end,
    'Total ' || format_cedi((select total from quotes where id = v_id)) || '. Work starts only after you accept.',
    '/app/bookings/' || p_booking);
  return v_id;
end $$;

create or replace function public.respond_quote(p_quote uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = public as $$
declare q quotes; b bookings;
begin
  select * into q from quotes where id = p_quote for update;
  if not found then perform fail('Quote not found', '42501'); end if;
  select * into b from bookings where id = q.booking_id for update;
  if b.customer_id <> auth.uid() then perform fail('Quote not found', '42501'); end if;
  if q.status <> 'submitted' or b.status <> 'quote_submitted' then perform fail('This quote can no longer be changed'); end if;

  update quotes set status = case when p_accept then 'accepted' else 'declined' end, responded_at = now() where id = p_quote;
  update bookings set status = case when p_accept then 'quote_accepted' else 'quote_declined' end where id = b.id;

  if p_accept then
    perform notify(b.provider_id, 'quote_accepted', 'Quote accepted', 'You can start work now.', '/pro/jobs/' || b.id);
  else
    perform notify(b.provider_id, 'quote_declined', 'Quote declined',
      'Collect the call-out fee of ' || format_cedi(b.callout_fee) || ' only.', '/pro/jobs/' || b.id);
  end if;
end $$;

create or replace function public.confirm_booking(p_booking uuid)
returns void language plpgsql security definer set search_path = public as $$
declare b bookings;
begin
  select * into b from bookings where id = p_booking for update;
  if not found or b.customer_id <> auth.uid() then perform fail('Booking not found', '42501'); end if;
  if b.status <> 'completed' then perform fail('This job is not waiting for confirmation'); end if;
  update bookings set status = 'confirmed', confirmed_at = now() where id = p_booking;
  perform notify(b.provider_id, 'job_confirmed', 'Customer confirmed the job',
    'Collect ' || format_cedi((select total from quotes where booking_id = b.id and status = 'accepted')) || ' in cash and record it.',
    '/pro/jobs/' || b.id);
end $$;

-- Provider records the cash they received. Handles final payment, declined quote, and late cancellation.
create or replace function public.record_payment(p_booking uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare b bookings; v_amount numeric; v_type text; v_id uuid;
begin
  select * into b from bookings where id = p_booking for update;
  if not found or b.provider_id <> auth.uid() then perform fail('Booking not found', '42501'); end if;

  if b.status = 'confirmed' then
    v_type := 'final_payment';
    select total into v_amount from quotes where booking_id = b.id and status = 'accepted';
    if v_amount is null then perform fail('No accepted quote found'); end if;
  elsif b.status = 'quote_declined' or (b.status = 'cancelled' and b.callout_due) then
    v_type := 'callout_fee';
    v_amount := b.callout_fee;
  else
    perform fail('There is no payment to record at this stage');
  end if;
  if exists (select 1 from payments where booking_id = b.id) then perform fail('Payment already recorded'); end if;

  insert into payments (booking_id, payment_type, amount, method, recorded_by)
  values (b.id, v_type, v_amount, 'cash', auth.uid()) returning id into v_id;

  if b.status <> 'cancelled' then
    update bookings set status = 'paid' where id = b.id;
    update bookings set status = 'closed' where id = b.id;
    if v_type = 'final_payment' then
      update provider_profiles set completed_jobs = completed_jobs + 1 where user_id = b.provider_id;
    end if;
  end if;

  perform notify(b.customer_id, 'payment_recorded', 'Payment recorded: ' || format_cedi(v_amount),
    'Thank you! You can now rate your provider.', '/app/bookings/' || b.id);
  perform notify(b.provider_id, 'payment_recorded', 'Payment recorded: ' || format_cedi(v_amount),
    'Commission of ' || format_cedi(round(v_amount * 0.10, 2)) || ' added to your balance.', '/pro/jobs/' || b.id);
  return v_id;
end $$;

create or replace function public.customer_cancel_booking(p_booking uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare b bookings; v_due boolean;
begin
  select * into b from bookings where id = p_booking for update;
  if not found or b.customer_id <> auth.uid() then perform fail('Booking not found', '42501'); end if;
  if b.status not in ('booked','en_route','inspecting') then
    perform fail('This booking can no longer be cancelled. If a quote is waiting, decline it instead.');
  end if;
  v_due := b.status <> 'booked';
  update bookings set status = 'cancelled', cancelled_by = 'customer', cancel_reason = nullif(trim(p_reason), ''),
         callout_due = v_due where id = p_booking;
  update service_requests set status = 'cancelled' where id = b.request_id;
  perform notify(b.provider_id, 'booking_cancelled', 'Customer cancelled the job',
    case when v_due then 'The call-out fee of ' || format_cedi(b.callout_fee) || ' is due. Collect it and record it.'
         else 'No fee is due.' end, '/pro/jobs/' || b.id);
end $$;

create or replace function public.provider_cancel_booking(p_booking uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare b bookings; v_sent boolean;
begin
  select * into b from bookings where id = p_booking for update;
  if not found or b.provider_id <> auth.uid() then perform fail('Booking not found', '42501'); end if;
  if b.status not in ('booked','en_route','inspecting','quote_submitted','quote_accepted') then
    perform fail('This job can no longer be cancelled');
  end if;
  if char_length(trim(coalesce(p_reason, ''))) < 3 then perform fail('Give a reason for cancelling'); end if;

  update bookings set status = 'cancelled', cancelled_by = 'provider', cancel_reason = trim(p_reason) where id = p_booking;
  update quotes set status = 'superseded' where booking_id = p_booking and status in ('submitted','accepted');
  insert into provider_strikes (provider_id, booking_id, reason) values (b.provider_id, b.id, trim(p_reason));
  update provider_profiles set strike_count = strike_count + 1 where user_id = b.provider_id;

  -- Automatic rematch for the customer
  delete from request_candidates where request_id = b.request_id;
  update service_requests set status = 'open', match_round = 1, matching_started_at = now() where id = b.request_id;
  perform notify(b.customer_id, 'provider_cancelled', 'Your provider cancelled',
    'Sorry about that. We are finding you another provider now.', '/app/requests/' || b.request_id);
  if ensure_candidates(b.request_id) > 0 then
    v_sent := send_next_offer(b.request_id);
  end if;
end $$;

create or replace function public.report_problem(p_booking uuid, p_description text)
returns uuid language plpgsql security definer set search_path = public as $$
declare b bookings; v_id uuid;
begin
  select * into b from bookings where id = p_booking;
  if not found or b.customer_id <> auth.uid() then perform fail('Booking not found', '42501'); end if;
  if char_length(trim(coalesce(p_description, ''))) < 5 then perform fail('Tell us what went wrong'); end if;
  insert into problem_reports (booking_id, reporter_id, description) values (p_booking, auth.uid(), trim(p_description))
  returning id into v_id;
  perform notify_admins('problem_report', 'New problem report',
    'Booking ' || left(p_booking::text, 8) || ': ' || left(trim(p_description), 100), '/admin/reports');
  return v_id;
end $$;

create or replace function public.submit_review(p_booking uuid, p_rating int, p_comment text)
returns void language plpgsql security definer set search_path = public as $$
declare b bookings; v_reviewee uuid;
begin
  select * into b from bookings where id = p_booking;
  if not found or auth.uid() not in (b.customer_id, b.provider_id) then perform fail('Booking not found', '42501'); end if;
  if b.status not in ('paid','closed') then perform fail('You can leave a review after payment'); end if;
  if p_rating not between 1 and 5 then perform fail('Choose 1 to 5 stars'); end if;
  v_reviewee := case when auth.uid() = b.customer_id then b.provider_id else b.customer_id end;
  insert into reviews (booking_id, reviewer_id, reviewee_id, rating, comment)
  values (p_booking, auth.uid(), v_reviewee, p_rating, nullif(trim(p_comment), ''));
exception when unique_violation then
  perform fail('You have already reviewed this job');
end $$;

-- Full booking view for the two parties and admins
create or replace function public.booking_detail(p_booking uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare b bookings; r service_requests; v_me uuid := auth.uid(); v_is_admin boolean := is_admin();
        v_show_address boolean;
begin
  select * into b from bookings where id = p_booking;
  if not found or (v_me not in (b.customer_id, b.provider_id) and not v_is_admin) then
    perform fail('Booking not found', '42501');
  end if;
  select * into r from service_requests where id = b.request_id;
  v_show_address := v_is_admin or v_me = b.customer_id or b.status <> 'cancelled';

  return jsonb_build_object(
    'booking', to_jsonb(b),
    'request', jsonb_build_object(
        'id', r.id, 'description', r.description, 'steps_already_tried', r.steps_already_tried,
        'area', r.area, 'preferred_time', r.preferred_time, 'created_at', r.created_at,
        'estimate_min', r.estimate_min, 'estimate_max', r.estimate_max,
        'address', case when v_show_address then r.address end,
        'latitude', case when v_show_address then r.latitude end,
        'longitude', case when v_show_address then r.longitude end),
    'category', (select jsonb_build_object('id', c.id, 'name', c.name, 'icon', c.icon) from service_categories c where c.id = r.category_id),
    'photos', (select coalesce(jsonb_agg(path), '[]'::jsonb) from request_photos where request_id = r.id),
    'first_offer_at', (select min(sent_at) from job_offers where request_id = r.id),
    'history', (select coalesce(jsonb_agg(jsonb_build_object('status', h.status, 'changed_at', h.changed_at) order by h.changed_at, h.id), '[]'::jsonb)
                from booking_status_history h where h.booking_id = b.id),
    'quotes', (select coalesce(jsonb_agg(to_jsonb(q) order by q.version desc), '[]'::jsonb) from quotes q where q.booking_id = b.id),
    'payments', (select coalesce(jsonb_agg(to_jsonb(p) order by p.recorded_at), '[]'::jsonb) from payments p where p.booking_id = b.id),
    'provider', (select to_jsonb(pp) from provider_public(array[b.provider_id]) pp),
    'customer', (select jsonb_build_object('id', p.id, 'full_name', p.full_name, 'rating_avg', cp.rating_avg, 'rating_count', cp.rating_count)
                 from profiles p join customer_profiles cp on cp.user_id = p.id where p.id = b.customer_id),
    'my_review', (select to_jsonb(rv) from reviews rv where rv.booking_id = b.id and rv.reviewer_id = v_me),
    'is_favourite', exists (select 1 from favourite_providers where customer_id = v_me and provider_id = b.provider_id),
    'reports', case when v_is_admin or v_me = b.customer_id then
                 (select coalesce(jsonb_agg(to_jsonb(pr) order by pr.created_at), '[]'::jsonb) from problem_reports pr where pr.booking_id = b.id)
               else '[]'::jsonb end,
    'server_now', now()
  );
end $$;

-- Customer: all requests with their live/last booking
create or replace function public.my_requests()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x->>'created_at') desc), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', r.id, 'status', r.status, 'created_at', r.created_at, 'description', r.description,
      'category', jsonb_build_object('name', c.name, 'icon', c.icon),
      'booking', (select jsonb_build_object('id', b.id, 'status', b.status, 'provider_name', p.full_name)
                  from bookings b join profiles p on p.id = b.provider_id
                  where b.request_id = r.id order by b.created_at desc limit 1)) as x
    from service_requests r join service_categories c on c.id = r.category_id
    where r.customer_id = auth.uid()) s;
$$;

-- Provider: all bookings
create or replace function public.provider_jobs()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', b.id, 'status', b.status, 'created_at', b.created_at, 'callout_fee', b.callout_fee, 'callout_due', b.callout_due,
    'cancelled_by', b.cancelled_by,
    'has_payment', exists (select 1 from payments p where p.booking_id = b.id),
    'category', jsonb_build_object('name', c.name, 'icon', c.icon),
    'area', r.area, 'description', r.description, 'customer_name', cu.full_name) order by b.created_at desc), '[]'::jsonb)
  from bookings b
  join service_requests r on r.id = b.request_id
  join service_categories c on c.id = r.category_id
  join profiles cu on cu.id = b.customer_id
  where b.provider_id = auth.uid();
$$;

create or replace function public.provider_earnings()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'payments', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'booking_id', p.booking_id, 'payment_type', p.payment_type, 'amount', p.amount,
        'commission', p.commission, 'recorded_at', p.recorded_at, 'category', c.name) order by p.recorded_at desc)
      from payments p join bookings b on b.id = p.booking_id
      join service_requests r on r.id = b.request_id join service_categories c on c.id = r.category_id
      where b.provider_id = auth.uid()), '[]'::jsonb),
    'total_collected', (select coalesce(sum(p.amount), 0) from payments p join bookings b on b.id = p.booking_id where b.provider_id = auth.uid()),
    'commission_owed', (select commission_owed from provider_profiles where user_id = auth.uid()),
    'completed_jobs', (select completed_jobs from provider_profiles where user_id = auth.uid()));
$$;

-- Conversations list (bookings with their last message)
create or replace function public.my_conversations()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by coalesce(x->>'last_at', x->>'created_at') desc), '[]'::jsonb) from (
    select jsonb_build_object(
      'booking_id', b.id, 'status', b.status, 'created_at', b.created_at, 'category', c.name,
      'other_name', case when b.customer_id = auth.uid() then pp.full_name else cu.full_name end,
      'last_message', m.content, 'last_at', m.created_at, 'last_from_me', m.sender_id = auth.uid()) as x
    from bookings b
    join service_requests r on r.id = b.request_id
    join service_categories c on c.id = r.category_id
    join profiles pp on pp.id = b.provider_id
    join profiles cu on cu.id = b.customer_id
    left join lateral (select * from messages where booking_id = b.id order by created_at desc limit 1) m on true
    where b.customer_id = auth.uid() or b.provider_id = auth.uid()) s;
$$;

-- =====================================================================
-- PROVIDER: onboarding
-- =====================================================================
create or replace function public.submit_verification(
  p_ghana_card_number text, p_ghana_card_image_path text, p_selfie_image_path text, p_selfie_consent boolean,
  p_proof_of_address_path text, p_trade_certificate_path text, p_reference_letter_path text)
returns uuid language plpgsql security definer set search_path = public as $$
declare pp provider_profiles; v_id uuid; v_card text := upper(trim(p_ghana_card_number)); v_prefix text := auth.uid()::text || '/';
begin
  if my_role() is distinct from 'provider' then perform fail('Only providers can submit verification', '42501'); end if;
  select * into pp from provider_profiles where user_id = auth.uid() for update;
  if pp.verification_status not in ('not_submitted','rejected') then perform fail('Your verification is already submitted'); end if;
  if pp.latitude is null or pp.bio is null or pp.years_experience is null then perform fail('Complete your profile first'); end if;
  if not exists (select 1 from provider_skills where provider_id = auth.uid()) then perform fail('Add at least one skill'); end if;
  if not exists (select 1 from availability_slots where provider_id = auth.uid()) then perform fail('Add your weekly availability'); end if;
  if v_card !~ '^GHA-[0-9]{9}-[0-9]$' then perform fail('Ghana Card number must look like GHA-123456789-0'); end if;
  if exists (select 1 from verifications where ghana_card_number = v_card and provider_id <> auth.uid() and status <> 'rejected') then
    perform fail('This Ghana Card number is already registered to another account');
  end if;
  if not coalesce(p_selfie_consent, false) then perform fail('Please give consent for your selfie to be used for verification'); end if;
  if p_trade_certificate_path is null and p_reference_letter_path is null then
    perform fail('Upload a trade certificate or a reference letter');
  end if;
  if p_trade_certificate_path is null and exists (
       select 1 from provider_skills s join service_categories c on c.id = s.category_id
       where s.provider_id = auth.uid() and c.requires_certificate) then
    perform fail('Electrical, plumbing and appliance repair need a trade certificate');
  end if;
  -- All files must be in the provider's own folder
  if not (p_ghana_card_image_path like v_prefix || '%' and p_selfie_image_path like v_prefix || '%'
          and p_proof_of_address_path like v_prefix || '%'
          and coalesce(p_trade_certificate_path, v_prefix) like v_prefix || '%'
          and coalesce(p_reference_letter_path, v_prefix) like v_prefix || '%') then
    perform fail('Invalid document upload', '42501');
  end if;

  insert into verifications (provider_id, ghana_card_number, ghana_card_image_path, selfie_image_path, selfie_consent_at,
                             proof_of_address_path, trade_certificate_path, reference_letter_path)
  values (auth.uid(), v_card, p_ghana_card_image_path, p_selfie_image_path, now(),
          p_proof_of_address_path, p_trade_certificate_path, p_reference_letter_path)
  returning id into v_id;
  update provider_profiles set verification_status = 'pending' where user_id = auth.uid();
  perform notify_admins('verification_submitted', 'New provider to verify',
    (select full_name from profiles where id = auth.uid()), '/admin/verifications/' || v_id);
  return v_id;
end $$;

-- =====================================================================
-- ADMIN
-- =====================================================================
create or replace function public.require_admin()
returns void language plpgsql stable security definer set search_path = public as $$
begin if not is_admin() then raise exception 'Admins only' using errcode = '42501'; end if; end $$;

create or replace function public.admin_overview()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform require_admin();
  return jsonb_build_object(
    'verified_providers', (select count(*) from provider_profiles where verification_status = 'approved'),
    'online_providers', (select count(*) from provider_profiles where is_online),
    'pending_verifications', (select count(*) from verifications where status = 'pending'),
    'pending_skill_reviews', (select count(*) from provider_skills where not approved),
    'open_requests', (select count(*) from service_requests where status in ('open','matching')),
    'active_bookings', (select count(*) from bookings where status not in ('paid','closed','cancelled')),
    'completed_this_week', (select count(*) from bookings b where b.status in ('paid','closed')
                              and exists (select 1 from payments p where p.booking_id = b.id and p.payment_type = 'final_payment'
                                          and p.recorded_at >= date_trunc('week', now()))),
    'total_job_value', (select coalesce(sum(amount), 0) from payments),
    'commission_owed', (select coalesce(sum(commission_owed), 0) from provider_profiles),
    'open_reports', (select count(*) from problem_reports where status = 'open'));
end $$;

create or replace function public.admin_verification_queue()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform require_admin();
  return jsonb_build_object(
    'verifications', coalesce((select jsonb_agg(jsonb_build_object(
        'id', v.id, 'provider_id', v.provider_id, 'full_name', p.full_name, 'created_at', v.created_at,
        'status', v.status, 'has_certificate', v.trade_certificate_path is not null,
        'skills', (select jsonb_agg(c.name) from provider_skills s join service_categories c on c.id = s.category_id where s.provider_id = v.provider_id),
        'duplicate', exists (select 1 from verifications v2 where v2.ghana_card_number = v.ghana_card_number and v2.provider_id <> v.provider_id))
        order by v.created_at)
      from verifications v join profiles p on p.id = v.provider_id where v.status = 'pending'), '[]'::jsonb),
    'skills', coalesce((select jsonb_agg(jsonb_build_object(
        'provider_id', s.provider_id, 'category_id', s.category_id, 'full_name', p.full_name, 'category', c.name,
        'years_in_skill', s.years_in_skill, 'certificate_path', s.certificate_path, 'created_at', s.created_at) order by s.created_at)
      from provider_skills s join profiles p on p.id = s.provider_id join service_categories c on c.id = s.category_id
      where not s.approved), '[]'::jsonb));
end $$;

create or replace function public.admin_verification_detail(p_verification uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v verifications;
begin
  perform require_admin();
  select * into v from verifications where id = p_verification;
  if not found then perform fail('Not found'); end if;
  return jsonb_build_object(
    'verification', to_jsonb(v),
    'profile', (select jsonb_build_object('full_name', p.full_name, 'phone', p.phone, 'email', u.email,
                  'account_status', p.account_status, 'created_at', p.created_at)
                from profiles p join auth.users u on u.id = p.id where p.id = v.provider_id),
    'provider', (select to_jsonb(pp) from provider_profiles pp where pp.user_id = v.provider_id),
    'skills', (select coalesce(jsonb_agg(jsonb_build_object('name', c.name, 'years_in_skill', s.years_in_skill,
                  'requires_certificate', c.requires_certificate)), '[]'::jsonb)
               from provider_skills s join service_categories c on c.id = s.category_id where s.provider_id = v.provider_id),
    'availability', (select coalesce(jsonb_agg(to_jsonb(a) order by a.day_of_week, a.start_time), '[]'::jsonb)
                     from availability_slots a where a.provider_id = v.provider_id),
    'duplicate_card_accounts', (select coalesce(jsonb_agg(jsonb_build_object('provider_id', v2.provider_id, 'full_name', p.full_name,
                                   'status', v2.status, 'created_at', v2.created_at)), '[]'::jsonb)
                                from verifications v2 join profiles p on p.id = v2.provider_id
                                where v2.ghana_card_number = v.ghana_card_number and v2.provider_id <> v.provider_id),
    -- phone is unique across all users by constraint; this also catches the same number written differently
    'duplicate_phone_accounts', (select coalesce(jsonb_agg(jsonb_build_object('id', p2.id, 'full_name', p2.full_name, 'role', p2.role)), '[]'::jsonb)
                                 from profiles p1 join profiles p2 on right(p2.phone, 9) = right(p1.phone, 9) and p2.id <> p1.id
                                 where p1.id = v.provider_id),
    'previous', (select coalesce(jsonb_agg(jsonb_build_object('status', v3.status, 'rejection_reason', v3.rejection_reason,
                    'created_at', v3.created_at) order by v3.created_at desc), '[]'::jsonb)
                 from verifications v3 where v3.provider_id = v.provider_id and v3.id <> v.id));
end $$;

create or replace function public.admin_review_verification(p_verification uuid, p_approve boolean, p_badge text, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v verifications;
begin
  perform require_admin();
  select * into v from verifications where id = p_verification for update;
  if not found or v.status <> 'pending' then perform fail('This verification is not pending'); end if;

  if p_approve then
    if p_badge not in ('standard','certified') then perform fail('Choose a badge'); end if;
    if p_badge = 'certified' and v.trade_certificate_path is null then perform fail('Certified badge needs a trade certificate'); end if;
    update verifications set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now() where id = v.id;
    update provider_profiles set verification_status = 'approved', trust_badge = p_badge where user_id = v.provider_id;
    perform notify(v.provider_id, 'verification_approved', 'You are verified!',
      'You can now go online and receive job offers.', '/pro');
  else
    if char_length(trim(coalesce(p_reason, ''))) < 5 then perform fail('Give a reason for rejecting'); end if;
    update verifications set status = 'rejected', rejection_reason = trim(p_reason), reviewed_by = auth.uid(), reviewed_at = now()
      where id = v.id;
    update provider_profiles set verification_status = 'rejected' where user_id = v.provider_id;
    perform notify(v.provider_id, 'verification_rejected', 'Verification not approved', trim(p_reason), '/pro/onboarding');
  end if;
  perform log_admin(case when p_approve then 'approve_verification' else 'reject_verification' end,
                    'verification', v.id::text, jsonb_build_object('badge', p_badge, 'reason', p_reason, 'provider_id', v.provider_id));
end $$;

create or replace function public.admin_review_skill(p_provider uuid, p_category uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
  perform require_admin();
  select name into v_name from service_categories where id = p_category;
  if p_approve then
    update provider_skills set approved = true where provider_id = p_provider and category_id = p_category;
    perform notify(p_provider, 'skill_approved', v_name || ' skill approved', null, '/pro/profile');
  else
    delete from provider_skills where provider_id = p_provider and category_id = p_category and not approved;
    perform notify(p_provider, 'skill_rejected', v_name || ' skill not approved',
      'Contact support if you think this is a mistake.', '/pro/profile');
  end if;
  perform log_admin(case when p_approve then 'approve_skill' else 'reject_skill' end, 'provider_skill',
                    p_provider::text, jsonb_build_object('category_id', p_category));
end $$;

create or replace function public.admin_set_account_status(p_user uuid, p_status text, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform require_admin();
  if p_user = auth.uid() then perform fail('You cannot change your own status'); end if;
  if p_status not in ('active','suspended','deactivated') then perform fail('Invalid status'); end if;
  if char_length(trim(coalesce(p_reason, ''))) < 3 then perform fail('Give a reason'); end if;
  update profiles set account_status = p_status, status_reason = trim(p_reason) where id = p_user;
  if not found then perform fail('User not found'); end if;
  perform notify(p_user, case when p_status = 'active' then 'account_reactivated' else 'account_suspended' end,
    case when p_status = 'active' then 'Your account is active again' else 'Your account has been ' || p_status end,
    trim(p_reason), null);
  perform log_admin('set_account_status', 'profile', p_user::text, jsonb_build_object('status', p_status, 'reason', p_reason));
end $$;

create or replace function public.admin_list_users(p_role text default null, p_search text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform require_admin();
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', p.id, 'role', p.role, 'full_name', p.full_name, 'phone', p.phone, 'email', u.email,
      'account_status', p.account_status, 'status_reason', p.status_reason, 'created_at', p.created_at,
      'verification_status', pp.verification_status, 'trust_badge', pp.trust_badge, 'strike_count', pp.strike_count,
      'rating_avg', coalesce(pp.rating_avg, cp.rating_avg), 'completed_jobs', pp.completed_jobs,
      'commission_owed', pp.commission_owed, 'community', coalesce(pp.community, cp.community)) order by p.created_at desc)
    from profiles p join auth.users u on u.id = p.id
    left join provider_profiles pp on pp.user_id = p.id
    left join customer_profiles cp on cp.user_id = p.id
    where (p_role is null or p.role = p_role)
      and (p_search is null or p.full_name ilike '%' || p_search || '%' or p.phone like '%' || p_search || '%'
           or u.email ilike '%' || p_search || '%')), '[]'::jsonb);
end $$;

create or replace function public.admin_bookings(p_status text default null, p_category uuid default null,
                                                 p_from date default null, p_to date default null, p_search text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform require_admin();
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', b.id, 'status', b.status, 'created_at', b.created_at, 'category', c.name, 'callout_fee', b.callout_fee,
      'customer_name', cu.full_name, 'provider_name', pr.full_name, 'area', r.area,
      'total', (select total from quotes q where q.booking_id = b.id and q.status = 'accepted'),
      'paid', (select coalesce(sum(amount), 0) from payments p where p.booking_id = b.id)) order by b.created_at desc)
    from bookings b join service_requests r on r.id = b.request_id
    join service_categories c on c.id = r.category_id
    join profiles cu on cu.id = b.customer_id join profiles pr on pr.id = b.provider_id
    where (p_status is null or b.status = p_status)
      and (p_category is null or r.category_id = p_category)
      and (p_from is null or b.created_at >= p_from)
      and (p_to is null or b.created_at < p_to + 1)
      and (p_search is null or cu.full_name ilike '%' || p_search || '%' or pr.full_name ilike '%' || p_search || '%'
           or b.id::text like p_search || '%' or r.area ilike '%' || p_search || '%')
    limit 500), '[]'::jsonb);
end $$;

create or replace function public.admin_reports()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform require_admin();
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', pr.id, 'booking_id', pr.booking_id, 'description', pr.description, 'status', pr.status,
      'resolution_note', pr.resolution_note, 'resolved_at', pr.resolved_at, 'created_at', pr.created_at,
      'reporter_name', p.full_name, 'booking_status', b.status) order by pr.status, pr.created_at desc)
    from problem_reports pr join profiles p on p.id = pr.reporter_id join bookings b on b.id = pr.booking_id), '[]'::jsonb);
end $$;

create or replace function public.admin_resolve_report(p_report uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare v problem_reports;
begin
  perform require_admin();
  if char_length(trim(coalesce(p_note, ''))) < 3 then perform fail('Add a resolution note'); end if;
  update problem_reports set status = 'resolved', resolution_note = trim(p_note), resolved_by = auth.uid(), resolved_at = now()
    where id = p_report and status = 'open' returning * into v;
  if not found then perform fail('Report not found or already resolved'); end if;
  perform notify(v.reporter_id, 'report_resolved', 'Your problem report was resolved', trim(p_note), '/app/bookings/' || v.booking_id);
  perform log_admin('resolve_report', 'problem_report', p_report::text, jsonb_build_object('note', p_note));
end $$;

-- =====================================================================
-- SCHEDULED JOBS (run every minute by pg_cron)
-- =====================================================================
create or replace function public.expire_offers()
returns int language plpgsql security definer set search_path = public as $$
declare o record; v_n int := 0;
begin
  for o in select * from job_offers where response = 'pending' and expires_at <= now() for update skip locked loop
    update job_offers set response = 'timed_out', responded_at = now() where id = o.id;
    perform notify(o.provider_id, 'offer_timed_out', 'Offer expired', 'You did not respond in time.', '/pro');
    perform send_next_offer(o.request_id);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

create or replace function public.auto_confirm_bookings()
returns int language plpgsql security definer set search_path = public as $$
declare b record; v_n int := 0;
begin
  for b in select * from bookings where status = 'completed' and completed_at < now() - interval '24 hours' for update skip locked loop
    update bookings set status = 'confirmed', confirmed_at = now() where id = b.id;
    perform notify(b.provider_id, 'job_confirmed', 'Job confirmed automatically',
      'Collect the payment in cash and record it.', '/pro/jobs/' || b.id);
    perform notify(b.customer_id, 'job_confirmed', 'Job confirmed automatically',
      'We confirmed the job after 24 hours. Please pay your provider in cash.', '/app/bookings/' || b.id);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

create or replace function public.warn_late_bookings()
returns int language plpgsql security definer set search_path = public as $$
declare b record; v_n int := 0;
begin
  for b in
    select bk.id, bk.customer_id, bk.provider_id from bookings bk join service_requests r on r.id = bk.request_id
    where bk.status = 'booked' and bk.late_warned_at is null
      and greatest(coalesce(r.preferred_at, bk.created_at), bk.created_at) < now() - interval '30 minutes'
  loop
    update bookings set late_warned_at = now() where id = b.id;
    perform notify(b.customer_id, 'provider_late', 'Your provider has not set off yet',
      'Send them a message, or cancel for free since they are not on the way.', '/app/bookings/' || b.id);
    perform notify(b.provider_id, 'provider_late', 'Customer is waiting',
      'Tap "I''m on my way" when you set off.', '/pro/jobs/' || b.id);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

create or replace function public.run_scheduled_jobs()
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  return jsonb_build_object('expired_offers', expire_offers(),
                            'auto_confirmed', auto_confirm_bookings(),
                            'late_warnings', warn_late_bookings());
end $$;

-- =====================================================================
-- Function privileges: only the client RPCs are callable
-- =====================================================================
revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function public.phone_available(text) to anon, authenticated;
grant execute on function public.normalize_phone(text) to anon, authenticated;
-- used inside RLS policies
grant execute on function public.is_admin(), public.my_role(), public.is_booking_party(uuid),
                          public.can_view_request(uuid) to authenticated;
-- customer
grant execute on function public.create_request(uuid, text, text, text, text, double precision, double precision, text),
                          public.get_shortlist(uuid), public.choose_provider(uuid, uuid), public.cancel_request(uuid),
                          public.retry_request(uuid), public.respond_quote(uuid, boolean), public.confirm_booking(uuid),
                          public.customer_cancel_booking(uuid, text), public.report_problem(uuid, text),
                          public.my_requests(), public.provider_public(uuid[]) to authenticated;
-- provider
grant execute on function public.get_my_offers(), public.accept_offer(uuid), public.decline_offer(uuid),
                          public.provider_advance_booking(uuid, text), public.submit_quote(uuid, text, numeric, numeric),
                          public.record_payment(uuid), public.provider_cancel_booking(uuid, text), public.provider_jobs(),
                          public.provider_earnings(), public.submit_verification(text, text, text, boolean, text, text, text)
                          to authenticated;
-- shared
grant execute on function public.booking_detail(uuid), public.submit_review(uuid, int, text),
                          public.my_conversations() to authenticated;
-- admin (each checks is_admin internally)
grant execute on function public.admin_overview(), public.admin_verification_queue(), public.admin_verification_detail(uuid),
                          public.admin_review_verification(uuid, boolean, text, text), public.admin_review_skill(uuid, uuid, boolean),
                          public.admin_set_account_status(uuid, text, text), public.admin_list_users(text, text),
                          public.admin_bookings(text, uuid, date, date, text), public.admin_reports(),
                          public.admin_resolve_report(uuid, text) to authenticated;

-- Admin-only wrapper to inspect ranking for a request
create or replace function public.rank_providers_checked(p_request uuid)
returns table (provider_id uuid, score numeric, distance_km numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  perform require_admin();
  return query select * from rank_providers(p_request, 0);
end $$;
revoke execute on function public.rank_providers_checked(uuid) from public, anon;
grant execute on function public.rank_providers_checked(uuid) to authenticated;
