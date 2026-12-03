-- Six lessons Monday-Friday and four on Saturday; the final configured period stays free for activities.
-- All lessons are created through the owner RPC and then published through its validation RPC.
begin;
do $$
declare
  v_school constant uuid := 'a1100000-0000-4000-8000-000000000011';
  v_campus constant uuid := 'a1100000-0000-4000-8000-000000000021';
  v_admin uuid; v_year uuid; v_section record; v_period record; v_day integer;
  v_class_teacher uuid; v_teacher uuid; v_subject text; v_slot uuid;
  v_slot_index integer; v_section_index integer; v_special_index integer; v_created integer:=0;
  v_lower_subjects text[]:=array['English','Mathematics','Urdu','Science','Islamiyat','General'];
  v_special_subjects text[]:=array['English','Mathematics','Science','Urdu','Islamiyat','Pakistan Studies','Computer Science'];
  v_class_subjects text[]:=array['General','Physical Education','Art & Design'];
begin
  select id into v_admin from public.profiles where school_id=v_school and role='ADMIN' and status='ACTIVE' order by created_at limit 1;
  select id into v_year from public.school_years where school_id=v_school and is_current;
  if v_admin is null or v_year is null or (select count(*) from public.school_sections where school_id=v_school and campus_id=v_campus and active)<>20
    or exists(select 1 from public.timetable_slots where school_id=v_school and year_id=v_year) then
    raise exception 'The test-school timetable is not empty or its setup is incomplete.';
  end if;
  perform set_config('request.jwt.claim.sub',v_admin::text,true);
  for v_section in select class_name,section from public.school_sections
    where school_id=v_school and campus_id=v_campus and active order by class_name::integer,section loop
    select user_id into v_class_teacher from public.teacher_class_assignments
      where school_id=v_school and campus_id=v_campus and class_name=v_section.class_name and section=v_section.section and active;
    if v_class_teacher is null then raise exception 'Class teacher missing for %-%',v_section.class_name,v_section.section; end if;
    for v_day in 1..6 loop
      for v_period in select starts_at,ends_at,row_number() over(order by starts_at)-1 as period_index
        from public.school_periods where school_id=v_school and kind='LESSON' order by starts_at
        limit case when v_day=6 then 4 else 6 end loop
        v_slot_index:=(v_day-1)*6+v_period.period_index;
        if v_section.class_name::integer<=5 then
          v_teacher:=v_class_teacher;
          v_subject:=v_lower_subjects[mod(v_slot_index+v_section.class_name::integer,6)+1];
        else
          v_section_index:=(v_section.class_name::integer-6)*2+case when v_section.section='A' then 0 else 1 end;
          v_special_index:=mod(v_section_index+v_slot_index,10);
          if v_special_index<7 then
            v_subject:=v_special_subjects[v_special_index+1];
            select user_id into v_teacher from public.teacher_subject_assignments
              where school_id=v_school and campus_id=v_campus and class_name=v_section.class_name
                and section=v_section.section and subject_name=v_subject and active;
          else
            v_teacher:=v_class_teacher;
            v_subject:=v_class_subjects[mod(v_slot_index,3)+1];
          end if;
        end if;
        if v_teacher is null then raise exception 'Subject teacher missing for %-% %',v_section.class_name,v_section.section,v_subject; end if;
        v_slot:=public.save_timetable_slot(null,v_campus,v_section.class_name,v_section.section,v_subject,
          v_teacher,v_day,v_period.starts_at,v_period.ends_at,format('C-%s%s',lpad(v_section.class_name,2,'0'),v_section.section));
        perform public.set_timetable_published(v_slot,true);
        v_created:=v_created+1;
      end loop;
    end loop;
  end loop;
  if v_created<>680 then raise exception 'Expected 680 published lessons, got %.',v_created; end if;
  if exists(select 1 from public.timetable_slots a join public.timetable_slots b on a.id<b.id and a.year_id=b.year_id
    and a.school_id=b.school_id and a.weekday=b.weekday and a.starts_at<b.ends_at and a.ends_at>b.starts_at
    and (a.teacher_id=b.teacher_id or (a.campus_id=b.campus_id and a.room=b.room)) where a.year_id=v_year and a.school_id=v_school) then
    raise exception 'A teacher or room conflict was found after timetable generation.';
  end if;
end;$$;
commit;
select '680 published lessons across 20 sections and six teaching days' as result;
