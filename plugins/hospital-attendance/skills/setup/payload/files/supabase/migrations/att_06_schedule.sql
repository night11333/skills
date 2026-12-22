-- 근태관리 스킬: 근무표(완성본 ④의 근무표 부분만 뗀 것). 월 마감과 급여는 넣지 않는다.
-- 원칙
--   1. 화면은 표를 읽기만 한다. 쓰기는 아래 함수(schedule_save, schedule_publish)가 한다.
--   2. 근무표는 실장·팀장 이상이 쓰고, 직원은 공개한 달과 자기의 지난 날만 읽는다.
--   3. 근무표에 근무 종류가 적힌 날은 직원의 기본 근무 대신 근무표를 따른다(출퇴근 판정, 휴가 일수, 필수 인원).
--   4. 근무표 자동 작성은 화면(src/domain/autoSchedule.ts)이 칸을 만들고 schedule_save로 저장한다.

create table medipeople.schedules (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null,
  work_date date not null,
  shift_code text check (shift_code is null or length(btrim(shift_code)) between 1 and 8),
  off boolean not null default false,
  start_time time,
  end_time time,
  break_min integer not null default 0 check (break_min between 0 and 600),
  memo text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid(),
  updated_name text,
  -- 외래 키에 이름을 붙여 둔다. 표를 이어 읽을 때 이 이름으로 길을 정한다(개발 계획 2-6의 1번).
  constraint schedules_employee_id_fkey foreign key (employee_id) references medipeople.employees (id),
  constraint schedules_one_per_day unique (employee_id, work_date),
  constraint schedules_has_time check (shift_code is null or off or (start_time is not null and end_time is not null))
);
create index schedules_work_date_idx on medipeople.schedules (work_date);
comment on table medipeople.schedules is '근무표. 직원 한 명의 하루가 한 줄이다. 근무 종류(shift_code)가 적힌 날은 직원의 기본 근무 대신 이 줄의 시각으로 판정한다. 줄이 없거나 근무 종류가 빈 날은 기본 근무로 본다.';
comment on column medipeople.schedules.shift_code is '병원 설정의 근무 종류 코드. 시각과 휴게는 저장할 때 근무 종류에서 옮겨 적는다(나중에 근무 종류를 고쳐도 이미 짠 근무표는 바뀌지 않는다). 비어 있으면 칸을 비운 것이다(줄은 지우지 않고 누가 비웠는지 남긴다).';

create table medipeople.schedule_months (
  month text primary key check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  published boolean not null default false,
  published_at timestamptz,
  published_by uuid,
  published_name text
);
comment on table medipeople.schedule_months is '근무표를 직원에게 공개한 달. 공개하기 전에는 실장·팀장 이상만 본다.';


-- 병원 설정의 근무 종류. 설정에 아직 없으면 기본 여섯 개를 돌려준다. 화면의 기본값(src/domain/settings.ts의 DEFAULT_SETTINGS.shifts)과 같다.
create or replace function medipeople_private.shift_types()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select s.data -> 'shifts' from medipeople.hospital_settings s
      where s.id = 1 and jsonb_typeof(s.data -> 'shifts') = 'array' and jsonb_array_length(s.data -> 'shifts') > 0),
    jsonb_build_array(
      jsonb_build_object('code', 'D', 'name', '주간', 'start', '09:00', 'end', '18:00', 'break_min', 60, 'off', false),
      jsonb_build_object('code', 'M', 'name', '오전', 'start', '09:00', 'end', '13:00', 'break_min', 0, 'off', false),
      jsonb_build_object('code', 'A', 'name', '오후', 'start', '13:00', 'end', '21:00', 'break_min', 60, 'off', false),
      jsonb_build_object('code', 'L', 'name', '야간진료', 'start', '12:00', 'end', '21:00', 'break_min', 60, 'off', false),
      jsonb_build_object('code', 'S', 'name', '토요일', 'start', '09:00', 'end', '15:00', 'break_min', 30, 'off', false),
      jsonb_build_object('code', 'OFF', 'name', '휴무', 'start', '', 'end', '', 'break_min', 0, 'off', true)))
$$;


-- 달 글자(YYYY-MM)가 맞는지 보고 그 달의 첫날을 돌려준다. 틀리면 오류를 던진다.
create or replace function medipeople_private.month_first(m text)
returns date
language plpgsql
immutable
set search_path = ''
as $$
begin
  if m is null or m !~ '^\d{4}-(0[1-9]|1[0-2])$' then
    raise exception '달을 확인해 주세요(예: 2026-11).' using errcode = 'P0001';
  end if;
  return (m || '-01')::date;
end
$$;

create trigger schedules_touch before update on medipeople.schedules for each row execute function medipeople_private.touch();

--   근무표에서 바뀐 것: 근무표에 근무 종류가 적힌 날은 근무표를 따른다(근무로 정한 날은 세고, 휴무로 정한 날은 세지 않는다).
--   근무표가 빈 날은 att_03과 같다: 근무 요일이 아닌 날과 공휴일을 뺀다.
--   재직 기간 밖과 휴직 중인 날은 근무표가 있어도 뺀다.
create or replace function medipeople_private.leave_work_days(p_employee uuid, p_start date, p_end date)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from medipeople.employees e
    cross join generate_series(p_start::timestamp, p_end::timestamp, interval '1 day') g
    left join medipeople.schedules sc on sc.employee_id = e.id and sc.work_date = g::date
  where e.id = p_employee
    and case
      when sc.shift_code is not null then not sc.off
      else (array['일', '월', '화', '수', '목', '금', '토'])[extract(dow from g)::integer + 1] = any (e.work_days)
        and not medipeople_private.is_holiday(g::date)
    end
    and g::date >= e.hire_date
    and (e.leave_date is null or g::date <= e.leave_date)
    and case
      when exists (select 1 from medipeople.employee_absences a where a.employee_id = e.id and a.removed_at is null)
        then not exists (
          select 1 from medipeople.employee_absences a
          where a.employee_id = e.id and a.removed_at is null and a.start_date <= g::date and (a.end_date is null or g::date <= a.end_date))
      else e.status <> '휴직'
    end
$$;


revoke all on function
  medipeople_private.shift_types(),
  medipeople_private.month_first(text)
  from public, anon, authenticated;

-- 근무표의 칸을 한꺼번에 저장한다. 실장·팀장 이상만 한다.
--   p_cells: [{ "employee_id": "...", "work_date": "2026-12-01", "shift_code": "D", "memo": "..." }, ...]
--   shift_code를 비우면 그 칸을 비운다(직원의 기본 근무로 돌아간다). 줄은 남기고 근무 종류만 비운다.
--   시각과 휴게는 병원 설정의 근무 종류에서 옮겨 적는다. 설정에 없는 코드는 받지 않는다.
create or replace function medipeople.schedule_save(p_cells jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_shifts jsonb;
  v_cell jsonb;
  v_shift jsonb;
  v_emp uuid;
  v_date date;
  v_code text;
  v_off boolean;
  n integer := 0;
begin
  if not medipeople_private.at_least('manager') then
    raise exception '근무표는 실장·팀장 이상만 고칠 수 있어요.' using errcode = '42501';
  end if;
  if p_cells is null or jsonb_typeof(p_cells) <> 'array' then
    raise exception '저장할 칸이 없어요.' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_cells) > 5000 then
    raise exception '한 번에 5,000칸까지만 저장할 수 있어요.' using errcode = 'P0001';
  end if;
  v_shifts := medipeople_private.shift_types();

  for v_cell in select * from jsonb_array_elements(p_cells) loop
    v_emp := (v_cell ->> 'employee_id')::uuid;
    v_date := (v_cell ->> 'work_date')::date;
    v_code := nullif(btrim(coalesce(v_cell ->> 'shift_code', '')), '');
    if v_emp is null or v_date is null then
      raise exception '직원과 날짜를 확인해 주세요.' using errcode = 'P0001';
    end if;
    if not exists (select 1 from medipeople.employees e where e.id = v_emp) then
      raise exception '직원을 찾을 수 없어요.' using errcode = 'P0001';
    end if;
    if v_code is null then
      -- 짠 적이 없는 칸은 그대로 두고, 짠 적이 있는 칸만 비운다.
      update medipeople.schedules sc
        set shift_code = null, off = false, start_time = null, end_time = null, break_min = 0, memo = null,
            updated_by = (select auth.uid()), updated_name = medipeople_private.my_name()
        where sc.employee_id = v_emp and sc.work_date = v_date and sc.shift_code is not null;
    else
      select x.item into v_shift from jsonb_array_elements(coalesce(v_shifts, '[]'::jsonb)) as x(item) where x.item ->> 'code' = v_code limit 1;
      if v_shift is null then
        raise exception '근무 종류 ''%''가 병원 설정에 없어요.', v_code using errcode = 'P0001';
      end if;
      v_off := coalesce((v_shift ->> 'off')::boolean, false);
      if not v_off and (nullif(v_shift ->> 'start', '') is null or nullif(v_shift ->> 'end', '') is null) then
        raise exception '근무 종류 ''%''의 시각이 비어 있어요. 병원 설정에서 고쳐 주세요.', v_code using errcode = 'P0001';
      end if;
      insert into medipeople.schedules (employee_id, work_date, shift_code, off, start_time, end_time, break_min, memo, updated_by, updated_name)
        values (
          v_emp, v_date, v_code, v_off,
          case when v_off then null else (v_shift ->> 'start')::time end,
          case when v_off then null else (v_shift ->> 'end')::time end,
          case when v_off then 0 else coalesce((v_shift ->> 'break_min')::integer, 0) end,
          nullif(btrim(coalesce(v_cell ->> 'memo', '')), ''),
          (select auth.uid()), medipeople_private.my_name())
        on conflict on constraint schedules_one_per_day do update
          set shift_code = excluded.shift_code, off = excluded.off, start_time = excluded.start_time, end_time = excluded.end_time,
              break_min = excluded.break_min, memo = excluded.memo, updated_by = excluded.updated_by, updated_name = excluded.updated_name;
    end if;
    n := n + 1;
  end loop;
  return n;
end
$$;

-- 그 달의 근무표를 직원에게 공개하거나 다시 감춘다. 실장·팀장 이상만 한다.
create or replace function medipeople.schedule_publish(p_month text, p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not medipeople_private.at_least('manager') then
    raise exception '근무표는 실장·팀장 이상만 공개할 수 있어요.' using errcode = '42501';
  end if;
  perform medipeople_private.month_first(p_month);
  insert into medipeople.schedule_months (month, published, published_at, published_by, published_name)
    values (p_month, coalesce(p_on, true), now(), (select auth.uid()), medipeople_private.my_name())
    on conflict (month) do update
      set published = excluded.published, published_at = excluded.published_at, published_by = excluded.published_by, published_name = excluded.published_name;
end
$$;


revoke all on function
  medipeople.schedule_save(jsonb),
  medipeople.schedule_publish(text, boolean)
  from public, anon;
grant execute on function
  medipeople.schedule_save(jsonb),
  medipeople.schedule_publish(text, boolean)
  to authenticated;

alter table medipeople.schedules enable row level security;
alter table medipeople.schedule_months enable row level security;

-- 로그인한 사람은 읽기만 한다. 넣기·고치기·지우기 권한은 주지 않는다(위의 함수만 쓴다).
revoke all on medipeople.schedules, medipeople.schedule_months from anon, authenticated;
grant select on medipeople.schedules, medipeople.schedule_months to authenticated;


-- 근무표: 실장·팀장 이상은 모두 읽는다. 직원은 공개한 달의 근무표와, 자기 근무표 가운데 오늘까지의 날만 읽는다.
--   (지난 날의 출퇴근 판정이 실장이 보는 것과 같아야 해서 자기의 지난 날은 공개와 상관없이 읽는다.)
create policy schedules_read on medipeople.schedules
  for select to authenticated
  using (
    (select medipeople_private.at_least('manager'))
    or (
      (select medipeople_private.at_least('staff'))
      and (
        exists (select 1 from medipeople.schedule_months m where m.month = to_char(work_date, 'YYYY-MM') and m.published)
        or (employee_id = (select medipeople_private.my_employee_id()) and work_date <= (now() at time zone 'Asia/Seoul')::date)
      )
    )
  );

-- 어느 달을 공개했는지, 어느 달을 마감했는지는 직원도 읽는다(단말기 계정은 읽지 못한다).
create policy schedule_months_read on medipeople.schedule_months
  for select to authenticated
  using ((select medipeople_private.at_least('staff')));

-- 근무표: 직원이 공개한 달의 근무표를 볼 때 쓰는 함수
-- 직원은 직원 명부에서 자기 줄만 읽는다(①의 RLS). 근무표에는 같이 일하는 사람의 이름이 있어야 해서,
-- 공개한 달에 한해 이름과 부서, 승인된 휴가의 날짜만 돌려준다. 휴가 종류와 사유는 돌려주지 않는다.
-- 실장·팀장 이상은 공개하기 전에도 받는다.

create or replace function medipeople.schedule_board(p_month text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_from date;
  v_to date;
  v_published boolean;
begin
  if not medipeople_private.at_least('staff') then
    raise exception '근무표를 볼 권한이 없어요.' using errcode = '42501';
  end if;
  v_from := medipeople_private.month_first(p_month);
  v_to := (v_from + interval '1 month' - interval '1 day')::date;
  v_published := exists (select 1 from medipeople.schedule_months m where m.month = p_month and m.published);
  if not v_published and not medipeople_private.at_least('manager') then
    return jsonb_build_object('published', false, 'people', '[]'::jsonb, 'leaves', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'published', v_published,
    'people', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name, 'dept', e.dept) order by e.dept nulls last, e.name)
      from medipeople.employees e
      where e.hire_date <= v_to
        and (e.leave_date is null or e.leave_date >= v_from)
        and not (e.status = '퇴사' and e.leave_date is null)), '[]'::jsonb),
    'leaves', coalesce((
      select jsonb_agg(jsonb_build_object(
        'employee_id', r.employee_id, 'start_date', r.start_date, 'end_date', r.end_date,
        'partial', r.leave_type in ('오전반차', '오후반차', '반반차')))
      from medipeople.leave_requests r
      where r.status = '승인' and r.start_date <= v_to and r.end_date >= v_from), '[]'::jsonb));
end
$$;

revoke all on function medipeople.schedule_board(text) from public, anon;
grant execute on function medipeople.schedule_board(text) to authenticated;
