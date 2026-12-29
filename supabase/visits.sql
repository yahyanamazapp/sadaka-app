-- Статистика посещений сайта: обезличенный счётчик открытий главной страницы по дням.
-- Применяется один раз в проекте Supabase (SQL Editor или Management API).

create table if not exists public.site_visits (
  day date primary key,
  visits integer not null default 0 check (visits >= 0),
  updated_at timestamptz not null default now()
);

alter table public.site_visits enable row level security;
revoke all on table public.site_visits from anon, authenticated;

create or replace function public.record_visit()
returns boolean
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  v_day date := (now() at time zone 'Europe/Moscow')::date;
begin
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
