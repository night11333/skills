-- ② 출퇴근: 출퇴근 기록, 정정 이력, 수정 요청, 출퇴근 PIN과 권한(RLS)
-- 원칙
--   1. 화면은 표를 읽기만 한다. 쓰기는 모두 아래 함수가 한다(누가, 언제, 왜 바꿨는지 남기려고).
--   2. 직원은 자기 기록만 읽는다. 실장·팀장 이상은 모두 읽는다.
--   3. 자기 기록은 스스로 고치지 못한다. 수정 요청을 보내면 윗사람이 승인한다.
--   4. 정정 이력은 아무도 고치거나 지우지 못한다.
--   5. 날짜와 시각은 한국 시간으로 정한다. 시각은 분까지만 적는다.

-- ---------------------------------------------------------------------------
-- 표
-- ---------------------------------------------------------------------------

create table medipeople.attendance (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null,
  work_date date not null,
  clock_in time,
  clock_out time,
  source text not null default '직접입력' check (source in ('단말기', '본인', '직접입력', '파일', '정정')),
  note text,
  absent_confirmed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_by uuid default auth.uid(),
  -- 외래 키에 이름을 붙여 둔다. 표를 이어 읽을 때 이 이름으로 길을 정한다(개발 계획 2-6의 1번).
  constraint attendance_employee_id_fkey foreign key (employee_id) references medipeople.employees (id),
  constraint attendance_one_per_day unique (employee_id, work_date),
  constraint attendance_absent_has_no_in check (not absent_confirmed or clock_in is null)
);
create index attendance_work_date_idx on medipeople.attendance (work_date);
comment on table medipeople.attendance is '출퇴근 기록. 직원 한 명의 하루가 한 줄이다. 퇴근이 출근보다 이르면 다음 날 새벽 퇴근으로 본다.';
comment on column medipeople.attendance.source is '기록 방법: 단말기(데스크 태블릿 PIN), 본인(내 화면 버튼), 직접입력(실장이 넣음), 파일(지문기 파일), 정정(실장이 고침)';
comment on column medipeople.attendance.absent_confirmed is '실장이 결근이 맞다고 확인했는지. 확인하기 전에는 결근(확인 전)으로 보인다.';

create table medipeople.attendance_requests (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null,
  work_date date not null,
  req_in time,
  req_out time,
  reason text not null check (length(btrim(reason)) > 0),
  status text not null default '신청' check (status in ('신청', '승인', '반려', '취소')),
  decided_by uuid,
  decided_name text,
  decided_at timestamptz,
  decide_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint attendance_requests_employee_id_fkey foreign key (employee_id) references medipeople.employees (id),
  constraint attendance_requests_has_time check (req_in is not null or req_out is not null)
);
-- 한 직원의 한 날짜에 기다리는 요청은 하나만 둔다.
create unique index attendance_requests_one_open on medipeople.attendance_requests (employee_id, work_date) where status = '신청';
create index attendance_requests_status_idx on medipeople.attendance_requests (status, work_date);
comment on table medipeople.attendance_requests is '출퇴근 수정 요청. 직원이 자기 기록을 고쳐 달라고 보내고, 윗사람이 승인하거나 반려한다.';

create table medipeople.attendance_corrections (
  id uuid primary key default gen_random_uuid(),
  attendance_id uuid not null,
  employee_id uuid not null,
  work_date date not null,
  kind text not null check (kind in ('정정', '직접입력', '결근 확인', '결근 확인 취소', '요청 승인', '파일(본인)')),
  before_in time,
  before_out time,
  after_in time,
  after_out time,
  reason text not null check (length(btrim(reason)) > 0),
  request_id uuid,
  actor uuid default auth.uid(),
  actor_name text,
  created_at timestamptz not null default now(),
  constraint attendance_corrections_attendance_id_fkey foreign key (attendance_id) references medipeople.attendance (id),
  constraint attendance_corrections_employee_id_fkey foreign key (employee_id) references medipeople.employees (id),
  constraint attendance_corrections_request_id_fkey foreign key (request_id) references medipeople.attendance_requests (id)
);
create index attendance_corrections_employee_idx on medipeople.attendance_corrections (employee_id, work_date);
create index attendance_corrections_created_idx on medipeople.attendance_corrections (created_at desc);
comment on table medipeople.attendance_corrections is '출퇴근 정정 이력. 누가, 언제, 무엇을, 왜 바꿨는지 적는다. 고치거나 지우지 못한다.';

create table medipeople.employee_pins (
  employee_id uuid primary key,
  pin_hash text not null,
  failed_count integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  constraint employee_pins_employee_id_fkey foreign key (employee_id) references medipeople.employees (id)
);
comment on table medipeople.employee_pins is '출퇴근 단말기에서 쓰는 PIN. PIN 자체는 저장하지 않고 한쪽으로만 바꾼 값(해시)만 둔다. 화면은 이 표를 읽지 못한다.';

-- ---------------------------------------------------------------------------
-- 안에서만 쓰는 함수(화면이 직접 부르지 못한다)
-- ---------------------------------------------------------------------------

-- 지금 로그인한 사람의 이름. 직원 명부의 이름이 먼저이고, 없으면 계정의 표시 이름.
create or replace function medipeople_private.my_name()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(e.name, a.display_name, '이름 없음')
  from medipeople.accounts a
  left join medipeople.employees e on e.id = a.employee_id
  where a.user_id = (select auth.uid())
$$;

-- 병원 설정에서 그 출퇴근 방법을 켰는지. 설정에 칸이 없으면 켠 것으로 본다.
create or replace function medipeople_private.clock_on(method text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select (s.data -> 'clock' ->> method)::boolean from medipeople.hospital_settings s where s.id = 1), true)
$$;

-- 지금 로그인한 사람이 그 직원의 출퇴근 기록을 고칠 수 있는지. 화면의 canFixAttendance(src/domain/attendance.ts)와 같은 규칙이다.
--   실장·팀장 이상만 고친다. 자기 기록은 고치지 못한다. 자기보다 역할이 낮은 사람의 기록만 고친다.
--   로그인 계정이 없는 직원은 '직원'으로 본다. 대표원장의 기록은 총괄실장이 고친다(대표원장보다 높은 역할이 없어서).
create or replace function medipeople_private.can_fix(target uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select medipeople_private.my_role() as role, medipeople_private.my_employee_id() as emp
  ), t as (
    select (select a.role from medipeople.accounts a where a.employee_id = target) as role
  )
  select coalesce(
    target is not null
    and medipeople_private.role_rank(me.role) >= 2
    and (me.emp is null or me.emp <> target)
    and (
      medipeople_private.role_rank(me.role) > greatest(1, coalesce(medipeople_private.role_rank(t.role), 1))
      or (me.role = 'admin' and t.role = 'owner')
    ),
    false
  )
  from me, t
$$;

-- 출근·퇴근을 한 번 찍는다. 단말기와 내 화면 버튼이 같이 쓴다. 문제가 있으면 ok=false와 안내 문구를 돌려준다.
create or replace function medipeople_private.do_clock(p_employee uuid, p_action text, p_source text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  kst timestamp := now() at time zone 'Asia/Seoul';
  d date := kst::date;
  t time := date_trunc('minute', kst)::time;
  emp record;
  cur medipeople.attendance%rowtype;
  prev medipeople.attendance%rowtype;
  has_today boolean;
  has_prev boolean;
begin
  if p_action is null or p_action not in ('in', 'out') then
    return jsonb_build_object('ok', false, 'error', '출근인지 퇴근인지 알 수 없어요.');
  end if;

  select e.id, e.name, e.status, e.hire_date into emp from medipeople.employees e where e.id = p_employee;
  if not found then
    return jsonb_build_object('ok', false, 'error', '직원 명부에서 찾을 수 없어요.');
  end if;
  if emp.status <> '재직' then
    return jsonb_build_object('ok', false, 'error', '퇴사했거나 휴직 중인 직원은 출퇴근을 찍을 수 없어요.');
  end if;
  if d < emp.hire_date then
    return jsonb_build_object('ok', false, 'error', '입사일 전에는 출퇴근을 찍을 수 없어요.');
  end if;

  select * into cur from medipeople.attendance a where a.employee_id = p_employee and a.work_date = d for update;
  has_today := found;

  if p_action = 'in' then
    if has_today and cur.clock_in is not null then
      return jsonb_build_object('ok', false, 'error', format('이미 출근을 찍었어요(%s).', to_char(cur.clock_in, 'HH24:MI')));
    end if;
    if has_today then
      update medipeople.attendance
        set clock_in = t, absent_confirmed = false, source = case when source = '파일' then p_source else source end
        where id = cur.id;
    else
      insert into medipeople.attendance (employee_id, work_date, clock_in, source) values (p_employee, d, t, p_source);
    end if;
  else
    if has_today and cur.clock_in is not null then
      -- 실장이 이미 고친 퇴근 시각은 버튼으로 덮어쓰지 않는다.
      if cur.clock_out is not null and cur.source in ('정정', '직접입력') then
        return jsonb_build_object('ok', false, 'error', '퇴근 시각이 이미 정정되어 있어요. 고칠 것이 있으면 수정 요청을 보내 주세요.');
      end if;
      -- 퇴근을 다시 찍으면 마지막에 찍은 시각이 남는다.
      update medipeople.attendance
        set clock_out = t, source = case when source = '파일' then p_source else source end
        where id = cur.id;
    else
      -- 자정을 넘겨 일하고 새벽에 퇴근을 찍으면 어제 기록에 넣는다(낮 12시 전까지).
      select * into prev from medipeople.attendance a
        where a.employee_id = p_employee and a.work_date = d - 1 and a.clock_in is not null and a.clock_out is null
        for update;
      has_prev := found;
      if has_prev and not has_today and t < time '12:00' then
        update medipeople.attendance set clock_out = t where id = prev.id;
        d := d - 1;
      elsif has_today then
        update medipeople.attendance
          set clock_out = t, note = coalesce(note, '출근 기록 없이 퇴근만 찍음'), source = case when source = '파일' then p_source else source end
          where id = cur.id;
      else
        insert into medipeople.attendance (employee_id, work_date, clock_out, source, note)
          values (p_employee, d, t, p_source, '출근 기록 없이 퇴근만 찍음');
      end if;
    end if;
  end if;

  return jsonb_build_object('ok', true, 'action', p_action, 'name', emp.name, 'time', to_char(t, 'HH24:MI'), 'work_date', d);
end
$$;

-- 기록을 넣거나 고치고 이력 한 줄을 남긴다. 권한 확인은 부르는 함수가 먼저 한다.
create or replace function medipeople_private.apply_fix(p_employee uuid, p_date date, p_in time, p_out time, p_reason text, p_request uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  cur medipeople.attendance%rowtype;
  had boolean;
  rid uuid;
begin
  select * into cur from medipeople.attendance a where a.employee_id = p_employee and a.work_date = p_date for update;
  had := found;
  if had then
    update medipeople.attendance set clock_in = p_in, clock_out = p_out, source = '정정', absent_confirmed = false where id = cur.id;
    rid := cur.id;
  else
    insert into medipeople.attendance (employee_id, work_date, clock_in, clock_out, source)
      values (p_employee, p_date, p_in, p_out, '직접입력')
      returning id into rid;
  end if;

  insert into medipeople.attendance_corrections
    (attendance_id, employee_id, work_date, kind, before_in, before_out, after_in, after_out, reason, request_id, actor, actor_name)
  values
    (rid, p_employee, p_date,
     case when p_request is not null then '요청 승인' when had then '정정' else '직접입력' end,
     cur.clock_in, cur.clock_out, p_in, p_out, p_reason, p_request, (select auth.uid()), medipeople_private.my_name());
  return rid;
end
$$;

-- 정정 이력은 고치거나 지우지 못한다(서버 함수와 DB 관리 작업도 마찬가지).
create or replace function medipeople_private.corrections_frozen()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception '정정 이력은 고치거나 지울 수 없어요.' using errcode = '42501';
end
$$;

create trigger attendance_corrections_frozen before update or delete on medipeople.attendance_corrections
  for each row execute function medipeople_private.corrections_frozen();
create trigger attendance_touch before update on medipeople.attendance for each row execute function medipeople_private.touch();

revoke all on function
  medipeople_private.my_name(), medipeople_private.clock_on(text), medipeople_private.can_fix(uuid),
  medipeople_private.do_clock(uuid, text, text), medipeople_private.apply_fix(uuid, date, time, time, text, uuid),
  medipeople_private.corrections_frozen()
  from public, anon, authenticated;
-- 이 함수들은 아래의 '화면이 부르는 함수' 안에서만 쓰인다. 그 함수들이 만든 사람의 권한으로 돌아서 로그인한 사람에게 따로 열지 않는다.

-- ---------------------------------------------------------------------------
-- 화면이 부르는 함수
-- ---------------------------------------------------------------------------

-- 내 화면의 출근·퇴근 버튼.
create or replace function medipeople.clock_self(p_action text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  emp uuid := medipeople_private.my_employee_id();
  res jsonb;
begin
  if emp is null or medipeople_private.my_role() = 'kiosk' then
    raise exception '직원 명부와 이어진 계정만 출퇴근을 찍을 수 있어요.' using errcode = '42501';
  end if;
  if not medipeople_private.clock_on('self') then
    raise exception '이 병원은 내 화면의 출퇴근 버튼을 쓰지 않아요.' using errcode = '42501';
  end if;
  res := medipeople_private.do_clock(emp, p_action, '본인');
  if not (res ->> 'ok')::boolean then
    raise exception '%', res ->> 'error' using errcode = 'P0001';
  end if;
  return res;
end
$$;

-- 데스크 태블릿(단말기 계정)에서 사번과 PIN으로 찍는다.
-- 틀린 횟수를 남겨야 해서 오류를 던지지 않고 ok=false와 안내 문구를 돌려준다(오류를 던지면 횟수도 함께 되돌아간다).
create or replace function medipeople.kiosk_clock(p_emp_no text, p_pin text, p_action text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  emp record;
  pin medipeople.employee_pins%rowtype;
  locking boolean;
begin
  if medipeople_private.my_role() is distinct from 'kiosk' then
    raise exception '출퇴근 단말기 계정만 쓸 수 있어요.' using errcode = '42501';
  end if;
  if not medipeople_private.clock_on('kiosk') then
    return jsonb_build_object('ok', false, 'error', '이 병원은 단말기 출퇴근을 쓰지 않아요.');
  end if;

  select e.id, e.name into emp from medipeople.employees e where e.emp_no = btrim(coalesce(p_emp_no, ''));
  if not found then
    return jsonb_build_object('ok', false, 'error', '사번이나 PIN이 맞지 않아요.');
  end if;
  select * into pin from medipeople.employee_pins p where p.employee_id = emp.id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', '출퇴근 PIN을 아직 정하지 않았어요. 내 화면에서 PIN을 먼저 정해 주세요.');
  end if;
  if pin.locked_until is not null and pin.locked_until > now() then
    return jsonb_build_object('ok', false, 'error', 'PIN을 여러 번 틀려서 잠시 잠겼어요. 1분 뒤에 다시 해 주세요.');
  end if;

  if p_pin is null or pin.pin_hash is distinct from extensions.crypt(p_pin, pin.pin_hash) then
    locking := pin.failed_count + 1 >= 5;
    update medipeople.employee_pins
      set failed_count = case when locking then 0 else failed_count + 1 end,
          locked_until = case when locking then now() + interval '1 minute' else null end
      where employee_id = emp.id;
    if locking then
      return jsonb_build_object('ok', false, 'error', 'PIN을 5번 틀려서 1분 동안 잠겼어요.');
    end if;
    return jsonb_build_object('ok', false, 'error', '사번이나 PIN이 맞지 않아요.');
  end if;

  update medipeople.employee_pins set failed_count = 0, locked_until = null where employee_id = emp.id;
  return medipeople_private.do_clock(emp.id, p_action, '단말기');
end
$$;

-- 출퇴근 PIN을 정한다. 자기 PIN은 스스로, 다른 직원의 PIN은 총괄실장 이상이 정한다(로그인 계정이 없는 직원을 위해).
create or replace function medipeople.set_employee_pin(p_employee uuid, p_pin text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_employee is null
     or not (coalesce(p_employee = medipeople_private.my_employee_id(), false) or medipeople_private.at_least('admin')) then
    raise exception '이 직원의 PIN을 정할 권한이 없어요.' using errcode = '42501';
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{4,6}$' then
    raise exception 'PIN은 숫자 4~6자리로 정해 주세요.' using errcode = 'P0001';
  end if;
  insert into medipeople.employee_pins (employee_id, pin_hash, failed_count, locked_until, updated_at, updated_by)
    values (p_employee, extensions.crypt(p_pin, extensions.gen_salt('bf', 8)), 0, null, now(), (select auth.uid()))
  on conflict (employee_id) do update
    set pin_hash = excluded.pin_hash, failed_count = 0, locked_until = null, updated_at = now(), updated_by = excluded.updated_by;
end
$$;

-- PIN을 정한 직원의 번호. 실장·팀장 이상은 모두, 직원은 자기 것만 본다. PIN 값은 누구도 보지 못한다.
create or replace function medipeople.pin_holders()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.employee_id
  from medipeople.employee_pins p
  where medipeople_private.at_least('manager') or p.employee_id = medipeople_private.my_employee_id()
$$;

-- 내가 출퇴근 기록을 고칠 수 있는 직원의 번호.
create or replace function medipeople.attendance_fixable()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select e.id
  from medipeople.employees e
  where medipeople_private.at_least('manager') and medipeople_private.can_fix(e.id)
$$;

-- 실장이 기록을 넣거나 고친다. 사유가 비면 저장하지 못한다.
create or replace function medipeople.save_attendance(p_employee uuid, p_date date, p_in time, p_out time, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'Asia/Seoul')::date;
  reason text := btrim(coalesce(p_reason, ''));
  cur medipeople.attendance%rowtype;
begin
  if not medipeople_private.can_fix(p_employee) then
    raise exception '이 직원의 출퇴근 기록을 고칠 권한이 없어요. 자기 기록은 수정 요청을 보내 주세요.' using errcode = '42501';
  end if;
  if reason = '' then
    raise exception '사유를 적어 주세요. 사유가 비면 저장할 수 없어요.' using errcode = 'P0001';
  end if;
  if p_date is null or p_date > today then
    raise exception '오늘까지의 기록만 넣을 수 있어요.' using errcode = 'P0001';
  end if;
  if p_in is null and p_out is null then
    raise exception '출근 시각이나 퇴근 시각을 넣어 주세요.' using errcode = 'P0001';
  end if;
  select * into cur from medipeople.attendance a where a.employee_id = p_employee and a.work_date = p_date;
  if found and cur.clock_in is not distinct from p_in and cur.clock_out is not distinct from p_out then
    raise exception '바뀐 것이 없어요.' using errcode = 'P0001';
  end if;
  return medipeople_private.apply_fix(p_employee, p_date, date_trunc('minute', p_in)::time, date_trunc('minute', p_out)::time, reason, null);
end
$$;

-- 지난 근무일에 기록이 없을 때 실장이 '결근이 맞다'고 확인하거나 그 확인을 푼다.
create or replace function medipeople.confirm_absence(p_employee uuid, p_date date, p_confirm boolean, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'Asia/Seoul')::date;
  reason text := btrim(coalesce(p_reason, ''));
  cur medipeople.attendance%rowtype;
  had boolean;
  rid uuid;
begin
  if not medipeople_private.can_fix(p_employee) then
    raise exception '이 직원의 출퇴근 기록을 고칠 권한이 없어요.' using errcode = '42501';
  end if;
  if p_date is null or p_date >= today then
    raise exception '지난 날만 결근으로 확인할 수 있어요.' using errcode = 'P0001';
  end if;

  select * into cur from medipeople.attendance a where a.employee_id = p_employee and a.work_date = p_date for update;
  had := found;
  if coalesce(p_confirm, false) then
    if had and (cur.clock_in is not null or cur.clock_out is not null) then
      raise exception '출퇴근 기록이 있는 날은 결근으로 확인할 수 없어요.' using errcode = 'P0001';
    end if;
    if had and cur.absent_confirmed then
      raise exception '이미 결근으로 확인한 날이에요.' using errcode = 'P0001';
    end if;
    if had then
      update medipeople.attendance set absent_confirmed = true where id = cur.id;
      rid := cur.id;
    else
      insert into medipeople.attendance (employee_id, work_date, source, absent_confirmed)
        values (p_employee, p_date, '직접입력', true)
        returning id into rid;
    end if;
  else
    if not had or not cur.absent_confirmed then
      raise exception '결근으로 확인한 날이 아니에요.' using errcode = 'P0001';
    end if;
    update medipeople.attendance set absent_confirmed = false where id = cur.id;
    rid := cur.id;
  end if;

  insert into medipeople.attendance_corrections
    (attendance_id, employee_id, work_date, kind, before_in, before_out, after_in, after_out, reason, actor, actor_name)
  values
    (rid, p_employee, p_date, case when coalesce(p_confirm, false) then '결근 확인' else '결근 확인 취소' end,
     cur.clock_in, cur.clock_out, cur.clock_in, cur.clock_out,
     case when reason <> '' then reason when coalesce(p_confirm, false) then '결근 확인' else '결근 확인 취소' end,
     (select auth.uid()), medipeople_private.my_name());
end
$$;

-- 직원이 자기 기록을 고쳐 달라고 요청한다. 비운 시각은 '지금 기록 그대로'라는 뜻이다.
create or replace function medipeople.request_attendance_fix(p_date date, p_in time, p_out time, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'Asia/Seoul')::date;
  emp uuid := medipeople_private.my_employee_id();
  reason text := btrim(coalesce(p_reason, ''));
  rid uuid;
begin
  if emp is null then
    raise exception '직원 명부와 이어진 계정만 수정 요청을 보낼 수 있어요.' using errcode = '42501';
  end if;
  if reason = '' then
    raise exception '사유를 적어 주세요. 사유가 비면 보낼 수 없어요.' using errcode = 'P0001';
  end if;
  if p_date is null or p_date > today then
    raise exception '오늘까지의 기록만 요청할 수 있어요.' using errcode = 'P0001';
  end if;
  if p_in is null and p_out is null then
    raise exception '출근 시각이나 퇴근 시각을 넣어 주세요.' using errcode = 'P0001';
  end if;
  if exists (select 1 from medipeople.attendance_requests r where r.employee_id = emp and r.work_date = p_date and r.status = '신청') then
    raise exception '이 날짜에는 이미 보낸 수정 요청이 있어요. 먼저 그 요청을 취소해 주세요.' using errcode = 'P0001';
  end if;
  insert into medipeople.attendance_requests (employee_id, work_date, req_in, req_out, reason)
    values (emp, p_date, date_trunc('minute', p_in)::time, date_trunc('minute', p_out)::time, reason)
    returning id into rid;
  return rid;
end
$$;

-- 보낸 사람이 아직 처리되지 않은 요청을 취소한다.
create or replace function medipeople.cancel_attendance_request(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update medipeople.attendance_requests
    set status = '취소', updated_at = now()
    where id = p_id and employee_id = medipeople_private.my_employee_id() and status = '신청';
  if not found then
    raise exception '취소할 수 있는 요청이 아니에요.' using errcode = 'P0001';
  end if;
end
$$;

-- 윗사람이 수정 요청을 승인하거나 반려한다. 승인하면 기록을 고치고 이력을 남긴다. 반려는 까닭을 적어야 한다.
create or replace function medipeople.decide_attendance_request(p_id uuid, p_approve boolean, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  req medipeople.attendance_requests%rowtype;
  cur medipeople.attendance%rowtype;
  note text := btrim(coalesce(p_note, ''));
begin
  select * into req from medipeople.attendance_requests r where r.id = p_id for update;
  if not found then
    raise exception '요청을 찾을 수 없어요.' using errcode = 'P0001';
  end if;
  if not medipeople_private.can_fix(req.employee_id) then
    raise exception '이 요청을 처리할 권한이 없어요. 자기 요청은 윗사람이 처리해요.' using errcode = '42501';
  end if;
  if req.status <> '신청' then
    raise exception '이미 처리한 요청이에요.' using errcode = 'P0001';
  end if;

  if coalesce(p_approve, false) then
    select * into cur from medipeople.attendance a where a.employee_id = req.employee_id and a.work_date = req.work_date;
    perform medipeople_private.apply_fix(
      req.employee_id, req.work_date, coalesce(req.req_in, cur.clock_in), coalesce(req.req_out, cur.clock_out), req.reason, req.id);
  elsif note = '' then
    raise exception '반려하는 까닭을 적어 주세요.' using errcode = 'P0001';
  end if;

  update medipeople.attendance_requests
    set status = case when coalesce(p_approve, false) then '승인' else '반려' end,
        decided_by = (select auth.uid()), decided_name = medipeople_private.my_name(), decided_at = now(),
        decide_note = nullif(note, ''), updated_at = now()
    where id = req.id;
end
$$;

-- 지문기 파일에서 읽은 줄을 넣는다. 화면이 파일을 읽어 직원·날짜마다 묶은 것(employee_id, work_date, clock_in, clock_out)을 보낸다.
--   기록이 없는 날: 넣는다(기록 방법 '파일').
--   '파일'로 넣은 날: 파일의 값으로 다시 맞춘다. 그래서 같은 파일을 두 번 올려도 기록 수가 그대로다.
--   단말기·버튼으로 찍었거나, 실장이 넣거나 고쳤거나, 결근으로 확인한 날: 건너뛴다.
--   올린 사람 자신의 기록이 바뀌면 이력에 '파일(본인)'을 남긴다.
create or replace function medipeople.import_attendance(p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'Asia/Seoul')::date;
  me uuid := medipeople_private.my_employee_id();
  r record;
  cur medipeople.attendance%rowtype;
  rid uuid;
  changed boolean;
  why text;
  n_ins integer := 0;
  n_upd integer := 0;
  n_same integer := 0;
  n_skip integer := 0;
  skipped jsonb := '[]'::jsonb;
begin
  if not medipeople_private.at_least('manager') then
    raise exception '출퇴근 파일을 올릴 권한이 없어요.' using errcode = '42501';
  end if;
  if not medipeople_private.clock_on('file') then
    raise exception '이 병원은 출퇴근 파일 가져오기를 쓰지 않아요.' using errcode = '42501';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception '올릴 줄이 없어요.' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_rows) > 5000 then
    raise exception '한 번에 5,000줄까지 올릴 수 있어요. 파일을 나눠서 올려 주세요.' using errcode = 'P0001';
  end if;

  for r in
    select (x ->> 'employee_id')::uuid as employee_id,
           (x ->> 'work_date')::date as work_date,
           date_trunc('minute', nullif(x ->> 'clock_in', '')::time)::time as clock_in,
           date_trunc('minute', nullif(x ->> 'clock_out', '')::time)::time as clock_out
    from jsonb_array_elements(p_rows) x
  loop
    changed := false;
    why := null;
    if r.employee_id is null or r.work_date is null or r.clock_in is null
       or not exists (select 1 from medipeople.employees e where e.id = r.employee_id) then
      why := '읽을 수 없는 줄';
    elsif r.work_date > today then
      why := '오늘보다 뒤의 날짜';
    else
      select * into cur from medipeople.attendance a where a.employee_id = r.employee_id and a.work_date = r.work_date for update;
      if not found then
        insert into medipeople.attendance (employee_id, work_date, clock_in, clock_out, source)
          values (r.employee_id, r.work_date, r.clock_in, r.clock_out, '파일')
          returning id into rid;
        n_ins := n_ins + 1;
        changed := true;
      elsif cur.absent_confirmed then
        why := '결근으로 확인한 날';
      elsif cur.source in ('정정', '직접입력') then
        why := '이미 정정한 날';
      elsif cur.source <> '파일' then
        why := '단말기나 버튼으로 찍은 날';
      elsif cur.clock_in is not distinct from r.clock_in and cur.clock_out is not distinct from r.clock_out then
        n_same := n_same + 1;
      else
        update medipeople.attendance set clock_in = r.clock_in, clock_out = r.clock_out where id = cur.id;
        rid := cur.id;
        n_upd := n_upd + 1;
        changed := true;
      end if;
    end if;

    if why is not null then
      n_skip := n_skip + 1;
      skipped := skipped || jsonb_build_object('employee_id', r.employee_id, 'work_date', r.work_date, 'why', why);
    end if;
    if changed and me is not null and r.employee_id = me then
      insert into medipeople.attendance_corrections
        (attendance_id, employee_id, work_date, kind, before_in, before_out, after_in, after_out, reason, actor, actor_name)
      values
        (rid, r.employee_id, r.work_date, '파일(본인)', cur.clock_in, cur.clock_out, r.clock_in, r.clock_out,
         '파일 가져오기에 올린 사람 자신의 기록이 들어 있음', (select auth.uid()), medipeople_private.my_name());
    end if;
  end loop;

  return jsonb_build_object('inserted', n_ins, 'updated', n_upd, 'unchanged', n_same, 'skipped', n_skip, 'skipped_rows', skipped);
end
$$;

revoke all on function
  medipeople.clock_self(text), medipeople.kiosk_clock(text, text, text), medipeople.set_employee_pin(uuid, text),
  medipeople.pin_holders(), medipeople.attendance_fixable(), medipeople.save_attendance(uuid, date, time, time, text),
  medipeople.confirm_absence(uuid, date, boolean, text), medipeople.request_attendance_fix(date, time, time, text),
  medipeople.cancel_attendance_request(uuid), medipeople.decide_attendance_request(uuid, boolean, text),
  medipeople.import_attendance(jsonb)
  from public, anon;
grant execute on function
  medipeople.clock_self(text), medipeople.kiosk_clock(text, text, text), medipeople.set_employee_pin(uuid, text),
  medipeople.pin_holders(), medipeople.attendance_fixable(), medipeople.save_attendance(uuid, date, time, time, text),
  medipeople.confirm_absence(uuid, date, boolean, text), medipeople.request_attendance_fix(date, time, time, text),
  medipeople.cancel_attendance_request(uuid), medipeople.decide_attendance_request(uuid, boolean, text),
  medipeople.import_attendance(jsonb)
  to authenticated;

-- ---------------------------------------------------------------------------
-- 권한(RLS)
-- ---------------------------------------------------------------------------

alter table medipeople.attendance enable row level security;
alter table medipeople.attendance_requests enable row level security;
alter table medipeople.attendance_corrections enable row level security;
alter table medipeople.employee_pins enable row level security;

-- 로그인한 사람은 읽기만 한다. 넣기·고치기·지우기 권한은 주지 않는다(위의 함수만 쓴다).
-- PIN 표는 읽기 권한도 주지 않는다.
revoke all on medipeople.attendance, medipeople.attendance_requests, medipeople.attendance_corrections, medipeople.employee_pins from anon, authenticated;
grant select on medipeople.attendance, medipeople.attendance_requests, medipeople.attendance_corrections to authenticated;

-- 실장·팀장 이상은 모두 읽고, 직원은 자기 줄만 읽는다. 단말기 계정은 아무것도 읽지 못한다.
create policy attendance_read on medipeople.attendance
  for select to authenticated
  using ((select medipeople_private.at_least('manager')) or employee_id = (select medipeople_private.my_employee_id()));

create policy attendance_requests_read on medipeople.attendance_requests
  for select to authenticated
  using ((select medipeople_private.at_least('manager')) or employee_id = (select medipeople_private.my_employee_id()));

create policy attendance_corrections_read on medipeople.attendance_corrections
  for select to authenticated
  using ((select medipeople_private.at_least('manager')) or employee_id = (select medipeople_private.my_employee_id()));
