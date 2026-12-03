-- Run against an isolated restored database. All mutations are rolled back.
begin;
do $$
declare
  owner_id uuid; owner_school uuid; teacher_id uuid; student_user uuid; student_id uuid;
  year_id uuid; campus_id uuid; event_id uuid; test_day date; result jsonb;
begin
  select id,school_id into owner_id,owner_school from public.profiles where role='ADMIN' and status='ACTIVE' limit 1;
  if owner_id is null then raise exception 'No active owner to test.'; end if;
  select id into year_id from public.school_years where school_id=owner_school and is_current;
  select id into campus_id from public.campuses where school_id=owner_school limit 1;
  select id into teacher_id from public.profiles where school_id=owner_school and role='TEACHER' and status='ACTIVE' limit 1;
  select a.user_id,a.student_id into student_user,student_id from public.student_accounts a
    join public.students s on s.id=a.student_id where s.school_id=owner_school and s.status='ACTIVE' limit 1;
  if year_id is null or campus_id is null or teacher_id is null or student_user is null then raise exception 'Incomplete test roster.'; end if;
  test_day := current_date + 1000;
  while extract(isodow from test_day)::integer not in (select unnest(teaching_days) from public.school_setup_rules where school_id=owner_school) loop
    test_day := test_day + 1;
  end loop;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  result := public.school_calendar_snapshot();
  if result->>'yearId' is distinct from year_id::text then raise exception 'Owner calendar year mismatch.'; end if;
  event_id := public.save_school_calendar_event(null,year_id,campus_id,'HOLIDAY','Calendar verification',test_day,test_day);
  if public.school_calendar_is_open(owner_school,campus_id,test_day) then raise exception 'Holiday did not close attendance.'; end if;
  begin
    update public.homework_assignments set due_at=(test_day::timestamp + interval '12 hours') at time zone 'UTC'
      where id=(select id from public.homework_assignments where school_id=owner_school limit 1);
    if found then raise exception 'Holiday deadline was accepted.'; end if;
  exception when sqlstate 'P0001' then
    if sqlerrm='Holiday deadline was accepted.' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub',teacher_id::text,true);
  begin
    perform public.save_school_calendar_event(null,year_id,null,'HOLIDAY','Unauthorized',test_day,test_day);
    raise exception 'Teacher edited owner calendar.';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',student_user::text,true);
  result := public.student_academic_history();
  if result->>'studentId' is null or jsonb_array_length(result->'placements')=0 then raise exception 'Student academic history is empty.'; end if;
  if (public.school_calendar_snapshot()->>'yearId') is distinct from year_id::text then raise exception 'Student calendar access failed.'; end if;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  if (public.student_academic_history(student_id)->>'studentId') is distinct from result->>'studentId' then raise exception 'Owner academic history mismatch.'; end if;
  if not public.remove_school_calendar_event(event_id) then raise exception 'Calendar event removal failed.'; end if;
end $$;
rollback;
