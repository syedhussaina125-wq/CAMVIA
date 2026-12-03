begin;
create table public.assessments (
 id uuid primary key default gen_random_uuid(), school_id uuid not null references public.schools(id),
 year_id uuid not null references public.school_years(id), campus_id uuid not null references public.campuses(id),
 class_name text not null, section text not null, subject_name text not null,
 title text not null check(length(btrim(title)) between 1 and 120), exam_date date not null,
 maximum_score numeric(7,2) not null check(maximum_score>0 and maximum_score<=10000),
 author_id uuid not null references public.profiles(id), published_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index assessments_class_idx on public.assessments(year_id,campus_id,class_name,section,exam_date);
create table public.assessment_marks (
 assessment_id uuid not null references public.assessments(id) on delete cascade,
 student_id uuid not null references public.students(id), score numeric(7,2), absent boolean not null default false,
 feedback text not null default '' check(length(feedback)<=1000), marked_at timestamptz not null default now(),
 primary key(assessment_id,student_id), check((absent and score is null) or (not absent and score is not null and score>=0))
);
alter table public.assessments enable row level security;
alter table public.assessment_marks enable row level security;
revoke all on public.assessments,public.assessment_marks from public,anon,authenticated;

create function public.assessment_scope(exam public.assessments, edit_required boolean default false)
returns boolean language sql stable security definer set search_path=pg_catalog as $$
 select exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='ACTIVE' and p.school_id=exam.school_id and
   (p.role in ('ADMIN','PRINCIPAL') and not edit_required or p.role='ADMIN'
   or p.role='TEACHER' and (not edit_required or exam.author_id=p.id) and (
     exists(select 1 from public.teacher_class_assignments a where a.user_id=p.id and a.active and a.campus_id=exam.campus_id and lower(btrim(a.class_name))=lower(btrim(exam.class_name)) and lower(btrim(a.section))=lower(btrim(exam.section)))
     or exists(select 1 from public.teacher_subject_assignments a where a.user_id=p.id and a.active and a.campus_id=exam.campus_id and lower(btrim(a.class_name))=lower(btrim(exam.class_name)) and lower(btrim(a.section))=lower(btrim(exam.section)) and lower(btrim(a.subject_name))=lower(btrim(exam.subject_name))))));
$$;

create function public.list_assessments(target_campus uuid default null,target_class text default null,target_section text default null)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare actor public.profiles%rowtype; student_id uuid; result jsonb;
begin
 select * into actor from public.profiles where id=auth.uid() and status='ACTIVE';
 select a.student_id into student_id from public.student_accounts a join public.students s on s.id=a.student_id where a.user_id=auth.uid() and s.status='ACTIVE' and s.deleted_at is null and s.archived_at is null;
 if actor.id is null and student_id is null then raise exception 'Assessment access denied.' using errcode='42501'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'yearId',e.year_id,'campusId',e.campus_id,'className',e.class_name,'section',e.section,'subject',e.subject_name,'title',e.title,'date',e.exam_date,'maximumScore',e.maximum_score,'publishedAt',e.published_at,'authorId',e.author_id,'studentScore',m.score,'studentAbsent',m.absent,'studentFeedback',m.feedback) order by e.exam_date desc,e.created_at desc),'[]'::jsonb) into result
 from public.assessments e left join public.assessment_marks m on m.assessment_id=e.id and m.student_id=student_id
 where (target_campus is null or e.campus_id=target_campus) and (target_class is null or lower(btrim(e.class_name))=lower(btrim(target_class))) and (target_section is null or lower(btrim(e.section))=lower(btrim(target_section)))
 and (actor.id is not null and public.assessment_scope(e,false) or student_id is not null and e.published_at is not null and exists(select 1 from public.student_year_placements p where p.student_id=student_id and p.year_id=e.year_id and p.campus_id=e.campus_id and lower(btrim(p.class_name))=lower(btrim(e.class_name)) and lower(btrim(p.section))=lower(btrim(e.section))));
 return result;
end;$$;

create function public.save_assessment(target_id uuid,target_campus uuid,target_class text,target_section text,target_subject text,target_title text,target_date date,target_maximum numeric)
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare actor public.profiles%rowtype; exam public.assessments%rowtype; v_year uuid; result_id uuid;
begin
 select * into actor from public.profiles where id=auth.uid() and status='ACTIVE' and role in ('ADMIN','TEACHER');
 select id into v_year from public.school_years where school_id=actor.school_id and is_current;
 if actor.id is null or v_year is null or target_date is null or nullif(btrim(target_title),'') is null or length(btrim(target_title))>120 or target_maximum is null or target_maximum<=0 or target_maximum>10000
 or not exists(select 1 from public.school_sections s where s.school_id=actor.school_id and s.campus_id=target_campus and s.active and lower(btrim(s.class_name))=lower(btrim(target_class)) and lower(btrim(s.section))=lower(btrim(target_section)))
 or not exists(select 1 from public.school_subjects s where s.school_id=actor.school_id and s.active and lower(btrim(s.name))=lower(btrim(target_subject))) then raise exception 'Choose an active class, subject, date, title, and maximum score.' using errcode='22023'; end if;
 if actor.role='TEACHER' and not (exists(select 1 from public.teacher_class_assignments a where a.user_id=actor.id and a.active and a.campus_id=target_campus and lower(btrim(a.class_name))=lower(btrim(target_class)) and lower(btrim(a.section))=lower(btrim(target_section)))
 or exists(select 1 from public.teacher_subject_assignments a where a.user_id=actor.id and a.active and a.campus_id=target_campus and lower(btrim(a.class_name))=lower(btrim(target_class)) and lower(btrim(a.section))=lower(btrim(target_section)) and lower(btrim(a.subject_name))=lower(btrim(target_subject)))) then raise exception 'Teacher is not assigned to this class and subject.' using errcode='42501'; end if;
 if target_id is null then
  insert into public.assessments(school_id,year_id,campus_id,class_name,section,subject_name,title,exam_date,maximum_score,author_id)
  values(actor.school_id,v_year,target_campus,btrim(target_class),btrim(target_section),btrim(target_subject),btrim(target_title),target_date,target_maximum,actor.id) returning id into result_id;
 else
  select * into exam from public.assessments where id=target_id and school_id=actor.school_id and year_id=v_year for update;
  if exam.id is null or not public.assessment_scope(exam,true) or exam.published_at is not null then raise exception 'Only an unpublished current-year assessment can be edited.' using errcode='42501'; end if;
  if (exam.campus_id,exam.class_name,exam.section) is distinct from (target_campus,btrim(target_class),btrim(target_section)) and exists(select 1 from public.assessment_marks where assessment_id=exam.id) then raise exception 'Remove marks before changing the class.' using errcode='22023'; end if;
  update public.assessments set campus_id=target_campus,class_name=btrim(target_class),section=btrim(target_section),subject_name=btrim(target_subject),title=btrim(target_title),exam_date=target_date,maximum_score=target_maximum,updated_at=now() where id=exam.id returning id into result_id;
  if exists(select 1 from public.assessment_marks where assessment_id=result_id and score>target_maximum) then raise exception 'Existing marks exceed the new maximum.' using errcode='22023'; end if;
 end if;
 return result_id;
end;$$;

create function public.assessment_roster(target_id uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare exam public.assessments%rowtype;
begin
 select * into exam from public.assessments where id=target_id;
 if exam.id is null or not public.assessment_scope(exam,false) then raise exception 'Assessment is outside your scope.' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('studentId',s.id,'studentCode',s.student_code,'name',s.first_name||' '||s.last_name,'score',m.score,'absent',m.absent,'feedback',m.feedback) order by s.first_name,s.last_name,s.student_code)
 from public.students s join public.student_year_placements p on p.student_id=s.id and p.year_id=exam.year_id and p.campus_id=exam.campus_id and lower(btrim(p.class_name))=lower(btrim(exam.class_name)) and lower(btrim(p.section))=lower(btrim(exam.section))
 left join public.assessment_marks m on m.assessment_id=exam.id and m.student_id=s.id
 where s.school_id=exam.school_id and s.deleted_at is null and s.archived_at is null),'[]'::jsonb);
end;$$;

create function public.save_assessment_mark(target_id uuid,target_student uuid,target_score numeric,target_absent boolean default false,target_feedback text default '')
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare exam public.assessments%rowtype;
begin
 select * into exam from public.assessments where id=target_id for update;
 if exam.id is null or exam.published_at is not null or not public.assessment_scope(exam,true) then raise exception 'Only an authorized teacher or admin can mark an unpublished assessment.' using errcode='42501'; end if;
 if not exists(select 1 from public.student_year_placements p join public.students s on s.id=p.student_id where p.student_id=target_student and p.year_id=exam.year_id and p.campus_id=exam.campus_id and s.school_id=exam.school_id and s.deleted_at is null and s.archived_at is null and lower(btrim(p.class_name))=lower(btrim(exam.class_name)) and lower(btrim(p.section))=lower(btrim(exam.section))) then raise exception 'Student is not in this assessment class.' using errcode='42501'; end if;
 if length(coalesce(target_feedback,''))>1000 or (not coalesce(target_absent,false) and (target_score is null or target_score<0 or target_score>exam.maximum_score)) or (coalesce(target_absent,false) and target_score is not null) then raise exception 'Enter a score within the maximum or mark absent.' using errcode='22023'; end if;
 insert into public.assessment_marks(assessment_id,student_id,score,absent,feedback) values(target_id,target_student,target_score,coalesce(target_absent,false),coalesce(target_feedback,''))
 on conflict(assessment_id,student_id) do update set score=excluded.score,absent=excluded.absent,feedback=excluded.feedback,marked_at=now();
 return true;
end;$$;

create function public.publish_assessment(target_id uuid,target_publish boolean)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare exam public.assessments%rowtype; missing_count integer;
begin
 select * into exam from public.assessments where id=target_id for update;
 if exam.id is null or not public.assessment_scope(exam,true) then raise exception 'Assessment is outside your edit scope.' using errcode='42501'; end if;
 if target_publish then
  select count(*) into missing_count from public.students s join public.student_year_placements p on p.student_id=s.id and p.year_id=exam.year_id and p.campus_id=exam.campus_id and lower(btrim(p.class_name))=lower(btrim(exam.class_name)) and lower(btrim(p.section))=lower(btrim(exam.section))
  left join public.assessment_marks m on m.assessment_id=exam.id and m.student_id=s.id where s.school_id=exam.school_id and s.deleted_at is null and s.archived_at is null and m.student_id is null;
  if missing_count>0 then raise exception 'Mark every student or record them absent before publishing.' using errcode='22023'; end if;
 end if;
 update public.assessments set published_at=case when target_publish then now() else null end,updated_at=now() where id=target_id;
 return true;
end;$$;
revoke all on function public.assessment_scope(public.assessments,boolean),public.list_assessments(uuid,text,text),public.save_assessment(uuid,uuid,text,text,text,text,date,numeric),public.assessment_roster(uuid),public.save_assessment_mark(uuid,uuid,numeric,boolean,text),public.publish_assessment(uuid,boolean) from public,anon;
grant execute on function public.list_assessments(uuid,text,text),public.save_assessment(uuid,uuid,text,text,text,text,date,numeric),public.assessment_roster(uuid),public.save_assessment_mark(uuid,uuid,numeric,boolean,text),public.publish_assessment(uuid,boolean) to authenticated;
commit;
