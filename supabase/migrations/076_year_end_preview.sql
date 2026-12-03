begin;
create function public.preview_school_year_advance(target_label text,target_mapping jsonb)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare actor public.profiles%rowtype; blockers jsonb:='[]'::jsonb; warnings jsonb:='[]'::jsonb;
  current_group record; mapping_row jsonb; mapping_count integer; current_year text;
begin
  select * into actor from public.profiles where id=auth.uid() and status='ACTIVE' and role='ADMIN';
  if actor.id is null then raise exception 'Only the school admin can preview progression.' using errcode='42501'; end if;
  select label into current_year from public.school_years where school_id=actor.school_id and is_current;
  if nullif(btrim(coalesce(target_label,'')),'') is null or length(btrim(target_label))>40 then
    blockers:=blockers||jsonb_build_array('Enter a new academic-year label.');
  elsif exists(select 1 from public.school_years where school_id=actor.school_id and label=btrim(target_label)) then
    blockers:=blockers||jsonb_build_array('This academic-year label already exists.');
  end if;
  if jsonb_typeof(target_mapping)<>'array' then
    return jsonb_build_object('currentYear',current_year,'blockers',blockers||jsonb_build_array('Class mappings are required.'),'warnings',warnings,'students',0,'mappingRows',0);
  end if;
  for current_group in select campus_id,class_name,section,count(*) as student_count from public.students
    where school_id=actor.school_id and status='ACTIVE' and deleted_at is null and archived_at is null
    group by campus_id,class_name,section loop
    select count(*) into mapping_count from jsonb_array_elements(target_mapping) m
      where m->>'campusId'=current_group.campus_id::text
        and lower(btrim(m->>'fromClass'))=lower(btrim(current_group.class_name))
        and lower(btrim(m->>'fromSection'))=lower(btrim(current_group.section));
    if mapping_count<>1 then
      blockers:=blockers||jsonb_build_array(format('%s-%s needs exactly one destination.',current_group.class_name,current_group.section));
    end if;
  end loop;
  for mapping_row in select value from jsonb_array_elements(target_mapping) loop
    if nullif(btrim(mapping_row->>'toClass'),'') is null or nullif(btrim(mapping_row->>'toSection'),'') is null
      or not exists(select 1 from public.campuses where id=(mapping_row->>'campusId')::uuid and school_id=actor.school_id and status='ACTIVE') then
      blockers:=blockers||jsonb_build_array('Every mapping needs a valid campus, destination class, and section.');
    elsif not exists(select 1 from public.school_sections section where section.school_id=actor.school_id and section.active
      and section.campus_id=(mapping_row->>'campusId')::uuid
      and lower(btrim(section.class_name))=lower(btrim(mapping_row->>'toClass'))
      and lower(btrim(section.section))=lower(btrim(mapping_row->>'toSection'))) then
      blockers:=blockers||jsonb_build_array(format('Add destination section %s-%s in School Setup.',mapping_row->>'toClass',mapping_row->>'toSection'));
    end if;
    if not exists(select 1 from public.teacher_class_assignments a where a.school_id=actor.school_id and a.active
      and a.campus_id=(mapping_row->>'campusId')::uuid
      and lower(btrim(a.class_name))=lower(btrim(mapping_row->>'toClass'))
      and lower(btrim(a.section))=lower(btrim(mapping_row->>'toSection'))) then
      warnings:=warnings||jsonb_build_array(format('Assign a class teacher to %s-%s.',mapping_row->>'toClass',mapping_row->>'toSection'));
    end if;
  end loop;
  if jsonb_array_length(target_mapping)=0 then blockers:=blockers||jsonb_build_array('No class mappings were supplied.'); end if;
  return jsonb_build_object(
    'currentYear',current_year,
    'students',(select count(*) from public.students where school_id=actor.school_id and status='ACTIVE' and deleted_at is null and archived_at is null),
    'mappingRows',jsonb_array_length(target_mapping),'blockers',blockers,'warnings',warnings,
    'openHomework',(select count(*) from public.homework_assignments where school_id=actor.school_id and archived_at is null),
    'publishedLessons',(select count(*) from public.timetable_slots t join public.school_years y on y.id=t.year_id and y.is_current
      where t.school_id=actor.school_id and t.published_at is not null)
  );
end;
$$;

create function public.advance_school_year_checked(target_label text,target_mapping jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare actor public.profiles%rowtype; preview jsonb;
begin
  select * into actor from public.profiles where id=auth.uid() and status='ACTIVE' and role='ADMIN';
  if actor.id is null then raise exception 'Only the school admin can advance the year.' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtext(actor.school_id::text));
  preview:=public.preview_school_year_advance(target_label,target_mapping);
  if jsonb_array_length(preview->'blockers')>0 then
    raise exception 'Fix progression preview blockers before advancing.' using errcode='22023';
  end if;
  return public.advance_school_year(target_label,target_mapping);
end;
$$;
revoke all on function public.advance_school_year(text,jsonb) from authenticated;
revoke all on function public.preview_school_year_advance(text,jsonb),public.advance_school_year_checked(text,jsonb) from public,anon;
grant execute on function public.preview_school_year_advance(text,jsonb),public.advance_school_year_checked(text,jsonb) to authenticated;
commit;
