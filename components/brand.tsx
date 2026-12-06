import Link from "next/link";
import { cn } from "@/lib/utils";
// Static import: the URL carries a content hash, so a new icon is never served from an old browser cache.
import brandMark from "@/public/brand-mark.png";

/** App icon (mushroom, same picture as app/icon.png) + site name. public/brand-mark.png is a 96px copy so the logo stays light. */
export function Brand({ compact = false, className }: { compact?: boolean; className?: string }) {
  const size = compact ? 28 : 32;
  return (
    <Link
      href="/"
      className={cn(
        "flex items-center rounded-lg font-heading font-bold transition-opacity outline-none hover:opacity-80 focus-visible:ring-3 focus-visible:ring-focus",
        compact ? "gap-2 text-[15px]" : "gap-2.5 text-[17px]",
        className
      )}
    >
      {/* A plain img, not next/image: the 96px file is served as it is (the optimizer washed its colours out at 32px),
          so the component would only add its code to every page. Not lazy: React preloads it, as priority did. */}
      {/* eslint-disable-next-line @next/next/no-img-element -- the file is used as it is, see above */}
      <img src={brandMark.src} alt="" width={size} height={size} decoding="async" className="shrink-0" />
      메이플 대시보드
    </Link>
  );
}
