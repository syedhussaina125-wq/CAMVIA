-- All test records and changes are rolled back on the remote database.
begin;
do $$
declare
  v_admin uuid; v_school uuid; v_campus uuid; v_teacher uuid; v_teacher2 uuid;
  v_class text; v_section text; v_class2 text; v_section2 text;
  v_student uuid; v_student_user uuid; v_exam uuid; v_teacher_exam uuid; v_slot uuid; v_day integer; v_start time; v_end time;
  v_marks jsonb; v_saved integer; v_mapping jsonb; v_result jsonb; v_old_year uuid;
begin
  select admin.id,a.school_id,a.campus_id,a.user_id,a.class_name,a.section,s.id
    into v_admin,v_school,v_campus,v_teacher,v_class,v_section,v_student
  from public.teacher_class_assignments a
    join public.profiles admin on admin.school_id=a.school_id and admin.role='ADMIN' and admin.status='ACTIVE'
    join public.students s on s.school_id=a.school_id and s.campus_id=a.campus_id
      and lower(btrim(s.class_name))=lower(btrim(a.class_name)) and lower(btrim(s.section))=lower(btrim(a.section))
      and s.status='ACTIVE' and s.deleted_at is null and s.archived_at is null
  where a.active order by a.class_name,a.section limit 1;
  if v_admin is null then raise exception 'No admin, assigned class, and active student fixture'; end if;
  select user_id into v_student_user from public.student_accounts where student_id=v_student;
  if v_student_user is null then raise exception 'No student account fixture'; end if;
  perform set_config('request.jwt.claim.sub',v_teacher::text,true);
  v_teacher_exam:=public.save_assessment_with_term(null,v_campus,v_class,v_section,'General','Rollback 085 Teacher Exam',current_date,100,'Term 2');
  perform public.remove_draft_assessment(v_teacher_exam);
  perform set_config('request.jwt.claim.sub',v_student_user::text,true);
  if jsonb_typeof(public.school_grade_scale())<>'array' then raise exception 'Student cannot read grade scale'; end if;
  begin
    perform public.save_school_grade_scale('[{"minimum":0,"grade":"F"}]'::jsonb);
    raise exception 'Student was allowed to edit school grades';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub',v_admin::text,true);
  if jsonb_typeof(public.school_grade_scale())<>'array' then raise exception 'Grade scale RPC failed'; end if;
  perform public.save_school_grade_scale('[{"minimum":80,"grade":"A"},{"minimum":0,"grade":"F"}]'::jsonb);
  if not exists(select 1 from jsonb_array_elements(public.school_grade_scale()) b where b->>'grade'='A' and (b->>'minimum')::integer=80) then
    raise exception 'Custom grade bands were not saved'; end if;

  v_exam:=public.save_assessment_with_term(null,v_campus,v_class,v_section,'General','Rollback 085 Exam',current_date,100,'Term 1');
  if not exists(select 1 from public.assessments where id=v_exam and term='Term 1') then raise exception 'Assessment term was not saved'; end if;
  select jsonb_agg(jsonb_build_object('studentId',r->>'studentId','score',75,'absent',false,'feedback','Bulk test'))
    into v_marks from jsonb_array_elements(public.assessment_roster(v_exam)) r where (r->>'studentId')::uuid<>v_student;
  v_saved:=public.save_assessment_marks_bulk(v_exam,v_marks);
  if v_saved<>jsonb_array_length(v_marks) then raise exception 'Bulk marks count mismatch'; end if;
  update public.students set status='INACTIVE' where id=v_student;
  if exists(select 1 from jsonb_array_elements(public.assessment_roster(v_exam)) r where r->>'studentId'=v_student::text) then
    raise exception 'Inactive student remained in draft roster'; end if;
  perform public.publish_assessment(v_exam,true);
  if not exists(select 1 from jsonb_array_elements(public.assessment_roster(v_exam)) r where r->>'studentId'=v_student::text) then
    raise exception 'Historical published roster lost inactive student'; end if;
  perform public.publish_assessment(v_exam,false);
  perform public.remove_draft_assessment(v_exam);
  if exists(select 1 from public.assessments where id=v_exam) or not exists(select 1 from public.assessment_audit where assessment_id=v_exam and action='DELETE_DRAFT') then
    raise exception 'Draft removal was not audited'; end if;
  update public.students set status='ACTIVE' where id=v_student;

  select a.user_id,a.class_name,a.section into v_teacher2,v_class2,v_section2
  from public.teacher_class_assignments a where a.school_id=v_school and a.campus_id=v_campus and a.active
    and a.user_id<>v_teacher and (a.class_name,a.section)<>(v_class,v_section) limit 1;
  if v_teacher2 is null then raise exception 'No second assigned teacher/class fixture for room check'; end if;
  select (r.teaching_days)[1] into v_day from public.school_setup_rules r where r.school_id=v_school;
  select starts_at,ends_at into v_start,v_end from public.school_periods where school_id=v_school and kind='LESSON' order by starts_at limit 1;
  v_slot:=public.save_timetable_slot(null,v_campus,v_class,v_section,'General',v_teacher,v_day,v_start,v_end,'ROLLBACK-085-ROOM');
  begin
    perform public.save_timetable_slot(null,v_campus,v_class2,v_section2,'General',v_teacher2,v_day,v_start,v_end,'rollback-085-room');
    raise exception 'Room clash was accepted';
  exception when unique_violation then null;
  end;
  perform public.set_timetable_published(v_slot,true);
  select id into v_old_year from public.school_years where school_id=v_school and is_current;
  select jsonb_agg(jsonb_build_object('campusId',campus_id,'fromClass',class_name,'fromSection',section,'toClass',class_name,'toSection',section))
    into v_mapping from (select distinct campus_id,class_name,section from public.students
      where school_id=v_school and status='ACTIVE' and deleted_at is null and archived_at is null) classes;
  if jsonb_array_length(public.preview_school_year_advance('ROLLBACK 085 YEAR',v_mapping)->'blockers')<>0 then
    raise exception 'Unexpected year-end preview blocker'; end if;
  v_result:=public.advance_school_year_with_timetable('ROLLBACK 085 YEAR',v_mapping,true);
  if (v_result->>'lessonsCopied')::integer<1 or not exists(select 1 from public.timetable_slots
      where school_id=v_school and year_id=(v_result->>'yearId')::uuid and published_at is null and room='ROLLBACK-085-ROOM') then
    raise exception 'Published lesson was not copied as a draft'; end if;
  if not exists(select 1 from public.timetable_slots where id=v_slot and year_id=v_old_year and published_at is not null) then
    raise exception 'Old-year published lesson was changed'; end if;
end;$$;
rollback;
select 'migration 085 transactional checks passed; rolled back' as result;
