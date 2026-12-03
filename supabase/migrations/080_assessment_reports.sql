begin;
create function public.assessment_report_summary()
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare actor public.profiles%rowtype;
begin
 select * into actor from public.profiles where id=auth.uid() and status='ACTIVE' and role in ('ADMIN','PRINCIPAL');
 if actor.id is null then raise exception 'Academic reports are outside your scope.' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'date',q.exam_date,'title',q.title,'className',q.class_name,'section',q.section,'subject',q.subject_name,'maximumScore',q.maximum_score,'published',q.published_at is not null,'marked',q.marked,'absent',q.absent,'averagePercent',q.average_percent) order by q.exam_date desc,q.title)
 from (select e.id,e.exam_date,e.title,e.class_name,e.section,e.subject_name,e.maximum_score,e.published_at,
 count(m.student_id) marked,count(m.student_id) filter(where m.absent) absent,
 round(avg(100*m.score/e.maximum_score) filter(where not m.absent),1) average_percent
 from public.assessments e left join public.assessment_marks m on m.assessment_id=e.id
 where e.school_id=actor.school_id group by e.id) q),'[]'::jsonb);
end;$$;
revoke all on function public.assessment_report_summary() from public,anon;
grant execute on function public.assessment_report_summary() to authenticated;
commit;
