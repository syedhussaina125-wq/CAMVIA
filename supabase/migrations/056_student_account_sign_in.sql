begin;

create function public.get_student_account_sign_in(target_student_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select case when public.can_create_student_account(auth.uid(), target_student_id) then
    coalesce((
      select jsonb_build_object(
        'userId', a.user_id,
        'signInId', case
          when u.email ~ '^stu-[0-9a-f]{16}@students[.]camvia[.]invalid$' then split_part(u.email, '@', 1)
          else u.email
        end
      )
      from public.student_accounts a
      join auth.users u on u.id = a.user_id and u.deleted_at is null
      where a.student_id = target_student_id
    ), '{}'::jsonb)
  end;
$$;

revoke all on function public.get_student_account_sign_in(uuid) from public, anon;
grant execute on function public.get_student_account_sign_in(uuid) to authenticated;

commit;
