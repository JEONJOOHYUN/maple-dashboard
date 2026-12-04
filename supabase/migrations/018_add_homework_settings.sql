-- 숙제 현황 설정(homework_settings): 회원이 숙제 현황에서 고른 캐릭터를 계정에 둡니다.
-- 왜: 지금까지는 브라우저 쿠키에만 있어 다른 기기에서는 다시 골라야 했고, 홈 화면이 그 목록을 읽지 못해
--     "숙제 남은 캐릭터"를 숙제 현황과 같은 캐릭터로 셀 수 없었습니다.
-- 무엇: 회원 한 줄. picked = 고른 캐릭터 id(ocid) 배열, 최대 36개(lib/revenue/data.ts MAX_PICKED).
--       빈 배열 = 고른 것 없음(계정마다 레벨 높은 캐릭터를 자동으로). 줄이 없음 = 아직 저장한 적 없음 →
--       예전 쿠키가 남은 브라우저에서 숙제 현황을 열면 서버가 그 값을 여기로 옮기고 쿠키를 지웁니다.
-- 누가 쓰나: 서버(app/homework/actions.ts → lib/homework/server.ts)만. 회원 id 를 조건으로 걸어 읽고 씁니다.
--           화면에는 회원 본인 계정의 캐릭터 목록에 있는 id 만 나옵니다.
-- 읽기 · 쓰기: 정책이 없으므로 서버 전용 키(service role)만 — 회원 본인 토큰으로도 직접 못 읽습니다.
--             탈퇴하면 같이 지워집니다(on delete cascade).
-- 권한(GRANT)을 직접 적습니다(006 과 같은 이유). 표 이름에 public. 을 붙입니다. 여러 번 실행해도 안전합니다.

create table if not exists public.homework_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- 배열 · 36칸까지 · 칸마다 넥슨의 캐릭터 식별값(16진수 32 ~ 64자). strict 가 없으면 jsonpath 가 안쪽 배열을
  -- 풀어서 봐 중첩 배열이 통과합니다.
  picked jsonb not null default '[]'::jsonb check (
    case when jsonb_typeof(picked) = 'array'
      then jsonb_array_length(picked) <= 36
        and not jsonb_path_exists(picked, 'strict $[*] ? (@.type() != "string" || !(@ like_regex "^[0-9a-f]{32,64}$"))')
      else false
    end
  ),
  updated_at timestamptz not null default now()
);

alter table public.homework_settings enable row level security;

-- 서버 전용 키에는 Supabase 기본값으로 모든 권한이 붙어 있어 먼저 빼고 필요한 것만 줍니다(지우기 = 탈퇴의 cascade 만).
revoke all on public.homework_settings from anon, authenticated, service_role;
grant select, insert, update on public.homework_settings to service_role;
