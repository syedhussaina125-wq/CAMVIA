begin;
create or replace function public.assessment_scope(exam public.assessments, edit_required boolean default false)
returns boolean language sql stable security definer set search_path=pg_catalog as $$
 select exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='ACTIVE' and p.school_id=exam.school_id and (not edit_required or exists(select 1 from public.school_years y where y.id=exam.year_id and y.is_current)) and
   (p.role in ('ADMIN','PRINCIPAL') and not edit_required or p.role='ADMIN'
   or p.role='TEACHER' and (not edit_required or exam.author_id=p.id) and (
     exists(select 1 from public.teacher_class_assignments a where a.user_id=p.id and a.active and a.campus_id=exam.campus_id and lower(btrim(a.class_name))=lower(btrim(exam.class_name)) and lower(btrim(a.section))=lower(btrim(exam.section)))
     or exists(select 1 from public.teacher_subject_assignments a where a.user_id=p.id and a.active and a.campus_id=exam.campus_id and lower(btrim(a.class_name))=lower(btrim(exam.class_name)) and lower(btrim(a.section))=lower(btrim(exam.section)) and lower(btrim(a.subject_name))=lower(btrim(exam.subject_name))))));
$$;

commit;
