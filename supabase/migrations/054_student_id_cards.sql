begin;

create table if not exists public.student_id_card_photos (
  student_id uuid primary key references public.students(id) on delete cascade,
  photo text not null check (
    length(photo) <= 200000 and photo ~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/]*={0,2}$'
  )
);
alter table public.student_id_card_photos enable row level security;
revoke all on public.student_id_card_photos from public, anon, authenticated;

-- Keep the existing issuance signature for the attendance screen and student record.
create or replace function public.issue_student_attendance_qr(target_student_id uuid)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  issued_token uuid;
begin
  perform 1
  from public.students s
  where s.id = target_student_id and s.status = 'ACTIVE'
    and s.deleted_at is null and s.archived_at is null
    and public.can_scan_student_attendance_qr(s.organization_id, s.school_id, s.campus_id, s.class_name, s.section)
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

create or replace function public.get_current_student_id_card(target_student_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog
as $$
begin
  if not exists (
    select 1
    from public.students s
    where s.id = target_student_id and s.status = 'ACTIVE'
      and s.deleted_at is null and s.archived_at is null
      and public.can_scan_student_attendance_qr(s.organization_id, s.school_id, s.campus_id, s.class_name, s.section)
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
  perform 1
  from public.students s
  where s.id = target_student_id and s.status = 'ACTIVE'
    and s.deleted_at is null and s.archived_at is null
    and public.can_scan_student_attendance_qr(s.organization_id, s.school_id, s.campus_id, s.class_name, s.section)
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

revoke all on function public.set_student_id_card_photo(uuid, text) from public, anon;
grant execute on function public.set_student_id_card_photo(uuid, text) to authenticated;

revoke all on function public.get_current_student_id_card(uuid) from public, anon;
grant execute on function public.get_current_student_id_card(uuid) to authenticated;

commit;
