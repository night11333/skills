-- 근태관리 스킬: 휴가로 부서의 필수 인원보다 적어지는 날을 막는다(완성본에 없던 기능).
-- 병원 설정 staffing: { "데스크": [월, 화, 수, 목, 금, 토, 일] } 부서마다 요일별 필수 인원. 0이면 확인하지 않는다.
-- 병원 설정 leave.staff_short: 'ask'(기본, 한 번 더 묻고 승인) 또는 'block'(승인 막기).
-- 그날 근무하는 사람은 leave_work_days로 센다(근무 요일, 공휴일, 휴직, 입사·퇴사일). 근무표 스킬을 설치하면 그 함수가 근무표를 따른다.
-- 승인된 하루 휴가는 빼고, 반차(오전반차, 오후반차, 반반차)는 근무로 센다. 신청한 사람이 반차면 확인하지 않는다.
-- 휴가가 승인되는 세 곳(승인, 대신 넣기, 다른 날 제안)이 같은 확인을 한다. 화면(src/domain/staffing.ts)도 같은 규칙이다.

alter table medipeople.leave_requests add column if not exists staff_short jsonb;
comment on column medipeople.leave_requests.staff_short is '필수 인원 부족을 알고 승인한 날들 [{date, dept, need, have}]. 비어 있으면 모자라지 않았다.';

-- 그 휴가로 필수 인원보다 적어지는 날. [{date, dept, need, have}] have는 이 사람이 쉬면 남는 인원이다.
create or replace function medipeople_private.leave_staff_short(p_employee uuid, p_type text, p_start date, p_end date, p_except uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with emp as (
    select e.id, e.dept from medipeople.employees e where e.id = p_employee and e.dept is not null
  ),
  need as (
    select g::date as d, emp.dept,
      coalesce((s.data -> 'staffing' -> emp.dept ->> (extract(isodow from g)::integer - 1))::integer, 0) as need
    from emp, medipeople.hospital_settings s,
      generate_series(p_start::timestamp, p_end::timestamp, interval '1 day') g
    where s.id = 1
      and p_type not in ('오전반차', '오후반차', '반반차')
      and medipeople_private.leave_work_days(p_employee, g::date, g::date) = 1
  ),
  have as (
    select n.d, n.dept, n.need,
      (select count(*) from medipeople.employees o
        where o.dept = n.dept and o.id <> p_employee
          and medipeople_private.leave_work_days(o.id, n.d, n.d) = 1
          and not exists (
            select 1 from medipeople.leave_requests r
            where r.employee_id = o.id and r.status = '승인'
              and r.leave_type not in ('오전반차', '오후반차', '반반차')
              and n.d between r.start_date and r.end_date
              and (p_except is null or r.id <> p_except)))::integer as have
    from need n
    where n.need > 0
  )
  select coalesce(jsonb_agg(jsonb_build_object('date', d, 'dept', dept, 'need', need, 'have', have) order by d), '[]'::jsonb)
  from have
  where have < need
$$;

-- 승인하기 전에 부른다. 모자라지 않으면 null. 'block'이면 막고, 'ask'이면 p_ack가 true일 때만 통과하고 모자란 날을 돌려준다.
create or replace function medipeople_private.leave_staff_guard(p_employee uuid, p_type text, p_start date, p_end date, p_except uuid, p_ack boolean)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  short jsonb := medipeople_private.leave_staff_short(p_employee, p_type, p_start, p_end, p_except);
  msg text;
begin
  if jsonb_array_length(short) = 0 then
    return null;
  end if;
  select string_agg(to_char((x ->> 'date')::date, 'MM-DD') || ' ' || (x ->> 'dept') || ' ' || (x ->> 'have') || '명(필수 ' || (x ->> 'need') || '명)', ', ')
    into msg from jsonb_array_elements(short) x;
  if coalesce(medipeople_private.leave_setting('staff_short'), 'ask') = 'block' then
    raise exception '필수 인원보다 적어지는 날이 있어 승인할 수 없어요: %', msg using errcode = 'P0001';
  end if;
  if not coalesce(p_ack, false) then
    raise exception '필수 인원보다 적어지는 날이 있어요: %. 알고 승인하려면 한 번 더 확인해 주세요.', msg using errcode = 'P0001', hint = 'staff_short';
  end if;
  return short;
end
$$;

revoke all on function
  medipeople_private.leave_staff_short(uuid, text, date, date, uuid),
  medipeople_private.leave_staff_guard(uuid, text, date, date, uuid, boolean)
  from public, anon, authenticated;

-- 화면이 부른다. 신청하는 직원(자기 휴가)과 그 휴가를 승인할 수 있는 사람만 본다. 이름 없이 부서, 날짜, 인원만 돌려준다.
-- p_id를 주면 그 신청을 빼고 센다(이미 낸 신청을 승인할 때).
create or replace function medipeople.leave_staff_check(p_type text, p_start date, p_end date, p_employee uuid default null, p_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := medipeople_private.my_employee_id();
  target uuid := coalesce(p_employee, me);
begin
  if target is null or p_start is null or p_end is null or p_end < p_start or p_end - p_start > 365 then
    return '[]'::jsonb;
  end if;
  if target is distinct from me and not medipeople_private.leave_can_decide(target) then
    raise exception '이 직원의 휴가를 볼 권한이 없어요.' using errcode = '42501';
  end if;
  return medipeople_private.leave_staff_short(target, p_type, p_start, p_end, p_id);
end
$$;

-- 승인하는 세 함수에 '알고 승인함'(p_staff_ack)을 더한다. 받는 값이 바뀌어 지우고 다시 만든다.
drop function if exists medipeople.leave_request(text, date, date, text, uuid);
drop function if exists medipeople.leave_decide(uuid, boolean, text);
drop function if exists medipeople.leave_propose(uuid, date, date, text);

create or replace function medipeople.leave_request(p_type text, p_start date, p_end date, p_reason text default null, p_employee uuid default null, p_staff_ack boolean default false)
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
  short jsonb;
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
  elsif p_type in ('연차', '오전반차', '오후반차', '반반차') then
    left_days := medipeople_private.leave_annual_left(target, (now() at time zone 'Asia/Seoul')::date, null);
    if d > left_days then
      raise exception '남은 연차(%일)보다 많아요.', trim_scale(left_days) using errcode = 'P0001';
    end if;
  end if;

  -- 대신 넣으면 바로 승인되니, 승인할 때와 같이 필수 인원을 확인한다.
  if is_proxy then
    short := medipeople_private.leave_staff_guard(target, p_type, p_start, p_end, null, p_staff_ack);
  end if;

  insert into medipeople.leave_requests (employee_id, leave_type, start_date, end_date, days, reason, status, proxy, entered_name, decided_by, decided_name, decided_at, decide_note, staff_short)
    values (
      target, p_type, p_start, p_end, d, nullif(btrim(coalesce(p_reason, '')), ''),
      case when is_proxy then '승인' else '신청' end, is_proxy, medipeople_private.my_name(),
      case when is_proxy then (select auth.uid()) end,
      case when is_proxy then medipeople_private.my_name() end,
      case when is_proxy then now() end,
      case when is_proxy then '대신 입력' end,
      short)
    returning id into rid;
  return rid;
end
$$;


create or replace function medipeople.leave_decide(p_id uuid, p_approve boolean, p_note text default null, p_staff_ack boolean default false)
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
  short jsonb;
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
    short := medipeople_private.leave_staff_guard(req.employee_id, req.leave_type, req.start_date, req.end_date, req.id, p_staff_ack);
  elsif note = '' then
    raise exception '반려하는 까닭을 적어 주세요.' using errcode = 'P0001';
  end if;

  update medipeople.leave_requests
    set status = case when coalesce(p_approve, false) then '승인' else '반려' end,
        days = d, proposed_start = null, proposed_end = null,
        decided_by = (select auth.uid()), decided_name = medipeople_private.my_name(), decided_at = now(),
        decide_note = nullif(note, ''), staff_short = short, updated_at = now()
    where id = req.id;
end
$$;


create or replace function medipeople.leave_propose(p_id uuid, p_start date, p_end date, p_note text, p_staff_ack boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  req medipeople.leave_requests%rowtype;
  note text := btrim(coalesce(p_note, ''));
  short jsonb;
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
  -- 직원이 받아들이면 바로 승인되니, 제안할 때 필수 인원을 확인한다.
  short := medipeople_private.leave_staff_guard(req.employee_id, req.leave_type, p_start, p_end, req.id, p_staff_ack);
  update medipeople.leave_requests
    set status = '변경제안', proposed_start = p_start, proposed_end = p_end,
        decided_by = (select auth.uid()), decided_name = medipeople_private.my_name(), decided_at = now(),
        decide_note = note, staff_short = short, updated_at = now()
    where id = req.id;
end
$$;


revoke all on function
  medipeople.leave_request(text, date, date, text, uuid, boolean),
  medipeople.leave_decide(uuid, boolean, text, boolean),
  medipeople.leave_propose(uuid, date, date, text, boolean),
  medipeople.leave_staff_check(text, date, date, uuid, uuid)
  from public, anon;
grant execute on function
  medipeople.leave_request(text, date, date, text, uuid, boolean),
  medipeople.leave_decide(uuid, boolean, text, boolean),
  medipeople.leave_propose(uuid, date, date, text, boolean),
  medipeople.leave_staff_check(text, date, date, uuid, uuid)
  to authenticated;
