-- =====================================================================
-- Boafo – private storage buckets, realtime, scheduled jobs
-- =====================================================================

-- ---------------------------------------------------------------------
-- Storage (both buckets PRIVATE: files are served via short-lived signed URLs)
--   verification-docs/{provider_id}/{file}
--   request-photos/{request_id}/{file}
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('verification-docs', 'verification-docs', false, 5242880, array['image/jpeg','image/png']),
  ('request-photos',    'request-photos',    false, 5242880, array['image/jpeg','image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
                               allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.request_folder_viewable(p_folder text)
returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  if p_folder !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
  return can_view_request(p_folder::uuid);
end $$;

create or replace function public.request_folder_uploadable(p_folder text)
returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  if p_folder !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
  return exists (select 1 from service_requests r where r.id = p_folder::uuid and r.customer_id = auth.uid()
                 and r.status in ('open','matching','expired'));
end $$;

revoke execute on function public.request_folder_viewable(text), public.request_folder_uploadable(text) from public, anon;
grant execute on function public.request_folder_viewable(text), public.request_folder_uploadable(text) to authenticated;

create policy "boafo: providers upload own verification docs" on storage.objects for insert to authenticated
  with check (bucket_id = 'verification-docs'
              and (storage.foldername(name))[1] = auth.uid()::text
              and public.my_role() = 'provider');

create policy "boafo: owner or admin reads verification docs" on storage.objects for select to authenticated
  using (bucket_id = 'verification-docs'
         and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

create policy "boafo: customer uploads request photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'request-photos' and public.request_folder_uploadable((storage.foldername(name))[1]));

create policy "boafo: allowed users read request photos" on storage.objects for select to authenticated
  using (bucket_id = 'request-photos' and public.request_folder_viewable((storage.foldername(name))[1]));

-- request_photos rows must point inside the request's own folder
alter table public.request_photos add constraint request_photos_path_in_folder
  check (path like request_id::text || '/%');

-- ---------------------------------------------------------------------
-- Realtime (postgres_changes respects RLS)
-- ---------------------------------------------------------------------
alter publication supabase_realtime add table
  public.profiles, public.provider_profiles,
  public.notifications, public.job_offers, public.bookings, public.quotes, public.messages,
  public.service_requests, public.request_candidates, public.payments;

-- ---------------------------------------------------------------------
-- Scheduled jobs: every minute
--   expire offers → next provider → widen radius → expire request
--   auto-confirm completed bookings after 24 h
--   warn when a booking is still "booked" 30 min after the preferred time
-- ---------------------------------------------------------------------
create extension if not exists pg_cron;
select cron.schedule('boafo-every-minute', '* * * * *', $$select public.run_scheduled_jobs()$$);
