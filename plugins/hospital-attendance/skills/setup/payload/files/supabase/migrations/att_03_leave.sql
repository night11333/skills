-- ③ 휴가·연차: 휴가 신청, 연차 조정·대체휴무, 휴직 기간, 공휴일 표와 권한(RLS)
-- 원칙
--   1. 화면은 표를 읽기만 한다. 쓰기는 모두 아래 함수가 한다(누가, 언제, 왜 바꿨는지 남기려고).
--   2. 직원은 자기 휴가만 읽는다. 실장·팀장 이상은 모두 읽는다.
--   3. 자기 신청은 누구도 스스로 승인하지 못한다. 승인하는 사람은 병원 설정(leave.approver)이 정한다.
--   4. 상태, 처리한 사람, 사용 일수는 화면이 보낸 값을 믿지 않고 여기서 정한다.
--   5. 지우는 대신 '취소'나 '뺌' 표시를 남긴다.
--   6. 연차가 며칠 발생하는지는 화면(src/domain/leave.ts)이 계산한다. 관리용 추정이라 DB는 그 숫자로 막지 않는다.
--      대체휴무는 표에 적힌 일수를 더하고 빼면 되므로 DB가 남은 일수를 확인한다.

-- ---------------------------------------------------------------------------
-- 표
-- ---------------------------------------------------------------------------

create table medipeople.leave_requests (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null,
  leave_type text not null check (leave_type in ('연차', '오전반차', '오후반차', '반반차', '대체휴무', '병가', '경조사', '공가', '무급휴가', '생리휴가', '배우자 출산휴가', '가족돌봄휴가')),
  start_date date not null,
  end_date date not null,
  days numeric(6, 2) not null check (days > 0),
  reason text,
  status text not null default '신청' check (status in ('신청', '승인', '반려', '취소', '변경제안')),
  proxy boolean not null default false,
  entered_by uuid default auth.uid(),
  entered_name text,
  decided_by uuid,
  decided_name text,
  decided_at timestamptz,
  decide_note text,
  proposed_start date,
  proposed_end date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- 외래 키에 이름을 붙여 둔다. 표를 이어 읽을 때 이 이름으로 길을 정한다(개발 계획 2-6의 1번).
  constraint leave_requests_employee_id_fkey foreign key (employee_id) references medipeople.employees (id),
  constraint leave_requests_range check (end_date >= start_date),
  constraint leave_requests_proposal_pair check ((proposed_start is null) = (proposed_end is null))
);
create index leave_requests_employee_idx on medipeople.leave_requests (employee_id, start_date);
create index leave_requests_status_idx on medipeople.leave_requests (status, start_date);
comment on table medipeople.leave_requests is '휴가 신청. 직원이 내고 승인하는 사람이 승인·반려한다. 지우지 않고 상태를 바꾼다.';
comment on column medipeople.leave_requests.days is '휴가로 빼는 일수. 그 직원이 근무하는 날만 세고(주말, 공휴일, 휴직 중인 날 뺌) 반차는 0.5, 반반차는 0.25다. DB 함수가 계산한다.';
comment on column medipeople.leave_requests.status is '신청, 승인, 반려, 취소, 변경제안(승인하는 사람이 다른 날을 제안하고 신청한 사람의 답을 기다림)';
comment on column medipeople.leave_requests.proxy is '승인할 수 있는 사람이 직원 대신 넣은 휴가인지. 대신 넣으면 바로 승인된다.';

create table medipeople.leave_grants (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null,
  grant_date date not null,
  kind text not null check (kind in ('연차 조정', '대체휴무 발생', '대체휴무 조정')),
  days numeric(6, 2) not null check (days <> 0),
  reason text not null check (length(btrim(reason)) > 0),
  actor uuid default auth.uid(),
  actor_name text,
  created_at timestamptz not null default now(),
  canceled_at timestamptz,
  canceled_name text,
  cancel_note text,
  constraint leave_grants_employee_id_fkey foreign key (employee_id) references medipeople.employees (id),
  constraint leave_grants_earned_positive check (kind <> '대체휴무 발생' or days > 0)
);
create index leave_grants_employee_idx on medipeople.leave_grants (employee_id, grant_date);
comment on table medipeople.leave_grants is '연차 조정과 대체휴무. 총괄실장 이상이 직원의 연차를 더하거나 빼고, 쉬는 날 근무한 대체휴무를 적는다. 지우지 않고 취소 표시를 남긴다.';

create table medipeople.employee_absences (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null,
  start_date date not null,
  end_date date,
  kind text not null default '휴직' check (length(btrim(kind)) > 0),
  memo text,
  actor uuid default auth.uid(),
  actor_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_name text,
  constraint employee_absences_employee_id_fkey foreign key (employee_id) references medipeople.employees (id),
  constraint employee_absences_range check (end_date is null or end_date >= start_date)
);
create index employee_absences_employee_idx on medipeople.employee_absences (employee_id, start_date);
comment on table medipeople.employee_absences is '휴직 기간. 이 기간의 근무일은 결근으로 세지 않는다. 끝나는 날이 비면 아직 휴직 중이다. 잘못 적은 줄은 지우지 않고 뺌 표시를 남긴다.';

-- 관공서 공휴일. DB가 휴가 일수를 셀 때 쓴다. 화면의 표(src/domain/holidays.ts의 KR_HOLIDAYS)와 같아야 하고, 테스트(src/domain/stage03.test.ts)가 두 표를 견준다.
-- 병원이 더하거나 뺀 날은 병원 설정(holidays_extra, holidays_removed)에 있다.
create table medipeople_private.holidays (
  day date primary key,
  name text not null
);
comment on table medipeople_private.holidays is '관공서 공휴일(2025~2027). 화면의 KR_HOLIDAYS와 같은 표다.';

insert into medipeople_private.holidays (day, name) values
  ('2025-01-01', '신정'),
  ('2025-01-27', '임시공휴일'),
  ('2025-01-28', '설날 연휴'),
  ('2025-01-29', '설날'),
  ('2025-01-30', '설날 연휴'),
  ('2025-03-01', '삼일절'),
  ('2025-03-03', '대체공휴일(삼일절)'),
  ('2025-05-05', '어린이날·부처님오신날'),
  ('2025-05-06', '대체공휴일'),
  ('2025-06-03', '대통령선거일'),
  ('2025-06-06', '현충일'),
  ('2025-08-15', '광복절'),
  ('2025-10-03', '개천절'),
  ('2025-10-05', '추석 연휴'),
  ('2025-10-06', '추석'),
  ('2025-10-07', '추석 연휴'),
  ('2025-10-08', '대체공휴일(추석)'),
  ('2025-10-09', '한글날'),
  ('2025-12-25', '성탄절'),
  ('2026-01-01', '신정'),
  ('2026-02-16', '설날 연휴'),
  ('2026-02-17', '설날'),
  ('2026-02-18', '설날 연휴'),
  ('2026-03-01', '삼일절'),
  ('2026-03-02', '대체공휴일(삼일절)'),
  ('2026-05-01', '노동절'),
  ('2026-05-05', '어린이날'),
  ('2026-05-24', '부처님오신날'),
  ('2026-05-25', '대체공휴일(부처님오신날)'),
  ('2026-06-03', '전국동시지방선거'),
  ('2026-06-06', '현충일'),
  ('2026-07-17', '제헌절'),
  ('2026-08-15', '광복절'),
  ('2026-08-17', '대체공휴일(광복절)'),
  ('2026-09-24', '추석 연휴'),
  ('2026-09-25', '추석'),
  ('2026-09-26', '추석 연휴'),
  ('2026-10-03', '개천절'),
  ('2026-10-05', '대체공휴일(개천절)'),
  ('2026-10-09', '한글날'),
  ('2026-12-25', '성탄절'),
  ('2027-01-01', '신정'),
  ('2027-02-06', '설날 연휴'),
  ('2027-02-07', '설날'),
  ('2027-02-08', '설날 연휴'),
  ('2027-02-09', '대체공휴일(설날)'),
  ('2027-03-01', '삼일절'),
  ('2027-05-01', '노동절'),
  ('2027-05-03', '대체공휴일(노동절)'),
  ('2027-05-05', '어린이날'),
  ('2027-05-13', '부처님오신날'),
  ('2027-06-06', '현충일'),
  ('2027-07-17', '제헌절'),
  ('2027-07-19', '대체공휴일(제헌절)'),
  ('2027-08-15', '광복절'),
  ('2027-08-16', '대체공휴일(광복절)'),
  ('2027-09-14', '추석 연휴'),
  ('2027-09-15', '추석'),
  ('2027-09-16', '추석 연휴'),
  ('2027-10-03', '개천절'),
  ('2027-10-04', '대체공휴일(개천절)'),
  ('2027-10-09', '한글날'),
  ('2027-10-11', '대체공휴일(한글날)'),
  ('2027-12-25', '성탄절'),
  ('2027-12-27', '대체공휴일(성탄절)');

-- ---------------------------------------------------------------------------
-- 안에서만 쓰는 함수(화면이 직접 부르지 못한다)
-- ---------------------------------------------------------------------------

-- 병원 설정의 휴가·연차 칸 하나를 글자로 읽는다. 칸이 없으면 null.
create or replace function medipeople_private.leave_setting(key text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.data -> 'leave' ->> key from medipeople.hospital_settings s where s.id = 1
$$;

-- 병원이 그 휴가 종류를 쓰는지. 연차와 대체휴무는 끌 수 없다.
create or replace function medipeople_private.leave_type_on(t text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select t in ('연차', '대체휴무')
    or not coalesce((select s.data -> 'leave' -> 'types_off' ? t from medipeople.hospital_settings s where s.id = 1), false)
$$;

-- 그 종류가 하루에 빼는 일수. 화면의 leaveUnit과 같다.
create or replace function medipeople_private.leave_unit(t text)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case when t in ('오전반차', '오후반차') then 0.5 when t = '반반차' then 0.25 else 1 end
$$;

-- 그날이 공휴일인지. 화면의 holidayName과 같은 순서로 본다: 병원이 뺀 날 → 병원이 더한 날 → 관공서 공휴일.
create or replace function medipeople_private.is_holiday(d date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when coalesce((select s.data -> 'holidays_removed' ? d::text from medipeople.hospital_settings s where s.id = 1), false) then false
    when exists (
      select 1
      from medipeople.hospital_settings s,
        jsonb_array_elements(case when jsonb_typeof(s.data -> 'holidays_extra') = 'array' then s.data -> 'holidays_extra' else '[]'::jsonb end) x
      where s.id = 1 and x ->> 'date' = d::text
    ) then true
    else exists (select 1 from medipeople_private.holidays h where h.day = d)
  end
$$;

-- 그 기간에 그 직원이 근무하는 날 수. 화면의 countLeaveDays(src/domain/leave.ts)와 같은 규칙이다.
--   근무 요일이 아닌 날, 공휴일, 재직 기간 밖, 휴직 중인 날을 뺀다.
--   휴직 기간을 적은 직원은 그 기간만, 적지 않은 직원은 지금 상태가 '휴직'이면 모든 날을 휴직으로 본다.
create or replace function medipeople_private.leave_work_days(p_employee uuid, p_start date, p_end date)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from medipeople.employees e,
    generate_series(p_start::timestamp, p_end::timestamp, interval '1 day') g
  where e.id = p_employee
    and (array['일', '월', '화', '수', '목', '금', '토'])[extract(dow from g)::integer + 1] = any (e.work_days)
    and not medipeople_private.is_holiday(g::date)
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

-- 지금 로그인한 사람이 그 직원의 휴가를 승인·반려할 수 있는지. 화면의 canDecideLeave(src/domain/leave.ts)와 같은 규칙이다.
--   자기 신청은 누구도 스스로 승인하지 못한다.
--   병원 설정이 '총괄실장 이상만'(admin, 기본)이면 총괄실장과 대표원장만 한다.
--   '윗사람'(manager)이면 출퇴근 정정과 같은 규칙(can_fix)이다.
create or replace function medipeople_private.leave_can_decide(target uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    target is not null
    and medipeople_private.my_employee_id() is distinct from target
    and case
      when coalesce(medipeople_private.leave_setting('approver'), 'admin') = 'manager' then medipeople_private.can_fix(target)
      else medipeople_private.at_least('admin')
    end,
    false
  )
$$;

-- 그 직원의 남은 대체휴무. 승인된 것과 기다리는 것을 모두 뺀다. p_except는 계산에서 뺄 신청(자기 자신).
create or replace function medipeople_private.leave_comp_left(p_employee uuid, p_except uuid)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
      select sum(g.days) from medipeople.leave_grants g
      where g.employee_id = p_employee and g.canceled_at is null and g.kind in ('대체휴무 발생', '대체휴무 조정')), 0)
    - coalesce((
      select sum(r.days) from medipeople.leave_requests r
      where r.employee_id = p_employee and r.leave_type = '대체휴무' and r.status in ('신청', '승인', '변경제안')
        and (p_except is null or r.id <> p_except)), 0)
$$;

-- 그 날짜에 이미 낸 휴가와 겹치는지 확인한다. 겹치면 오류를 던진다. 화면의 overlapProblem과 같은 규칙이다.
--   하루를 통째로 쉬는 휴가와는 겹칠 수 없다. 반차끼리는 같은 날 합쳐 하루를 넘지 않으면 된다.
create or replace function medipeople_private.leave_check_overlap(p_employee uuid, p_type text, p_start date, p_end date, p_except uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  n integer;
  full_n integer;
  total numeric;
begin
  select count(*), count(*) filter (where r.leave_type not in ('오전반차', '오후반차', '반반차')), coalesce(sum(medipeople_private.leave_unit(r.leave_type)), 0)
    into n, full_n, total
    from medipeople.leave_requests r
    where r.employee_id = p_employee and r.status in ('신청', '승인', '변경제안')
      and r.start_date <= p_end and p_start <= r.end_date
      and (p_except is null or r.id <> p_except);
  if n = 0 then
    return;
  end if;
  if p_type not in ('오전반차', '오후반차', '반반차') or full_n > 0 then
    raise exception '그 날짜에 이미 낸 휴가가 있어요.' using errcode = 'P0001';
  end if;
  if total + medipeople_private.leave_unit(p_type) > 1 then
    raise exception '그날 쓰는 반차를 합치면 하루를 넘어요. 연차로 신청해 주세요.' using errcode = 'P0001';
  end if;
end
$$;

revoke all on function
  medipeople_private.leave_setting(text),
  medipeople_private.leave_type_on(text),
  medipeople_private.leave_unit(text),
  medipeople_private.is_holiday(date),
  medipeople_private.leave_work_days(uuid, date, date),
  medipeople_private.leave_can_decide(uuid),
  medipeople_private.leave_comp_left(uuid, uuid),
  medipeople_private.leave_check_overlap(uuid, text, date, date, uuid)
  from public, anon, authenticated;
-- 이 함수들은 아래의 '화면이 부르는 함수' 안에서만 쓰인다. 그 함수들이 만든 사람의 권한으로 돌아서 로그인한 사람에게 따로 열지 않는다.

-- ---------------------------------------------------------------------------
-- 화면이 부르는 함수
-- ---------------------------------------------------------------------------

-- 휴가를 신청한다. p_employee를 비우면 내 휴가다.
-- 다른 직원의 번호를 넣으면 그 직원의 휴가를 승인할 수 있는 사람만 대신 넣을 수 있고, 그 휴가는 바로 승인된다(로그인 계정이 없는 직원을 위해).
create or replace function medipeople.leave_request(p_type text, p_start date, p_end date, p_reason text default null, p_employee uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := medipeople_private.my_employee_id();
  target uuid := coalesce(p_employee, me);
  is_proxy boolean;
  wd integer;
  d numeric;
  left_days numeric;
  rid uuid;
begin
  if coalesce(medipeople_private.role_rank(medipeople_private.my_role()), 0) < 1 then
    raise exception '휴가를 신청할 권한이 없어요.' using errcode = '42501';
  end if;
  if target is null then
    raise exception '직원 명부와 이어진 계정만 휴가를 신청할 수 있어요.' using errcode = '42501';
  end if;
  is_proxy := me is distinct from target;
  if is_proxy and not medipeople_private.leave_can_decide(target) then
    raise exception '다른 직원의 휴가를 대신 넣을 권한이 없어요.' using errcode = '42501';
  end if;
  if not exists (select 1 from medipeople.employees e where e.id = target) then
    raise exception '직원을 찾을 수 없어요.' using errcode = 'P0001';
  end if;
  if p_type is null or p_type not in ('연차', '오전반차', '오후반차', '반반차', '대체휴무', '병가', '경조사', '공가', '무급휴가', '생리휴가', '배우자 출산휴가', '가족돌봄휴가') then
    raise exception '휴가 종류를 골라 주세요.' using errcode = 'P0001';
  end if;
  if not medipeople_private.leave_type_on(p_type) then
    raise exception '병원에서 쓰지 않는 휴가 종류예요.' using errcode = 'P0001';
  end if;
  if p_start is null or p_end is null then
    raise exception '날짜를 골라 주세요.' using errcode = 'P0001';
  end if;
  if p_end < p_start then
    raise exception '끝나는 날이 시작하는 날보다 빨라요.' using errcode = 'P0001';
  end if;
  if p_end - p_start > 365 then
    raise exception '한 번에 1년까지만 신청할 수 있어요.' using errcode = 'P0001';
  end if;
  if p_type in ('오전반차', '오후반차', '반반차') and p_start <> p_end then
    raise exception '반차와 반반차는 하루만 고를 수 있어요.' using errcode = 'P0001';
  end if;

  -- 같은 직원의 신청이 동시에 들어와도 겹침 확인이 순서대로 돌게 한다.
  perform pg_advisory_xact_lock(hashtext('medipeople.leave:' || target::text));

  wd := medipeople_private.leave_work_days(target, p_start, p_end);
  if wd = 0 then
    raise exception '고른 날이 모두 쉬는 날이에요. 근무하는 날을 골라 주세요.' using errcode = 'P0001';
  end if;
  d := wd * medipeople_private.leave_unit(p_type);
  perform medipeople_private.leave_check_overlap(target, p_type, p_start, p_end, null);
  if p_type = '대체휴무' then
    left_days := medipeople_private.leave_comp_left(target, null);
    if d > left_days then
      raise exception '남은 대체휴무(%일)보다 많아요.', trim_scale(left_days) using errcode = 'P0001';
    end if;
  end if;

  insert into medipeople.leave_requests (employee_id, leave_type, start_date, end_date, days, reason, status, proxy, entered_name, decided_by, decided_name, decided_at, decide_note)
    values (
      target, p_type, p_start, p_end, d, nullif(btrim(coalesce(p_reason, '')), ''),
      case when is_proxy then '승인' else '신청' end, is_proxy, medipeople_private.my_name(),
      case when is_proxy then (select auth.uid()) end,
      case when is_proxy then medipeople_private.my_name() end,
      case when is_proxy then now() end,
      case when is_proxy then '대신 입력' end)
    returning id into rid;
  return rid;
end
$$;

-- 휴가를 취소한다.
--   신청한 사람: 아직 처리되지 않은 신청과, 승인됐지만 아직 시작하지 않은 휴가를 취소한다.
--   승인할 수 있는 사람: 승인된 휴가를 까닭을 적고 취소한다.
create or replace function medipeople.leave_cancel(p_id uuid, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'Asia/Seoul')::date;
  me uuid := medipeople_private.my_employee_id();
  req medipeople.leave_requests%rowtype;
  note text := btrim(coalesce(p_note, ''));
begin
  select * into req from medipeople.leave_requests r where r.id = p_id for update;
  if not found then
    raise exception '신청을 찾을 수 없어요.' using errcode = 'P0001';
  end if;
  if me is not null and req.employee_id = me then
    if req.status in ('신청', '변경제안') or (req.status = '승인' and req.start_date > today) then
      update medipeople.leave_requests
        set status = '취소', proposed_start = null, proposed_end = null, updated_at = now()
        where id = req.id;
      return;
    end if;
    raise exception '이미 시작했거나 처리가 끝난 휴가예요. 승인한 사람에게 취소를 부탁해 주세요.' using errcode = 'P0001';
  end if;
  if not medipeople_private.leave_can_decide(req.employee_id) then
    raise exception '이 휴가를 취소할 권한이 없어요.' using errcode = '42501';
  end if;
  if req.status <> '승인' then
    raise exception '승인된 휴가만 취소할 수 있어요.' using errcode = 'P0001';
  end if;
  if note = '' then
    raise exception '취소하는 까닭을 적어 주세요.' using errcode = 'P0001';
  end if;
  update medipeople.leave_requests
    set status = '취소', decided_by = (select auth.uid()), decided_name = medipeople_private.my_name(), decided_at = now(),
        decide_note = note, updated_at = now()
    where id = req.id;
end
$$;

-- 휴가 신청을 승인하거나 반려한다. 반려는 까닭을 적어야 한다. 다른 날을 제안해 둔 신청도 처리할 수 있다(제안은 사라진다).
create or replace function medipeople.leave_decide(p_id uuid, p_approve boolean, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  req medipeople.leave_requests%rowtype;
  note text := btrim(coalesce(p_note, ''));
  wd integer;
  d numeric;
  left_days numeric;
begin
  select * into req from medipeople.leave_requests r where r.id = p_id for update;
  if not found then
    raise exception '신청을 찾을 수 없어요.' using errcode = 'P0001';
  end if;
  if not medipeople_private.leave_can_decide(req.employee_id) then
    raise exception '이 신청을 처리할 권한이 없어요. 자기 신청은 다른 사람이 승인해요.' using errcode = '42501';
  end if;
  if req.status not in ('신청', '변경제안') then
    raise exception '이미 처리한 신청이에요.' using errcode = 'P0001';
  end if;

  d := req.days;
  if coalesce(p_approve, false) then
    -- 신청한 뒤에 공휴일이나 근무 요일이 바뀌었을 수 있어 일수를 다시 센다.
    wd := medipeople_private.leave_work_days(req.employee_id, req.start_date, req.end_date);
    if wd = 0 then
      raise exception '그 날짜에 근무하는 날이 없어요. 반려하거나 다른 날을 제안해 주세요.' using errcode = 'P0001';
    end if;
    d := wd * medipeople_private.leave_unit(req.leave_type);
    if req.leave_type = '대체휴무' then
      left_days := medipeople_private.leave_comp_left(req.employee_id, req.id);
      if d > left_days then
        raise exception '남은 대체휴무(%일)보다 많아요.', trim_scale(left_days) using errcode = 'P0001';
      end if;
    end if;
  elsif note = '' then
    raise exception '반려하는 까닭을 적어 주세요.' using errcode = 'P0001';
  end if;

  update medipeople.leave_requests
    set status = case when coalesce(p_approve, false) then '승인' else '반려' end,
        days = d, proposed_start = null, proposed_end = null,
        decided_by = (select auth.uid()), decided_name = medipeople_private.my_name(), decided_at = now(),
        decide_note = nullif(note, ''), updated_at = now()
    where id = req.id;
end
$$;

-- 반려하는 대신 다른 날을 제안한다. 병원 설정에서 '다른 날로 바꾸기 제안'을 켜야 쓸 수 있다.
create or replace function medipeople.leave_propose(p_id uuid, p_start date, p_end date, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  req medipeople.leave_requests%rowtype;
  note text := btrim(coalesce(p_note, ''));
begin
  if not coalesce(medipeople_private.leave_setting('opt_reschedule')::boolean, false) then
    raise exception '병원 설정에서 ''다른 날로 바꾸기 제안''을 켜야 쓸 수 있어요.' using errcode = 'P0001';
  end if;
  select * into req from medipeople.leave_requests r where r.id = p_id for update;
  if not found then
    raise exception '신청을 찾을 수 없어요.' using errcode = 'P0001';
  end if;
  if not medipeople_private.leave_can_decide(req.employee_id) then
    raise exception '이 신청을 처리할 권한이 없어요. 자기 신청은 다른 사람이 승인해요.' using errcode = '42501';
  end if;
  if req.status <> '신청' then
    raise exception '기다리는 신청에만 다른 날을 제안할 수 있어요.' using errcode = 'P0001';
  end if;
  if p_start is null or p_end is null or p_end < p_start or p_end - p_start > 365 then
    raise exception '제안할 날짜를 확인해 주세요.' using errcode = 'P0001';
  end if;
  if req.leave_type in ('오전반차', '오후반차', '반반차') and p_start <> p_end then
    raise exception '반차와 반반차는 하루만 고를 수 있어요.' using errcode = 'P0001';
  end if;
  if p_start = req.start_date and p_end = req.end_date then
    raise exception '신청한 날짜와 같아요. 다른 날을 골라 주세요.' using errcode = 'P0001';
  end if;
  if medipeople_private.leave_work_days(req.employee_id, p_start, p_end) = 0 then
    raise exception '제안한 날이 모두 쉬는 날이에요.' using errcode = 'P0001';
  end if;
  if note = '' then
    raise exception '날짜를 바꾸자는 까닭을 적어 주세요.' using errcode = 'P0001';
  end if;
  update medipeople.leave_requests
    set status = '변경제안', proposed_start = p_start, proposed_end = p_end,
        decided_by = (select auth.uid()), decided_name = medipeople_private.my_name(), decided_at = now(),
        decide_note = note, updated_at = now()
    where id = req.id;
end
$$;

-- 신청한 사람이 날짜를 바꾸자는 제안에 답한다. 받아들이면 제안한 날짜로 승인되고, 거절하면 처음 신청으로 돌아가 다시 승인을 기다린다.
create or replace function medipeople.leave_answer(p_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := medipeople_private.my_employee_id();
  req medipeople.leave_requests%rowtype;
  wd integer;
  d numeric;
  left_days numeric;
begin
  select * into req from medipeople.leave_requests r where r.id = p_id for update;
  if not found then
    raise exception '신청을 찾을 수 없어요.' using errcode = 'P0001';
  end if;
  if me is null or req.employee_id <> me then
    raise exception '신청한 사람만 답할 수 있어요.' using errcode = '42501';
  end if;
  if req.status <> '변경제안' then
    raise exception '답할 제안이 없어요.' using errcode = 'P0001';
  end if;

  if coalesce(p_accept, false) then
    perform pg_advisory_xact_lock(hashtext('medipeople.leave:' || req.employee_id::text));
    wd := medipeople_private.leave_work_days(req.employee_id, req.proposed_start, req.proposed_end);
    if wd = 0 then
      raise exception '제안받은 날이 모두 쉬는 날이에요. 거절하고 다시 신청해 주세요.' using errcode = 'P0001';
    end if;
    d := wd * medipeople_private.leave_unit(req.leave_type);
    perform medipeople_private.leave_check_overlap(req.employee_id, req.leave_type, req.proposed_start, req.proposed_end, req.id);
    if req.leave_type = '대체휴무' then
      left_days := medipeople_private.leave_comp_left(req.employee_id, req.id);
      if d > left_days then
        raise exception '남은 대체휴무(%일)보다 많아요.', trim_scale(left_days) using errcode = 'P0001';
      end if;
    end if;
    update medipeople.leave_requests
      set status = '승인', start_date = req.proposed_start, end_date = req.proposed_end, days = d,
          proposed_start = null, proposed_end = null, decided_at = now(), updated_at = now()
      where id = req.id;
  else
    update medipeople.leave_requests
      set status = '신청', proposed_start = null, proposed_end = null,
          decide_note = '다른 날(' || req.proposed_start::text || case when req.proposed_end <> req.proposed_start then ' ~ ' || req.proposed_end::text else '' end || ') 제안을 받아들이지 않았어요.',
          updated_at = now()
      where id = req.id;
  end if;
end
$$;

-- 내가 휴가를 승인·반려할 수 있는 직원의 번호.
create or replace function medipeople.leave_decidable()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select e.id
  from medipeople.employees e
  where medipeople_private.at_least('manager') and medipeople_private.leave_can_decide(e.id)
$$;

-- 그 기간이 휴가 며칠인지 미리 알려 준다(신청 창이 보여 준다). 자기 것이거나 실장·팀장 이상만 볼 수 있다.
create or replace function medipeople.leave_days(p_type text, p_start date, p_end date, p_employee uuid default null)
returns numeric
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  target uuid := coalesce(p_employee, medipeople_private.my_employee_id());
begin
  if target is null or not (medipeople_private.at_least('manager') or target = medipeople_private.my_employee_id()) then
    raise exception '권한이 없어요.' using errcode = '42501';
  end if;
  if p_start is null or p_end is null or p_end < p_start or p_end - p_start > 365 then
    return 0;
  end if;
  if p_type in ('오전반차', '오후반차', '반반차') and p_start <> p_end then
    return 0;
  end if;
  return medipeople_private.leave_work_days(target, p_start, p_end) * medipeople_private.leave_unit(p_type);
end
$$;

-- 연차 조정이나 대체휴무를 한 줄 적는다. 총괄실장 이상만 하고, 자기 것은 스스로 적지 못한다.
create or replace function medipeople.leave_grant_add(p_employee uuid, p_date date, p_kind text, p_days numeric, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  reason text := btrim(coalesce(p_reason, ''));
  rid uuid;
begin
  if not medipeople_private.at_least('admin') then
    raise exception '연차 조정과 대체휴무는 총괄실장 이상만 적을 수 있어요.' using errcode = '42501';
  end if;
  if p_employee is null or not exists (select 1 from medipeople.employees e where e.id = p_employee) then
    raise exception '직원을 골라 주세요.' using errcode = 'P0001';
  end if;
  if medipeople_private.my_employee_id() is not distinct from p_employee then
    raise exception '자기 연차와 대체휴무는 스스로 적지 못해요. 다른 총괄실장이나 대표원장에게 부탁해 주세요.' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('연차 조정', '대체휴무 발생', '대체휴무 조정') then
    raise exception '종류를 골라 주세요.' using errcode = 'P0001';
  end if;
  if p_date is null then
    raise exception '날짜를 넣어 주세요.' using errcode = 'P0001';
  end if;
  if p_days is null or p_days = 0 or abs(p_days) > 60 or p_days * 4 <> trunc(p_days * 4) then
    raise exception '일수를 확인해 주세요. 0.25일 단위로 넣고 0은 넣을 수 없어요.' using errcode = 'P0001';
  end if;
  if p_kind = '대체휴무 발생' and p_days < 0 then
    raise exception '대체휴무 발생은 0보다 커야 해요. 줄이려면 ''대체휴무 조정''으로 적어 주세요.' using errcode = 'P0001';
  end if;
  if reason = '' then
    raise exception '사유를 적어 주세요. 사유가 비면 저장할 수 없어요.' using errcode = 'P0001';
  end if;
  insert into medipeople.leave_grants (employee_id, grant_date, kind, days, reason, actor_name)
    values (p_employee, p_date, p_kind, p_days, reason, medipeople_private.my_name())
    returning id into rid;
  return rid;
end
$$;

-- 잘못 적은 연차 조정·대체휴무 줄을 취소한다. 지우지 않고 취소 표시와 까닭을 남긴다.
create or replace function medipeople.leave_grant_cancel(p_id uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  g medipeople.leave_grants%rowtype;
  note text := btrim(coalesce(p_note, ''));
begin
  if not medipeople_private.at_least('admin') then
    raise exception '연차 조정과 대체휴무는 총괄실장 이상만 고칠 수 있어요.' using errcode = '42501';
  end if;
  select * into g from medipeople.leave_grants x where x.id = p_id for update;
  if not found then
    raise exception '줄을 찾을 수 없어요.' using errcode = 'P0001';
  end if;
  if medipeople_private.my_employee_id() is not distinct from g.employee_id then
    raise exception '자기 연차와 대체휴무는 스스로 고치지 못해요.' using errcode = '42501';
  end if;
  if g.canceled_at is not null then
    raise exception '이미 취소한 줄이에요.' using errcode = 'P0001';
  end if;
  if note = '' then
    raise exception '취소하는 까닭을 적어 주세요.' using errcode = 'P0001';
  end if;
  update medipeople.leave_grants
    set canceled_at = now(), canceled_name = medipeople_private.my_name(), cancel_note = note
    where id = g.id;
end
$$;

-- 휴직 기간을 넣거나 고친다. 직원 명부와 같이 총괄실장 이상만 한다. p_id를 비우면 새로 넣는다.
create or replace function medipeople.absence_save(p_id uuid, p_employee uuid, p_start date, p_end date, p_kind text default null, p_memo text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind text := coalesce(nullif(btrim(coalesce(p_kind, '')), ''), '휴직');
  emp uuid := p_employee;
  rid uuid := p_id;
begin
  if not medipeople_private.at_least('admin') then
    raise exception '휴직 기간은 총괄실장 이상만 적을 수 있어요.' using errcode = '42501';
  end if;
  if p_id is not null then
    select a.employee_id into emp from medipeople.employee_absences a where a.id = p_id and a.removed_at is null for update;
    if not found then
      raise exception '휴직 기간을 찾을 수 없어요.' using errcode = 'P0001';
    end if;
  end if;
  if emp is null or not exists (select 1 from medipeople.employees e where e.id = emp) then
    raise exception '직원을 골라 주세요.' using errcode = 'P0001';
  end if;
  if p_start is null then
    raise exception '휴직을 시작하는 날을 넣어 주세요.' using errcode = 'P0001';
  end if;
  if p_end is not null and p_end < p_start then
    raise exception '끝나는 날이 시작하는 날보다 빨라요.' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from medipeople.employee_absences a
    where a.employee_id = emp and a.removed_at is null and (p_id is null or a.id <> p_id)
      and a.start_date <= coalesce(p_end, 'infinity'::date) and p_start <= coalesce(a.end_date, 'infinity'::date)) then
    raise exception '이미 적은 휴직 기간과 겹쳐요.' using errcode = 'P0001';
  end if;
  if p_id is null then
    insert into medipeople.employee_absences (employee_id, start_date, end_date, kind, memo, actor_name)
      values (emp, p_start, p_end, v_kind, nullif(btrim(coalesce(p_memo, '')), ''), medipeople_private.my_name())
      returning id into rid;
  else
    update medipeople.employee_absences
      set start_date = p_start, end_date = p_end, kind = v_kind, memo = nullif(btrim(coalesce(p_memo, '')), ''),
          actor = (select auth.uid()), actor_name = medipeople_private.my_name(), updated_at = now()
      where id = p_id;
  end if;
  return rid;
end
$$;

-- 잘못 적은 휴직 기간을 뺀다. 지우지 않고 뺌 표시를 남긴다.
create or replace function medipeople.absence_remove(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not medipeople_private.at_least('admin') then
    raise exception '휴직 기간은 총괄실장 이상만 고칠 수 있어요.' using errcode = '42501';
  end if;
  update medipeople.employee_absences
    set removed_at = now(), removed_name = medipeople_private.my_name(), updated_at = now()
    where id = p_id and removed_at is null;
  if not found then
    raise exception '휴직 기간을 찾을 수 없어요.' using errcode = 'P0001';
  end if;
end
$$;

revoke all on function
  medipeople.leave_request(text, date, date, text, uuid),
  medipeople.leave_cancel(uuid, text),
  medipeople.leave_decide(uuid, boolean, text),
  medipeople.leave_propose(uuid, date, date, text),
  medipeople.leave_answer(uuid, boolean),
  medipeople.leave_decidable(),
  medipeople.leave_days(text, date, date, uuid),
  medipeople.leave_grant_add(uuid, date, text, numeric, text),
  medipeople.leave_grant_cancel(uuid, text),
  medipeople.absence_save(uuid, uuid, date, date, text, text),
  medipeople.absence_remove(uuid)
  from public, anon;
grant execute on function
  medipeople.leave_request(text, date, date, text, uuid),
  medipeople.leave_cancel(uuid, text),
  medipeople.leave_decide(uuid, boolean, text),
  medipeople.leave_propose(uuid, date, date, text),
  medipeople.leave_answer(uuid, boolean),
  medipeople.leave_decidable(),
  medipeople.leave_days(text, date, date, uuid),
  medipeople.leave_grant_add(uuid, date, text, numeric, text),
  medipeople.leave_grant_cancel(uuid, text),
  medipeople.absence_save(uuid, uuid, date, date, text, text),
  medipeople.absence_remove(uuid)
  to authenticated;

-- ---------------------------------------------------------------------------
-- 권한(RLS)
-- ---------------------------------------------------------------------------

alter table medipeople.leave_requests enable row level security;
alter table medipeople.leave_grants enable row level security;
alter table medipeople.employee_absences enable row level security;
alter table medipeople_private.holidays enable row level security;

-- 로그인한 사람은 읽기만 한다. 넣기·고치기·지우기 권한은 주지 않는다(위의 함수만 쓴다).
-- 공휴일 표는 DB 함수만 읽는다.
revoke all on medipeople.leave_requests, medipeople.leave_grants, medipeople.employee_absences from anon, authenticated;
revoke all on medipeople_private.holidays from public, anon, authenticated;
grant select on medipeople.leave_requests, medipeople.leave_grants, medipeople.employee_absences to authenticated;

-- 실장·팀장 이상은 모두 읽고, 직원은 자기 줄만 읽는다. 단말기 계정은 아무것도 읽지 못한다.
create policy leave_requests_read on medipeople.leave_requests
  for select to authenticated
  using ((select medipeople_private.at_least('manager')) or employee_id = (select medipeople_private.my_employee_id()));

create policy leave_grants_read on medipeople.leave_grants
  for select to authenticated
  using ((select medipeople_private.at_least('manager')) or employee_id = (select medipeople_private.my_employee_id()));

create policy employee_absences_read on medipeople.employee_absences
  for select to authenticated
  using ((select medipeople_private.at_least('manager')) or employee_id = (select medipeople_private.my_employee_id()));
