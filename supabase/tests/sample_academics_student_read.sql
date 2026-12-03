do $$
declare v_user uuid; v_class text; v_timetable jsonb; v_homework jsonb; v_exams jsonb; v_grades jsonb;
begin
  select a.user_id,s.class_name into v_user,v_class from public.student_accounts a join public.students s on s.id=a.student_id
    where s.school_id='a1100000-0000-4000-8000-000000000011' and s.status='ACTIVE' and s.class_name='1' and s.section='B'
    order by s.student_code limit 1;
  if v_user is null then raise exception 'No student portal account for Grade 1-B'; end if;
  perform set_config('request.jwt.claim.sub',v_user::text,true);
  v_timetable:=public.my_timetable(null);
  v_homework:=public.my_homework();
  v_exams:=public.list_assessments(null,null,null);
  v_grades:=public.school_grade_scale();
  if jsonb_array_length(v_timetable)<>34 or jsonb_array_length(v_homework)<1
    or jsonb_array_length(v_exams)<1 or jsonb_array_length(v_grades)<>6 then
    raise exception 'Student academic portal is missing timetable, homework, results, or grading bands.';
  end if;
end;$$;
select 'Student academic portal can read timetable, homework, published results and grades' as result;
