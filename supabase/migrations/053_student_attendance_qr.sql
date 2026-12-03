begin;

create table if not exists public.student_attendance_qr_cards (
  token uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  revoked_at timestamptz
);
-- Upgrade the original one-row-per-student patch while keeping every issued token.
alter table public.student_attendance_qr_cards add column if not exists revoked_at timestamptz;
do $upgrade$
declare
  old_primary_key text;
begin
  select constraint_name.conname into old_primary_key
  from pg_catalog.pg_constraint constraint_name
  join pg_catalog.pg_attribute column_name
    on column_name.attrelid = constraint_name.conrelid
    and column_name.attnum = constraint_name.conkey[1]
  where constraint_name.conrelid = 'public.student_attendance_qr_cards'::regclass
    and constraint_name.contype = 'p'
    and cardinality(constraint_name.conkey) = 1
    and column_name.attname = 'student_id';
  if old_primary_key is not null then
    execute format('alter table public.student_attendance_qr_cards drop constraint %I', old_primary_key);
    alter table public.student_attendance_qr_cards add primary key (token);
  end if;
end;
$upgrade$;

create unique index if not exists student_attendance_qr_cards_active_idx
  on public.student_attendance_qr_cards (student_id) where revoked_at is null;
create index if not exists student_attendance_qr_cards_student_idx
  on public.student_attendance_qr_cards (student_id);

alter table public.student_attendance_qr_cards enable row level security;
revoke all on public.student_attendance_qr_cards from public, anon, authenticated;

create or replace function public.issue_student_attendance_qr(target_student_id uuid)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  issued_token uuid;
begin
  -- Serialize rotations for the same student and prevent concurrent roster changes.
  perform 1
  from public.students s
  join public.profiles p on p.id = auth.uid()
    and p.organization_id = s.organization_id and p.school_id = s.school_id
  where s.id = target_student_id and s.status = 'ACTIVE'
    and s.deleted_at is null and s.archived_at is null
    and p.status = 'ACTIVE' and p.role = 'ADMIN'
    and public.can_manage_attendance_scope(s.organization_id, s.school_id, s.campus_id, s.class_name, s.section)
  for update of s;

  if not found then
    raise exception 'You cannot issue a card for this student.' using errcode = '42501';
  end if;

  update public.student_attendance_qr_cards
    set revoked_at = now()
    where student_id = target_student_id and revoked_at is null;
  insert into public.student_attendance_qr_cards (student_id) values (target_student_id)
    returning token into issued_token;
  return issued_token;
end;
$$;

-- Require a current teacher assignment even when the profile has another user_roles grant.
create or replace function public.can_scan_student_attendance_qr(
  target_org uuid, target_school uuid, target_campus uuid, target_class text, target_section text
)
returns boolean
language sql
stable
set search_path = pg_catalog
as $$
  select public.can_manage_attendance_scope(target_org, target_school, target_campus, target_class, target_section)
    and exists (
      select 1
      from public.profiles p
      where p.id = auth.uid() and p.status = 'ACTIVE'
        and p.organization_id = target_org and p.school_id = target_school
        and (
          p.role = 'ADMIN'
          or (p.role = 'TEACHER' and exists (
            select 1
            from public.teacher_class_assignments a
            where a.user_id = p.id and a.active
              and a.school_id = target_school and a.campus_id = target_campus
              and lower(btrim(regexp_replace(a.class_name, '[[:space:]]+', ' ', 'g')))
                = lower(btrim(regexp_replace(target_class, '[[:space:]]+', ' ', 'g')))
              and lower(btrim(regexp_replace(a.section, '[[:space:]]+', ' ', 'g')))
                = lower(btrim(regexp_replace(target_section, '[[:space:]]+', ' ', 'g')))
          ))
        )
    );
$$;

create or replace function public.resolve_student_attendance_qr(
  target_token uuid, target_organization_id uuid, target_school_id uuid, target_campus_id uuid,
  target_class_name text, target_section text, target_date date
)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog
as $$
declare
  card record;
begin
  if not public.can_scan_student_attendance_qr(
    target_organization_id, target_school_id, target_campus_id, target_class_name, target_section
  ) then
    return jsonb_build_object('status', 'unavailable');
  end if;

  if exists (
    select 1 from public.attendance_sessions session
    where session.organization_id = target_organization_id and session.school_id = target_school_id
      and session.campus_id = target_campus_id and session.class_name = target_class_name
      and session.section = target_section and session.attendance_date = target_date
      and session.status = 'COMPLETED'
  ) then
    return jsonb_build_object('status', 'finalized');
  end if;

  select s.id, s.campus_id, s.class_name, s.section, s.status, s.deleted_at, s.archived_at, c.revoked_at
    into card
  from public.student_attendance_qr_cards c
  join public.students s on s.id = c.student_id
  where c.token = target_token and s.organization_id = target_organization_id
    and s.school_id = target_school_id
    and public.can_scan_student_attendance_qr(s.organization_id, s.school_id, s.campus_id, s.class_name, s.section);

  if not found then
    return jsonb_build_object('status', 'invalid');
  end if;
  if card.campus_id is distinct from target_campus_id
    or card.class_name is distinct from target_class_name
    or card.section is distinct from target_section then
    return jsonb_build_object('status', 'wrong_class');
  end if;
  if card.revoked_at is not null then
    return jsonb_build_object('status', 'replaced');
  end if;
  if card.status is distinct from 'ACTIVE' or card.deleted_at is not null or card.archived_at is not null then
    return jsonb_build_object('status', 'inactive');
  end if;
  return jsonb_build_object('status', 'valid', 'studentId', card.id);
end;
$$;

revoke all on function public.can_scan_student_attendance_qr(uuid, uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.issue_student_attendance_qr(uuid) from public, anon;
revoke all on function public.resolve_student_attendance_qr(uuid, uuid, uuid, uuid, text, text, date) from public, anon;
grant execute on function public.issue_student_attendance_qr(uuid) to authenticated;
grant execute on function public.resolve_student_attendance_qr(uuid, uuid, uuid, uuid, text, text, date) to authenticated;

commit;
