begin;

create table if not exists public.student_profile_photos (
  student_id uuid primary key references public.students(id) on delete cascade,
  photo text not null,
  constraint student_profile_photos_photo_size check (length(photo) <= 900000),
  constraint student_profile_photos_photo_format check (
    photo ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$'
  )
);

alter table public.student_profile_photos enable row level security;

revoke all on public.student_profile_photos from public, anon;
grant select, insert, update, delete on public.student_profile_photos to authenticated;

create policy student_profile_photos_read
on public.student_profile_photos
for select
to authenticated
using (public.can_access_student(student_id));

create policy student_profile_photos_insert
on public.student_profile_photos
for insert
to authenticated
with check (
  (public.current_user_has_role('ADMIN') or public.current_user_has_role('PRINCIPAL'))
  and public.can_access_student(student_id)
);

create policy student_profile_photos_update
on public.student_profile_photos
for update
to authenticated
using (
  (public.current_user_has_role('ADMIN') or public.current_user_has_role('PRINCIPAL'))
  and public.can_access_student(student_id)
)
with check (
  (public.current_user_has_role('ADMIN') or public.current_user_has_role('PRINCIPAL'))
  and public.can_access_student(student_id)
);

create policy student_profile_photos_delete
on public.student_profile_photos
for delete
to authenticated
using (
  (public.current_user_has_role('ADMIN') or public.current_user_has_role('PRINCIPAL'))
  and public.can_access_student(student_id)
);

commit;
