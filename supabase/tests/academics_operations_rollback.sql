begin;
do $$
declare v_admin uuid; v_teacher uuid; v_student_user uuid; v_student uuid; v_school uuid; v_campus uuid; v_class text; v_section text; v_exam uuid; v_destination uuid; v_source uuid; v_row record; v_count integer; v_preview jsonb;
begin
 select admin.id,t.user_id,a.user_id,s.id,s.school_id,s.campus_id,s.class_name,s.section into v_admin,v_teacher,v_student_user,v_student,v_school,v_campus,v_class,v_section
 from public.teacher_class_assignments t join public.profiles admin on admin.school_id=t.school_id and admin.role='ADMIN' and admin.status='ACTIVE'
 join public.students s on s.school_id=t.school_id and s.campus_id=t.campus_id and lower(btrim(s.class_name))=lower(btrim(t.class_name)) and lower(btrim(s.section))=lower(btrim(t.section)) and s.status='ACTIVE' and s.deleted_at is null and s.archived_at is null
 join public.student_accounts a on a.student_id=s.id where t.active limit 1;
 if v_admin is null then raise exception 'No test class fixture'; end if;
 perform set_config('request.jwt.claim.sub',v_admin::text,true);
 if jsonb_array_length(public.school_subject_names())=0 then raise exception 'Subject list unavailable'; end if;
 perform set_config('request.jwt.claim.sub',v_teacher::text,true);
 v_exam:=public.save_assessment(null,v_campus,v_class,v_section,'General','Rollback Test Exam',current_date,100);
 perform public.save_assessment_mark(v_exam,v_student,80,false,'Teacher entry');
 perform set_config('request.jwt.claim.sub',v_admin::text,true);
 if not exists(select 1 from jsonb_array_elements(public.list_assessments(null,null,null)) item where item->>'id'=v_exam::text) then raise exception 'Admin cannot see exam'; end if;
 perform set_config('request.jwt.claim.sub',v_student_user::text,true);
 if exists(select 1 from jsonb_array_elements(public.list_assessments(null,null,null)) item where item->>'id'=v_exam::text) then raise exception 'Student saw draft exam'; end if;
 perform set_config('request.jwt.claim.sub',v_teacher::text,true);
 if not exists(select 1 from jsonb_array_elements(public.list_assessments(null,null,null)) item where item->>'id'=v_exam::text) then raise exception 'Assigned teacher cannot see exam'; end if;
 perform set_config('request.jwt.claim.sub',v_admin::text,true);
 v_preview:=public.preview_school_year_advance('ROLLBACK TEST NEXT YEAR','[]'::jsonb);
 if not exists(select 1 from jsonb_array_elements_text(v_preview->'blockers') item where item like '%draft assessments%') then raise exception 'Year-end preview missed draft exam'; end if;
 for v_row in select (item->>'studentId')::uuid as id from jsonb_array_elements(public.assessment_roster(v_exam)) item loop
   perform public.save_assessment_mark(v_exam,v_row.id,75,false,'Good work');
 end loop;
 perform public.publish_assessment(v_exam,true);
 if jsonb_array_length(public.assessment_report_summary())=0 then raise exception 'Exam report missing'; end if;
 perform set_config('request.jwt.claim.sub',v_student_user::text,true);
 if not exists(select 1 from jsonb_array_elements(public.list_assessments(null,null,null)) item where item->>'id'=v_exam::text and (item->>'studentScore')::numeric=75) then raise exception 'Student report card missing'; end if;
 perform set_config('request.jwt.claim.sub',v_admin::text,true);
 select id into v_source from public.school_sections where school_id=v_school and campus_id=v_campus and class_name=v_class and section=v_section and active limit 1;
 select id into v_destination from public.school_sections where school_id=v_school and campus_id=v_campus and id<>v_source and active limit 1;
 if v_source is null or v_destination is null then raise exception 'Move fixture unavailable'; end if;
 v_count:=public.move_school_section_students(v_source,v_destination);
 if v_count<1 then raise exception 'Bulk section move did not move students'; end if;
 if not exists(select 1 from jsonb_array_elements(public.school_section_roster_counts()) item where item->>'sectionId'=v_source::text and (item->>'students')::integer=0) then raise exception 'Bulk move counts not updated'; end if;
 select id into v_destination from public.school_sections where school_id=v_school and campus_id<>v_campus and active limit 1;
 if v_destination is not null then
   begin
     perform public.move_school_section_students(v_source,v_destination);
     raise exception 'Cross-campus move was accepted';
   exception when invalid_parameter_value then null;
   end;
 end if;
end;$$;
rollback;
select 'academic records, reporting, permissions, year-end check and bulk move passed; rolled back' as result;
