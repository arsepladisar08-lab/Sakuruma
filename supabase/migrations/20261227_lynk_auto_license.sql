-- Migrasi v3.1.14: Otomatisasi Lisensi Berbayar Sakuruma via Webhook Lynk.id (by Email)
-- Jalankan file ini di Supabase Dashboard -> SQL Editor

create table if not exists public.pending_email_licenses (
  id uuid primary key default gen_random_uuid(),
  buyer_email text not null,
  buyer_name text,
  lynk_ref_id text unique not null,
  license_tier text not null default 'LIFETIME_SERUMAH',
  amount_idr numeric default 0,
  status text not null default 'PENDING' check (status in ('PENDING', 'ACTIVATED', 'REVOKED')),
  activated_family_id uuid,
  activated_at timestamptz,
  raw_event jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_pending_email_licenses_email
  on public.pending_email_licenses (lower(buyer_email), status);

alter table public.pending_email_licenses enable row level security;

-- Hanya service_role (Edge Function lynk-webhook) yang boleh menulis/membaca langsung
drop policy if exists "service_role_all_pending_email_licenses" on public.pending_email_licenses;
create policy "service_role_all_pending_email_licenses"
  on public.pending_email_licenses
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

-- RPC 1: Aktivasi langsung oleh webhook saat email pembeli sudah terdaftar di Sakuruma
create or replace function public.activate_lifetime_license_by_email(
  p_email text,
  p_tier text default 'LIFETIME_SERUMAH',
  p_ref_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_family_id uuid;
  v_clean_email text := lower(trim(coalesce(p_email, '')));
begin
  if v_clean_email = '' then
    return jsonb_build_object('activated', false, 'reason', 'empty_email');
  end if;

  select fm.family_id
    into v_family_id
  from public.family_members fm
  join auth.users u on u.id = fm.user_id
  where lower(u.email) = v_clean_email
  order by fm.created_at asc
  limit 1;

  if v_family_id is null then
    return jsonb_build_object('activated', false, 'reason', 'user_not_registered_yet');
  end if;

  update public.families
     set license_tier = coalesce(nullif(p_tier, ''), 'LIFETIME_SERUMAH'),
         updated_at = now()
   where id = v_family_id;

  update public.pending_email_licenses
     set status = 'ACTIVATED',
         activated_family_id = v_family_id,
         activated_at = now()
   where lower(buyer_email) = v_clean_email
     and status = 'PENDING'
     and (p_ref_id is null or lynk_ref_id = p_ref_id);

  return jsonb_build_object('activated', true, 'family_id', v_family_id, 'tier', p_tier);
end;
$$;

-- Trigger otomatis: jika user membeli di Lynk.id LEBIH DULU baru mendaftar di Sakuruma,
-- begitu baris family_members terbentuk, lisensi berbayar otomatis aktif tanpa input kode!
create or replace function public.trg_claim_pending_lynk_license()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_tier text;
begin
  select lower(email) into v_email from auth.users where id = new.user_id;
  if v_email is null then
    return new;
  end if;

  select license_tier
    into v_tier
  from public.pending_email_licenses
  where lower(buyer_email) = v_email
    and status = 'PENDING'
  order by created_at desc
  limit 1;

  if v_tier is not null then
    update public.families
       set license_tier = v_tier,
           updated_at = now()
     where id = new.family_id;

    update public.pending_email_licenses
       set status = 'ACTIVATED',
           activated_family_id = new.family_id,
           activated_at = now()
     where lower(buyer_email) = v_email
       and status = 'PENDING';
  end if;

  return new;
end;
$$;

drop trigger if exists after_family_member_claim_lynk_license on public.family_members;
create trigger after_family_member_claim_lynk_license
  after insert on public.family_members
  for each row
  execute function public.trg_claim_pending_lynk_license();
