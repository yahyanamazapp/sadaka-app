-- Статистика посещений сайта: обезличенный счётчик открытий главной страницы по дням.
-- Защита от накрутки и нагрузки: не больше 5 засчитанных открытий с одного IP за 10 минут.
-- Применяется один раз в проекте Supabase (SQL Editor или Management API).

create table if not exists public.site_visits (
  day date primary key,
  visits integer not null default 0 check (visits >= 0),
  updated_at timestamptz not null default now()
);

alter table public.site_visits enable row level security;
revoke all on table public.site_visits from anon, authenticated;

create table if not exists public.site_visit_rate (
  visitor_key text primary key,
  window_start timestamptz not null default now(),
  hits integer not null default 0 check (hits >= 0)
);

create index if not exists site_visit_rate_window_idx on public.site_visit_rate (window_start);
alter table public.site_visit_rate enable row level security;
revoke all on table public.site_visit_rate from anon, authenticated;

create or replace function public.record_visit()
returns boolean
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  v_day date := (now() at time zone 'Europe/Moscow')::date;
  v_now timestamptz := now();
  v_headers_text text;
  v_headers jsonb := '{}'::jsonb;
  v_ip text;
  v_key text;
  v_hits integer;
begin
  v_headers_text := current_setting('request.headers', true);
  if v_headers_text is not null and v_headers_text <> '' then
    begin
      v_headers := v_headers_text::jsonb;
    exception when others then
      v_headers := '{}'::jsonb;
    end;
  end if;

  v_ip := lower(trim(coalesce(
    nullif(v_headers->>'cf-connecting-ip', ''),
    nullif(v_headers->>'x-real-ip', ''),
    nullif(split_part(coalesce(v_headers->>'x-forwarded-for', ''), ',', 1), ''),
    'unknown'
  )));
  if v_ip is null or v_ip = '' then v_ip := 'unknown'; end if;
  v_key := md5(v_ip || ':' || v_day::text);

  insert into public.site_visit_rate as r (visitor_key, window_start, hits)
  values (v_key, v_now, 1)
  on conflict (visitor_key) do update
    set window_start = case
          when r.window_start <= v_now - interval '10 minutes' then v_now
          else r.window_start
        end,
        hits = case
          when r.window_start <= v_now - interval '10 minutes' then 1
          else r.hits + 1
        end
  returning r.hits into v_hits;

  delete from public.site_visit_rate
   where window_start < v_now - interval '1 day'
     and visitor_key <> v_key;

  if v_hits > 5 then
    return false;
  end if;

  insert into public.site_visits (day, visits, updated_at)
  values (v_day, 1, now())
  on conflict (day) do update
    set visits = public.site_visits.visits + 1,
        updated_at = now();
  return true;
end;
$function$;

grant execute on function public.record_visit() to anon, authenticated;

create or replace function public.admin_visits(p_password text)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  v_today date := (now() at time zone 'Europe/Moscow')::date;
  v_total integer := 0;
  v_today_count integer := 0;
  v_week integer := 0;
  v_month integer := 0;
  v_days jsonb;
begin
  if not public.admin_check_password(p_password) then return null; end if;
  select coalesce(sum(visits), 0)::int,
         coalesce(sum(visits) filter (where day = v_today), 0)::int,
         coalesce(sum(visits) filter (where day > v_today - 7), 0)::int,
         coalesce(sum(visits) filter (where day > v_today - 30), 0)::int
    into v_total, v_today_count, v_week, v_month
    from public.site_visits;
  select coalesce(
           jsonb_agg(
             jsonb_build_object('day', to_char(g.d, 'YYYY-MM-DD'), 'visits', coalesce(v.visits, 0))
             order by g.d
           ),
           '[]'::jsonb
         )
    into v_days
    from generate_series((v_today - 29)::timestamp, v_today::timestamp, interval '1 day') as g(d)
    left join public.site_visits v on v.day = g.d::date;
  return jsonb_build_object(
    'total', v_total,
    'today', v_today_count,
    'week', v_week,
    'month', v_month,
    'days', v_days
  );
end;
$function$;

grant execute on function public.admin_visits(text) to anon, authenticated;
