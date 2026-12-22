-- 근태관리 스킬: 완성본에서 뒤에 고친 휴가 문제를 가져온다(완성본 0023의 leave_annual_left, 0024 전체).
-- 남은 연차보다 많은 신청을 DB에서도 막는다. 신청, 대신 넣기, 제안 받아들이기가 같은 확인을 한다.
-- 근태관리 스킬에서 더한 것: 병원 설정 leave.accrual이 'manual'이면 자동 계산을 끄고, 올해(1월 1일~12월 31일)의 '연차 조정'만 센다.

create or replace function medipeople_private.leave_annual_left(p_employee uuid, p_as_of date, p_except uuid)
returns numeric
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_hire date;
  v_out date;
  v_at date := p_as_of;
  v_fiscal boolean := coalesce(medipeople_private.leave_setting('basis'), 'hire') = 'fiscal';
  v_exact boolean := coalesce(medipeople_private.leave_setting('opt_exact_year')::boolean, false);
  v_rate boolean := coalesce(medipeople_private.leave_setting('opt_attendance_rate')::boolean, false);
  v_manual boolean := coalesce(medipeople_private.leave_setting('accrual'), 'auto') = 'manual';
  v_first_end date;
  v_months integer;
  v_years integer;
  v_n integer;
  v_from date;
  v_to date;
  v_days numeric := 0;
  v_monthly numeric := 0;
  v_prior_from date;
  v_prior_to date;
  v_work integer;
  v_absent integer;
  v_perfect integer := 0;
  v_used numeric;
  v_early numeric;
  v_adjust numeric;
  v_expired numeric := 0;
  i integer;
begin
  select e.hire_date, e.leave_date into v_hire, v_out from medipeople.employees e where e.id = p_employee;
  if v_hire is null then
    return 0;
  end if;
  if v_exact and v_out is not null and v_out < v_at then
    v_at := v_out;
  end if;
  if v_at < v_hire then
    return 0;
  end if;
  v_first_end := (v_hire + interval '1 year')::date - 1;

  -- 근태관리 스킬: 자동 계산을 끈 병원은 올해 1월 1일~12월 31일의 '연차 조정'에서 쓴 연차만 뺀다.
  if v_manual then
    v_from := make_date(extract(year from v_at)::integer, 1, 1);
    v_to := make_date(extract(year from v_at)::integer, 12, 31);
    select coalesce(sum(r.days), 0) into v_used
      from medipeople.leave_requests r
      where r.employee_id = p_employee and r.leave_type in ('연차', '오전반차', '오후반차', '반반차')
        and r.status in ('신청', '승인', '변경제안') and r.start_date between v_from and v_to
        and (p_except is null or r.id <> p_except);
    select coalesce(sum(g.days), 0) into v_adjust from medipeople.leave_grants g
      where g.employee_id = p_employee and g.canceled_at is null and g.kind = '연차 조정' and g.grant_date between v_from and v_to;
    return round(v_adjust - v_used, 2);
  end if;

  -- 다 채운 해의 수와 달의 수
  v_years := extract(year from v_at)::integer - extract(year from v_hire)::integer;
  if (v_hire + make_interval(years => v_years))::date > v_at then
    v_years := v_years - 1;
  end if;
  v_months := (extract(year from v_at)::integer - extract(year from v_hire)::integer) * 12 + extract(month from v_at)::integer - extract(month from v_hire)::integer;
  if (v_hire + make_interval(months => v_months))::date > v_at then
    v_months := v_months - 1;
  end if;
  v_monthly := least(11, v_months);

  if not v_fiscal then
    if v_years < 1 then
      v_from := v_hire;
      v_to := v_first_end;
      v_days := v_monthly;
      v_n := 0;
    else
      v_from := (v_hire + make_interval(years => v_years))::date;
      v_to := (v_hire + make_interval(years => v_years + 1))::date - 1;
      v_n := v_years;
      v_prior_from := (v_hire + make_interval(years => v_years - 1))::date;
      v_prior_to := v_from - 1;
    end if;
    v_monthly := 0;
  else
    v_n := extract(year from v_at)::integer - extract(year from v_hire)::integer - 1;
    v_from := make_date(extract(year from v_at)::integer, 1, 1);
    v_to := make_date(extract(year from v_at)::integer, 12, 31);
    if v_n < 1 then
      v_from := v_hire;
      v_days := v_monthly;
      if v_n = 0 then
        -- 입사한 다음 해: 입사한 해에 일한 비율 + 입사 1년 전까지 한 달마다 1일
        v_days := v_monthly + least(15, round(15.0 * (make_date(extract(year from v_hire)::integer, 12, 31) - v_hire + 1) / 365, 1));
      else
        v_monthly := 0;
      end if;
    else
      v_monthly := 0;
      v_prior_from := make_date(extract(year from v_at)::integer - 1, 1, 1);
      v_prior_to := make_date(extract(year from v_at)::integer - 1, 12, 31);
    end if;
  end if;

  if v_n >= 1 then
    v_days := least(25, 15 + (v_n - 1) / 2);
    if v_rate then
      v_work := medipeople_private.leave_work_days(p_employee, v_prior_from, v_prior_to);
      select count(distinct a.work_date) into v_absent from medipeople.attendance a
        where a.employee_id = p_employee and a.absent_confirmed and a.work_date between v_prior_from and v_prior_to;
      if v_work > 0 and (v_work - v_absent)::numeric / v_work < 0.8 then
        for i in 0..11 loop
          if (v_prior_from + make_interval(months => i + 1))::date - 1 <= v_prior_to and not exists (
            select 1 from medipeople.attendance a where a.employee_id = p_employee and a.absent_confirmed
              and a.work_date between (v_prior_from + make_interval(months => i))::date and (v_prior_from + make_interval(months => i + 1))::date - 1
          ) then
            v_perfect := v_perfect + 1;
          end if;
        end loop;
        v_days := least(12, v_perfect);
      end if;
    end if;
  end if;

  select coalesce(sum(r.days), 0), coalesce(sum(r.days) filter (where r.status = '승인' and r.start_date <= v_first_end), 0)
    into v_used, v_early
    from medipeople.leave_requests r
    where r.employee_id = p_employee and r.leave_type in ('연차', '오전반차', '오후반차', '반반차')
      and r.status in ('신청', '승인', '변경제안') and r.start_date between v_from and v_to
      and (p_except is null or r.id <> p_except);
  select coalesce(sum(g.days), 0) into v_adjust from medipeople.leave_grants g
    where g.employee_id = p_employee and g.canceled_at is null and g.kind = '연차 조정' and g.grant_date between v_from and v_to;
  -- 회계연도 기준의 둘째 해: 입사 1년이 되기 전에 쓰지 않은 달마다의 연차는 사라진다.
  if v_monthly > 0 and v_at > v_first_end then
    v_expired := greatest(0, v_monthly - v_early);
  end if;
  return round(v_days + v_adjust - v_used - v_expired, 2);
end
$$;

revoke all on function medipeople_private.leave_annual_left(uuid, date, uuid) from public, anon, authenticated;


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
  elsif p_type in ('연차', '오전반차', '오후반차', '반반차') then
    left_days := medipeople_private.leave_annual_left(target, (now() at time zone 'Asia/Seoul')::date, null);
    if d > left_days then
      raise exception '남은 연차(%일)보다 많아요.', trim_scale(left_days) using errcode = 'P0001';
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
    elsif req.leave_type in ('연차', '오전반차', '오후반차', '반반차') then
      left_days := medipeople_private.leave_annual_left(req.employee_id, (now() at time zone 'Asia/Seoul')::date, req.id);
      if d > left_days then
        raise exception '남은 연차(%일)보다 많아요.', trim_scale(left_days) using errcode = 'P0001';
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
