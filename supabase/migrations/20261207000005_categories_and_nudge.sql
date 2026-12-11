-- =====================================================================
-- Boafo – launch categories (real configuration, not demo data)
-- =====================================================================
insert into public.service_categories (slug, name, description, icon, callout_fee, estimate_min, estimate_max, requires_certificate, sort_order) values
  ('plumbing',            'Plumbing',            'Leaks, blocked drains, taps, toilets, water heaters and pumps', 'droplets',  60, 150,  600, true,  10),
  ('electrical',          'Electrical',          'Faults, sockets, wiring, lighting, breakers and meters',        'zap',       70, 150,  800, true,  20),
  ('cleaning',            'Cleaning',            'Home, deep, post-construction and move-in cleaning',            'sparkles',  50, 100,  400, false, 30),
  ('appliance-repair',    'Appliance repair',    'Fridges, freezers, washing machines, ACs and cookers',          'refrigerator', 70, 150, 700, true, 40),
  ('painting',            'Painting',            'Interior and exterior painting, touch-ups and finishes',        'paintbrush',60, 300, 2000, false, 50),
  ('carpentry',           'Carpentry',           'Doors, cabinets, furniture repair, roofing woodwork',           'hammer',    60, 150,  900, false, 60),
  ('gardening',           'Gardening',           'Lawn care, hedge trimming, planting and compound clearing',     'flower-2',  50, 100,  350, false, 70),
  ('general-maintenance', 'General maintenance', 'Small repairs, fittings, mounting and odd jobs around the home','wrench',    50, 100,  500, false, 80)
on conflict (slug) do nothing;

-- =====================================================================
-- nudge_request: lets the waiting screen move on the instant a 5-minute
-- offer runs out, instead of waiting up to a minute for pg_cron.
-- Safe to call any time; it only acts on offers that really expired.
-- =====================================================================
create or replace function public.nudge_request(p_request uuid)
returns void language plpgsql security definer set search_path = public as $$
declare o record;
begin
  if not exists (select 1 from service_requests where id = p_request and customer_id = auth.uid()) then
    raise exception 'Request not found' using errcode = '42501';
  end if;
  for o in select * from job_offers where request_id = p_request and response = 'pending' and expires_at <= now()
           for update skip locked loop
    update job_offers set response = 'timed_out', responded_at = now() where id = o.id;
    perform notify(o.provider_id, 'offer_timed_out', 'Offer expired', 'You did not respond in time.', '/pro');
    perform send_next_offer(o.request_id);
  end loop;
end $$;
revoke execute on function public.nudge_request(uuid) from public, anon;
grant execute on function public.nudge_request(uuid) to authenticated;
