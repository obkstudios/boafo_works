-- Removes ALL Boafo demo data (accounts with @demo.boafo.app emails) and everything they created.
-- Run in the Supabase SQL editor. Categories are kept.
begin;
create temp table demo_ids as select id from auth.users where email like '%@demo.boafo.app';

delete from public.messages            where booking_id in (select id from public.bookings where customer_id in (select id from demo_ids) or provider_id in (select id from demo_ids));
delete from public.reviews             where booking_id in (select id from public.bookings where customer_id in (select id from demo_ids) or provider_id in (select id from demo_ids));
delete from public.payments            where booking_id in (select id from public.bookings where customer_id in (select id from demo_ids) or provider_id in (select id from demo_ids));
delete from public.problem_reports     where booking_id in (select id from public.bookings where customer_id in (select id from demo_ids) or provider_id in (select id from demo_ids));
delete from public.provider_strikes    where provider_id in (select id from demo_ids);
delete from public.bookings            where customer_id in (select id from demo_ids) or provider_id in (select id from demo_ids);
delete from public.job_offers          where provider_id in (select id from demo_ids)
                                          or request_id in (select id from public.service_requests where customer_id in (select id from demo_ids));
delete from public.request_candidates  where provider_id in (select id from demo_ids);
delete from public.service_requests    where customer_id in (select id from demo_ids);
update public.verifications set reviewed_by = null where reviewed_by in (select id from demo_ids);
delete from public.admin_actions       where admin_id in (select id from demo_ids);
delete from auth.users                 where id in (select id from demo_ids);   -- cascades to profiles and the rest
commit;
