begin;

create table public.student_accounts (
  student_id uuid primary key references public.students(id) on delete cascade,
  user_id uuid not null unique references auth.users(id) on delete cascade,
  preferred_name text not null default '' check (length(preferred_name) <= 100),
  phone text not null default '' check (length(phone) <= 40)
);
alter table public.student_accounts enable row level security;
revoke all on public.student_accounts from public, anon, authenticated;

create function public.can_create_student_account(actor_id uuid, target_student_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select exists (
    select 1 from public.students s
    join public.profiles p on p.id = actor_id and p.status = 'ACTIVE'
      and p.organization_id = s.organization_id and p.school_id = s.school_id
    where s.id = target_student_id and s.status = 'ACTIVE'
      and s.deleted_at is null and s.archived_at is null
      and (p.role in ('ADMIN', 'PRINCIPAL') or (p.role = 'TEACHER' and exists (
        select 1 from public.teacher_class_assignments a
        where a.user_id = p.id and a.active and a.school_id = s.school_id and a.campus_id = s.campus_id
          and lower(btrim(regexp_replace(a.class_name, '[[:space:]]+', ' ', 'g')))
            = lower(btrim(regexp_replace(s.class_name, '[[:space:]]+', ' ', 'g')))
          and lower(btrim(regexp_replace(a.section, '[[:space:]]+', ' ', 'g')))
            = lower(btrim(regexp_replace(s.section, '[[:space:]]+', ' ', 'g')))
      )))
  );
$$;
revoke all on function public.can_create_student_account(uuid, uuid) from public, anon, authenticated;
-- Auth writes app metadata after inserting the user, within the same transaction.
-- At commit, read the final metadata and replace the default inactive staff profile.
create function public.link_new_student_auth_user()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  metadata jsonb;
  target_id uuid;
begin
  select raw_app_meta_data into metadata from auth.users where id = new.id;
  if metadata->>'camvia_account_type' is distinct from 'student' then
    return new;
  end if;

  target_id := (metadata->>'camvia_student_id')::uuid;
  perform 1 from public.students where id = target_id for update;
  if not public.can_create_student_account((metadata->>'camvia_created_by')::uuid, target_id) then
    raise exception 'Student account provisioning is outside your scope.' using errcode = '42501';
  end if;

  insert into public.student_accounts (student_id, user_id) values (target_id, new.id);
  delete from public.profiles where id = new.id;
  insert into public.student_attendance_qr_cards (student_id) values (target_id)
  on conflict (student_id) where revoked_at is null do nothing;
  return new;
end;
$$;
revoke all on function public.link_new_student_auth_user() from public, anon, authenticated;
create constraint trigger link_new_student_auth_user
after insert on auth.users deferrable initially deferred
for each row execute function public.link_new_student_auth_user();

create function public.student_account_status(target_student_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select case when public.can_create_student_account(auth.uid(), target_student_id) then
    exists (select 1 from public.student_accounts where student_id = target_student_id)
  end;
$$;

create function public.get_my_student_account()
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select jsonb_build_object(
    'id', s.id, 'studentId', s.student_code, 'firstName', s.first_name, 'lastName', s.last_name,
    'className', s.class_name, 'section', s.section, 'school', school.name,
    'preferredName', a.preferred_name, 'phone', a.phone
  )
  from public.student_accounts a
  join public.students s on s.id = a.student_id
  join public.schools school on school.id = s.school_id
  where a.user_id = auth.uid() and s.status = 'ACTIVE'
    and s.deleted_at is null and s.archived_at is null;
$$;

create function public.update_my_student_account(target_preferred_name text, target_phone text)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  update public.student_accounts a
     set preferred_name = btrim(target_preferred_name), phone = btrim(target_phone)
    from public.students s
   where a.user_id = auth.uid() and s.id = a.student_id and s.status = 'ACTIVE'
     and s.deleted_at is null and s.archived_at is null;
  if not found then
    raise exception 'Your student account is unavailable.' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.get_current_student_id_card(target_student_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog
as $$
begin
  if not exists (
    select 1 from public.students s
    where s.id = target_student_id and s.status = 'ACTIVE'
      and s.deleted_at is null and s.archived_at is null
      and (
        exists (select 1 from public.student_accounts a where a.student_id = s.id and a.user_id = auth.uid())
        or public.can_scan_student_attendance_qr(s.organization_id, s.school_id, s.campus_id, s.class_name, s.section)
      )
  ) then
    raise exception 'You cannot view a card for this student.' using errcode = '42501';
  end if;

  return (
    select jsonb_build_object('token', c.token, 'photo', p.photo)
    from public.student_attendance_qr_cards c
    left join public.student_id_card_photos p using (student_id)
    where c.student_id = target_student_id and c.revoked_at is null
  );
end;
$$;

create or replace function public.set_student_id_card_photo(target_student_id uuid, target_photo text)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  perform 1 from public.students s
  where s.id = target_student_id and s.status = 'ACTIVE'
    and s.deleted_at is null and s.archived_at is null
    and (
      exists (select 1 from public.student_accounts a where a.student_id = s.id and a.user_id = auth.uid())
      or public.can_scan_student_attendance_qr(s.organization_id, s.school_id, s.campus_id, s.class_name, s.section)
    )
    and exists (
      select 1 from public.student_attendance_qr_cards c
      where c.student_id = s.id and c.revoked_at is null
    )
  for update of s;

  if not found then
    raise exception 'You cannot update the photo for this student ID.' using errcode = '42501';
  end if;

  if target_photo is null then
    delete from public.student_id_card_photos where student_id = target_student_id;
  else
    insert into public.student_id_card_photos (student_id, photo) values (target_student_id, target_photo)
    on conflict (student_id) do update set photo = excluded.photo;
  end if;
end;
$$;

revoke all on function public.student_account_status(uuid), public.get_my_student_account(),
  public.update_my_student_account(text, text) from public, anon;
grant execute on function public.student_account_status(uuid), public.get_my_student_account(),
  public.update_my_student_account(text, text) to authenticated;

commit;
