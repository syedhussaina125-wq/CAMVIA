begin;
do $$
declare v_admin uuid; v_student_user uuid; v_student uuid; v_school uuid; v_campus uuid; v_class text; v_section text; v_mapping jsonb; v_preview jsonb; v_result jsonb;
begin
 select p.id,a.user_id,s.id,s.school_id,s.campus_id,s.class_name,s.section into v_admin,v_student_user,v_student,v_school,v_campus,v_class,v_section
 from public.students s join public.student_accounts a on a.student_id=s.id join public.profiles p on p.school_id=s.school_id and p.role='ADMIN' and p.status='ACTIVE'
 where s.status='ACTIVE' and s.deleted_at is null and s.archived_at is null limit 1;
 perform set_config('request.jwt.claim.sub',v_admin::text,true);
 select jsonb_agg(jsonb_build_object('campusId',campus_id,'fromClass',class_name,'fromSection',section,'action',case when campus_id=v_campus and class_name=v_class and section=v_section then 'GRADUATE' else 'PROMOTE' end,'toClass',class_name,'toSection',section)) into v_mapping
 from (select distinct campus_id,class_name,section from public.students where school_id=v_school and status='ACTIVE' and deleted_at is null and archived_at is null) classes;
 v_preview:=public.preview_school_year_advance('ROLLBACK GRADUATION TEST',v_mapping);
 if jsonb_array_length(v_preview->'blockers')<>0 or (v_preview->>'graduates')::integer<1 then raise exception 'Graduation preview failed: %',v_preview; end if;
 v_result:=public.advance_school_year_checked('ROLLBACK GRADUATION TEST',v_mapping);
 if (v_result->>'studentsGraduated')::integer<1 or (select status from public.students where id=v_student)<>'ALUMNI' then raise exception 'Graduation did not update alumni'; end if;
 perform set_config('request.jwt.claim.sub',v_student_user::text,true);
 if public.get_my_student_account() is not null then raise exception 'Graduated student retained portal access'; end if;
end;$$;
rollback;
select 'graduation preview, alumni status and portal access passed; rolled back' as result;
