begin;
create function public.school_notice_recipients()
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'name',q.name) order by q.name),'[]'::jsonb)
 from (
 select p.id,p.full_name as name from public.profiles p join public.profiles me on me.id=auth.uid() and me.status='ACTIVE' and me.role in ('ADMIN','PRINCIPAL') and me.school_id=p.school_id where p.status='ACTIVE'
 union all
 select a.user_id,s.first_name || ' ' || s.last_name as name from public.student_accounts a join public.students s on s.id=a.student_id join public.profiles me on me.id=auth.uid() and me.status='ACTIVE' and me.role in ('ADMIN','PRINCIPAL') and me.school_id=s.school_id where s.status='ACTIVE' and s.deleted_at is null and s.archived_at is null
 ) q;
$$;
revoke all on function public.school_notice_recipients() from public,anon;
grant execute on function public.school_notice_recipients() to authenticated;
commit;
