begin;
do $$
declare admin_id uuid; existing_code text; checked jsonb;
begin
  select p.id,s.student_code into admin_id,existing_code from public.profiles p
    join public.students s on s.school_id=p.school_id where p.role='ADMIN' and p.status='ACTIVE' limit 1;
  if admin_id is null then raise exception 'Missing test administrator.'; end if;
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  checked := public.check_student_csv_duplicates(jsonb_build_array(jsonb_build_object('student_code',existing_code)));
  if checked->0->>'rule' is distinct from 'student_id' then raise exception 'Existing student ID was not detected.'; end if;
end $$;
select public.purge_expired_trash_records();
rollback;
