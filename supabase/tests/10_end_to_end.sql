-- End-to-end tests of business rules and RLS, acting as real users via role + JWT claim.
\set ON_ERROR_STOP 1
\set admin  'a0000000-0000-4000-8000-000000000001'
\set ama    'c0000000-0000-4000-8000-000000000001'
\set kwame  'c0000000-0000-4000-8000-000000000002'
\set kofi   'b0000000-0000-4000-8000-000000000001'
\set yaw    'b0000000-0000-4000-8000-000000000002'
\set akosua 'b0000000-0000-4000-8000-000000000003'
\set kojo   'b0000000-0000-4000-8000-000000000006'
\set nana   'b0000000-0000-4000-8000-000000000008'

create function public.t_expect_error(p_sql text, p_pattern text) returns void language plpgsql as $$
begin
  begin execute p_sql;
  exception when others then
    if sqlerrm !~* p_pattern then raise exception 'Expected error ~ "%", got "%" for: %', p_pattern, sqlerrm, p_sql; end if;
    return;
  end;
  raise exception 'Expected an error ~ "%" but succeeded: %', p_pattern, p_sql;
end $$;
create function public.t_assert(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if not coalesce(p_ok, false) then raise exception 'ASSERT FAILED: %', p_msg; end if; end $$;
grant execute on function public.t_expect_error(text, text), public.t_assert(boolean, text) to authenticated;

create or replace function pg_temp.act_as(p uuid) returns void language sql as $$ select set_config('request.jwt.claim.sub', p::text, false) $$;

-- ===================== 1. Matching + RLS on contact details =====================
select pg_temp.act_as(:'ama'); set role authenticated;
select create_request((select id from service_categories where slug='plumbing'),
  'Kitchen sink pipe is leaking under the cabinet', 'Tightened the joint', 'House 14, Lashibi Close', 'Tema Community 5',
  5.6457, -0.0109, 'As soon as possible') as req1 \gset
select t_assert((select count(*) from request_candidates where request_id = :'req1') = 2, 'two plumbers in range (Kofi, Nana)');
select t_assert((select provider_id from request_candidates where request_id = :'req1' and rank = 1) = :'kofi', 'Kofi ranked first (closest)');
select t_assert((select count(*) from profiles) = 1, 'customer sees only own profile');
select t_assert((select count(*) from provider_profiles) = 0, 'customer cannot read provider_profiles directly');
select t_assert(not (get_shortlist(:'req1')::text ~ 'phone|\+233'), 'shortlist exposes no phone numbers');
select t_expect_error($$select * from rank_providers('00000000-0000-0000-0000-000000000000'::uuid, 0)$$, 'permission denied');
select t_expect_error($$update profiles set role = 'admin'$$, 'permission denied');
select t_expect_error($$update profiles set account_status = 'active'$$, 'permission denied');
select choose_provider(:'req1', :'kofi');
select t_expect_error(format('select choose_provider(%L, %L)', :'req1', :'nana'), 'already in progress');

-- Provider sees the offer but NOT the exact address
select pg_temp.act_as(:'kofi');
select t_assert(jsonb_array_length(get_my_offers()) = 1, 'Kofi has one offer');
select t_assert(not (get_my_offers()::text ~* 'lashibi|"address"|latitude'), 'offer hides the exact address');
select t_assert((select count(*) from service_requests) = 0, 'provider cannot select request before accepting');
select t_assert((select count(*) from customer_profiles) = 0, 'provider cannot read customer profiles');

-- ===================== 2. Timeout → next provider → widen → expire =====================
reset role;
update job_offers set expires_at = now() - interval '1 second' where request_id = :'req1' and response = 'pending';
select t_assert(expire_offers() = 1, 'one offer expired');
select t_assert((select provider_id from job_offers where request_id = :'req1' and response = 'pending') = :'nana', 'moved to Nana automatically');
select pg_temp.act_as(:'nana'); set role authenticated;
select decline_offer((select id from job_offers where request_id = :'req1' and response = 'pending'));
reset role;
select t_assert((select status from service_requests where id = :'req1') = 'expired', 'expired after 3 rounds with nobody left');
select t_assert((select match_round from service_requests where id = :'req1') = 3, 'widened to round 3');
select t_assert(exists (select 1 from notifications where user_id = :'ama' and type = 'no_provider'), 'customer told nobody found');

-- ===================== 3. Retry and the full happy path =====================
select pg_temp.act_as(:'ama'); set role authenticated;
select t_assert(retry_request(:'req1') = 2, 'retry rebuilds shortlist');
select choose_provider(:'req1', :'kofi');
select pg_temp.act_as(:'kofi');
select accept_offer((select id from job_offers where request_id = :'req1' and response = 'pending')) as b1 \gset
select t_assert((select count(*) from service_requests where id = :'req1') = 1, 'provider sees request (address) after accepting');
select t_expect_error(format('select provider_advance_booking(%L, %L)', :'b1', 'in_progress'), 'Cannot move');
select provider_advance_booking(:'b1', 'en_route');
select provider_advance_booking(:'b1', 'inspecting');
select submit_quote(:'b1', 'Worn compression joint and cracked trap', 200, 100) as q1 \gset
select t_assert((select total from quotes where id = :'q1') = 360, 'quote total includes call-out fee (200+100+60)');
select t_expect_error(format('select respond_quote(%L, true)', :'q1'), 'not found');  -- provider cannot accept own quote

select pg_temp.act_as(:'ama');
select respond_quote(:'q1', true);
select pg_temp.act_as(:'kofi');
select provider_advance_booking(:'b1', 'in_progress');
-- Job bigger than expected → revised quote, work blocked until accepted
select submit_quote(:'b1', 'Also need to replace the waste pipe', 300, 180) as q2 \gset
select t_assert((select status from quotes where id = :'q1') = 'superseded', 'old quote superseded');
select t_expect_error(format('select provider_advance_booking(%L, %L)', :'b1', 'completed'), 'Cannot move');
select pg_temp.act_as(:'ama');
select respond_quote(:'q2', true);
select pg_temp.act_as(:'kofi');
select provider_advance_booking(:'b1', 'in_progress');
select provider_advance_booking(:'b1', 'completed');
select t_expect_error(format('select record_payment(%L)', :'b1'), 'no payment to record');
select pg_temp.act_as(:'ama');
select confirm_booking(:'b1');
select t_expect_error(format('select submit_review(%L, 5, null)', :'b1'), 'after payment');
select pg_temp.act_as(:'kofi');
select record_payment(:'b1');
select t_assert((select status from bookings where id = :'b1') = 'closed', 'booking closed after payment');
select t_assert((select amount from payments where booking_id = :'b1') = 540, 'final payment = revised total 540');
select t_assert((select commission_owed from provider_profiles where user_id = :'kofi') = 54, '10% commission owed');
select submit_review(:'b1', 5, 'Polite customer');
select pg_temp.act_as(:'ama');
select submit_review(:'b1', 4, 'Good work, fair price');
select t_expect_error(format('select submit_review(%L, 5, null)', :'b1'), 'already reviewed');
insert into favourite_providers (customer_id, provider_id) values (:'ama', :'kofi');
select t_assert((select count(*) from booking_status_history where booking_id = :'b1') = 13, 'every status change recorded (13 incl. revision)');
select t_assert((booking_detail(:'b1')->'provider'->>'full_name') = 'Kofi Boateng', 'booking detail includes provider card');
reset role;
select t_assert((select rating_count from provider_profiles where user_id = :'kofi') = 1
                and (select rating_avg from provider_profiles where user_id = :'kofi') = 4, 'rating recalculated by trigger');
select t_assert((select completed_jobs from provider_profiles where user_id = :'kofi') = 42, 'completed jobs incremented');

-- ===================== 4. Messaging is private to the two parties =====================
select pg_temp.act_as(:'ama'); set role authenticated;
insert into messages (booking_id, sender_id, content) values (:'b1', :'ama', 'Thank you!');
select pg_temp.act_as(:'kwame');
select t_assert((select count(*) from messages) = 0, 'other customer cannot read messages');
select t_assert((select count(*) from bookings) = 0, 'other customer cannot read bookings');
select t_expect_error(format($$insert into messages (booking_id, sender_id, content) values (%L, %L, 'hi')$$, :'b1', :'kwame'), 'row-level security');
select t_expect_error(format('select booking_detail(%L)', :'b1'), 'not found');

-- ===================== 5. Decline quote → call-out fee only =====================
select create_request((select id from service_categories where slug='electrical'), 'Sockets in the living room have no power',
  null, '7 Mensah Wood Street', 'East Legon', 5.6366, -0.1615, 'Today') as req2 \gset
select choose_provider(:'req2', :'yaw');
select pg_temp.act_as(:'yaw');
select accept_offer((select id from job_offers where request_id = :'req2' and response = 'pending')) as b2 \gset
select provider_advance_booking(:'b2', 'en_route');
select provider_advance_booking(:'b2', 'inspecting');
select submit_quote(:'b2', 'Burnt breaker, needs full DB upgrade', 900, 1500) as q3 \gset
select pg_temp.act_as(:'kwame');
select respond_quote(:'q3', false);
select pg_temp.act_as(:'yaw');
select record_payment(:'b2');
select t_assert((select amount from payments where booking_id = :'b2') = 70
                and (select payment_type from payments where booking_id = :'b2') = 'callout_fee', 'declined quote → call-out fee 70 only');

-- ===================== 6. Customer cancel: free before en route, fee after =====================
select pg_temp.act_as(:'kwame');
select create_request((select id from service_categories where slug='cleaning'), 'Deep clean of a three bedroom apartment',
  null, '7 Mensah Wood Street', 'East Legon', 5.6366, -0.1615, 'As soon as possible') as req3 \gset
select choose_provider(:'req3', :'akosua');
select pg_temp.act_as(:'akosua');
select accept_offer((select id from job_offers where request_id = :'req3' and response = 'pending')) as b3 \gset
select provider_advance_booking(:'b3', 'en_route');
select pg_temp.act_as(:'kwame');
select customer_cancel_booking(:'b3', 'Plans changed');
select pg_temp.act_as(:'akosua');
select t_assert((select callout_due from bookings where id = :'b3'), 'late cancel → call-out fee due');
select record_payment(:'b3');
select t_assert((select amount from payments where booking_id = :'b3') = 50, 'call-out fee 50 recorded');
select t_assert((select count(*) from service_requests where id = :'req3') = 0, 'cancelled booking hides address from provider');

-- ===================== 7. Provider cancel → strike + automatic rematch =====================
select pg_temp.act_as(:'kwame');
select create_request((select id from service_categories where slug='general-maintenance'), 'Mount a TV bracket and fix a loose door handle',
  null, '7 Mensah Wood Street', 'East Legon', 5.6366, -0.1615, 'As soon as possible') as req4 \gset
select choose_provider(:'req4', :'nana');
select pg_temp.act_as(:'nana');
select accept_offer((select id from job_offers where request_id = :'req4' and response = 'pending')) as b4 \gset
select provider_cancel_booking(:'b4', 'Vehicle broke down');
reset role;
select t_assert((select strike_count from provider_profiles where user_id = :'nana') = 1, 'strike added');
select t_assert((select status from service_requests where id = :'req4') = 'matching', 'request back to matching');
select t_assert((select provider_id from job_offers where request_id = :'req4' and response = 'pending') = :'kojo', 'auto-offered to next (Kojo)');
select t_assert(provider_distance_if_eligible(:'nana', :'req4', 10) is null, 'cancelling provider never re-offered');

-- ===================== 8. Admin-only functions, suspension =====================
select pg_temp.act_as(:'kwame'); set role authenticated;
select t_expect_error('select admin_overview()', 'Admins only');
select t_expect_error(format('select admin_set_account_status(%L, %L, %L)', :'kofi', 'suspended', 'test'), 'Admins only');
select pg_temp.act_as(:'admin');
select t_assert((admin_overview()->>'verified_providers')::int = 8, 'admin overview counts');
select t_assert((select count(*) from profiles) >= 11, 'admin reads all profiles');
select admin_set_account_status(:'kwame', 'suspended', 'Testing suspension');
select pg_temp.act_as(:'kwame');
select t_expect_error($$select create_request((select id from service_categories where slug='cleaning'), 'This should fail because suspended', null, 'x', 'y', 5.6, -0.16, 'Today')$$, 'suspended');
select pg_temp.act_as(:'admin');
select admin_set_account_status(:'kwame', 'active', 'Testing done');
select admin_set_account_status(:'yaw', 'suspended', 'Testing provider suspension');
reset role;
select t_assert(not (select is_online from provider_profiles where user_id = :'yaw'), 'suspended provider forced offline');
select pg_temp.act_as(:'yaw'); set role authenticated;
select t_expect_error($$update provider_profiles set is_online = true where user_id = auth.uid()$$, 'not active');
reset role;

-- ===================== 9. Storage policies =====================
select pg_temp.act_as(:'kofi'); set role authenticated;
insert into storage.objects (bucket_id, name) values ('verification-docs', :'kofi' || '/card.jpg');
select t_expect_error(format($$insert into storage.objects (bucket_id, name) values ('verification-docs', %L)$$, :'yaw' || '/card.jpg'), 'row-level security');
select pg_temp.act_as(:'yaw');
select t_assert((select count(*) from storage.objects where bucket_id = 'verification-docs') = 0, 'provider cannot read other provider docs');
select pg_temp.act_as(:'admin');
select t_assert((select count(*) from storage.objects where bucket_id = 'verification-docs') = 1, 'admin can read docs');
select pg_temp.act_as(:'ama');
select t_expect_error(format($$insert into storage.objects (bucket_id, name) values ('request-photos', %L)$$, :'req2' || '/x.jpg'), 'row-level security');
reset role;

-- ===================== 10. Sign-up trigger + provider onboarding =====================
select t_expect_error($$insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), 'x@test.com', '{"role":"customer","phone":"12345","full_name":"X"}')$$, 'Ghana number');
select t_expect_error($$insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), 'y@test.com', '{"role":"customer","phone":"024 100 0001","full_name":"Y"}')$$, 'already registered');
insert into auth.users (id, email, raw_user_meta_data) values ('d0000000-0000-4000-8000-000000000001', 'sneaky@test.com', '{"role":"admin","phone":"0551234567","full_name":"Sneaky"}');
select t_assert((select role from profiles where id = 'd0000000-0000-4000-8000-000000000001') = 'customer', 'cannot self-assign admin');
select t_assert((select phone from profiles where id = 'd0000000-0000-4000-8000-000000000001') = '+233551234567', 'phone normalised');

insert into auth.users (id, email, raw_user_meta_data) values ('d0000000-0000-4000-8000-000000000002', 'newpro@test.com', '{"role":"provider","phone":"+233201112223","full_name":"Fiifi Mensah"}');
select pg_temp.act_as('d0000000-0000-4000-8000-000000000002'); set role authenticated;
select t_expect_error($$update provider_profiles set is_online = true where user_id = auth.uid()$$, 'verification is approved');
select t_expect_error($$update provider_profiles set verification_status = 'approved'$$, 'permission denied');
update provider_profiles set bio = 'Plumber in Tema', years_experience = 5, base_address = 'Comm 2', community = 'Tema Community 2',
  latitude = 5.66, longitude = -0.01, service_radius_km = 10 where user_id = auth.uid();
insert into provider_skills (provider_id, category_id, years_in_skill) values (auth.uid(), (select id from service_categories where slug='plumbing'), 5);
insert into availability_slots (provider_id, day_of_week, start_time, end_time) values (auth.uid(), 1, '08:00', '17:00');
select t_expect_error($$select submit_verification('GHA-700000001-1', auth.uid() || '/a.jpg', auth.uid() || '/s.jpg', true, auth.uid() || '/p.jpg', null, auth.uid() || '/r.jpg')$$, 'already registered');
select t_expect_error($$select submit_verification('GHA-123456789-0', auth.uid() || '/a.jpg', auth.uid() || '/s.jpg', true, auth.uid() || '/p.jpg', null, auth.uid() || '/r.jpg')$$, 'trade certificate');
select t_expect_error($$select submit_verification('GHA-12345-0', auth.uid() || '/a.jpg', auth.uid() || '/s.jpg', true, auth.uid() || '/p.jpg', auth.uid() || '/c.jpg', null)$$, 'GHA-123456789-0');
select t_expect_error($$select submit_verification('GHA-123456789-0', 'someone-else/a.jpg', auth.uid() || '/s.jpg', true, auth.uid() || '/p.jpg', auth.uid() || '/c.jpg', null)$$, 'Invalid document');
select submit_verification('gha-123456789-0', auth.uid() || '/a.jpg', auth.uid() || '/s.jpg', true, auth.uid() || '/p.jpg', auth.uid() || '/c.jpg', null) as v1 \gset
select pg_temp.act_as(:'admin');
select t_assert(jsonb_array_length(admin_verification_queue()->'verifications') = 1, 'appears in admin queue');
select t_expect_error(format('select admin_review_verification(%L, false, null, %L)', :'v1', ''), 'reason');
select admin_review_verification(:'v1', true, 'certified', null);
select pg_temp.act_as('d0000000-0000-4000-8000-000000000002');
update provider_profiles set is_online = true where user_id = auth.uid();
select t_assert((select is_online from provider_profiles where user_id = auth.uid()), 'approved provider can go online');
-- Adding a regulated skill after approval needs review
select t_expect_error($$insert into provider_skills (provider_id, category_id, years_in_skill) values (auth.uid(), (select id from service_categories where slug='electrical'), 2)$$, 'trade certificate');
insert into provider_skills (provider_id, category_id, years_in_skill, certificate_path) values (auth.uid(), (select id from service_categories where slug='electrical'), 2, auth.uid() || '/elec.jpg');
select t_assert(not (select approved from provider_skills where provider_id = auth.uid() and category_id = (select id from service_categories where slug='electrical')), 'regulated skill pending review');
insert into provider_skills (provider_id, category_id, years_in_skill) values (auth.uid(), (select id from service_categories where slug='painting'), 1);
select t_assert((select approved from provider_skills where provider_id = auth.uid() and category_id = (select id from service_categories where slug='painting')), 'unregulated skill approved immediately');
reset role;

-- ===================== 11. Scheduled jobs =====================
select set_config('request.jwt.claim.sub', '', false);
update bookings set status = 'completed', completed_at = now() - interval '25 hours' where id = :'b4';
select t_assert((run_scheduled_jobs()->>'auto_confirmed')::int = 1, 'auto-confirm after 24h');
select t_assert((select count(*) from booking_status_history where booking_id = :'b4' and status = 'confirmed' and changed_by is null) = 1, 'system change logged');

-- ===================== 12. Smoke-test every read RPC =====================
select pg_temp.act_as(:'ama'); set role authenticated;
select t_assert(jsonb_array_length(my_requests()) = 1, 'my_requests');
select t_assert(jsonb_array_length(my_conversations()) = 1, 'my_conversations');
select t_assert(jsonb_array_length(get_shortlist(:'req1')->'candidates') >= 1, 'shortlist after booking');
select pg_temp.act_as(:'kofi');
select t_assert(jsonb_array_length(provider_jobs()) = 1, 'provider_jobs');
select t_assert((provider_earnings()->>'total_collected')::numeric = 540, 'earnings');
select pg_temp.act_as(:'admin');
select t_assert(jsonb_array_length(admin_list_users('provider', null)) = 9, 'admin users');
select t_assert(jsonb_array_length(admin_bookings(null, null, null, null, null)) = 4, 'admin bookings');
select t_assert(jsonb_array_length(admin_reports()) = 0, 'admin reports');
select admin_verification_detail(:'v1') is not null;
select t_assert((select count(*) from rank_providers_checked(:'req4')) >= 0, 'admin rank check');
select pg_temp.act_as(:'kwame');
select report_problem(:'b2', 'Provider left a mess behind') as rep \gset
select pg_temp.act_as(:'admin');
select admin_resolve_report(:'rep', 'Spoke to both parties');
reset role;

select 'ALL TESTS PASSED' as result;
