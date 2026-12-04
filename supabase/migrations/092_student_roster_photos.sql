begin;

create or replace function public.get_student_roster_photos(target_student_ids uuid[])
returns table (student_id uuid, photo text)
language plpgsql
stable
security definer
set search_path = pg_catalog
as $$
begin
  if target_student_ids is null or cardinality(target_student_ids) > 100 then
    raise exception 'A valid roster photo batch of up to 100 students is required.'
      using errcode = '22023';
  end if;

  return query
  select photos.student_id, photos.photo
  from public.student_id_card_photos photos
  join public.students students on students.id = photos.student_id
  where photos.student_id = any(target_student_ids)
    and students.status = 'ACTIVE'
    and students.deleted_at is null
    and students.archived_at is null
    and public.can_scan_student_attendance_qr(
      students.organization_id,
      students.school_id,
      students.campus_id,
      students.class_name,
      students.section
    )
    and exists (
      select 1
      from public.student_attendance_qr_cards cards
      where cards.student_id = students.id and cards.revoked_at is null
    );
end;
$$;

revoke all on function public.get_student_roster_photos(uuid[]) from public, anon;
grant execute on function public.get_student_roster_photos(uuid[]) to authenticated;

commit;
