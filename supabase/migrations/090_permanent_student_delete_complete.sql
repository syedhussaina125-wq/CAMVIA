begin;

create or replace function public.permanently_delete_student_complete(
  p_student_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth
set row_security = off
as $function$
declare
  v_actor public.profiles%rowtype;
  v_student public.students%rowtype;
  v_auth_user_id uuid;
  v_session_ids uuid[];
  v_guardian_ids uuid[];
  v_message_ids uuid[];
begin
  if auth.uid() is null then
    return jsonb_build_object('success', false, 'message', 'Authentication is required.');
  end if;

  select * into v_actor
  from public.profiles
  where id = auth.uid();

  if not found or v_actor.role <> 'ADMIN' or v_actor.status <> 'ACTIVE' then
    return jsonb_build_object('success', false, 'message', 'Only an active Admin can permanently delete a student.');
  end if;

  select * into v_student
  from public.students
  where id = p_student_id;

  if not found then
    return jsonb_build_object('success', false, 'message', 'Student record was not found.');
  end if;

  if v_student.school_id <> v_actor.school_id then
    return jsonb_build_object('success', false, 'message', 'Cross-school permanent deletion is not permitted.');
  end if;

  -- Capture linked student portal auth_user_id before deleting student_accounts
  if to_regclass('public.student_accounts') is not null then
    select user_id into v_auth_user_id
    from public.student_accounts
    where student_id = p_student_id;
  end if;

  -- 1. Assessment marks
  if to_regclass('public.assessment_marks') is not null then
    delete from public.assessment_marks where student_id = p_student_id;
  end if;

  -- 2. Homework submissions
  if to_regclass('public.homework_submissions') is not null then
    delete from public.homework_submissions where student_id = p_student_id;
  end if;

  -- 3. Fee payments, invoice items, and invoices (FK-safe order)
  if to_regclass('public.fee_payments') is not null then
    delete from public.fee_payments where student_id = p_student_id;
  end if;
  if to_regclass('public.fee_invoice_items') is not null and to_regclass('public.fee_invoices') is not null then
    delete from public.fee_invoice_items
    where invoice_id in (select id from public.fee_invoices where student_id = p_student_id);
  end if;
  if to_regclass('public.fee_invoices') is not null then
    delete from public.fee_invoices where student_id = p_student_id;
  end if;

  -- 4. Attendance records + orphaned attendance sessions
  if to_regclass('public.attendance_records') is not null then
    select array_agg(distinct attendance_session_id) into v_session_ids
    from public.attendance_records
    where student_id = p_student_id;

    delete from public.attendance_records where student_id = p_student_id;

    if v_session_ids is not null and to_regclass('public.attendance_sessions') is not null then
      delete from public.attendance_sessions s
      where s.id = any(v_session_ids)
        and not exists (
          select 1 from public.attendance_records r where r.attendance_session_id = s.id
        );
    end if;
  end if;

  -- 5. Communication events, recipients, and exclusive messages
  if to_regclass('public.communication_messages') is not null then
    select array_agg(id) into v_message_ids
    from public.communication_messages
    where student_id = p_student_id;
  end if;
  if v_message_ids is not null and to_regclass('public.communication_events') is not null then
    delete from public.communication_events where message_id = any(v_message_ids);
  end if;
  if to_regclass('public.communication_recipients') is not null then
    delete from public.communication_recipients where student_id = p_student_id;
  end if;
  if v_message_ids is not null and to_regclass('public.communication_messages') is not null then
    delete from public.communication_messages m
    where m.id = any(v_message_ids)
      and not exists (
        select 1 from public.communication_recipients r where r.message_id = m.id
      );
  end if;

  -- 6. Student guardians + exclusive guardians
  if to_regclass('public.student_guardians') is not null then
    select array_agg(distinct guardian_id) into v_guardian_ids
    from public.student_guardians
    where student_id = p_student_id;

    delete from public.student_guardians where student_id = p_student_id;

    if v_guardian_ids is not null and to_regclass('public.guardians') is not null then
      delete from public.guardians g
      where g.id = any(v_guardian_ids)
        and not exists (
          select 1 from public.student_guardians sg where sg.guardian_id = g.id
        );
    end if;
  end if;

  -- 7. Student-specific cards, placements, and portal account mapping
  if to_regclass('public.student_id_card_photos') is not null then
    delete from public.student_id_card_photos where student_id = p_student_id;
  end if;
  if to_regclass('public.student_attendance_qr_cards') is not null then
    delete from public.student_attendance_qr_cards where student_id = p_student_id;
  end if;
  if to_regclass('public.student_year_placements') is not null then
    delete from public.student_year_placements where student_id = p_student_id;
  end if;
  if to_regclass('public.student_accounts') is not null then
    delete from public.student_accounts where student_id = p_student_id;
  end if;

  -- 8. Unlink parent registrations / admissions
  if to_regclass('public.parent_registrations') is not null then
    update public.parent_registrations set created_student_id = null where created_student_id = p_student_id;
  end if;

  -- 9. Delete the student record itself
  delete from public.students where id = p_student_id;

  -- 10. Delete the student's Supabase Auth user (strictly student accounts only)
  if v_auth_user_id is not null then
    delete from auth.users
    where id = v_auth_user_id
      and (
        raw_app_meta_data->>'camvia_account_type' = 'student'
        or email like '%@students.camvia.invalid'
      );
  end if;

  return jsonb_build_object(
    'success', true,
    'student_id', p_student_id,
    'deleted_auth_user_id', v_auth_user_id
  );
exception
  when others then
    return jsonb_build_object(
      'success', false,
      'message', coalesce(sqlerrm, 'Permanent deletion failed.')
    );
end;
$function$;

revoke all on function public.permanently_delete_student_complete(uuid) from public, anon;
grant execute on function public.permanently_delete_student_complete(uuid) to authenticated;

commit;
