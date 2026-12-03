-- Fictional, plausible staff for the existing EduPulse Phase 11 test school.
-- The matching Auth accounts must first be created by scripts/seed-camvia-sample-teachers.mjs.
begin;
do $$
declare
  v_school constant uuid := 'a1100000-0000-4000-8000-000000000011';
  v_campus constant uuid := 'a1100000-0000-4000-8000-000000000021';
  v_admin uuid; v_teacher public.profiles%rowtype; v_row record;
  v_classes jsonb; v_subjects jsonb;
begin
  select id into v_admin from public.profiles where school_id=v_school and role='ADMIN' and status='ACTIVE' order by created_at limit 1;
  if v_admin is null or not exists(select 1 from public.schools where id=v_school and name='EduPulse Phase 11 Test School A') then
    raise exception 'Expected test school or admin is missing.';
  end if;
  perform set_config('request.jwt.claim.sub',v_admin::text,true);
  insert into public.school_subjects(school_id,name) values(v_school,'Physical Education'),(v_school,'Art & Design')
    on conflict(school_id,name) do update set active=true;

  -- Retain the existing classroom account and its password; improve its display name and remove the second class.
  select * into v_teacher from public.profiles where school_id=v_school and email='teachera@camvia.com';
  if v_teacher.id is null then raise exception 'Existing Grade 1 classroom account is missing.'; end if;
  perform public.update_school_user(v_teacher.id,v_teacher.email,'Bushra Anwar','TEACHER','ACTIVE',v_campus,
    jsonb_build_array(jsonb_build_object('campus_id',v_campus,'class_name','1','section','A')),'[]'::jsonb);

  create temporary table sample_staff(email text,full_name text,class_name text,section text,subject_name text) on commit drop;
  insert into sample_staff values
    ('ayesha.malik@sample.camvia.example','Ayesha Malik','1','B',null),
    ('hina.raza@sample.camvia.example','Hina Raza','2','A',null),
    ('samina.qureshi@sample.camvia.example','Samina Qureshi','2','B',null),
    ('fatima.noor@sample.camvia.example','Fatima Noor','3','A',null),
    ('rabia.ashraf@sample.camvia.example','Rabia Ashraf','3','B',null),
    ('sana.javed@sample.camvia.example','Sana Javed','4','A',null),
    ('mariam.khan@sample.camvia.example','Mariam Khan','4','B',null),
    ('nida.farooq@sample.camvia.example','Nida Farooq','5','A',null),
    ('saba.iqbal@sample.camvia.example','Saba Iqbal','5','B',null),
    ('bilal.ahmed@sample.camvia.example','Bilal Ahmed','6','A',null),
    ('zainab.tariq@sample.camvia.example','Zainab Tariq','6','B',null),
    ('hamza.shahid@sample.camvia.example','Hamza Shahid','7','A',null),
    ('mehwish.ali@sample.camvia.example','Mehwish Ali','7','B',null),
    ('usman.khalid@sample.camvia.example','Usman Khalid','8','A',null),
    ('sidra.jamil@sample.camvia.example','Sidra Jamil','8','B',null),
    ('kamran.saleem@sample.camvia.example','Kamran Saleem','9','A',null),
    ('anam.zahra@sample.camvia.example','Anam Zahra','9','B',null),
    ('farhan.akram@sample.camvia.example','Farhan Akram','10','B',null),
    ('sarah.nadeem@sample.camvia.example','Sarah Nadeem',null,null,'English'),
    ('imran.siddiqui@sample.camvia.example','Imran Siddiqui',null,null,'Mathematics'),
    ('nadia.saeed@sample.camvia.example','Nadia Saeed',null,null,'Science'),
    ('farah.yousaf@sample.camvia.example','Farah Yousaf',null,null,'Urdu'),
    ('hafsa.mahmood@sample.camvia.example','Hafsa Mahmood',null,null,'Islamiyat'),
    ('salman.rauf@sample.camvia.example','Salman Rauf',null,null,'Pakistan Studies'),
    ('adnan.mirza@sample.camvia.example','Adnan Mirza',null,null,'Computer Science');

  for v_row in select * from sample_staff loop
    select * into v_teacher from public.profiles where email=v_row.email and school_id=v_school;
    if v_teacher.id is null then raise exception 'Sample account % is missing or outside the school.',v_row.email; end if;
    if v_row.class_name is not null then
      v_classes:=jsonb_build_array(jsonb_build_object('campus_id',v_campus,'class_name',v_row.class_name,'section',v_row.section));
      v_subjects:='[]'::jsonb;
    else
      v_classes:='[]'::jsonb;
      select jsonb_agg(jsonb_build_object('campus_id',v_campus,'class_name',s.class_name,'section',s.section,'subject_name',v_row.subject_name)
        order by s.class_name::integer,s.section) into v_subjects
      from public.school_sections s where s.school_id=v_school and s.campus_id=v_campus and s.active and s.class_name ~ '^[0-9]+$'
        and s.class_name::integer between 6 and 10;
    end if;
    perform public.update_school_user(v_teacher.id,v_teacher.email,v_row.full_name,'TEACHER','ACTIVE',v_campus,v_classes,v_subjects);
  end loop;
  if (select count(*) from public.teacher_class_assignments where school_id=v_school and active)<>20
    or (select count(*) from public.teacher_subject_assignments where school_id=v_school and active)<>70 then
    raise exception 'Staff assignment counts are incomplete.';
  end if;
end;$$;
commit;
select '20 class teachers and 70 subject assignments are active' as result;
