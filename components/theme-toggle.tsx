"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { SwapIcon } from "@/components/ui/swap-icon";
import { switchTheme } from "@/components/theme-transition";

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the theme is known only in the browser: the server's HTML and the first render draw a blank of the same size, so hydration matches.
    setMounted(true);
  }, []);

  if (!mounted) {
    return <div className="size-10" aria-hidden="true" />;
  }

  const isDark = resolvedTheme === "dark";
  const next = isDark ? "light" : "dark";

  return (
    <button
      type="button"
      data-theme-toggle=""
      onClick={(e) => switchTheme(e.currentTarget, next, () => setTheme(next))}
      aria-label={isDark ? "라이트 모드로 전환" : "다크 모드로 전환"}
      className="flex size-10 items-center justify-center rounded-xl bg-card text-foreground transition-[background-color,scale] outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-focus active:scale-[0.96]"
    >
      <SwapIcon on={!isDark} from={<Sun className="size-[17px]" aria-hidden="true" />} to={<Moon className="size-[17px]" aria-hidden="true" />} />
    </button>
  );
}
