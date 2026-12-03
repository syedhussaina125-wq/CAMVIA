-- Runs against a database with one active class teacher and two student accounts
-- in that class. Every record change is rolled back.
begin;
do $$
declare
  teacher_id uuid;
  first_user uuid;
  second_user uuid;
  first_student uuid;
  v_campus_id uuid;
  v_class_name text;
  v_section_name text;
  v_assignment_id uuid;
  assignment_path text;
  submission_path text;
  listed jsonb;
begin
  select t.user_id, a.user_id, s.id, t.campus_id, t.class_name, t.section
    into teacher_id, first_user, first_student, v_campus_id, v_class_name, v_section_name
  from public.teacher_class_assignments t
  join public.profiles p on p.id=t.user_id and p.status='ACTIVE'
  join public.students s on s.school_id=t.school_id and s.campus_id=t.campus_id
    and lower(btrim(s.class_name))=lower(btrim(t.class_name))
    and lower(btrim(s.section))=lower(btrim(t.section))
    and s.status='ACTIVE' and s.deleted_at is null and s.archived_at is null
  join public.student_accounts a on a.student_id=s.id
  where t.active limit 1;
  if teacher_id is null then raise exception 'No matching teacher and student account fixture'; end if;
  select a.user_id into second_user from public.student_accounts a
  join public.students s on s.id=a.student_id
  where a.user_id<>first_user and s.campus_id=v_campus_id
    and lower(btrim(s.class_name))=lower(btrim(v_class_name))
    and lower(btrim(s.section))=lower(btrim(v_section_name))
    and s.status='ACTIVE' and s.deleted_at is null and s.archived_at is null limit 1;
  if second_user is null then raise exception 'No second matching student account fixture'; end if;

  perform set_config('request.jwt.claim.sub',teacher_id::text,true);
  v_assignment_id := public.create_homework_with_options(v_campus_id,v_class_name,v_section_name,
    'General','Rollback verification','Temporary verification task',now()+interval '1 day',false);
  if v_assignment_id is null then raise exception 'Homework creation failed'; end if;
  if not public.update_homework(v_assignment_id,'Updated verification','Edited instructions',
    now()+interval '2 days',false,null) then raise exception 'Homework edit failed'; end if;
  begin
    perform public.attach_homework_file(v_assignment_id,
      'assignments/'||v_assignment_id||'/'||teacher_id||'/missing.pdf');
    raise exception 'Missing attachment was accepted';
  exception when sqlstate '22023' then null;
  end;
  assignment_path := 'assignments/'||v_assignment_id||'/'||teacher_id||'/verification.pdf';
  if not public.homework_file_access(assignment_path,true)
    then raise exception 'Teacher upload permission is missing'; end if;
  insert into storage.objects(bucket_id,name) values('homework-files',assignment_path);
  perform public.attach_homework_file(v_assignment_id,assignment_path);

  perform set_config('request.jwt.claim.sub',first_user::text,true);
  listed := public.my_homework();
  if not exists(select 1 from jsonb_array_elements(listed) row where row->>'id'=v_assignment_id::text)
    then raise exception 'Student cannot see class homework'; end if;
  if not public.homework_file_access(assignment_path,false)
    then raise exception 'Student cannot read assignment file'; end if;
  begin
    perform public.update_homework(v_assignment_id,'Unauthorized edit','',now()+interval '2 days',true,null);
    raise exception 'Student was allowed to edit homework';
  exception when sqlstate '42501' then null;
  end;
  begin
    perform public.review_homework(v_assignment_id,first_student,'Unauthorized review',100);
    raise exception 'Student was allowed to review homework';
  exception when sqlstate '42501' then null;
  end;
  submission_path := 'submissions/'||v_assignment_id||'/'||first_user||'/verification.pdf';
  if not public.homework_file_access(submission_path,true)
    then raise exception 'Student upload permission is missing'; end if;
  insert into storage.objects(bucket_id,name) values('homework-files',submission_path);
  perform public.submit_homework(v_assignment_id,'Verified student response',submission_path);

  perform set_config('request.jwt.claim.sub',teacher_id::text,true);
  listed := public.homework_submissions_for(v_assignment_id);
  if not exists(select 1 from jsonb_array_elements(listed) row
    where row->>'studentId'=first_student::text and row->>'responseText'='Verified student response')
    then raise exception 'Teacher cannot see submission'; end if;
  if not public.homework_file_access(submission_path,false)
    then raise exception 'Teacher cannot read submitted file'; end if;
  if not public.review_homework(v_assignment_id,first_student,'Verified feedback',85)
    then raise exception 'Teacher review failed'; end if;

  perform set_config('request.jwt.claim.sub',first_user::text,true);
  begin
    perform public.submit_homework(v_assignment_id,'Changed after review',null);
    raise exception 'Reviewed submission was changed';
  exception when sqlstate '22023' then null;
  end;

  perform set_config('request.jwt.claim.sub',teacher_id::text,true);
  update public.homework_assignments set due_at=now()-interval '1 minute'
    where id=v_assignment_id;
  perform set_config('request.jwt.claim.sub',second_user::text,true);
  begin
    perform public.submit_homework(v_assignment_id,'Late response',null);
    raise exception 'Closed homework accepted a late submission';
  exception when sqlstate '22023' then null;
  end;
  perform set_config('request.jwt.claim.sub',teacher_id::text,true);
  update public.homework_assignments set allow_late=true where id=v_assignment_id;
  perform set_config('request.jwt.claim.sub',second_user::text,true);
  perform public.submit_homework(v_assignment_id,'Allowed late response',null);

  perform set_config('request.jwt.claim.sub',teacher_id::text,true);
  perform public.set_homework_archived(v_assignment_id,true);
  perform set_config('request.jwt.claim.sub',first_user::text,true);
  if exists(select 1 from jsonb_array_elements(public.my_homework()) row
    where row->>'id'=v_assignment_id::text)
    then raise exception 'Withdrawn homework is visible to student'; end if;
  perform set_config('request.jwt.claim.sub',teacher_id::text,true);
  perform public.set_homework_archived(v_assignment_id,false);
  if not exists(select 1 from jsonb_array_elements(public.my_homework()) row
    where row->>'id'=v_assignment_id::text)
    then raise exception 'Restored homework is missing for teacher'; end if;
end;
$$;
rollback;
select 'homework transactional verification passed' as result;
