-- Отметка «Проверен администратором»: дата проверки в addresses и address_archive.
-- Применяется один раз в проекте Supabase (SQL Editor или Management API).

alter table public.addresses
  add column if not exists verified_at timestamptz;

alter table public.address_archive
  add column if not exists verified_at timestamptz;

create or replace function public.admin_set_address_verified(
  p_password text,
  p_address_id uuid,
  p_verified boolean
)
returns boolean
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
begin
  if not public.admin_check_password(p_password) then
    return false;
  end if;
  if p_address_id is null or p_verified is null then
    return false;
  end if;
  update public.addresses
     set verified_at = case when p_verified then now() else null end
   where id = p_address_id;
  return found;
end;
$function$;

grant execute on function public.admin_set_address_verified(text, uuid, boolean)
  to anon, authenticated;

create or replace function public.admin_delete_address(p_password text, p_address_id uuid)
returns boolean
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  v_row public.addresses%rowtype;
  v_reports jsonb;
begin
  if not public.admin_check_password(p_password) then return false; end if;
  select * into v_row from public.addresses where id = p_address_id for update;
  if not found then return false; end if;
  select coalesce(jsonb_agg(jsonb_build_object('device_id', r.device_id, 'reason', r.reason, 'comment', r.comment, 'created_at', r.created_at) order by r.created_at), '[]'::jsonb)
    into v_reports from public.address_reports r where r.address_id = p_address_id;
  insert into public.address_archive (id, city, address, who, category, description, contact, is_demo, help_done, help_done_at, hidden, confirmed_at, needed_until, verified_at, created_at, deleted_at, reports, auto_archived)
  values (v_row.id, v_row.city, v_row.address, v_row.who, v_row.category, v_row.description, v_row.contact, v_row.is_demo, v_row.help_done, v_row.help_done_at, v_row.hidden, v_row.confirmed_at, v_row.needed_until, v_row.verified_at, v_row.created_at, now(), v_reports, false)
  on conflict (id) do update
    set city = excluded.city, address = excluded.address, who = excluded.who, category = excluded.category,
        description = excluded.description, contact = excluded.contact, is_demo = excluded.is_demo,
        help_done = excluded.help_done, help_done_at = excluded.help_done_at, hidden = excluded.hidden,
        confirmed_at = excluded.confirmed_at, needed_until = excluded.needed_until,
        verified_at = excluded.verified_at, created_at = excluded.created_at,
        deleted_at = now(), reports = excluded.reports, auto_archived = false;
  delete from public.addresses where id = p_address_id;
  return true;
end;
$function$;

create or replace function public.admin_restore_address(p_password text, p_address_id uuid)
returns boolean
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  v_row public.address_archive%rowtype;
  v_report jsonb;
begin
  if not public.admin_check_password(p_password) then return false; end if;
  select * into v_row from public.address_archive where id = p_address_id for update;
  if not found then return false; end if;
  perform set_config('app.skip_needed_until_check', 'on', true);
  insert into public.addresses (id, city, address, who, category, description, contact, is_demo, help_done, help_done_at, hidden, confirmed_at, needed_until, verified_at, created_at)
  values (v_row.id, v_row.city, v_row.address, v_row.who, v_row.category, v_row.description, v_row.contact, v_row.is_demo, v_row.help_done, v_row.help_done_at, v_row.hidden, v_row.confirmed_at, v_row.needed_until, v_row.verified_at, v_row.created_at)
  on conflict (id) do nothing;
  for v_report in select elem from jsonb_array_elements(coalesce(v_row.reports, '[]'::jsonb)) as t(elem) loop
    insert into public.address_reports (address_id, device_id, reason, comment, created_at)
    values (p_address_id, v_report->>'device_id', v_report->>'reason', coalesce(v_report->>'comment', ''), coalesce((v_report->>'created_at')::timestamptz, now()))
    on conflict (address_id, device_id) do nothing;
  end loop;
  delete from public.address_archive where id = p_address_id;
  return true;
end;
$function$;

create or replace function public.archive_stale_addresses()
returns integer
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  v_row public.addresses%rowtype;
  v_reports jsonb;
  v_count integer := 0;
begin
  perform set_config('app.skip_needed_until_check', 'on', true);
  for v_row in
    select * from public.addresses
     where not help_done
       and coalesce(confirmed_at, created_at) < now() - interval '60 days'
  loop
    select coalesce(jsonb_agg(jsonb_build_object('device_id', r.device_id, 'reason', r.reason, 'comment', r.comment, 'created_at', r.created_at) order by r.created_at), '[]'::jsonb)
      into v_reports from public.address_reports r where r.address_id = v_row.id;
    insert into public.address_archive (id, city, address, who, category, description, contact, is_demo, help_done, help_done_at, hidden, confirmed_at, needed_until, verified_at, created_at, deleted_at, reports, auto_archived)
    values (v_row.id, v_row.city, v_row.address, v_row.who, v_row.category, v_row.description, v_row.contact, v_row.is_demo, v_row.help_done, v_row.help_done_at, v_row.hidden, v_row.confirmed_at, v_row.needed_until, v_row.verified_at, v_row.created_at, now(), v_reports, true)
    on conflict (id) do update
      set deleted_at = now(), reports = excluded.reports,
          verified_at = excluded.verified_at, auto_archived = true;
    delete from public.addresses where id = v_row.id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$function$;

create or replace function public.admin_export_backup(p_password text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  v_result jsonb;
begin
  if not public.admin_check_password(p_password) then return null; end if;
  select jsonb_build_object(
    'version', 1,
    'exported_at', now(),
    'addresses', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'city', a.city, 'address', a.address, 'who', a.who, 'category', a.category,
        'description', a.description, 'contact', a.contact, 'is_demo', a.is_demo,
        'help_done', a.help_done, 'help_done_at', a.help_done_at, 'hidden', a.hidden,
        'confirmed_at', a.confirmed_at, 'needed_until', a.needed_until,
        'verified_at', a.verified_at, 'created_at', a.created_at,
        'reports', coalesce((select jsonb_agg(jsonb_build_object('device_id', r.device_id, 'reason', r.reason, 'comment', r.comment, 'created_at', r.created_at) order by r.created_at) from public.address_reports r where r.address_id = a.id), '[]'::jsonb)
      ) order by a.created_at desc) from public.addresses a
    ), '[]'::jsonb),
    'archive', coalesce((select jsonb_agg(to_jsonb(ar) order by ar.deleted_at desc) from public.address_archive ar), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$function$;

create or replace function public.admin_import_backup(p_password text, p_data jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  v_addr jsonb;
  v_arch jsonb;
  v_rep jsonb;
  v_id uuid;
  v_added_addresses integer := 0;
  v_added_archive integer := 0;
begin
  if not public.admin_check_password(p_password) then
    return jsonb_build_object('ok', false, 'error', 'auth');
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object'
     or not (p_data ? 'addresses') or not (p_data ? 'archive')
     or jsonb_typeof(p_data->'addresses') <> 'array' or jsonb_typeof(p_data->'archive') <> 'array' then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  perform set_config('app.skip_needed_until_check', 'on', true);
  for v_addr in select value from jsonb_array_elements(p_data->'addresses') loop
    begin
      v_id := (v_addr->>'id')::uuid;
      insert into public.addresses (id, city, address, who, category, description, contact, is_demo, help_done, help_done_at, hidden, confirmed_at, needed_until, verified_at, created_at)
      values (v_id, left(btrim(coalesce(v_addr->>'city', '')), 80), left(btrim(coalesce(v_addr->>'address', '')), 160), left(btrim(coalesce(v_addr->>'who', '')), 80), case when v_addr->>'category' in ('food', 'clothing', 'medicine', 'housing', 'other') then v_addr->>'category' else 'other' end, left(btrim(coalesce(v_addr->>'description', '')), 600), left(coalesce(v_addr->>'contact', ''), 120), coalesce((v_addr->>'is_demo')::boolean, false), coalesce((v_addr->>'help_done')::boolean, false), nullif(v_addr->>'help_done_at', '')::timestamptz, coalesce((v_addr->>'hidden')::boolean, false), nullif(v_addr->>'confirmed_at', '')::timestamptz, nullif(v_addr->>'needed_until', '')::date, nullif(v_addr->>'verified_at', '')::timestamptz, coalesce(nullif(v_addr->>'created_at', '')::timestamptz, now()))
      on conflict (id) do nothing;
      if found then
        v_added_addresses := v_added_addresses + 1;
        if v_addr ? 'reports' and jsonb_typeof(v_addr->'reports') = 'array' then
          for v_rep in select value from jsonb_array_elements(v_addr->'reports') loop
            insert into public.address_reports (address_id, device_id, reason, comment, created_at)
            values (v_id, left(coalesce(v_rep->>'device_id', 'imported-device'), 80), case when v_rep->>'reason' in ('not_exists', 'already_done', 'spam', 'other') then v_rep->>'reason' else 'other' end, left(coalesce(v_rep->>'comment', ''), 400), coalesce(nullif(v_rep->>'created_at', '')::timestamptz, now()))
            on conflict (address_id, device_id) do nothing;
          end loop;
        end if;
      end if;
    exception when others then
      continue;
    end;
  end loop;
  for v_arch in select value from jsonb_array_elements(p_data->'archive') loop
    begin
      v_id := (v_arch->>'id')::uuid;
      if exists (select 1 from public.addresses where id = v_id) or exists (select 1 from public.address_archive where id = v_id) then
        continue;
      end if;
      insert into public.address_archive (id, city, address, who, category, description, contact, is_demo, help_done, help_done_at, hidden, confirmed_at, needed_until, verified_at, created_at, deleted_at, reports, auto_archived)
      values (v_id, left(btrim(coalesce(v_arch->>'city', '')), 80), left(btrim(coalesce(v_arch->>'address', '')), 160), left(btrim(coalesce(v_arch->>'who', '')), 80), case when v_arch->>'category' in ('food', 'clothing', 'medicine', 'housing', 'other') then v_arch->>'category' else 'other' end, left(btrim(coalesce(v_arch->>'description', '')), 600), left(coalesce(v_arch->>'contact', ''), 120), coalesce((v_arch->>'is_demo')::boolean, false), coalesce((v_arch->>'help_done')::boolean, false), nullif(v_arch->>'help_done_at', '')::timestamptz, coalesce((v_arch->>'hidden')::boolean, false), nullif(v_arch->>'confirmed_at', '')::timestamptz, nullif(v_arch->>'needed_until', '')::date, nullif(v_arch->>'verified_at', '')::timestamptz, coalesce(nullif(v_arch->>'created_at', '')::timestamptz, now()), coalesce(nullif(v_arch->>'deleted_at', '')::timestamptz, now()), coalesce(v_arch->'reports', '[]'::jsonb), coalesce((v_arch->>'auto_archived')::boolean, false));
      v_added_archive := v_added_archive + 1;
    exception when others then
      continue;
    end;
  end loop;
  return jsonb_build_object('ok', true, 'addresses_added', v_added_addresses, 'archive_added', v_added_archive);
end;
$function$;

create or replace function public.admin_list_reports(p_password text)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  v_result jsonb;
begin
  if not public.admin_check_password(p_password) then return null; end if;
  select coalesce(jsonb_agg(item order by item->>'last_report_at' desc), '[]'::jsonb)
  into v_result
  from (
    select jsonb_build_object(
      'id', a.id,
      'city', a.city,
      'address', a.address,
      'who', a.who,
      'category', a.category,
      'description', a.description,
      'contact', a.contact,
      'help_done', a.help_done,
      'hidden', a.hidden,
      'confirmed_at', a.confirmed_at,
      'needed_until', a.needed_until,
      'verified_at', a.verified_at,
      'created_at', a.created_at,
      'reports', jsonb_agg(jsonb_build_object('reason', r.reason, 'comment', r.comment, 'created_at', r.created_at) order by r.created_at desc),
      'reports_count', count(*),
      'last_report_at', max(r.created_at)
    ) as item
    from public.addresses a
    join public.address_reports r on r.address_id = a.id
    group by a.id
  ) t;
  return v_result;
end;
$function$;
