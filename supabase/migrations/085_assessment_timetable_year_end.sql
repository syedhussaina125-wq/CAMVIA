begin;

create table public.assessment_audit (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id),
  assessment_id uuid not null,
  actor_id uuid not null references public.profiles(id),
  action text not null check (action in ('DELETE_DRAFT')),
  details jsonb not null,
  created_at timestamptz not null default now()
);
create index assessment_audit_school_idx on public.assessment_audit(school_id,created_at desc);
alter table public.assessment_audit enable row level security;
revoke all on public.assessment_audit from public,anon,authenticated;

create function public.remove_draft_assessment(target_id uuid)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare exam public.assessments%rowtype; marks_count integer;
begin
  select e.* into exam from public.assessments e join public.school_years y on y.id=e.year_id and y.is_current
    where e.id=target_id for update of e;
  if exam.id is null or exam.published_at is not null or not public.assessment_scope(exam,true) then
    raise exception 'Only an authorized current-year draft assessment can be removed.' using errcode='42501';
  end if;
  select count(*) into marks_count from public.assessment_marks where assessment_id=exam.id;
  insert into public.assessment_audit(school_id,assessment_id,actor_id,action,details)
  values(exam.school_id,exam.id,auth.uid(),'DELETE_DRAFT',jsonb_build_object(
    'title',exam.title,'subject',exam.subject_name,'class',exam.class_name,'section',exam.section,
    'examDate',exam.exam_date,'marksRemoved',marks_count));
  delete from public.assessments where id=exam.id;
  return true;
end;$$;

create function public.assessment_audit_history(target_limit integer default 20)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare actor public.profiles%rowtype;
begin
  select * into actor from public.profiles where id=auth.uid() and role='ADMIN' and status='ACTIVE';
  if actor.id is null then raise exception 'Only the school admin can view assessment audit.' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'assessmentId',a.assessment_id,'action',a.action,
    'details',a.details,'actorName',p.full_name,'createdAt',a.created_at) order by a.created_at desc)
    from (select * from public.assessment_audit where school_id=actor.school_id order by created_at desc limit least(greatest(coalesce(target_limit,20),1),100)) a
    join public.profiles p on p.id=a.actor_id),'[]'::jsonb);
end;$$;

create or replace function public.assessment_roster(target_id uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare exam public.assessments%rowtype;
begin
  select * into exam from public.assessments where id=target_id;
  if exam.id is null or not public.assessment_scope(exam,false) then raise exception 'Assessment is outside your scope.' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('studentId',s.id,'studentCode',s.student_code,'name',s.first_name||' '||s.last_name,'score',m.score,'absent',m.absent,'feedback',m.feedback) order by s.first_name,s.last_name,s.student_code)
    from public.students s join public.student_year_placements p on p.student_id=s.id and p.year_id=exam.year_id and p.campus_id=exam.campus_id and lower(btrim(p.class_name))=lower(btrim(exam.class_name)) and lower(btrim(p.section))=lower(btrim(exam.section))
    left join public.assessment_marks m on m.assessment_id=exam.id and m.student_id=s.id
    where s.school_id=exam.school_id and s.deleted_at is null and s.archived_at is null
      and (exam.published_at is not null or s.status='ACTIVE')),'[]'::jsonb);
end;$$;

create or replace function public.save_assessment_mark(target_id uuid,target_student uuid,target_score numeric,target_absent boolean default false,target_feedback text default '')
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare exam public.assessments%rowtype;
begin
  select * into exam from public.assessments where id=target_id for update;
  if exam.id is null or exam.published_at is not null or not public.assessment_scope(exam,true) then raise exception 'Only an authorized teacher or admin can mark an unpublished assessment.' using errcode='42501'; end if;
  if not exists(select 1 from public.student_year_placements p join public.students s on s.id=p.student_id where p.student_id=target_student and p.year_id=exam.year_id and p.campus_id=exam.campus_id and s.school_id=exam.school_id and s.status='ACTIVE' and s.deleted_at is null and s.archived_at is null and lower(btrim(p.class_name))=lower(btrim(exam.class_name)) and lower(btrim(p.section))=lower(btrim(exam.section))) then raise exception 'Active student is not in this assessment class.' using errcode='42501'; end if;
  if length(coalesce(target_feedback,''))>1000 or (not coalesce(target_absent,false) and (target_score is null or target_score<0 or target_score>exam.maximum_score)) or (coalesce(target_absent,false) and target_score is not null) then raise exception 'Enter a score within the maximum or mark absent.' using errcode='22023'; end if;
  insert into public.assessment_marks(assessment_id,student_id,score,absent,feedback) values(target_id,target_student,target_score,coalesce(target_absent,false),coalesce(target_feedback,''))
  on conflict(assessment_id,student_id) do update set score=excluded.score,absent=excluded.absent,feedback=excluded.feedback,marked_at=now();
  return true;
end;$$;

create or replace function public.publish_assessment(target_id uuid,target_publish boolean)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare exam public.assessments%rowtype; missing_count integer;
begin
  select * into exam from public.assessments where id=target_id for update;
  if exam.id is null or not public.assessment_scope(exam,true) then raise exception 'Assessment is outside your edit scope.' using errcode='42501'; end if;
  if target_publish then
    select count(*) into missing_count from public.students s join public.student_year_placements p on p.student_id=s.id and p.year_id=exam.year_id and p.campus_id=exam.campus_id and lower(btrim(p.class_name))=lower(btrim(exam.class_name)) and lower(btrim(p.section))=lower(btrim(exam.section))
      left join public.assessment_marks m on m.assessment_id=exam.id and m.student_id=s.id
      where s.school_id=exam.school_id and s.status='ACTIVE' and s.deleted_at is null and s.archived_at is null and m.student_id is null;
    if missing_count>0 then raise exception 'Mark every active student or record them absent before publishing.' using errcode='22023'; end if;
  end if;
  update public.assessments set published_at=case when target_publish then now() else null end,updated_at=now() where id=target_id;
  return true;
end;$$;

create function public.save_assessment_marks_bulk(target_id uuid,target_marks jsonb)
returns integer language plpgsql security definer set search_path=pg_catalog as $$
declare exam public.assessments%rowtype; entry jsonb; count_saved integer:=0;
begin
  select * into exam from public.assessments where id=target_id for update;
  if exam.id is null or exam.published_at is not null or not public.assessment_scope(exam,true) then
    raise exception 'Only an authorized teacher or admin can mark an unpublished assessment.' using errcode='42501';
  end if;
  if jsonb_typeof(target_marks)<>'array' or jsonb_array_length(target_marks)<1 or jsonb_array_length(target_marks)>200 then
    raise exception 'Submit 1 to 200 marks at a time.' using errcode='22023';
  end if;
  if (select count(distinct value->>'studentId') from jsonb_array_elements(target_marks))<>jsonb_array_length(target_marks) then
    raise exception 'Each student may appear only once.' using errcode='22023';
  end if;
  for entry in select value from jsonb_array_elements(target_marks) loop
    perform public.save_assessment_mark(target_id,(entry->>'studentId')::uuid,
      case when coalesce((entry->>'absent')::boolean,false) then null else (entry->>'score')::numeric end,
      coalesce((entry->>'absent')::boolean,false),coalesce(entry->>'feedback',''));
    count_saved:=count_saved+1;
  end loop;
  return count_saved;
end;$$;

alter table public.assessments add column term text not null default 'General' check(length(btrim(term)) between 1 and 40);
create table public.school_grade_bands (
  school_id uuid not null references public.schools(id),
  minimum_percent integer not null check(minimum_percent between 0 and 100),
  grade text not null check(length(btrim(grade)) between 1 and 12),
  primary key(school_id,minimum_percent)
);
alter table public.school_grade_bands enable row level security;
revoke all on public.school_grade_bands from public,anon,authenticated;

create function public.school_grade_scale()
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare school uuid;
begin
  select p.school_id into school from public.profiles p where p.id=auth.uid() and p.status='ACTIVE';
  if school is null then select s.school_id into school from public.student_accounts a join public.students s on s.id=a.student_id where a.user_id=auth.uid() and s.status='ACTIVE' and s.deleted_at is null and s.archived_at is null; end if;
  if school is null then raise exception 'Grade scale access denied.' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('minimum',minimum_percent,'grade',grade) order by minimum_percent desc) from public.school_grade_bands where school_id=school),'[]'::jsonb);
end;$$;

create function public.save_school_grade_scale(target_bands jsonb)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare actor public.profiles%rowtype; entry jsonb;
begin
  select * into actor from public.profiles where id=auth.uid() and role='ADMIN' and status='ACTIVE';
  if actor.id is null then raise exception 'Only the school admin can edit grades.' using errcode='42501'; end if;
  if jsonb_typeof(target_bands)<>'array' or jsonb_array_length(target_bands)<1 or jsonb_array_length(target_bands)>12
    or not exists(select 1 from jsonb_array_elements(target_bands) where value->>'minimum'='0')
    or (select count(distinct value->>'minimum') from jsonb_array_elements(target_bands))<>jsonb_array_length(target_bands) then
    raise exception 'Provide 1 to 12 unique grade bands including 0 percent.' using errcode='22023';
  end if;
  for entry in select value from jsonb_array_elements(target_bands) loop
    if (entry->>'minimum') !~ '^([0-9]|[1-9][0-9]|100)$' or nullif(btrim(entry->>'grade'),'') is null or length(btrim(entry->>'grade'))>12 then
      raise exception 'Each grade needs a percentage from 0 to 100 and a short label.' using errcode='22023';
    end if;
  end loop;
  delete from public.school_grade_bands where school_id=actor.school_id;
  for entry in select value from jsonb_array_elements(target_bands) loop
    insert into public.school_grade_bands(school_id,minimum_percent,grade) values(actor.school_id,(entry->>'minimum')::integer,btrim(entry->>'grade'));
  end loop;
  return true;
end;$$;

create function public.save_assessment_term(target_id uuid,target_term text)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare exam public.assessments%rowtype;
begin
  select e.* into exam from public.assessments e join public.school_years y on y.id=e.year_id and y.is_current where e.id=target_id for update of e;
  if exam.id is null or exam.published_at is not null or not public.assessment_scope(exam,true) or nullif(btrim(target_term),'') is null or length(btrim(target_term))>40 then
    raise exception 'Only an authorized draft assessment can change term.' using errcode='42501';
  end if;
  update public.assessments set term=btrim(target_term),updated_at=now() where id=target_id;
  return true;
end;$$;

create function public.save_assessment_with_term(target_id uuid,target_campus uuid,target_class text,target_section text,
  target_subject text,target_title text,target_date date,target_maximum numeric,target_term text)
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare saved uuid;
begin
  saved:=public.save_assessment(target_id,target_campus,target_class,target_section,target_subject,target_title,target_date,target_maximum);
  perform public.save_assessment_term(saved,target_term);
  return saved;
end;$$;

create or replace function public.list_assessments(target_campus uuid default null,target_class text default null,target_section text default null)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare actor public.profiles%rowtype; viewer_student_id uuid; result jsonb;
begin
  select * into actor from public.profiles where id=auth.uid() and status='ACTIVE';
  select a.student_id into viewer_student_id from public.student_accounts a join public.students s on s.id=a.student_id where a.user_id=auth.uid() and s.status='ACTIVE' and s.deleted_at is null and s.archived_at is null;
  if actor.id is null and viewer_student_id is null then raise exception 'Assessment access denied.' using errcode='42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'yearId',e.year_id,'yearLabel',y.label,'campusId',e.campus_id,'className',e.class_name,'section',e.section,'subject',e.subject_name,'title',e.title,'date',e.exam_date,'maximumScore',e.maximum_score,'term',e.term,'publishedAt',e.published_at,'authorId',e.author_id,'studentScore',m.score,'studentAbsent',m.absent,'studentFeedback',m.feedback) order by e.exam_date desc,e.created_at desc),'[]'::jsonb) into result
  from public.assessments e join public.school_years y on y.id=e.year_id left join public.assessment_marks m on m.assessment_id=e.id and m.student_id=viewer_student_id
  where (target_campus is null or e.campus_id=target_campus) and (target_class is null or lower(btrim(e.class_name))=lower(btrim(target_class))) and (target_section is null or lower(btrim(e.section))=lower(btrim(target_section)))
    and (actor.id is not null and public.assessment_scope(e,false) or viewer_student_id is not null and e.published_at is not null and exists(select 1 from public.student_year_placements p where p.student_id=viewer_student_id and p.year_id=e.year_id and p.campus_id=e.campus_id and lower(btrim(p.class_name))=lower(btrim(e.class_name)) and lower(btrim(p.section))=lower(btrim(e.section))));
  return result;
end;$$;

-- Keep the original RPC shape for existing clients; the room is only exclusive when supplied.
create or replace function public.save_timetable_slot(target_id uuid,target_campus uuid,target_class text,target_section text,
  target_subject text,target_teacher uuid,target_weekday integer,target_start time,target_end time,target_room text default '')
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare actor public.profiles%rowtype; active_year uuid; slot_id uuid;
begin
  select * into actor from public.profiles where id=auth.uid() and role='ADMIN' and status='ACTIVE';
  if actor.id is null then raise exception 'Only school administrators can edit the timetable.' using errcode='42501'; end if;
  select id into active_year from public.school_years where school_id=actor.school_id and is_current;
  perform pg_advisory_xact_lock(hashtext(actor.school_id::text||active_year::text));
  if active_year is null or target_weekday not between 1 and 7 or target_start is null or target_end is null
    or target_start>=target_end or nullif(btrim(target_class),'') is null or nullif(btrim(target_section),'') is null
    or nullif(btrim(target_subject),'') is null or length(coalesce(target_room,''))>80
    or not exists(select 1 from public.campuses c where c.id=target_campus and c.school_id=actor.school_id and c.status='ACTIVE')
    or not exists(select 1 from public.profiles p where p.id=target_teacher and p.school_id=actor.school_id and p.role='TEACHER' and p.status='ACTIVE')
    or not exists(select 1 from public.teacher_class_assignments a where a.user_id=target_teacher and a.active and a.campus_id=target_campus
        and lower(btrim(a.class_name))=lower(btrim(target_class)) and lower(btrim(a.section))=lower(btrim(target_section)))
       and not exists(select 1 from public.teacher_subject_assignments a where a.user_id=target_teacher and a.active and a.campus_id=target_campus
        and lower(btrim(a.class_name))=lower(btrim(target_class)) and lower(btrim(a.section))=lower(btrim(target_section))
        and lower(btrim(a.subject_name))=lower(btrim(target_subject)))
    or not exists(select 1 from public.school_setup_rules r where r.school_id=actor.school_id and target_weekday=any(r.teaching_days))
    or not exists(select 1 from public.school_periods p where p.school_id=actor.school_id and p.kind='LESSON' and p.starts_at=target_start and p.ends_at=target_end)
    or (target_id is not null and not exists(select 1 from public.timetable_slots t where t.id=target_id and t.school_id=actor.school_id and t.year_id=active_year)) then
    raise exception 'Choose a valid active section, assigned teacher, teaching day, and lesson period.' using errcode='22023';
  end if;
  if exists(select 1 from public.timetable_slots t where t.school_id=actor.school_id and t.year_id=active_year and t.weekday=target_weekday
    and (target_id is null or t.id<>target_id) and t.starts_at<target_end and t.ends_at>target_start
    and ((t.campus_id=target_campus and lower(btrim(t.class_name))=lower(btrim(target_class)) and lower(btrim(t.section))=lower(btrim(target_section)))
      or t.teacher_id=target_teacher
      or (t.campus_id=target_campus and nullif(btrim(coalesce(target_room,'')),'') is not null and lower(btrim(t.room))=lower(btrim(target_room))))) then
    raise exception 'The class, teacher, or room already has a lesson at this time.' using errcode='23505';
  end if;
  if target_id is null then
    insert into public.timetable_slots(year_id,school_id,campus_id,class_name,section,subject_name,teacher_id,weekday,starts_at,ends_at,room)
    values(active_year,actor.school_id,target_campus,btrim(target_class),btrim(target_section),btrim(target_subject),target_teacher,target_weekday,target_start,target_end,btrim(coalesce(target_room,''))) returning id into slot_id;
  else
    update public.timetable_slots set campus_id=target_campus,class_name=btrim(target_class),section=btrim(target_section),
      subject_name=btrim(target_subject),teacher_id=target_teacher,weekday=target_weekday,starts_at=target_start,ends_at=target_end,
      room=btrim(coalesce(target_room,'')),updated_at=now() where id=target_id returning id into slot_id;
  end if;
  return slot_id;
end;$$;

create function public.advance_school_year_with_timetable(target_label text,target_mapping jsonb,target_copy_lessons boolean)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare actor public.profiles%rowtype; result jsonb; old_year uuid; new_year uuid; lesson record; destination jsonb;
  copied integer:=0; skipped integer:=0;
begin
  select * into actor from public.profiles where id=auth.uid() and role='ADMIN' and status='ACTIVE';
  if actor.id is null then raise exception 'Only the school admin can advance the year.' using errcode='42501'; end if;
  result:=public.advance_school_year_checked(target_label,target_mapping);
  if not coalesce(target_copy_lessons,false) then return result||jsonb_build_object('lessonsCopied',0,'lessonsSkipped',0); end if;
  old_year:=(result->>'previousYearId')::uuid; new_year:=(result->>'yearId')::uuid;
  for lesson in select * from public.timetable_slots where school_id=actor.school_id and year_id=old_year and published_at is not null order by weekday,starts_at,id loop
    select value into destination from jsonb_array_elements(target_mapping) where value->>'campusId'=lesson.campus_id::text
      and lower(btrim(value->>'fromClass'))=lower(btrim(lesson.class_name)) and lower(btrim(value->>'fromSection'))=lower(btrim(lesson.section)) limit 1;
    if destination is null or upper(coalesce(destination->>'action',''))='GRADUATE'
      or not exists(select 1 from public.profiles p where p.id=lesson.teacher_id and p.school_id=actor.school_id and p.role='TEACHER' and p.status='ACTIVE')
      or exists(select 1 from public.timetable_slots t where t.year_id=new_year and t.school_id=actor.school_id and t.weekday=lesson.weekday
        and t.starts_at<lesson.ends_at and t.ends_at>lesson.starts_at
        and ((t.campus_id=lesson.campus_id and lower(btrim(t.class_name))=lower(btrim(destination->>'toClass')) and lower(btrim(t.section))=lower(btrim(destination->>'toSection')))
          or t.teacher_id=lesson.teacher_id
          or (t.campus_id=lesson.campus_id and lesson.room<>'' and lower(btrim(t.room))=lower(btrim(lesson.room))))) then
      skipped:=skipped+1; continue;
    end if;
    insert into public.timetable_slots(year_id,school_id,campus_id,class_name,section,subject_name,teacher_id,weekday,starts_at,ends_at,room)
    values(new_year,actor.school_id,lesson.campus_id,btrim(destination->>'toClass'),btrim(destination->>'toSection'),
      lesson.subject_name,lesson.teacher_id,lesson.weekday,lesson.starts_at,lesson.ends_at,lesson.room);
    copied:=copied+1;
  end loop;
  return result||jsonb_build_object('lessonsCopied',copied,'lessonsSkipped',skipped);
end;$$;

revoke all on function public.remove_draft_assessment(uuid),public.assessment_audit_history(integer),public.save_assessment_marks_bulk(uuid,jsonb),
  public.school_grade_scale(),public.save_school_grade_scale(jsonb),public.save_assessment_term(uuid,text),
  public.save_assessment_with_term(uuid,uuid,text,text,text,text,date,numeric,text),
  public.advance_school_year_with_timetable(text,jsonb,boolean) from public,anon;
grant execute on function public.remove_draft_assessment(uuid),public.assessment_audit_history(integer),public.save_assessment_marks_bulk(uuid,jsonb),
  public.school_grade_scale(),public.save_school_grade_scale(jsonb),public.save_assessment_term(uuid,text),
  public.save_assessment_with_term(uuid,uuid,text,text,text,text,date,numeric,text),
  public.advance_school_year_with_timetable(text,jsonb,boolean) to authenticated;
commit;
