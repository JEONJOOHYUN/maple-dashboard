-- 내 수익: 하루 사냥 기록(income_days) · 가격 설정(income_settings) · 날짜별 보스 기록(income_boss).
-- 왜: 사냥이 끝나고 캡처 한 장으로 "오늘 얼마 벌었나"를 남기고, 달력에서 조각 · 사냥 메소 · 전리품 · 보스 메소를
--     날짜별로 봅니다. 보스 수익 화면은 이번 주 것만 들고 주가 바뀌면 비우므로, 잡은 날과 그때 금액을 따로 남깁니다.
-- 무엇:
--   · income_days     회원 × 날짜 한 줄. 메소 · 조각 개수와 **그날의** 조각 가격 · 수수료 · 1억당 원 →
--                     나중에 가격 설정을 바꿔도 지난 날 금액은 그대로입니다.
--   · income_settings 회원 한 줄. 다음 기록에 쓸 조각 가격 · 1억당 원(비어 있으면 사이트 기본값),
--                     보스 기록을 어느 주 · 어느 달까지 마감했는지(boss_closed · boss_month).
--   · income_boss     회원 × 기간 × 캐릭터 × 보스 한 줄. 잡은 날(day)과 그때 내 몫(결정석 · 보상) 금액.
--                     period = 주간 보스는 그 주 목요일 "YYYY-MM-DD", 월간 보스는 "YYYY-MM" → 같은 보스가 두 번 안 들어갑니다.
--                     그 주가 지나면 금액을 다시 계산하지 않습니다(가격 · 파티원을 바꿔도 지난 주는 그대로).
-- 누가 쓰나: 서버(app/income/actions.ts → lib/income/server.ts · boss.ts)만. 회원 id 를 조건으로 걸어 읽고 씁니다.
-- 읽기 · 쓰기: 정책이 없으므로 서버 전용 키(service role)만 — 회원 본인 토큰으로도 직접 못 읽습니다.
--             탈퇴하면 같이 지워집니다(on delete cascade).
-- 권한(GRANT)을 직접 적습니다(006 과 같은 이유). 표 이름에 public. 을 붙입니다. 여러 번 실행해도 안전합니다.

-- 1) 하루 사냥 기록. 사냥 수익(메소) = meso + 내림(shards × shard_price × (100 − fee) ÷ 100), 원 = 그 값 × won_per_eok ÷ 1억.
create table if not exists public.income_days (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null check (day >= date '2020-01-01'),                                    -- 사냥한 날(KST)
  meso bigint not null check (meso between 0 and 1000000000000),                         -- 끝나고 들고 있던 메소(0에서 시작) · 1조까지
  shards integer not null check (shards between 0 and 100000),                           -- 솔 에르다 조각 개수
  shard_price bigint not null check (shard_price between 0 and 1000000000),              -- 그날 조각 1개 값(메소) · 10억까지
  fee smallint not null default 3 check (fee between 0 and 100),                         -- 조각에서 떼는 경매장 수수료 %
  won_per_eok integer not null check (won_per_eok between 0 and 100000),                 -- 그날 1억 메소당 원
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);

alter table public.income_days enable row level security;

-- 서버 전용 키에는 Supabase 기본값으로 모든 권한이 붙어 있어 먼저 빼고 필요한 것만 줍니다.
revoke all on public.income_days from anon, authenticated, service_role;
grant select, insert, update, delete on public.income_days to service_role;

-- 2) 가격 설정 · 보스 기록 마감 표시. 지우기 권한 없음(탈퇴의 cascade 로만).
create table if not exists public.income_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  shard_price bigint check (shard_price between 0 and 1000000000),                       -- null = 사이트 기본값
  won_per_eok integer check (won_per_eok between 0 and 100000),                          -- null = 사이트 기본값
  boss_closed text not null default '' check (boss_closed ~ '^(\d{4}-\d{2}-\d{2})?$'),   -- 보스 기록을 끝까지 남긴 마지막 주(그 주 목요일)
  boss_month text not null default '' check (boss_month ~ '^(\d{4}-\d{2})?$'),          -- 월간 보스 기록을 끝까지 남긴 마지막 달
  updated_at timestamptz not null default now()
);

alter table public.income_settings enable row level security;

revoke all on public.income_settings from anon, authenticated, service_role;
grant select, insert, update on public.income_settings to service_role;

-- 3) 날짜별 보스 기록. 금액은 보스 수익 화면과 같은 계산(결정석 ÷ 파티원, 보상은 수수료 · 나눔 뒤 내 몫)의 결과입니다.
create table if not exists public.income_boss (
  user_id uuid not null references auth.users (id) on delete cascade,
  period text not null check (period ~ '^\d{4}-\d{2}(-\d{2})?$'),                         -- 주간: 그 주 목요일 / 월간: "YYYY-MM"
  ocid text not null check (ocid ~ '^[0-9a-f]{32,64}$'),                                 -- 넥슨의 캐릭터 식별값
  boss text not null check (char_length(boss) between 1 and 40),
  difficulty text not null check (char_length(difficulty) between 1 and 40),
  day date not null check (day >= date '2020-01-01'),                                    -- 잡은 날(KST)
  name text not null default '' check (char_length(name) <= 40),                         -- 그때 캐릭터 이름
  party smallint not null check (party between 1 and 6),
  crystal bigint not null check (crystal between 0 and 1000000000000),                   -- 보스 메소: 결정석 ÷ 파티원
  loot bigint not null check (loot between 0 and 100000000000000),                       -- 전리품: 먹은 보상의 내 몫(+ 개인 재료)
  won_per_eok integer not null check (won_per_eok between 0 and 100000),                 -- 그때 1억 메소당 원
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, period, ocid, boss)
);

create index if not exists income_boss_user_day on public.income_boss (user_id, day);

alter table public.income_boss enable row level security;

revoke all on public.income_boss from anon, authenticated, service_role;
grant select, insert, update on public.income_boss to service_role;

-- 달력 · 년 막대용: 보스 기록을 날짜별로 더해서 줍니다(줄 그대로 읽으면 한 해 수천 줄 → 최대 366줄).
-- 1억당 원이 다른 줄은 따로 묶어, 원으로 바꾸는 계산은 화면 코드(lib/income/calc.ts wonOf) 한 곳에서만 합니다.
create or replace function public.income_boss_days(p_user uuid, p_from date, p_to date)
returns table (day date, won_per_eok integer, crystal bigint, loot bigint)
language sql
stable
set search_path = ''
as $$
  select b.day, b.won_per_eok, sum(b.crystal)::bigint, sum(b.loot)::bigint
  from public.income_boss as b
  where b.user_id = p_user and b.day between p_from and p_to
  group by b.day, b.won_per_eok
  order by b.day;
$$;

-- public 스키마의 함수는 기본으로 누구나 부를 수 있어(API 로도) 권한을 뺍니다. 서버 전용 키만 호출.
revoke execute on function public.income_boss_days(uuid, date, date) from public, anon, authenticated;
grant execute on function public.income_boss_days(uuid, date, date) to service_role;
