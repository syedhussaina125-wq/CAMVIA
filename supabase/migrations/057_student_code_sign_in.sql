begin;

create or replace function public.get_student_account_sign_in(target_student_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select jsonb_build_object(
    'studentCode', btrim(s.student_code),
    'userId', u.id,
    'authEmail', u.email
  )
  from public.students s
  left join public.student_accounts a on a.student_id = s.id
  left join auth.users u on u.id = a.user_id and u.deleted_at is null
  where s.id = target_student_id
    and public.can_create_student_account(auth.uid(), target_student_id);
$$;

commit;
