begin;
create function public.get_parent_dashboard()
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
 select jsonb_build_object(
  'studentId',s.student_code,'name',s.first_name || ' ' || s.last_name,'school',sc.name,
  'className',s.class_name,'section',s.section,
  'attendance',coalesce((
   select jsonb_agg(jsonb_build_object('date',session.attendance_date,'status',record.status) order by session.attendance_date desc)
   from public.attendance_records record
   join public.attendance_sessions session on session.id=record.attendance_session_id
   where record.student_id=s.id and session.status='COMPLETED' and session.attendance_date >= current_date-interval '90 days'
  ),'[]'::jsonb),
  'announcements',coalesce((
   select jsonb_agg(jsonb_build_object('id',n.id,'title',n.title,'body',n.body,'date',n.created_at) order by n.created_at desc)
   from public.school_notices n
   where n.school_id=s.school_id and n.kind='ANNOUNCEMENT' and n.created_at>now()-interval '1 year'
    and (n.audience='SCHOOL' or (n.audience='CLASS' and n.campus_id=s.campus_id and n.class_name=s.class_name and n.section=s.section) or (n.audience='ACCOUNT' and n.recipient_id=a.user_id))
  ),'[]'::jsonb)
 )
 from public.student_accounts a
 join public.students s on s.id=a.student_id
 join public.schools sc on sc.id=s.school_id
 where a.user_id=auth.uid() and s.status='ACTIVE' and s.deleted_at is null and s.archived_at is null;
$$;
revoke all on function public.get_parent_dashboard() from public,anon;
grant execute on function public.get_parent_dashboard() to authenticated;
commit;
