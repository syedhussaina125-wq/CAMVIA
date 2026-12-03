-- Class teachers alone manage attendance; subject teachers can span classes.
create unique index if not exists one_active_class_teacher_per_section
  on public.teacher_class_assignments (school_id, campus_id, lower(btrim(class_name)), lower(btrim(section)))
  where active;

create table public.teacher_subject_assignments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  campus_id uuid not null references public.campuses(id) on delete cascade,
  class_name text not null,
  section text not null,
  subject_name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint teacher_subject_assignment_unique unique (user_id, school_id, campus_id, class_name, section, subject_name)
);
create index teacher_subject_assignments_user_idx on public.teacher_subject_assignments (user_id, active);
alter table public.teacher_subject_assignments enable row level security;
create policy teacher_subject_assignments_read on public.teacher_subject_assignments for select to authenticated
  using (user_id = auth.uid() or exists (select 1 from public.profiles p where p.id = auth.uid() and p.school_id = teacher_subject_assignments.school_id and p.status = 'ACTIVE' and p.role in ('ADMIN', 'PRINCIPAL')));
revoke all on public.teacher_subject_assignments from anon;
grant select on public.teacher_subject_assignments to authenticated;

create or replace function public.update_school_user(
  target_user_id uuid,
  target_email text,
  target_full_name text,
  target_role text,
  target_status text,
  target_campus_id uuid,
  target_assignment_scopes jsonb default '[]'::jsonb,
  target_subject_scopes jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth
set row_security = off
as $function$
declare
  actor public.profiles%rowtype;
  target public.profiles%rowtype;
  active_admin_count integer;
  scope jsonb;
  assignment_campus_id uuid;
  assignment_class_name text;
  assignment_section text;
  subject_name text;
  normalized_email text;
  normalized_full_name text;
  normalized_role text;
  normalized_status text;
begin
  select profile.*
  into actor
  from public.profiles as profile
  where profile.id = auth.uid()
    and profile.status = 'ACTIVE'
    and profile.role = 'ADMIN'
    and profile.organization_id is not null
    and profile.school_id is not null;

  if not found then
    raise exception 'Only an active school administrator can manage users.'
      using errcode = '42501';
  end if;

  normalized_email := lower(nullif(btrim(target_email), ''));
  normalized_full_name := nullif(btrim(target_full_name), '');
  normalized_role := upper(btrim(target_role));
  normalized_status := upper(btrim(target_status));

  if normalized_email is null or normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Enter a valid email address.'
      using errcode = '22023';
  end if;

  if normalized_full_name is null or length(normalized_full_name) > 160 then
    raise exception 'Enter a valid full name.'
      using errcode = '22023';
  end if;

  if normalized_role not in ('ADMIN', 'PRINCIPAL', 'FINANCE', 'TEACHER')
    or normalized_status not in ('ACTIVE', 'INACTIVE')
  then
    raise exception 'Select a supported role and status.'
      using errcode = '22023';
  end if;

  if target_assignment_scopes is null or jsonb_typeof(target_assignment_scopes) <> 'array' then
    raise exception 'Teacher assignments must be supplied as a list.'
      using errcode = '22023';
  end if;

  if target_subject_scopes is null or jsonb_typeof(target_subject_scopes) <> 'array' then
    raise exception 'Subject assignments must be supplied as a list.' using errcode = '22023';
  end if;
  if normalized_role <> 'TEACHER' and jsonb_array_length(target_subject_scopes) > 0 then
    raise exception 'Only teachers can have subject assignments.' using errcode = '22023';
  end if;

  if normalized_role <> 'TEACHER' and jsonb_array_length(target_assignment_scopes) > 0 then
    raise exception 'Only teacher accounts can have class assignments.'
      using errcode = '22023';
  end if;

  select profile.*
  into target
  from public.profiles as profile
  where profile.id = target_user_id
    and profile.organization_id = actor.organization_id
    and profile.school_id = actor.school_id
  for update;

  if not found then
    raise exception 'The selected user is outside your school.'
      using errcode = '42501';
  end if;

  if exists (
    select 1
    from public.profiles as profile
    where lower(profile.email) = normalized_email
      and profile.id <> target.id
      and profile.organization_id = actor.organization_id
  ) then
    raise exception 'This email is already in use.'
      using errcode = '23505';
  end if;

  if target.id = actor.id
    and (normalized_role <> target.role or normalized_status <> target.status)
  then
    raise exception 'You cannot change your own role or account status.'
      using errcode = '42501';
  end if;

  if target_campus_id is not null and not exists (
    select 1
    from public.campuses as campus
    where campus.id = target_campus_id
      and campus.organization_id = actor.organization_id
      and campus.school_id = actor.school_id
      and campus.status = 'ACTIVE'
  ) then
    raise exception 'The selected campus is outside the active school scope.'
      using errcode = '42501';
  end if;

  for scope in select value from jsonb_array_elements(target_assignment_scopes)
  loop
    assignment_campus_id := nullif(scope->>'campus_id', '')::uuid;
    assignment_class_name := nullif(btrim(scope->>'class_name'), '');
    assignment_section := nullif(btrim(scope->>'section'), '');

    if assignment_campus_id is null
      or assignment_class_name is null
      or assignment_section is null
      or length(assignment_class_name) > 100
      or length(assignment_section) > 40
      or not exists (
        select 1
        from public.campuses as campus
        where campus.id = assignment_campus_id
          and campus.organization_id = actor.organization_id
          and campus.school_id = actor.school_id
          and campus.status = 'ACTIVE'
      )
    then
      raise exception 'A teacher assignment is invalid or outside the active school scope.'
        using errcode = '42501';
    end if;
  end loop;

  if exists (
    select 1
    from jsonb_array_elements(target_assignment_scopes) as item(value)
    group by
      item.value->>'campus_id',
      btrim(item.value->>'class_name'),
      btrim(item.value->>'section')
    having count(*) > 1
  ) then
    raise exception 'Teacher assignment scopes must not contain duplicates.'
      using errcode = '22023';
  end if;

  for scope in select value from jsonb_array_elements(target_subject_scopes) loop
    assignment_campus_id := nullif(scope->>'campus_id', '')::uuid;
    assignment_class_name := nullif(btrim(scope->>'class_name'), '');
    assignment_section := nullif(btrim(scope->>'section'), '');
    subject_name := nullif(btrim(scope->>'subject_name'), '');
    if assignment_campus_id is null or assignment_class_name is null or assignment_section is null or subject_name is null
      or length(assignment_class_name) > 100 or length(assignment_section) > 40 or length(subject_name) > 100
      or not exists (select 1 from public.campuses c where c.id = assignment_campus_id and c.organization_id = actor.organization_id and c.school_id = actor.school_id and c.status = 'ACTIVE')
    then
      raise exception 'A subject assignment is invalid or outside the active school scope.' using errcode = '22023';
    end if;
  end loop;
  if exists (
    select 1 from jsonb_array_elements(target_subject_scopes) as item(value)
    group by item.value->>'campus_id', lower(btrim(item.value->>'class_name')), lower(btrim(item.value->>'section')), lower(btrim(item.value->>'subject_name'))
    having count(*) > 1
  ) then
    raise exception 'Subject assignments must not contain duplicates.' using errcode = '22023';
  end if;

  if target.role = 'ADMIN'
    and target.status = 'ACTIVE'
    and (normalized_role <> 'ADMIN' or normalized_status <> 'ACTIVE')
  then
    perform pg_advisory_xact_lock(hashtextextended(actor.school_id::text, 0));

    select count(*)::integer
    into active_admin_count
    from public.profiles as profile
    where profile.organization_id = actor.organization_id
      and profile.school_id = actor.school_id
      and profile.role = 'ADMIN'
      and profile.status = 'ACTIVE';

    if active_admin_count <= 1 then
      raise exception 'The last active school administrator cannot be demoted or deactivated.'
        using errcode = '42501';
    end if;
  end if;

  update public.profiles
  set email = normalized_email,
      full_name = normalized_full_name,
      role = normalized_role,
      status = normalized_status,
      campus_id = target_campus_id
  where id = target.id;

  delete from public.user_roles
  where user_id = target.id;

  insert into public.user_roles (user_id, role)
  values (target.id, normalized_role);

  update public.teacher_class_assignments
  set active = false
  where user_id = target.id
    and active;

  for scope in select value from jsonb_array_elements(target_assignment_scopes)
  loop
    assignment_campus_id := (scope->>'campus_id')::uuid;
    assignment_class_name := btrim(scope->>'class_name');
    assignment_section := btrim(scope->>'section');

    insert into public.teacher_class_assignments (
      user_id,
      school_id,
      campus_id,
      class_name,
      section,
      active
    )
    values (
      target.id,
      actor.school_id,
      assignment_campus_id,
      assignment_class_name,
      assignment_section,
      normalized_role = 'TEACHER' and normalized_status = 'ACTIVE'
    )
    on conflict (user_id, school_id, campus_id, class_name, section)
    do update set active = excluded.active;
  end loop;

  update public.teacher_subject_assignments set active = false where user_id = target.id and active;
  for scope in select value from jsonb_array_elements(target_subject_scopes) loop
    insert into public.teacher_subject_assignments (user_id, school_id, campus_id, class_name, section, subject_name, active)
    values (target.id, actor.school_id, (scope->>'campus_id')::uuid, btrim(scope->>'class_name'), btrim(scope->>'section'), btrim(scope->>'subject_name'), normalized_role = 'TEACHER' and normalized_status = 'ACTIVE')
    on conflict (user_id, school_id, campus_id, class_name, section, subject_name)
    do update set active = excluded.active;
  end loop;

  if target.role <> normalized_role then
    insert into public.user_management_audit (actor_id, target_id, event_type, details)
    values (
      actor.id,
      target.id,
      'USER_ROLE_CHANGED',
      jsonb_build_object('from_role', target.role, 'to_role', normalized_role)
    );
  end if;

  if target.status = 'ACTIVE' and normalized_status = 'INACTIVE' then
    insert into public.user_management_audit (actor_id, target_id, event_type, details)
    values (actor.id, target.id, 'USER_DEACTIVATED', '{}'::jsonb);
  elsif target.email <> normalized_email
    or target.full_name <> normalized_full_name
    or target.status <> normalized_status
    or target.campus_id is distinct from target_campus_id
    or target.role <> normalized_role
    or target_assignment_scopes <> '[]'::jsonb
    or target_subject_scopes <> '[]'::jsonb
  then
    insert into public.user_management_audit (actor_id, target_id, event_type, details)
    values (
      actor.id,
      target.id,
      'USER_UPDATED',
      jsonb_build_object(
        'email', normalized_email,
        'role', normalized_role,
        'status', normalized_status,
        'campus_id', target_campus_id,
        'full_name', normalized_full_name
      )
    );
  end if;

  return jsonb_build_object(
    'id', target.id,
    'email', normalized_email,
    'full_name', normalized_full_name,
    'role', normalized_role,
    'status', normalized_status,
    'campus_id', target_campus_id
  );
end;
$function$;

revoke all on function public.update_school_user(uuid, text, text, text, text, uuid, jsonb) from public, anon, authenticated;
drop function public.update_school_user(uuid, text, text, text, text, uuid, jsonb);
revoke all on function public.update_school_user(uuid, text, text, text, text, uuid, jsonb, jsonb) from public, anon;
grant execute on function public.update_school_user(uuid, text, text, text, text, uuid, jsonb, jsonb) to authenticated;
