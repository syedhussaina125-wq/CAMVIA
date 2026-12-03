begin;

-- Triggers run with their owning table's context. These functions are not API RPCs.
revoke all on function public.enforce_school_calendar_attendance() from public, anon, authenticated;
revoke all on function public.enforce_school_calendar_deadline() from public, anon, authenticated;
revoke all on function public.record_student_year_placement() from public, anon, authenticated;

commit;
