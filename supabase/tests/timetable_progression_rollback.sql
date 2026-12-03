-- Exercises live authorization and year transition without persisting changes.
begin;
do $$
declare
  v_admin uuid; v_teacher uuid; v_student_user uuid; v_student uuid;
  v_school uuid; v_campus uuid; v_class text; v_section text;
  v_slot uuid; v_homework uuid; v_old_year uuid; v_result jsonb; v_mapping jsonb; v_total integer;
begin
  select admin.id,t.user_id,a.user_id,s.id,s.school_id,t.campus_id,t.class_name,t.section
    into v_admin,v_teacher,v_student_user,v_student,v_school,v_campus,v_class,v_section
  from public.teacher_class_assignments t
  join public.profiles admin on admin.school_id=t.school_id and admin.role='ADMIN' and admin.status='ACTIVE'
  join public.students s on s.school_id=t.school_id and s.campus_id=t.campus_id
    and lower(btrim(s.class_name))=lower(btrim(t.class_name)) and lower(btrim(s.section))=lower(btrim(t.section))
    and s.status='ACTIVE' and s.deleted_at is null and s.archived_at is null
  join public.student_accounts a on a.student_id=s.id
  where t.active limit 1;
  if v_admin is null then raise exception 'No matching admin, class teacher, and student fixture'; end if;
  select id into v_old_year from public.school_years where school_id=v_school and is_current;
  if v_old_year is null then raise exception 'Current school year missing'; end if;

  perform set_config('request.jwt.claim.sub',v_admin::text,true);
  if (public.school_setup_snapshot()->'periods') is null then raise exception 'School setup snapshot failed'; end if;
  v_slot:=public.save_timetable_slot(null,v_campus,v_class,v_section,'General',v_teacher,1,'08:00','08:45','A1');
  if v_slot is null then raise exception 'Timetable creation failed'; end if;
  begin
    perform public.save_timetable_slot(null,v_campus,v_class,v_section,'General',v_teacher,1,'08:30','09:00','A2');
    raise exception 'Clashing lesson was accepted';
  exception when unique_violation then null;
  end;

  perform set_config('request.jwt.claim.sub',v_teacher::text,true);
  if exists(select 1 from jsonb_array_elements(public.my_timetable(null)) row where row->>'id'=v_slot::text)
    then raise exception 'Teacher saw an unpublished lesson'; end if;
  perform set_config('request.jwt.claim.sub',v_admin::text,true);
  perform public.set_timetable_published(v_slot,true);
  perform set_config('request.jwt.claim.sub',v_teacher::text,true);
  if not exists(select 1 from jsonb_array_elements(public.my_timetable(null)) row where row->>'id'=v_slot::text)
    then raise exception 'Teacher timetable read failed'; end if;
  v_homework:=public.create_homework_with_options(v_campus,v_class,v_section,'General',
    'Year rollover verification','Temporary task',now()+interval '1 day',true);
  perform set_config('request.jwt.claim.sub',v_student_user::text,true);
  if not exists(select 1 from jsonb_array_elements(public.my_timetable(null)) row where row->>'id'=v_slot::text)
    then raise exception 'Student timetable read failed'; end if;
  begin
    perform public.save_timetable_slot(null,v_campus,v_class,v_section,'General',v_teacher,2,'08:00','08:45','A1');
    raise exception 'Student was allowed to edit timetable';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claim.sub',v_admin::text,true);
  select count(*) into v_total from public.students where school_id=v_school and status='ACTIVE' and deleted_at is null and archived_at is null;
  select jsonb_agg(jsonb_build_object('campusId',campus_id,'fromClass',class_name,'fromSection',section,
    'toClass',case when class_name ~ '^[0-9]+$' then (class_name::integer+1)::text else class_name end,'toSection',section)) into v_mapping
  from (select distinct campus_id,class_name,section from public.students
    where school_id=v_school and status='ACTIVE' and deleted_at is null and archived_at is null) classes;
  insert into public.school_sections(school_id,campus_id,class_name,section)
  select v_school,(row->>'campusId')::uuid,row->>'toClass',row->>'toSection'
  from jsonb_array_elements(v_mapping) row
  where not exists (select 1 from public.school_sections section where section.school_id=v_school
    and section.campus_id=(row->>'campusId')::uuid and section.class_name=row->>'toClass' and section.section=row->>'toSection');
  if jsonb_array_length(public.preview_school_year_advance('ROLLBACK VERIFICATION YEAR',v_mapping)->'blockers')<>0
    then raise exception 'Year-end preview has unexpected blockers'; end if;
  v_result:=public.advance_school_year_checked('ROLLBACK VERIFICATION YEAR',v_mapping);
  if (v_result->>'studentsAdvanced')::integer<>v_total then raise exception 'Progression count mismatch'; end if;
  if not exists(select 1 from public.student_year_placements where student_id=v_student and year_id=v_old_year and class_name=v_class)
    then raise exception 'Original year placement was changed'; end if;
  if not exists(select 1 from public.student_year_placements where student_id=v_student and year_id=(v_result->>'yearId')::uuid)
    then raise exception 'New year placement missing'; end if;
  if jsonb_array_length(public.my_timetable(null))<>0 then raise exception 'New year timetable was not reset'; end if;
  if not exists(select 1 from public.homework_assignments where id=v_homework and archived_at is not null)
    then raise exception 'Prior-year homework remained open'; end if;
  if not exists(select 1 from jsonb_array_elements(public.my_timetable(v_old_year)) row where row->>'id'=v_slot::text)
    then raise exception 'Historical timetable was lost'; end if;
end;
$$;
rollback;
select 'timetable and progression transactional verification passed' as result;
