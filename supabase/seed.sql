-- =====================================================================
-- BOAFO DEMO DATA  –  NOT FOR PRODUCTION
-- Every demo account uses an @demo.boafo.app email address.
-- Remove everything with:  supabase/delete_demo_data.sql
-- Demo password for every account:  BoafoDemo2026!
-- =====================================================================

create or replace function pg_temp.demo_user(p_id uuid, p_email text, p_name text, p_phone text, p_role text)
returns void language plpgsql as $$
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated', p_email,
          crypt('BoafoDemo2026!', gen_salt('bf')), now(),
          '{"provider":"email","providers":["email"]}',
          jsonb_build_object('full_name', p_name, 'phone', p_phone, 'role', p_role),
          now(), now(), '', '', '', '')
  on conflict (id) do nothing;
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), p_id, p_id::text,
          jsonb_build_object('sub', p_id::text, 'email', p_email, 'email_verified', true),
          'email', now(), now(), now())
  on conflict do nothing;
end $$;

-- ---------------- Admin ----------------
select pg_temp.demo_user('a0000000-0000-4000-8000-000000000001', 'admin@demo.boafo.app', 'Esi Admin', '0200000001', 'customer');
update public.profiles set role = 'admin' where id = 'a0000000-0000-4000-8000-000000000001';
delete from public.customer_profiles where user_id = 'a0000000-0000-4000-8000-000000000001';

-- ---------------- Customers ----------------
select pg_temp.demo_user('c0000000-0000-4000-8000-000000000001', 'ama@demo.boafo.app',   'Ama Mensah',   '0241000001', 'customer');
select pg_temp.demo_user('c0000000-0000-4000-8000-000000000002', 'kwame@demo.boafo.app', 'Kwame Asante', '0241000002', 'customer');
update public.customer_profiles set home_address = 'House 14, Lashibi Close', community = 'Tema Community 5',
       latitude = 5.6457, longitude = -0.0109, rating_avg = 4.80, rating_count = 5
 where user_id = 'c0000000-0000-4000-8000-000000000001';
update public.customer_profiles set home_address = '7 Mensah Wood Street', community = 'East Legon',
       latitude = 5.6366, longitude = -0.1615, rating_avg = 4.60, rating_count = 3
 where user_id = 'c0000000-0000-4000-8000-000000000002';

-- ---------------- Providers ----------------
create temp table demo_providers (id uuid, email text, name text, phone text, business text, bio text, years int,
  address text, community text, lat double precision, lng double precision, radius int, badge text,
  rating numeric, rating_count int, jobs int, card text, skills text[]);

insert into demo_providers values
 ('b0000000-0000-4000-8000-000000000001','kofi@demo.boafo.app','Kofi Boateng','0241100001','Boateng Plumbing Works',
  'Licensed plumber. Leaks, burst pipes, water heaters and polytanks.',12,'Near Tema Station','Tema Community 1',5.6698,-0.0166,15,'certified',4.80,32,41,'GHA-700000001-1',array['plumbing','general-maintenance']),
 ('b0000000-0000-4000-8000-000000000002','yaw@demo.boafo.app','Yaw Owusu','0241100002','Owusu Electricals',
  'Electrician for homes and estates. Fault finding, rewiring, prepaid meters.',9,'Spintex Road, Baatsona','Spintex',5.6372,-0.1003,20,'certified',4.60,21,28,'GHA-700000002-2',array['electrical']),
 ('b0000000-0000-4000-8000-000000000003','akosua@demo.boafo.app','Akosua Darko',  '0241100003',null,
  'Careful, thorough home cleaning. I bring my own supplies.',6,'Madina Zongo Junction','Madina',5.6685,-0.1658,12,'standard',4.90,45,60,'GHA-700000003-3',array['cleaning']),
 ('b0000000-0000-4000-8000-000000000004','kwabena@demo.boafo.app','Kwabena Adjei','0241100004','KA Cool Repairs',
  'Fridges, freezers, ACs and washing machines. Genuine parts.',8,'Oxford Street','Osu',5.5560,-0.1820,20,'certified',4.50,18,22,'GHA-700000004-4',array['appliance-repair']),
 ('b0000000-0000-4000-8000-000000000005','efua@demo.boafo.app','Efua Ansah','0241100005',null,
  'Interior and exterior painting with clean finishes.',7,'Sakumono Estates','Sakumono',5.6197,-0.0547,20,'standard',4.70,12,15,'GHA-700000005-5',array['painting']),
 ('b0000000-0000-4000-8000-000000000006','kojo@demo.boafo.app','Kojo Appiah','0241100006','Appiah Woodworks',
  'Doors, kitchen cabinets and furniture repairs.',15,'Adenta Barrier','Adenta',5.7053,-0.1666,18,'standard',4.40,9,11,'GHA-700000006-6',array['carpentry','general-maintenance']),
 ('b0000000-0000-4000-8000-000000000007','abena@demo.boafo.app','Abena Osei','0241100007',null,
  'Gardening and compound cleaning. Weekly or one-off.',4,'Teshie Nungua Estates','Teshie',5.5833,-0.1000,15,'standard',4.30,6,8,'GHA-700000007-7',array['gardening','cleaning']),
 ('b0000000-0000-4000-8000-000000000008','nana@demo.boafo.app','Nana Agyeman','0241100008','Agyeman Home Services',
  'Handyman and plumber covering Accra and Tema.',10,'Airport Residential Area','Airport Residential',5.6037,-0.1780,25,'certified',4.60,27,35,'GHA-700000008-8',array['general-maintenance','plumbing']);

select count(pg_temp.demo_user(id, email, name, phone, 'provider')) from demo_providers;

update public.provider_profiles pp set business_name = d.business, bio = d.bio, years_experience = d.years,
       base_address = d.address, community = d.community, latitude = d.lat, longitude = d.lng,
       service_radius_km = d.radius, rating_avg = d.rating, rating_count = d.rating_count, completed_jobs = d.jobs
from demo_providers d where pp.user_id = d.id;

insert into public.provider_skills (provider_id, category_id, years_in_skill, approved)
select d.id, c.id, least(d.years, 10), true
from demo_providers d cross join lateral unnest(d.skills) s(slug) join public.service_categories c on c.slug = s.slug
on conflict do nothing;

-- Mon–Sat, 08:00–18:00
insert into public.availability_slots (provider_id, day_of_week, start_time, end_time)
select d.id, dow, '08:00', '18:00' from demo_providers d cross join generate_series(1, 6) dow;

insert into public.verifications (provider_id, ghana_card_number, ghana_card_image_path, selfie_image_path, selfie_consent_at,
                                  proof_of_address_path, trade_certificate_path, reference_letter_path, status,
                                  reviewed_by, reviewed_at)
select d.id, d.card, d.id || '/demo-ghana-card.jpg', d.id || '/demo-selfie.jpg', now(), d.id || '/demo-address.jpg',
       case when d.badge = 'certified' then d.id || '/demo-certificate.jpg' end,
       case when d.badge = 'standard' then d.id || '/demo-reference.jpg' end,
       'approved', 'a0000000-0000-4000-8000-000000000001', now()
from demo_providers d;

-- Approve and put online last (skills must exist first)
update public.provider_profiles pp set verification_status = 'approved', trust_badge = d.badge, is_online = true
from demo_providers d where pp.user_id = d.id;
