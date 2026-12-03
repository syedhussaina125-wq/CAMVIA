-- Illustrative academic activity for the existing test school. All changes commit together.
begin;
do $$
declare
  v_school constant uuid := 'a1100000-0000-4000-8000-000000000011';
  v_campus constant uuid := 'a1100000-0000-4000-8000-000000000021';
  v_admin uuid; v_section record; v_teacher uuid; v_subject text; v_title text;
  v_instructions text; v_exam uuid; v_homework uuid; v_marks jsonb;
  v_student_count integer; v_marked integer; v_exams integer:=0; v_homework_count integer:=0;
begin
  select id into v_admin from public.profiles where school_id=v_school and role='ADMIN' and status='ACTIVE' order by created_at limit 1;
  if v_admin is null or exists(select 1 from public.assessments where school_id=v_school)
    or exists(select 1 from public.homework_assignments where school_id=v_school and archived_at is null) then
    raise exception 'Expected test school has existing academic records; refusing to duplicate them.';
  end if;
  perform set_config('request.jwt.claim.sub',v_admin::text,true);
  perform public.save_school_grade_scale('[{"minimum":90,"grade":"A+"},{"minimum":80,"grade":"A"},{"minimum":70,"grade":"B"},{"minimum":60,"grade":"C"},{"minimum":50,"grade":"D"},{"minimum":0,"grade":"F"}]'::jsonb);

  for v_section in select class_name,section from public.school_sections
    where school_id=v_school and campus_id=v_campus and active order by class_name::integer,section loop
    select user_id into v_teacher from public.teacher_class_assignments where school_id=v_school and campus_id=v_campus
      and class_name=v_section.class_name and section=v_section.section and active;
    if v_teacher is null then raise exception 'Class teacher missing for %-%',v_section.class_name,v_section.section; end if;
    if v_section.class_name::integer<=5 then
      if v_section.section='A' then
        v_subject:='English'; v_title:='Reading Comprehension and New Vocabulary';
        v_instructions:='Read a short story of your choice. Write a five-sentence summary and explain five new words in your own words.';
      else
        v_subject:='Mathematics'; v_title:='Number Patterns and Place Value';
        v_instructions:='Complete ten number-pattern questions and show the place value of each digit in five four-digit numbers.';
      end if;
    else
      if v_section.section='A' then
        v_subject:='Mathematics'; v_title:='Linear Equations and Word Problems';
        v_instructions:='Solve eight linear equations and two word problems. Show each step and check your final answers.';
      else
        v_subject:='Science'; v_title:='Human Body Systems Review';
        v_instructions:='Draw and label one body system, then explain its main functions in 150 to 200 words.';
      end if;
    end if;
    perform set_config('request.jwt.claim.sub',v_teacher::text,true);
    v_homework:=public.create_homework_with_options(v_campus,v_section.class_name,v_section.section,v_subject,
      v_title,v_instructions,now()+interval '8 days'+(v_section.class_name::integer%3)*interval '1 day',true);
    if v_homework is null then raise exception 'Homework was not created for %-%',v_section.class_name,v_section.section; end if;
    v_homework_count:=v_homework_count+1;

    v_exam:=public.save_assessment_with_term(null,v_campus,v_section.class_name,v_section.section,v_subject,
      'Term 1 '||v_subject||' Assessment',date '2026-11-23'+(v_section.class_name::integer%5),100,'Term 1');
    select jsonb_agg(jsonb_build_object('studentId',r->>'studentId',
      'score',35+mod(get_byte(decode(md5((r->>'studentId')||v_exam::text),'hex'),0),61),
      'absent',false,'feedback','')),
      count(*) into v_marks,v_student_count from jsonb_array_elements(public.assessment_roster(v_exam)) r;
    if v_student_count<1 then raise exception 'Assessment roster is empty for %-%',v_section.class_name,v_section.section; end if;
    v_marked:=public.save_assessment_marks_bulk(v_exam,v_marks);
    if v_marked<>v_student_count then raise exception 'Mark count mismatch for %-%',v_section.class_name,v_section.section; end if;
    perform public.publish_assessment(v_exam,true);
    v_exams:=v_exams+1;
  end loop;
  if v_exams<>20 or v_homework_count<>20 then raise exception 'Expected 20 assignments and assessments.'; end if;
end;$$;
commit;
select '20 homework assignments and 20 published Term 1 assessments with marks' as result;
