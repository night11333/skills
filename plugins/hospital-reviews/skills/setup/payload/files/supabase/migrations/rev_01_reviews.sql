-- 후기관리 스킬: 마케팅 > 고객 후기. 우리 병원 후기를 모아 칭찬·불만과 주제로 나누고, 확인할 후기를 놓치지 않게 한다.
-- 완성본(supabase/migrations/0033, 0034)의 고객 후기에서 후기 표와 넣기·나누기·확인·빼기를 떼어 왔다.
-- 자동 수집(앱 연결), 후기를 쓴 고객 추정, AI 다시 나누기는 넣지 않았다.
-- 원칙
--   1. 우리 병원 후기만 담는다. 작성자의 닉네임, 프로필, 사진을 담는 칸은 없다.
--      본문의 전화번호와 주민등록번호 모양은 저장하기 전에 가린다(브라우저가 한 번, 이 파일의 함수가 한 번 더).
--   2. 후기를 모으는 일(붙여 넣기, 파일, 직원 노트북의 수집기)은 프로그램 밖에서 하고, 여기에는 줄만 넣는다.
--      프로그램은 후기 플랫폼에 접속하지 않는다. 후기를 지어내거나, 답글을 달거나, 광고에 싣는 함수는 없다.
--   3. 후기 목록, 분류, 확인 표시는 실장·팀장 이상과 '마케팅' 표시가 있는 직원만 다룬다(can_mkt).
--      화면에서 메뉴를 숨기는 것과 별도로, 읽기(RLS)와 쓰기(아래 함수)를 DB가 같은 규칙으로 막는다.
--   4. 줄을 지우지 않는다. 잘못 넣은 후기는 '뺌'으로 표시한다.
--   5. 화면은 표를 읽기만 한다. 쓰기는 모두 아래 함수가 한다. 로그인하지 않은 사람에게 열린 표나 함수는 없다.
-- 다른 스킬과 같이 쓰는 도우미(my_name, has_patient_info, can_mkt, cs_text, cs_date)는 완성본과 같은 내용으로 'create or replace'한다.
-- 다른 스킬이 먼저 만들었어도 부딪히지 않는다.

-- ---------------------------------------------------------------------------
-- 같이 쓰는 도우미(완성본과 같다)
-- ---------------------------------------------------------------------------

-- 글에 휴대전화 번호나 주민등록번호 모양이 있는지 본다(완성본 0007).
create or replace function medipeople_private.has_patient_info(t text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select t is not null and (
    t ~ '(^|[^0-9])01[016789][-. ]?[0-9]{3,4}[-. ]?[0-9]{4}([^0-9]|$)'
    or t ~ '(^|[^0-9])[0-9]{6}[- ]?[1-8][0-9]{6}([^0-9]|$)'
  )
$$;

-- 지금 로그인한 사람의 이름(완성본 0002). 누가 바꿨는지 남길 때 쓴다.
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

-- 마케팅을 쓰는 사람: 실장·팀장 이상과 '마케팅' 표시가 있는 직원(완성본 0018).
create or replace function medipeople_private.can_mkt()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select medipeople_private.at_least('manager')
    or (
      medipeople_private.my_role() = 'staff'
      and exists (select 1 from medipeople.accounts a where a.user_id = (select auth.uid()) and 'marketing' = any (a.perms))
    )
$$;
revoke all on function medipeople_private.can_mkt() from public, anon, authenticated;
-- 읽기 규칙(RLS)이 부르는 함수는 로그인한 사람이 부를 수 있어야 한다.
grant execute on function medipeople_private.can_mkt() to authenticated;

-- 글 칸을 읽는다(완성본 0017). 비었으면 null. 너무 길거나 번호 모양이 있으면 거절한다.
create or replace function medipeople_private.cs_text(p jsonb, k text, p_max integer, p_label text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := nullif(btrim(coalesce(p ->> k, '')), '');
begin
  if v is null then
    return null;
  end if;
  if length(v) > p_max then
    raise exception '%은(는) %자까지 적을 수 있어요.', p_label, p_max using errcode = 'P0001';
  end if;
  if medipeople_private.has_patient_info(v) then
    raise exception '%에 전화번호나 주민등록번호 모양의 글자가 있어요. 이름, 연락처, 주민등록번호, 진단명은 적지 마세요.', p_label using errcode = 'P0001';
  end if;
  return v;
end
$$;

-- 날짜 칸을 읽는다(완성본 0017). 비었으면 null. YYYY-MM-DD가 아니면 거절한다.
create or replace function medipeople_private.cs_date(p jsonb, k text, p_label text)
returns date
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := nullif(btrim(coalesce(p ->> k, '')), '');
begin
  if v is null then
    return null;
  end if;
  if v !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    raise exception '%을(를) 확인해 주세요.', p_label using errcode = 'P0001';
  end if;
  begin
    return v::date;
  exception when others then
    raise exception '%을(를) 확인해 주세요.', p_label using errcode = 'P0001';
  end;
end
$$;

-- ---------------------------------------------------------------------------
-- 표
-- ---------------------------------------------------------------------------

create table medipeople.mkt_reviews (
  id uuid primary key default gen_random_uuid(),
  platform text not null check (platform in ('네이버 플레이스', '카카오맵', '구글 지도', '강남언니', '바비톡', '여신티켓', '기타')),
  written_on date not null,
  treated_on date,
  written_time time,
  rating numeric(2, 1) check (rating is null or rating between 1 and 5),
  treatment text check (treatment is null or length(treatment) <= 40),
  content text not null check (length(content) between 1 and 5000),
  replied boolean not null default false,
  source_url text check (source_url is null or (length(source_url) <= 500 and source_url ~ '^https://')),
  dedupe_key text not null,
  via text not null default '붙여 넣기' check (via in ('붙여 넣기', '파일', '플레이라이트')),
  sentiment text not null check (sentiment in ('칭찬', '보통', '불만', '문의·요청')),
  topics text[] not null default '{}' check (topics <@ array['대기 시간', '친절', '가격', '시술 결과', '시설', '설명·상담', '예약', '통증']::text[]),
  class_by text not null default '규칙' check (class_by in ('규칙', '사람', 'AI')),
  checked_at timestamptz,
  checked_name text,
  handle_memo text check (handle_memo is null or length(handle_memo) <= 300),
  status text not null default '정상' check (status in ('정상', '뺌')),
  created_at timestamptz not null default now(),
  created_by uuid,
  created_name text,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  updated_name text,
  constraint mkt_reviews_treated_on_check check (treated_on is null or (treated_on <= written_on and treated_on >= written_on - 730)),
  constraint mkt_reviews_no_patient_info_check check (
    not medipeople_private.has_patient_info(content) and not medipeople_private.has_patient_info(treatment)
    and not medipeople_private.has_patient_info(handle_memo)
  )
);
create unique index mkt_reviews_dedupe_key on medipeople.mkt_reviews (platform, dedupe_key);
create index mkt_reviews_written_idx on medipeople.mkt_reviews (written_on);
comment on table medipeople.mkt_reviews is '고객 후기(마케팅). 우리 병원 후기 한 건이 한 줄이다. 작성자의 닉네임·프로필·사진은 담지 않는다. 프로그램은 플랫폼에 접속하지 않고, 사람이 붙여 넣거나 파일로 올린 줄만 담는다. 지우지 않고 뺌으로 표시한다.';
comment on column medipeople.mkt_reviews.treated_on is '시술일. 후기에 적힌 시술 날짜(바비톡 시술시기). 뽑기 규칙이 받은 날로 먼저 본다.';
comment on column medipeople.mkt_reviews.dedupe_key is '같은 후기를 두 번 넣지 않게 하는 값: 원문 주소가 있으면 주소, 없으면 작성일과 본문의 md5.';
comment on column medipeople.mkt_reviews.class_by is '분류를 누가 붙였는지: 규칙(낱말 규칙), 사람(직원이 고침), AI(AI 다시 보기를 사람이 받아들임. 이 스킬에는 없다).';

-- ---------------------------------------------------------------------------
-- 안에서 쓰는 함수
-- ---------------------------------------------------------------------------

-- 본문의 휴대전화 번호와 주민등록번호 모양을 가린다(has_patient_info가 잡는 모양과 같다).
create or replace function medipeople_private.mkt_review_scrub(t text)
returns text
language sql
immutable
set search_path = ''
as $$
  select btrim(regexp_replace(
    regexp_replace(coalesce(t, ''), '(^|[^0-9])[0-9]{6}[- ]?[1-8][0-9]{6}(?=[^0-9]|$)', '\1[번호]', 'g'),
    '(^|[^0-9])01[016789][-. ]?[0-9]{3,4}[-. ]?[0-9]{4}(?=[^0-9]|$)', '\1[전화번호]', 'g'))
$$;

-- 후기의 주제 값을 읽는다. 목록에 없는 값이면 거절한다.
create or replace function medipeople_private.mkt_review_topics(p jsonb)
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_all text[] := array['대기 시간', '친절', '가격', '시술 결과', '시설', '설명·상담', '예약', '통증'];
  v_out text[] := '{}';
  x text;
begin
  if p is null or jsonb_typeof(p) = 'null' then
    return v_out;
  end if;
  if jsonb_typeof(p) <> 'array' then
    raise exception '주제를 확인해 주세요.' using errcode = 'P0001';
  end if;
  for x in select jsonb_array_elements_text(p) loop
    if not (x = any (v_all)) then
      raise exception '''%''은(는) 주제 목록에 없어요.', x using errcode = 'P0001';
    end if;
    if not (x = any (v_out)) then
      v_out := v_out || x;
    end if;
  end loop;
  return v_out;
end
$$;

revoke all on function medipeople_private.mkt_review_scrub(text), medipeople_private.mkt_review_topics(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 화면이 부르는 함수: 후기 넣기, 분류, 다시 나누기, 확인, 빼기
-- ---------------------------------------------------------------------------

-- 후기를 넣는다(실장·팀장 이상, 마케팅 담당). 한 번에 500건까지.
--   p_rows: [{ platform, written_on, treated_on, written_time, rating, treatment, content, replied, source_url, sentiment, topics }]
--   분류(sentiment, topics)는 브라우저가 낱말 규칙으로 붙여 보낸다(src/domain/reviewExtract.ts).
--   같은 후기(플랫폼이 같고 원문 주소가 같거나, 작성일과 본문이 같음)는 건너뛴다.
--   한 줄이라도 틀리면 하나도 넣지 않는다(함수 하나가 한 묶음이다).
--   돌려주는 것: { added, skipped }
create or replace function medipeople.mkt_review_import(p_rows jsonb, p_via text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_added integer := 0;
  v_skipped integer := 0;
  r jsonb;
  v_platform text;
  v_date date;
  v_treated date;
  v_time time;
  v_rating numeric;
  v_content text;
  v_url text;
  v_sent text;
  v_key text;
  v_n integer;
begin
  if not medipeople_private.can_mkt() then
    raise exception '후기는 실장·팀장 이상과 마케팅 담당만 넣을 수 있어요.' using errcode = '42501';
  end if;
  if p_via is null or p_via not in ('붙여 넣기', '파일', '플레이라이트') then
    raise exception '넣는 방법을 확인해 주세요.' using errcode = 'P0001';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception '넣을 후기가 없어요.' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_rows) > 500 then
    raise exception '후기는 한 번에 500건까지 넣을 수 있어요.' using errcode = 'P0001';
  end if;
  for r in select x.v from jsonb_array_elements(p_rows) as x(v) loop
    v_platform := btrim(coalesce(r ->> 'platform', ''));
    if v_platform not in ('네이버 플레이스', '카카오맵', '구글 지도', '강남언니', '바비톡', '여신티켓', '기타') then
      raise exception '플랫폼을 목록에서 골라 주세요.' using errcode = 'P0001';
    end if;
    v_date := medipeople_private.cs_date(r, 'written_on', '작성일');
    if v_date is null then
      raise exception '작성일을 넣어 주세요.' using errcode = 'P0001';
    end if;
    if v_date > v_today then
      raise exception '작성일이 오늘보다 뒤예요.' using errcode = 'P0001';
    end if;
    v_treated := medipeople_private.cs_date(r, 'treated_on', '시술일');
    if v_treated is not null and (v_treated > v_date or v_treated < v_date - 730) then
      raise exception '시술일은 작성일과 그 앞 2년 사이여야 해요.' using errcode = 'P0001';
    end if;
    v_time := null;
    if nullif(btrim(coalesce(r ->> 'written_time', '')), '') is not null then
      if (r ->> 'written_time') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
        raise exception '작성 시각은 14:30처럼 적어 주세요.' using errcode = 'P0001';
      end if;
      v_time := (r ->> 'written_time')::time;
    end if;
    v_rating := null;
    if r ? 'rating' and jsonb_typeof(r -> 'rating') = 'number' then
      v_rating := round((r ->> 'rating')::numeric, 1);
      if v_rating < 1 or v_rating > 5 then
        raise exception '별점은 1에서 5까지예요.' using errcode = 'P0001';
      end if;
    end if;
    v_content := left(medipeople_private.mkt_review_scrub(r ->> 'content'), 5000);
    if v_content = '' then
      raise exception '후기 내용이 비어 있어요.' using errcode = 'P0001';
    end if;
    v_url := nullif(btrim(coalesce(r ->> 'source_url', '')), '');
    if v_url is not null and (length(v_url) > 500 or v_url !~ '^https://') then
      raise exception '원문 주소는 https://로 시작해야 해요.' using errcode = 'P0001';
    end if;
    v_sent := coalesce(r ->> 'sentiment', '');
    if v_sent not in ('칭찬', '보통', '불만', '문의·요청') then
      raise exception '분류를 확인해 주세요.' using errcode = 'P0001';
    end if;
    v_key := coalesce(v_url, v_date::text || '/' || md5(v_content));

    insert into medipeople.mkt_reviews (platform, written_on, treated_on, written_time, rating, treatment, content, replied, source_url, dedupe_key,
        via, sentiment, topics, created_by, created_name, updated_by, updated_name)
      values (v_platform, v_date, v_treated, v_time, v_rating,
        medipeople_private.cs_text(jsonb_build_object('t', left(medipeople_private.mkt_review_scrub(r ->> 'treatment'), 40)), 't', 40, '시술'),
        v_content, coalesce(r -> 'replied' = 'true'::jsonb, false), v_url, v_key,
        p_via, v_sent, medipeople_private.mkt_review_topics(r -> 'topics'),
        (select auth.uid()), medipeople_private.my_name(), (select auth.uid()), medipeople_private.my_name())
      on conflict (platform, dedupe_key) do nothing;
    get diagnostics v_n = row_count;
    if v_n = 1 then
      v_added := v_added + 1;
    else
      v_skipped := v_skipped + 1;
    end if;
  end loop;
  return jsonb_build_object('added', v_added, 'skipped', v_skipped);
end
$$;

-- 후기의 분류를 고친다(실장·팀장 이상, 마케팅 담당). p_by: '사람'(직원이 고침) 또는 'AI'(AI 다시 보기를 받아들임).
create or replace function medipeople.mkt_review_classify(p_id uuid, p_sentiment text, p_topics jsonb, p_by text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old medipeople.mkt_reviews%rowtype;
begin
  if not medipeople_private.can_mkt() then
    raise exception '후기는 실장·팀장 이상과 마케팅 담당만 고칠 수 있어요.' using errcode = '42501';
  end if;
  if p_sentiment is null or p_sentiment not in ('칭찬', '보통', '불만', '문의·요청') then
    raise exception '분류를 확인해 주세요.' using errcode = 'P0001';
  end if;
  if p_by is null or p_by not in ('사람', 'AI') then
    raise exception '누가 분류했는지 확인해 주세요.' using errcode = 'P0001';
  end if;
  select * into v_old from medipeople.mkt_reviews v where v.id = p_id for update;
  if not found then
    raise exception '후기를 찾지 못했어요.' using errcode = 'P0001';
  end if;
  if v_old.status = '뺌' then
    raise exception '뺀 후기는 고칠 수 없어요.' using errcode = 'P0001';
  end if;
  update medipeople.mkt_reviews v
    set sentiment = p_sentiment, topics = medipeople_private.mkt_review_topics(p_topics), class_by = p_by,
        updated_by = (select auth.uid()), updated_name = medipeople_private.my_name()
    where v.id = p_id;
end
$$;

-- 낱말 규칙을 고친 뒤, 규칙으로 나눈 후기를 지금 규칙으로 다시 나눈다(실장·팀장 이상, 마케팅 담당).
--   p_rows: [{ id, sentiment, topics }] (브라우저가 지금 규칙으로 다시 나눈 값). 한 번에 1,000건까지.
--   사람이 고친 후기(class_by가 '규칙'이 아님)와 뺀 후기는 건드리지 않는다. 값이 같으면 고치지 않는다.
--   돌려주는 것: { changed }
create or replace function medipeople.mkt_review_reclassify(p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r jsonb;
  v_sent text;
  v_topics text[];
  v_changed integer := 0;
  v_n integer;
begin
  if not medipeople_private.can_mkt() then
    raise exception '후기는 실장·팀장 이상과 마케팅 담당만 다시 나눌 수 있어요.' using errcode = '42501';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception '다시 나눌 후기를 확인해 주세요.' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_rows) > 1000 then
    raise exception '한 번에 1,000건까지 다시 나눌 수 있어요.' using errcode = 'P0001';
  end if;
  for r in select x.v from jsonb_array_elements(p_rows) as x(v) loop
    v_sent := coalesce(r ->> 'sentiment', '');
    if v_sent not in ('칭찬', '보통', '불만', '문의·요청') then
      raise exception '분류를 확인해 주세요.' using errcode = 'P0001';
    end if;
    v_topics := medipeople_private.mkt_review_topics(r -> 'topics');
    update medipeople.mkt_reviews v
      set sentiment = v_sent, topics = v_topics, updated_by = (select auth.uid()), updated_name = medipeople_private.my_name()
      where v.id = (r ->> 'id')::uuid and v.class_by = '규칙' and v.status = '정상'
        and (v.sentiment <> v_sent or v.topics <> v_topics);
    get diagnostics v_n = row_count;
    v_changed := v_changed + v_n;
  end loop;
  return jsonb_build_object('changed', v_changed);
end
$$;

-- 후기를 확인했다고 표시하고 처리 메모를 적는다(실장·팀장 이상, 마케팅 담당). p_checked가 false면 확인 표시를 푼다.
create or replace function medipeople.mkt_review_check(p_id uuid, p_checked boolean, p_memo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_memo text := medipeople_private.cs_text(jsonb_build_object('m', p_memo), 'm', 300, '처리 메모');
  v_old medipeople.mkt_reviews%rowtype;
begin
  if not medipeople_private.can_mkt() then
    raise exception '후기는 실장·팀장 이상과 마케팅 담당만 확인할 수 있어요.' using errcode = '42501';
  end if;
  select * into v_old from medipeople.mkt_reviews v where v.id = p_id for update;
  if not found then
    raise exception '후기를 찾지 못했어요.' using errcode = 'P0001';
  end if;
  if v_old.status = '뺌' then
    raise exception '뺀 후기는 고칠 수 없어요.' using errcode = 'P0001';
  end if;
  update medipeople.mkt_reviews v
    set checked_at = case when coalesce(p_checked, false) then coalesce(v_old.checked_at, now()) else null end,
        checked_name = case when coalesce(p_checked, false) then coalesce(v_old.checked_name, medipeople_private.my_name()) else null end,
        handle_memo = v_memo,
        updated_by = (select auth.uid()), updated_name = medipeople_private.my_name()
    where v.id = p_id;
end
$$;

-- 잘못 넣은 후기를 '뺌'으로 표시하거나 되살린다(실장·팀장 이상, 마케팅 담당). 줄은 남는다.
create or replace function medipeople.mkt_review_set_status(p_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not medipeople_private.can_mkt() then
    raise exception '후기는 실장·팀장 이상과 마케팅 담당만 뺄 수 있어요.' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('정상', '뺌') then
    raise exception '상태를 확인해 주세요.' using errcode = 'P0001';
  end if;
  update medipeople.mkt_reviews v
    set status = p_status, updated_by = (select auth.uid()), updated_name = medipeople_private.my_name()
    where v.id = p_id;
  if not found then
    raise exception '후기를 찾지 못했어요.' using errcode = 'P0001';
  end if;
end
$$;

revoke all on function
  medipeople.mkt_review_import(jsonb, text), medipeople.mkt_review_classify(uuid, text, jsonb, text), medipeople.mkt_review_reclassify(jsonb),
  medipeople.mkt_review_check(uuid, boolean, text), medipeople.mkt_review_set_status(uuid, text)
  from public, anon;
grant execute on function
  medipeople.mkt_review_import(jsonb, text), medipeople.mkt_review_classify(uuid, text, jsonb, text), medipeople.mkt_review_reclassify(jsonb),
  medipeople.mkt_review_check(uuid, boolean, text), medipeople.mkt_review_set_status(uuid, text)
  to authenticated;

-- ---------------------------------------------------------------------------
-- 읽기 권한(RLS)
-- ---------------------------------------------------------------------------

alter table medipeople.mkt_reviews enable row level security;
revoke all on medipeople.mkt_reviews from anon, authenticated;
grant select on medipeople.mkt_reviews to authenticated;

-- 후기: 실장·팀장 이상과 마케팅 담당
create policy mkt_reviews_read on medipeople.mkt_reviews
  for select to authenticated
  using ((select medipeople_private.can_mkt()));

create trigger mkt_reviews_touch before update on medipeople.mkt_reviews for each row execute function medipeople_private.touch();
