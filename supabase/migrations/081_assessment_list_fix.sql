begin;
create or replace function public.list_assessments(target_campus uuid default null,target_class text default null,target_section text default null)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare actor public.profiles%rowtype; viewer_student_id uuid; result jsonb;
begin
 select * into actor from public.profiles where id=auth.uid() and status='ACTIVE';
 select a.student_id into viewer_student_id from public.student_accounts a join public.students s on s.id=a.student_id where a.user_id=auth.uid() and s.status='ACTIVE' and s.deleted_at is null and s.archived_at is null;
 if actor.id is null and viewer_student_id is null then raise exception 'Assessment access denied.' using errcode='42501'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'yearId',e.year_id,'campusId',e.campus_id,'className',e.class_name,'section',e.section,'subject',e.subject_name,'title',e.title,'date',e.exam_date,'maximumScore',e.maximum_score,'publishedAt',e.published_at,'authorId',e.author_id,'studentScore',m.score,'studentAbsent',m.absent,'studentFeedback',m.feedback) order by e.exam_date desc,e.created_at desc),'[]'::jsonb) into result
 from public.assessments e left join public.assessment_marks m on m.assessment_id=e.id and m.student_id=viewer_student_id
 where (target_campus is null or e.campus_id=target_campus) and (target_class is null or lower(btrim(e.class_name))=lower(btrim(target_class))) and (target_section is null or lower(btrim(e.section))=lower(btrim(target_section)))
 and (actor.id is not null and public.assessment_scope(e,false) or viewer_student_id is not null and e.published_at is not null and exists(select 1 from public.student_year_placements p where p.student_id=viewer_student_id and p.year_id=e.year_id and p.campus_id=e.campus_id and lower(btrim(p.class_name))=lower(btrim(e.class_name)) and lower(btrim(p.section))=lower(btrim(e.section))));
 return result;
end;$$;

commit;
