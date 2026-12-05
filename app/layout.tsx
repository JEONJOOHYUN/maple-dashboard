import type { Metadata } from "next";
import localFont from "next/font/local";
import Link from "next/link";
// A client component of its own ("use client" in the package): no wrapper file of ours is needed around it.
import { ThemeProvider } from "next-themes";
// Body and titles: Pretendard, official dynamic subset (92 unicode-range slices;
// the browser fetches only the slices a page uses). License: fonts/Pretendard/LICENSE.txt
import "../fonts/Pretendard/pretendardvariable-dynamic-subset.css";
import "./globals.css";
import { Clarity } from "@/components/clarity";
import { SideNav } from "@/components/side-nav";
import { SiteHeader } from "@/components/site-header";
import { SiteValuesProvider } from "@/components/site-values";
import { TipLayer } from "@/components/tip-layer";
import { MEMBER_HINT_SCRIPT } from "@/lib/auth/member-hint";
import { siteValues } from "@/lib/site-values/server";

// Big numbers only (font-num). Official NEXON files, unmodified (license: fonts/Maplestory/LICENSE.md).
// unicode-range keeps it to ASCII so units like 억 or 명 fall through to Pretendard
// (Maplestory Korean read too heavy, user decision 2026-11-08).
// Not preloaded: ~690KB per weight (about 310KB each on the wire). Every number is Bold (globals.css .font-num); Light
// is fetched only where a number asks for font-light (숙제's " / total", components/homework/board.tsx), so it stays
// while that does. Kept as is (user, 2026-11-17) since the text shows at once
// with the fallback (display: swap) and the files are cached after the first visit; the license does not allow
// subsetting or converting them.
const maple = localFont({
  variable: "--font-maple",
  src: [
    { path: "../fonts/Maplestory/Maplestory OTF Light.otf", weight: "300", style: "normal" },
    { path: "../fonts/Maplestory/Maplestory OTF Bold.otf", weight: "700", style: "normal" },
  ],
  declarations: [{ prop: "unicode-range", value: "U+0020-007E" }],
  preload: false,
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "메이플 대시보드",
    template: "%s · 메이플 대시보드",
  },
  description: "메이플스토리 유틸리티 사이트",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Default prices the admin changed (a kept copy of a small table; the code's own values when it cannot be read).
  // The pages stay static: changing a value clears the tag, and the next visit is built with the new ones.
  const values = await siteValues();
  return (
    <html lang="ko" suppressHydrationWarning className={maple.variable}>
      <body>
        {/* Before anything is painted: the header's login mark (static pages cannot read the cookie on the server). */}
        <script dangerouslySetInnerHTML={{ __html: MEMBER_HINT_SCRIPT }} />
        {/* The Tab key's first stop: past the menu and the header, straight to the page. Out of sight until it has the focus. */}
        <a href="#main" className="sr-only rounded-lg tile-edge bg-card text-sm font-bold text-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2.5">
          본문으로
        </a>
        {/* Dark unless the visitor picked light with the toggle (user, 2026-11-12). The system setting is not followed. */}
        <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false}>
          <div className="flex min-h-dvh">
            <SideNav />
            <div className="flex min-w-0 flex-1 flex-col">
              <SiteHeader />
              {/* Column, so the footer sits at the bottom of the screen even when the page is short. */}
              {/* tabIndex: "본문으로" moves the focus here, so the next Tab starts in the page (no ring: it is not a control). */}
              <main id="main" tabIndex={-1} className="flex flex-1 flex-col px-4 pt-[18px] pb-7 outline-none lg:px-8 lg:pt-7 lg:pb-9">
                <div className="mx-auto w-full max-w-6xl pb-10">
                  <SiteValuesProvider values={values}>{children}</SiteValuesProvider>
                </div>
                <footer className="mx-auto mt-auto flex w-full max-w-6xl flex-wrap items-center gap-x-4 gap-y-1 border-t border-border pt-4 text-[11px] text-muted-foreground">
                  <Link
                    href="/privacy"
                    // after: the press area reaches 8px past the 24px link (nothing else to press is near it).
                    className="relative py-1 text-xs font-semibold text-foreground underline-offset-2 outline-none after:absolute after:-inset-2 hover:underline focus-visible:ring-3 focus-visible:ring-focus"
                  >
                    개인정보처리방침
                  </Link>
                  {/* Nexon IP guide · Open API terms ask for these notices (brain wiki/research/nexon-ip-guide.md).
                      Desktop shows them at the bottom of the side menu instead. */}
                  <span className="lg:hidden">
                    MapleStory © NEXON Korea · Data based on NEXON Open API · 넥슨과 무관한 비공식 팬 사이트
                  </span>
                </footer>
              </main>
            </div>
          </div>
          <TipLayer />
        </ThemeProvider>
        <Clarity />
      </body>
    </html>
  );
}
