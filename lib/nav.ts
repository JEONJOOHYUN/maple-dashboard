import {
  Bell,
  Calculator,
  CircleDot,
  Crown,
  Gem,
  Hammer,
  House,
  ListChecks,
  ScanEye,
  ShieldAlert,
  Star,
  Sun,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  slug: string;
  /** Sidebar / header label. */
  label: string;
  /** Shorter label for the mobile sub-tab row. */
  short: string;
  href: string;
  icon: LucideIcon;
  /** One line about the tool: the "준비 중" page of a tool not built yet shows it under its title. */
  description?: string;
  /** false = placeholder "준비 중" page (app/[tool]/page.tsx). */
  ready: boolean;
  /**
   * false = for a member page, rendered per request: its links are not prefetched from every page view (two uncached
   * requests each), only once the visitor points at one (components/intent-link.tsx brings its loading.tsx).
   */
  prefetch?: false;
};

export type NavGroup = {
  id: string;
  label: string;
  items: NavItem[];
};

export const homeItem: NavItem = {
  slug: "home",
  label: "홈",
  short: "홈",
  href: "/",
  icon: House,
  ready: true,
};

// Menu groups and order follow the confirmed redesign (spec §2). Add a tool here
// and it shows up in the sidebar and the mobile tabs (and, not ready yet, as its "준비 중" page).
export const navGroups: NavGroup[] = [
  {
    id: "my",
    label: "내 메이플",
    items: [
      {
        slug: "income",
        label: "내 수익",
        short: "내 수익",
        href: "/income",
        icon: Wallet,
        description: "캡처 한 장으로 오늘 · 주간 · 월간 사냥 수익",
        ready: true,
        prefetch: false,
      },
      {
        slug: "homework",
        label: "숙제 현황",
        short: "숙제",
        href: "/homework",
        icon: ListChecks,
        description: "스케줄러로 남은 숙제를 자동으로",
        ready: true,
        prefetch: false,
      },
      {
        slug: "revenue",
        label: "보스 수익",
        short: "보스 수익",
        href: "/revenue",
        icon: Gem,
        description: "이번 주 결정석 · 먹은 보상까지, 파티원 수대로",
        ready: true,
      },
      {
        slug: "enhance",
        label: "강화 기록",
        short: "강화 기록",
        href: "/enhance",
        icon: Hammer,
        description: "스타포스 · 잠재능력, 기댓값보다 얼마나?",
        ready: true,
      },
      {
        slug: "alerts",
        label: "알림 설정",
        short: "알림",
        href: "/alerts",
        icon: Bell,
        ready: false,
      },
    ],
  },
  {
    id: "calc",
    label: "계산기",
    items: [
      {
        slug: "boss-split",
        label: "분배금 계산기",
        short: "분배금 계산기",
        href: "/boss-split",
        icon: Calculator,
        description: "파티원 몫과 수수료를 한 번에 계산",
        ready: true,
      },
      {
        slug: "ev",
        label: "기댓값 계산기",
        short: "기댓값 계산기",
        href: "/ev",
        icon: Star,
        description: "스타포스 · 잠재 · 추옵 · 소울 · 어빌리티 평균 비용",
        ready: true,
      },
      {
        slug: "mvp",
        label: "MVP 계산기",
        short: "MVP 계산기",
        href: "/mvp",
        icon: Crown,
        description: "다음 등급까지 얼마 · 마감까지 남은 시간",
        ready: true,
      },
    ],
  },
  {
    id: "info",
    label: "정보 · 도우미",
    items: [
      {
        slug: "sunday",
        label: "썬데이 메이플",
        short: "썬데이 메이플",
        href: "/sunday",
        icon: Sun,
        description: "이번 주 썬데이 · 다음 썬데이 테마 예측",
        ready: true,
      },
      {
        slug: "spec",
        label: "숨은 스펙업",
        short: "숨은 스펙업",
        href: "/spec",
        icon: ShieldAlert,
        description: "닉네임으로 놓친 스펙 찾기",
        ready: true,
      },
      {
        slug: "boss",
        label: "보스 도우미",
        short: "보스 도우미",
        href: "/boss",
        icon: ScanEye,
        description: "화면을 보고 다음 패턴을 소리로 알림",
        ready: false,
      },
    ],
  },
  {
    id: "play",
    label: "놀이",
    items: [
      {
        slug: "pinball",
        label: "핀볼 추첨",
        short: "핀볼 추첨",
        href: "/pinball",
        icon: CircleDot,
        description: "구슬을 굴려 드롭 주인 · 순서 정하기",
        ready: true,
      },
    ],
  },
];

export const allNavItems: NavItem[] = navGroups.flatMap((g) => g.items);

/** Pages that exist only as "준비 중" placeholders (the menu tools not built yet). */
export const placeholderPages: { slug: string; title: string; description: string; icon?: LucideIcon }[] = allNavItems
  .filter((item) => !item.ready)
  .map((item) => ({
    slug: item.slug,
    title: item.label,
    description: item.description ?? "",
    icon: item.icon,
  }));

function matches(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(href + "/");
}

/** Group and item for the current path. Unknown paths (old pages) return null. */
export function findActive(pathname: string): { group: NavGroup; item: NavItem } | null {
  for (const group of navGroups) {
    const item = group.items.find((i) => matches(pathname, i.href));
    if (item) return { group, item };
  }
  return null;
}
